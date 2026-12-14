import { HttpClient, HttpErrorResponse, httpResource } from '@angular/common/http';
import { Component, computed, effect, inject, signal } from '@angular/core';
import { Film } from '../films/film';
import { FilmTextService } from '../i18n/film-text.service';
import { LanguageService } from '../i18n/language.service';
import { Reason } from '../i18n/messages';
import { FilmCard } from '../library/film-card';
import { LibraryService } from '../library/library.service';
import { VotePanel } from './vote-panel';
import { WatchBadges } from './watch-badges';
import { WatchPicker } from './watch-picker';
import { WhereToWatchService } from './where-to-watch.service';

interface Recommendations {
  suggestions: { film: Film; score: number; reasons: Reason[]; onWatchlist: boolean }[];
  ruledOut: { film: Film; reasons: Reason[] }[];
}

@Component({
  selector: 'app-tonight',
  imports: [FilmCard, VotePanel, WatchBadges, WatchPicker],
  templateUrl: './tonight.html',
  styleUrl: './tonight.scss',
})
export class Tonight {
  protected readonly library = inject(LibraryService);
  protected readonly i18n = inject(LanguageService);
  protected readonly filmText = inject(FilmTextService);
  protected readonly watching = signal<ReadonlySet<string>>(new Set());

  private readonly ids = computed(() => [...this.watching()].sort().join(','));

  /** Stays idle until somebody is selected. Reloads when ratings or the watchlist change. */
  protected readonly results = httpResource<Recommendations>(() => {
    this.library.entries();
    return this.ids()
      ? { url: `/api/recommendations?members=${encodeURIComponent(this.ids())}` }
      : undefined;
  });

  protected readonly where = inject(WhereToWatchService);

  /**
   * The suggestions as shown: with platforms chosen, films on them first, then those not known yet,
   * then the others, or without the others when only the family's platforms are wanted.
   */
  protected readonly shown = computed(() => {
    const suggestions = this.results.hasValue() ? this.results.value().suggestions : [];
    if (!this.where.sorting()) return suggestions;
    const rank = (filmId: number) => {
      const ours = this.where.onOurs(filmId);
      return ours ? 0 : ours === undefined ? 1 : 2;
    };
    const sorted = [...suggestions].sort((a, b) => rank(a.film.id) - rank(b.film.id));
    return this.where.only() ? sorted.filter((s) => this.where.onOurs(s.film.id) !== false) : sorted;
  });
  protected readonly hidden = computed(
    () => (this.results.hasValue() ? this.results.value().suggestions.length : 0) - this.shown().length,
  );
  protected readonly filmIds = computed(() =>
    this.results.hasValue() ? this.results.value().suggestions.map((s) => s.film.id) : [],
  );

  private readonly http = inject(HttpClient);
  protected readonly voteError = signal('');

  constructor() {
    // Again when the country changes: load() reads it.
    effect(() => this.where.load(this.filmIds()));
  }

  /** The ballot follows the screen: films on the family's platforms first, or only those. */
  protected startVote(): void {
    this.voteError.set('');
    const first = this.shown()
      .filter((s) => this.where.onOurs(s.film.id))
      .map((s) => s.film.id);
    const preference = this.where.sorting() ? { first, only: this.where.only() } : {};
    this.http.post('/api/vote', { members: [...this.watching()], ...preference }).subscribe({
      error: (response: HttpErrorResponse) =>
        this.voteError.set(response.error?.message ?? 'Could not reach the API.'),
    });
  }

  protected explain(reason: Reason): string {
    const shown =
      reason.key === 'closest' ? { ...reason, title: this.filmText.title(reason.filmId, reason.title) } : reason;
    return this.i18n.text().reason(shown, this.i18n.language());
  }

  protected explainAll(reasons: Reason[]): string {
    return reasons.map((reason) => this.explain(reason)).join('. ');
  }

  protected toggle(id: string): void {
    this.watching.update((current) => {
      const next = new Set(current);
      if (!next.delete(id)) next.add(id);
      return next;
    });
  }
}
