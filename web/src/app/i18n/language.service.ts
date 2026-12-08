import { DOCUMENT, Injectable, computed, effect, inject, signal } from '@angular/core';
import { Language, MESSAGES } from './messages';

const KEY = 'movie-night.language';

/** What was chosen on this device, otherwise French for a French browser. */
function initial(): Language {
  const saved = localStorage.getItem(KEY);
  if (saved === 'en' || saved === 'fr') return saved;
  return navigator.language.toLowerCase().startsWith('fr') ? 'fr' : 'en';
}

@Injectable({ providedIn: 'root' })
export class LanguageService {
  readonly languages = Object.keys(MESSAGES) as Language[];
  readonly language = signal<Language>(initial());
  /** The words of the chosen language. */
  readonly text = computed(() => MESSAGES[this.language()]);

  constructor() {
    const page = inject(DOCUMENT).documentElement;
    // Screen readers and browser translators go by this.
    effect(() => (page.lang = this.language()));
  }

  select(language: Language): void {
    this.language.set(language);
    localStorage.setItem(KEY, language);
  }
}
