import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { LibraryService } from '../library/library.service';
import { TasteProfile } from './taste-profile';

const film = (id: number) => ({ id: -id, title: `Film ${id}`, year: 2000, overview: '', genres: [] });
const me = { id: 'a', name: 'Sam' };
const rated = (count: number) =>
  Array.from({ length: count }, (_, i) => ({ film: film(100 + i), onWatchlist: false, ratings: { a: 5 } }));

describe('Taste profile', () => {
  beforeEach(() => {
    localStorage.clear();
    localStorage.setItem('movie-night.language', 'en');
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting(), provideRouter([])] });
  });
  afterEach(() => localStorage.clear());

  async function open(entries = rated(0)) {
    const http = TestBed.inject(HttpTestingController);
    const library = TestBed.inject(LibraryService);
    library.selectMember('a');
    library.load();
    http.expectOne('/api/library').flush({ members: [me], entries });
    const fixture = TestBed.createComponent(TasteProfile);
    await fixture.whenStable();
    const element: HTMLElement = fixture.nativeElement;
    const button = (label: string) => [...element.querySelectorAll('button')].find((b) => b.textContent!.trim() === label)!;
    const title = () => element.querySelector('h3')?.textContent;
    return { http, fixture, element, button, title };
  }

  it('shows one film at a time: a rating saves and moves on, so does "Haven’t seen it"', async () => {
    const { http, fixture, element, button, title } = await open();
    http.expectOne('/api/films/well-known?page=1').flush({ source: 'tmdb', films: [film(1), film(2), film(3)] });
    await fixture.whenStable();
    expect(title()).toBe('Film 1');
    expect(element.textContent).toContain('0 of 10 rated');

    element.querySelector<HTMLButtonElement>('[aria-label="6 out of 7"]')!.click();
    const save = http.expectOne('/api/library/films/-1/ratings/a');
    expect(save.request.body.stars).toBe(6);
    save.flush({ members: [me], entries: [{ film: film(1), onWatchlist: false, ratings: { a: 6 } }] });
    await fixture.whenStable();
    expect(title()).toBe('Film 2');
    expect(element.textContent).toContain('1 of 10 rated');

    button('Haven’t seen it').click();
    await fixture.whenStable();
    expect(title()).toBe('Film 3');
    expect(JSON.parse(localStorage.getItem('movie-night.unseen.a')!)).toEqual([-2]);
  });

  it('skips films already rated or not seen, and fetches more when it runs out', async () => {
    localStorage.setItem('movie-night.unseen.a', JSON.stringify([-2]));
    const { http, fixture, button, title } = await open([{ film: film(1), onWatchlist: false, ratings: { a: 4 } }]);
    http.expectOne('/api/films/well-known?page=1').flush({ source: 'tmdb', films: [film(1), film(2), film(3)] });
    await fixture.whenStable();
    expect(title()).toBe('Film 3');

    button('Haven’t seen it').click();
    await fixture.whenStable();
    http.expectOne('/api/films/well-known?page=2').flush({ source: 'tmdb', films: [film(4)] });
    await fixture.whenStable();
    expect(title()).toBe('Film 4');
  });

  it('says the profile is ready at ten ratings, and lets you carry on', async () => {
    const { http, fixture, element, button, title } = await open(rated(10));
    http.match(() => true).forEach((r) => r.flush({ source: 'tmdb', films: [film(1)] }));
    await fixture.whenStable();
    expect(element.textContent).toContain('Your taste profile is ready');
    expect(title()).toBeUndefined();

    button('Rate more films').click();
    await fixture.whenStable();
    http.match(() => true).forEach((r) => r.flush({ source: 'tmdb', films: [film(1)] }));
    await fixture.whenStable();
    expect(title()).toBe('Film 1');
  });
});
