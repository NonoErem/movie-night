import { describe, expect, it, vi } from 'vitest';
import type { EmbeddingsService } from '../embeddings/embeddings.service.js';
import type { FilmsService } from '../films/films.service.js';
import type { WatchService } from '../films/watch.service.js';
import type { LibraryService } from '../library/library.service.js';
import type { TasteService } from '../taste/taste.service.js';
import { RecommendationsService } from '../recommendations/recommendations.service.js';
import { VoteService, type VoteState } from './vote.service.js';

const film = (id: number, title: string) => ({ id, title, year: 2000, overview: '', genres: [] });
const library = {
  members: [{ id: 's', name: 'Sam' }, { id: 'a', name: 'Alex' }],
  entries: [film(1, 'Alpha'), film(2, 'Beta')].map((f) => ({ film: f, onWatchlist: true, ratings: {} })),
};
/** A vote service over a fixed library, with an empty film catalogue. */
const serviceFor = (data: object) =>
  new VoteService(
    new RecommendationsService(
      { get: () => data } as unknown as LibraryService,
      { discover: async () => [] } as unknown as FilmsService,
      { vectors: async () => new Map() } as unknown as EmbeddingsService,
      { predict: async () => new Map() } as unknown as TasteService,
    ),
  );
const create = () => serviceFor(library);

