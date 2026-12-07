import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { BehaviorSubject, type Observable } from 'rxjs';
import type { Film } from '../films/film.js';
import { LibraryService } from '../library/library.service.js';
import type { Member } from '../library/library.js';
import { recommend } from '../recommendations/recommend.js';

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

  constructor(private readonly library: LibraryService) {}

  /** Emits the current state at once, then every change. */
  changes(): Observable<VoteState> {
    return this.state.asObservable();
  }

  current(): VoteState {
    return this.state.value;
  }

  start(memberIds: unknown): VoteState {
    const library = this.library.get();
    const voters = Array.isArray(memberIds)
      ? library.members.filter((m) => memberIds.includes(m.id))
      : [];
    if (!voters.length) {
      throw new BadRequestException('Choose who is watching.');
    }
    const films = recommend(library, voters).suggestions.slice(0, MAX_CHOICES).map((s) => s.film);
    if (!films.length) {
      throw new BadRequestException('There is nothing to vote on. Add films to the watchlist.');
    }
    return this.publish({ films, voters, choices: {}, winner: null });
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
