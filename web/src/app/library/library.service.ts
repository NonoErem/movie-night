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
}

export interface Library {
  members: Member[];
  entries: LibraryEntry[];
}

const MEMBER_KEY = 'movie-night.member';

@Injectable({ providedIn: 'root' })
export class LibraryService {
  private readonly http = inject(HttpClient);
  private readonly library = signal<Library>({ members: [], entries: [] });
  private readonly selectedId = signal(localStorage.getItem(MEMBER_KEY));

  readonly members = computed(() => this.library().members);
  readonly entries = computed(() => this.library().entries);
  readonly currentMember = computed(() => this.members().find((m) => m.id === this.selectedId()));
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
