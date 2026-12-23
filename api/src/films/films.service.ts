import { BadGatewayException, Injectable, NotFoundException } from '@nestjs/common';
import { TRANSLATIONS, type Film, type FilmSearchResult, type FilmTranslation, type TranslationLanguage } from './film.js';
import { SAMPLE_FILMS } from './sample-films.js';
import { genreIds, genreNames } from './tmdb-genres.js';

interface TmdbMovie {
  id: number;
  title: string;
  release_date?: string;
  overview: string;
  genre_ids?: number[];
  poster_path?: string | null;
  vote_count?: number;
}

export const POSTER_BASE = 'https://image.tmdb.org/t/p/w342';

/** Lowercases and strips accents, so "amelie" finds "Amélie". */
const normalize = (text: string) =>
  text.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase();

/** Translations kept in memory, so TMDB is asked once for each film. */
const MAX_CACHED = 5000;
/** TMDB's "superhero" keyword. */
const SUPERHERO_KEYWORD = '9715';
/** Pages of superhero films to know about: the taste profile's films all have many votes. */
const SUPERHERO_PAGES = 15;

/**
 * Which films the taste profile offers: the most watched, well liked but less famous, or well liked
 * films from outside the English-speaking world with fewer votes still.
 */
export type WellKnownKind = 'famous' | 'lesser' | 'world';
export const WELL_KNOWN_KINDS: readonly WellKnownKind[] = ['famous', 'lesser', 'world'];

/** Original languages of the 'world' films: TMDB reads "|" as "any of these". */
const WORLD_LANGUAGES = 'ja|ko|fr|it|es|de|zh|cn|fa|da|sv|no|pt|hi|ru|pl|tr|ro|th|hu|fi|nl';

/**
 * How famous a film is, from its TMDB votes, as a tag the taste profile learns from: someone who
 * keeps skipping blockbusters is shown less famous films. Still Walking has about 500 votes,
 * Drive My Car 1,600, Interstellar 42,000.
 */
export function fameOf(votes = 0): 'Blockbuster' | 'Well known' | 'Little known' {
  if (votes >= 9000) return 'Blockbuster';
  if (votes >= 2500) return 'Well known';
  return 'Little known';
}

const ATTEMPTS = 5;
const RETRY_MS = 300;

/** Connections to TMDB are sometimes dropped at once, so try again before giving up. */
export async function fetchRetrying(url: URL, token: string): Promise<Response | null> {
  for (let attempt = 1; attempt <= ATTEMPTS; attempt++) {
    const response = await fetch(url, {
      headers: { Authorization: `Bearer ${token}` },
      signal: AbortSignal.timeout(5000),
    }).catch(() => null);
    if (response) return response;
    if (attempt < ATTEMPTS) await new Promise((done) => setTimeout(done, RETRY_MS * attempt));
  }
  return null;
}

const toFilm = (movie: TmdbMovie): Film => ({
  id: movie.id,
  title: movie.title,
  year: movie.release_date ? Number(movie.release_date.slice(0, 4)) : null,
  overview: movie.overview,
  genres: genreNames(movie.genre_ids ?? []),
  ...(movie.poster_path && { posterUrl: POSTER_BASE + movie.poster_path }),
});

@Injectable()
export class FilmsService {
  private readonly translated = new Map<string, FilmTranslation>();
  /** Ids of superhero films, fetched once. */
  private superheroIds?: Promise<Set<number>>;
  /** The saga of each film asked about, or null for none. */
  private readonly collections = new Map<number, number | null>();

  async search(query: string): Promise<FilmSearchResult> {
    const token = process.env.TMDB_READ_TOKEN;
    const q = query.trim();

    if (!token) {
      const needle = normalize(q);
      return {
        source: 'sample',
        films: SAMPLE_FILMS.filter((film) => normalize(film.title).includes(needle)),
      };
    }

    // TMDB has no "list everything" search, so an empty query returns nothing.
    return { source: 'tmdb', films: q ? await this.searchTmdb(q, token) : [] };
  }

