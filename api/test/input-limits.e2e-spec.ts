import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { AppModule } from '../src/app.module.js';
import { serveAuthPages } from '../src/auth/auth-pages.js';
import { explainUnreadableRequests } from '../src/request-errors.js';
import { securityHeaders } from '../src/security-headers.js';

describe('Hostile input (e2e)', () => {
  const folder = mkdtempSync(join(tmpdir(), 'movie-night-limits-'));
  let app: NestExpressApplication;
  let who = '';
  const http = () => request(app.getHttpServer());
  const big = (id: number) => ({
    id,
    title: 'a'.repeat(300),
    year: 2000,
    overview: 'a'.repeat(2000),
    genres: Array<string>(20).fill('a'.repeat(40)),
  });
  const watch = (id: number, onWatchlist: boolean) =>
    http().put(`/api/library/films/${id}/watchlist`).send({ film: big(id), onWatchlist, memberId: who });

  beforeAll(async () => {
    vi.stubEnv('LIBRARY_FILE', join(folder, 'library.json'));
    vi.stubEnv('GOOGLE_CLOUD_PROJECT', '');
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleRef.createNestApplication<NestExpressApplication>();
    explainUnreadableRequests(app);
    securityHeaders(app);
    serveAuthPages(app, {
      FIREBASE_API_KEY: 'key',
      GOOGLE_CLOUD_PROJECT: 'test-project',
      ALLOWED_EMAILS: 'a@example.com',
      AUTH_DOMAIN: 'app.example',
    });
    app.setGlobalPrefix('api');
    await app.init();
  });

  afterAll(async () => {
    await app.close();
    vi.unstubAllEnvs();
    rmSync(folder, { recursive: true, force: true });
  });

  it('refuses names with line breaks or invisible characters, but keeps accents and emoji', async () => {
    for (const name of ['two\nlines', 'back\u202Ewards', 'zero\u200Bwidth']) {
      await http().post('/api/library/members').send({ name }).expect(400);
    }
    await http().post('/api/library/members').send({ name: 'Zoé 👨\u200D👩\u200D👧' }).expect(201);
  });

  it('refuses an impossible year and an oversized request', async () => {
    const film = { ...big(-1), year: 1e300 };
    await http().put('/api/library/films/-1/watchlist').send({ film, onWatchlist: true }).expect(400);
    await http().post('/api/library/members').send({ name: 'a'.repeat(200_000) }).expect(413);
  });

  it('says why a long search is refused, in JSON', async () => {
    const res = await http().get(`/api/films?q=${'a'.repeat(101)}`).expect(400);
    expect(res.body.message).toBe('Search is limited to 100 characters.');
  });

  it('answers in JSON even when the address is too long to be read at all', async () => {
    const res = await http().get(`/api/films?q=${'a'.repeat(20_000)}`).expect(431);
    expect(res.headers['content-type']).toContain('application/json');
    expect(res.body.message).toBe('This request is too long.');
  });

  it('limits what the open sign-in route will read', async () => {
    await http().post('/__/auth/handler').send('a'.repeat(100_000)).expect(413);
  });

  it('sends strict browser headers', async () => {
    const res = await http().get('/api/library').expect(200);
    expect(res.headers['x-content-type-options']).toBe('nosniff');
    expect(res.headers['x-frame-options']).toBe('SAMEORIGIN');
    expect(res.headers['x-powered-by']).toBeUndefined();
  });

  it('lets only our own scripts run', async () => {
    const res = await http().get('/api/library').expect(200);
    const policy = res.headers['content-security-policy'];
    expect(policy).toContain("script-src 'self' https://apis.google.com;");
    expect(policy).toContain("default-src 'self'");
    expect(policy).not.toMatch(/script-src[^;]*unsafe/);
  });

  it('stops the library before it outgrows its document, and still lets you remove', async () => {
    who = (await http().get('/api/library').expect(200)).body.members[0].id;
    let id = -100;
    let status = 200;
    while (status === 200 && id > -500) status = (await watch(--id, true)).status;
    expect(status).toBe(413);
    const full = await http().get('/api/library').expect(200);
    expect(Buffer.byteLength(JSON.stringify(full.body))).toBeLessThan(710_000);

    await watch(-101, false).expect(200);
    await watch(id, true).expect(200);
  }, 60_000);
});
