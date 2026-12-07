import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { FilmsService } from './films.service.js';

describe('FilmsService', () => {
  const service = new FilmsService();

  beforeEach(() => vi.stubEnv('TMDB_READ_TOKEN', ''));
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
});