  /**
   * A film as the film database describes it, so nobody can save a made-up one. Sample films
   * have negative ids. Null without a token: there is nothing to check against.
   */
  async verified(id: number): Promise<Film | null> {
    const token = process.env.TMDB_READ_TOKEN;
    if (!token) return null;
    const sample = SAMPLE_FILMS.find((film) => film.id === id);
    if (sample) return sample;
    if (!Number.isSafeInteger(id) || id <= 0) throw new NotFoundException('Unknown film.');

    const url = new URL(`https://api.themoviedb.org/3/movie/${id}`);
    url.searchParams.set('language', 'en-US');
    const response = await fetchRetrying(url, token);
    if (response?.status === 404) throw new NotFoundException('Unknown film.');
    if (!response?.ok) throw new BadGatewayException('The film database is not responding.');

    // A single film lists its genres in full, where search results only give their ids.
    const movie = (await response.json()) as TmdbMovie & { genres?: { id: number }[] };
    return toFilm({ ...movie, genre_ids: movie.genres?.map((genre) => genre.id) });
  }

  /**
   * Films to suggest from: popular ones in the given genres, or the samples without a token. With
   * `on`, only films on those platforms (TMDB ids) in that country, and in any genre too, so there is
   * enough to choose from. Films of a genre in `without` are left out.
   */
  async discover(
    genres: string[],
    on?: { country: string; platformIds: number[] },
    without: string[] = [],
  ): Promise<Film[]> {
    const token = process.env.TMDB_READ_TOKEN;
    if (!token) return SAMPLE_FILMS;

    const url = (withGenres: boolean) => {
      const url = new URL('https://api.themoviedb.org/3/discover/movie');
      url.searchParams.set('sort_by', 'popularity.desc');
      url.searchParams.set('vote_count.gte', on ? '200' : '500');
      // "|" means any of these genres, or platforms.
      if (withGenres && genres.length) url.searchParams.set('with_genres', genreIds(genres).join('|'));
      // "," means none of these genres.
      if (without.length) url.searchParams.set('without_genres', genreIds(without).join(','));
      if (on) {
        url.searchParams.set('watch_region', on.country);
        url.searchParams.set('with_watch_providers', on.platformIds.join('|'));
      }
      return url;
    };
    if (!on) return this.fetchTmdb(url(true), token);
    const [liked, any] = await Promise.all([this.fetchTmdb(url(true), token), this.fetchTmdb(url(false), token)]);
    return [...new Map([...liked, ...any].map((film) => [film.id, film])).values()];
  }

  /**
   * Films to rate when building a taste profile. 'famous': the most voted on TMDB first, which most
   * people have seen. 'lesser': well liked, with fewer votes. With a genre, only films of that genre,
   * so the profile can cover genres the most famous films leave out. Superhero films are tagged and
   * each film says its saga, so the profile can avoid showing a whole saga. Without a token, the
   * samples, once.
   */
  async wellKnown(page: number, kind: WellKnownKind = 'famous', genre?: string): Promise<FilmSearchResult> {
    const token = process.env.TMDB_READ_TOKEN;
    if (!token) {
      return { source: 'sample', films: page === 1 && kind === 'famous' && !genre ? SAMPLE_FILMS : [] };
    }

    const url = new URL('https://api.themoviedb.org/3/discover/movie');
    url.searchParams.set('sort_by', 'vote_count.desc');
    url.searchParams.set('page', String(page));
    if (kind === 'lesser') {
      url.searchParams.set('vote_count.gte', '1500');
      url.searchParams.set('vote_count.lte', '6000');
      url.searchParams.set('vote_average.gte', '7');
    }
    if (kind === 'world') {
      // Few enough votes to be little known: Still Walking has about 500, Drive My Car 1,600.
      url.searchParams.set('vote_count.gte', '100');
      url.searchParams.set('vote_count.lte', '2000');
      url.searchParams.set('vote_average.gte', '7.3');
      url.searchParams.set('with_original_language', WORLD_LANGUAGES);
    }
    if (genre) {
      url.searchParams.set('with_genres', genreIds([genre]).join(','));
      // Known enough that people may have seen them.
      if (kind === 'famous') url.searchParams.set('vote_count.gte', '500');
    }
    const [movies, superheroes] = await Promise.all([this.fetchMovies(url, token), this.superheroes(token)]);
    const sagas = await Promise.all(movies.map((movie) => this.collectionOf(movie.id, token)));
    return {
      source: 'tmdb',
      films: movies.map((movie, i) => ({
        ...toFilm(movie),
        tags: [fameOf(movie.vote_count), ...(superheroes.has(movie.id) ? ['Superhero'] : [])],
        ...(sagas[i] && { collection: sagas[i] }),
      })),
    };
  }

