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
}
