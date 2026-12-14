import { BadRequestException, Injectable } from '@nestjs/common';
import { EmbeddingsService } from '../embeddings/embeddings.service.js';
import { FilmsService } from '../films/films.service.js';
import { WatchService, type PlatformSearch } from '../films/watch.service.js';
import type { Film } from '../films/film.js';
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
    private readonly watch?: WatchService,
  ) {}

  /**
   * `method` set to "genres" leaves Gemini out, to compare the two. `on` looks for new films only on
   * the family's platforms, for more choice there.
   */
  async forMembers(
    memberIds: unknown,
    method?: string,
    on?: PlatformSearch,
  ): Promise<Recommendations & { viewers: Member[] }> {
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
    const { catalogue, keep } = await this.catalogue(library, likedGenres(library, viewers), on).catch(() => ({
      catalogue: [],
      keep: undefined,
    }));
    const films = [...library.entries.map((e) => e.film), ...catalogue];
    const unique = [...new Map(films.map((film) => [film.id, film])).values()];
    const vectors = method === 'genres' ? undefined : await this.embeddings.vectors(unique);
    // The watchlist is judged first, because only the first films are sent.
    const onWatchlist = new Set(library.entries.filter((e) => e.onWatchlist).map((e) => e.film.id));
    const toJudge = [...unique.filter((f) => onWatchlist.has(f.id)), ...unique.filter((f) => !onWatchlist.has(f.id))];
    const tastes = method === 'genres' ? undefined : await this.taste.predict(library, viewers, toJudge);
    return { viewers, ...recommend(library, viewers, catalogue, vectors, tastes, keep) };
  }

  /**
   * New films to suggest from. With platforms, only films on them, and `keep` leaves out the
   * library's films that are on none of them, so they do not take the places.
   */
  private async catalogue(
    library: Library,
    genres: string[],
    on?: PlatformSearch,
  ): Promise<{ catalogue: Film[]; keep?: (film: Film) => boolean }> {
    const platformIds = on && this.watch ? await this.watch.platformIds(on) : [];
    if (!on || !this.watch || !platformIds.length) return { catalogue: await this.films.discover(genres) };

    const catalogue = await this.films.discover(genres, { country: on.country, platformIds });
    const options = await this.watch.options(
      library.entries.map((e) => e.film.id).filter((id) => id > 0),
      on.country,
    );
    const wanted = new Set(on.platforms);
    const fromCatalogue = new Set(catalogue.map((film) => film.id));
    const keep = (film: Film) => {
      if (fromCatalogue.has(film.id)) return true;
      const where = options[film.id];
      // Kept when TMDB could not say: better one film too many than a missing one.
      if (film.id > 0 && !where) return true;
      return !!where && [...where.stream, ...where.rent, ...where.buy].some((p) => wanted.has(p.name));
    };
    return { catalogue, keep };
  }
}
