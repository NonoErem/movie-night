import { BadRequestException } from '@nestjs/common';

/** TMDB's movie genres. Search results only carry the ids. */
const GENRES: Record<number, string> = {
  28: 'Action', 12: 'Adventure', 16: 'Animation', 35: 'Comedy', 80: 'Crime',
  99: 'Documentary', 18: 'Drama', 10751: 'Family', 14: 'Fantasy', 36: 'History',
  27: 'Horror', 10402: 'Music', 9648: 'Mystery', 10749: 'Romance',
  878: 'Science Fiction', 10770: 'TV Movie', 53: 'Thriller', 10752: 'War', 37: 'Western',
};

/** Every genre name, for checking what a browser asks for. */
export const GENRE_NAMES: readonly string[] = Object.values(GENRES);

const MAX_LEFT_OUT = GENRE_NAMES.length;

/**
 * Genres to leave out tonight, as `without=Animation,Horror` (or a list), or none. Anything that is
 * not a genre is refused.
 */
export function genresLeftOut(without: unknown): string[] {
  if (without === undefined || without === '') return [];
  const names = typeof without === 'string' ? without.split(',') : without;
  if (
    !Array.isArray(names) ||
    names.length > MAX_LEFT_OUT ||
    !names.every((name) => typeof name === 'string' && GENRE_NAMES.includes(name))
  ) {
    throw new BadRequestException('Choose genres from the list to leave out tonight.');
  }
  return [...new Set(names as string[])];
}

export const genreIds = (names: string[]): number[] =>
  Object.entries(GENRES).flatMap(([id, name]) => (names.includes(name) ? [Number(id)] : []));

export const genreNames = (ids: number[]): string[] =>
  ids.flatMap((id) => GENRES[id] ?? []);
