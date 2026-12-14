import { ChangeDetectionStrategy, Component, computed, ElementRef, inject, viewChild } from '@angular/core';
import { formatDate, formatNumber, REGULAR_SYMPTOM_MIN_DAYS, SPARSE_MIN_SCORES, SPARSE_MIN_SHARE } from '../../core';
import { ArchiveStore } from '../archive.store';
import { SettingsStore } from '../settings.store';

const DAYS = new Intl.NumberFormat('uk', { style: 'unit', unit: 'day', unitDisplay: 'long' });

/**
 * Symptom selector settings in a native modal <dialog>: whether to offer symptoms without scores in
 * the period, plus what is left out of the selector (rare symptoms with their rows, zero-only ones).
 */
@Component({
  selector: 'app-symptom-settings',
  templateUrl: './symptom-settings.html',
  styleUrl: './symptom-settings.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SymptomSettings {
  private readonly store = inject(ArchiveStore);
  protected readonly settings = inject(SettingsStore);
  private readonly dialog = viewChild.required<ElementRef<HTMLDialogElement>>('dialog');
  private opener: HTMLElement | null = null;
  protected readonly minDays = REGULAR_SYMPTOM_MIN_DAYS;
  protected readonly minScores = SPARSE_MIN_SCORES;
  protected readonly minShare = Math.round(SPARSE_MIN_SHARE * 100);
  protected readonly days = (n: number) => DAYS.format(n);

  protected readonly overview = computed(() => this.store.archive()?.symptomOverview ?? null);
  protected readonly rows = computed(() =>
    (this.overview()?.rareRecords ?? []).map((r) => ({
      date: formatDate(r.date),
      time: r.time,
      name: r.name,
      value: r.value === null ? '—' : formatNumber(r.value),
      note: r.note,
    })),
  );

  open(): void {
    this.opener = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    this.dialog().nativeElement.showModal();
  }

  close(): void {
    this.dialog().nativeElement.close();
  }

  protected onClose(): void {
    this.opener?.focus();
    this.opener = null;
  }

  protected onBackdrop(event: MouseEvent): void {
    if (event.target === this.dialog().nativeElement) this.close();
  }
}
