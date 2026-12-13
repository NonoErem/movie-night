import { Film } from '../films/film';

/** How often someone rated or skipped films of one genre or theme. */
export interface TagCount {
  rated: number;
  skipped: number;
}
export type SkipCounts = Record<string, TagCount>;

/** A film's genres and themes, such as 'Superhero'. */
export const tagsOf = (film: Film): string[] => [...film.genres, ...(film.tags ?? [])];

export function counted(counts: SkipCounts, film: Film, answer: keyof TagCount): SkipCounts {
  const next = { ...counts };
  for (const tag of tagsOf(film)) {
    const count = next[tag] ?? { rated: 0, skipped: 0 };
    next[tag] = { ...count, [answer]: count[answer] + 1 };
  }
  return next;
}

/** One skip may be chance: a kind of film counts as skipped from this many skips. */
const SKIPS_TO_LEARN = 2;

/**
 * From 1 down to near 0: how likely this person is to know films like this one. A tag stays at 1
 * until it is skipped twice (0.5), then each skip lowers it and each rating raises it back. A film
 * counts as its least known tag, so skipping superhero films ranks every superhero film lower.
 */
export function likelihood(counts: SkipCounts, film: Film): number {
  return Math.min(
    1,
    ...tagsOf(film).map((tag) => {
      const { rated, skipped } = counts[tag] ?? { rated: 0, skipped: 0 };
      return skipped < SKIPS_TO_LEARN ? 1 : (rated + 2) / (rated + skipped + 2);
    }),
  );
}

/** Each place further down the list counts a little less, so the list order still matters. */
const DECAY = 0.95;

/** The film to show next: early in the list, and of a kind this person tends to have seen. */
export function pickNext(candidates: readonly Film[], counts: SkipCounts): Film | undefined {
  let best: Film | undefined;
  let bestScore = -1;
  candidates.forEach((film, index) => {
    const score = likelihood(counts, film) * DECAY ** index;
    if (score > bestScore) {
      best = film;
      bestScore = score;
    }
  });
  return best;
}

/** Two famous films, then a less famous one, and so on. */
export function interleave(famous: readonly Film[], lesser: readonly Film[]): Film[] {
  const mixed: Film[] = [];
  let f = 0;
  let l = 0;
  while (f < famous.length || l < lesser.length) {
    for (let i = 0; i < 2 && f < famous.length; i++) mixed.push(famous[f++]);
    if (l < lesser.length) mixed.push(lesser[l++]);
  }
  return mixed;
}
