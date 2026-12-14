import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { formatDate } from '../../core';
import { PERIOD_PRESETS, PeriodPreset, ViewStore } from '../view.store';

@Component({
  selector: 'app-filters',
  templateUrl: './filters.html',
  styleUrl: './filters.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class Filters {
  protected readonly store = inject(ViewStore);
  protected readonly presets = PERIOD_PRESETS;
  protected readonly formatDate = formatDate;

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
