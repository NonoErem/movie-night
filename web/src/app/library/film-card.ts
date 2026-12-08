import { Component, computed, inject, input } from '@angular/core';
import { Film } from '../films/film';
import { Poster } from '../films/poster';
import { LibraryService } from './library.service';

@Component({
  selector: 'app-film-card',
  imports: [Poster],
  templateUrl: './film-card.html',
  styleUrl: './film-card.scss',
})
export class FilmCard {
  readonly film = input.required<Film>();
  protected readonly library = inject(LibraryService);
  protected readonly stars = [1, 2, 3, 4, 5];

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

  /** Clicking your current rating again removes it. */
  protected rate(stars: number): void {
    this.library.rate(this.film(), stars === this.myRating() ? null : stars);
  }
}
