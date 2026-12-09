import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { Injectable, computed, inject, signal } from '@angular/core';
import { Observable } from 'rxjs';
import { Film } from '../films/film';

export interface Member {
  id: string;
  name: string;
}

export interface LibraryEntry {
  film: Film;
  onWatchlist: boolean;
  ratings: Record<string, number>;
  /** Your own note, if you wrote one. Other people's are never sent. */
  notes?: Record<string, string>;
}

export interface Library {
  members: Member[];
  entries: LibraryEntry[];
  /** Sent when sign-in is on: this account's member, or null until a name is chosen. */
  me?: string | null;
  /** Members who belong to an account. */
  claimed?: string[];
}

const MEMBER_KEY = 'movie-night.member';

@Injectable({ providedIn: 'root' })
export class LibraryService {
  private readonly http = inject(HttpClient);
  private readonly library = signal<Library>({ members: [], entries: [] });
  private readonly selectedId = signal(localStorage.getItem(MEMBER_KEY));

  readonly members = computed(() => this.library().members);
  readonly entries = computed(() => this.library().entries);
  /** Undefined without sign-in, null when this account still needs a name. */
  readonly me = computed(() => this.library().me);
  readonly unclaimed = computed(() =>
    this.members().filter((m) => !this.library().claimed?.includes(m.id)),
  );
  /** With sign-in, the account decides. Without it, whoever was picked on this device. */
  readonly currentMember = computed(() => {
    const me = this.me();
    const id = me === undefined ? this.selectedId() : me;
    return this.members().find((m) => m.id === id);
  });
  readonly error = signal('');

  load(): void {
    this.apply(this.http.get<Library>('/api/library'));
  }

  selectMember(id: string): void {
    this.selectedId.set(id);
    localStorage.setItem(MEMBER_KEY, id);
  }

  addMember(name: string): void {
    this.apply(this.http.post<Library>('/api/library/members', { name }), (library) => {
      const added = library.members.find((m) => m.name.toLowerCase() === name.trim().toLowerCase());
      if (added) this.selectMember(added.id);
    });
  }

  /** Takes a name for this account: an existing one by id, or a new one. */
  claim(choice: { memberId: string } | { name: string }): void {
    this.apply(this.http.post<Library>('/api/library/me', choice));
  }

  entry(filmId: number): LibraryEntry | undefined {
    return this.entries().find((e) => e.film.id === filmId);
  }

  setWatchlist(film: Film, onWatchlist: boolean): void {
    const url = `/api/library/films/${film.id}/watchlist`;
    this.apply(this.http.put<Library>(url, { film, onWatchlist }));
  }

  rate(film: Film, stars: number | null): void {
    const member = this.currentMember();
    if (!member) return;
    const url = `/api/library/films/${film.id}/ratings/${member.id}`;
    this.apply(this.http.put<Library>(url, { film, stars }));
  }

  /** Why the current member liked or disliked a film. An empty note removes it. */
  setNote(film: Film, note: string): void {
    const member = this.currentMember();
    if (!member) return;
    const url = `/api/library/films/${film.id}/notes/${member.id}`;
    this.apply(this.http.put<Library>(url, { film, note: note.trim() || null }));
  }

  private apply(request: Observable<Library>, then?: (library: Library) => void): void {
    request.subscribe({
      next: (library) => {
        this.error.set('');
        this.library.set(library);
        then?.(library);
      },
      error: (response: HttpErrorResponse) =>
        this.error.set(response.error?.message ?? 'Could not reach the API.'),
    });
  }
}
