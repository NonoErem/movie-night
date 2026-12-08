import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AppModule } from '../src/app.module.js';
import { serveWeb } from '../src/serve-web.js';

describe('Serving the website (e2e)', () => {
  const folder = mkdtempSync(join(tmpdir(), 'movie-night-web-'));
  let app: NestExpressApplication;
  const get = (path: string) => request(app.getHttpServer()).get(path);

  beforeAll(async () => {
    writeFileSync(join(folder, 'index.html'), '<title>Movie Night</title>');
    writeFileSync(join(folder, 'main.js'), 'start()');
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleRef.createNestApplication<NestExpressApplication>();
    serveWeb(app, folder);
    app.setGlobalPrefix('api');
    await app.init();
  });

  afterAll(async () => {
    await app.close();
    rmSync(folder, { recursive: true, force: true });
  });

  it('serves the pages and their files', async () => {
    expect((await get('/').expect(200)).text).toContain('Movie Night');
    expect((await get('/tonight').set('Accept', 'text/html').expect(200)).text).toContain('Movie Night');
    expect((await get('/main.js').expect(200)).text).toBe('start()');
  });

  it('leaves the API alone', async () => {
    expect((await get('/api/config').expect(200)).body).toEqual({ firebase: null });
    await get('/api/nothing').set('Accept', 'text/html').expect(404);
  });
});
