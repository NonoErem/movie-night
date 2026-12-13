import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
  PayloadTooLargeException,
} from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import type { Film } from '../films/film.js';
import { FilmsService } from '../films/films.service.js';
import {
  MAX_GROUPS,
  MAX_NOTE_LENGTH,
  MAX_STARS,
  type Group,
  type Library,
  type LibraryEntry,
  type LibraryView,
  wanters,
} from './library.js';
import { signInSettings } from '../auth/sign-in.settings.js';
import { LibraryStore } from './library.store.js';

/**
 * The whole library is one Firestore document, which holds 1 MiB at most. Past that nobody could save
 * anything, so stop well before it.
 */
const MAX_LIBRARY_BYTES = 700_000;
const size = (library: Library) => Buffer.byteLength(JSON.stringify(library));

/** Control characters, and the invisible ones that reorder or hide text. */
const HIDDEN = /[\p{Cc}\u200B\u200E\u200F\u202A-\u202E\u2066-\u2069\uFEFF]/u;

const newCode = () => randomUUID().replaceAll('-', '').slice(0, 12);

const POSTER = /^https:\/\/image\.tmdb\.org\/t\/p\/w342\/[\w-]+\.(jpg|png)$/;

@Injectable()
export class LibraryService {
  constructor(
    private readonly store: LibraryStore,
    private readonly films: FilmsService,
  ) {}

  get(): Promise<Library> {
    return this.store.read();
  }

  /**
   * What a browser asks for. With sign-in on, the first time saves the starting group: the people
   * who were already here, without those who joined by invitation. Each of those sees only themselves.
   */
  async getFor(email?: string): Promise<Library> {
    let library = await this.store.read();
    if (library.entries.some((e) => e.onWatchlist && !e.wantedBy)) {
      // Watchlists became personal. Nobody knows who added the old films: they go to the starting group's
      // people, or to everybody where there is no such group.
      library = await this.save((current) => {
        const family = current.groups?.find((g) => g.id === 'family')?.memberIds;
        const everybody = family ?? current.members.map((m) => m.id);
        for (const entry of current.entries) {
          if (entry.onWatchlist && !entry.wantedBy) entry.wantedBy = [...everybody];
        }
      });
    }
    const settings = signInSettings();
    const missing = !library.groups || library.groups.some((g) => !g.code);
    if (!email || !settings || !missing) return library;
    return this.save((current) => {
      const { owners = {} } = current;
      const invited = new Set(Object.entries(owners).filter(([e]) => !settings.allowed.has(e)).map(([, id]) => id));
      current.groups ??= [{ id: 'family', name: 'Family', memberIds: current.members.filter((m) => !invited.has(m.id)).map((m) => m.id) }];
      for (const group of current.groups) group.code ??= newCode();
    });
  }

  /**
   * The people an account may see: itself, and those in its groups. Without sign-in, everybody.
   * A listed account that has no name yet also sees the names nobody has taken in the starting group,
   * which were made before accounts existed.
   */
  visibleTo({ members, groups = [], owners = {} }: Library, email?: string): Set<string> {
    if (!email) return new Set(members.map((m) => m.id));
    const mine = owners[email];
    if (!mine) {
      if (!signInSettings()?.allowed.has(email)) return new Set();
      const taken = new Set(Object.values(owners));
      return new Set(groups.find((g) => g.id === 'family')?.memberIds.filter((id) => !taken.has(id)));
    }
    return new Set([mine, ...groups.filter((g) => g.memberIds.includes(mine)).flatMap((g) => g.memberIds)]);
  }

  /** Throws unless this account may see all of these people. */
  checkVisible(library: Library, ids: readonly string[], email?: string): void {
    const visible = this.visibleTo(library, email);
    if (!ids.every((id) => visible.has(id))) throw new NotFoundException('Unknown family member.');
  }

  /** What an account may see: no emails. Without sign-in there is no account. */
  view(library: Library, email?: string): LibraryView {
    const { members, entries, groups = [], owners = {} } = library;
    if (!email) return { members, entries, groups };
    // Only the people this account may see, and what they said. Notes are private: just your own.
    const mine = owners[email];
    const seen = this.visibleTo(library, email);
    const everybody = members.map((m) => m.id);
    const visible = entries.flatMap(({ notes, ratings, ...entry }) => {
      const shown = Object.fromEntries(Object.entries(ratings).filter(([id]) => seen.has(id)));
      const note = notes && mine && notes[mine] ? { notes: { [mine]: notes[mine] } } : {};
      // Only the watchlists of people this account may see.
      const wantedBy = wanters(entry as LibraryEntry, everybody).filter((id) => seen.has(id));
      const onWatchlist = wantedBy.length > 0;
      const keep = onWatchlist || Object.keys(shown).length > 0 || 'notes' in note;
      return keep ? [{ ...entry, onWatchlist, wantedBy, ratings: shown, ...note }] : [];
    });
    return {
      members: members.filter((m) => seen.has(m.id)),
      entries: visible,
      groups: mine
        ? groups.filter((g) => g.memberIds.includes(mine)).map((g) => ({ ...g, canDelete: this.canDelete(library, g, email) }))
        : [],
      me: mine ?? null,
      claimed: Object.values(owners).filter((id) => seen.has(id)),
    };
  }

