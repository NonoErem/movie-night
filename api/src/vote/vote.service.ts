import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { BehaviorSubject, type Observable } from 'rxjs';
import type { Film } from '../films/film.js';
import type { PlatformSearch } from '../films/watch.service.js';
import type { Member } from '../library/library.js';
import type { Suggestion } from '../recommendations/recommend.js';
import { RecommendationsService } from '../recommendations/recommendations.service.js';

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

/** The top suggestions, always with at least one new film if there is one. */
function ballot(suggestions: Suggestion[]): Film[] {
  const top = suggestions.slice(0, MAX_CHOICES);
  const newFilm = suggestions.find((s) => !s.onWatchlist);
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
   * `mayVote` leaves out viewers who cannot vote. Their tastes still count. `on` keeps the ballot to
   * films on the family's platforms, and `without` leaves out tonight's unwanted genres, as the
   * suggestions on screen.
   */
  async start(
    memberIds: unknown,
    mayVote: (id: string) => boolean = () => true,
    on?: PlatformSearch,
    without: string[] = [],
  ): Promise<VoteState> {
    const { viewers, suggestions } = await this.recommendations.forMembers(memberIds, undefined, on, without);
    const voters = viewers.filter((viewer) => mayVote(viewer.id));
    if (!voters.length) {
      throw new BadRequestException('Nobody watching has signed in yet, so nobody can vote.');
    }
    if (!suggestions.length) {
      throw new BadRequestException('There is nothing to vote on. Add films to the watchlist.');
    }
    return this.publish({ films: ballot(suggestions), voters, choices: {}, winner: null });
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
