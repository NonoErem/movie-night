import { BadGatewayException, BadRequestException, Injectable } from '@nestjs/common';
import { fetchRetrying } from './films.service.js';
import type { Platform, WatchOptions } from './watch.js';

const LOGO_BASE = 'https://image.tmdb.org/t/p/w92';
/** A day: platforms change their catalogue every month or so. */
const KEEP_MS = 24 * 60 * 60 * 1000;
const MAX_CACHED = 5000;

interface TmdbProvider {
  provider_name: string;
  logo_path?: string | null;
  display_priority?: number;
}
type TmdbCountry = Partial<Record<'link', string> & Record<'flatrate' | 'free' | 'ads' | 'rent' | 'buy', TmdbProvider[]>>;

/**
 * One name per platform: "Netflix Standard with Ads" is Netflix, "HBO Max Amazon Channel" is HBO Max,
 * so the family ticks Netflix once.
 */
export function platformName(name: string): string {
  return name
    .replace(/\s+(standard |basic )?with ads$/i, '')
    .replace(/\s+amazon channel$/i, '')
    .trim();
}

/** Look for films on these platforms (by name, as the screen shows them) in this country. */
export interface PlatformSearch {
  country: string;
  platforms: string[];
}

const MAX_PLATFORMS = 30;
const MAX_NAME = 60;

/**
 * The platform search a request asks for, as `country=FR` and `platforms` ("Netflix,Canal+" or a list),
 * or undefined without one. Anything else is refused.
 */
export function platformSearch(country: unknown, platforms: unknown): PlatformSearch | undefined {
  if (country === undefined && platforms === undefined) return undefined;
  const names = typeof platforms === 'string' ? platforms.split(',') : platforms;
  if (
    typeof country !== 'string' ||
    !/^[A-Z]{2}$/.test(country) ||
    !Array.isArray(names) ||
    !names.length ||
    names.length > MAX_PLATFORMS ||
    !names.every((name) => typeof name === 'string' && name.trim() && name.length <= MAX_NAME)
  ) {
    throw new BadRequestException('Choose a country and platforms to look for films on.');
  }
  return { country, platforms: (names as string[]).map((name) => name.trim()) };
}

/** Best known first, each platform once. */
function platforms(...lists: (TmdbProvider[] | undefined)[]): Platform[] {
  const all = lists.flat().filter((p): p is TmdbProvider => !!p);
  all.sort((a, b) => (a.display_priority ?? 999) - (b.display_priority ?? 999));
  const seen = new Map<string, Platform>();
  for (const provider of all) {
    const name = platformName(provider.provider_name);
    if (!seen.has(name)) {
      seen.set(name, { name, ...(provider.logo_path && { logoUrl: LOGO_BASE + provider.logo_path }) });
    }
  }
  return [...seen.values()];
}

/** Where films can be watched, country by country, with data from JustWatch through TMDB. */
@Injectable()
export class WatchService {
  private readonly cached = new Map<string, { options: WatchOptions; until: number }>();
  private countryCodes?: Promise<string[]>;
  /** Each country's platforms: TMDB's ids for each name, as platformName() gives it. */
  private readonly idsByCountry = new Map<string, { ids: Map<string, number[]>; until: number }>();

  /**
   * TMDB's ids for the platforms, every variant included ("Netflix" is also "Netflix Standard with
   * Ads"). Unknown names are left out. Empty without a token.
   */
  async platformIds({ country, platforms }: PlatformSearch): Promise<number[]> {
    const token = process.env.TMDB_READ_TOKEN;
    if (!token) return [];
    let known = this.idsByCountry.get(country);
    if (!known || known.until < Date.now()) {
      const url = new URL('https://api.themoviedb.org/3/watch/providers/movie');
      url.searchParams.set('watch_region', country);
      const response = await fetchRetrying(url, token);
      if (!response?.ok) throw new BadGatewayException('The film database is not responding.');
      const { results } = (await response.json()) as { results: (TmdbProvider & { provider_id: number })[] };
      const ids = new Map<string, number[]>();
      for (const provider of results) {
        const name = platformName(provider.provider_name);
        ids.set(name, [...(ids.get(name) ?? []), provider.provider_id]);
      }
      known = { ids, until: Date.now() + KEEP_MS };
      if (this.idsByCountry.size >= MAX_CACHED) this.idsByCountry.clear();
      this.idsByCountry.set(country, known);
    }
    return platforms.flatMap((name) => known.ids.get(name) ?? []);
  }

  /** The countries JustWatch covers, as ISO codes such as 'FR'. Empty without a token. */
  countries(): Promise<string[]> {
    const token = process.env.TMDB_READ_TOKEN;
    if (!token) return Promise.resolve([]);
    this.countryCodes ??= (async () => {
      const response = await fetchRetrying(new URL('https://api.themoviedb.org/3/watch/providers/regions'), token);
      if (!response?.ok) throw new BadGatewayException('The film database is not responding.');
      const { results } = (await response.json()) as { results: { iso_3166_1: string }[] };
      return results.map((region) => region.iso_3166_1).sort();
    })().catch((error: unknown) => {
      this.countryCodes = undefined;
      throw error;
    });
    return this.countryCodes;
  }

  /**
   * Where each film can be watched in the country, keyed by film id. Films TMDB cannot answer for
   * are left out, so the screen does not call them unavailable. Empty without a token.
   */
  async options(ids: number[], country: string): Promise<Record<number, WatchOptions>> {
    const token = process.env.TMDB_READ_TOKEN;
    if (!token) return {};
    const found = await Promise.all(ids.map(async (id) => [id, await this.optionsOf(id, country, token)] as const));
    return Object.fromEntries(found.flatMap(([id, options]) => (options ? [[id, options]] : [])));
  }

  private async optionsOf(id: number, country: string, token: string): Promise<WatchOptions | undefined> {
    const key = `${country}:${id}`;
    const cached = this.cached.get(key);
    if (cached && cached.until > Date.now()) return cached.options;

    const response = await fetchRetrying(new URL(`https://api.themoviedb.org/3/movie/${id}/watch/providers`), token);
    if (!response?.ok) return undefined;
    const { results = {} } = (await response.json()) as { results?: Record<string, TmdbCountry> };
    const here = results[country] ?? {};
    const options: WatchOptions = {
      ...(here.link && { link: here.link }),
      stream: platforms(here.flatrate, here.free, here.ads),
      rent: platforms(here.rent),
      buy: platforms(here.buy),
    };
    if (this.cached.size >= MAX_CACHED) this.cached.clear();
    this.cached.set(key, { options, until: Date.now() + KEEP_MS });
    return options;
  }
}
