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
    vi.stubGlobal('EventSource', FakeEventSource);
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting()],
    });
  });
  afterEach(() => vi.unstubAllGlobals());

  async function open(...suggestions: ReturnType<typeof suggestion>[]) {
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
    await fixture.whenStable();
    return { fixture, element, http, button };
  }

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
});