describe('VoteService', () => {
  it('declares a winner only once everyone has voted', async () => {
    const votes = create();
    await votes.start(['s', 'a']);
    expect(votes.choose('s', 2).vote?.winner).toBeNull();
    expect(votes.choose('a', 2).vote?.winner?.title).toBe('Beta');
  });

  it('breaks a tie in favour of the higher suggestion', async () => {
    const votes = create();
    await votes.start(['s', 'a']);
    votes.choose('s', 2);
    expect(votes.choose('a', 1).vote?.winner?.title).toBe('Alpha');
  });

  it('sends every change to listeners', async () => {
    const votes = create();
    const seen: VoteState[] = [];
    votes.changes().subscribe((state) => seen.push(state));
    await votes.start(['s']);
    votes.end();
    expect(seen.map((s) => !!s.vote)).toEqual([false, true, false]);
  });

  it('rejects outsiders and films that are not on the ballot', async () => {
    const votes = create();
    await expect(votes.start([])).rejects.toThrow('who is watching');
    await votes.start(['s']);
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
    serviceFor({ members: [sam, alex], entries });
  const titles = (state: VoteState) => state.vote?.films.map((f) => f.title);

  it('puts only the five best suggestions on the ballot, best first', async () => {
    const votes = createWith(
      entry(1, 'A'),
      entry(2, 'B'),
      entry(3, 'C'),
      entry(4, 'D'),
      entry(5, 'E'),
      entry(6, 'F'),
      entry(7, 'Loved', { s: 7 }),
      entry(8, 'Hated', { s: 1 }),
      entry(9, 'Not on the watchlist', { s: 7 }, false),
    );
    // "Loved" scores 7 plus 0.7, less 1.5 for being seen, which still beats the unrated films.
    expect(titles(await votes.start(['s']))).toEqual(['Loved', 'A', 'B', 'C', 'D']);
  });

  it('puts the films on the family\'s platforms first, or only those', async () => {
    const films = [entry(1, 'A'), entry(2, 'B'), entry(3, 'C'), entry(4, 'D'), entry(5, 'E'), entry(6, 'On Netflix')];

    expect(titles(await createWith(...films).start(['s'], undefined, { first: [6, 2] }))).toEqual([
      'B',
      'On Netflix',
      'A',
      'C',
      'D',
    ]);
    expect(titles(await createWith(...films).start(['s'], undefined, { first: [6, 2], only: true }))).toEqual([
      'B',
      'On Netflix',
    ]);
    await expect(createWith(...films).start(['s'], undefined, { first: [99], only: true })).rejects.toThrow(
      'on your platforms',
    );
    await expect(createWith(...films).start(['s'], undefined, { first: ['6'] })).rejects.toThrow('Unknown films');
    await expect(createWith(...films).start(['s'], undefined, { first: [6], only: 'yes' })).rejects.toThrow(
      'Unknown films',
    );
  });

  it('takes the new film for the ballot from the family\'s platforms', async () => {
    const films = [entry(1, 'A'), entry(2, 'B'), entry(3, 'C'), entry(4, 'D'), entry(5, 'E'), entry(6, 'F')];
    const newOnes = [entry(7, 'New elsewhere', {}, false), entry(8, 'New on Netflix', {}, false)];

    // Without a preference the best new film takes the last place.
    expect(titles(await createWith(...films, ...newOnes).start(['s']))?.[4]).toMatch(/^New/);
    // On the family's platforms, only the new film there may.
    const ballot = titles(await createWith(...films, ...newOnes).start(['s'], undefined, { first: [1, 2, 8] }));
    expect(ballot).toContain('New on Netflix');
    expect(ballot).not.toContain('New elsewhere');
  });

  it('refuses to start when there is nothing to vote on, keeping the state', async () => {
    const votes = createWith(entry(1, 'Hated', { s: 1 }));
    await expect(votes.start(['s'])).rejects.toThrow('nothing to vote on');
    expect(votes.current()).toEqual({ vote: null });
  });

  it('only accepts known members as voters', async () => {
    const votes = create();
    await expect(votes.start('s')).rejects.toThrow('who is watching');
    await expect(votes.start(['nobody'])).rejects.toThrow('who is watching');
    expect((await votes.start(['s', 's', 'nobody'])).vote?.voters.map((v) => v.id)).toEqual(['s']);
  });

  it('refuses a pick when no vote is running', async () => {
    const votes = create();
    expect(() => votes.choose('s', 1)).toThrow('No vote is running');
    await votes.start(['s']);
    votes.end();
    expect(() => votes.choose('s', 1)).toThrow('No vote is running');
  });

  it('lets a voter change their pick while others are still to vote', async () => {
    const votes = create();
    await votes.start(['s', 'a']);
    votes.choose('s', 1);
    expect(votes.choose('s', 2).vote).toMatchObject({ choices: { s: 2 }, winner: null });
    expect(votes.choose('a', 2).vote?.winner?.title).toBe('Beta');
  });

  it('does not count a film id sent as text', async () => {
    const votes = create();
    await votes.start(['s']);
    expect(() => votes.choose('s', '1')).toThrow('not in this vote');
    expect(votes.current().vote?.choices).toEqual({});
  });

  it('starts afresh when a new vote replaces a running one', async () => {
    const votes = create();
    await votes.start(['s', 'a']);
    votes.choose('s', 1);
    expect((await votes.start(['s', 'a'])).vote).toMatchObject({ choices: {}, winner: null });
  });

  it('locks the picks once the last person has voted', async () => {
    const votes = create();
    await votes.start(['s', 'a']);
    votes.choose('s', 2);
    votes.choose('a', 2);

    expect(() => votes.choose('s', 1)).toThrow();
    expect(() => votes.choose('a', 1)).toThrow();
    expect(votes.current().vote?.winner?.title).toBe('Beta');
  });
});

describe('VoteService with new films', () => {
  it('keeps one ballot place for a film that is not on the watchlist', async () => {
    const sam = { id: 's', name: 'Sam' };
    const entries = [1, 2, 3, 4, 5, 6].map((id) => ({ film: film(id, `W${id}`), onWatchlist: true, ratings: {} }));
    const votes = new VoteService(
      new RecommendationsService(
        { get: () => ({ members: [sam], entries }) } as unknown as LibraryService,
        { discover: async () => [film(50, 'New one')] } as unknown as FilmsService,
        { vectors: async () => new Map() } as unknown as EmbeddingsService,
        { predict: async () => new Map() } as unknown as TasteService,
      ),
    );
    const state = await votes.start(['s']);
    expect(state.vote?.films.map((f) => f.title)).toEqual(['W1', 'W2', 'W3', 'W4', 'New one']);
  });

  it('builds the ballot from films on the family\'s platforms when asked', async () => {
    const sam = { id: 's', name: 'Sam' };
    const entries = [film(1, 'On Netflix'), film(2, 'Elsewhere')].map((f) => ({ film: f, onWatchlist: true, ratings: {} }));
    const discover = vi.fn(async () => [film(50, 'Found on Netflix')]);
    const options = (...names: string[]) => ({ stream: names.map((name) => ({ name })), rent: [], buy: [] });
    const votes = new VoteService(
      new RecommendationsService(
        { get: () => ({ members: [sam], entries }) } as unknown as LibraryService,
        { discover } as unknown as FilmsService,
        { vectors: async () => new Map() } as unknown as EmbeddingsService,
        { predict: async () => new Map() } as unknown as TasteService,
        {
          platformIds: async () => [8],
          options: async () => ({ 1: options('Netflix'), 2: options('Canal+') }),
        } as unknown as WatchService,
      ),
    );

    const state = await votes.start(['s'], undefined, { on: { country: 'FR', platforms: ['Netflix'] } });

    expect(state.vote?.films.map((f) => f.title)).toEqual(['On Netflix', 'Found on Netflix']);
    expect(discover).toHaveBeenCalledWith([], { country: 'FR', platformIds: [8] });
  });
});
