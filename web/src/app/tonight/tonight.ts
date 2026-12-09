import { HttpClient, HttpErrorResponse, httpResource } from '@angular/common/http';
import { Component, computed, inject, signal } from '@angular/core';
import { Film } from '../films/film';
import { FilmTextService } from '../i18n/film-text.service';
import { LanguageService } from '../i18n/language.service';
import { Reason } from '../i18n/messages';
import { FilmCard } from '../library/film-card';
import { LibraryService } from '../library/library.service';
import { VotePanel } from './vote-panel';

interface Recommendations {
  suggestions: { film: Film; score: number; reasons: Reason[]; onWatchlist: boolean }[];
  ruledOut: { film: Film; reasons: Reason[] }[];
}

@Component({
  selector: 'app-tonight',
  imports: [FilmCard, VotePanel],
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

  private readonly http = inject(HttpClient);
  protected readonly voteError = signal('');

  protected startVote(): void {
    this.voteError.set('');
    this.http.post('/api/vote', { members: [...this.watching()] }).subscribe({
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
