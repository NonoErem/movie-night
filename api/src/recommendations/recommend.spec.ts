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
  const comedyFan = entry('Old comedy', ['Comedy'], { s: 5, a: 4 }, false);
  const horrorHater = entry('Old horror', ['Horror'], { s: 5, a: 1 }, false);

  it('ranks the watchlist by what the group likes and explains why', () => {
    const result = recommend(
      library(comedyFan, entry('Documentary', ['Documentary']), entry('New comedy', ['Comedy'])),
      [sam, alex],
    );
    expect(titles(result.suggestions)).toEqual(['New comedy', 'Documentary']);
    expect(result.suggestions[0].score).toBe(4.5);
    expect(result.suggestions[0].reasons).toContain('Alex likes Comedy (4★ on average)');
  });

  it('rules out a film one viewer would hate, even if another loves it', () => {
    const lib = library(horrorHater, entry('New horror', ['Horror']));

    const together = recommend(lib, [sam, alex]);
    expect(together.suggestions).toEqual([]);
    expect(together.ruledOut[0].reason).toBe('Alex dislikes Horror (1★ on average)');

    expect(titles(recommend(lib, [sam]).suggestions)).toEqual(['New horror']);
  });

  it('puts a film everyone has seen below an equally liked new one', () => {
    const result = recommend(
      library(comedyFan, entry('Seen', ['Comedy'], { s: 5, a: 4 }), entry('Unseen', ['Comedy'])),
      [sam, alex],
    );
    expect(titles(result.suggestions)).toEqual(['Unseen', 'Seen']);
  });

  it('says when there is not enough to go on', () => {
    const [suggestion] = recommend(library(entry('Mystery', ['Mystery'])), [sam]).suggestions;
    expect(suggestion.score).toBe(3);
    expect(suggestion.reasons).toContain('Not enough ratings yet to judge for Sam');
  });
});
