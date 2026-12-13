import { HttpErrorResponse, httpResource } from '@angular/common/http';
import { Component, computed, DestroyRef, inject, signal } from '@angular/core';
import { FilmTextService } from '../i18n/film-text.service';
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

  private readonly filmText = inject(FilmTextService);

  /**
   * Reloads whenever the query changes, cancelling the previous request. In French the films'
   * French text comes with them, so they are not shown in English first.
   */
  protected readonly results = httpResource<FilmSearchResult>(
    () => `/api/films?q=${encodeURIComponent(this.query())}${this.filmText.langParam()}`,
    { parse: (body) => this.filmText.remember(body as FilmSearchResult) },
  );

  /** The API answers 502 when it is running but the film database is not. */
  protected readonly errorMessage = computed(() => {
    const text = this.i18n.text();
    const status = (this.results.error() as HttpErrorResponse | undefined)?.status;
    if (status === 502) return text.databaseDown;
    // Only reachable by removing the box's maxlength. Very long ones are stopped before the API's own check.
    if (status === 400 || status === 413 || status === 431) return text.error('Search is limited to 100 characters.');
    return text.searchFailed;
  });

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
