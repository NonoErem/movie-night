import { describe, expect, it, vi } from 'vitest';
import type { EmbeddingsService } from '../embeddings/embeddings.service.js';
import type { FilmsService } from '../films/films.service.js';
import type { WatchService } from '../films/watch.service.js';
import type { LibraryService } from '../library/library.service.js';
import type { TasteService } from '../taste/taste.service.js';
import { RecommendationsService } from '../recommendations/recommendations.service.js';
import { VoteService, type VoteState } from './vote.service.js';

const film = (id: number, title: string, genres: string[] = []) => ({ id, title, year: 2000, overview: '', genres });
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

  it('only offers films on the family\'s platforms when asked', async () => {
    const sam = { id: 's', name: 'Sam' };
    const entries = [film(1, 'On Netflix'), film(2, 'Elsewhere'), film(3, 'Unknown')].map((f) => ({ film: f, onWatchlist: true, ratings: {} }));
    const discover = vi.fn(async () => [film(50, 'Found on Netflix')]);
    const platformIds = vi.fn(async () => [8]);
    const options = (...names: string[]) => ({ stream: names.map((name) => ({ name })), rent: [], buy: [] });
    const votes = new VoteService(
      new RecommendationsService(
        { get: () => ({ members: [sam], entries }) } as unknown as LibraryService,
        { discover } as unknown as FilmsService,
        { vectors: async () => new Map() } as unknown as EmbeddingsService,
        { predict: async () => new Map() } as unknown as TasteService,
        {
          platformIds,
          options: async () => ({ 1: options('Netflix'), 2: options('Canal+') }),
        } as unknown as WatchService,
      ),
    );

    const state = await votes.start(['s'], undefined, { country: 'FR', platforms: ['Netflix'] });

    // Neither the film elsewhere, nor the one TMDB could not answer for.
    expect(state.vote?.films.map((f) => f.title)).toEqual(['On Netflix', 'Found on Netflix']);
    expect(discover).toHaveBeenCalledWith([], { country: 'FR', platformIds: [8] }, []);

    // On a platform the country does not have, or with TMDB down, films from elsewhere are not offered.
    platformIds.mockResolvedValueOnce([]);
    await expect(votes.start(['s'], undefined, { country: 'FR', platforms: ['Hulu'] })).rejects.toThrow('nothing to vote on');
    platformIds.mockRejectedValueOnce(new Error('not responding'));
    await expect(votes.start(['s'], undefined, { country: 'FR', platforms: ['Netflix'] })).rejects.toThrow('not responding');
  });

  it('leaves out the genres nobody wants tonight, without touching anyone\'s tastes', async () => {
    const sam = { id: 's', name: 'Sam' };
    const liked = (f: ReturnType<typeof film>) => ({ film: f, onWatchlist: false, ratings: { s: 6 } });
    const entries = [
      liked(film(1, 'Seen cartoon', ['Animation'])),
      liked(film(2, 'Seen comedy', ['Comedy'])),
      ...[film(3, 'Cartoon', ['Animation', 'Family']), film(4, 'Comedy', ['Comedy']), film(5, 'Family drama', ['Family', 'Drama'])].map(
        (f) => ({ film: f, onWatchlist: true, ratings: {} }),
      ),
    ];
    const discover = vi.fn(async () => [film(50, 'New cartoon', ['Animation']), film(51, 'New thriller', ['Thriller'])]);
    const data = { members: [sam], entries };
    const votes = new VoteService(
      new RecommendationsService(
        { get: () => data } as unknown as LibraryService,
        { discover } as unknown as FilmsService,
        { vectors: async () => new Map() } as unknown as EmbeddingsService,
        { predict: async () => new Map() } as unknown as TasteService,
      ),
    );

    const state = await votes.start(['s'], undefined, undefined, ['Animation']);

    expect(state.vote?.films.map((f) => f.title).sort()).toEqual(['Comedy', 'Family drama', 'New thriller']);
    // Animation, though liked, is not asked for, and TMDB is told to leave it out.
    expect(discover).toHaveBeenCalledWith(['Comedy'], undefined, ['Animation']);
    expect(data.entries[0].ratings).toEqual({ s: 6 });
  });
});
