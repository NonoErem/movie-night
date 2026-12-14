import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { vi } from 'vitest';
import { LibraryService } from '../library/library.service';
import { VotePanel } from './vote-panel';

class FakeEventSource {
  static last: FakeEventSource;
  onmessage: ((event: { data: string }) => void) | null = null;
  ping = () => {};
  addEventListener(_type: string, listener: () => void) {
    this.ping = listener;
  }
  close = vi.fn();
  constructor() {
    FakeEventSource.last = this;
  }
}

describe('VotePanel', () => {
  beforeEach(() => {
    vi.stubGlobal('EventSource', FakeEventSource);
    TestBed.configureTestingModule({ providers: [provideHttpClient()] });
  });
  afterEach(() => vi.unstubAllGlobals());

  it('shows who is still to vote, then closes the stream', async () => {
    const fixture = TestBed.createComponent(VotePanel);
    const vote = { films: [], voters: [{ id: 'a', name: 'Sam' }], choices: {}, winner: null };

    FakeEventSource.last.onmessage!({ data: JSON.stringify({ vote }) });
    await fixture.whenStable();

    expect(fixture.nativeElement.textContent).toContain('Waiting for Sam');
    fixture.destroy();
    expect(FakeEventSource.last.close).toHaveBeenCalled();
  });
});

describe('VotePanel actions', () => {
  const sam = { id: 'a', name: 'Sam' };
  const alex = { id: 'b', name: 'Alex' };
  const heat = { id: 1, title: 'Heat', year: 1995, overview: '', genres: [] };
  const up = { id: 2, title: 'Up', year: 2009, overview: '', genres: [] };
  const running = { films: [heat, up], voters: [sam, alex], choices: {}, winner: null };

  beforeEach(() => {
    localStorage.clear();
    vi.stubGlobal('EventSource', FakeEventSource);
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting()],
    });
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    localStorage.clear();
  });

  async function open(iAm?: string) {
    const library = TestBed.inject(LibraryService);
    const http = TestBed.inject(HttpTestingController);
    library.load();
    http.expectOne('/api/library').flush({ members: [sam, alex], entries: [] });
    if (iAm) library.selectMember(iAm);

    const fixture = TestBed.createComponent(VotePanel);
    const element: HTMLElement = fixture.nativeElement;
    const receive = async (vote: object | null) => {
      FakeEventSource.last.onmessage!({ data: JSON.stringify({ vote }) });
      await fixture.whenStable();
    };
    const button = (text: string) =>
      [...element.querySelectorAll('button')].find((b) => b.textContent!.trim() === text)!;
    await fixture.whenStable();
    return { fixture, element, http, library, receive, button };
  }

  it('shows where each film on the ballot can be watched', async () => {
    const { http, receive, button, fixture } = await open('a');
    await receive(running);

    http
      .expectOne('/api/films/watch?country=FR&ids=1,2')
      .flush({ 2: { stream: [{ name: 'Netflix', logoUrl: 'https://image.tmdb.org/t/p/w92/n.png' }], rent: [], buy: [] } });
    fixture.detectChanges();

    expect(button('Up').querySelector('img[alt=Netflix]')).not.toBeNull();
    expect(button('Heat').querySelector('img[alt=Netflix]')).toBeNull();
  });

  it('sends the pick for whoever "I am" and marks it when the stream confirms', async () => {
    const { http, library, receive, button, fixture } = await open('a');
    await receive(running);

    button('Up').click();
    const pick = http.expectOne('/api/vote/choices/a');
    expect(pick.request.method).toBe('PUT');
    expect(pick.request.body).toEqual({ filmId: 2 });
    pick.flush({});

    await receive({ ...running, choices: { a: 2 } });
    expect(button('Up').getAttribute('aria-pressed')).toBe('true');
    expect(button('Heat').getAttribute('aria-pressed')).toBe('false');
    expect(fixture.nativeElement.textContent).toContain('Waiting for Alex');

    // Passing the device on: the next pick counts for the other person.
    library.selectMember('b');
    await fixture.whenStable();
    expect(button('Up').getAttribute('aria-pressed')).toBe('false');
    button('Heat').click();
    http.expectOne('/api/vote/choices/b');
  });

  it('asks for a name before offering films', async () => {
    const { element, receive, button } = await open();
    await receive(running);

    expect(element.textContent).toContain('choose your name');
    expect(button('Heat')).toBeUndefined();
  });

  it('announces the winner, then clears when the vote is closed', async () => {
    const { element, http, receive, button } = await open('a');
    await receive({ ...running, choices: { a: 2, b: 2 }, winner: up });

    expect(element.textContent).toContain('Tonight: Up');
    expect(button('Heat')).toBeUndefined();
    button('Close').click();
    expect(http.expectOne('/api/vote').request.method).toBe('DELETE');

    await receive(null);
    expect(element.textContent!.trim()).toBe('');
  });

  it('clears an old error when the vote changes', async () => {
    const { fixture, element, http, receive, button } = await open('a');
    await receive(running);
    button('Cancel vote').click();
    http.expectOne('/api/vote').error(new ProgressEvent('error'));
    await fixture.whenStable();
    expect(element.querySelector('[role=alert]')).not.toBeNull();

    await receive(running);
    expect(element.querySelector('[role=alert]')).toBeNull();
  });

  it('reconnects when the stream goes quiet, but not while pings arrive', () => {
    vi.useFakeTimers();
    const fixture = TestBed.createComponent(VotePanel);
    const first = FakeEventSource.last;

    vi.advanceTimersByTime(10000);
    first.ping();
    vi.advanceTimersByTime(10000);
    expect(FakeEventSource.last).toBe(first);

    vi.advanceTimersByTime(3000);
    expect(first.close).toHaveBeenCalled();
    expect(FakeEventSource.last).not.toBe(first);

    fixture.destroy();
    vi.useRealTimers();
  });

  it('shows why a pick was refused', async () => {
    const { fixture, element, http, receive, button } = await open('a');
    await receive(running);

    button('Up').click();
    http
      .expectOne('/api/vote/choices/a')
      .flush({ message: 'That film is not in this vote.' }, { status: 400, statusText: 'Bad Request' });
    await fixture.whenStable();

    expect(element.querySelector('[role=alert]')!.textContent).toContain('not in this vote');
  });
});
