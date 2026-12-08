import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import type { Film } from '../films/film.js';
import type { Library, LibraryEntry } from './library.js';
import { LibraryStore } from './library.store.js';

const POSTER = /^https:\/\/image\.tmdb\.org\/t\/p\/w342\/[\w-]+\.(jpg|png)$/;

@Injectable()
export class LibraryService {
  constructor(private readonly store: LibraryStore) {}

  get(): Promise<Library> {
    return this.store.read();
  }

  addMember(name: unknown): Promise<Library> {
    const trimmed = typeof name === 'string' ? name.trim() : '';
    if (!trimmed || trimmed.length > 30) {
      throw new BadRequestException('A name needs 1 to 30 characters.');
    }
    return this.store.update((library) => {
      if (library.members.some((m) => m.name.toLowerCase() === trimmed.toLowerCase())) {
        throw new ConflictException('That name is already used.');
      }
      library.members.push({ id: randomUUID(), name: trimmed });
    });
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
  rate(filmId: number, memberId: string, film: unknown, stars: unknown): Promise<Library> {
    const valid = stars === null || (Number.isInteger(stars) && Number(stars) >= 1 && Number(stars) <= 5);
    if (!valid) {
      throw new BadRequestException('Stars must be a whole number from 1 to 5, or null.');
    }
    return this.updateEntry(filmId, film, (entry, library) => {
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
      const keep = entry.onWatchlist || Object.keys(entry.ratings).length > 0;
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
