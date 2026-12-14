import { computed, effect, Injectable, signal } from '@angular/core';
import { DEFAULT_SETTINGS, DrugOverrides, Keyword, ProcessingSettings, SlotBounds } from '../core';

const STORAGE_KEY = 'symptom-table.settings.v1';

/** Settings only (never medical data). Saved to localStorage only with explicit consent. */
interface StoredSettings {
  readonly v: 1;
  readonly keywords: readonly Keyword[];
  readonly theme?: ThemeMode;
  readonly showUnscoredSymptoms?: boolean;
  readonly slots?: SlotBounds;
  readonly gapDays?: number;
  readonly resumeDays?: number;
  readonly drugOverrides?: DrugOverrides;
}

/** "system" follows the device setting. */
export type ThemeMode = 'system' | 'light' | 'dark';

/** Keyword colours; red is reserved for the default "мігрень". None clash with slot colours. */
export const KEYWORD_PALETTE: readonly { color: string; name: string }[] = [
  { color: '#d93025', name: 'червоний' },
  { color: '#1e5fbf', name: 'синій' },
  { color: '#e37400', name: 'помаранчевий' },
  { color: '#2e7d32', name: 'зелений' },
  { color: '#5f6368', name: 'сірий' },
  { color: '#8d5a3b', name: 'коричневий' },
];

function validSlots(s: SlotBounds | undefined): SlotBounds | null {
  if (!s || !Number.isInteger(s.dayEnd) || !Number.isInteger(s.afternoonEnd)) return null;
  return s.dayEnd > 0 && s.dayEnd < s.afternoonEnd && s.afternoonEnd < 24 * 60 ? s : null;
}

function validDays(n: number | undefined): number | null {
  return Number.isInteger(n) && n! >= 1 && n! <= 365 ? n! : null;
}

function readStored(): StoredSettings | null {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const s = JSON.parse(raw) as StoredSettings;
    return s && s.v === 1 && Array.isArray(s.keywords) ? s : null;
  } catch {
    return null;
  }
}

@Injectable({ providedIn: 'root' })
export class SettingsStore {
  private readonly stored = readStored();

  /** Consent to keep settings on this device. */
  readonly remember = signal(this.stored !== null);
  readonly keywords = signal<readonly Keyword[]>(this.stored?.keywords ?? DEFAULT_SETTINGS.keywords);
  readonly theme = signal<ThemeMode>(this.stored?.theme ?? 'system');
  /** Offer symptoms without scores above 0 in the period (as a separate group of the selector). */
  readonly showUnscoredSymptoms = signal(this.stored?.showUnscoredSymptoms ?? false);
  /** Slot boundaries, minutes from midnight. */
  readonly slots = signal<SlotBounds>(validSlots(this.stored?.slots) ?? DEFAULT_SETTINGS.slots);
  /** Max days between intake days within one course. */
  readonly gapDays = signal(validDays(this.stored?.gapDays) ?? DEFAULT_SETTINGS.gapDays);
  /** A new course at most this many days after the previous one is "resumed", later "restarted". */
  readonly resumeDays = signal(validDays(this.stored?.resumeDays) ?? DEFAULT_SETTINGS.resumeDays);
  /** Manual grouping of drug names (raw name -> group, dose). */
  readonly drugOverrides = signal<DrugOverrides>(this.stored?.drugOverrides ?? {});

  /** Everything the core needs to build the view. */
  readonly processing = computed<ProcessingSettings>(() => ({
    ...DEFAULT_SETTINGS,
    slots: this.slots(),
    gapDays: this.gapDays(),
    resumeDays: this.resumeDays(),
    drugOverrides: this.drugOverrides(),
    keywords: this.keywords(),
  }));

  constructor() {
    effect(() => {
      const keywords = this.keywords();
      const stored: StoredSettings = {
        v: 1,
        keywords,
        theme: this.theme(),
        showUnscoredSymptoms: this.showUnscoredSymptoms(),
        slots: this.slots(),
        gapDays: this.gapDays(),
        resumeDays: this.resumeDays(),
        drugOverrides: this.drugOverrides(),
      };
      try {
        if (this.remember()) localStorage.setItem(STORAGE_KEY, JSON.stringify(stored));
        else localStorage.removeItem(STORAGE_KEY);
      } catch {
        // Storage may be unavailable (private mode); settings then live in memory only.
      }
    });
  }

  addKeyword(label: string, color: string): void {
    const text = label.replace(/\s+/g, ' ').trim();
    if (!text) return;
    if (this.keywords().some((k) => k.label.toLowerCase() === text.toLowerCase())) return;
    const id = `k${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
    this.keywords.update((list) => [...list, { id, label: text, color }]);
  }

  /** Rename and recolour a word. Returns an error message for the user, or null on success. */
  updateKeyword(id: string, label: string, color: string): string | null {
    const text = label.replace(/\s+/g, ' ').trim();
    if (!text) return 'Назва не може бути порожньою.';
    if (this.keywords().some((k) => k.id !== id && k.label.toLowerCase() === text.toLowerCase())) {
      return 'Таке слово вже є.';
    }
    this.keywords.update((list) => list.map((k) => (k.id === id ? { ...k, label: text, color } : k)));
    return null;
  }

  removeKeyword(id: string): void {
    this.keywords.update((list) => list.filter((k) => k.id !== id));
  }

  /** Forget everything stored and go back to defaults. */
  reset(): void {
    this.remember.set(false);
    this.keywords.set(DEFAULT_SETTINGS.keywords);
    this.theme.set('system');
    this.showUnscoredSymptoms.set(false);
    this.slots.set(DEFAULT_SETTINGS.slots);
    this.gapDays.set(DEFAULT_SETTINGS.gapDays);
    this.resumeDays.set(DEFAULT_SETTINGS.resumeDays);
    this.drugOverrides.set({});
  }

  /** Set the group (and dose) of a raw drug name; equal to the automatic result means "no override". */
  setDrugOverride(raw: string, group: string, dose: string | null, auto: { group: string; dose: string | null }): void {
    const g = group.replace(/\s+/g, ' ').trim() || auto.group;
    const d = (dose ?? '').replace(/\D+/g, '') || null;
    this.drugOverrides.update((all) => {
      const next = { ...all };
      if (g === auto.group && d === auto.dose) delete next[raw];
      else next[raw] = { group: g, dose: d };
      return next;
    });
  }

  clearDrugOverride(raw: string): void {
    this.drugOverrides.update((all) => {
      const next = { ...all };
      delete next[raw];
      return next;
    });
  }

  nextFreeColor(): string {
    const used = new Set(this.keywords().map((k) => k.color));
    return (KEYWORD_PALETTE.find((p) => !used.has(p.color)) ?? KEYWORD_PALETTE[1]!).color;
  }
}
