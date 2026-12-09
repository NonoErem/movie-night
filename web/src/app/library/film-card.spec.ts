import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { FilmCard } from './film-card';
import { LibraryService } from './library.service';

describe('FilmCard notes', () => {
  const film = { id: 7, title: 'Heat', year: 1995, overview: '', genres: [] };
  const sam = { id: 'a', name: 'Sam' };

  beforeEach(() => {
    localStorage.clear();
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
  });
  afterEach(() => localStorage.clear());

  /** Opens a card for Sam, whose rating and note are whatever the library holds. */
  async function open(entry?: { ratings: Record<string, number>; notes?: Record<string, string> }) {
    const http = TestBed.inject(HttpTestingController);
    const library = TestBed.inject(LibraryService);
    library.selectMember('a');
    library.load();
    http.expectOne('/api/library').flush({
      members: [sam],
      entries: entry ? [{ film, onWatchlist: false, ...entry }] : [],
    });

    const fixture = TestBed.createComponent(FilmCard);
    fixture.componentRef.setInput('film', film);
    await fixture.whenStable();
    const element: HTMLElement = fixture.nativeElement;
    const button = (text: string) =>
      [...element.querySelectorAll('button')].find((b) => b.textContent!.trim() === text);
    return { fixture, element, http, button };
  }

  it('offers a note only once a film is rated', async () => {
    const unrated = await open();
    expect(unrated.button('Say why')).toBeUndefined();
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });

    const rated = await open({ ratings: { a: 6 } });
    expect(rated.button('Say why')).toBeDefined();
  });

  it('saves the note, trimmed, for the current member only', async () => {
    const { fixture, element, http, button } = await open({ ratings: { a: 6 } });

    button('Say why')!.click();
    fixture.detectChanges();
    const box = element.querySelector('textarea')!;
    box.value = '  Calm, and the cast is great.  ';
    element.querySelector('form')!.dispatchEvent(new Event('submit'));

    const request = http.expectOne('/api/library/films/7/notes/a');
    expect(request.request.method).toBe('PUT');
    expect(request.request.body).toEqual({ film, note: 'Calm, and the cast is great.' });
  });

  it('shows the saved note, and clears it when it is emptied', async () => {
    const { fixture, element, http, button } = await open({ ratings: { a: 2 }, notes: { a: 'Too slow.' } });
    expect(element.textContent).toContain('Too slow.');

    button('Edit note')!.click();
    fixture.detectChanges();
    element.querySelector('textarea')!.value = '   ';
    element.querySelector('form')!.dispatchEvent(new Event('submit'));

    expect(http.expectOne('/api/library/films/7/notes/a').request.body).toEqual({ film, note: null });
  });
});
