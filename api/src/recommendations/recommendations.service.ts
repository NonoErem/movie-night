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
   * `method` set to "genres" leaves Gemini out, to compare the two. `on` only
   * suggests films on the family's platforms, from the watchlist or new. Films of a genre in
   * `without` are left out tonight; the viewers' tastes stay as they are.
   */
  async forMembers(
    memberIds: unknown,
    method?: string,
    on?: PlatformSearch,
    without: string[] = [],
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
    const liked = likedGenres(library, viewers).filter((genre) => !without.includes(genre));
    const { catalogue, keep: onPlatforms = () => true } = await this.catalogue(library, liked, on, without);
    const keep = (film: Film) => !film.genres.some((genre) => without.includes(genre)) && onPlatforms(film);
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
   * library's films that are not known to be on one of them.
   */
  private async catalogue(
    library: Library,
    genres: string[],
    on?: PlatformSearch,
    without: string[] = [],
  ): Promise<{ catalogue: Film[]; keep?: (film: Film) => boolean }> {
    const platformIds = on && (await this.watch?.platformIds(on));
    // If the film database is down, the watchlist still works.
    if (!on || !this.watch || !platformIds) return { catalogue: await this.films.discover(genres, undefined, without).catch(() => []) };

    // Here a failure is told instead: films from anywhere would not be what was asked for.
    const catalogue = platformIds.length ? await this.films.discover(genres, { country: on.country, platformIds }, without) : [];
    const options = await this.watch.options(
      library.entries.map((e) => e.film.id).filter((id) => id > 0),
      on.country,
    );
    const wanted = new Set(on.platforms);
    const fromCatalogue = new Set(catalogue.map((film) => film.id));
    const keep = (film: Film) => {
      if (fromCatalogue.has(film.id)) return true;
      const where = options[film.id];
      return !!where && [...where.stream, ...where.rent, ...where.buy].some((p) => wanted.has(p.name));
    };
    return { catalogue, keep };
  }
}
