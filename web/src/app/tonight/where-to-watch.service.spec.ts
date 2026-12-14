import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { WhereToWatchService } from './where-to-watch.service';

describe('WhereToWatchService', () => {
  const netflix = { name: 'Netflix', logoUrl: 'https://image.tmdb.org/t/p/w92/n.png' };
  const canalVod = { name: 'Canal VOD' };

  beforeEach(() => {
    localStorage.clear();
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
  });

  it('asks once per film and country, leaving sample films out', () => {
    const where = TestBed.inject(WhereToWatchService);
    const http = TestBed.inject(HttpTestingController);

    where.load([129, -1, 129]);
    http.expectOne('/api/films/watch?country=FR&ids=129').flush({ 129: { stream: [netflix], rent: [], buy: [] } });
    where.load([129]);
    http.expectNone((request) => request.url.startsWith('/api/films/watch'));
    expect(where.options(129)?.stream).toEqual([netflix]);

    where.selectCountry('BE');
    expect(where.options(129)).toBeUndefined();
    where.load([129]);
    http.expectOne('/api/films/watch?country=BE&ids=129').flush({});
  });

  it('asks again after a failure', () => {
    const where = TestBed.inject(WhereToWatchService);
    const http = TestBed.inject(HttpTestingController);

    where.load([1]);
    http.expectOne('/api/films/watch?country=FR&ids=1').flush('', { status: 502, statusText: 'Bad Gateway' });
    where.load([1]);
    http.expectOne('/api/films/watch?country=FR&ids=1');
  });

  it('knows which films are on the family\'s platforms, counting shops', () => {
    const where = TestBed.inject(WhereToWatchService);
    where.load([1, 2, 3]);
    TestBed.inject(HttpTestingController)
      .expectOne('/api/films/watch?country=FR&ids=1,2,3')
      .flush({
        1: { stream: [netflix], rent: [], buy: [] },
        2: { stream: [], rent: [canalVod], buy: [canalVod] },
        3: { stream: [], rent: [], buy: [] },
      });

    expect(where.onOurs(1)).toBeUndefined();
    where.toggle('Canal VOD');
    expect([1, 2, 3, 4].map((id) => where.onOurs(id))).toEqual([false, true, false, undefined]);
    expect(where.platformsOf([1, 2, 3])).toEqual({ stream: [netflix], shops: [canalVod] });
  });

  it('remembers the choice on this device', () => {
    TestBed.inject(WhereToWatchService).selectCountry('CA');
    TestBed.inject(WhereToWatchService).toggle('Netflix');
    TestBed.inject(WhereToWatchService).setOnly(true);

    TestBed.resetTestingModule();
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
    const again = TestBed.inject(WhereToWatchService);
    expect([again.country(), [...again.platforms()], again.only()]).toEqual(['CA', ['Netflix'], true]);
  });
});
