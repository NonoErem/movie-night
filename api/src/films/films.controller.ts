import { BadRequestException, Controller, Get, Query } from '@nestjs/common';
import { TRANSLATIONS, type FilmSearchResult, type FilmTranslation, type TranslationLanguage } from './film.js';
import { FilmsService } from './films.service.js';

/** Enough for a screenful, and a limit on what one request asks of TMDB. */
const MAX_IDS = 40;
const MAX_QUERY = 100;
/** 20 films a page: enough for anyone, and a limit on what can be asked of TMDB. */
const MAX_PAGE = 25;

@Controller('films')
export class FilmsController {
  constructor(private readonly films: FilmsService) {}

  @Get()
  search(@Query('q') q: unknown): Promise<FilmSearchResult> {
    // A repeated ?q= arrives as an array, so only accept plain text.
    const query = typeof q === 'string' ? q : '';
    if (query.length > MAX_QUERY) {
      throw new BadRequestException(`Search is limited to ${MAX_QUERY} characters.`);
    }
    return this.films.search(query);
  }

  /** GET /api/films/well-known?page=2&kind=lesser: films to rate for a taste profile. */
  @Get('well-known')
  wellKnown(@Query('page') page: unknown, @Query('kind') kind: unknown): Promise<FilmSearchResult> {
    const number = typeof page === 'string' && /^\d{1,2}$/.test(page) ? Number(page) : NaN;
    if (!(number >= 1 && number <= MAX_PAGE)) {
      throw new BadRequestException(`Page must be a number from 1 to ${MAX_PAGE}.`);
    }
    if (kind !== undefined && kind !== 'famous' && kind !== 'lesser') {
      throw new BadRequestException('Kind must be famous or lesser.');
    }
    return this.films.wellKnown(number, kind);
  }

  /** GET /api/films/translations?lang=fr&ids=11,12 */
  @Get('translations')
  translations(
    @Query('lang') lang: unknown,
    @Query('ids') ids: unknown,
  ): Promise<Record<number, FilmTranslation>> {
    if (typeof lang !== 'string' || !Object.hasOwn(TRANSLATIONS, lang)) {
      throw new BadRequestException('Unknown language.');
    }
    // Sample films have negative ids and no translation.
    const wanted = (typeof ids === 'string' ? ids.split(',') : []).filter((id) => /^[1-9]\d{0,9}$/.test(id));
    const unique = [...new Set(wanted.map(Number))].slice(0, MAX_IDS);
    return this.films.translations(unique, lang as TranslationLanguage);
  }
}
