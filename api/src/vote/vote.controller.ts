import { genresLeftOut } from '../films/tmdb-genres.js';
import { platformSearch } from '../films/watch.service.js';
import { Body, Controller, Delete, Get, Param, Post, Put, Req, Sse, type MessageEvent } from '@nestjs/common';
import { interval, map, merge, type Observable } from 'rxjs';
import { COSTLY, Limited } from '../auth/rate-limit.guard.js';
import { LibraryService } from '../library/library.service.js';
import { VoteService, type VoteState } from './vote.service.js';

/** How often an idle stream says it is still alive. */
const PING_MS = 5000;

@Controller('vote')
export class VoteController {
  constructor(
    private readonly votes: VoteService,
    private readonly library: LibraryService,
  ) {}

  @Get()
  current(): VoteState {
    return this.votes.current();
  }

  /** Server-sent events: the browser keeps this open and receives each change. */
  @Sse('events')
  events(): Observable<MessageEvent> {
    return merge(
      this.votes.changes().pipe(map((state) => ({ data: state }))),
      interval(PING_MS).pipe(map(() => ({ type: 'ping', data: '' }))),
    );
  }

  @Limited(COSTLY)
  @Post()
  async start(
    @Req() { email }: { email?: string },
    @Body() body?: { members?: unknown; country?: unknown; platforms?: unknown; without?: unknown },
  ): Promise<VoteState> {
    const on = platformSearch(body?.country, body?.platforms);
    const without = genresLeftOut(body?.without);
    if (!email) return this.votes.start(body?.members, undefined, on, without);
    // Someone without an account cannot vote, so the vote must not wait for them.
    const library = await this.library.get();
    if (Array.isArray(body?.members)) this.library.checkVisible(library, body.members as string[], email);
    const { owners = {} } = library;
    const withAccount = new Set(Object.values(owners));
    return this.votes.start(body?.members, (id) => withAccount.has(id), on, without);
  }

  @Put('choices/:memberId')
  async choose(
    @Req() { email }: { email?: string },
    @Param('memberId') memberId: string,
    @Body() body?: { filmId?: unknown },
  ): Promise<VoteState> {
    if (email) this.library.checkIdentity(await this.library.get(), memberId, email);
    return this.votes.choose(memberId, body?.filmId);
  }

  @Delete()
  end(): VoteState {
    return this.votes.end();
  }
}
