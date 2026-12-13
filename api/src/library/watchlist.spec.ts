import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { FilmsService } from '../films/films.service.js';
import type { Library } from './library.js';
import { LibraryService } from './library.service.js';
import type { LibraryStore } from './library.store.js';

const film = (id: number) => ({ id, title: `Film ${id}`, year: 2000, overview: '', genres: [] });

/** Sam and Kid share a group. Alex is on their own. */
function setUp(entries: Library['entries']) {
  const library: Library = {
    members: [
      { id: 'sam', name: 'Sam' },
      { id: 'alex', name: 'Alex' },
      { id: 'kid', name: 'Kid' },
    ],
    owners: { 'sam@example.com': 'sam', 'alex@example.com': 'alex' },
    groups: [{ id: 'family', name: 'Family', memberIds: ['sam', 'kid'], code: 'abc' }],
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

describe('Personal watchlists', () => {
  beforeEach(() => {
    vi.stubEnv('TMDB_READ_TOKEN', '');
    vi.stubEnv('FIREBASE_API_KEY', 'key');
    vi.stubEnv('GOOGLE_CLOUD_PROJECT', 'project');
    vi.stubEnv('ALLOWED_EMAILS', 'sam@example.com,alex@example.com');
  });
  afterEach(() => vi.unstubAllEnvs());

  it("shows only the wishes of people you can see, and hides a film nobody you see wants", async () => {
    const { service, library } = setUp([
      { film: film(1), onWatchlist: true, wantedBy: ['alex'], ratings: {} },
      { film: film(2), onWatchlist: true, wantedBy: ['alex', 'kid'], ratings: {} },
    ]);
    const sam = service.view(library, 'sam@example.com');
    expect(sam.entries.map((e) => e.film.id)).toEqual([2]);
    expect(sam.entries[0]).toMatchObject({ onWatchlist: true, wantedBy: ['kid'] });

    const alex = service.view(library, 'alex@example.com');
    expect(alex.entries.map((e) => e.wantedBy)).toEqual([['alex'], ['alex']]);
  });

  it("changes only your own list, whoever you claim to be", async () => {
    const { service, library } = setUp([{ film: film(1), onWatchlist: true, wantedBy: ['kid'], ratings: {} }]);
    await service.setWatchlist(1, film(1), true, 'kid', 'alex@example.com');
    expect(library.entries[0].wantedBy).toEqual(['kid', 'alex']);

    await service.setWatchlist(1, film(1), false, 'kid', 'alex@example.com');
    expect(library.entries[0]).toMatchObject({ onWatchlist: true, wantedBy: ['kid'] });
  });

  it('drops a film once nobody wants it or rated it', async () => {
    const { service, library } = setUp([{ film: film(1), onWatchlist: true, wantedBy: ['sam'], ratings: {} }]);
    await service.setWatchlist(1, film(1), false, undefined, 'sam@example.com');
    expect(library.entries).toEqual([]);
  });

  it('gives the old shared watchlist to the starting group', async () => {
    const { service, library } = setUp([{ film: film(1), onWatchlist: true, ratings: {} }]);
    await service.getFor('sam@example.com');
    expect(library.entries[0].wantedBy).toEqual(['sam', 'kid']);
  });
});
