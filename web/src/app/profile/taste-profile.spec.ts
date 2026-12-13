import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { LibraryService } from '../library/library.service';
import { TasteProfile } from './taste-profile';

const film = (id: number, tags?: string[]) => ({ id: -id, title: `Film ${id}`, year: 2000, overview: '', genres: [], tags });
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

  async function open(entries: object[] = rated(0)) {
    const http = TestBed.inject(HttpTestingController);
    const library = TestBed.inject(LibraryService);
    library.selectMember('a');
    library.load();
    http.expectOne('/api/library').flush({ members: [me], entries });
    const fixture = TestBed.createComponent(TasteProfile);
    await fixture.whenStable();
    const element: HTMLElement = fixture.nativeElement;
    const button = (label: string) => [...element.querySelectorAll('button')].find((b) => b.textContent!.trim() === label)!;
    const title = () => element.querySelector('.card h3')?.textContent;
    /** Answers the waiting request for each kind of film, and says which were asked for. */
    const serve = async (famous: object[], lesser: object[] = []) => {
      const requests = http.match((r) => r.url.startsWith('/api/films/well-known'));
      for (const request of requests) {
        request.flush({ source: 'tmdb', films: request.request.url.endsWith('kind=lesser') ? lesser : famous });
      }
      await fixture.whenStable();
      return requests.map((r) => r.request.url);
    };
    return { http, fixture, element, button, title, serve };
  }

  it('shows one film at a time: a rating saves and moves on, so does "Haven’t seen it"', async () => {
    const { http, fixture, element, button, title, serve } = await open();
    expect(await serve([film(1), film(2), film(3)])).toEqual([
      '/api/films/well-known?page=1&kind=famous',
      '/api/films/well-known?page=1&kind=lesser',
      '/api/films/well-known?page=1&kind=world',
      '/api/films/well-known?page=1&genre=Comedy',
    ]);
    expect(title()).toBe('Film 1');
    expect(element.textContent).toContain('0 of 10 rated');

    element.querySelector<HTMLButtonElement>('[aria-label="6 out of 7"]')!.click();
    const save = http.expectOne('/api/library/films/-1/ratings/a');
    expect(save.request.body.stars).toBe(6);
    save.flush({ members: [me], entries: [{ film: film(1), onWatchlist: false, ratings: { a: 6 } }] });
    await fixture.whenStable();
    expect(title()).toBe('Film 2');
    expect(element.textContent).toContain('1 of 10 rated');

    button('Haven’t seen it / Don’t remember').click();
    await fixture.whenStable();
    expect(title()).toBe('Film 3');
    expect(JSON.parse(localStorage.getItem('movie-night.unseen.a')!)).toEqual([-2]);
  });

  it('skips films already rated or not seen, mixes in less famous films and fetches more', async () => {
    localStorage.setItem('movie-night.unseen.a', JSON.stringify([-2]));
    const { fixture, button, title, serve } = await open([{ film: film(1), onWatchlist: false, ratings: { a: 4 } }]);
    await serve([film(1), film(2), film(3)], [film(7)]);
    expect(title()).toBe('Film 7');

    expect(await serve([film(4)], [])).toContain('/api/films/well-known?page=2&kind=lesser');
    button('Haven’t seen it / Don’t remember').click();
    await fixture.whenStable();
    expect(title()).toBe('Film 3');
    button('Haven’t seen it / Don’t remember').click();
    await fixture.whenStable();
    expect(title()).toBe('Film 4');
  });

  it('shows superhero films later after a few are skipped', async () => {
    const hero = (id: number) => film(id, ['Superhero']);
    const { fixture, button, title, serve } = await open();
    await serve([hero(1), hero(2), hero(3), hero(4), ...[5, 6, 7, 8, 9, 10].map((id) => film(id))]);
    for (const id of [1, 2]) {
      expect(title()).toBe(`Film ${id}`);
      button('Haven’t seen it / Don’t remember').click();
      await fixture.whenStable();
    }
    expect(title()).toBe('Film 5');
    expect(JSON.parse(localStorage.getItem('movie-night.taste-skips.a')!).Superhero).toEqual({ rated: 0, skipped: 2 });
  });

  it('says the profile is ready at ten ratings, and lets you carry on', async () => {
    const { fixture, element, button, title, serve } = await open(rated(10));
    await serve([film(1)]);
    expect(element.textContent).toContain('Your taste profile is ready');
    expect(title()).toBeUndefined();

    button('Rate more films').click();
    await fixture.whenStable();
    expect(title()).toBe('Film 1');
  });

  it('resets tastes only after a second, clear confirmation', async () => {
    localStorage.setItem('movie-night.unseen.a', JSON.stringify([-1]));
    localStorage.setItem('movie-night.taste-skips.a', JSON.stringify({ Superhero: { rated: 0, skipped: 2 } }));
    const entries = [
      { film: film(2), onWatchlist: false, ratings: { a: 5 }, notes: { a: 'Great.' } },
      { film: film(3), onWatchlist: true, wantedBy: ['a'], ratings: { a: 3 } },
    ];
    const { http, fixture, element, button, title, serve } = await open(entries);
    await serve([film(1), film(2), film(3), film(4)]);
    expect(title()).toBe('Film 4');

    // The first click only explains what would be removed.
    button('Reset my tastes').click();
    await fixture.whenStable();
    http.expectNone((r) => r.method === 'DELETE');
    expect(element.textContent).toContain('This removes your 2 ratings and 1 note');
    button('Cancel').click();
    await fixture.whenStable();
    expect(element.textContent).not.toContain('This removes');

    button('Reset my tastes').click();
    await fixture.whenStable();
    button('Yes, reset my tastes').click();
    http
      .expectOne({ method: 'DELETE', url: '/api/library/members/a/ratings' })
      .flush({ members: [me], entries: [{ film: film(3), onWatchlist: true, wantedBy: ['a'], ratings: {} }] });
    await fixture.whenStable();

    expect(localStorage.getItem('movie-night.unseen.a')).toBeNull();
    expect(localStorage.getItem('movie-night.taste-skips.a')).toBeNull();
    expect(element.textContent).toContain('0 of 10 rated');
    // The films rated or skipped before come back, from the top of the list.
    expect(title()).toBe('Film 1');
  });

  it('lists the films you rated, the latest first, and lets you change a rating', async () => {
    const entries = [
      { film: film(2), onWatchlist: false, ratings: { a: 5 } },
      { film: film(3), onWatchlist: false, ratings: { a: 2, b: 7 } },
      { film: film(4), onWatchlist: false, ratings: { b: 6 } },
    ];
    const { http, element, serve } = await open(entries);
    await serve([film(1)]);

    const rows = () => [...element.querySelectorAll('.rated li')].map((li) => li.querySelector('.rated-title')!.textContent!.trim());
    expect(element.textContent).toContain('Films you rated (2)');
    expect(rows()).toEqual(['Film 3 · 2000', 'Film 2 · 2000']);
    // Above the film to rate, right under the title.
    expect(element.querySelector('h2')!.nextElementSibling!.textContent).toContain('Reset my tastes');

    element.querySelector<HTMLButtonElement>('.rated li [aria-label="6 out of 7"]')!.click();
    const save = http.expectOne('/api/library/films/-3/ratings/a');
    expect(save.request.body.stars).toBe(6);
  });

  it('shows at most two films of one saga', async () => {
    const saga = (id: number) => ({ ...film(id), collection: 1241 });
    const { fixture, button, title, serve } = await open();
    await serve([saga(1), saga(2), saga(3), film(4)]);
    expect(title()).toBe('Film 1');
    button('Haven’t seen it / Don’t remember').click();
    await fixture.whenStable();
    expect(title()).toBe('Film 2');
    button('Haven’t seen it / Don’t remember').click();
    await fixture.whenStable();
    expect(title()).toBe('Film 4');
  });

  it('shows less famous films to someone who keeps skipping blockbusters', async () => {
    const tagged = (id: number, fame: string) => film(id, [fame]);
    const { fixture, button, title, serve } = await open();
    // 33 films, enough to choose from: nothing more is fetched until four are answered.
    const blockbusters = (ids: number[]) => ids.map((id) => tagged(id, 'Blockbuster'));
    const list = [...blockbusters([1, 2, 3, 4, 5, 6, 7, 8, 9, 10]), tagged(20, 'Well known')];
    await serve([...list, ...blockbusters(Array.from({ length: 22 }, (_, i) => 30 + i))], []);
    const skip = async () => {
      button('Haven’t seen it / Don’t remember').click();
      await fixture.whenStable();
    };
    expect(title()).toBe('Film 1');
    await skip();
    await skip();
    // Without learning, Film 3 would come next. The less famous film, eight places down, comes first.
    expect(title()).toBe('Film 20');
    await skip();
    expect(title()).toBe('Film 3');
    // A third blockbuster skipped: blockbusters are no longer fetched.
    await skip();

    // And no more blockbusters are fetched: genres come from the less famous films too.
    const asked = await serve([], [tagged(21, 'Little known')]);
    expect(asked.some((url) => url.includes('kind=famous'))).toBe(false);
    expect(asked).toContain('/api/films/well-known?page=1&genre=Animation&kind=lesser');
  });
});
