import { BadRequestException, Injectable } from '@nestjs/common';
import { FilmsService } from '../films/films.service.js';
import type { Library, Member } from '../library/library.js';
import { LibraryService } from '../library/library.service.js';
import { recommend, type Recommendations } from './recommend.js';

/** Genres the viewers have rated 4 stars or more. */
function likedGenres(library: Library, viewers: Member[]): string[] {
  const liked = library.entries.filter((e) => viewers.some((m) => e.ratings[m.id] >= 4));
  return [...new Set(liked.flatMap((e) => e.film.genres))];
}

@Injectable()
export class RecommendationsService {
  constructor(
    private readonly library: LibraryService,
    private readonly films: FilmsService,
  ) {}

  async forMembers(memberIds: unknown): Promise<Recommendations & { viewers: Member[] }> {
    const library = this.library.get();
    const viewers = Array.isArray(memberIds)
      ? library.members.filter((m) => memberIds.includes(m.id))
      : [];
    if (!viewers.length) {
      throw new BadRequestException('Choose who is watching.');
    }
    // If the film database is down, the watchlist still works.
    const catalogue = await this.films.discover(likedGenres(library, viewers)).catch(() => []);
    return { viewers, ...recommend(library, viewers, catalogue) };
  }
}
