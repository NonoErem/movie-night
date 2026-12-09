import { Body, Controller, Get, Param, ParseIntPipe, Post, Put, Req } from '@nestjs/common';
import type { LibraryView } from './library.js';
import { LibraryService } from './library.service.js';

/** Set by the sign-in guard. Absent when sign-in is off. */
type Asker = { email?: string };

@Controller('library')
export class LibraryController {
  constructor(private readonly library: LibraryService) {}

  @Get()
  async get(@Req() { email }: Asker): Promise<LibraryView> {
    return this.library.view(await this.library.get(), email);
  }

  @Post('me')
  async claim(
    @Req() { email }: Asker,
    @Body() body?: { memberId?: unknown; name?: unknown },
  ): Promise<LibraryView> {
    return this.library.view(await this.library.claim(email, body?.memberId, body?.name), email);
  }

  @Post('members')
  async addMember(@Req() { email }: Asker, @Body() body?: { name?: unknown }): Promise<LibraryView> {
    return this.library.view(await this.library.addMember(body?.name, email), email);
  }

  @Put('films/:filmId/watchlist')
  async setWatchlist(
    @Req() { email }: Asker,
    @Param('filmId', ParseIntPipe) filmId: number,
    @Body() body?: { film?: unknown; onWatchlist?: unknown },
  ): Promise<LibraryView> {
    const library = await this.library.setWatchlist(filmId, body?.film, body?.onWatchlist);
    return this.library.view(library, email);
  }

  @Put('films/:filmId/notes/:memberId')
  async note(
    @Req() { email }: Asker,
    @Param('filmId', ParseIntPipe) filmId: number,
    @Param('memberId') memberId: string,
    @Body() body?: { film?: unknown; note?: unknown },
  ): Promise<LibraryView> {
    const library = await this.library.setNote(filmId, memberId, body?.film, body?.note, email);
    return this.library.view(library, email);
  }

  @Put('films/:filmId/ratings/:memberId')
  async rate(
    @Req() { email }: Asker,
    @Param('filmId', ParseIntPipe) filmId: number,
    @Param('memberId') memberId: string,
    @Body() body?: { film?: unknown; stars?: unknown },
  ): Promise<LibraryView> {
    const library = await this.library.rate(filmId, memberId, body?.film, body?.stars, email);
    return this.library.view(library, email);
  }
}
