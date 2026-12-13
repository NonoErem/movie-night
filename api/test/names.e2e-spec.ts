import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { AppModule } from '../src/app.module.js';
import { TokenVerifier } from '../src/auth/token-verifier.js';

const film = { id: -1, title: 'Spirited Away', year: 2001, overview: 'Spirits.', genres: ['Animation'] };
const up = { id: -2, title: 'Up', year: 2009, overview: 'Balloons.', genres: ['Animation'] };

describe('One name per account (e2e)', () => {
  const folder = mkdtempSync(join(tmpdir(), 'movie-night-names-'));
  let app: INestApplication;

  const as = (who: string) => {
    const agent = request(app.getHttpServer());
    const auth = (test: request.Test) => test.set('Cookie', `session=${who}`);
    return {
      get: (path: string) => auth(agent.get(path)),
      post: (path: string, body: object) => auth(agent.post(path)).send(body),
      put: (path: string, body: object) => auth(agent.put(path)).send(body),
      delete: (path: string) => auth(agent.delete(path)),
    };
  };

  beforeAll(async () => {
    // A name that existed before accounts did.
    writeFileSync(
      join(folder, 'library.json'),
      JSON.stringify({
        members: [{ id: 'old-sam', name: 'Sam' }, { id: 'kid', name: 'Kid' }],
        entries: [film, up].map((f) => ({ film: f, onWatchlist: true, ratings: {} })),
      }),
    );
    vi.stubEnv('TMDB_READ_TOKEN', '');
    vi.stubEnv('GOOGLE_CLOUD_PROJECT', '');
    vi.stubEnv('LIBRARY_FILE', join(folder, 'library.json'));
    vi.stubEnv('ACCESS_FILE', join(folder, 'access.json'));
    vi.stubEnv('FIREBASE_API_KEY', 'public-key');
    vi.stubEnv('GOOGLE_CLOUD_PROJECT', 'test-project');
    vi.stubEnv('EMBEDDINGS_FILE', join(folder, 'embeddings.json'));
    vi.stubEnv('ALLOWED_EMAILS', 'sam@example.com,alex@example.com');
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(TokenVerifier)
      .useValue({ verifySession: async (who: string) => ({ email: `${who}@example.com`, email_verified: true }) })
      .overrideProvider((await import('../src/embeddings/embeddings.service.js')).EmbeddingsService)
      .useValue({ vectors: async () => new Map() })
      .overrideProvider((await import('../src/taste/taste.service.js')).TasteService)
      .useValue({ predict: async () => new Map() })
      .compile();
    app = moduleRef.createNestApplication();
    app.setGlobalPrefix('api');
    await app.init();
  });

  afterAll(async () => {
    await app.close();
    vi.unstubAllEnvs();
    rmSync(folder, { recursive: true, force: true });
  });

  it('asks a new account for a name, and never shows who owns which', async () => {
    const res = await as('sam').get('/api/library').expect(200);
    expect(res.body.me).toBeNull();
    expect(res.body.claimed).toEqual([]);
    expect(JSON.stringify(res.body)).not.toContain('example.com');
  });

  it('gives each name to one account only', async () => {
    const sam = await as('sam').post('/api/library/me', { memberId: 'old-sam' }).expect(201);
    expect(sam.body.me).toBe('old-sam');

    await as('alex').post('/api/library/me', { memberId: 'old-sam' }).expect(404);
    await as('alex').post('/api/library/me', { name: 'sam' }).expect(409);
    await as('alex').post('/api/library/me', {}).expect(400);
    const alex = await as('alex').post('/api/library/me', { name: 'Alex' }).expect(201);
    expect(alex.body.members).toEqual([{ id: alex.body.me, name: 'Alex' }]);
    expect(JSON.stringify(alex.body)).not.toContain('example.com');

    // One name per account, and no extra names on the side.
    await as('sam').post('/api/library/me', { name: 'Second' }).expect(409);
    await as('sam').post('/api/library/members', { name: 'Second' }).expect(403);
  });

  it('lets people rate only as themselves', async () => {
    const rate = (who: string, member: string) =>
      as(who).put(`/api/library/films/-1/ratings/${member}`, { film, stars: 4 });
    await rate('alex', 'old-sam').expect(403);
    await rate('alex', 'kid').expect(403);
    const res = await rate('sam', 'old-sam').expect(200);
    expect(JSON.stringify(res.body)).not.toContain('example.com');
  });

  it('keeps a note private to the person who wrote it', async () => {
    const write = (who: string, member: string) =>
      as(who).put(`/api/library/films/-1/notes/${member}`, { film, note: 'Too scary for me.' });
    await write('alex', 'old-sam').expect(403);

    const mine = await write('sam', 'old-sam').expect(200);
    expect(JSON.stringify(mine.body)).toContain('Too scary for me.');

    const theirs = await as('alex').get('/api/library').expect(200);
    expect(JSON.stringify(theirs.body)).not.toContain('Too scary for me.');
    expect(JSON.stringify((await as('sam').get('/api/library').expect(200)).body)).toContain('Too scary for me.');
  });

  it('asks only people with an account to vote, each for themselves', async () => {
    await as('sam').post('/api/vote', { members: ['kid'] }).expect(400);
    const started = await as('sam').post('/api/vote', { members: ['old-sam', 'kid'] }).expect(201);
    expect(started.body.vote.voters).toEqual([{ id: 'old-sam', name: 'Sam' }]);

    const choice = { filmId: started.body.vote.films[0].id };
    await as('alex').put('/api/vote/choices/old-sam', choice).expect(403);
    const done = await as('sam').put('/api/vote/choices/old-sam', choice).expect(200);
    expect(done.body.vote.winner).not.toBeNull();
  });

  it('shows an account only itself and the people it shares a group with', async () => {
    // Sam rated the film earlier. Alex has not been added to any group.
    const alex = await as('alex').get('/api/library').expect(200);
    expect(alex.body.members.map((m: { name: string }) => m.name)).toEqual(['Alex']);
    expect(alex.body.groups).toEqual([]);
    expect(JSON.stringify(alex.body)).not.toContain('old-sam');
    await as('alex').get(`/api/recommendations?members=old-sam`).expect(404);
    await as('alex').post('/api/vote', { members: ['kid'] }).expect(404);
    await as('alex').post('/api/library/groups', { name: 'Sneaky', memberIds: ['kid'] }).expect(404);
    await as('alex').put('/api/library/groups/family', { name: 'Mine now' }).expect(404);
    await as('alex').delete('/api/library/groups/family').expect(404);

    // Sam is in the starting group, and holds its code.
    const sam = await as('sam').get('/api/library').expect(200);
    expect(sam.body.members.map((m: { name: string }) => m.name).sort()).toEqual(['Kid', 'Sam']);
    const [family] = sam.body.groups;
    expect(family).toMatchObject({ id: 'family', name: 'Family' });
    expect(family.code).toHaveLength(12);

    await as('alex').post('/api/library/groups/join', { code: 'wrong' }).expect(404);
    const joined = await as('alex').post('/api/library/groups/join', { code: family.code }).expect(201);
    expect(joined.body.members.map((m: { name: string }) => m.name).sort()).toEqual(['Alex', 'Kid', 'Sam']);
    expect(joined.body.entries.find((e: { film: { id: number } }) => e.film.id === -1).ratings).toHaveProperty('old-sam');

    // Now that they know each other, Alex can make a group of the two of them.
    const made = await as('alex').post('/api/library/groups', { name: 'Us', memberIds: ['old-sam'] }).expect(201);
    expect(made.body.groups.find((g: { name: string }) => g.name === 'Us').memberIds).toHaveLength(2);
  });

  it('stops an account that sends too much, without stopping the others', async () => {
    const guess = () => as('alex').post('/api/library/groups/join', { code: 'nope' });
    let status = 404;
    for (let i = 0; i < 12 && status === 404; i++) status = (await guess()).status;
    expect(status).toBe(429);
    await as('sam').post('/api/library/groups/join', { code: 'nope' }).expect(404);

    let general = 200;
    for (let i = 0; i < 320 && general === 200; i++) general = (await as('alex').get('/api/library')).status;
    expect(general).toBe(429);
    await as('sam').get('/api/library').expect(200);
  }, 30_000);

  it('lets a group link bring a new person into the app, then into the group once they have a name', async () => {
    const { body } = await as('sam').get('/api/library').expect(200);
    const group = body.groups.find((g: { code?: string }) => g.code);

    await as('newbie').get('/api/library').expect(403);
    await as('newbie').post('/api/join', { group: 'not-a-code' }).expect(403);
    await as('newbie').get('/api/library').expect(403);

    await as('newbie').post('/api/join', { group: group.code }).expect(204);
    const inside = await as('newbie').get('/api/library').expect(200);
    expect(inside.body.me).toBeNull();
    // No name yet, so not in the group yet.
    await as('newbie').post('/api/library/groups/join', { code: group.code }).expect(400);

    await as('newbie').post('/api/library/me', { name: 'Newbie' }).expect(201);
    const joined = await as('newbie').post('/api/library/groups/join', { code: group.code }).expect(201);
    const mine = joined.body.groups.find((g: { id: string }) => g.id === group.id);
    expect(mine.memberIds).toContain(joined.body.me);
  });

  it('lets only the maker of a group delete it, and nobody push the maker out', async () => {
    const made = await as('sam').post('/api/library/groups', { name: 'Movie club', memberIds: [] }).expect(201);
    const club = made.body.groups.find((g: { name: string }) => g.name === 'Movie club');
    expect(club.canDelete).toBe(true);

    // Newbie got in through a group link and has a name.
    const joined = await as('newbie').post('/api/library/groups/join', { code: club.code }).expect(201);
    const seen = joined.body.groups.find((g: { id: string }) => g.id === club.id);
    expect(seen.canDelete).toBe(false);
    // The starting group has no maker: only the accounts listed in ALLOWED_EMAILS may delete it.
    expect(joined.body.groups.find((g: { id: string }) => g.id === 'family')?.canDelete).toBe(false);

    const refused = await as('newbie').delete(`/api/library/groups/${club.id}`).expect(403);
    expect(refused.body.message).toBe('Only the person who made this group can delete it.');
    await as('newbie').delete('/api/library/groups/family').expect(403);

    const edited = await as('newbie').put(`/api/library/groups/${club.id}`, { memberIds: [joined.body.me] }).expect(200);
    expect(edited.body.groups.find((g: { id: string }) => g.id === club.id).memberIds).toHaveLength(2);

    await as('sam').delete(`/api/library/groups/${club.id}`).expect(200);
  });

  it('lets members leave a group, but not its maker, and drops a group nobody is in', async () => {
    const made = await as('sam').post('/api/library/groups', { name: 'Book club', memberIds: [] }).expect(201);
    const club = made.body.groups.find((g: { name: string }) => g.name === 'Book club');
    await as('newbie').post('/api/library/groups/join', { code: club.code }).expect(201);

    const refused = await as('sam').post(`/api/library/groups/${club.id}/leave`, {}).expect(409);
    expect(refused.body.message).toBe('You made this group: delete it instead.');

    const left = await as('newbie').post(`/api/library/groups/${club.id}/leave`, {}).expect(200);
    expect(left.body.groups.map((g: { id: string }) => g.id)).not.toContain(club.id);
    // Once out, the group is unknown to them.
    await as('newbie').post(`/api/library/groups/${club.id}/leave`, {}).expect(404);
    const sam = await as('sam').get('/api/library').expect(200);
    expect(sam.body.groups.find((g: { id: string }) => g.id === club.id).memberIds).toEqual([sam.body.me]);

    // The starting group has no maker, so anyone in it may leave; the last one out removes it.
    const family = (await as('newbie').get('/api/library').expect(200)).body.groups.find((g: { id: string }) => g.id === 'family');
    if (family) await as('newbie').post('/api/library/groups/family/leave', {}).expect(200);
    await as('sam').delete(`/api/library/groups/${club.id}`).expect(200);
  });
});
