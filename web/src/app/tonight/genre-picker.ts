import { Component, computed, inject, model } from '@angular/core';
import { LanguageService } from '../i18n/language.service';

/** TMDB's genres, by the names the API uses. TV films are left out: they are rarely suggested. */
const GENRES = [
  'Action', 'Adventure', 'Animation', 'Comedy', 'Crime', 'Documentary', 'Drama', 'Family', 'Fantasy',
  'History', 'Horror', 'Music', 'Mystery', 'Romance', 'Science Fiction', 'Thriller', 'War', 'Western',
];

/**
 * Genres nobody is in the mood for tonight. Liking a genre does not mean wanting it every evening,
 * so this only changes tonight's suggestions, never anyone's tastes, and is forgotten after.
 */
@Component({
  selector: 'app-genre-picker',
  templateUrl: './genre-picker.html',
  styleUrl: './genre-picker.scss',
})
export class GenrePicker {
  protected readonly i18n = inject(LanguageService);
  readonly leftOut = model<ReadonlySet<string>>(new Set());

  /** In alphabetical order in the app's language. */
  protected readonly genres = computed(() => {
    const text = this.i18n.text();
    return GENRES.map((name) => ({ name, label: text.genre(name) })).sort((a, b) =>
      a.label.localeCompare(b.label, this.i18n.language()),
    );
  });

  protected readonly summary = computed(() => {
    const text = this.i18n.text();
    return [...this.leftOut()].map((name) => text.genre(name)).join(', ');
  });

  protected toggle(name: string): void {
    this.leftOut.update((current) => {
      const next = new Set(current);
      if (!next.delete(name)) next.add(name);
      return next;
    });
  }
}
