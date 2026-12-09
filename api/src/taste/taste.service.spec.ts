import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Library } from '../library/library.js';
import { TasteService } from './taste.service.js';

const film = (id: number, title = `Film ${id}`) => ({ id, title, year: 2000, overview: 'A story.', genres: ['Drama'] });
const sam = { id: 's', name: 'Sam' };
const alex = { id: 'a', name: 'Alex' };

/** Sam saw film 1 and wrote why. Alex wrote nothing. */
const library = (note = 'Too gory for me.'): Library => ({
  members: [sam, alex],
  entries: [{ film: film(1, 'Saw'), onWatchlist: false, ratings: { s: 1 }, notes: { s: note } }],
});

const answer = (viewer: string, filmId: number, stars: number) => ({
  viewer,
  filmId,
  stars,
  whyEn: 'Avoids gore.',
  whyFr: 'Évite le gore.',
});

describe('TasteService', () => {
  beforeEach(() => vi.stubEnv('GOOGLE_CLOUD_PROJECT', 'test-project'));
  afterEach(() => vi.unstubAllEnvs());

  /** A service whose calls to Google are replaced by a fake. */
  const create = (fake: (prompt: string) => Promise<unknown>) => {
    const service = new TasteService();
    const generate = vi.fn(async (_project: string, prompt: string) => JSON.stringify(await fake(prompt)));
    Object.assign(service, { generate });
    return { service, generate };
  };

  it('guesses what a viewer would give films they have not rated, from their notes', async () => {
    const { service, generate } = create(async () => [answer('A', 10, 2)]);

    const tastes = await service.predict(library(), [sam, alex], [film(10), film(11)]);

    expect(tastes.get(10)?.get('s')).toEqual({ stars: 2, why: { en: 'Avoids gore.', fr: 'Évite le gore.' } });
    expect(tastes.has(11)).toBe(false);
    expect(tastes.get(10)?.has('a')).toBe(false);
    expect(generate).toHaveBeenCalledTimes(1);
  });

  it('sends letters instead of names, and only notes of the people watching', async () => {
    const { service, generate } = create(async () => []);

    await service.predict(library(), [sam, alex], [film(10)]);
    expect(generate.mock.calls[0][1]).toContain('Too gory for me.');
    expect(generate.mock.calls[0][1]).not.toContain('Sam');
    expect(generate.mock.calls[0][1]).not.toContain('Alex');

    generate.mockClear();
    await service.predict(library(), [alex], [film(10)]);
    expect(generate).not.toHaveBeenCalled();
  });

  it('remembers answers until the notes change, even when they were "nothing useful"', async () => {
    const { service, generate } = create(async () => []);

    await service.predict(library(), [sam], [film(10)]);
    await service.predict(library(), [sam], [film(10)]);
    expect(generate).toHaveBeenCalledTimes(1);

    await service.predict(library('Actually I loved it.'), [sam], [film(10)]);
    expect(generate).toHaveBeenCalledTimes(2);
  });

  it('does not ask about films the viewer has rated', async () => {
    const { service, generate } = create(async () => []);

    await service.predict(library(), [sam], [film(1, 'Saw')]);

    expect(generate).not.toHaveBeenCalled();
  });

  it('throws away answers that were not asked for or are out of range', async () => {
    const { service } = create(async () => [
      answer('A', 10, 9),
      answer('A', 99, 2),
      answer('Z', 10, 2),
      { ...answer('A', 10, 2.5) },
      { viewer: 'A', filmId: 10, stars: 3 },
    ]);

    expect((await service.predict(library(), [sam], [film(10)])).size).toBe(0);
  });

  it('gives up quietly when Google fails', async () => {
    const { service } = create(async () => {
      throw new Error('Access requires an eligible paid billing account');
    });

    expect((await service.predict(library(), [sam], [film(10)])).size).toBe(0);
  });

  it('does nothing without a Google Cloud project', async () => {
    vi.stubEnv('GOOGLE_CLOUD_PROJECT', '');
    const { service, generate } = create(async () => []);

    expect((await service.predict(library(), [sam], [film(10)])).size).toBe(0);
    expect(generate).not.toHaveBeenCalled();
  });
});
