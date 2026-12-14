import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { BehaviorSubject, type Observable } from 'rxjs';
import type { Film } from '../films/film.js';
import type { Member } from '../library/library.js';
import type { Suggestion } from '../recommendations/recommend.js';
import { RecommendationsService } from '../recommendations/recommendations.service.js';
import type { PlatformSearch } from '../films/watch.service.js';

const MAX_CHOICES = 5;

export interface Vote {
  /** Best suggestion first. */
  films: Film[];
  voters: Member[];
  /** Film id picked by each member who has voted. */
  choices: Record<string, number>;
  /** Set once everyone has voted. */
  winner: Film | null;
}

export interface VoteState {
  vote: Vote | null;
}

/** What the screen asks of the ballot: films on the family's platforms first, or only those. */
export interface Preference {
  first?: unknown;
  only?: unknown;
  /** The suggestions were looked for on the family's platforms: the ballot must be made from the same. */
  on?: PlatformSearch;
}

/** At most every suggestion. */
const MAX_PREFERRED = 40;

/**
 * The suggestions in the order the screen shows them: the films in `first` ahead, keeping their own
 * order, then the others unless `only`. Without a preference, unchanged.
 */
function preferred(suggestions: Suggestion[], { first, only }: Preference = {}): Suggestion[] {
  if (first === undefined) return suggestions;
  if (
    !Array.isArray(first) ||
    first.length > MAX_PREFERRED ||
    !first.every((id) => Number.isSafeInteger(id)) ||
    (only !== undefined && typeof only !== 'boolean')
  ) {
    throw new BadRequestException('Unknown films to put first.');
  }
  const ahead = suggestions.filter((s) => first.includes(s.film.id));
  const others = suggestions.filter((s) => !first.includes(s.film.id));
  if (only && !ahead.length) {
    throw new BadRequestException('None of the suggestions is on your platforms.');
  }
  return only ? ahead : [...ahead, ...others];
}

/**
 * The top suggestions, always with at least one new film if there is one. With films put first
 * (on the family's platforms), the new film is only taken from those.
 */
function ballot(suggestions: Suggestion[], firstCount = suggestions.length): Film[] {
  const top = suggestions.slice(0, MAX_CHOICES);
  const newFilm = suggestions.slice(0, firstCount).find((s) => !s.onWatchlist);
  if (newFilm && top.every((s) => s.onWatchlist)) {
    top[top.length === MAX_CHOICES ? MAX_CHOICES - 1 : top.length] = newFilm;
  }
  return top.map((s) => s.film);
}

/** Most votes wins. A tie goes to the film suggested higher. */
function winner(vote: Vote): Film | null {
  const picks = Object.values(vote.choices);
  if (picks.length < vote.voters.length) return null;
  const count = (film: Film) => picks.filter((id) => id === film.id).length;
  return vote.films.reduce((best, film) => (count(film) > count(best) ? film : best));
}

/** Holds the one vote in progress. It lives in memory, so restarting the API ends it. */
@Injectable()
export class VoteService {
  private readonly state = new BehaviorSubject<VoteState>({ vote: null });

  constructor(private readonly recommendations: RecommendationsService) {}

  /** Emits the current state at once, then every change. */
  changes(): Observable<VoteState> {
    return this.state.asObservable();
  }

  current(): VoteState {
    return this.state.value;
  }

  /**
   * `mayVote` leaves out viewers who cannot vote. Their tastes still count. `preference` puts the
   * films on the family's platforms first, as the screen shows them.
   */
  async start(
    memberIds: unknown,
    mayVote: (id: string) => boolean = () => true,
    preference?: Preference,
  ): Promise<VoteState> {
    const { viewers, suggestions } = await this.recommendations.forMembers(memberIds, undefined, preference?.on);
    const voters = viewers.filter((viewer) => mayVote(viewer.id));
    if (!voters.length) {
      throw new BadRequestException('Nobody watching has signed in yet, so nobody can vote.');
    }
    if (!suggestions.length) {
      throw new BadRequestException('There is nothing to vote on. Add films to the watchlist.');
    }
    const ordered = preferred(suggestions, preference);
    const firstCount = Array.isArray(preference?.first)
      ? ordered.filter((s) => (preference.first as unknown[]).includes(s.film.id)).length
      : ordered.length;
    return this.publish({ films: ballot(ordered, firstCount), voters, choices: {}, winner: null });
  }

  choose(memberId: string, filmId: unknown): VoteState {
    const { vote } = this.state.value;
    if (!vote) {
      throw new NotFoundException('No vote is running.');
    }
    if (vote.winner) {
      throw new ConflictException('The vote is over.');
    }
    if (!vote.voters.some((m) => m.id === memberId)) {
      throw new NotFoundException('You are not part of this vote.');
    }
    const film = vote.films.find((f) => f.id === filmId);
    if (!film) {
      throw new BadRequestException('That film is not in this vote.');
    }
    const next = { ...vote, choices: { ...vote.choices, [memberId]: film.id } };
    return this.publish({ ...next, winner: winner(next) });
  }

  end(): VoteState {
    return this.publish(null);
  }

  private publish(vote: Vote | null): VoteState {
    this.state.next({ vote });
    return this.state.value;
  }
}
