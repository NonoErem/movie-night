import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { AppModule } from '../src/app.module.js';
import { serveAuthPages } from '../src/auth/auth-pages.js';

describe('Sign-in pages on the app address (e2e)', () => {
  let app: NestExpressApplication;
  const upstream = vi.fn(
    async () => new Response('<script>handler</script>', { headers: { 'content-type': 'text/html' } }),
  );

  beforeAll(async () => {
    vi.stubEnv('FIREBASE_API_KEY', 'public-key');
    vi.stubEnv('GOOGLE_CLOUD_PROJECT', 'test-project');
    vi.stubEnv('ALLOWED_EMAILS', 'sam@example.com');
    vi.stubEnv('AUTH_DOMAIN', 'movies.example');
    vi.stubGlobal('fetch', upstream);
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleRef.createNestApplication<NestExpressApplication>();
    serveAuthPages(app);
    app.setGlobalPrefix('api');
    await app.init();
  });

  afterAll(async () => {
    await app.close();
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  });

  it('tells the browser to sign in on this address', async () => {
    const res = await request(app.getHttpServer()).get('/api/config').expect(200);
    expect(res.body.firebase.authDomain).toBe('movies.example');
  });

  it('fetches sign-in pages from Firebase, without passing cookies on', async () => {
    const res = await request(app.getHttpServer())
      .get('/__/auth/handler?mode=popup')
      .set('Cookie', 'private=1')
      .expect(200);
    expect(res.text).toContain('handler');
    const [url, options] = upstream.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe('https://test-project.firebaseapp.com/__/auth/handler?mode=popup');
    expect(options.headers).toEqual({});
  });

  it('forwards nothing else', async () => {
    upstream.mockClear();
    await request(app.getHttpServer()).get('/api/library').expect(401);
    expect(upstream).not.toHaveBeenCalled();
  });
});
