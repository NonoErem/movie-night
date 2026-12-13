import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { FilmsService } from '../films/films.service.js';
import type { Library } from './library.js';
import { LibraryService } from './library.service.js';
import type { LibraryStore } from './library.store.js';

const film = (id: number) => ({ id, title: `Film ${id}`, year: 2000, overview: '', genres: [] });

function setUp(entries: Library['entries']) {
  const library: Library = {
    members: [
      { id: 'sam', name: 'Sam' },
      { id: 'alex', name: 'Alex' },
    ],
    owners: { 'sam@example.com': 'sam', 'alex@example.com': 'alex' },
    entries,
  };
  const store = {
    read: async () => structuredClone(library),
    update: async (change: (l: Library) => void) => {
      change(library);
      return structuredClone(library);
    },
  } as LibraryStore;
  return { service: new LibraryService(store, new FilmsService()), library };
}

describe('Resetting tastes', () => {
  beforeEach(() => vi.stubEnv('TMDB_READ_TOKEN', ''));
  afterEach(() => vi.unstubAllEnvs());

  it("removes your ratings and notes, keeps your watchlist and everybody else's", async () => {
    const { service, library } = setUp([
      // Only Sam rated it: it leaves the library.
      { film: film(1), onWatchlist: false, ratings: { sam: 5 }, notes: { sam: 'Great.' } },
      // Alex rated it too: it stays, with Alex's rating and note.
      { film: film(2), onWatchlist: false, ratings: { sam: 2, alex: 6 }, notes: { sam: 'Meh.', alex: 'Loved it.' } },
      // On Sam's watchlist: it stays, without the rating.
      { film: film(3), onWatchlist: true, wantedBy: ['sam'], ratings: { sam: 4 } },
    ]);

    await service.resetTastes('sam', 'sam@example.com');

    expect(library.entries).toEqual([
      { film: film(2), onWatchlist: false, ratings: { alex: 6 }, notes: { alex: 'Loved it.' } },
      { film: film(3), onWatchlist: true, wantedBy: ['sam'], ratings: {} },
    ]);
  });

  it("refuses to reset somebody else's tastes", async () => {
    const { service, library } = setUp([{ film: film(1), onWatchlist: false, ratings: { alex: 5 } }]);
    await expect(service.resetTastes('alex', 'sam@example.com')).rejects.toThrow('You can only rate and vote as yourself.');
    expect(library.entries[0].ratings).toEqual({ alex: 5 });
  });
});
