import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { platformName, platformSearch, WatchService } from './watch.service.js';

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
    expect(await service.platforms('FR')).toEqual([]);
    expect(await service.platformIds({ country: 'FR', platforms: ['Netflix'] })).toBeUndefined();
  });

  it('lists a country\'s platforms, best known first, and finds their TMDB ids, once a day', async () => {
    const fake = vi.fn(async (_url: URL) =>
      Response.json({
        results: [
          { provider_id: 58, provider_name: 'Canal VOD', display_priorities: { FR: 17 } },
          { provider_id: 2285, provider_name: 'JustWatch TV Free', display_priorities: { FR: 4 } },
          { provider_id: 8, provider_name: 'Netflix', display_priorities: { FR: 0, US: 9 } },
          { provider_id: 1796, provider_name: 'Netflix Standard with Ads', display_priorities: { FR: 60 } },
          { provider_id: 381, provider_name: 'Canal+', display_priorities: { FR: 8 } },
        ],
      }),
    );
    vi.stubGlobal('fetch', fake);

    expect((await service.platforms('FR')).map((p) => p.name)).toEqual(['Netflix', 'Canal+', 'Canal VOD']);
    expect(await service.platformIds({ country: 'FR', platforms: ['Netflix', 'Canal VOD', 'Nowhere'] })).toEqual([
      8, 1796, 58,
    ]);
    expect(await service.platformIds({ country: 'FR', platforms: ['Canal+'] })).toEqual([381]);
    expect(fake).toHaveBeenCalledTimes(1);
    expect(fake.mock.calls[0][0].searchParams.get('watch_region')).toBe('FR');
  });

  it('reads a platform search from a request, or refuses it', () => {
    expect(platformSearch(undefined, undefined)).toBeUndefined();
    expect(platformSearch('FR', 'Netflix,Canal+')).toEqual({ country: 'FR', platforms: ['Netflix', 'Canal+'] });
    expect(platformSearch('FR', ['Netflix'])).toEqual({ country: 'FR', platforms: ['Netflix'] });
    for (const [country, platforms] of [['FR', undefined], ['fr', 'Netflix'], ['FR', ''], ['FR', [1]], [undefined, 'Netflix']]) {
      expect(() => platformSearch(country, platforms)).toThrow('Choose a country and platforms');
    }
  });

  it('gives each platform one name', () => {
    expect(platformName('Netflix basic with Ads')).toBe('Netflix');
    expect(platformName('HBO Max Amazon Channel')).toBe('HBO Max');
    expect(platformName('Cine+ OCS Amazon Channel ')).toBe('Cine+ OCS');
    expect(platformName('Canal VOD')).toBe('Canal VOD');
  });
});
