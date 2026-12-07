import { Test } from '@nestjs/testing';
import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AppModule } from '../src/app.module.js';

describe('Films API (e2e)', () => {
  let app: INestApplication;

  beforeAll(async () => {
    delete process.env.TMDB_READ_TOKEN;
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleRef.createNestApplication();
    app.setGlobalPrefix('api');
    await app.init();
  });

  afterAll(() => app.close());

  it('GET /api/films?q=paddington', async () => {
    const res = await request(app.getHttpServer()).get('/api/films?q=paddington').expect(200);
    expect(res.body.films[0].title).toBe('Paddington 2');
  });
});
