import type { Vectors } from '../embeddings/embeddings.service.js';
import type { Film } from '../films/film.js';
import type { Library, LibraryEntry, Member } from '../library/library.js';
import type { Taste, Tastes, WhyLanguage } from '../taste/taste.js';

/** A guess for someone with no ratings to go on. */
const NEUTRAL = 4;
/** At or above this, a genre or film counts as liked. */
const LIKE = 5;
/** A viewer expected to give this many stars or fewer rules the film out. */
const VETO = 2;
/** Taken off, once, when a viewer dislikes any genre of a film they have not rated. */
const DISLIKE_PENALTY = 1.5;
/** Added to a film somebody put on the watchlist. */
const WATCHLIST_BONUS = 0.7;
/** How many suggestions are returned, and how many places are kept for new films. */
const MAX_SUGGESTIONS = 10;
const NEW_PLACES = 3;
/** Taken off the score when everyone watching has already rated the film. */
const SEEN_PENALTY = 1.5;
/** Gemini only gets a say once a viewer has rated this many films. */
const MIN_RATED = 3;
/** What a viewer's own notes say counts for this many of the other opinions. */
const NOTE_WEIGHT = 2;
/** How many of the viewer's closest films are compared. */
const NEIGHBOURS = 3;
/** The lower this is, the more the closest film outweighs the others. */
const SHARPNESS = 0.05;

/** Why a film was ranked as it was. Sent as data so each screen can word it in its own language. */
export type Reason =
  | { key: 'onWatchlist' | 'unrated' }
  | { key: 'rated'; name: string; stars: number }
  | { key: 'likes' | 'dislikes' | 'lukewarm'; name: string; genre: string; stars: number }
  | { key: 'closest'; name: string; filmId: number; title: string; stars: number }
  | { key: 'unknown'; names: string[] }
  | { key: 'taste'; name: string; stars: number; why: Record<WhyLanguage, string> };

export interface Suggestion {
  film: Film;
  score: number;
  reasons: Reason[];
  onWatchlist: boolean;
}

export interface Recommendations {
  suggestions: Suggestion[];
  ruledOut: { film: Film; reasons: Reason[] }[];
}

interface Guess {
  member: Member;
  stars: number;
  reasons: Reason[];
  seen: boolean;
  dislikesGenre?: boolean;
}

const average = (values: number[]) => values.reduce((a, b) => a + b, 0) / values.length;
const round = (value: number) => Math.round(value * 10) / 10;

/** How alike two vectors are: 1 means identical. */
function similarity(a: number[], b: number[]): number {
  const dot = (x: number[], y: number[]) => x.reduce((sum, value, i) => sum + value * y[i], 0);
  return dot(a, b) / Math.sqrt(dot(a, a) * dot(b, b));
}

/** What a member thought of the films whose stories are closest to this one. */
function closest(member: Member, film: Film, entries: LibraryEntry[], vectors: Vectors) {
  const target = vectors.get(film.id);
  if (!target) return null;
  const rated = entries
    .flatMap((e) => {
      const stars = e.ratings[member.id];
      const vector = vectors.get(e.film.id);
      if (!stars || !vector || e.film.id === film.id) return [];
      return [{ filmId: e.film.id, title: e.film.title, stars, likeness: similarity(target, vector) }];
    })
    .sort((a, b) => b.likeness - a.likeness);
  if (rated.length < MIN_RATED) return null;

  const near = rated.slice(0, NEIGHBOURS);
  const weights = near.map((n) => Math.exp((n.likeness - near[0].likeness) / SHARPNESS));
  const total = weights.reduce((a, b) => a + b, 0);
  const stars = near.reduce((sum, n, i) => sum + n.stars * weights[i], 0) / total;
  return { stars, filmId: near[0].filmId, title: near[0].title, rating: near[0].stars };
}

