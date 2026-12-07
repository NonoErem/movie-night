export interface Film {
  id: number;
  title: string;
  year: number | null;
  overview: string;
  genres: string[];
}

export interface FilmSearchResult {
  source: 'sample' | 'tmdb';
  films: Film[];
}
