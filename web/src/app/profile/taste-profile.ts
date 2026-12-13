import { HttpClient } from '@angular/common/http';
import { Component, computed, effect, inject, signal, untracked } from '@angular/core';
import { RouterLink } from '@angular/router';
import { forkJoin, map } from 'rxjs';
import { Film, FilmSearchResult } from '../films/film';
import { Poster } from '../films/poster';
import { FilmTextService } from '../i18n/film-text.service';
import { LanguageService } from '../i18n/language.service';
import { LibraryService } from '../library/library.service';
import { MAX_STARS } from '../library/rating';
import { SkipCounts, TagCount, counted, fameOf, interleave, pickNext, wantedFames, withoutFullSagas } from './taste-learning';

/** Films to rate before suggestions know someone's taste. */
export const GOAL = 10;
/** The API offers this many pages of each kind of film. */
const LAST_PAGE = 25;
/** Fetch more films when fewer than this are left to choose from, so better ones can come up. */
const MIN_CHOICE = 30;
/**
 * Genres the most famous films leave out or show little of. Each fetch adds famous films of the
 * next one, so a profile sees a few of each.
 */
export const GENRES_TO_EXPLORE = [
  'Comedy', 'Animation', 'Horror', 'Romance', 'Drama', 'Crime', 'Family', 'Thriller', 'Western',
  'War', 'Documentary', 'Music', 'Mystery', 'History', 'Fantasy', 'Science Fiction',
];
/** Pages of one genre to go through: after that, it is left to the other lists. */
const GENRE_PAGES = 3;
const UNSEEN_KEY = (memberId: string) => `movie-night.unseen.${memberId}`;
const SKIPS_KEY = (memberId: string) => `movie-night.taste-skips.${memberId}`;

type Kind = 'famous' | 'lesser' | 'world';

/**
 * One film at a time: rate it, or say you have not seen it, until GOAL films are rated. Famous
 * films, mixed with less famous ones, world cinema and famous films of one genre after another.
 * It learns how famous the films should be (Blockbuster, Well known, Little known, as the API tags
 * them): someone who skips blockbusters gets less famous films, someone who skips little known films
 * gets famous ones. To build a broad
 * profile, genres shown little come forward, no saga shows more than twice, and kinds of film
 * someone keeps skipping (superhero films, a genre) come up less. Skipped films and what was
 * learned from them stay on this device.
 */
@Component({
  selector: 'app-taste-profile',
  imports: [Poster, RouterLink],
  templateUrl: './taste-profile.html',
  styleUrl: './taste-profile.scss',
})
export class TasteProfile {
  protected readonly i18n = inject(LanguageService);
  protected readonly library = inject(LibraryService);
  private readonly http = inject(HttpClient);
  private readonly filmText = inject(FilmTextService);
  protected readonly goal = GOAL;
  protected readonly stars = Array.from({ length: MAX_STARS }, (_, i) => i + 1);
  protected readonly max = MAX_STARS;

  private readonly films = signal<Film[]>([]);
  private readonly pages: Record<Kind, number> = { famous: 0, lesser: 0, world: 0 };
  private readonly finished: Record<Kind, boolean> = { famous: false, lesser: false, world: false };
  /** How many pages of each genre were fetched, and which genre comes next. */
  private readonly genrePages: Record<string, number> = {};
  private genreTurn = 0;
  protected readonly loading = signal(false);
  protected readonly failed = signal(false);
  protected readonly noMore = signal(false);
  /** Answered on this visit, whether rated or not seen. */
  private readonly answered = signal(new Set<number>());
  /** Bumped when what is stored on this device changes, so it is read again. */
  private readonly stored = signal(0);
  /** After reaching the goal, the person may carry on. */
  protected readonly keepGoing = signal(false);
  /** The film on screen. Kept until answered, so films arriving meanwhile do not replace it. */
  protected readonly current = signal<Film | undefined>(undefined);

  protected readonly member = this.library.currentMember;
  protected readonly ratedCount = computed(() => {
    const me = this.member();
    return me ? this.library.entries().filter((e) => e.ratings[me.id]).length : 0;
  });
  protected readonly done = computed(() => this.ratedCount() >= GOAL);
  /** The films this person rated, the latest first, to look back at or change. */
  protected readonly ratedFilms = computed(() => {
    const me = this.member();
    if (!me) return [];
    return this.library
      .entries()
      .filter((entry) => entry.ratings[me.id])
      .reverse()
      .map(({ film, ratings }) => ({
        film,
        shown: this.filmText.film(film),
        pending: this.filmText.pending(film),
        stars: ratings[me.id],
      }));
  });

  private readonly unseen = computed(() => {
    this.stored();
    const me = this.member();
    return new Set<number>(me ? JSON.parse(localStorage.getItem(UNSEEN_KEY(me.id)) ?? '[]') : []);
  });
  private readonly skips = computed<SkipCounts>(() => {
    this.stored();
    const me = this.member();
    return me ? JSON.parse(localStorage.getItem(SKIPS_KEY(me.id)) ?? '{}') : {};
  });

  /** Films this person has neither rated nor passed, in list order. */
  private readonly candidates = computed(() => {
    const me = this.member();
    if (!me) return [];
    const answered = this.answered();
    const unseen = this.unseen();
    const done = (f: Film) => answered.has(f.id) || unseen.has(f.id) || !!this.library.entry(f.id)?.ratings[me.id];
    const films = this.films();
    return withoutFullSagas(films.filter((f) => !done(f)), films.filter(done));
  });