/** The average of a member's ratings for each genre of a film. */
function byGenre(member: Member, film: Film, entries: LibraryEntry[]) {
  const genres = film.genres.flatMap((genre) => {
    const stars = entries
      .filter((e) => e.film.genres.includes(genre))
      .flatMap((e) => e.ratings[member.id] ?? []);
    return stars.length ? [{ genre, stars: average(stars) }] : [];
  });
  if (!genres.length) return null;

  // Name a disliked genre if there is one, otherwise the one furthest from neutral.
  const lowest = genres.reduce((a, b) => (b.stars < a.stars ? b : a));
  const dislikesGenre = lowest.stars <= VETO;
  const main = dislikesGenre
    ? lowest
    : genres.reduce((a, b) => (Math.abs(b.stars - NEUTRAL) > Math.abs(a.stars - NEUTRAL) ? b : a));
  const key = main.stars >= LIKE ? 'likes' : main.stars <= VETO ? 'dislikes' : 'lukewarm';
  return {
    stars: average(genres.map((g) => g.stars)),
    dislikesGenre,
    reason: { key, name: member.name, genre: main.genre, stars: round(main.stars) } as const,
  };
}

/**
 * Guesses what one member would think of a film: their own rating if they gave one,
 * otherwise the average of what its genres and its closest films suggest.
 */
function guess(member: Member, entry: LibraryEntry, entries: LibraryEntry[], vectors: Vectors, taste?: Taste): Guess {
  const own = entry.ratings[member.id];
  if (own) {
    return { member, stars: own, seen: true, reasons: [{ key: 'rated', name: member.name, stars: own }] };
  }

  const genre = byGenre(member, entry.film, entries);
  const story = closest(member, entry.film, entries, vectors);
  const opinions: [number, number][] = [];
  if (genre) opinions.push([genre.stars, 1]);
  if (story) opinions.push([story.stars, 1]);
  if (taste) opinions.push([taste.stars, NOTE_WEIGHT]);
  const weights = opinions.reduce((sum, [, weight]) => sum + weight, 0);
  // Someone who wrote that they would dislike this kind of film rules it out on their word.
  const stars =
    taste && taste.stars <= VETO
      ? taste.stars
      : weights
        ? opinions.reduce((sum, [value, weight]) => sum + value * weight, 0) / weights
        : NEUTRAL;
  const reasons: Reason[] = [];
  if (taste) reasons.push({ key: 'taste', name: member.name, stars: taste.stars, why: taste.why });
  if (genre) reasons.push(genre.reason);
  if (story) {
    const { filmId, title, rating } = story;
    reasons.push({ key: 'closest', name: member.name, filmId, title, stars: rating });
  }
  return { member, stars, seen: false, dislikesGenre: genre?.dislikesGenre, reasons };
}

/**
 * Films to consider: the watchlist, plus films no viewer has rated, taken from the
 * library and from the catalogue.
 */
function candidates(library: Library, viewers: Member[], catalogue: Film[]): LibraryEntry[] {
  // Matched by title and year too, because a sample film and its TMDB twin have different ids.
  const name = (film: Film) => `${film.title.toLowerCase()} ${film.year}`;
  const known = new Set(library.entries.flatMap((e) => [e.film.id, name(e.film)]));
  const unseen = (entry: LibraryEntry) => viewers.every((m) => !entry.ratings[m.id]);
  return [
    ...library.entries.filter((e) => e.onWatchlist || unseen(e)),
    ...catalogue
      .filter((film) => !known.has(film.id) && !known.has(name(film)))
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
export function recommend(
  library: Library,
  viewers: Member[],
  catalogue: Film[] = [],
  vectors: Vectors = new Map(),
  tastes: Tastes = new Map(),
  /** Leaves other films out, such as those on none of the family's platforms. */
  keep: (film: Film) => boolean = () => true,
): Recommendations {
  const suggestions: Suggestion[] = [];
  const ruledOut: Recommendations['ruledOut'] = [];

  for (const entry of candidates(library, viewers, catalogue)) {
    const { film, onWatchlist } = entry;
    if (!keep(film)) continue;
    const guesses = viewers.map((member) => guess(member, entry, library.entries, vectors, tastes.get(film.id)?.get(member.id)));
    const unhappy = guesses.find((g) => g.stars <= VETO);
    if (unhappy) {
      // Only explain rejections of films somebody asked for.
      if (onWatchlist) ruledOut.push({ film, reasons: unhappy.reasons });
      continue;
    }

    const seen = guesses.filter((g) => g.seen).length / guesses.length;
    const reasons = guesses.flatMap((g) => g.reasons);
    if (onWatchlist) reasons.unshift({ key: 'onWatchlist' });
    if (seen === 0) reasons.push({ key: 'unrated' });
    const unknown = guesses.filter((g) => !g.reasons.length).map((g) => g.member.name);
    if (unknown.length) reasons.push({ key: 'unknown', names: unknown });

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
