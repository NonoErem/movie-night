import type { Film } from '../films/film.js';

export interface Member {
  id: string;
  name: string;
}

export interface LibraryEntry {
  film: Film;
  onWatchlist: boolean;
  /** Stars from 1 to 5, keyed by member id. */
  ratings: Record<string, number>;
}

export interface Library {
  members: Member[];
  entries: LibraryEntry[];
  /** Which member each signed-in email is. Never sent to browsers. */
  owners?: Record<string, string>;
}

/** The library as one person's browser sees it. */
export interface LibraryView {
  members: Member[];
  entries: LibraryEntry[];
  /** With sign-in on: this account's member, or null until a name is chosen. */
  me?: string | null;
  /** With sign-in on: the members who belong to an account. */
  claimed?: string[];
}