  protected readonly shown = computed(() => {
    const film = this.current();
    return film && this.filmText.film(film);
  });
  protected readonly waiting = computed(() => {
    const film = this.current();
    return !!film && this.filmText.pending(film);
  });
  protected readonly genres = computed(() =>
    (this.current()?.genres ?? []).map((genre) => this.i18n.text().genre(genre)).join(', '),
  );

  constructor() {
    // Shows the next film once the last one is answered.
    effect(() => {
      if (this.current() || !this.member()) return;
      const next = pickNext(this.candidates(), this.skips());
      if (next) this.current.set(next);
    });
    // Keeps enough films to choose from, of the fames this person knows: someone who skips
    // blockbusters gets new less famous films even while unwanted blockbusters are still waiting.
    effect(() => {
      const wanted = wantedFames(this.skips());
      const choice = this.candidates().filter((film) => !fameOf(film) || wanted.has(fameOf(film)!)).length;
      const needMore = this.member() && choice < MIN_CHOICE && !this.loading() && !this.noMore() && !this.failed();
      if (needMore) untracked(() => this.loadMore());
    });
  }

  protected rate(stars: number): void {
    const film = this.current();
    if (!film) return;
    this.library.rate(film, stars);
    this.answer(film, 'rated');
  }

  protected notSeen(): void {
    const film = this.current();
    const me = this.member();
    if (!film || !me) return;
    localStorage.setItem(UNSEEN_KEY(me.id), JSON.stringify([...this.unseen(), film.id]));
    this.answer(film, 'skipped');
  }

  /** First click: shows what a reset removes. Second: does it. */
  protected readonly confirmingReset = signal(false);
  protected readonly notedCount = computed(() => {
    const me = this.member();
    return me ? this.library.entries().filter((e) => e.notes?.[me.id]).length : 0;
  });

  protected resetTastes(): void {
    const me = this.member();
    if (!me) return;
    this.library.resetTastes(() => {
      localStorage.removeItem(UNSEEN_KEY(me.id));
      localStorage.removeItem(SKIPS_KEY(me.id));
      this.stored.update((v) => v + 1);
      this.answered.set(new Set());
      this.keepGoing.set(false);
      this.confirmingReset.set(false);
      this.current.set(undefined);
    });
  }

  protected retry(): void {
    this.failed.set(false);
  }

  private answer(film: Film, answer: keyof TagCount): void {
    const me = this.member();
    if (me) localStorage.setItem(SKIPS_KEY(me.id), JSON.stringify(counted(this.skips(), film, answer)));
    this.stored.update((v) => v + 1);
    this.answered.update((set) => new Set(set).add(film.id));
    this.current.set(undefined);
  }

  /** The genre to explore next, with pages left, if any. */
  private nextGenre(): string | undefined {
    for (let i = 0; i < GENRES_TO_EXPLORE.length; i++) {
      const genre = GENRES_TO_EXPLORE[(this.genreTurn + i) % GENRES_TO_EXPLORE.length];
      if ((this.genrePages[genre] ?? 0) < GENRE_PAGES) {
        this.genreTurn += i + 1;
        return genre;
      }
    }
    return undefined;
  }

  /** The next page of each kind of film that has more, and of the next genre. */
  private loadMore(): void {
    // Fetch no more of what this person keeps skipping: blockbusters, or little known films.
    const fames = wantedFames(this.skips());
    const wanted: Record<Kind, boolean> = {
      famous: fames.has('Blockbuster'),
      lesser: fames.has('Well known'),
      world: fames.has('Little known'),
    };
    // Genres are explored at the best known level this person knows.
    const genreKind = wanted.famous ? '' : wanted.lesser ? '&kind=lesser' : '&kind=world';
    const kinds = (['famous', 'lesser', 'world'] as const).filter((kind) => wanted[kind] && !this.finished[kind]);
    const genre = this.nextGenre();
    if (!kinds.length && !genre) {
      this.noMore.set(true);
      return;
    }
    this.loading.set(true);
    const lang = this.filmText.langParam();
    const fetch = (url: string) =>
      this.http.get<FilmSearchResult>(url).pipe(map((result) => this.filmText.remember(result).films));
    const requests = [
      ...kinds.map((kind) =>
        fetch(`/api/films/well-known?page=${this.pages[kind] + 1}&kind=${kind}${lang}`).pipe(
          map((films) => [kind, films] as const),
        ),
      ),
      ...(genre
        ? [
            fetch(
              `/api/films/well-known?page=${(this.genrePages[genre] ?? 0) + 1}&genre=${encodeURIComponent(genre)}${genreKind}${lang}`,
            ).pipe(map((films) => ['genre', films] as const)),
          ]
        : []),
    ];
    forkJoin(requests).subscribe({
      next: (results) => {
        const fetched: Record<Kind | 'genre', Film[]> = { famous: [], lesser: [], world: [], genre: [] };
        for (const [kind, films] of results) {
          fetched[kind] = films;
          if (kind === 'genre') {
            // No films left of this genre: it is done.
            this.genrePages[genre!] = films.length ? (this.genrePages[genre!] ?? 0) + 1 : GENRE_PAGES;
            continue;
          }
          this.pages[kind]++;
          if (!films.length || this.pages[kind] >= LAST_PAGE) this.finished[kind] = true;
        }
        const known = new Set(this.films().map((f) => f.id));
        const fresh = interleave(fetched.famous, fetched.lesser, fetched.genre, fetched.world).filter(
          (f) => !known.has(f.id) && known.add(f.id),
        );
        this.films.update((list) => [...list, ...fresh]);
        this.loading.set(false);
      },
      error: () => {
        this.failed.set(true);
        this.loading.set(false);
      },
    });
  }
}
