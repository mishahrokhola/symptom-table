import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { daysBetween, firstScoredDayAfter, formatDate, isSparseIn, lastScoredDay, periodScores } from '../../core';
import { MarkersDialog } from '../markers/markers';
import { PdfDialog } from '../pdf/pdf-dialog';
import { SettingsStore } from '../settings.store';
import { SymptomSettings } from '../symptom-settings/symptom-settings';
import { PERIOD_PRESETS, PeriodPreset, ViewStore } from '../view.store';

const DAYS = new Intl.NumberFormat('uk', { style: 'unit', unit: 'day', unitDisplay: 'long' });


@Component({
  selector: 'app-filters',
  imports: [MarkersDialog, SymptomSettings, PdfDialog],
  templateUrl: './filters.html',
  styleUrl: './filters.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class Filters {
  protected readonly store = inject(ViewStore);
  protected readonly settings = inject(SettingsStore);
  protected readonly presets = PERIOD_PRESETS;
  protected readonly formatDate = formatDate;

  /**
   * Regular symptoms (scored above 0 on enough days; rare and zero-only ones live in the settings
   * dialog), split by whether they have enough scores above 0 in the selected period (`isSparseIn`).
   * Sparse ones are offered only when the setting allows it; the current symptom always stays selectable.
   */
  protected readonly symptomGroups = computed(() => {
    const a = this.store.archive();
    const p = this.store.period();
    if (!a || !p) return { scored: [], unscored: [] };
    const o = a.symptomOverview;
    const current = this.store.symptom();
    const showAll = this.settings.showUnscoredSymptoms();
    const scored: string[] = [];
    const unscored: { name: string; detail: string }[] = [];
    for (const s of o.regular) {
      if (!isSparseIn(o, s, p.from, p.to)) scored.push(s);
      else if (showAll || s === current) {
        const { values, scored: n } = periodScores(o, s, p.from, p.to);
        const last = lastScoredDay(o, s);
        const detail = n ? `вище 0: ${n} з ${values}` : last ? `остання ${formatDate(last)}` : '';
        unscored.push({ name: s, detail });
      }
    }
    return { scored, unscored };
  });

  /** How many symptoms the selector offers; with one, it is shown as plain text. */
  protected readonly symptomCount = computed(() => this.symptomGroups().scored.length + this.symptomGroups().unscored.length);

  /** Shown when the selected symptom has too few scores above 0 in the period (none: the nearest one outside it). */
  protected readonly emptyPeriod = computed(() => {
    const a = this.store.archive();
    const p = this.store.period();
    const s = this.store.symptom();
    if (!a || !p || !s || !isSparseIn(a.symptomOverview, s, p.from, p.to)) return null;
    const { values, scored } = periodScores(a.symptomOverview, s, p.from, p.to);
    const before = scored ? null : lastScoredDay(a.symptomOverview, s, p.from);
    const after = scored || before ? null : firstScoredDayAfter(a.symptomOverview, s, p.to);
    return { symptom: s, values, scored, before, after };
  });

  /** Number of symptoms kept out of the selector, shown on the settings button. */
  protected readonly hiddenCount = computed(() => {
    const o = this.store.archive()?.symptomOverview;
    return o ? o.rare.length + o.zeroOnly.length : 0;
  });

  protected readonly shortDate = (iso: string | null) => (iso ? formatDate(iso) : '');

  /** "76 днів" */
  protected readonly periodDays = computed(() => {
    const p = this.store.period();
    return p ? DAYS.format(daysBetween(p.from, p.to) + 1) : '';
  });

  protected setPreset(id: PeriodPreset): void {
    if (id === 'custom') {
      // Start the custom range from what is visible now.
      const p = this.store.period();
      if (p) {
        this.store.customFrom.set(p.from);
        this.store.customTo.set(p.to);
      }
    }
    this.store.preset.set(id);
  }
}
