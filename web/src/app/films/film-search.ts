import { HttpErrorResponse, httpResource } from '@angular/common/http';
import { Component, computed, signal } from '@angular/core';
import { FilmCard } from '../library/film-card';
import { FilmSearchResult } from './film';

@Component({
  selector: 'app-film-search',
  imports: [FilmCard],
  templateUrl: './film-search.html',
  styleUrl: './film-search.scss',
})
export class FilmSearch {
  protected readonly query = signal('');

  /** Reloads whenever the query changes, cancelling the previous request. */
  protected readonly results = httpResource<FilmSearchResult>(
    () => `/api/films?q=${encodeURIComponent(this.query())}`,
  );

  /** The API answers 502 when it is running but the film database is not. */
  protected readonly errorMessage = computed(() =>
    (this.results.error() as HttpErrorResponse | undefined)?.status === 502
      ? 'The film database is not responding. Click Search to try again.'
      : 'Search failed. Check that the API is running.',
  );

  protected search(event: Event, value: string): void {
    event.preventDefault();
    const query = value.trim();
    // Searching the same words again retries, for example after an error.
    if (query === this.query()) this.results.reload();
    else this.query.set(query);
  }
}