  /** Throws unless this account is that member. Does nothing without sign-in. */
  checkIdentity(library: Library, memberId: string, email?: string): void {
    if (email && library.owners?.[email] !== memberId) {
      throw new ForbiddenException('You can only rate and vote as yourself.');
    }
  }

  /** With a group, the new person joins it too, or they would vanish from the screen. */
  addMember(name: unknown, email?: string, groupId?: unknown): Promise<Library> {
    if (email) {
      throw new ForbiddenException('Each person chooses their own name when they sign in.');
    }
    const trimmed = this.checkName(name);
    return this.save((library) => {
      const group = typeof groupId === 'string' ? this.findGroup(library, groupId) : undefined;
      const id = this.newMember(library, trimmed);
      group?.memberIds.push(id);
    });
  }

  /** With sign-in, you are in the groups you make, and can only add people you can see. */
  createGroup(name: unknown, memberIds: unknown, email?: string): Promise<Library> {
    const trimmed = this.checkName(name);
    return this.save((library) => {
      const groups = (library.groups ??= []);
      if (groups.length >= MAX_GROUPS) throw new ConflictException(`There can be ${MAX_GROUPS} groups at most.`);
      this.checkGroupName(library, trimmed);
      const ids = this.checkMembers(library, memberIds, email);
      const ownerId = email ? library.owners?.[email] : undefined;
      groups.push({ id: randomUUID(), name: trimmed, memberIds: ids, code: newCode(), ...(ownerId && { ownerId }) });
    });
  }

  /** Renames a group, changes who is in it, or both. */
  updateGroup(groupId: string, name: unknown, memberIds: unknown, email?: string): Promise<Library> {
    const trimmed = name === undefined ? undefined : this.checkName(name);
    return this.save((library) => {
      const group = this.findGroup(library, groupId, email);
      if (trimmed !== undefined) {
        this.checkGroupName(library, trimmed, group);
        group.name = trimmed;
      }
      if (memberIds !== undefined) {
        const ids = this.checkMembers(library, memberIds, email);
        // Nobody can push the maker out of their own group.
        if (group.ownerId && !ids.includes(group.ownerId)) ids.push(group.ownerId);
        group.memberIds = ids;
      }
    });
  }

  deleteGroup(groupId: string, email?: string): Promise<Library> {
    return this.save((library) => {
      const group = this.findGroup(library, groupId, email);
      if (!this.canDelete(library, group, email)) {
        throw new ForbiddenException('Only the person who made this group can delete it.');
      }
      library.groups = library.groups?.filter((g) => g.id !== groupId);
    });
  }

  /**
   * Takes this account's person out of a group. The maker deletes it instead, so a group always has its
   * maker. A group nobody is left in is removed.
   */
  leaveGroup(groupId: string, email?: string): Promise<Library> {
    if (!email) throw new BadRequestException('Sign-in is off.');
    return this.save((library) => {
      const group = this.findGroup(library, groupId, email);
      const mine = library.owners![email];
      if (group.ownerId === mine) throw new ConflictException('You made this group: delete it instead.');
      group.memberIds = group.memberIds.filter((id) => id !== mine);
      if (!group.memberIds.length) library.groups = library.groups?.filter((g) => g !== group);
    });
  }

  /**
   * Only the group's maker. A group from before makers were kept (such as Family) can be deleted by the
   * accounts listed in ALLOWED_EMAILS, who own the app. Without sign-in, anybody.
   */
  private canDelete(library: Library, group: Group, email?: string): boolean {
    if (!email) return true;
    if (group.ownerId) return library.owners?.[email] === group.ownerId;
    return signInSettings()?.allowed.has(email) ?? false;
  }

  /** Whether a group has this code. Compared exactly: the code is the whole secret. */
  async hasGroupCode(code: unknown): Promise<boolean> {
    if (typeof code !== 'string' || !code.trim()) return false;
    const { groups = [] } = await this.store.read();
    return groups.some((g) => g.code === code.trim());
  }

  /** Puts an account's person into the group that has this code. */
  joinGroup(code: unknown, email?: string): Promise<Library> {
    if (!email) throw new BadRequestException('Sign-in is off.');
    return this.save((library) => {
      const mine = library.owners?.[email];
      if (!mine) throw new BadRequestException('Choose your name first.');
      const group = typeof code === 'string' && code ? library.groups?.find((g) => g.code === code.trim()) : undefined;
      if (!group) throw new NotFoundException('No group has that code.');
      if (!group.memberIds.includes(mine)) group.memberIds.push(mine);
    });
  }

  /** With sign-in, only a group you are in exists for you. */
  private findGroup(library: Library, groupId: string, email?: string): Group {
    const mine = email ? library.owners?.[email] : undefined;
    const group = library.groups?.find((g) => g.id === groupId);
    if (!group || (email && (!mine || !group.memberIds.includes(mine)))) throw new NotFoundException('Unknown group.');
    return group;
  }

