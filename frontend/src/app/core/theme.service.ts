import { Injectable, effect, inject, signal } from '@angular/core';
import { DOCUMENT } from '@angular/common';

export type Theme = 'dark' | 'light';

const THEME_STORAGE_KEY = 'user-theme';
const LIGHT_SCHEME_QUERY = '(prefers-color-scheme: light)';

/**
 * The theme is the saved choice if there is one, otherwise the OS preference (dark when that is unknown).
 * Only the header toggle saves a choice. The inline script in index.html applies the same rule before
 * first paint; keep the two in step. The service is created because Header injects it.
 */
@Injectable({ providedIn: 'root' })
export class ThemeService {
  private readonly document = inject(DOCUMENT);

  readonly theme = signal<Theme>('dark');
  /** True once the visitor has picked a theme (saved earlier, or toggled in this session). */
  private hasExplicitChoice = false;

  constructor() {
    const savedTheme = this.readSavedTheme();
    if (savedTheme === 'light' || savedTheme === 'dark') {
      this.theme.set(savedTheme);
      this.hasExplicitChoice = true;
    } else {
      this.followSystemTheme();
    }

    // Sync the theme signal to the class on <html>
    effect(() => {
      this.document.documentElement.classList.toggle('light-theme', this.theme() === 'light');
    });
  }

  /** Switch between dark and light, and persist the choice. */
  toggleTheme(): void {
    const nextTheme: Theme = this.theme() === 'dark' ? 'light' : 'dark';
    this.hasExplicitChoice = true;
    this.theme.set(nextTheme);
    this.saveTheme(nextTheme);
  }

  /** Use the OS preference now, and keep following it until the visitor picks a theme. */
  private followSystemTheme(): void {
    try {
      if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
        return;
      }
      const query = window.matchMedia(LIGHT_SCHEME_QUERY);
      this.theme.set(query.matches ? 'light' : 'dark');
      // Optional call: Safari before 14 has no addEventListener on MediaQueryList
      query.addEventListener?.('change', (event) => {
        if (!this.hasExplicitChoice) {
          this.theme.set(event.matches ? 'light' : 'dark');
        }
      });
    } catch {
      // matchMedia can throw (old browsers, tests); stay on the dark default
    }
  }

  private readSavedTheme(): string | null {
    try {
      if (
        typeof window !== 'undefined' &&
        window.localStorage &&
        typeof window.localStorage.getItem === 'function'
      ) {
        return window.localStorage.getItem(THEME_STORAGE_KEY);
      }
    } catch {
      // Storage can be blocked (private mode, tests); fall back to the OS preference
    }
    return null;
  }

  private saveTheme(theme: Theme): void {
    try {
      if (
        typeof window !== 'undefined' &&
        window.localStorage &&
        typeof window.localStorage.setItem === 'function'
      ) {
        window.localStorage.setItem(THEME_STORAGE_KEY, theme);
      }
    } catch {
      // Storage can be blocked (private mode, tests); the choice just isn't remembered
    }
  }
}
