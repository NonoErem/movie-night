import { BadGatewayException, Injectable } from '@nestjs/common';
import type { Film, FilmSearchResult } from './film.js';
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

@Injectable()
export class FilmsService {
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

  /** The poster of a saved film. Sample films are looked up by title and year. */
  async posterFor(film: Film): Promise<string | undefined> {
    const token = process.env.TMDB_READ_TOKEN;
    if (!token) return undefined;
    const matches = await this.searchTmdb(film.title, token);
    const same = matches.find((m) => m.id === film.id) ?? matches.find((m) => m.year === film.year);
    return same?.posterUrl;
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
    return body.results.map((movie) => ({
      id: movie.id,
      title: movie.title,
      year: movie.release_date ? Number(movie.release_date.slice(0, 4)) : null,
      overview: movie.overview,
      genres: genreNames(movie.genre_ids ?? []),
      ...(movie.poster_path && { posterUrl: POSTER_BASE + movie.poster_path }),
    }));
  }
}
