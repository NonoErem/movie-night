import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AppModule } from '../src/app.module.js';

describe('Library API (e2e)', () => {
  const folder = mkdtempSync(join(tmpdir(), 'movie-night-'));
  const film = { id: -1, title: 'Spirited Away', year: 2001, overview: 'Spirits.', genres: ['Animation'] };
  let app: INestApplication;
  let memberId: string;

  const http = () => request(app.getHttpServer());

  beforeAll(async () => {
    process.env.LIBRARY_FILE = join(folder, 'library.json');
    delete process.env.GOOGLE_CLOUD_PROJECT;
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleRef.createNestApplication();
    app.setGlobalPrefix('api');
    await app.init();
  });

  afterAll(async () => {
    await app.close();
    delete process.env.LIBRARY_FILE;
    rmSync(folder, { recursive: true, force: true });
  });

  it('adds a member once', async () => {
    const res = await http().post('/api/library/members').send({ name: ' Sam ' }).expect(201);
    memberId = res.body.members[0].id;
    expect(res.body.members[0].name).toBe('Sam');
    await http().post('/api/library/members').send({ name: 'sam' }).expect(409);
    await http().post('/api/library/members').send({}).expect(400);
  });

  it('keeps TMDB posters, and no other address', async () => {
    const url = 'https://image.tmdb.org/t/p/w342/abc123.jpg';
    const other = { ...film, id: -2 };
    const save = (extra: object) =>
      http().put('/api/library/films/-2/watchlist').send({ film: { ...other, ...extra }, onWatchlist: true, memberId }).expect(200);
    const stored = (body: { entries: { film: { id: number; posterUrl?: string } }[] }) =>
      body.entries.find((e) => e.film.id === -2)!.film.posterUrl;

    expect(stored((await save({ posterUrl: 'https://evil.example/x.jpg' })).body)).toBeUndefined();
    expect(stored((await save({ posterUrl: url })).body)).toBe(url);
    expect(stored((await save({})).body)).toBe(url);
    await http().put('/api/library/films/-2/watchlist').send({ film: other, onWatchlist: false, memberId }).expect(200);
  });

  it('stores a note, replaces it, and drops the film once nothing is left', async () => {
    const note = `/api/library/films/-3/notes/${memberId}`;
    const other = { ...film, id: -3 };

    const saved = await http().put(note).send({ film: other, note: '  Warm and funny.  ' }).expect(200);
    expect(saved.body.entries.find((e: { film: { id: number } }) => e.film.id === -3).notes).toEqual({
      [memberId]: 'Warm and funny.',
    });
    await http().put(note).send({ film: other, note: 'x'.repeat(301) }).expect(400);
    await http().put(note).send({ film: other, note: 5 }).expect(400);
    await http().put(`/api/library/films/-3/notes/nobody`).send({ film: other, note: 'Hi' }).expect(404);

    const cleared = await http().put(note).send({ film: other, note: '' }).expect(200);
    expect(cleared.body.entries.some((e: { film: { id: number } }) => e.film.id === -3)).toBe(false);
  });

  it('stores ratings and the watchlist, then drops unused films', async () => {
    const rating = `/api/library/films/-1/ratings/${memberId}`;
    await http().put('/api/library/films/-1/watchlist').send({ film, onWatchlist: true, memberId }).expect(200);
    await http().put(rating).send({ film, stars: 4 }).expect(200);

    const saved = await http().get('/api/library').expect(200);
    expect(saved.body.entries).toEqual([{ film, onWatchlist: true, wantedBy: [memberId], ratings: { [memberId]: 4 } }]);

    await http().put(rating).send({ film, stars: null }).expect(200);
    const res = await http().put('/api/library/films/-1/watchlist').send({ film, onWatchlist: false, memberId });
    expect(res.body.entries).toEqual([]);
  });

  it('suggests from the watchlist for the people watching', async () => {
    await http().put('/api/library/films/-1/watchlist').send({ film, onWatchlist: true, memberId }).expect(200);
    const res = await http().get(`/api/recommendations?members=${memberId}`).expect(200);
    expect(res.body.suggestions[0].film.title).toBe('Spirited Away');
    await http().get('/api/recommendations').expect(400);
    // Not in the mood for animation tonight.
    const tonight = await http().get(`/api/recommendations?members=${memberId}&without=Animation,Horror`).expect(200);
    expect(tonight.body.suggestions.map((s: { film: { title: string } }) => s.film.title)).not.toContain('Spirited Away');
    await http().get(`/api/recommendations?members=${memberId}&without=Cartoons`).expect(400);
    await http().post('/api/vote').send({ members: [memberId], without: ['Cartoons'] }).expect(400);
  });

  it('runs a vote from start to winner', async () => {
    await http().post('/api/vote').send({ members: [memberId] }).expect(201);
    const res = await http().put(`/api/vote/choices/${memberId}`).send({ filmId: -1 }).expect(200);
    expect(res.body.vote.winner.title).toBe('Spirited Away');
    expect((await http().delete('/api/vote').expect(200)).body).toEqual({ vote: null });
  });

  it('creates, changes and deletes a group', async () => {
    const created = await http().post('/api/library/groups').send({ name: ' Family ', memberIds: [memberId, memberId] }).expect(201);
    const [group] = created.body.groups;
    expect(group).toMatchObject({ name: 'Family', memberIds: [memberId] });

    await http().post('/api/library/groups').send({ name: 'family' }).expect(409);
    await http().post('/api/library/groups').send({ name: '' }).expect(400);
    await http().post('/api/library/groups').send({ name: 'Ghosts', memberIds: ['nobody'] }).expect(404);
    await http().post('/api/library/groups').send({ name: 'Bad', memberIds: 'x' }).expect(400);

    // A person added while a group is open joins that group.
    const added = await http().post('/api/library/members').send({ name: 'Robin', groupId: group.id }).expect(201);
    const robin = added.body.members.find((m: { name: string }) => m.name === 'Robin').id;
    expect(added.body.groups[0].memberIds).toEqual([memberId, robin]);
    await http().post('/api/library/members').send({ name: 'Lost', groupId: 'nope' }).expect(404);

    const renamed = await http().put(`/api/library/groups/${group.id}`).send({ name: 'Cousins', memberIds: [robin] }).expect(200);
    expect(renamed.body.groups[0]).toMatchObject({ name: 'Cousins', memberIds: [robin] });
    await http().put('/api/library/groups/nope').send({ name: 'X' }).expect(404);

    const gone = await http().delete(`/api/library/groups/${group.id}`).expect(200);
    expect(gone.body.groups).toEqual([]);
    expect(gone.body.members).toHaveLength(2);
    await http().delete(`/api/library/groups/${group.id}`).expect(404);
  });

  it('resets one person\'s tastes and keeps their watchlist', async () => {
    await http().put(`/api/library/films/-1/ratings/${memberId}`).send({ film, stars: 6 }).expect(200);
    await http().put('/api/library/films/-1/watchlist').send({ film, onWatchlist: true, memberId }).expect(200);
    const res = await http().delete(`/api/library/members/${memberId}/ratings`).expect(200);
    expect(res.body.entries.find((e: { film: { id: number } }) => e.film.id === -1)).toMatchObject({ onWatchlist: true, ratings: {} });
    await http().put('/api/library/films/-1/watchlist').send({ film, onWatchlist: false, memberId }).expect(200);
    await http().delete('/api/library/members/nobody/ratings').expect(404);
  });

  it('rejects bad input', async () => {
    await http().put(`/api/library/films/-1/ratings/${memberId}`).send({ film, stars: 8 }).expect(400);
    await http().put('/api/library/films/-1/ratings/nobody').send({ film, stars: 3 }).expect(404);
    await http().put('/api/library/films/-2/watchlist').send({ film, onWatchlist: true, memberId }).expect(400);
  });
});
