import { HttpClient } from '@angular/common/http';
import { Injectable, inject, signal } from '@angular/core';
import { Film } from '../films/film';
import { LanguageService } from './language.service';
import { Language } from './messages';

export interface FilmTranslation {
  title?: string;
  overview?: string;
  posterUrl?: string;
}

/** The API takes no more ids than this at once. */
const BATCH = 40;

/**
 * Films are saved and shared in English. This puts them in the chosen language for
 * display only: what is sent back to the API stays the English film.
 */
@Injectable({ providedIn: 'root' })
export class FilmTextService {
  private readonly http = inject(HttpClient);
  private readonly language = inject(LanguageService).language;
  private readonly known = signal<Record<string, FilmTranslation>>({});
  private readonly asked = new Set<string>();
  private readonly waiting = new Map<Language, number[]>();
  /** The same object for the same film, so templates do not see a change on every check. */
  private readonly merged = new WeakMap<Film, { translation: FilmTranslation; film: Film }>();

  /** The film as it should be shown. English until its translation arrives. */
  film(film: Film): Film {
    const translation = this.translation(film.id);
    if (!translation) return film;
    let made = this.merged.get(film);
    if (made?.translation !== translation) {
      made = { translation, film: { ...film, ...translation } };
      this.merged.set(film, made);
    }
    return made.film;
  }

  title(filmId: number, english: string): string {
    return this.translation(filmId)?.title ?? english;
  }

  private translation(id: number): FilmTranslation | undefined {
    const language = this.language();
    // Sample films have negative ids and exist in English only.
    if (language === 'en' || id < 0) return undefined;
    const translation = this.known()[`${language}:${id}`];
    if (!translation) this.want(language, id);
    return translation;
  }

  /** Collects the films asked for while the screen is drawn, to fetch them together. */
  private want(language: Language, id: number): void {
    const key = `${language}:${id}`;
    if (this.asked.has(key)) return;
    this.asked.add(key);
    if (!this.waiting.size) queueMicrotask(() => this.fetch());
    this.waiting.set(language, [...(this.waiting.get(language) ?? []), id]);
  }

  private fetch(): void {
    for (const [language, ids] of this.waiting) {
      for (let start = 0; start < ids.length; start += BATCH) {
        this.fetchBatch(language, ids.slice(start, start + BATCH));
      }
    }
    this.waiting.clear();
  }

  private fetchBatch(language: Language, ids: number[]): void {
    const url = `/api/films/translations?lang=${language}&ids=${ids.join(',')}`;
    this.http.get<Record<string, FilmTranslation>>(url).subscribe({
      next: (found) =>
        this.known.update((known) => ({
          ...known,
          ...Object.fromEntries(Object.entries(found).map(([id, text]) => [`${language}:${id}`, text])),
        })),
      // Ask again the next time these films are drawn.
      error: () => ids.forEach((id) => this.asked.delete(`${language}:${id}`)),
    });
  }
}
