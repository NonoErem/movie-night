import { Component, input } from '@angular/core';
import { Film } from './film';

/** A film's poster, or a plain block of the same shape when there is none. */
@Component({
  selector: 'app-poster',
  template: `
    @if (film().posterUrl; as url) {
      <img [src]="url" alt="" loading="lazy" width="342" height="513" />
    } @else {
      <span class="blank" aria-hidden="true"></span>
    }
  `,
  styles: `
    :host { display: block; }
    img, .blank {
      display: block; width: 100%; height: auto; aspect-ratio: 2 / 3; object-fit: cover;
      border-radius: 0.6rem; background: var(--surface-raised);
    }
  `,
})
export class Poster {
  readonly film = input.required<Film>();
}
