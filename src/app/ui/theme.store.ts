import { computed, DestroyRef, effect, inject, Injectable, signal } from '@angular/core';
import { SettingsStore, ThemeMode } from '../settings.store';

export const THEME_MODES: readonly { id: ThemeMode; label: string }[] = [
  { id: 'system', label: 'Як у системі' },
  { id: 'light', label: 'Світла' },
  { id: 'dark', label: 'Темна' },
];

/**
 * Light / dark theme: the user's choice from the header, or the system setting.
 * Applies it as data-theme on <html> (styles.scss), and exposes `dark` for canvas / inline colours.
 */
@Injectable({ providedIn: 'root' })
export class ThemeStore {
  private readonly settings = inject(SettingsStore);
  private readonly query = matchMedia('(prefers-color-scheme: dark)');
  private readonly systemDark = signal(this.query.matches);

  readonly mode = this.settings.theme;
  readonly dark = computed(() => {
    const m = this.mode();
    return m === 'dark' || (m === 'system' && this.systemDark());
  });

  constructor() {
    const onChange = (e: MediaQueryListEvent) => this.systemDark.set(e.matches);
    this.query.addEventListener('change', onChange);
    inject(DestroyRef).onDestroy(() => this.query.removeEventListener('change', onChange));

    effect(() => this.apply(this.mode()));
  }

  /**
   * Current value of a CSS custom property from :root, e.g. cssVar('--fg').
   * Applies the current mode first, so callers in other effects never read the previous theme.
   */
  cssVar(name: string): string {
    this.apply(this.mode());
    return getComputedStyle(document.documentElement).getPropertyValue(name).trim();
  }

  private apply(mode: ThemeMode): void {
    const root = document.documentElement;
    if (mode === 'system') root.removeAttribute('data-theme');
    else if (root.getAttribute('data-theme') !== mode) root.setAttribute('data-theme', mode);
  }
}
