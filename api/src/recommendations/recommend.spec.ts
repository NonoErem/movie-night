import { describe, expect, it } from 'vitest';
import type { Library, LibraryEntry } from '../library/library.js';
import { recommend } from './recommend.js';

const sam = { id: 's', name: 'Sam' };
const alex = { id: 'a', name: 'Alex' };

let nextId = 0;
const entry = (title: string, genres: string[], ratings = {}, onWatchlist = true): LibraryEntry => ({
  film: { id: ++nextId, title, year: 2000, overview: '', genres },
  onWatchlist,
  ratings,
});
const library = (...entries: LibraryEntry[]): Library => ({ members: [sam, alex], entries });
const titles = (list: { film: { title: string } }[]) => list.map((s) => s.film.title);

describe('recommend', () => {
  const comedyFan = entry('Old comedy', ['Comedy'], { s: 7, a: 6 }, false);
  const horrorHater = entry('Old horror', ['Horror'], { s: 7, a: 1 }, false);

  it('ranks the watchlist by what the group likes and explains why', () => {
    const result = recommend(
      library(comedyFan, entry('Documentary', ['Documentary']), entry('New comedy', ['Comedy'])),
      [sam, alex],
    );
    expect(titles(result.suggestions)).toEqual(['New comedy', 'Documentary']);
    expect(result.suggestions[0].score).toBe(7.2);
    expect(result.suggestions[0].reasons).toContainEqual({ key: 'likes', name: 'Alex', genre: 'Comedy', stars: 6 });
  });

  it('rules out a film one viewer would hate, even if another loves it', () => {
    const lib = library(horrorHater, entry('New horror', ['Horror']));

    const together = recommend(lib, [sam, alex]);
    expect(together.suggestions).toEqual([]);
    expect(together.ruledOut[0].reasons).toEqual([{ key: 'dislikes', name: 'Alex', genre: 'Horror', stars: 1 }]);

    expect(titles(recommend(lib, [sam]).suggestions)).toEqual(['New horror']);
  });

  it('puts a film everyone has seen below an equally liked new one', () => {
    const result = recommend(
      library(comedyFan, entry('Seen', ['Comedy'], { s: 7, a: 6 }), entry('Unseen', ['Comedy'])),
      [sam, alex],
    );
    expect(titles(result.suggestions)).toEqual(['Unseen', 'Seen']);
  });

  it('says when there is not enough to go on', () => {
    const [suggestion] = recommend(library(entry('Mystery', ['Mystery'])), [sam]).suggestions;
    expect(suggestion.score).toBe(4.7);
    expect(suggestion.reasons).toContainEqual({ key: 'unknown', names: ['Sam'] });
  });
});

describe('recommend beyond the watchlist', () => {
  const film = (id: number, title: string, genres: string[] = []) => ({ id, title, year: 2000, overview: '', genres });

  it('suggests other films, favouring the watchlist', () => {
    const result = recommend(library(entry('Wanted', [])), [sam], [film(900, 'Another')]);
    expect(titles(result.suggestions)).toEqual(['Wanted', 'Another']);
    expect(result.suggestions.map((s) => s.onWatchlist)).toEqual([true, false]);
  });

  it('does not offer a second copy of a film already in the library', () => {
    const result = recommend(library(entry('Wanted', [])), [sam], [film(902, 'wanted')]);
    expect(titles(result.suggestions)).toEqual(['Wanted']);
  });

  it('lets a much better liked film beat the watchlist', () => {
    const loved = entry('Old comedy', ['Comedy'], { s: 7 }, false);
    const result = recommend(library(loved, entry('Wanted', [])), [sam], [film(901, 'New comedy', ['Comedy'])]);
    expect(titles(result.suggestions)).toEqual(['New comedy', 'Wanted']);
  });

  it('keeps places for new films when the watchlist is long', () => {
    const watchlist = Array.from({ length: 12 }, (_, i) => entry(`W${i}`, []));
    const catalogue = [1, 2, 3, 4].map((i) => film(910 + i, `N${i}`));
    const { suggestions } = recommend(library(...watchlist), [sam], catalogue);
    expect(suggestions).toHaveLength(10);
    expect(suggestions.filter((s) => !s.onWatchlist)).toHaveLength(3);
  });

  it('does not offer a seen film that is not on the watchlist, or list new films as ruled out', () => {
    const hated = entry('Old horror', ['Horror'], { s: 1 }, false);
    const result = recommend(library(hated), [sam], [film(920, 'New horror', ['Horror'])]);
    expect(result).toEqual({ suggestions: [], ruledOut: [] });
  });
});

