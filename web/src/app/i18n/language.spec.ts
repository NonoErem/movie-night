import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { FilmCard } from '../library/film-card';
import { LibraryService } from '../library/library.service';
import { LanguageService } from './language.service';
import { MESSAGES } from './messages';

describe('Choosing a language', () => {
  const film = { id: 9, title: 'Spirited Away', year: 2001, overview: 'A girl.', genres: ['Family'] };

  beforeEach(() => {
    localStorage.clear();
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
  });
  afterEach(() => localStorage.clear());

  async function card() {
    const fixture = TestBed.createComponent(FilmCard);
    fixture.componentRef.setInput('film', film);
    await fixture.whenStable();
    const text = () => fixture.nativeElement.textContent as string;
    return { fixture, text, http: TestBed.inject(HttpTestingController) };
  }

  it('shows a film in French, and still saves the English one', async () => {
    TestBed.inject(LanguageService).select('fr');
    const { fixture, text, http } = await card();

    http
      .expectOne('/api/films/translations?lang=fr&ids=9')
      .flush({ 9: { title: 'Le Voyage de Chihiro', overview: 'Une fillette.' } });
    await fixture.whenStable();

    expect(text()).toContain('Le Voyage de Chihiro');
    expect(text()).toContain('Familial');
    expect(text()).toContain('Ajouter à la liste');

    TestBed.inject(LibraryService).setWatchlist(film, true);
    expect(http.expectOne('/api/library/films/9/watchlist').request.body.film).toEqual(film);
  });

  it('asks for no translation in English, and remembers the choice', async () => {
    const { text, http } = await card();
    http.expectNone((request) => request.url.includes('translations'));
    expect(text()).toContain('Spirited Away');

    TestBed.inject(LanguageService).select('fr');
    expect(localStorage.getItem('movie-night.language')).toBe('fr');
  });

  it('words reasons and errors in French', () => {
    const { reason, error } = MESSAGES.fr;
    expect(reason({ key: 'likes', name: 'Sam', genre: 'Comedy', stars: 8.5 })).toBe(
      'Sam aime le genre Comédie (8,5/10 en moyenne)',
    );
    expect(error('Movie Night is full: 10 people already use it.')).toContain('10 personnes');
    expect(error('Something new.')).toBe('Something new.');
  });
});
