import { Film } from '../films/film';
import { SkipCounts, counted, interleave, likelihood, pickNext } from './taste-learning';

const film = (id: number, genres: string[], tags?: string[]): Film => ({ id, title: `Film ${id}`, year: 2000, overview: '', genres, tags });

describe('Taste learning', () => {
  const hero = (id: number) => film(id, ['Action'], ['Superhero']);
  const drama = (id: number) => film(id, ['Drama']);

  it('mixes two famous films with one less famous', () => {
    const famous = [1, 2, 3, 4, 5].map(drama);
    const lesser = [6, 7, 8].map(drama);
    expect(interleave(famous, lesser).map((f) => f.id)).toEqual([1, 2, 6, 3, 4, 7, 5, 8]);
  });

  it('keeps the list order while nothing is skipped', () => {
    expect(pickNext([hero(1), drama(2)], {})?.id).toBe(1);
  });

  it('shows fewer superhero films after a few are skipped, and more again after some are rated', () => {
    let counts: SkipCounts = {};
    counts = counted(counts, hero(1), 'skipped');
    expect(likelihood(counts, hero(9))).toBe(1);
    counts = counted(counts, hero(2), 'skipped');
    expect(likelihood(counts, hero(9))).toBe(0.5);
    counts = counted(counts, hero(3), 'skipped');
    expect(likelihood(counts, hero(9))).toBeCloseTo(0.4);
    expect(likelihood(counts, drama(9))).toBe(1);

    // A superhero film at the top of the list now comes after films a dozen places down.
    const list = [hero(10), ...[11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21, 22].map(drama)];
    expect(pickNext(list, counts)?.id).toBe(11);
    expect(pickNext([hero(10), ...Array.from({ length: 30 }, (_, i) => hero(30 + i))], counts)?.id).toBe(10);

    counts = counted(counts, hero(4), 'rated');
    counts = counted(counts, hero(5), 'rated');
    expect(likelihood(counts, hero(9))).toBeCloseTo(4 / 7);
  });
});
