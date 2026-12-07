import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { FilmSearch } from './films/film-search';
import { LibraryService } from './library/library.service';

describe('FilmSearch', () => {
  beforeEach(() =>
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting()],
    }),
  );

  it('shows the films returned by the API', async () => {
    const fixture = TestBed.createComponent(FilmSearch);
    fixture.detectChanges();

    TestBed.inject(HttpTestingController)
      .expectOne('/api/films?q=')
      .flush({ source: 'sample', films: [{ id: 1, title: 'Heat', year: 1995, overview: '', genres: [] }] });
    await fixture.whenStable();

    expect(fixture.nativeElement.textContent).toContain('Heat');
  });
});

describe('LibraryService', () => {
  beforeEach(() => {
    localStorage.clear();
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting()],
    });
  });

  it('rates as the selected member', () => {
    const library = TestBed.inject(LibraryService);
    const http = TestBed.inject(HttpTestingController);
    const film = { id: -1, title: 'Heat', year: 1995, overview: '', genres: [] };

    library.addMember('Sam');
    http.expectOne('/api/library/members').flush({ members: [{ id: 'a', name: 'Sam' }], entries: [] });
    library.rate(film, 4);

    const request = http.expectOne('/api/library/films/-1/ratings/a');
    expect(request.request.body).toEqual({ film, stars: 4 });
  });
});
