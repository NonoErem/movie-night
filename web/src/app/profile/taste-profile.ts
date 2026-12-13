import { HttpClient } from '@angular/common/http';
import { Component, computed, effect, inject, signal, untracked } from '@angular/core';
import { RouterLink } from '@angular/router';
import { Film, FilmSearchResult } from '../films/film';
import { Poster } from '../films/poster';
import { FilmTextService } from '../i18n/film-text.service';
import { LanguageService } from '../i18n/language.service';
import { LibraryService } from '../library/library.service';
import { MAX_STARS } from '../library/rating';

/** Films to rate before suggestions know someone's taste. */
export const GOAL = 10;
/** The API offers this many pages of films. */
const LAST_PAGE = 25;
const UNSEEN_KEY = (memberId: string) => `movie-night.unseen.${memberId}`;

/**
 * One well-known film at a time: rate it, or say you have not seen it, until GOAL films are rated.
 * Films you have not seen are remembered on this device, so they do not come back.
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
  private page = 0;
  protected readonly loading = signal(false);
  protected readonly failed = signal(false);
  protected readonly noMore = signal(false);
  /** Answered on this visit, whether rated or not seen. */
  private readonly answered = signal(new Set<number>());
  /** Bumped when the not-seen list changes, so it is read again. */
  private readonly unseenVersion = signal(0);
  /** After reaching the goal, the person may carry on. */
  protected readonly keepGoing = signal(false);

  protected readonly member = this.library.currentMember;
  protected readonly ratedCount = computed(() => {
    const me = this.member();
    return me ? this.library.entries().filter((e) => e.ratings[me.id]).length : 0;
  });
  protected readonly done = computed(() => this.ratedCount() >= GOAL);

  private readonly unseen = computed(() => {
    this.unseenVersion();
    const me = this.member();
    return new Set<number>(me ? JSON.parse(localStorage.getItem(UNSEEN_KEY(me.id)) ?? '[]') : []);
  });

  /** The next film this person has neither rated nor passed. */
  protected readonly current = computed(() => {
    const me = this.member();
    if (!me) return undefined;
    const answered = this.answered();
    const unseen = this.unseen();
    return this.films().find(
      (f) => !answered.has(f.id) && !unseen.has(f.id) && !this.library.entry(f.id)?.ratings[me.id],
    );
  });
  protected readonly shown = computed(() => {
    const film = this.current();
    return film && this.filmText.film(film);
  });
  protected readonly genres = computed(() =>
    (this.current()?.genres ?? []).map((genre) => this.i18n.text().genre(genre)).join(', '),
  );

  constructor() {
    // Fetches the next page whenever every film shown so far has been answered.
    effect(() => {
      const needMore = this.member() && !this.current() && !this.loading() && !this.noMore() && !this.failed();
      if (needMore) untracked(() => this.loadMore());
    });
  }

  protected rate(stars: number): void {
    const film = this.current();
    if (!film) return;
    this.library.rate(film, stars);
    this.answer(film);
  }

  protected notSeen(): void {
    const film = this.current();
    const me = this.member();
    if (!film || !me) return;
    const list = [...this.unseen(), film.id];
    localStorage.setItem(UNSEEN_KEY(me.id), JSON.stringify(list));
    this.unseenVersion.update((v) => v + 1);
    this.answer(film);
  }

  protected retry(): void {
    this.failed.set(false);
  }

  private answer(film: Film): void {
    this.answered.update((set) => new Set(set).add(film.id));
  }

  private loadMore(): void {
    if (this.page >= LAST_PAGE) {
      this.noMore.set(true);
      return;
    }
    this.loading.set(true);
    const page = this.page + 1;
    this.http.get<FilmSearchResult>(`/api/films/well-known?page=${page}`).subscribe({
      next: ({ films }) => {
        this.page = page;
        if (!films.length) this.noMore.set(true);
        const known = new Set(this.films().map((f) => f.id));
        this.films.update((list) => [...list, ...films.filter((f) => !known.has(f.id))]);
        this.loading.set(false);
      },
      error: () => {
        this.failed.set(true);
        this.loading.set(false);
      },
    });
  }
}
