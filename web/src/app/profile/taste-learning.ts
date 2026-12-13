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

/**
 * From 1 down: how new this film's genres are to the profile. A genre never shown gives 1, one shown
 * twice 0.5. A film counts as its least shown genre, so one new genre is enough to bring it forward.
 */
export function variety(counts: SkipCounts, film: Film): number {
  return Math.max(
    0,
    ...film.genres.map((genre) => {
      const { rated, skipped } = counts[genre] ?? { rated: 0, skipped: 0 };
      return 1 / (1 + (rated + skipped) / 2);
    }),
  );
}

/** At most this many films of one saga, such as Harry Potter. */
export const SAGA_LIMIT = 2;

/** Leaves out films of sagas already shown SAGA_LIMIT times. */
export function withoutFullSagas(candidates: readonly Film[], shown: readonly Film[]): Film[] {
  const count = new Map<number, number>();
  for (const film of shown) {
    if (film.collection) count.set(film.collection, (count.get(film.collection) ?? 0) + 1);
  }
  return candidates.filter((film) => !film.collection || (count.get(film.collection) ?? 0) < SAGA_LIMIT);
}

/** Each place further down the list counts a little less, so the list order still matters. */
const DECAY = 0.95;

/**
 * The film to show next: early in the list, of a kind this person tends to have seen, and of genres
 * the profile has seen little of, so ten films cover many tastes.
 */
export function pickNext(candidates: readonly Film[], counts: SkipCounts): Film | undefined {
  let best: Film | undefined;
  let bestScore = -1;
  candidates.forEach((film, index) => {
    const score = likelihood(counts, film) * (film.genres.length ? variety(counts, film) : 1) * DECAY ** index;
    if (score > bestScore) {
      best = film;
      bestScore = score;
    }
  });
  return best;
}

/** Two famous films, then a less famous one, then one of the genre being explored, and so on. */
export function interleave(famous: readonly Film[], lesser: readonly Film[], genre: readonly Film[] = []): Film[] {
  const mixed: Film[] = [];
  let f = 0;
  let l = 0;
  let g = 0;
  while (f < famous.length || l < lesser.length || g < genre.length) {
    for (let i = 0; i < 2 && f < famous.length; i++) mixed.push(famous[f++]);
    if (l < lesser.length) mixed.push(lesser[l++]);
    if (g < genre.length) mixed.push(genre[g++]);
  }
  return mixed;
}
