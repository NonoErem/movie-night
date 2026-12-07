import { Body, Controller, Delete, Get, Param, Post, Put, Sse, type MessageEvent } from '@nestjs/common';
import { interval, map, merge, type Observable } from 'rxjs';
import { VoteService, type VoteState } from './vote.service.js';

/** How often an idle stream says it is still alive. */
const PING_MS = 5000;

@Controller('vote')
export class VoteController {
  constructor(private readonly votes: VoteService) {}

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

  @Post()
  start(@Body() body?: { members?: unknown }): Promise<VoteState> {
    return this.votes.start(body?.members);
  }

  @Put('choices/:memberId')
  choose(@Param('memberId') memberId: string, @Body() body?: { filmId?: unknown }): VoteState {
    return this.votes.choose(memberId, body?.filmId);
  }

  @Delete()
  end(): VoteState {
    return this.votes.end();
  }
}
