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
      http.match('/api/films/platforms?country=FR').forEach((request) => request.flush([]));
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

  describe('platforms chosen first', () => {
    const netflix = { name: 'Netflix', logoUrl: 'https://image.tmdb.org/t/p/w92/n.png' };
    const many = Array.from({ length: 19 }, (_, i) => ({ name: `Platform ${i + 1}` }));

    /** Tonight as first opened, before saying who is watching. */
    async function start() {
      vi.useFakeTimers();
      const http = TestBed.inject(HttpTestingController);
      TestBed.inject(LibraryService).load();
      http.expectOne('/api/library').flush({ members: [sam], entries: [] });
      const fixture = TestBed.createComponent(Tonight);
      const element: HTMLElement = fixture.nativeElement;
      const settle = async (ms = 0) => {
        fixture.detectChanges();
        await vi.advanceTimersByTimeAsync(ms);
        fixture.detectChanges();
      };
      await settle();
      http.expectOne('/api/films/countries').flush(['BE', 'FR']);
      http.expectOne('/api/films/platforms?country=FR').flush([netflix, ...many, { name: 'Canal VOD' }]);
      await settle();
      const click = async (text: string) => {
        [...element.querySelectorAll('button')].find((b) => b.textContent!.trim() === text)!.click();
        await settle();
      };
      const offered = () =>
        [...element.querySelectorAll('.platforms button:not(.all)')].map((b) => b.textContent!.trim());
      return { http, element, settle, click, offered };
    }
    afterEach(() => vi.useRealTimers());

    it('offers the country\'s platforms before any film, the rest on demand', async () => {
      const { offered, click } = await start();

      expect(offered()).toEqual(['Netflix', ...many.map((p) => p.name)]);
      await click('Show all platforms');
      expect(offered()).toContain('Canal VOD');
    });

    it('asks only for films on the ticked platforms, and votes on those', async () => {
      const { http, click, settle, element } = await start();
      await click('Show all platforms');
      await click('Netflix');
      await click('Canal VOD');
      await click('Sam');

      http
        .expectOne('/api/recommendations?members=a&country=FR&platforms=Canal%20VOD%2CNetflix')
        .flush({ suggestions: [suggestion(1, 'Heat'), suggestion(2, 'Up')], ruledOut: [] });
      await settle();
      expect([...element.querySelectorAll('app-film-card h3')].map((h) => h.textContent)).toEqual(['Heat', 'Up']);

      await click('Start a vote');
      expect(http.expectOne('/api/vote').request.body).toEqual({
        members: ['a'],
        country: 'FR',
        platforms: ['Canal VOD', 'Netflix'],
      });
      expect(JSON.parse(localStorage.getItem('movie-night.watch')!)).toEqual({
        country: 'FR',
        platforms: ['Netflix', 'Canal VOD'],
      });
    });

    it('leaves out tonight the genres nobody feels like, with the platforms', async () => {
      const { http, click, settle, element } = await start();
      await click('Sam');
      http.expectOne('/api/recommendations?members=a').flush({ suggestions: [], ruledOut: [] });
      await settle();
      expect(element.querySelector('ol li')!.textContent!.trim()).toContain('No suggestion');

      await click('Animation');
      await click('Horror');
      await click('Netflix');
      await settle(700);
      http
        .expectOne('/api/recommendations?members=a&country=FR&platforms=Netflix&without=Animation%2CHorror')
        .flush({ suggestions: [suggestion(1, 'Heat'), suggestion(2, 'Up')], ruledOut: [] });
      await settle();
      expect(element.querySelector('app-genre-picker summary')!.textContent).toContain('without Animation, Horror');

      await click('Start a vote');
      expect(http.expectOne('/api/vote').request.body).toEqual({
        members: ['a'],
        country: 'FR',
        platforms: ['Netflix'],
        without: ['Animation', 'Horror'],
      });

      // Without platforms, the empty list says the genres are the reason.
      await click('Netflix');
      await settle(700);
      http
        .expectOne('/api/recommendations?members=a&without=Animation%2CHorror')
        .flush({ suggestions: [], ruledOut: [] });
      await settle();
      expect(element.querySelector('ol li')!.textContent!.trim()).toBe('No film to suggest without those genres. Untick one.');
      // Not saved: only the platforms are remembered.
      expect(JSON.stringify({ ...localStorage })).not.toContain('Animation');
    });

    it('waits for the last tick, hiding the films of the previous choice', async () => {
      const { http, click, settle, element } = await start();
      await click('Sam');
      http
        .expectOne('/api/recommendations?members=a')
        .flush({ suggestions: [suggestion(1, 'Heat')], ruledOut: [] });
      await settle();
      expect(element.textContent).toContain('Heat');

      await click('Netflix');
      await settle(300);
      await click('Platform 1');
      await settle(300);
      http.expectNone((request) => request.url.startsWith('/api/recommendations'));
      expect(element.textContent).not.toContain('Heat');

      await settle(400);
      http
        .expectOne('/api/recommendations?members=a&country=FR&platforms=Netflix%2CPlatform%201')
        .flush({ suggestions: [], ruledOut: [] });
      await settle();
      expect(element.textContent).toContain('No film to suggest on your platforms.');
    });
  });
});