  /** The saga a film belongs to, from its full description. Undefined if TMDB fails: asked again next time. */
  private async collectionOf(id: number, token: string): Promise<number | null | undefined> {
    if (this.collections.has(id)) return this.collections.get(id);
    const response = await fetchRetrying(new URL(`https://api.themoviedb.org/3/movie/${id}`), token);
    if (!response?.ok) return undefined;
    const movie = (await response.json()) as { belongs_to_collection?: { id: number } | null };
    if (this.collections.size >= MAX_CACHED) this.collections.clear();
    const saga = movie.belongs_to_collection?.id ?? null;
    this.collections.set(id, saga);
    return saga;
  }

  /** Superhero films with enough votes to be in the taste profile. Empty if TMDB fails: tried again next time. */
  private superheroes(token: string): Promise<Set<number>> {
    this.superheroIds ??= (async () => {
      const page = (number: number) => {
        const url = new URL('https://api.themoviedb.org/3/discover/movie');
        url.searchParams.set('with_keywords', SUPERHERO_KEYWORD);
        url.searchParams.set('sort_by', 'vote_count.desc');
        url.searchParams.set('vote_count.gte', '1000');
        url.searchParams.set('page', String(number));
        return this.fetchTmdb(url, token);
      };
      const pages = await Promise.all(Array.from({ length: SUPERHERO_PAGES }, (_, i) => page(i + 1)));
      return new Set(pages.flat().map((film) => film.id));
    })().catch(() => {
      this.superheroIds = undefined;
      return new Set<number>();
    });
    return this.superheroIds;
  }

  /** The poster of a saved film. Sample films are looked up by title and year. */
  async posterFor(film: Film): Promise<string | undefined> {
    const token = process.env.TMDB_READ_TOKEN;
    if (!token) return undefined;
    const matches = await this.searchTmdb(film.title, token);
    const same = matches.find((m) => m.id === film.id) ?? matches.find((m) => m.year === film.year);
    return same?.posterUrl;
  }

  /**
   * The text of some films in another language, keyed by film id. Films that cannot be
   * fetched are left out, so the screen keeps their English text.
   */
  async translations(ids: number[], language: TranslationLanguage): Promise<Record<number, FilmTranslation>> {
    const token = process.env.TMDB_READ_TOKEN;
    if (!token) return {};
    const found = await Promise.all(
      ids.map(async (id) => [id, await this.translation(id, language, token)] as const),
    );
    return Object.fromEntries(found.flatMap(([id, text]) => (text ? [[id, text]] : [])));
  }

  private async translation(
    id: number,
    language: TranslationLanguage,
    token: string,
  ): Promise<FilmTranslation | undefined> {
    const key = `${language}:${id}`;
    const cached = this.translated.get(key);
    if (cached) return cached;

    const url = new URL(`https://api.themoviedb.org/3/movie/${id}`);
    url.searchParams.set('language', TRANSLATIONS[language]);
    const response = await fetchRetrying(url, token);
    if (!response?.ok) return undefined;

    const movie = (await response.json()) as TmdbMovie & {
      original_title?: string;
      original_language?: string;
    };
    // Without a translation TMDB sends the original title, which may be in a third language.
    const untranslated =
      !movie.overview &&
      movie.title === movie.original_title &&
      ![language, 'en'].includes(movie.original_language ?? '');
    const translation: FilmTranslation = {
      ...(movie.title && !untranslated && { title: movie.title }),
      ...(movie.overview && { overview: movie.overview }),
      ...(movie.poster_path && { posterUrl: POSTER_BASE + movie.poster_path }),
    };
    if (this.translated.size >= MAX_CACHED) this.translated.clear();
    this.translated.set(key, translation);
    return translation;
  }

  private searchTmdb(query: string, token: string): Promise<Film[]> {
    const url = new URL('https://api.themoviedb.org/3/search/movie');
    url.searchParams.set('query', query);
    return this.fetchTmdb(url, token);
  }

  private async fetchTmdb(url: URL, token: string): Promise<Film[]> {
    return (await this.fetchMovies(url, token)).map(toFilm);
  }

  /** TMDB's own description of each film, with what a Film leaves out, such as its votes. */
  private async fetchMovies(url: URL, token: string): Promise<TmdbMovie[]> {
    const response = await fetchRetrying(url, token);

    if (!response?.ok) {
      throw new BadGatewayException('The film database is not responding.');
    }

    return ((await response.json()) as { results: TmdbMovie[] }).results;
  }
}
