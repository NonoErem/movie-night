export interface Film {
  id: number;
  title: string;
  year: number | null;
  overview: string;
  genres: string[];
  /** A TMDB poster. Sample films have none. */
  posterUrl?: string;
}

export interface FilmSearchResult {
  source: 'sample' | 'tmdb';
  films: Film[];
}
