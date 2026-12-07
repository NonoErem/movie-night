import { Component, computed, inject } from '@angular/core';
import { FilmCard } from './film-card';
import { LibraryService } from './library.service';

@Component({
  selector: 'app-our-films',
  imports: [FilmCard],
  template: `
    <h2>Watchlist</h2>
    @for (entry of watchlist(); track entry.film.id) {
      <app-film-card [film]="entry.film" />
    } @empty {
      <p>Nothing yet. Add films from the search page.</p>
    }

    @if (rated().length) {
      <h2>Rated</h2>
      @for (entry of rated(); track entry.film.id) {
        <app-film-card [film]="entry.film" />
      }
    }
  `,
  styles: 'app-film-card { display: block; border-bottom: 1px solid #ddd; padding: 0.75rem 0; }',
})
export class OurFilms {
  private readonly library = inject(LibraryService);

  constructor() {
    // Picks up changes made by others since the app was opened.
    this.library.load();
  }

  protected readonly watchlist = computed(() => this.library.entries().filter((e) => e.onWatchlist));
  protected readonly rated = computed(() => this.library.entries().filter((e) => !e.onWatchlist));
}
