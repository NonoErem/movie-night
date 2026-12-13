import { BadRequestException, Injectable } from '@nestjs/common';
import { EmbeddingsService } from '../embeddings/embeddings.service.js';
import { FilmsService } from '../films/films.service.js';
import { wanters, type Library, type Member } from '../library/library.js';
import { LibraryService } from '../library/library.service.js';
import { TasteService } from '../taste/taste.service.js';
import { recommend, type Recommendations } from './recommend.js';

/** Genres the viewers have rated 5 or more (out of 7). */
function likedGenres(library: Library, viewers: Member[]): string[] {
  const liked = library.entries.filter((e) => viewers.some((m) => e.ratings[m.id] >= 5));
  return [...new Set(liked.flatMap((e) => e.film.genres))];
}

@Injectable()
export class RecommendationsService {
  constructor(
    private readonly library: LibraryService,
    private readonly films: FilmsService,
    private readonly embeddings: EmbeddingsService,
    private readonly taste: TasteService,
  ) {}

  /** `method` set to "genres" leaves Gemini out, to compare the two. */
  async forMembers(memberIds: unknown, method?: string): Promise<Recommendations & { viewers: Member[] }> {
    const saved = await this.library.get();
    const viewers = Array.isArray(memberIds)
      ? saved.members.filter((m) => memberIds.includes(m.id))
      : [];
    if (!viewers.length) {
      throw new BadRequestException('Choose who is watching.');
    }
    // Only the watchlists of the people watching count.
    const everybody = saved.members.map((m) => m.id);
    const library: Library = {
      ...saved,
      entries: saved.entries.map((e) => ({
        ...e,
        onWatchlist: wanters(e, everybody).some((id) => viewers.some((v) => v.id === id)),
      })),
    };
    // If the film database is down, the watchlist still works.
    const catalogue = await this.films.discover(likedGenres(library, viewers)).catch(() => []);
    const films = [...library.entries.map((e) => e.film), ...catalogue];
    const unique = [...new Map(films.map((film) => [film.id, film])).values()];
    const vectors = method === 'genres' ? undefined : await this.embeddings.vectors(unique);
    // The watchlist is judged first, because only the first films are sent.
    const onWatchlist = new Set(library.entries.filter((e) => e.onWatchlist).map((e) => e.film.id));
    const toJudge = [...unique.filter((f) => onWatchlist.has(f.id)), ...unique.filter((f) => !onWatchlist.has(f.id))];
    const tastes = method === 'genres' ? undefined : await this.taste.predict(library, viewers, toJudge);
    return { viewers, ...recommend(library, viewers, catalogue, vectors, tastes) };
  }
}
