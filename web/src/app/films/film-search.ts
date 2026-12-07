import { httpResource } from '@angular/common/http';
import { Component, signal } from '@angular/core';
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

  protected search(event: Event, value: string): void {
    event.preventDefault();
    this.query.set(value.trim());
  }
}
