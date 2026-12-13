import { Body, Controller, Delete, Get, HttpCode, Param, ParseIntPipe, Post, Put, Req } from '@nestjs/common';
import { GUESSABLE, Limited } from '../auth/rate-limit.guard.js';
import type { LibraryView } from './library.js';
import { LibraryService } from './library.service.js';

/** Set by the sign-in guard. Absent when sign-in is off. */
type Asker = { email?: string };

@Controller('library')
export class LibraryController {
  constructor(private readonly library: LibraryService) {}

  @Get()
  async get(@Req() { email }: Asker): Promise<LibraryView> {
    return this.library.view(await this.library.getFor(email), email);
  }

  @Post('me')
  async claim(
    @Req() { email }: Asker,
    @Body() body?: { memberId?: unknown; name?: unknown },
  ): Promise<LibraryView> {
    return this.library.view(await this.library.claim(email, body?.memberId, body?.name), email);
  }

  @Post('members')
  async addMember(
    @Req() { email }: Asker,
    @Body() body?: { name?: unknown; groupId?: unknown },
  ): Promise<LibraryView> {
    return this.library.view(await this.library.addMember(body?.name, email, body?.groupId), email);
  }

  @Post('groups')
  async createGroup(
    @Req() { email }: Asker,
    @Body() body?: { name?: unknown; memberIds?: unknown },
  ): Promise<LibraryView> {
    return this.library.view(await this.library.createGroup(body?.name, body?.memberIds ?? [], email), email);
  }

  /** For an account that was given a group's code. */
  @Limited(GUESSABLE)
  @Post('groups/join')
  async joinGroup(@Req() { email }: Asker, @Body() body?: { code?: unknown }): Promise<LibraryView> {
    return this.library.view(await this.library.joinGroup(body?.code, email), email);
  }

  @Put('groups/:groupId')
  async updateGroup(
    @Req() { email }: Asker,
    @Param('groupId') groupId: string,
    @Body() body?: { name?: unknown; memberIds?: unknown },
  ): Promise<LibraryView> {
    return this.library.view(await this.library.updateGroup(groupId, body?.name, body?.memberIds, email), email);
  }

  @Post('groups/:groupId/leave')
  @HttpCode(200)
  async leaveGroup(@Req() { email }: Asker, @Param('groupId') groupId: string): Promise<LibraryView> {
    return this.library.view(await this.library.leaveGroup(groupId, email), email);
  }

  @Delete('groups/:groupId')
  async deleteGroup(@Req() { email }: Asker, @Param('groupId') groupId: string): Promise<LibraryView> {
    return this.library.view(await this.library.deleteGroup(groupId, email), email);
  }

  @Put('films/:filmId/watchlist')
  async setWatchlist(
    @Req() { email }: Asker,
    @Param('filmId', ParseIntPipe) filmId: number,
    @Body() body?: { film?: unknown; onWatchlist?: unknown; memberId?: unknown },
  ): Promise<LibraryView> {
    const library = await this.library.setWatchlist(filmId, body?.film, body?.onWatchlist, body?.memberId, email);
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

  /** DELETE /api/library/members/:memberId/ratings: removes all of your ratings and notes. */
  @Delete('members/:memberId/ratings')
  async resetTastes(@Req() { email }: Asker, @Param('memberId') memberId: string): Promise<LibraryView> {
    const library = await this.library.resetTastes(memberId, email);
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
