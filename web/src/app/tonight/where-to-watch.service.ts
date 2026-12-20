import { HttpClient } from '@angular/common/http';
import { Injectable, computed, inject, signal } from '@angular/core';
import { Platform, WatchOptions } from '../films/watch';

const KEY = 'movie-night.watch';
/** As many films as the API answers for at once. */
const MAX_IDS = 40;

interface Saved {
  country: string;
  platforms: string[];
}

/** What was chosen on this device, otherwise France and no platform. */
function saved(): Saved {
  try {
    const value = JSON.parse(localStorage.getItem(KEY) ?? '{}') as Partial<Saved>;
    return {
      country: typeof value.country === 'string' && /^[A-Z]{2}$/.test(value.country) ? value.country : 'FR',
      platforms: Array.isArray(value.platforms) ? value.platforms.filter((p) => typeof p === 'string') : [],
    };
  } catch {
    return { country: 'FR', platforms: [] };
  }
}

/**
 * Where films can be watched, in the country and on the platforms the family chose on this device.
 * Asks the API once per film and country.
 */
@Injectable({ providedIn: 'root' })
export class WhereToWatchService {
  private readonly http = inject(HttpClient);
  private readonly start = saved();

  readonly country = signal(this.start.country);
  /** The platforms the family uses, by name. With any, only films on them are suggested. */
  readonly platforms = signal<ReadonlySet<string>>(new Set(this.start.platforms));

  /** The countries JustWatch covers, as ISO codes, asked for once. */
  readonly countryCodes = signal<readonly string[]>([]);
  private countriesAsked = false;

  loadCountries(): void {
    if (this.countriesAsked) return;
    this.countriesAsked = true;
    this.http.get<string[]>('/api/films/countries').subscribe({
      next: (codes) => this.countryCodes.set(codes),
      error: () => (this.countriesAsked = false),
    });
  }

  private readonly byCountry = signal<Readonly<Record<string, Platform[]>>>({});
  private readonly countriesListed = new Set<string>();
  /** The platforms to choose from in the chosen country, best known first, once loaded. */
  readonly available = computed(() => this.byCountry()[this.country()] ?? []);

  /** Asks the API for the chosen country's platforms, once per country. */
  loadPlatforms(): void {
    const country = this.country();
    if (this.countriesListed.has(country)) return;
    this.countriesListed.add(country);
    this.http.get<Platform[]>(`/api/films/platforms?country=${country}`).subscribe({
      next: (platforms) => this.byCountry.update((known) => ({ ...known, [country]: platforms })),
      error: () => this.countriesListed.delete(country),
    });
  }

  /** Keyed by country and film id, such as "FR:129". */
  private readonly known = signal<Readonly<Record<string, WatchOptions>>>({});
  private readonly asked = new Set<string>();

  /** Where the film can be watched in the chosen country, once known. */
  options(filmId: number): WatchOptions | undefined {
    return this.known()[`${this.country()}:${filmId}`];
  }

  /** Asks the API about the films not known yet in the chosen country. Sample films have negative ids. */
  load(filmIds: number[]): void {
    const country = this.country();
    const missing = [...new Set(filmIds)].filter((id) => id > 0 && !this.asked.has(`${country}:${id}`));
    for (let i = 0; i < missing.length; i += MAX_IDS) {
      const ids = missing.slice(i, i + MAX_IDS);
      ids.forEach((id) => this.asked.add(`${country}:${id}`));
      this.http.get<Record<string, WatchOptions>>(`/api/films/watch?country=${country}&ids=${ids.join(',')}`).subscribe({
        next: (found) =>
          this.known.update((known) => ({
            ...known,
            ...Object.fromEntries(Object.entries(found).map(([id, options]) => [`${country}:${id}`, options])),
          })),
        // Asked again next time: the films then show no platform rather than "nowhere".
        error: () => ids.forEach((id) => this.asked.delete(`${country}:${id}`)),
      });
    }
  }

  selectCountry(country: string): void {
    this.country.set(country);
    this.save();
  }

  toggle(platform: string): void {
    this.platforms.update((current) => {
      const next = new Set(current);
      if (!next.delete(platform)) next.add(platform);
      return next;
    });
    this.save();
  }

  private save(): void {
    const value: Saved = { country: this.country(), platforms: [...this.platforms()] };
    localStorage.setItem(KEY, JSON.stringify(value));
  }
}
