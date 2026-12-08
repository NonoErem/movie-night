import { Component, computed, inject } from '@angular/core';
import { LanguageService } from '../i18n/language.service';
import { FilmCard } from './film-card';
import { LibraryService } from './library.service';

@Component({
  selector: 'app-our-films',
  imports: [FilmCard],
  template: `
    <h2>{{ i18n.text().watchlist }}</h2>
    @for (entry of watchlist(); track entry.film.id) {
      <app-film-card [film]="entry.film" />
    } @empty {
      <p>{{ i18n.text().nothingYet }}</p>
    }

    @if (rated().length) {
      <h2>{{ i18n.text().rated }}</h2>
      @for (entry of rated(); track entry.film.id) {
        <app-film-card [film]="entry.film" />
      }
    }
  `,
  styles: 'app-film-card { margin-bottom: 0.75rem; }',
})
export class OurFilms {
  protected readonly i18n = inject(LanguageService);
  private readonly library = inject(LibraryService);

  constructor() {
    // Picks up changes made by others since the app was opened.
    this.library.load();
  }

  protected readonly watchlist = computed(() => this.library.entries().filter((e) => e.onWatchlist));
  protected readonly rated = computed(() => this.library.entries().filter((e) => !e.onWatchlist));
}
