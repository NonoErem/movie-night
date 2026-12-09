import { describe, expect, it } from 'vitest';
import { rescaleRatings, type Library } from './library.js';

describe('rescaleRatings', () => {
  const film = { id: 1, title: 'Heat', year: 1995, overview: '', genres: [] };
  const library = (ratings: Record<string, number>, scale?: number): Library => ({
    members: [],
    entries: [{ film, onWatchlist: false, ratings }],
    ...(scale && { scale }),
  });

  it('moves ratings saved out of 5 onto 7, keeping the best and the worst', () => {
    const old = library({ best: 5, good: 4, middle: 3, worst: 1 });

    rescaleRatings(old);

    expect(old.entries[0].ratings).toEqual({ best: 7, good: 6, middle: 4, worst: 1 });
    expect(old.scale).toBe(7);
  });

  it('moves ratings saved out of 10 onto 7', () => {
    const old = library({ best: 10, good: 8, worst: 1 }, 10);

    rescaleRatings(old);

    expect(old.entries[0].ratings).toEqual({ best: 7, good: 6, worst: 1 });
  });

  it('leaves ratings already out of 7 alone, however often it runs', () => {
    const current = library({ a: 5 }, 7);

    rescaleRatings(rescaleRatings(current));

    expect(current.entries[0].ratings).toEqual({ a: 5 });
  });
});
