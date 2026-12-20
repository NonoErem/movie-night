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

  it('GET /api/films/well-known takes a page from 1 to 25', async () => {
    const res = await request(app.getHttpServer()).get('/api/films/well-known?page=1').expect(200);
    expect(res.body.films.length).toBeGreaterThan(0);
    for (const page of ['0', '26', 'x', '1.5', '']) {
      await request(app.getHttpServer()).get(`/api/films/well-known?page=${page}`).expect(400);
    }
    await request(app.getHttpServer()).get('/api/films/well-known?page=1&kind=lesser').expect(200);
    await request(app.getHttpServer()).get('/api/films/well-known?page=1&kind=toString').expect(400);
    await request(app.getHttpServer()).get('/api/films/well-known?page=1&genre=Horror').expect(200);
    await request(app.getHttpServer()).get('/api/films/well-known?page=1&kind=world').expect(200);
    await request(app.getHttpServer()).get('/api/films/well-known?page=1&genre=constructor').expect(400);
  });

  it('sends the films\' text in the asked language with search and the taste profile', async () => {
    const search = await request(app.getHttpServer()).get('/api/films?q=paddington&lang=fr').expect(200);
    // Sample films exist in English only, so there is nothing to add, but the language is confirmed.
    expect(search.body).toMatchObject({ lang: 'fr', translations: {} });
    const english = await request(app.getHttpServer()).get('/api/films?q=paddington&lang=en').expect(200);
    expect(english.body.translations).toBeUndefined();
    await request(app.getHttpServer()).get('/api/films?q=paddington&lang=toString').expect(400);
    await request(app.getHttpServer()).get('/api/films/well-known?page=1&lang=de').expect(400);
  });

  it('GET /api/films/watch takes a country code', async () => {
    // Without a token the API knows no platforms, but the country is checked.
    await request(app.getHttpServer()).get('/api/films/watch?country=FR&ids=1,2').expect(200, {});
    await request(app.getHttpServer()).get('/api/films/watch?country=france&ids=1').expect(400);
    await request(app.getHttpServer()).get('/api/films/watch?ids=1').expect(400);
    await request(app.getHttpServer()).get('/api/films/countries').expect(200, []);
    await request(app.getHttpServer()).get('/api/films/platforms?country=FR').expect(200, []);
    await request(app.getHttpServer()).get('/api/films/platforms').expect(400);
    // Suggestions looked for on platforms need a country and platforms.
    await request(app.getHttpServer()).get('/api/recommendations?members=x&country=fr&platforms=Netflix').expect(400);
    await request(app.getHttpServer()).get('/api/recommendations?members=x&country=FR').expect(400);
  });

  it('GET /api/films/translations knows only the offered languages', async () => {
    await request(app.getHttpServer()).get('/api/films/translations?lang=fr&ids=1,-2,x').expect(200, {});
    await request(app.getHttpServer()).get('/api/films/translations?lang=toString&ids=1').expect(400);
    await request(app.getHttpServer()).get('/api/films/translations?ids=1').expect(400);
  });
});
