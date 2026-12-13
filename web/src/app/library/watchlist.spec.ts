import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { FilmCard } from './film-card';
import { LibraryService } from './library.service';
import { OurFilms } from './our-films';

const people = [
  { id: 'a', name: 'Sam' },
  { id: 'b', name: 'Robin' },
  { id: 'c', name: 'Alex' },
];
const film = (id: number, title: string) => ({ id, title, year: 2000, overview: '', genres: [] });
const entries = [
  { film: film(1, 'Mine'), onWatchlist: true, wantedBy: ['a'], ratings: {} },
  { film: film(2, 'Robins pick'), onWatchlist: true, wantedBy: ['b'], ratings: {} },
  { film: film(3, 'Alexs pick'), onWatchlist: true, wantedBy: ['c'], ratings: {} },
  { film: film(4, 'Rated only'), onWatchlist: false, wantedBy: [], ratings: { a: 5 } },
];
const groups = [{ id: 'g', name: 'Family', memberIds: ['a', 'b'] }];

describe('Personal watchlists', () => {
  beforeEach(() => {
    localStorage.clear();
    localStorage.setItem('movie-night.language', 'en');
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
  });
  afterEach(() => localStorage.clear());

  function start() {
    const http = TestBed.inject(HttpTestingController);
    const library = TestBed.inject(LibraryService);
    library.selectMember('a');
    library.load();
    http.expectOne('/api/library').flush({ members: people, entries, groups });
    return { http, library };
  }

  it("shows in Our films only what the group's people want", async () => {
    const { http, library } = start();
    const fixture = TestBed.createComponent(OurFilms);
    http.match('/api/library').forEach((r) => r.flush({ members: people, entries, groups }));
    await fixture.whenStable();
    const text = () => fixture.nativeElement.textContent as string;

    // No group: everybody's.
    expect(text()).toContain('Alexs pick');
    expect(text()).not.toContain('Rated only');

    library.selectGroup('g');
    await fixture.whenStable();
    expect(text()).toContain('Mine');
    expect(text()).toContain('Robins pick');
    expect(text()).not.toContain('Alexs pick');
  });

  it('marks your own wish, and names the others shown who want it', async () => {
    start();
    library().selectGroup('g');
    const fixture = TestBed.createComponent(FilmCard);
    fixture.componentRef.setInput('film', film(2, 'Robins pick'));
    await fixture.whenStable();
    const element: HTMLElement = fixture.nativeElement;

    expect(element.textContent).toContain('Add to watchlist');
    expect(element.textContent).toContain('On the watchlist of Robin');
  });

  const library = () => TestBed.inject(LibraryService);
});
