import { Controller, Get, Query } from '@nestjs/common';
import type { FilmSearchResult } from './film.js';
import { FilmsService } from './films.service.js';

@Controller('films')
export class FilmsController {
  constructor(private readonly films: FilmsService) {}

  @Get()
  search(@Query('q') q: unknown): Promise<FilmSearchResult> {
    // A repeated ?q= arrives as an array, so only accept plain text.
    return this.films.search(typeof q === 'string' ? q.slice(0, 100) : '');
  }
}
