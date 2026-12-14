import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { vi } from 'vitest';
import { LibraryService } from '../library/library.service';
import { Tonight } from './tonight';

class FakeEventSource {
  onmessage = null;
  addEventListener = vi.fn();
  close = vi.fn();
}

describe('Tonight: starting a vote', () => {
  const sam = { id: 'a', name: 'Sam' };
  const suggestion = (id: number, title: string) => ({
    film: { id, title, year: 2000, overview: '', genres: [] },
    score: 3,
    reasons: [],
    onWatchlist: true,
  });

  beforeEach(() => {
    localStorage.clear();
    vi.stubGlobal('EventSource', FakeEventSource);
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting()],
    });
  });
  afterEach(() => vi.unstubAllGlobals());

  /** Opens Tonight for Sam, with the films' platforms as `watch` gives them (none known by default). */
  async function openWith(watch: object, ...suggestions: ReturnType<typeof suggestion>[]) {
    const http = TestBed.inject(HttpTestingController);
    TestBed.inject(LibraryService).load();
    http.expectOne('/api/library').flush({ members: [sam], entries: [] });

    const fixture = TestBed.createComponent(Tonight);
    const element: HTMLElement = fixture.nativeElement;
    const button = (text: string) =>
      [...element.querySelectorAll('button')].find((b) => b.textContent!.trim() === text)!;
    fixture.detectChanges();
    button('Sam').click();
    fixture.detectChanges();
    http.expectOne('/api/recommendations?members=a').flush({ suggestions, ruledOut: [] });
    // The picker then asks for the countries, and the page where the films can be watched.
    for (let round = 0; round < 3; round++) {
      fixture.detectChanges();
      await new Promise((done) => setTimeout(done));
      http.match('/api/films/countries').forEach((request) => request.flush(['BE', 'FR']));
      http.match((request) => request.url.startsWith('/api/films/watch')).forEach((request) => {
        const ids = suggestions.map((s) => s.film.id).join(',');
        expect(request.request.url).toBe(`/api/films/watch?country=FR&ids=${ids}`);
        request.flush(watch);
      });
    }
    await fixture.whenStable();
    return { fixture, element, http, button };
  }
  const open = (...suggestions: ReturnType<typeof suggestion>[]) => openWith({}, ...suggestions);

  it('starts a vote for the people watching', async () => {
    const { http, button } = await open(suggestion(1, 'Heat'), suggestion(2, 'Up'));

    button('Start a vote').click();

    const start = http.expectOne('/api/vote');
    expect(start.request.method).toBe('POST');
    expect(start.request.body).toEqual({ members: ['a'] });
  });

  it('offers no vote with a single suggestion', async () => {
    const { button } = await open(suggestion(1, 'Heat'));

    expect(button('Start a vote')).toBeUndefined();
  });

  it('says why a vote could not start', async () => {
    const { fixture, element, http, button } = await open(suggestion(1, 'Heat'), suggestion(2, 'Up'));

    button('Start a vote').click();
    http
      .expectOne('/api/vote')
      .flush({ message: 'Choose who is watching.' }, { status: 400, statusText: 'Bad Request' });
    await fixture.whenStable();

    expect(element.querySelector('[role=alert]')!.textContent).toContain('Choose who is watching.');
  });

  describe('where to watch', () => {
    const on = (...names: string[]) => ({ stream: names.map((name) => ({ name })), rent: [], buy: [] });
    const titles = (element: HTMLElement) =>
      [...element.querySelectorAll('app-film-card h3')].map((h3) => h3.textContent!.trim());

    async function openWithPlatforms(saved: object | null) {
      if (saved) localStorage.setItem('movie-night.watch', JSON.stringify(saved));
      const opened = await openWith(
        { 1: on(), 2: on('Netflix'), 3: on('Canal+') },
        suggestion(1, 'Heat'),
        suggestion(2, 'Up'),
        suggestion(3, 'Alien'),
      );
      opened.fixture.detectChanges();
      return opened;
    }

    it('puts films on the family\'s platforms first, and the vote follows', async () => {
      const { element, http, button } = await openWithPlatforms({ country: 'FR', platforms: ['Netflix'], only: false });

      expect(titles(element)).toEqual(['Up', 'Heat', 'Alien']);
      expect(element.textContent!.match(/Not on your platforms/g)).toHaveLength(2);

      button('Start a vote').click();
      expect(http.expectOne('/api/vote').request.body).toEqual({ members: ['a'], first: [2], only: false });
    });

    it('can hide the films that are on none of them', async () => {
      const { element, button } = await openWithPlatforms({ country: 'FR', platforms: ['Netflix'], only: true });

      expect(titles(element)).toEqual(['Up']);
      expect(element.textContent).toContain('2 films hidden: not on your platforms.');
      expect(button('Start a vote')).toBeUndefined();
    });

    it('offers more films on the platforms when few suggestions are on them', async () => {
      const { fixture, element, http, button } = await openWithPlatforms({
        country: 'FR',
        platforms: ['Netflix', 'Canal+'],
        only: false,
      });
      expect(element.textContent).toContain('Only 2 suggestions are on your platforms.');

      button('Find more films on our platforms').click();
      fixture.detectChanges();
      await new Promise((done) => setTimeout(done));
      http
        .expectOne('/api/recommendations?members=a&country=FR&platforms=Canal%2B%2CNetflix')
        .flush({ suggestions: [suggestion(2, 'Up'), suggestion(4, 'Found')], ruledOut: [] });
      const asked: string[] = [];
      for (let round = 0; round < 3; round++) {
        fixture.detectChanges();
        await new Promise((done) => setTimeout(done));
        http.match((request) => request.url.startsWith('/api/films/watch')).forEach((request) => {
          asked.push(request.request.url);
          request.flush({ 4: on('Netflix') });
        });
      }
      // Only the new film is asked about: Up is known already.
      expect(asked).toEqual(['/api/films/watch?country=FR&ids=4']);
      await fixture.whenStable();
      fixture.detectChanges();

      expect(titles(element)).toEqual(['Up', 'Found']);
      expect(element.textContent).toContain('New films now come from your platforms.');
      button('Start a vote').click();
      expect(http.expectOne('/api/vote').request.body).toEqual({
        members: ['a'],
        first: [2, 4],
        only: false,
        country: 'FR',
        platforms: ['Canal+', 'Netflix'],
      });

      button('Back to the usual suggestions').click();
      fixture.detectChanges();
      await new Promise((done) => setTimeout(done));
      http.expectOne('/api/recommendations?members=a');
    });

    it('does not offer more when the platforms have enough films', async () => {
      localStorage.setItem('movie-night.watch', JSON.stringify({ country: 'FR', platforms: ['Netflix'], only: false }));
      const films = [1, 2, 3, 4, 5].map((id) => suggestion(id, `Film ${id}`));
      const { element } = await openWith(Object.fromEntries(films.map((s) => [s.film.id, on('Netflix')])), ...films);

      expect(element.textContent).not.toContain('Find more films');
    });

    it('offers the platforms tonight\'s films are on, and remembers the choice', async () => {
      const { fixture, element, button } = await openWithPlatforms(null);
      expect(titles(element)).toEqual(['Heat', 'Up', 'Alien']);
      expect(element.textContent).toContain('On no platform in this country.');

      button('Canal+').click();
      fixture.detectChanges();
      // Still open, to tick another.
      expect(element.querySelector('details')!.open).toBe(true);

      expect(titles(element)).toEqual(['Alien', 'Heat', 'Up']);
      expect(JSON.parse(localStorage.getItem('movie-night.watch')!)).toEqual({
        country: 'FR',
        platforms: ['Canal+'],
        only: false,
      });
    });
  });
});
