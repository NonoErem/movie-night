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

  /** Films that someone shown (your group and you, or everybody) wants to watch. */
  protected readonly watchlist = computed(() => {
    const shown = new Set(this.library.members().map((m) => m.id));
    return this.library.entries().filter((e) => this.library.wanters(e).some((id) => shown.has(id)));
  });
}
