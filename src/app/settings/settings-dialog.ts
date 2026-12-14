import {
  ChangeDetectionStrategy,
  Component,
  computed,
  ElementRef,
  inject,
  signal,
  viewChild,
} from '@angular/core';
import { DEFAULT_SETTINGS, formatDose, normalizeDrugName, SLOT_LABELS } from '../../core';
import { ArchiveStore } from '../archive.store';
import { FileVault } from '../file-vault';
import { SettingsStore } from '../settings.store';
import { THEME_MODES, ThemeStore } from '../ui/theme.store';
import { ViewStore } from '../view.store';

const SAVED_AT = new Intl.DateTimeFormat('uk', {
  day: '2-digit',
  month: '2-digit',
  year: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
});

const toTime = (minutes: number) =>
  `${String(Math.floor(minutes / 60)).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}`;

function fromTime(value: string): number | null {
  const m = /^(\d{1,2}):(\d{2})$/.exec(value);
  return m ? Number(m[1]) * 60 + Number(m[2]) : null;
}

/** Processing settings and the saved file, in a native modal <dialog>. */
@Component({
  selector: 'app-settings-dialog',
  templateUrl: './settings-dialog.html',
  styleUrl: './settings-dialog.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SettingsDialog {
  protected readonly archive = inject(ArchiveStore);
  protected readonly vault = inject(FileVault);
  protected readonly settings = inject(SettingsStore);
  private readonly view = inject(ViewStore);
  protected readonly theme = inject(ThemeStore);
  protected readonly themeModes = THEME_MODES;
  private readonly dialog = viewChild.required<ElementRef<HTMLDialogElement>>('dialog');
  private opener: HTMLElement | null = null;

  protected readonly slotLabels = SLOT_LABELS;
  protected readonly defaults = DEFAULT_SETTINGS;
  protected readonly toTime = toTime;
  protected readonly slotError = signal<string | null>(null);
  protected readonly saveError = signal<string | null>(null);
  protected readonly confirmWipe = signal(false);

  protected readonly savedText = computed(() => {
    const s = this.vault.saved();
    return s ? `${s.name} · збережено ${SAVED_AT.format(new Date(s.savedAt))}` : null;
  });

  /** Every raw drug name in the file with its automatic and current grouping. */
  protected readonly drugNames = computed(() => {
    const names = this.view.view()?.drugs.names;
    if (!names) return [];
    return [...names.values()].map((info) => {
      const auto = normalizeDrugName(info.raw);
      return {
        raw: info.raw,
        group: info.group,
        dose: info.dose ?? '',
        auto,
        overridden: info.overridden,
      };
    });
  });

  protected readonly overrideCount = computed(
    () => Object.keys(this.settings.drugOverrides()).length,
  );
  protected readonly formatDose = formatDose;

  open(): void {
    this.opener = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    this.confirmWipe.set(false);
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

  protected async setSaving(on: boolean, input: HTMLInputElement): Promise<void> {
    this.saveError.set(null);
    const ok = await this.archive.setSaving(on);
    if (!ok) {
      input.checked = false;
      this.saveError.set('Не вдалося зберегти файл у цьому браузері.');
    }
  }

  protected setSlot(which: 'dayEnd' | 'afternoonEnd', input: HTMLInputElement): void {
    const minutes = fromTime(input.value);
    const next = { ...this.settings.slots(), [which]: minutes ?? this.settings.slots()[which] };
    if (minutes === null || next.dayEnd <= 0 || next.dayEnd >= next.afternoonEnd) {
      this.slotError.set('Межа «17:00» має бути пізніше за межу «≈12:00».');
      input.value = toTime(this.settings.slots()[which]);
      return;
    }
    this.slotError.set(null);
    this.settings.slots.set(next);
  }

  protected setDays(which: 'gapDays' | 'resumeDays', input: HTMLInputElement): void {
    const n = Math.round(Number(input.value));
    if (!Number.isFinite(n) || n < 1 || n > 365) {
      input.value = String(this.settings[which]());
      return;
    }
    this.settings[which].set(n);
  }

  protected setDrug(
    row: { raw: string; auto: { group: string; dose: string | null } },
    group: string,
    dose: string,
  ): void {
    this.settings.setDrugOverride(row.raw, group, dose, row.auto);
  }

  protected async wipe(): Promise<void> {
    await this.archive.setSaving(false);
    this.settings.reset();
    this.slotError.set(null);
    this.confirmWipe.set(false);
  }
}
