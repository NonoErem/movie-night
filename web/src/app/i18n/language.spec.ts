import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { FilmSearch } from '../films/film-search';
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
    const library = TestBed.inject(LibraryService);
    library.selectMember('a');
    library.load();
    TestBed.inject(HttpTestingController).expectOne('/api/library').flush({ members: [{ id: 'a', name: 'Sam' }], entries: [] });
    const { fixture, text, http } = await card();
    // Nothing in English while the French text is on its way.
    expect(fixture.nativeElement.classList).toContain('translating');

    http
      .expectOne('/api/films/translations?lang=fr&ids=9')
      .flush({ 9: { title: 'Le Voyage de Chihiro', overview: 'Une fillette.' } });
    await fixture.whenStable();

    expect(text()).toContain('Le Voyage de Chihiro');
    expect(fixture.nativeElement.classList).not.toContain('translating');
    expect(text()).toContain('Familial');
    expect(text()).toContain('Ajouter à la liste');

    TestBed.inject(LibraryService).setWatchlist(film, true);
    expect(http.expectOne('/api/library/films/9/watchlist').request.body).toEqual({ film, onWatchlist: true, memberId: 'a' });
  });

  it('searches in French straight away, with no second request for the text', async () => {
    TestBed.inject(LanguageService).select('fr');
    const fixture = TestBed.createComponent(FilmSearch);
    const http = TestBed.inject(HttpTestingController);
    fixture.detectChanges();
    http.expectOne('/api/films?q=&lang=fr').flush({ source: 'tmdb', films: [], lang: 'fr', translations: {} });
    fixture.componentInstance['query'].set('chihiro');
    fixture.detectChanges();
    http
      .expectOne('/api/films?q=chihiro&lang=fr')
      .flush({ source: 'tmdb', films: [film], lang: 'fr', translations: { 9: { title: 'Le Voyage de Chihiro' } } });
    await fixture.whenStable();

    const shown = fixture.nativeElement.querySelector('app-film-card');
    expect(shown.textContent).toContain('Le Voyage de Chihiro');
    expect(shown.classList).not.toContain('translating');
    http.expectNone((request) => request.url.includes('translations'));
  });

  it('shows the English text if the French one cannot be fetched', async () => {
    TestBed.inject(LanguageService).select('fr');
    const { fixture, text, http } = await card();
    http.expectOne('/api/films/translations?lang=fr&ids=9').flush('down', { status: 502, statusText: 'Bad Gateway' });
    await fixture.whenStable();
    expect(fixture.nativeElement.classList).not.toContain('translating');
    expect(text()).toContain('Spirited Away');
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
    expect(reason({ key: 'likes', name: 'Sam', genre: 'Comedy', stars: 5.5 }, 'fr')).toBe(
      'Sam aime le genre Comédie (5,5/7 en moyenne)',
    );
    expect(reason({ key: 'taste', name: 'Sam', stars: 2, why: { en: 'Avoids gore.', fr: 'Évite le gore.' } }, 'fr')).toBe(
      'Selon ses notes, Sam donnerait environ 2/7 : Évite le gore.',
    );
    expect(error('Movie Night is full: 10 people already use it.')).toContain('10 personnes');
    expect(error('Something new.')).toBe('Something new.');
  });
});