  private checkGroupName(library: Library, name: string, except?: Group): void {
    if (library.groups?.some((g) => g !== except && g.name.toLowerCase() === name.toLowerCase())) {
      throw new ConflictException('That group name is already used.');
    }
  }

  /** Known people only, each once. With sign-in: people you can see, and always you. */
  private checkMembers(library: Library, input: unknown, email?: string): string[] {
    if (!Array.isArray(input) || !input.every((id) => typeof id === 'string')) {
      throw new BadRequestException('memberIds must be a list of ids.');
    }
    const mine = email ? library.owners?.[email] : undefined;
    if (email && !mine) throw new BadRequestException('Choose your name first.');
    const ids = [...new Set([...(mine ? [mine] : []), ...(input as string[])])];
    this.checkVisible(library, ids, email);
    return ids;
  }

  /** Ties an account to a name, for good: either a new one, or one nobody has taken. */
  claim(email: string | undefined, memberId: unknown, name: unknown): Promise<Library> {
    if (!email) throw new BadRequestException('Sign-in is off.');
    const trimmed = memberId === undefined ? this.checkName(name) : '';
    return this.save((library) => {
      const owners = (library.owners ??= {});
      if (owners[email]) throw new ConflictException('You already have a name.');
      if (memberId === undefined) {
        owners[email] = this.newMember(library, trimmed);
        return;
      }
      const member = library.members.find((m) => m.id === memberId);
      if (!member || !this.visibleTo(library, email).has(member.id)) {
        throw new NotFoundException('Unknown family member.');
      }
      if (Object.values(owners).includes(member.id)) {
        throw new ConflictException('That name is already taken.');
      }
      owners[email] = member.id;
    });
  }

  /** Saves a change, unless it makes a full library even bigger. Removing always works. */
  private save(change: (library: Library) => void): Promise<Library> {
    return this.store.update((library) => {
      const before = size(library);
      change(library);
      const after = size(library);
      if (after > MAX_LIBRARY_BYTES && after > before) {
        throw new PayloadTooLargeException('The library is full. Remove some films or notes first.');
      }
    });
  }

  private checkName(name: unknown): string {
    const trimmed = typeof name === 'string' ? name.trim() : '';
    if (!trimmed || trimmed.length > 30) {
      throw new BadRequestException('A name needs 1 to 30 characters.');
    }
    if (HIDDEN.test(trimmed)) {
      throw new BadRequestException('A name cannot contain line breaks or invisible characters.');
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

  /** Puts a film on one person's watchlist, or takes it off. With sign-in, always the account's own. */
  setWatchlist(filmId: number, film: unknown, onWatchlist: unknown, memberId: unknown, email?: string): Promise<Library> {
    if (typeof onWatchlist !== 'boolean') {
      throw new BadRequestException('onWatchlist must be true or false.');
    }
    return this.updateEntry(filmId, film, (entry, library) => {
      const who = email ? library.owners?.[email] : memberId;
      if (typeof who !== 'string' || !library.members.some((m) => m.id === who)) {
        throw new BadRequestException('Choose who you are first.');
      }
      const others = wanters(entry, library.members.map((m) => m.id)).filter((id) => id !== who);
      entry.wantedBy = onWatchlist ? [...others, who] : others;
      entry.onWatchlist = entry.wantedBy.length > 0;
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

  /**
   * Starts someone's taste again: removes all their ratings and notes. Their watchlist stays.
   * Films nobody cares about any more leave the library, as when a rating is removed.
   */
  resetTastes(memberId: string, email?: string): Promise<Library> {
    return this.save((library) => {
      this.checkIdentity(library, memberId, email);
      if (!library.members.some((m) => m.id === memberId)) {
        throw new NotFoundException('Unknown family member.');
      }
      library.entries = library.entries.filter((entry) => {
        delete entry.ratings[memberId];
        if (entry.notes) {
          delete entry.notes[memberId];
          if (!Object.keys(entry.notes).length) delete entry.notes;
        }
        return entry.onWatchlist || Object.keys(entry.ratings).length > 0 || !!entry.notes;
      });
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

  /**
   * With a film database, what a browser says about a film is never saved: a film already in the
   * library stays as it is, and a new one is fetched by its id.
   */
  private async updateEntry(
    filmId: number,
    film: unknown,
    change: (entry: LibraryEntry, library: Library) => void,
  ): Promise<Library> {
    const checked = this.checkFilm(filmId, film);
    const saved = (await this.store.read()).entries.find((e) => e.film.id === filmId)?.film;
    const trusted = process.env.TMDB_READ_TOKEN ? (saved ?? (await this.films.verified(filmId))) : null;

    return this.save((library) => {
      const existing = library.entries.find((e) => e.film.id === filmId);
      const entry = existing ?? { film: trusted ?? checked, onWatchlist: false, ratings: {} };

      change(entry, library);
      if (!trusted) {
        // A request without a poster does not remove the one already saved.
        const { posterUrl } = entry.film;
        entry.film = { ...(posterUrl && { posterUrl }), ...checked };
      }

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
      !(film.year === null || (Number.isInteger(film.year) && film.year! >= 1870 && film.year! <= 2200)) ||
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
