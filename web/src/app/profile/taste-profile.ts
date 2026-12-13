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
import { SkipCounts, TagCount, counted, interleave, pickNext } from './taste-learning';

/** Films to rate before suggestions know someone's taste. */
export const GOAL = 10;
/** The API offers this many pages of each kind of film. */
const LAST_PAGE = 25;
/** Fetch more films when fewer than this are left to choose from, so better ones can come up. */
const MIN_CHOICE = 15;
const UNSEEN_KEY = (memberId: string) => `movie-night.unseen.${memberId}`;
const SKIPS_KEY = (memberId: string) => `movie-night.taste-skips.${memberId}`;

type Kind = 'famous' | 'lesser';

/**
 * One film at a time: rate it, or say you have not seen it, until GOAL films are rated. Mostly
 * famous films, with some less famous ones. Kinds of film someone keeps skipping (superhero films,
 * a genre) come up less. Skipped films and what was learned from them stay on this device.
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
  private readonly pages: Record<Kind, number> = { famous: 0, lesser: 0 };
  private readonly finished: Record<Kind, boolean> = { famous: false, lesser: false };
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
    return this.films().filter(
      (f) => !answered.has(f.id) && !unseen.has(f.id) && !this.library.entry(f.id)?.ratings[me.id],
    );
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
    // Keeps enough films to choose from.
    effect(() => {
      const needMore =
        this.member() && this.candidates().length < MIN_CHOICE && !this.loading() && !this.noMore() && !this.failed();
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

  /** The next page of each kind of film that has more. */
  private loadMore(): void {
    const kinds = (['famous', 'lesser'] as const).filter((kind) => !this.finished[kind]);
    if (!kinds.length) {
      this.noMore.set(true);
      return;
    }
    this.loading.set(true);
    const requests = kinds.map((kind) =>
      this.http
        .get<FilmSearchResult>(`/api/films/well-known?page=${this.pages[kind] + 1}&kind=${kind}${this.filmText.langParam()}`)
        .pipe(map((result) => [kind, this.filmText.remember(result).films] as const)),
    );
    forkJoin(requests).subscribe({
      next: (results) => {
        const fetched: Record<Kind, Film[]> = { famous: [], lesser: [] };
        for (const [kind, films] of results) {
          this.pages[kind]++;
          if (!films.length || this.pages[kind] >= LAST_PAGE) this.finished[kind] = true;
          fetched[kind] = films;
        }
        const known = new Set(this.films().map((f) => f.id));
        const fresh = interleave(fetched.famous, fetched.lesser).filter((f) => !known.has(f.id) && known.add(f.id));
        this.films.update((list) => [...list, ...fresh]);
        if (this.finished.famous && this.finished.lesser) this.noMore.set(true);
        this.loading.set(false);
      },
      error: () => {
        this.failed.set(true);
        this.loading.set(false);
      },
    });
  }
}
