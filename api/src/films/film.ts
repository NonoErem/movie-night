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
  /** The saga it belongs to (TMDB collection id), such as Harry Potter. Only on the taste profile's films. */
  collection?: number;
}

/** The languages the app is offered in, besides English, with TMDB's code for each. */
export const TRANSLATIONS = { fr: 'fr-FR' } as const;

export type TranslationLanguage = keyof typeof TRANSLATIONS;

/** What differs from the English film. A missing field means "keep the English one". */
export interface FilmTranslation {
  title?: string;
  overview?: string;
  posterUrl?: string;
}

export interface FilmSearchResult {
  source: 'sample' | 'tmdb';
  films: Film[];
  /** With ?lang=fr: the films' text in that language, so the screen need not show English first. */
  lang?: TranslationLanguage;
  translations?: Record<number, FilmTranslation>;
}
