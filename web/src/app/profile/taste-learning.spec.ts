import { Film } from '../films/film';
import { SkipCounts, counted, interleave, likelihood, pickNext, variety, wantedFames, wantsFame, withoutFullSagas } from './taste-learning';

const film = (id: number, genres: string[], tags?: string[]): Film => ({ id, title: `Film ${id}`, year: 2000, overview: '', genres, tags });

describe('Taste learning', () => {
  const hero = (id: number) => film(id, ['Action'], ['Superhero']);
  const drama = (id: number) => film(id, ['Drama']);

  it('mixes two famous films with one less famous and one of the genre explored', () => {
    const famous = [1, 2, 3, 4, 5].map(drama);
    const lesser = [6, 7, 8].map(drama);
    expect(interleave(famous, lesser).map((f) => f.id)).toEqual([1, 2, 6, 3, 4, 7, 5, 8]);
    expect(interleave(famous, lesser, [9, 10].map(drama)).map((f) => f.id)).toEqual([1, 2, 6, 9, 3, 4, 7, 10, 5, 8]);
  });

  it('brings genres the profile has seen little of forward', () => {
    let counts: SkipCounts = {};
    for (const id of [1, 2, 3]) counts = counted(counts, film(id, ['Action', 'Adventure']), 'rated');
    expect(variety(counts, film(9, ['Action']))).toBeCloseTo(0.4);
    expect(variety(counts, film(9, ['Action', 'Horror']))).toBe(1);

    // Rated, so no skip lowers it: only variety puts the horror film ten places down first.
    const list = [...[10, 11, 12, 13, 14, 15, 16, 17, 18].map((id) => film(id, ['Action'])), film(19, ['Horror'])];
    expect(pickNext(list, counts)?.id).toBe(19);
  });

  it('stops fetching blockbusters for someone who skips them, but not after one skip', () => {
    const blockbuster = (id: number) => film(id, ['Drama'], ['Blockbuster']);
    let counts: SkipCounts = counted({}, blockbuster(1), 'skipped');
    counts = counted(counts, blockbuster(2), 'skipped');
    expect(wantsFame(counts, 'Blockbuster')).toBe(true);
    counts = counted(counts, blockbuster(3), 'skipped');
    expect(wantsFame(counts, 'Blockbuster')).toBe(false);
    expect(wantsFame(counts, 'Little known')).toBe(true);
    counts = counted(counts, blockbuster(4), 'rated');
    expect(wantsFame(counts, 'Blockbuster')).toBe(true);
  });

  it('puts blockbusters last for someone who does not know them', () => {
    let counts: SkipCounts = {};
    for (const id of [1, 2, 3]) counts = counted(counts, film(id, ['Drama'], ['Blockbuster']), 'skipped');
    const list = [
      ...[10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20].map((id) => film(id, ['Comedy'], ['Blockbuster'])),
      film(30, ['Comedy'], ['Little known']),
    ];
    expect(pickNext(list, counts)?.id).toBe(30);
  });

  it('looks for every level of fame again once all of them are skipped', () => {
    let counts: SkipCounts = {};
    for (const fame of ['Blockbuster', 'Well known', 'Little known']) {
      for (const id of [1, 2, 3]) counts = counted(counts, film(id, [], [fame]), 'skipped');
    }
    expect([...wantedFames(counts)]).toEqual(['Blockbuster', 'Well known', 'Little known']);
    expect([...wantedFames(counted({}, film(3, [], ['Blockbuster']), 'skipped'))]).toHaveLength(3);
  });

  it('leaves out sagas already shown twice', () => {
    const potter = (id: number) => ({ ...drama(id), collection: 1241 });
    expect(withoutFullSagas([potter(3), drama(4)], [potter(1)]).map((f) => f.id)).toEqual([3, 4]);
    expect(withoutFullSagas([potter(3), drama(4)], [potter(1), potter(2)]).map((f) => f.id)).toEqual([4]);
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
