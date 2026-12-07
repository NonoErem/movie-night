import { HttpClient, HttpErrorResponse, httpResource } from '@angular/common/http';
import { Component, computed, inject, signal } from '@angular/core';
import { Film } from '../films/film';
import { FilmCard } from '../library/film-card';
import { LibraryService } from '../library/library.service';
import { VotePanel } from './vote-panel';

interface Recommendations {
  suggestions: { film: Film; score: number; reasons: string[]; onWatchlist: boolean }[];
  ruledOut: { film: Film; reason: string }[];
}

@Component({
  selector: 'app-tonight',
  imports: [FilmCard, VotePanel],
  templateUrl: './tonight.html',
  styleUrl: './tonight.scss',
})
export class Tonight {
  protected readonly library = inject(LibraryService);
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

  protected toggle(id: string): void {
    this.watching.update((current) => {
      const next = new Set(current);
      if (!next.delete(id)) next.add(id);
      return next;
    });
  }
}
