import { describe, expect, it } from 'vitest';
import type { LibraryService } from '../library/library.service.js';
import { VoteService, type VoteState } from './vote.service.js';

const film = (id: number, title: string) => ({ id, title, year: 2000, overview: '', genres: [] });
const library = {
  members: [{ id: 's', name: 'Sam' }, { id: 'a', name: 'Alex' }],
  entries: [film(1, 'Alpha'), film(2, 'Beta')].map((f) => ({ film: f, onWatchlist: true, ratings: {} })),
};
const create = () => new VoteService({ get: () => library } as unknown as LibraryService);

describe('VoteService', () => {
  it('declares a winner only once everyone has voted', () => {
    const votes = create();
    votes.start(['s', 'a']);
    expect(votes.choose('s', 2).vote?.winner).toBeNull();
    expect(votes.choose('a', 2).vote?.winner?.title).toBe('Beta');
  });

  it('breaks a tie in favour of the higher suggestion', () => {
    const votes = create();
    votes.start(['s', 'a']);
    votes.choose('s', 2);
    expect(votes.choose('a', 1).vote?.winner?.title).toBe('Alpha');
  });

  it('sends every change to listeners', () => {
    const votes = create();
    const seen: VoteState[] = [];
    votes.changes().subscribe((state) => seen.push(state));
    votes.start(['s']);
    votes.end();
    expect(seen.map((s) => !!s.vote)).toEqual([false, true, false]);
  });

  it('rejects outsiders and films that are not on the ballot', () => {
    const votes = create();
    expect(() => votes.start([])).toThrow('who is watching');
    votes.start(['s']);
    expect(() => votes.choose('a', 1)).toThrow('not part');
    expect(() => votes.choose('s', 99)).toThrow('not in this vote');
  });
});

describe('VoteService ballot and picks', () => {
  const sam = { id: 's', name: 'Sam' };
  const alex = { id: 'a', name: 'Alex' };
  const entry = (id: number, title: string, ratings: Record<string, number> = {}, onWatchlist = true) => ({
    film: { ...film(id, title), genres: [] as string[] },
    onWatchlist,
    ratings,
  });
  const createWith = (...entries: ReturnType<typeof entry>[]) =>
    new VoteService({ get: () => ({ members: [sam, alex], entries }) } as unknown as LibraryService);
  const titles = (state: VoteState) => state.vote?.films.map((f) => f.title);

  it('puts only the five best suggestions on the ballot, best first', () => {
    const votes = createWith(
      entry(1, 'A'),
      entry(2, 'B'),
      entry(3, 'C'),
      entry(4, 'D'),
      entry(5, 'E'),
      entry(6, 'F'),
      entry(7, 'Loved', { s: 5 }),
      entry(8, 'Hated', { s: 1 }),
      entry(9, 'Not on the watchlist', { s: 5 }, false),
    );
    // "Loved" scores 5 less 1 for being seen, which still beats the unrated films.
    expect(titles(votes.start(['s']))).toEqual(['Loved', 'A', 'B', 'C', 'D']);
  });

  it('refuses to start when there is nothing to vote on, keeping the state', () => {
    const votes = createWith(entry(1, 'Hated', { s: 1 }));
    expect(() => votes.start(['s'])).toThrow('nothing to vote on');
    expect(votes.current()).toEqual({ vote: null });
  });

  it('only accepts known members as voters', () => {
    const votes = create();
    expect(() => votes.start('s')).toThrow('who is watching');
    expect(() => votes.start(['nobody'])).toThrow('who is watching');
    expect(votes.start(['s', 's', 'nobody']).vote?.voters.map((v) => v.id)).toEqual(['s']);
  });

  it('refuses a pick when no vote is running', () => {
    const votes = create();
    expect(() => votes.choose('s', 1)).toThrow('No vote is running');
    votes.start(['s']);
    votes.end();
    expect(() => votes.choose('s', 1)).toThrow('No vote is running');
  });

  it('lets a voter change their pick while others are still to vote', () => {
    const votes = create();
    votes.start(['s', 'a']);
    votes.choose('s', 1);
    expect(votes.choose('s', 2).vote).toMatchObject({ choices: { s: 2 }, winner: null });
    expect(votes.choose('a', 2).vote?.winner?.title).toBe('Beta');
  });

  it('does not count a film id sent as text', () => {
    const votes = create();
    votes.start(['s']);
    expect(() => votes.choose('s', '1')).toThrow('not in this vote');
    expect(votes.current().vote?.choices).toEqual({});
  });

  it('starts afresh when a new vote replaces a running one', () => {
    const votes = create();
    votes.start(['s', 'a']);
    votes.choose('s', 1);
    expect(votes.start(['s', 'a']).vote).toMatchObject({ choices: {}, winner: null });
  });

  it('locks the picks once the last person has voted', () => {
    const votes = create();
    votes.start(['s', 'a']);
    votes.choose('s', 2);
    votes.choose('a', 2);

    expect(() => votes.choose('s', 1)).toThrow();
    expect(() => votes.choose('a', 1)).toThrow();
    expect(votes.current().vote?.winner?.title).toBe('Beta');
  });
});
