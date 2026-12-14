import { DestroyRef, inject, Injectable, signal } from '@angular/core';

/** Follows the system light / dark setting (no manual switch yet). */
@Injectable({ providedIn: 'root' })
export class ThemeStore {
  private readonly query = matchMedia('(prefers-color-scheme: dark)');
  readonly dark = signal(this.query.matches);

  constructor() {
    const onChange = (e: MediaQueryListEvent) => this.dark.set(e.matches);
    this.query.addEventListener('change', onChange);
    inject(DestroyRef).onDestroy(() => this.query.removeEventListener('change', onChange));
  }

  /** Current value of a CSS custom property from :root, e.g. cssVar('--fg'). */
  cssVar(name: string): string {
    return getComputedStyle(document.documentElement).getPropertyValue(name).trim();
  }
}
