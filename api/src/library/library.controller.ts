import { Body, Controller, Get, Param, ParseIntPipe, Post, Put } from '@nestjs/common';
import type { Library } from './library.js';
import { LibraryService } from './library.service.js';

@Controller('library')
export class LibraryController {
  constructor(private readonly library: LibraryService) {}

  @Get()
  get(): Promise<Library> {
    return this.library.get();
  }

  @Post('members')
  addMember(@Body() body?: { name?: unknown }): Promise<Library> {
    return this.library.addMember(body?.name);
  }

  @Put('films/:filmId/watchlist')
  setWatchlist(
    @Param('filmId', ParseIntPipe) filmId: number,
    @Body() body?: { film?: unknown; onWatchlist?: unknown },
  ): Promise<Library> {
    return this.library.setWatchlist(filmId, body?.film, body?.onWatchlist);
  }

  @Put('films/:filmId/ratings/:memberId')
  rate(
    @Param('filmId', ParseIntPipe) filmId: number,
    @Param('memberId') memberId: string,
    @Body() body?: { film?: unknown; stars?: unknown },
  ): Promise<Library> {
    return this.library.rate(filmId, memberId, body?.film, body?.stars);
  }
}
