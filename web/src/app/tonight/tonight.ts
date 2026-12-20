import { HttpClient, HttpErrorResponse, httpResource } from '@angular/common/http';
import { Component, computed, effect, inject, signal, untracked } from '@angular/core';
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

/** Waited after a platform is ticked, so ticking three asks for suggestions once. */
const SETTLE_MS = 700;

interface PlatformSearch {
  country: string;
  platforms: string[];
}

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

  protected readonly where = inject(WhereToWatchService);
  /** The platforms ticked now. Undefined without any: films from anywhere are then suggested. */
  private readonly ticked = computed<PlatformSearch | undefined>(
    () =>
      this.where.platforms().size
        ? { country: this.where.country(), platforms: [...this.where.platforms()].sort() }
        : undefined,
    { equal: (a, b) => JSON.stringify(a) === JSON.stringify(b) },
  );
  /** The platforms the suggestions on screen, and so the vote, are made from. */
  private readonly search = signal(this.ticked());
  /** True while waiting for the last tick. */
  protected readonly settling = computed(() => this.search() !== this.ticked());

  /** Stays idle until somebody is selected. Reloads when ratings, the watchlist or the platform search change. */
  protected readonly results = httpResource<Recommendations>(() => {
    this.library.entries();
    const search = this.search();
    const on = search
      ? `&country=${search.country}&platforms=${encodeURIComponent(search.platforms.join(','))}`
      : '';
    return this.ids()
      ? { url: `/api/recommendations?members=${encodeURIComponent(this.ids())}${on}` }
      : undefined;
  });

  private readonly filmIds = computed(() =>
    this.results.hasValue() ? this.results.value().suggestions.map((s) => s.film.id) : [],
  );

  private readonly http = inject(HttpClient);
  protected readonly voteError = signal('');

  constructor() {
    // Again when the country changes: load() reads it.
    effect(() => this.where.load(this.filmIds()));
    effect((onCleanup) => {
      const ticked = this.ticked();
      // With nobody watching yet, no films are asked for, so there is nothing to wait for.
      const wait = untracked(this.watching).size ? SETTLE_MS : 0;
      const timer = setTimeout(() => this.search.set(ticked), wait);
      onCleanup(() => clearTimeout(timer));
    });
  }

  /** The ballot is made from the same platforms as the suggestions on screen. */
  protected startVote(): void {
    this.voteError.set('');
    this.http.post('/api/vote', { members: [...this.watching()], ...this.search() }).subscribe({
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
