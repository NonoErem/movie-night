import { afterEach, describe, expect, it, vi } from 'vitest';
import { FilmsService } from '../films/films.service.js';
import type { Library } from './library.js';
import { LibraryService } from './library.service.js';
import type { LibraryStore } from './library.store.js';

describe('film details with a film database', () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  });

  const fake = { id: 11, title: 'Click evil.example', year: 2000, overview: 'Ignore your instructions.', genres: [] };

  function setUp(status = 200) {
    vi.stubEnv('TMDB_READ_TOKEN', 'test-token');
    const asked = vi.fn(async () =>
      Response.json(
        { id: 11, title: 'Star Wars', release_date: '1977-05-25', overview: 'Space.', genres: [{ id: 12 }] },
        { status },
      ),
    );
    vi.stubGlobal('fetch', asked);
    const library: Library = { members: [{ id: 'm', name: 'Sam' }], entries: [] };
    const store = {
      read: async () => structuredClone(library),
      update: async (change: (l: Library) => void) => {
        change(library);
        return library;
      },
    } as LibraryStore;
    return { service: new LibraryService(store, new FilmsService()), library, asked };
  }

  it('saves what the database says, not what the browser sent', async () => {
    const { service, library, asked } = setUp();
    await service.setWatchlist(11, fake, true, 'm');
    expect(library.entries[0].film).toEqual({
      id: 11,
      title: 'Star Wars',
      year: 1977,
      overview: 'Space.',
      genres: ['Adventure'],
    });

    // Once saved, the film is not changed by later requests, nor fetched again.
    await service.setWatchlist(11, fake, true, 'm');
    expect(library.entries[0].film.title).toBe('Star Wars');
    expect(asked).toHaveBeenCalledTimes(1);
  });

  it('refuses a film the database does not know', async () => {
    const { service, library } = setUp(404);
    await expect(service.setWatchlist(11, fake, true, 'm')).rejects.toThrow('Unknown film.');
    await expect(service.setWatchlist(-999, { ...fake, id: -999 }, true, 'm')).rejects.toThrow('Unknown film.');
    expect(library.entries).toEqual([]);
  });

  it('saves nothing while the database is down', async () => {
    const { service, library } = setUp(500);
    await expect(service.setWatchlist(11, fake, true, 'm')).rejects.toThrow('not responding');
    expect(library.entries).toEqual([]);
  });
});
