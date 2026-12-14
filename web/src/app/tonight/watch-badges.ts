import { Component, computed, inject, input } from '@angular/core';
import { Platform } from '../films/watch';
import { LanguageService } from '../i18n/language.service';
import { WhereToWatchService } from './where-to-watch.service';

/**
 * The logos of the platforms a film is on: every subscription or free one, and the shops the family
 * chose. `compact` leaves out the words, for the vote.
 */
@Component({
  selector: 'app-watch-badges',
  templateUrl: './watch-badges.html',
  styleUrl: './watch-badges.scss',
})
export class WatchBadges {
  readonly filmId = input.required<number>();
  readonly compact = input(false);
  protected readonly where = inject(WhereToWatchService);
  protected readonly i18n = inject(LanguageService);

  protected readonly options = computed(() => this.where.options(this.filmId()));
  protected readonly stream = computed(() => this.options()?.stream ?? []);
  /** The family's shops that sell or rent it, when it is not in one of their subscriptions. */
  protected readonly shops = computed(() => {
    const options = this.options();
    if (!options) return [];
    const ours = this.where.platforms();
    const streamed = new Set(options.stream.map((p) => p.name));
    const rent = options.rent.filter((p) => ours.has(p.name) && !streamed.has(p.name));
    const buy = options.buy.filter((p) => ours.has(p.name) && !streamed.has(p.name) && !rent.some((r) => r.name === p.name));
    return [
      ...rent.map((platform) => ({ platform, label: this.i18n.text().rent })),
      ...buy.map((platform) => ({ platform, label: this.i18n.text().buy })),
    ];
  });
  /** The other shops, counted rather than shown: France has a dozen. */
  protected readonly otherShops = computed(() => {
    const options = this.options();
    if (!options) return 0;
    const shown = new Set([...this.stream(), ...this.shops().map((s) => s.platform)].map((p) => p.name));
    return new Set([...options.rent, ...options.buy].map((p) => p.name).filter((name) => !shown.has(name))).size;
  });
  protected readonly nowhere = computed(() => {
    const options = this.options();
    return !!options && !options.stream.length && !options.rent.length && !options.buy.length;
  });

  protected ours(platform: Platform): boolean {
    return this.where.platforms().has(platform.name);
  }
}
