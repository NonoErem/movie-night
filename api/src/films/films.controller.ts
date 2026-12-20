import { BadRequestException, Controller, Get, Query } from '@nestjs/common';
import { TRANSLATIONS, type FilmSearchResult, type FilmTranslation, type TranslationLanguage } from './film.js';
import { FilmsService, WELL_KNOWN_KINDS, type WellKnownKind } from './films.service.js';
import { GENRE_NAMES } from './tmdb-genres.js';
import type { Platform, WatchOptions } from './watch.js';
import { WatchService } from './watch.service.js';

/** Enough for a screenful, and a limit on what one request asks of TMDB. */
const MAX_IDS = 40;
const MAX_QUERY = 100;
/** 20 films a page: enough for anyone, and a limit on what can be asked of TMDB. */
const MAX_PAGE = 25;

@Controller('films')
export class FilmsController {
  constructor(
    private readonly films: FilmsService,
    private readonly watch: WatchService,
  ) {}

  /** GET /api/films?q=heat&lang=fr. With lang, the films' French text comes too. */
  @Get()
  async search(@Query('q') q: unknown, @Query('lang') lang: unknown): Promise<FilmSearchResult> {
    // A repeated ?q= arrives as an array, so only accept plain text.
    const query = typeof q === 'string' ? q : '';
    if (query.length > MAX_QUERY) {
      throw new BadRequestException(`Search is limited to ${MAX_QUERY} characters.`);
    }
    const language = this.language(lang);
    return this.translated(await this.films.search(query), language);
  }

  /** GET /api/films/well-known?page=2&kind=lesser&genre=Horror&lang=fr: films to rate for a taste profile. */
  @Get('well-known')
  async wellKnown(
    @Query('page') page: unknown,
    @Query('kind') kind: unknown,
    @Query('lang') lang: unknown,
    @Query('genre') genre: unknown,
  ): Promise<FilmSearchResult> {
    const number = typeof page === 'string' && /^\d{1,2}$/.test(page) ? Number(page) : NaN;
    if (!(number >= 1 && number <= MAX_PAGE)) {
      throw new BadRequestException(`Page must be a number from 1 to ${MAX_PAGE}.`);
    }
    if (kind !== undefined && !WELL_KNOWN_KINDS.includes(kind as WellKnownKind)) {
      throw new BadRequestException(`Kind must be ${WELL_KNOWN_KINDS.join(', ')}.`);
    }
    if (genre !== undefined && (typeof genre !== 'string' || !GENRE_NAMES.includes(genre))) {
      throw new BadRequestException('Unknown genre.');
    }
    const language = this.language(lang);
    return this.translated(await this.films.wellKnown(number, kind as WellKnownKind | undefined, genre), language);
  }

  /** GET /api/films/translations?lang=fr&ids=11,12 */
  @Get('translations')
  translations(
    @Query('lang') lang: unknown,
    @Query('ids') ids: unknown,
  ): Promise<Record<number, FilmTranslation>> {
    const language = this.language(lang);
    if (!language) throw new BadRequestException('Unknown language.');
    return this.films.translations(this.ids(ids), language);
  }

  /** GET /api/films/countries: where JustWatch knows what is on which platform. */
  @Get('countries')
  countries(): Promise<string[]> {
    return this.watch.countries();
  }

  /** GET /api/films/watch?country=FR&ids=11,12: where each film can be watched in that country. */
  @Get('watch')
  whereToWatch(@Query('country') country: unknown, @Query('ids') ids: unknown): Promise<Record<number, WatchOptions>> {
    return this.watch.options(this.ids(ids), this.country(country));
  }

  /** GET /api/films/platforms?country=FR: the platforms to choose from, best known first. */
  @Get('platforms')
  platforms(@Query('country') country: unknown): Promise<Platform[]> {
    return this.watch.platforms(this.country(country));
  }

  private country(country: unknown): string {
    if (typeof country !== 'string' || !/^[A-Z]{2}$/.test(country)) {
      throw new BadRequestException('Country must be a code such as FR.');
    }
    return country;
  }

  /** Film ids from "11,12", at most MAX_IDS. Sample films have negative ids and are left out. */
  private ids(ids: unknown): number[] {
    const wanted = (typeof ids === 'string' ? ids.split(',') : []).filter((id) => /^[1-9]\d{0,9}$/.test(id));
    return [...new Set(wanted.map(Number))].slice(0, MAX_IDS);
  }

  /** A language the app is translated into, or undefined for English. Anything else is refused. */
  private language(lang: unknown): TranslationLanguage | undefined {
    if (lang === undefined || lang === 'en') return undefined;
    if (typeof lang !== 'string' || !Object.hasOwn(TRANSLATIONS, lang)) {
      throw new BadRequestException('Unknown language.');
    }
    return lang as TranslationLanguage;
  }

  /** Adds the films' text in the language, when it is not English. */
  private async translated(result: FilmSearchResult, lang?: TranslationLanguage): Promise<FilmSearchResult> {
    if (!lang) return result;
    // Sample films have negative ids and no translation.
    const ids = result.films.map((film) => film.id).filter((id) => id > 0);
    return { ...result, lang, translations: await this.films.translations(ids, lang) };
  }
}
