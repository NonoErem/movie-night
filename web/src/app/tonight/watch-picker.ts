import { httpResource } from '@angular/common/http';
import { Component, computed, inject, input, signal } from '@angular/core';
import { Platform } from '../films/watch';
import { LanguageService } from '../i18n/language.service';
import { WhereToWatchService } from './where-to-watch.service';

/** The country and the family's platforms, chosen among those tonight's films are on. */
@Component({
  selector: 'app-watch-picker',
  templateUrl: './watch-picker.html',
  styleUrl: './watch-picker.scss',
})
export class WatchPicker {
  /** The films on screen: their platforms are the ones offered. */
  readonly filmIds = input.required<number[]>();
  protected readonly where = inject(WhereToWatchService);
  protected readonly i18n = inject(LanguageService);
  /** Open until the family has chosen platforms, then folded; ticking one does not fold it. */
  protected readonly open = signal(!this.where.sorting());

  private readonly codes = httpResource<string[]>(() => '/api/films/countries');

  /** Every country JustWatch covers, by name in the app's language. */
  protected readonly countries = computed(() => {
    const names = new Intl.DisplayNames([this.i18n.language()], { type: 'region' });
    const codes = new Set([...((this.codes.hasValue() && this.codes.value()) || []), this.where.country()]);
    return [...codes]
      .map((code) => ({ code, name: names.of(code) ?? code }))
      .sort((a, b) => a.name.localeCompare(b.name, this.i18n.language()));
  });
  protected readonly countryName = computed(
    () => this.countries().find((c) => c.code === this.where.country())?.name ?? this.where.country(),
  );

  /** The platforms of the films, plus the family's own even when no film tonight is on them. */
  protected readonly platforms = computed(() => {
    const { stream, shops } = this.where.platformsOf(this.filmIds());
    const listed = new Set([...stream, ...shops].map((p) => p.name));
    const missing: Platform[] = [...this.where.platforms()].filter((name) => !listed.has(name)).map((name) => ({ name }));
    return { stream: [...stream, ...missing], shops };
  });

  protected readonly summary = computed(() =>
    [this.countryName(), [...this.where.platforms()].join(', ')].filter(Boolean).join(' · '),
  );

  protected selectCountry(event: Event): void {
    this.where.selectCountry((event.target as HTMLSelectElement).value);
  }

  protected setOnly(event: Event): void {
    this.where.setOnly((event.target as HTMLInputElement).checked);
  }
}
