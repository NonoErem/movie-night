import { describe, expect, it } from 'vitest';
import { toTenStars, type Library } from './library.js';

describe('toTenStars', () => {
  const film = { id: 1, title: 'Heat', year: 1995, overview: '', genres: [] };

  it('doubles ratings saved out of 5, only once', () => {
    const old: Library = { members: [], entries: [{ film, onWatchlist: false, ratings: { s: 4, a: 1 } }] };

    toTenStars(toTenStars(old));

    expect(old.entries[0].ratings).toEqual({ s: 8, a: 2 });
    expect(old.scale).toBe(10);
  });
});
