import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { daysBetween, formatDate } from '../../core';
import { MarkersDialog } from '../markers/markers';
import { SettingsStore } from '../settings.store';
import { PERIOD_PRESETS, PeriodPreset, ViewStore } from '../view.store';

const DAYS = new Intl.NumberFormat('uk', { style: 'unit', unit: 'day', unitDisplay: 'long' });

@Component({
  selector: 'app-filters',
  imports: [MarkersDialog],
  templateUrl: './filters.html',
  styleUrl: './filters.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class Filters {
  protected readonly store = inject(ViewStore);
  protected readonly settings = inject(SettingsStore);
  protected readonly presets = PERIOD_PRESETS;
  protected readonly formatDate = formatDate;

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
