import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { FilmsService } from './films.service.js';

describe('FilmsService', () => {
  // A new service for each test: it remembers what TMDB said.
  let service: FilmsService;

  beforeEach(() => {
    vi.stubEnv('TMDB_READ_TOKEN', '');
    service = new FilmsService();
  });
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  });

  it('searches sample films ignoring case and accents', async () => {
    const result = await service.search('  AMELIE ');
    expect(result.source).toBe('sample');
    expect(result.films.map((f) => f.title)).toEqual(['Amélie']);
  });

  it('maps TMDB results when a token is set', async () => {
    vi.stubEnv('TMDB_READ_TOKEN', 'test-token');
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(
      Response.json({ results: [{ id: 9, title: 'Heat', release_date: '1995-12-15', overview: 'Cops.', genre_ids: [80, 53] }] }),
    ));

    expect(await service.search('heat')).toEqual({
      source: 'tmdb',
      films: [{ id: 9, title: 'Heat', year: 1995, overview: 'Cops.', genres: ['Crime', 'Thriller'] }],
    });
  });

  it('discovers popular films in the liked genres', async () => {
    vi.stubEnv('TMDB_READ_TOKEN', 'test-token');
    const fake = vi.fn().mockResolvedValue(Response.json({ results: [] }));
    vi.stubGlobal('fetch', fake);

    await service.discover(['Comedy', 'Crime']);

    const url = fake.mock.calls[0][0] as URL;
    expect(url.pathname).toBe('/3/discover/movie');
    expect(url.searchParams.get('with_genres')).toBe('35|80');
    expect(url.searchParams.get('without_genres')).toBeNull();
  });

  it('leaves out the genres nobody wants tonight', async () => {
    vi.stubEnv('TMDB_READ_TOKEN', 'test-token');
    const fake = vi.fn(async (_url: URL) => Response.json({ results: [] }));
    vi.stubGlobal('fetch', fake);

    await service.discover(['Comedy'], { country: 'FR', platformIds: [8] }, ['Animation', 'Horror']);

    // Both the liked genres and the any-genre lists.
    expect(fake.mock.calls.map(([url]) => url.searchParams.get('without_genres'))).toEqual(['16,27', '16,27']);
  });

  it('discovers films on the family\'s platforms, in the liked genres and in any genre', async () => {
    vi.stubEnv('TMDB_READ_TOKEN', 'test-token');
    const movie = (id: number) => ({ id, title: `Film ${id}`, overview: '' });
    const fake = vi.fn(async (url: URL) =>
      Response.json({ results: url.searchParams.has('with_genres') ? [movie(1), movie(2)] : [movie(2), movie(3)] }),
    );
    vi.stubGlobal('fetch', fake);

    const films = await service.discover(['Comedy'], { country: 'FR', platformIds: [8, 1796] });

    expect(films.map((film) => film.id)).toEqual([1, 2, 3]);
    for (const [url] of fake.mock.calls) {
      expect(url.searchParams.get('watch_region')).toBe('FR');
      expect(url.searchParams.get('with_watch_providers')).toBe('8|1796');
    }
    expect(fake.mock.calls.map(([url]) => url.searchParams.get('with_genres'))).toEqual(['35', null]);
  });

  it('lists the films most people have seen, page by page', async () => {
    vi.stubEnv('TMDB_READ_TOKEN', 'test-token');
    const fake = vi.fn(async (_url: URL) => Response.json({ results: [{ id: 155, title: 'The Dark Knight', release_date: '2008-07-16', overview: 'Batman.', genre_ids: [80] }] }));
    vi.stubGlobal('fetch', fake);

    const result = await service.wellKnown(3);
    const url = fake.mock.calls[0][0] as URL;
    expect(url.searchParams.get('sort_by')).toBe('vote_count.desc');
    expect(url.searchParams.get('page')).toBe('3');
    expect(url.searchParams.get('vote_count.lte')).toBeNull();
    expect(result).toEqual({ source: 'tmdb', films: [expect.objectContaining({ id: 155, title: 'The Dark Knight', genres: ['Crime'] })] });
  });

  it('lists well-liked, less famous films, and tags superhero films', async () => {
    vi.stubEnv('TMDB_READ_TOKEN', 'test-token');
    const fake = vi.fn(async (url: URL) =>
      Response.json({
        results: url.searchParams.get('with_keywords') === '9715'
          ? url.searchParams.get('page') === '1' ? [{ id: 2, title: 'Hero' }] : []
          : [{ id: 1, title: 'Amadeus' }, { id: 2, title: 'Hero' }],
      }),
    );
    vi.stubGlobal('fetch', fake);

    const result = await service.wellKnown(1, 'lesser');
    const list = fake.mock.calls.map(([url]) => url).find((url) => !url.searchParams.has('with_keywords'))!;
    expect(list.searchParams.get('vote_count.lte')).toBe('6000');
    expect(list.searchParams.get('vote_average.gte')).toBe('7');
    expect(result.films.map((film) => [film.title, film.tags])).toEqual([['Amadeus', ['Little known']], ['Hero', ['Little known', 'Superhero']]]);

    // The superhero films are fetched once.
    const before = fake.mock.calls.length;
    await service.wellKnown(2, 'lesser');
    expect(fake.mock.calls.length).toBe(before + 1);
  });

  it('lists famous films of one genre, and says which saga each film is in', async () => {
    vi.stubEnv('TMDB_READ_TOKEN', 'test-token');
    const fake = vi.fn(async (url: URL) => {
      if (url.pathname === '/3/movie/671') return Response.json({ id: 671, belongs_to_collection: { id: 1241 } });
      if (url.pathname.startsWith('/3/movie/')) return Response.json({ id: 1, belongs_to_collection: null });
      if (url.searchParams.has('with_keywords')) return Response.json({ results: [] });
      return Response.json({ results: [{ id: 671, title: 'Harry Potter' }, { id: 1, title: 'Amélie' }] });
    });
    vi.stubGlobal('fetch', fake);

    const result = await service.wellKnown(1, 'famous', 'Fantasy');
    const list = fake.mock.calls.map(([url]) => url).find((url) => url.pathname === '/3/discover/movie' && !url.searchParams.has('with_keywords'))!;
    expect(list.searchParams.get('with_genres')).toBe('14');
    expect(result.films.map((film) => [film.title, film.collection])).toEqual([['Harry Potter', 1241], ['Amélie', undefined]]);

    // Sagas are remembered.
    const details = () => fake.mock.calls.filter(([url]) => url.pathname.startsWith('/3/movie/')).length;
    const before = details();
    await service.wellKnown(1, 'famous', 'Fantasy');
    expect(details()).toBe(before);
  });

  it('lists world cinema, and says how famous each film is', async () => {
    vi.stubEnv('TMDB_READ_TOKEN', 'test-token');
    const fake = vi.fn(async (url: URL) =>
      Response.json(
        url.pathname.startsWith('/3/movie/')
          ? {}
          : {
              results: url.searchParams.has('with_keywords')
                ? []
                : [
                    { id: 1, title: 'Still Walking', vote_count: 483 },
                    { id: 2, title: 'Amélie', vote_count: 8000 },
                    { id: 3, title: 'Interstellar', vote_count: 42249 },
                  ],
            },
      ),
    );
    vi.stubGlobal('fetch', fake);

    const result = await service.wellKnown(1, 'world');
    const list = fake.mock.calls.map(([url]) => url).find((url) => url.pathname === '/3/discover/movie' && !url.searchParams.has('with_keywords'))!;
    expect(list.searchParams.get('with_original_language')).toContain('ja|ko|fr');
    expect(list.searchParams.get('vote_count.lte')).toBe('2000');
    expect(result.films.map((film) => [film.title, film.tags])).toEqual([
      ['Still Walking', ['Little known']],
      ['Amélie', ['Well known']],
      ['Interstellar', ['Blockbuster']],
    ]);
  });

  it('offers the samples once without a token', async () => {
    vi.stubEnv('TMDB_READ_TOKEN', '');
    expect((await service.wellKnown(1)).films.length).toBeGreaterThan(0);
    expect((await service.wellKnown(2)).films).toEqual([]);
    expect((await service.wellKnown(1, 'lesser')).films).toEqual([]);
    expect((await service.wellKnown(1, 'famous', 'Horror')).films).toEqual([]);
  });

  it('tries again when the connection is dropped', async () => {
    vi.stubEnv('TMDB_READ_TOKEN', 'test-token');
    const fake = vi.fn()
      .mockRejectedValueOnce(new Error('ECONNRESET'))
      .mockResolvedValue(Response.json({ results: [] }));
    vi.stubGlobal('fetch', fake);

    expect(await service.search('heat')).toEqual({ source: 'tmdb', films: [] });
    expect(fake).toHaveBeenCalledTimes(2);
  });

  it('reports a clear error when TMDB fails', async () => {
    vi.stubEnv('TMDB_READ_TOKEN', 'test-token');
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('offline')));
    await expect(service.search('heat')).rejects.toThrow('not responding');
  });

  it('translates films once, leaving out the ones TMDB cannot give', async () => {
    vi.stubEnv('TMDB_READ_TOKEN', 'test-token');
    const fake = vi.fn(async (url: URL) =>
      url.pathname.endsWith('/9')
        ? Response.json({ id: 9, title: 'La Chaleur', overview: 'Des policiers.', poster_path: '/fr.jpg' })
        : new Response('', { status: 404 }),
    );
    vi.stubGlobal('fetch', fake);

    const expected = {
      9: { title: 'La Chaleur', overview: 'Des policiers.', posterUrl: 'https://image.tmdb.org/t/p/w342/fr.jpg' },
    };
    expect(await service.translations([9, 10], 'fr')).toEqual(expected);
    expect(await service.translations([9], 'fr')).toEqual(expected);

    expect(fake).toHaveBeenCalledTimes(2);
    expect(fake.mock.calls[0][0].searchParams.get('language')).toBe('fr-FR');
  });

  it('keeps the English title when TMDB only has one in a third language', async () => {
    vi.stubEnv('TMDB_READ_TOKEN', 'test-token');
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(
      Response.json({ id: 11, title: '기생', original_title: '기생', original_language: 'ko', overview: '' }),
    ));

    expect(await service.translations([11], 'fr')).toEqual({ 11: {} });
  });
});