describe('recommend with a disliked genre', () => {
  it('keeps the film but takes points off and says why', () => {
    const lib = library(
      entry('Old comedy', ['Comedy'], { s: 7 }, false),
      entry('Old thriller', ['Thriller'], { s: 2 }, false),
      entry('Mixed', ['Comedy', 'Thriller']),
    );
    const [mixed] = recommend(lib, [sam]).suggestions;
    // (7 + 2) / 2, plus 0.7 for the watchlist, minus 1.5.
    expect(mixed.score).toBe(3.7);
    expect(mixed.reasons).toContainEqual({ key: 'dislikes', name: 'Sam', genre: 'Thriller', stars: 2 });
  });
});

describe('recommend with notes', () => {
  const why = { en: 'Likes calm films.', fr: 'Aime les films calmes.' };
  const tastesFor = (film: { id: number }, stars: number) =>
    new Map([[film.id, new Map([['s', { stars, why }]])]]);

  it('counts what Gemini read in the notes, and says so', () => {
    const wanted = entry('Calm drama', ['Drama']);
    const [plain] = recommend(library(wanted), [sam]).suggestions;
    const [liked] = recommend(library(wanted), [sam], [], new Map(), tastesFor(wanted.film, 7)).suggestions;

    expect(liked.score).toBeGreaterThan(plain.score);
    expect(liked.reasons).toContainEqual({ key: 'taste', name: 'Sam', stars: 7, why });
  });

  it('rules out a film the notes say the viewer would dislike', () => {
    const wanted = entry('Gory drama', ['Drama']);
    const lovesDrama = entry('Old drama', ['Drama'], { s: 7 }, false);

    const result = recommend(library(lovesDrama, wanted), [sam], [], new Map(), tastesFor(wanted.film, 1));

    expect(result.suggestions).toEqual([]);
    expect(result.ruledOut[0].reasons).toContainEqual(expect.objectContaining({ key: 'taste', stars: 1 }));
  });

  it('lets a rating a viewer gave themselves win over a guess from notes', () => {
    const seen = entry('Seen', ['Drama'], { s: 7 });

    const [suggestion] = recommend(library(seen), [sam], [], new Map(), tastesFor(seen.film, 1)).suggestions;

    expect(suggestion.reasons).toContainEqual({ key: 'rated', name: 'Sam', stars: 7 });
    expect(suggestion.reasons.some((reason) => reason.key === 'taste')).toBe(false);
  });
});

describe('recommend with Gemini vectors', () => {
  const heist = entry('Heist', ['Thriller'], { s: 7 }, false);
  const puzzle = entry('Puzzle', ['Thriller'], { s: 7 }, false);
  const slasher = entry('Slasher', ['Thriller'], { s: 1 }, false);
  const clever = entry('Clever', ['Thriller']);
  const gory = entry('Gory', ['Thriller']);
  const lib = library(heist, puzzle, slasher, clever, gory);
  // Two kinds of story, pointing in different directions.
  const vectors = new Map([
    [heist.film.id, [1, 0]],
    [puzzle.film.id, [1, 0.1]],
    [clever.film.id, [1, 0.05]],
    [slasher.film.id, [0, 1]],
    [gory.film.id, [0.05, 1]],
  ]);

  it('tells apart two films of the same genre', () => {
    const plain = recommend(lib, [sam]).suggestions;
    expect(plain[0].score).toBe(plain[1].score);

    const { suggestions } = recommend(lib, [sam], [], vectors);
    expect(titles(suggestions)).toEqual(['Clever', 'Gory']);
    expect(suggestions[0].score).toBeGreaterThan(suggestions[1].score);
    expect(suggestions[0].reasons).toContainEqual(
      expect.objectContaining({ key: 'closest', name: 'Sam', title: expect.stringMatching(/Heist|Puzzle/), stars: 7 }),
    );
  });

  it('waits for three ratings before using them', () => {
    const few = library(heist, puzzle, clever);
    expect(recommend(few, [sam], [], vectors)).toEqual(recommend(few, [sam]));
  });
});
