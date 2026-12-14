import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { platformName, WatchService } from './watch.service.js';

const provider = (provider_name: string, display_priority: number) => ({
  provider_name,
  display_priority,
  logo_path: `/${display_priority}.png`,
});

describe('WatchService', () => {
  let service: WatchService;

  beforeEach(() => {
    vi.stubEnv('TMDB_READ_TOKEN', 'test-token');
    service = new WatchService();
  });
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  });

  it('says where a film can be watched in one country, each platform once, best known first', async () => {
    const fake = vi.fn(async (_url: URL) =>
      Response.json({
        results: {
          FR: {
            link: 'https://www.themoviedb.org/movie/129/watch?locale=FR',
            flatrate: [provider('Netflix Standard with Ads', 90), provider('Netflix', 1)],
            free: [provider('Arte', 10)],
            rent: [provider('Canal VOD', 17), provider('Orange VOD', 13)],
          },
          US: { flatrate: [provider('Max', 2)] },
        },
      }),
    );
    vi.stubGlobal('fetch', fake);

    const options = await service.options([129], 'FR');

    expect(options).toEqual({
      129: {
        link: 'https://www.themoviedb.org/movie/129/watch?locale=FR',
        stream: [
          { name: 'Netflix', logoUrl: 'https://image.tmdb.org/t/p/w92/1.png' },
          { name: 'Arte', logoUrl: 'https://image.tmdb.org/t/p/w92/10.png' },
        ],
        rent: [
          { name: 'Orange VOD', logoUrl: 'https://image.tmdb.org/t/p/w92/13.png' },
          { name: 'Canal VOD', logoUrl: 'https://image.tmdb.org/t/p/w92/17.png' },
        ],
        buy: [],
      },
    });
    expect(fake.mock.calls[0][0].pathname).toBe('/3/movie/129/watch/providers');
  });

  it('asks TMDB once a day for each film and country, and leaves out films it cannot answer for', async () => {
    const fake = vi.fn(async (url: URL) =>
      url.pathname.includes('/movie/1/') ? Response.json({ results: {} }) : new Response('', { status: 500 }),
    );
    vi.stubGlobal('fetch', fake);

    expect(await service.options([1, 2], 'FR')).toEqual({ 1: { stream: [], rent: [], buy: [] } });
    await service.options([1], 'FR');
    expect(fake.mock.calls.filter(([url]) => url.pathname.includes('/movie/1/'))).toHaveLength(1);

    await service.options([1], 'BE');
    expect(fake.mock.calls.filter(([url]) => url.pathname.includes('/movie/1/'))).toHaveLength(2);
  });

  it('lists the countries JustWatch covers, once', async () => {
    const fake = vi.fn(async () =>
      Response.json({ results: [{ iso_3166_1: 'FR' }, { iso_3166_1: 'BE' }] }),
    );
    vi.stubGlobal('fetch', fake);

    expect(await service.countries()).toEqual(['BE', 'FR']);
    expect(await service.countries()).toEqual(['BE', 'FR']);
    expect(fake).toHaveBeenCalledTimes(1);
  });

  it('knows nothing without a token', async () => {
    vi.stubEnv('TMDB_READ_TOKEN', '');
    expect(await service.options([1], 'FR')).toEqual({});
    expect(await service.countries()).toEqual([]);
  });

  it('gives each platform one name', () => {
    expect(platformName('Netflix basic with Ads')).toBe('Netflix');
    expect(platformName('HBO Max Amazon Channel')).toBe('HBO Max');
    expect(platformName('Canal VOD')).toBe('Canal VOD');
  });
});
