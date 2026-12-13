import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AppModule } from '../src/app.module.js';

describe('Vote API (e2e)', () => {
  const folder = mkdtempSync(join(tmpdir(), 'movie-night-vote-'));
  const film = { id: -1, title: 'Spirited Away', year: 2001, overview: 'Spirits.', genres: ['Animation'] };
  let app: INestApplication;
  let url: string;
  let sam: string;
  let alex: string;

  const http = () => request(app.getHttpServer());

  /** Opens the event stream as a browser would and reads one message at a time. */
  async function listen() {
    const abort = new AbortController();
    const res = await fetch(`${url}/api/vote/events`, {
      signal: AbortSignal.any([abort.signal, AbortSignal.timeout(4000)]),
    });
    const reader = res.body!.pipeThrough(new TextDecoderStream()).getReader();
    let buffer = '';
    const next = async () => {
      for (;;) {
        const end = buffer.indexOf('\n\n');
        if (end >= 0) {
          const block = buffer.slice(0, end);
          buffer = buffer.slice(end + 2);
          const data = block.split('\n').find((line) => line.startsWith('data: '));
          if (data) return JSON.parse(data.slice('data: '.length));
          continue;
        }
        const { value, done } = await reader.read();
        if (done) throw new Error('The stream ended.');
        buffer += value;
      }
    };
    return { type: res.headers.get('content-type'), next, close: () => abort.abort() };
  }

  beforeAll(async () => {
    process.env.LIBRARY_FILE = join(folder, 'library.json');
    delete process.env.GOOGLE_CLOUD_PROJECT;
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleRef.createNestApplication();
    app.setGlobalPrefix('api');
    await app.listen(0, '127.0.0.1');
    url = await app.getUrl();

    await http().post('/api/library/members').send({ name: 'Sam' }).expect(201);
    const res = await http().post('/api/library/members').send({ name: 'Alex' }).expect(201);
    [sam, alex] = res.body.members.map((m: { id: string }) => m.id);
  });

  afterAll(async () => {
    await app.close();
    delete process.env.LIBRARY_FILE;
    rmSync(folder, { recursive: true, force: true });
  });

  it('answers with clear errors before a vote can run', async () => {
    expect((await http().get('/api/vote').expect(200)).body).toEqual({ vote: null });
    await http().post('/api/vote').expect(400);
    await http().post('/api/vote').send({ members: ['nobody'] }).expect(400);
    await http().put(`/api/vote/choices/${sam}`).send({ filmId: -1 }).expect(404);
  });

  it('rejects bad picks', async () => {
    await http().put('/api/library/films/-1/watchlist').send({ film, onWatchlist: true, memberId: sam }).expect(200);
    await http().post('/api/vote').send({ members: [sam] }).expect(201);
    await http().put(`/api/vote/choices/${sam}`).expect(400);
    await http().put(`/api/vote/choices/${sam}`).send({ filmId: 99 }).expect(400);
    await http().put(`/api/vote/choices/${alex}`).send({ filmId: -1 }).expect(404);
    expect((await http().get('/api/vote').expect(200)).body.vote.choices).toEqual({});
    await http().delete('/api/vote').expect(200);
  });

  it('pushes every change to every open screen, including one that joins late', async () => {
    const first = await listen();
    expect(first.type).toContain('text/event-stream');
    expect(await first.next()).toEqual({ vote: null });

    await http().post('/api/vote').send({ members: [sam, alex] }).expect(201);
    expect((await first.next()).vote.choices).toEqual({});

    await http().put(`/api/vote/choices/${sam}`).send({ filmId: -1 }).expect(200);
    expect((await first.next()).vote).toMatchObject({ choices: { [sam]: -1 }, winner: null });

    const late = await listen();
    expect((await late.next()).vote.choices).toEqual({ [sam]: -1 });

    await http().put(`/api/vote/choices/${alex}`).send({ filmId: -1 }).expect(200);
    expect((await first.next()).vote.winner.title).toBe('Spirited Away');
    expect((await late.next()).vote.winner.title).toBe('Spirited Away');

    await http().delete('/api/vote').expect(200);
    expect(await first.next()).toEqual({ vote: null });
    expect(await late.next()).toEqual({ vote: null });

    first.close();
    late.close();
  });

  it("counts only the watching people's watchlists in suggestions", async () => {
    await http().put('/api/library/films/-1/watchlist').send({ film, onWatchlist: true, memberId: sam }).expect(200);
    const suggestion = async (who: string) =>
      (await http().get(`/api/recommendations?members=${who}`).expect(200)).body.suggestions.find(
        (s: { film: { id: number } }) => s.film.id === -1,
      );
    expect((await suggestion(sam))?.onWatchlist).toBe(true);
    expect((await suggestion(alex))?.onWatchlist ?? false).toBe(false);
    await http().put('/api/library/films/-1/watchlist').send({ film, onWatchlist: true }).expect(400);
  });
});
