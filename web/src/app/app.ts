import { Component, inject } from '@angular/core';
import { RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { LibraryService } from './library/library.service';

@Component({
  selector: 'app-root',
  imports: [RouterLink, RouterLinkActive, RouterOutlet],
  templateUrl: './app.html',
  styleUrl: './app.scss',
})
export class App {
  protected readonly library = inject(LibraryService);

  constructor() {
    this.library.load();
  }

  protected add(event: Event, box: HTMLInputElement): void {
    event.preventDefault();
    if (box.value.trim()) {
      this.library.addMember(box.value);
      box.value = '';
    }
  }
}
