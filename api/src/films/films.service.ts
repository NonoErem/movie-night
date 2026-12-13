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
}

export const POSTER_BASE = 'https://image.tmdb.org/t/p/w342';

/** Lowercases and strips accents, so "amelie" finds "Amélie". */
const normalize = (text: string) =>
  text.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase();

/** Translations kept in memory, so TMDB is asked once for each film. */
const MAX_CACHED = 5000;

const ATTEMPTS = 5;
const RETRY_MS = 300;

/** Connections to TMDB are sometimes dropped at once, so try again before giving up. */
async function fetchRetrying(url: URL, token: string): Promise<Response | null> {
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

  /** Films to suggest from: popular ones in the given genres, or the samples without a token. */
  async discover(genres: string[]): Promise<Film[]> {
    const token = process.env.TMDB_READ_TOKEN;
    if (!token) return SAMPLE_FILMS;

    const url = new URL('https://api.themoviedb.org/3/discover/movie');
    url.searchParams.set('sort_by', 'popularity.desc');
    url.searchParams.set('vote_count.gte', '500');
    // "|" means any of these genres.
    if (genres.length) url.searchParams.set('with_genres', genreIds(genres).join('|'));
    return this.fetchTmdb(url, token);
  }

  /**
   * Films most people have seen, to rate when building a taste profile: the most voted on TMDB first.
   * Without a token, the samples, on the first page only.
   */
  async wellKnown(page: number): Promise<FilmSearchResult> {
    const token = process.env.TMDB_READ_TOKEN;
    if (!token) return { source: 'sample', films: page === 1 ? SAMPLE_FILMS : [] };

    const url = new URL('https://api.themoviedb.org/3/discover/movie');
    url.searchParams.set('sort_by', 'vote_count.desc');
    url.searchParams.set('page', String(page));
    return { source: 'tmdb', films: await this.fetchTmdb(url, token) };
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
    const response = await fetchRetrying(url, token);

    if (!response?.ok) {
      throw new BadGatewayException('The film database is not responding.');
    }

    const body = (await response.json()) as { results: TmdbMovie[] };
    return body.results.map(toFilm);
  }
}
