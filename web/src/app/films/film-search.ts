import { HttpErrorResponse, httpResource } from '@angular/common/http';
import { Component, computed, DestroyRef, inject, signal } from '@angular/core';
import { LanguageService } from '../i18n/language.service';
import { FilmCard } from '../library/film-card';
import { FilmSearchResult } from './film';

/** How long the typing has to stop before the search runs by itself. */
const TYPING_PAUSE_MS = 500;

@Component({
  selector: 'app-film-search',
  imports: [FilmCard],
  templateUrl: './film-search.html',
  styleUrl: './film-search.scss',
})
export class FilmSearch {
  protected readonly i18n = inject(LanguageService);
  protected readonly query = signal('');
  private pause?: ReturnType<typeof setTimeout>;

  constructor() {
    inject(DestroyRef).onDestroy(() => clearTimeout(this.pause));
  }

  /** Reloads whenever the query changes, cancelling the previous request. */
  protected readonly results = httpResource<FilmSearchResult>(
    () => `/api/films?q=${encodeURIComponent(this.query())}`,
  );

  /** The API answers 502 when it is running but the film database is not. */
  protected readonly errorMessage = computed(() =>
    (this.results.error() as HttpErrorResponse | undefined)?.status === 502
      ? this.i18n.text().databaseDown
      : this.i18n.text().searchFailed,
  );

  /** Each keystroke restarts the wait, so only the pause at the end sends a request. */
  protected type(value: string): void {
    clearTimeout(this.pause);
    this.pause = setTimeout(() => this.query.set(value.trim()), TYPING_PAUSE_MS);
  }

  /** Enter or the button searches at once. */
  protected search(event: Event, value: string): void {
    event.preventDefault();
    clearTimeout(this.pause);
    const query = value.trim();
    // Searching the same words again retries, for example after an error.
    if (query === this.query()) this.results.reload();
    else this.query.set(query);
  }
}
