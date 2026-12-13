export interface Film {
  id: number;
  title: string;
  year: number | null;
  overview: string;
  genres: string[];
  /** A TMDB poster. Sample films have none. */
  posterUrl?: string;
  /** Themes beyond genres, such as 'Superhero'. Only on the taste profile's films. */
  tags?: string[];
}

export interface FilmSearchResult {
  source: 'sample' | 'tmdb';
  films: Film[];
  /** Asked for with ?lang=fr: the films' text in that language, keyed by film id. */
  lang?: 'fr';
  translations?: Record<string, { title?: string; overview?: string; posterUrl?: string }>;
}
