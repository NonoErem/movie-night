import type { Film } from '../films/film.js';

export interface Member {
  id: string;
  name: string;
}

export interface LibraryEntry {
  film: Film;
  /** True when anybody wants to see it: wantedBy is not empty. */
  onWatchlist: boolean;
  /** Who put it on their watchlist, by member id. Missing on films saved before watchlists were per person. */
  wantedBy?: string[];
  /** Stars from 1 to MAX_STARS, keyed by member id. */
  ratings: Record<string, number>;
  /** Why each member liked or disliked it, keyed by member id. Only its author may read it. */
  notes?: Record<string, string>;
}

export const MAX_NOTE_LENGTH = 300;

/** Who wants a film. An old entry without wantedBy counts as wanted by everybody, as it used to be. */
export function wanters(entry: LibraryEntry, everybody: readonly string[]): string[] {
  return entry.wantedBy ?? (entry.onWatchlist ? [...everybody] : []);
}

/**
 * A set of people who know each other. With sign-in on, an account only receives itself and the
 * people it shares a group with. The films stay shared.
 */
export interface Group {
  id: string;
  name: string;
  memberIds: string[];
  /** Whoever has it can join the group. Only members receive it. */
  code?: string;
  /** The member who made it: only they can delete it. Groups made before this have none. */
  ownerId?: string;
}

/** A group as an account sees it. */
export interface GroupView extends Group {
  /** With sign-in on: whether this account may delete it. */
  canDelete?: boolean;
}

export const MAX_GROUPS = 20;

export interface Library {
  members: Member[];
  entries: LibraryEntry[];
  groups?: Group[];
  /** Which member each signed-in email is. Never sent to browsers. */
  owners?: Record<string, string>;
  /** What the saved ratings are out of. Missing means 5, the first scale. */
  scale?: number;
}

/** What a rating is out of, and how many stars the screens show. */
export const MAX_STARS = 7;

/**
 * Puts saved ratings on the current scale, once. A library records what its ratings are out
 * of; one saved before that was out of 5.
 */
export function rescaleRatings(library: Library): Library {
  const from = library.scale ?? 5;
  if (from !== MAX_STARS) {
    for (const { ratings } of library.entries) {
      for (const member in ratings) {
        ratings[member] = Math.min(MAX_STARS, Math.max(1, Math.round((ratings[member] * MAX_STARS) / from)));
      }
    }
  }
  library.scale = MAX_STARS;
  return library;
}

/** The library as one person's browser sees it. */
export interface LibraryView {
  members: Member[];
  entries: LibraryEntry[];
  groups: GroupView[];
  /** With sign-in on: this account's member, or null until a name is chosen. */
  me?: string | null;
  /** With sign-in on: the members who belong to an account. */
  claimed?: string[];
}
