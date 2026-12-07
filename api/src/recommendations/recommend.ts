import type { Film } from '../films/film.js';
import type { Library, LibraryEntry, Member } from '../library/library.js';

/** A guess for someone with no ratings to go on. */
const NEUTRAL = 3;
/** A viewer expected to give this many stars or fewer rules the film out. */
const VETO = 2;
/** Taken off, once, when a viewer dislikes any genre of a film they have not rated. */
const DISLIKE_PENALTY = 1;
/** Added to a film somebody put on the watchlist. */
const WATCHLIST_BONUS = 0.5;
/** How many suggestions are returned, and how many places are kept for new films. */
const MAX_SUGGESTIONS = 10;
const NEW_PLACES = 3;
/** Taken off the score when everyone watching has already rated the film. */
const SEEN_PENALTY = 1;

export interface Suggestion {
  film: Film;
  score: number;
  reasons: string[];
  onWatchlist: boolean;
}

export interface Recommendations {
  suggestions: Suggestion[];
  ruledOut: { film: Film; reason: string }[];
}

interface Guess {
  member: Member;
  stars: number;
  reason: string | null;
  seen: boolean;
  dislikesGenre?: boolean;
}

const average = (values: number[]) => values.reduce((a, b) => a + b, 0) / values.length;
const round = (value: number) => Math.round(value * 10) / 10;

/**
 * Guesses what one member would think of a film: their own rating if they gave one,
 * otherwise the average of their ratings for each of its genres.
 */
function guess(member: Member, entry: LibraryEntry, entries: LibraryEntry[]): Guess {
  const own = entry.ratings[member.id];
  if (own) {
    return { member, stars: own, seen: true, reason: `${member.name} rated it ${own}★` };
  }

  const genres = entry.film.genres.flatMap((genre) => {
    const stars = entries
      .filter((e) => e.film.genres.includes(genre))
      .flatMap((e) => e.ratings[member.id] ?? []);
    return stars.length ? [{ genre, stars: average(stars) }] : [];
  });
  if (!genres.length) {
    return { member, stars: NEUTRAL, seen: false, reason: null };
  }

  const stars = average(genres.map((g) => g.stars));
  // Name a disliked genre if there is one, otherwise the one furthest from neutral.
  const lowest = genres.reduce((a, b) => (b.stars < a.stars ? b : a));
  const dislikesGenre = lowest.stars <= VETO;
  const main = dislikesGenre
    ? lowest
    : genres.reduce((a, b) => (Math.abs(b.stars - NEUTRAL) > Math.abs(a.stars - NEUTRAL) ? b : a));
  const verb = main.stars >= 4 ? 'likes' : main.stars <= VETO ? 'dislikes' : 'is lukewarm on';
  return {
    member,
    stars,
    seen: false,
    dislikesGenre,
    reason: `${member.name} ${verb} ${main.genre} (${round(main.stars)}★ on average)`,
  };
}

/**
 * Films to consider: the watchlist, plus films no viewer has rated, taken from the
 * library and from the catalogue.
 */
function candidates(library: Library, viewers: Member[], catalogue: Film[]): LibraryEntry[] {
  const known = new Set(library.entries.map((e) => e.film.id));
  const unseen = (entry: LibraryEntry) => viewers.every((m) => !entry.ratings[m.id]);
  return [
    ...library.entries.filter((e) => e.onWatchlist || unseen(e)),
    ...catalogue
      .filter((film) => !known.has(film.id))
      .map((film) => ({ film, onWatchlist: false, ratings: {} })),
  ];
}

const byScore = (a: Suggestion, b: Suggestion) =>
  b.score - a.score || a.film.title.localeCompare(b.film.title);

/** The best suggestions, keeping a few places for films that are not on the watchlist. */
function shortlist(all: Suggestion[]): Suggestion[] {
  const sorted = [...all].sort(byScore);
  const kept = sorted.filter((s) => !s.onWatchlist).slice(0, NEW_PLACES);
  const others = sorted.filter((s) => !kept.includes(s)).slice(0, MAX_SUGGESTIONS - kept.length);
  return [...kept, ...others].sort(byScore);
}

/** Ranks films for the people watching, never picking what one of them would hate. */
export function recommend(library: Library, viewers: Member[], catalogue: Film[] = []): Recommendations {
  const suggestions: Suggestion[] = [];
  const ruledOut: Recommendations['ruledOut'] = [];

  for (const entry of candidates(library, viewers, catalogue)) {
    const { film, onWatchlist } = entry;
    const guesses = viewers.map((member) => guess(member, entry, library.entries));
    const unhappy = guesses.find((g) => g.stars <= VETO);
    if (unhappy) {
      // Only explain rejections of films somebody asked for.
      if (onWatchlist) ruledOut.push({ film, reason: unhappy.reason! });
      continue;
    }

    const seen = guesses.filter((g) => g.seen).length / guesses.length;
    const reasons = guesses.flatMap((g) => g.reason ?? []);
    if (onWatchlist) reasons.unshift('On your watchlist');
    if (seen === 0) reasons.push('Nobody watching has rated it yet');
    const unknown = guesses.filter((g) => !g.reason).map((g) => g.member.name);
    if (unknown.length) reasons.push(`Not enough ratings yet to judge for ${unknown.join(', ')}`);

    const bonus = onWatchlist ? WATCHLIST_BONUS : 0;
    const penalty = guesses.some((g) => g.dislikesGenre) ? DISLIKE_PENALTY : 0;
    suggestions.push({
      film,
      onWatchlist,
      score: round(average(guesses.map((g) => g.stars)) + bonus - penalty - seen * SEEN_PENALTY),
      reasons,
    });
  }

  return { suggestions: shortlist(suggestions), ruledOut };
}
