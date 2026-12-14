import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { Component, DestroyRef, computed, effect, inject, signal } from '@angular/core';
import { Observable } from 'rxjs';
import { Film } from '../films/film';
import { Poster } from '../films/poster';
import { FilmTextService } from '../i18n/film-text.service';
import { LanguageService } from '../i18n/language.service';
import { LibraryService, Member } from '../library/library.service';
import { WatchBadges } from './watch-badges';
import { WhereToWatchService } from './where-to-watch.service';

export interface Vote {
  films: Film[];
  voters: Member[];
  choices: Record<string, number>;
  winner: Film | null;
}

/** Longer than two of the API's pings. */
const SILENCE_MS = 12000;

/** The vote in progress, kept up to date by the API on every open screen. */
@Component({
  selector: 'app-vote-panel',
  imports: [Poster, WatchBadges],
  templateUrl: './vote-panel.html',
  styleUrl: './vote-panel.scss',
})
export class VotePanel {
  private readonly http = inject(HttpClient);
  protected readonly library = inject(LibraryService);
  protected readonly i18n = inject(LanguageService);
  protected readonly filmText = inject(FilmTextService);
  protected readonly vote = signal<Vote | null>(null);
  protected readonly error = signal('');
  private events?: EventSource;
  private retry?: ReturnType<typeof setTimeout>;

  /** The "I am" member, if they take part in this vote. */
  protected readonly me = computed(() =>
    this.vote()?.voters.find((v) => v.id === this.library.currentMember()?.id),
  );
  protected readonly waitingFor = computed(() => {
    const vote = this.vote();
    return vote ? vote.voters.filter((v) => !(v.id in vote.choices)).map((v) => v.name) : [];
  });

  constructor() {
    const where = inject(WhereToWatchService);
    effect(() => where.load(this.vote()?.films.map((film) => film.id) ?? []));
    this.listen();
    inject(DestroyRef).onDestroy(() => {
      clearTimeout(this.retry);
      this.events?.close();
    });
  }

  private listen(): void {
    this.events = new EventSource('/api/vote/events');
    this.events.onmessage = (event) => {
      this.watch();
      this.error.set('');
      this.vote.set(JSON.parse(event.data).vote);
    };
    this.events.addEventListener('ping', () => this.watch());
    this.watch();
  }

  /**
   * Reconnects after silence. Waiting for an error is not enough: the development
   * proxy keeps the connection open when the API stops.
   */
  private watch(): void {
    clearTimeout(this.retry);
    this.retry = setTimeout(() => {
      this.events?.close();
      this.listen();
    }, SILENCE_MS);
  }

  protected choose(filmId: number): void {
    this.send(this.http.put(`/api/vote/choices/${this.me()!.id}`, { filmId }));
  }

  protected end(): void {
    this.send(this.http.delete('/api/vote'));
  }

  /** The new state arrives through the event stream, so only errors are handled here. */
  private send(request: Observable<unknown>): void {
    this.error.set('');
    request.subscribe({
      error: (response: HttpErrorResponse) =>
        this.error.set(response.error?.message ?? 'Could not reach the API.'),
    });
  }
}
