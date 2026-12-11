import { Test } from '@nestjs/testing';
import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { AppModule } from '../src/app.module.js';
import { signInSettings } from '../src/auth/sign-in.settings.js';
import { TokenVerifier } from '../src/auth/token-verifier.js';
import { storageKind } from '../src/storage/storage.kind.js';

/** Stands in for Firebase: each fake token is a known account. */
const accounts: Record<string, object> = {
  family: { email: 'Sam@Example.com', email_verified: true },
  stranger: { email: 'stranger@example.com', email_verified: true },
  unverified: { email: 'sam@example.com', email_verified: false },
};

describe('Sign-in (e2e)', () => {
  const folder = mkdtempSync(join(tmpdir(), 'movie-night-access-'));
  const code = 'a-long-test-invite-code';
  let app: INestApplication;
  const enter = (token: string, invite: unknown) =>
    request(app.getHttpServer()).post('/api/join').set('Cookie', `session=${token}`).send({ code: invite });
  const get = (path: string, token?: string) => {
    const call = request(app.getHttpServer()).get(path);
    return token ? call.set('Cookie', `session=${token}`) : call;
  };

  beforeAll(async () => {
    vi.stubEnv('TMDB_READ_TOKEN', '');
    vi.stubEnv('FIREBASE_API_KEY', 'public-key');
    vi.stubEnv('GOOGLE_CLOUD_PROJECT', 'test-project');
    vi.stubEnv('ALLOWED_EMAILS', ' sam@example.com ');
    vi.stubEnv('INVITE_CODE', code);
    vi.stubEnv('ACCESS_FILE', join(folder, 'access.json'));
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(TokenVerifier)
      .useValue({
        // A session cookie and a fresh Google token are both just the account's name here.
        verifySession: async (token: string) => {
          if (!accounts[token]) throw new Error('bad session');
          return accounts[token];
        },
        verifyIdToken: async (token: string) => {
          if (!accounts[token]) throw new Error('bad token');
          return accounts[token];
        },
        createSession: async (token: string) => `session-for-${token}`,
      })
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

  it('tells anyone how to sign in, without listing who may', async () => {
    const res = await get('/api/config').expect(200);
    expect(res.body).toEqual({
      firebase: { apiKey: 'public-key', projectId: 'test-project', authDomain: 'test-project.firebaseapp.com' },
    });
  });

  it('locks every other route, the live stream included', async () => {
    for (const path of ['/api/library', '/api/films?q=', '/api/vote', '/api/vote/events', '/api/recommendations']) {
      await get(path).expect(401);
    }
    await get('/api/library', 'forged').expect(401);
    await request(app.getHttpServer()).post('/api/library/members').send({ name: 'Eve' }).expect(401);
  });

  it('lets only verified accounts on the list in', async () => {
    await get('/api/films?q=', 'family').expect(200);
    await get('/api/films?q=', 'stranger').expect(403);
    await get('/api/films?q=', 'unverified').expect(403);
  });

  it('lets people join with the invite code, up to ten in all', async () => {
    await enter('stranger', 'wrong-code-wrong-code').expect(403);
    await enter('stranger', undefined).expect(403);
    await request(app.getHttpServer()).post('/api/join').send({ code }).expect(401);
    await enter('unverified', code).expect(403);
    await get('/api/films?q=', 'stranger').expect(403);

    await enter('stranger', code).expect(204);
    await get('/api/films?q=', 'stranger').expect(200);

    // One listed, one joined: eight places left.
    for (let i = 1; i <= 8; i++) {
      accounts[`guest${i}`] = { email: `guest${i}@example.com`, email_verified: true };
      await enter(`guest${i}`, code).expect(204);
    }
    accounts.eleventh = { email: 'eleventh@example.com', email_verified: true };
    const full = await enter('eleventh', code).expect(403);
    expect(full.body.message).toContain('full');
    // People already in are not turned away.
    await enter('stranger', code).expect(204);
    await enter('family', code).expect(204);
  });

  it('swaps a Google sign-in for a cookie scripts cannot read, and nothing else for a cookie', async () => {
    const start = (idToken: unknown) => request(app.getHttpServer()).post('/api/session').send({ idToken });

    const ok = await start('family').expect(201);
    expect(ok.body).toEqual({ email: 'sam@example.com' });
    const cookie = String(ok.headers['set-cookie']);
    expect(cookie).toContain('session=session-for-family');
    expect(cookie).toMatch(/HttpOnly/i);
    expect(cookie).toMatch(/SameSite=Strict/i);
    expect(cookie).toMatch(/Max-Age=1209600/i);

    await start('forged').expect(401);
    await start('unverified').expect(401);
    await start(undefined).expect(400);
    await start('a'.repeat(5000)).expect(400);
    // The token itself is not a session.
    await get('/api/session').expect(401);
    await request(app.getHttpServer()).get('/api/session').set('Authorization', 'Bearer family').expect(401);
    const who = await get('/api/session', 'stranger').expect(200);
    expect(who.body).toEqual({ email: 'stranger@example.com' });
  });

  it('ends a session by clearing the cookie', async () => {
    const res = await request(app.getHttpServer()).delete('/api/session').expect(204);
    expect(String(res.headers['set-cookie'])).toMatch(/session=;.*Expires=Thu, 01 Jan 1970/i);
  });

  it('refuses changes that come from another site, but not reads or our own pages', async () => {
    const write = () => request(app.getHttpServer()).post('/api/library/groups').set('Cookie', 'session=family');
    for (const [name, value] of [
      ['Origin', 'https://evil.example'],
      ['Origin', 'null'],
      ['Sec-Fetch-Site', 'cross-site'],
      ['Sec-Fetch-Site', 'same-site'],
    ]) {
      const refused = await write().set(name, value).send({ name: 'Friends', memberIds: [] }).expect(403);
      expect(refused.body.message).toBe('This request came from another site.');
    }
    // Past this check; what happens next is the library's business.
    const own = await write().set('Sec-Fetch-Site', 'same-origin').send({ name: 'Friends', memberIds: [] });
    expect(own.body.message).not.toBe('This request came from another site.');
    await get('/api/films?q=', 'family').set('Origin', 'https://evil.example').expect(200);
  });

  it('refuses to run open by mistake', () => {
    expect(() =>
      signInSettings({ FIREBASE_API_KEY: 'k', GOOGLE_CLOUD_PROJECT: 'p', ALLOWED_EMAILS: 'a@b.c', INVITE_CODE: 'short' }),
    ).toThrow('16 characters');
    expect(() => storageKind({ NODE_ENV: 'production' })).toThrow('firestore');
    expect(storageKind({})).toBe('file');
    expect(() => signInSettings({ NODE_ENV: 'production' })).toThrow('required in production');
    expect(() => signInSettings({ FIREBASE_API_KEY: 'k', GOOGLE_CLOUD_PROJECT: 'p' })).toThrow('ALLOWED_EMAILS');
    expect(signInSettings({})).toBeNull();
  });
});
