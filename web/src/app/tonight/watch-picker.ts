import { Component, computed, effect, inject, signal } from '@angular/core';
import { Platform } from '../films/watch';
import { LanguageService } from '../i18n/language.service';
import { WhereToWatchService } from './where-to-watch.service';

/** As many platforms as fit before "Show all platforms": France has about ninety. */
const FIRST = 20;

/** The country and the family's platforms, chosen before the films are. */
@Component({
  selector: 'app-watch-picker',
  templateUrl: './watch-picker.html',
  styleUrl: './watch-picker.scss',
})
export class WatchPicker {
  protected readonly where = inject(WhereToWatchService);
  protected readonly i18n = inject(LanguageService);
  /** Open until the family has chosen platforms, then folded; ticking one does not fold it. */
  protected readonly open = signal(!this.where.platforms().size);
  protected readonly all = signal(false);

  constructor() {
    this.where.loadCountries();
    // Again when the country changes: loadPlatforms() reads it.
    effect(() => this.where.loadPlatforms());
  }

  /** Every country JustWatch covers, by name in the app's language. */
  protected readonly countries = computed(() => {
    const names = new Intl.DisplayNames([this.i18n.language()], { type: 'region' });
    const codes = new Set([...this.where.countryCodes(), this.where.country()]);
    return [...codes]
      .map((code) => ({ code, name: names.of(code) ?? code }))
      .sort((a, b) => a.name.localeCompare(b.name, this.i18n.language()));
  });
  protected readonly countryName = computed(
    () => this.countries().find((c) => c.code === this.where.country())?.name ?? this.where.country(),
  );

  /** The best known platforms, or all of them, and always the family's own so they can be unticked. */
  protected readonly platforms = computed(() => {
    const available = this.where.available();
    const ours = this.where.platforms();
    const names = new Set(available.map((p) => p.name));
    const elsewhere: Platform[] = [...ours].filter((name) => !names.has(name)).map((name) => ({ name }));
    return [...available.filter((p, i) => this.all() || i < FIRST || ours.has(p.name)), ...elsewhere];
  });
  protected readonly hasMore = computed(() => !this.all() && this.where.available().length > FIRST);

  protected readonly summary = computed(() =>
    [this.countryName(), [...this.where.platforms()].join(', ')].filter(Boolean).join(' · '),
  );

  protected selectCountry(event: Event): void {
    this.where.selectCountry((event.target as HTMLSelectElement).value);
  }}
