import { Component, computed, effect, inject, untracked } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { NavigationEnd, Router, RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { filter, map } from 'rxjs';
import { AuthService } from './auth/auth.service';
import { LanguageService } from './i18n/language.service';
import { Groups } from './library/groups';
import { LibraryService } from './library/library.service';

@Component({
  selector: 'app-root',
  imports: [Groups, RouterLink, RouterLinkActive, RouterOutlet],
  templateUrl: './app.html',
  styleUrl: './app.scss',
})
export class App {
  protected readonly i18n = inject(LanguageService);
  protected readonly library = inject(LibraryService);
  protected readonly auth = inject(AuthService);
  /** True once the pages may call the API. */
  protected readonly ready = computed(() => ['off', 'signed-in'].includes(this.auth.state()));
  private readonly router = inject(Router);
  /** Groups are about whose films and votes to show, so they are not on the search and taste pages. */
  protected readonly hideGroups = toSignal(
    this.router.events.pipe(
      filter((event) => event instanceof NavigationEnd),
      map(() => this.isPersonalPage()),
    ),
    { initialValue: this.isPersonalPage() },
  );

  constructor() {
    this.auth.init();
    effect(() => {
      if (this.ready()) untracked(() => this.library.load());
    });
  }

  private isPersonalPage(): boolean {
    return ['/', '/taste'].includes(this.router.url.split(/[?#]/)[0]);
  }

  protected claimNew(event: Event, name: string): void {
    event.preventDefault();
    if (name.trim()) this.library.claim({ name });
  }

  protected add(event: Event, box: HTMLInputElement): void {
    event.preventDefault();
    if (box.value.trim()) {
      this.library.addMember(box.value);
      box.value = '';
    }
  }
}
