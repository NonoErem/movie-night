/** TMDB's movie genres. Search results only carry the ids. */
const GENRES: Record<number, string> = {
  28: 'Action', 12: 'Adventure', 16: 'Animation', 35: 'Comedy', 80: 'Crime',
  99: 'Documentary', 18: 'Drama', 10751: 'Family', 14: 'Fantasy', 36: 'History',
  27: 'Horror', 10402: 'Music', 9648: 'Mystery', 10749: 'Romance',
  878: 'Science Fiction', 10770: 'TV Movie', 53: 'Thriller', 10752: 'War', 37: 'Western',
};

/** Every genre name, for checking what a browser asks for. */
export const GENRE_NAMES: readonly string[] = Object.values(GENRES);

export const genreIds = (names: string[]): number[] =>
  Object.entries(GENRES).flatMap(([id, name]) => (names.includes(name) ? [Number(id)] : []));

export const genreNames = (ids: number[]): string[] =>
  ids.flatMap((id) => GENRES[id] ?? []);
