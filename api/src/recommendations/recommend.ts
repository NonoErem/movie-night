import type { Film } from '../films/film.js';
import type { Library, LibraryEntry, Member } from '../library/library.js';

/** A guess for someone with no ratings to go on. */
const NEUTRAL = 3;
/** A viewer expected to give this many stars or fewer rules the film out. */
const VETO = 2;
/** Taken off the score when everyone watching has already rated the film. */
const SEEN_PENALTY = 1;

export interface Suggestion {
  film: Film;
  score: number;
  reasons: string[];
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
  // Name the genre that pulls the guess furthest from neutral.
  const main = genres.reduce((a, b) => (Math.abs(b.stars - NEUTRAL) > Math.abs(a.stars - NEUTRAL) ? b : a));
  const verb = main.stars >= 4 ? 'likes' : main.stars <= VETO ? 'dislikes' : 'is lukewarm on';
  return {
    member,
    stars,
    seen: false,
    reason: `${member.name} ${verb} ${main.genre} (${round(main.stars)}★ on average)`,
  };
}

/** Ranks the watchlist for the people watching, never picking what one of them would hate. */
export function recommend(library: Library, viewers: Member[]): Recommendations {
  const result: Recommendations = { suggestions: [], ruledOut: [] };

  for (const entry of library.entries.filter((e) => e.onWatchlist)) {
    const guesses = viewers.map((member) => guess(member, entry, library.entries));
    const unhappy = guesses.find((g) => g.stars <= VETO);
    if (unhappy) {
      result.ruledOut.push({ film: entry.film, reason: unhappy.reason! });
      continue;
    }

    const seen = guesses.filter((g) => g.seen).length / guesses.length;
    const reasons = guesses.flatMap((g) => g.reason ?? []);
    if (seen === 0) reasons.push('Nobody watching has rated it yet');
    const unknown = guesses.filter((g) => !g.reason).map((g) => g.member.name);
    if (unknown.length) reasons.push(`Not enough ratings yet to judge for ${unknown.join(', ')}`);

    result.suggestions.push({
      film: entry.film,
      score: round(average(guesses.map((g) => g.stars)) - seen * SEEN_PENALTY),
      reasons,
    });
  }

  result.suggestions.sort((a, b) => b.score - a.score || a.film.title.localeCompare(b.film.title));
  return result;
}
