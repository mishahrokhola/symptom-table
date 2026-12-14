import { computed, inject, Injectable, linkedSignal, signal } from '@angular/core';
import { buildView, DEFAULT_SETTINGS, DrugEventKind, EVENT_KINDS, lastDays, lastMonths, Period, View } from '../core';
import { ArchiveStore } from './archive.store';
import { DRUG_DICTIONARY } from './dictionary';
import { SettingsStore } from './settings.store';

export type PeriodPreset = 1 | 3 | 6 | 'all' | 'custom';

export const PERIOD_PRESETS: readonly { id: PeriodPreset; label: string }[] = [
  { id: 1, label: 'Місяць' },
  { id: 3, label: '3 місяці' },
  { id: 6, label: '6 місяців' },
  { id: 'all', label: 'Усе' },
  { id: 'custom', label: 'Свій діапазон' },
];

/**
 * Filter state and the derived view. Everything resets when another file is loaded.
 * Kept in memory only.
 */
@Injectable({ providedIn: 'root' })
export class ViewStore {
  private readonly archiveStore = inject(ArchiveStore);
  private readonly settings = inject(SettingsStore);
  readonly archive = this.archiveStore.archive;

  readonly symptom = linkedSignal<string | null>(() => this.archive()?.defaultSymptom ?? null);
  readonly preset = linkedSignal<PeriodPreset>(() => (this.archive(), 3));
  readonly customFrom = linkedSignal(() => this.defaultPeriod()?.from ?? '');
  readonly customTo = linkedSignal(() => this.defaultPeriod()?.to ?? '');

  readonly showSkipped = signal(false);
  readonly showAverage = signal(false);
  /** Drug event kinds drawn as vertical lines on the chart. */
  readonly chartEventKinds = signal<ReadonlySet<DrugEventKind>>(new Set(EVENT_KINDS));
  /** Chart event lines only for antidepressants and attack medication (default on: the user cares about these). */
  readonly chartKeyDrugsOnly = signal(true);

  private readonly defaultPeriod = computed(() => {
    const a = this.archive();
    return a ? lastMonths(a, 3) : null;
  });

  readonly period = computed<Period | null>(() => {
    const a = this.archive();
    if (!a) return null;
    const p = this.preset();
    if (p === 'all') return lastDays(a, 'all');
    if (p !== 'custom') return lastMonths(a, p);
    const { start, end } = a.summary;
    let from = this.customFrom() || start;
    let to = this.customTo() || end;
    if (from < start) from = start;
    if (to > end) to = end;
    if (from > to) [from, to] = [to, from];
    return { from, to };
  });

  readonly view = computed<View | null>(() => {
    const a = this.archive();
    const period = this.period();
    if (!a || !period) return null;
    const settings = { ...DEFAULT_SETTINGS, keywords: this.settings.keywords() };
    return buildView(a, this.symptom(), period, settings, DRUG_DICTIONARY);
  });
}
