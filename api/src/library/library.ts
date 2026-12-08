import type { Film } from '../films/film.js';

export interface Member {
  id: string;
  name: string;
}

export interface LibraryEntry {
  film: Film;
  onWatchlist: boolean;
  /** Stars from 1 to 10, keyed by member id. */
  ratings: Record<string, number>;
}

export interface Library {
  members: Member[];
  entries: LibraryEntry[];
  /** Which member each signed-in email is. Never sent to browsers. */
  owners?: Record<string, string>;
  /** Set once the ratings are out of 10. */
  scale?: 10;
}

/** Ratings used to be out of 5. A library saved then has no `scale`: double them, once. */
export function toTenStars(library: Library): Library {
  if (library.scale !== 10) {
    for (const { ratings } of library.entries) {
      for (const member in ratings) ratings[member] *= 2;
    }
    library.scale = 10;
  }
  return library;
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
