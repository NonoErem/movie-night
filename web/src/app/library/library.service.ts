import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { Injectable, computed, inject, signal } from '@angular/core';
import { Observable } from 'rxjs';
import { forgetGroup, pendingGroup } from '../auth/invite';
import { Film } from '../films/film';

export interface Member {
  id: string;
  name: string;
}

export interface LibraryEntry {
  film: Film;
  /** Somebody you can see wants to watch it. */
  onWatchlist: boolean;
  /** Who put it on their watchlist: only people you can see. Missing from older servers. */
  wantedBy?: string[];
  ratings: Record<string, number>;
  /** Your own note, if you wrote one. Other people's are never sent. */
  notes?: Record<string, string>;
}

export interface Group {
  id: string;
  name: string;
  memberIds: string[];
  /** Sent when sign-in is on: share it to let someone join. */
  code?: string;
  /** The member who made it, who cannot leave it. */
  ownerId?: string;
  /** Sent when sign-in is on: only the group's maker may delete it. */
  canDelete?: boolean;
}

export interface Library {
  members: Member[];
  entries: LibraryEntry[];
  groups?: Group[];
  /** Sent when sign-in is on: this account's member, or null until a name is chosen. */
  me?: string | null;
  /** Members who belong to an account. */
  claimed?: string[];
}

const MEMBER_KEY = 'movie-night.member';
const GROUP_KEY = 'movie-night.group';

@Injectable({ providedIn: 'root' })
export class LibraryService {
  private readonly http = inject(HttpClient);
  private readonly library = signal<Library>({ members: [], entries: [] });
  private readonly selectedId = signal(localStorage.getItem(MEMBER_KEY));

  private readonly groupId = signal(localStorage.getItem(GROUP_KEY));

  /** Everybody in the library, in any group. */
  readonly everyone = computed(() => this.library().members);
  readonly groups = computed(() => this.library().groups ?? []);
  /** The group this device looks at, or undefined for everybody. */
  readonly activeGroup = computed(() => this.groups().find((g) => g.id === this.groupId()));
  /** Who the screens show: the group's people, and always yourself. Everybody without a group. */
  readonly members = computed(() => {
    const group = this.activeGroup();
    const me = this.currentMember();
    return group
      ? this.everyone().filter((m) => group.memberIds.includes(m.id) || m.id === me?.id)
      : this.everyone();
  });
  readonly entries = computed(() => this.library().entries);
  /** Undefined without sign-in, null when this account still needs a name. */
  readonly me = computed(() => this.library().me);
  readonly unclaimed = computed(() =>
    this.everyone().filter((m) => !this.library().claimed?.includes(m.id)),
  );
  /** With sign-in, the account decides. Without it, whoever was picked on this device. */
  readonly currentMember = computed(() => {
    const me = this.me();
    const id = me === undefined ? this.selectedId() : me;
    return this.everyone().find((m) => m.id === id);
  });
  readonly error = signal('');

  load(): void {
    this.apply(this.http.get<Library>('/api/library'));
  }

  selectMember(id: string): void {
    this.selectedId.set(id);
    localStorage.setItem(MEMBER_KEY, id);
  }

  /** Picks the group to look at on this device. No id means everybody. */
  selectGroup(id: string | null): void {
    this.groupId.set(id);
    if (id) localStorage.setItem(GROUP_KEY, id);
    else localStorage.removeItem(GROUP_KEY);
  }

  /** The new group is opened straight away. */
  createGroup(name: string, memberIds: string[]): void {
    this.apply(this.http.post<Library>('/api/library/groups', { name, memberIds }), (library) => {
      const added = library.groups?.find((g) => g.name.toLowerCase() === name.trim().toLowerCase());
      if (added) this.selectGroup(added.id);
    });
  }

  updateGroup(id: string, name: string, memberIds: string[]): void {
    this.apply(this.http.put<Library>(`/api/library/groups/${id}`, { name, memberIds }));
  }

  /** With sign-in: someone gave you a group's code. */
  joinGroup(code: string): void {
    const trimmed = code.trim();
    this.apply(this.http.post<Library>('/api/library/groups/join', { code: trimmed }), (library) => {
      const joined = library.groups?.find((g) => g.code === trimmed);
      if (joined) this.selectGroup(joined.id);
    });
  }

  /** Someone came through a group link: join it once this account has a name. Tried once. */
  private joinPendingGroup(library: Library): void {
    const code = pendingGroup();
    if (!code || !library.me) return;
    forgetGroup();
    this.joinGroup(code);
  }

  /** Takes you out of a group; it disappears from this account. */
  leaveGroup(id: string): void {
    this.apply(this.http.post<Library>(`/api/library/groups/${id}/leave`, {}), () => {
      if (this.groupId() === id) this.selectGroup(null);
    });
  }

  /** Removes all of the current person's ratings and notes. Their watchlist stays. */
  resetTastes(then?: () => void): void {
    const me = this.currentMember();
    if (!me) return;
    this.apply(this.http.delete<Library>(`/api/library/members/${me.id}/ratings`), () => then?.());
  }

  deleteGroup(id: string): void {
    this.apply(this.http.delete<Library>(`/api/library/groups/${id}`), () => {
      if (this.groupId() === id) this.selectGroup(null);
    });
  }

  addMember(name: string): void {
    const groupId = this.activeGroup()?.id;
    this.apply(this.http.post<Library>('/api/library/members', { name, groupId }), (library) => {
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

  /** Your own watchlist. With sign-in the API always uses the account's person. */
  setWatchlist(film: Film, onWatchlist: boolean): void {
    const member = this.currentMember();
    if (!member) return;
    const url = `/api/library/films/${film.id}/watchlist`;
    this.apply(this.http.put<Library>(url, { film, onWatchlist, memberId: member.id }));
  }

  /** Who wants a film. An entry from an older server counts as wanted by everybody shown. */
  wanters(entry: LibraryEntry): string[] {
    return entry.wantedBy ?? (entry.onWatchlist ? this.everyone().map((m) => m.id) : []);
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
        this.joinPendingGroup(library);
      },
      error: (response: HttpErrorResponse) =>
        this.error.set(response.error?.message ?? 'Could not reach the API.'),
    });
  }
}
