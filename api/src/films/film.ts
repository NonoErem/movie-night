export interface Film {
  id: number;
  title: string;
  year: number | null;
  overview: string;
  genres: string[];
  /** A TMDB poster. Sample films have none. */
  posterUrl?: string;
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
}
