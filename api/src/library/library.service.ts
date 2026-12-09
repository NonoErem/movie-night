import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import type { Film } from '../films/film.js';
import { MAX_NOTE_LENGTH, MAX_STARS, type Library, type LibraryEntry, type LibraryView } from './library.js';
import { LibraryStore } from './library.store.js';

const POSTER = /^https:\/\/image\.tmdb\.org\/t\/p\/w342\/[\w-]+\.(jpg|png)$/;

@Injectable()
export class LibraryService {
  constructor(private readonly store: LibraryStore) {}

  get(): Promise<Library> {
    return this.store.read();
  }

  /** What an account may see: no emails. Without sign-in there is no account. */
  view({ members, entries, owners = {} }: Library, email?: string): LibraryView {
    if (!email) return { members, entries };
    // Notes are private: each account gets its own and nobody else's.
    const mine = owners[email];
    const visible = entries.map(({ notes, ...entry }) => ({
      ...entry,
      ...(notes && mine && notes[mine] && { notes: { [mine]: notes[mine] } }),
    }));
    return { members, entries: visible, me: mine ?? null, claimed: Object.values(owners) };
  }

  /** Throws unless this account is that member. Does nothing without sign-in. */
  checkIdentity(library: Library, memberId: string, email?: string): void {
    if (email && library.owners?.[email] !== memberId) {
      throw new ForbiddenException('You can only rate and vote as yourself.');
    }
  }

  addMember(name: unknown, email?: string): Promise<Library> {
    if (email) {
      throw new ForbiddenException('Each person chooses their own name when they sign in.');
    }
    const trimmed = this.checkName(name);
    return this.store.update((library) => this.newMember(library, trimmed));
  }

  /** Ties an account to a name, for good: either a new one, or one nobody has taken. */
  claim(email: string | undefined, memberId: unknown, name: unknown): Promise<Library> {
    if (!email) throw new BadRequestException('Sign-in is off.');
    const trimmed = memberId === undefined ? this.checkName(name) : '';
    return this.store.update((library) => {
      const owners = (library.owners ??= {});
      if (owners[email]) throw new ConflictException('You already have a name.');
      if (memberId === undefined) {
        owners[email] = this.newMember(library, trimmed);
        return;
      }
      const member = library.members.find((m) => m.id === memberId);
      if (!member) throw new NotFoundException('Unknown family member.');
      if (Object.values(owners).includes(member.id)) {
        throw new ConflictException('That name is already taken.');
      }
      owners[email] = member.id;
    });
  }

  private checkName(name: unknown): string {
    const trimmed = typeof name === 'string' ? name.trim() : '';
    if (!trimmed || trimmed.length > 30) {
      throw new BadRequestException('A name needs 1 to 30 characters.');
    }
    return trimmed;
  }

  private newMember(library: Library, name: string): string {
    if (library.members.some((m) => m.name.toLowerCase() === name.toLowerCase())) {
      throw new ConflictException('That name is already used.');
    }
    const id = randomUUID();
    library.members.push({ id, name });
    return id;
  }

  setWatchlist(filmId: number, film: unknown, onWatchlist: unknown): Promise<Library> {
    if (typeof onWatchlist !== 'boolean') {
      throw new BadRequestException('onWatchlist must be true or false.');
    }
    return this.updateEntry(filmId, film, (entry) => {
      entry.onWatchlist = onWatchlist;
    });
  }

  /** A null rating removes the member's stars. */
  rate(filmId: number, memberId: string, film: unknown, stars: unknown, email?: string): Promise<Library> {
    const valid = stars === null || (Number.isInteger(stars) && Number(stars) >= 1 && Number(stars) <= MAX_STARS);
    if (!valid) {
      throw new BadRequestException(`Stars must be a whole number from 1 to ${MAX_STARS}, or null.`);
    }
    return this.updateEntry(filmId, film, (entry, library) => {
      this.checkIdentity(library, memberId, email);
      if (!library.members.some((m) => m.id === memberId)) {
        throw new NotFoundException('Unknown family member.');
      }
      if (stars === null) {
        delete entry.ratings[memberId];
      } else {
        entry.ratings[memberId] = stars as number;
      }
    });
  }

  /** A null or empty note removes the member's note. */
  setNote(filmId: number, memberId: string, film: unknown, note: unknown, email?: string): Promise<Library> {
    const text = typeof note === 'string' ? note.trim() : note;
    if (text !== null && (typeof text !== 'string' || text.length > MAX_NOTE_LENGTH)) {
      throw new BadRequestException(`A note is text of at most ${MAX_NOTE_LENGTH} characters, or null.`);
    }
    return this.updateEntry(filmId, film, (entry, library) => {
      this.checkIdentity(library, memberId, email);
      if (!library.members.some((m) => m.id === memberId)) {
        throw new NotFoundException('Unknown family member.');
      }
      if (text) {
        (entry.notes ??= {})[memberId] = text;
      } else if (entry.notes) {
        delete entry.notes[memberId];
        if (!Object.keys(entry.notes).length) delete entry.notes;
      }
    });
  }

  private updateEntry(
    filmId: number,
    film: unknown,
    change: (entry: LibraryEntry, library: Library) => void,
  ): Promise<Library> {
    const checked = this.checkFilm(filmId, film);
    return this.store.update((library) => {
      const existing = library.entries.find((e) => e.film.id === filmId);
      const entry = existing ?? { film: checked, onWatchlist: false, ratings: {} };

      change(entry, library);
      // A request without a poster does not remove the one already saved.
      const { posterUrl } = entry.film;
      entry.film = { ...(posterUrl && { posterUrl }), ...checked };

      // Keep only films somebody still cares about.
      const keep = entry.onWatchlist || Object.keys(entry.ratings).length > 0 || !!entry.notes;
      library.entries = library.entries.filter((e) => e !== entry);
      if (keep) {
        library.entries.push(entry);
      }
    });
  }

  /** Copies only the expected fields, so a request cannot store anything else. */
  private checkFilm(filmId: number, input: unknown): Film {
    const film = (input ?? {}) as Partial<Film>;
    if (
      film.id !== filmId ||
      typeof film.title !== 'string' || !film.title || film.title.length > 300 ||
      typeof film.overview !== 'string' || film.overview.length > 2000 ||
      !(film.year === null || Number.isInteger(film.year)) ||
      !Array.isArray(film.genres) || film.genres.length > 20 ||
      !film.genres.every((g) => typeof g === 'string' && g.length <= 40)
    ) {
      throw new BadRequestException('Invalid film.');
    }
    // Only TMDB's own images, so a request cannot make browsers load anything else.
    const poster = typeof film.posterUrl === 'string' && POSTER.test(film.posterUrl) ? film.posterUrl : undefined;
    return {
      id: filmId,
      title: film.title,
      year: film.year ?? null,
      overview: film.overview,
      genres: film.genres,
      ...(poster && { posterUrl: poster }),
    };
  }
}
