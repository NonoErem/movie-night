import { Component, computed, inject, input, signal } from '@angular/core';
import { Film } from '../films/film';
import { Poster } from '../films/poster';
import { FilmTextService } from '../i18n/film-text.service';
import { LanguageService } from '../i18n/language.service';
import { LibraryService } from './library.service';
import { MAX_NOTE_LENGTH, MAX_STARS } from './rating';

@Component({
  selector: 'app-film-card',
  imports: [Poster],
  templateUrl: './film-card.html',
  styleUrl: './film-card.scss',
})
export class FilmCard {
  readonly film = input.required<Film>();
  protected readonly library = inject(LibraryService);
  protected readonly stars = Array.from({ length: MAX_STARS }, (_, i) => i + 1);
  protected readonly max = MAX_STARS;
  protected readonly i18n = inject(LanguageService);
  private readonly filmText = inject(FilmTextService);
  /** For display. Saving and rating still send film(), the English one. */
  protected readonly shown = computed(() => this.filmText.film(this.film()));
  protected readonly genres = computed(() =>
    this.film().genres.map((genre) => this.i18n.text().genre(genre)).join(', '),
  );

  private readonly entry = computed(() => this.library.entry(this.film().id));
  protected readonly onWatchlist = computed(() => this.entry()?.onWatchlist ?? false);
  protected readonly myRating = computed(() => {
    const member = this.library.currentMember();
    return (member && this.entry()?.ratings[member.id]) || 0;
  });
  protected readonly allRatings = computed(() =>
    this.library
      .members()
      .map((m) => ({ name: m.name, stars: this.entry()?.ratings[m.id] }))
      .filter((r) => r.stars),
  );

  protected readonly myNote = computed(() => {
    const member = this.library.currentMember();
    return (member && this.entry()?.notes?.[member.id]) || '';
  });
  protected readonly editingNote = signal(false);
  protected readonly maxNote = MAX_NOTE_LENGTH;

  /** Clicking your current rating again removes it. */
  protected saveNote(event: Event, text: string): void {
    event.preventDefault();
    this.library.setNote(this.film(), text);
    this.editingNote.set(false);
  }

  protected rate(stars: number): void {
    this.library.rate(this.film(), stars === this.myRating() ? null : stars);
  }
}
