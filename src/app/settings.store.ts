import { effect, Injectable, signal } from '@angular/core';
import { DEFAULT_SETTINGS, Keyword } from '../core';

const STORAGE_KEY = 'symptom-table.settings.v1';

/** Settings only (never medical data). Saved to localStorage only with explicit consent. */
interface StoredSettings {
  readonly v: 1;
  readonly keywords: readonly Keyword[];
  readonly theme?: ThemeMode;
  readonly showUnscoredSymptoms?: boolean;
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

  constructor() {
    effect(() => {
      const keywords = this.keywords();
      const theme = this.theme();
      const showUnscoredSymptoms = this.showUnscoredSymptoms();
      try {
        if (this.remember()) {
          const stored: StoredSettings = { v: 1, keywords, theme, showUnscoredSymptoms };
          localStorage.setItem(STORAGE_KEY, JSON.stringify(stored));
        }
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
  }

  nextFreeColor(): string {
    const used = new Set(this.keywords().map((k) => k.color));
    return (KEYWORD_PALETTE.find((p) => !used.has(p.color)) ?? KEYWORD_PALETTE[1]!).color;
  }
}
