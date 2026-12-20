import { Injectable, effect, inject, signal } from '@angular/core';
import { DOCUMENT } from '@angular/common';

export type Theme = 'dark' | 'light';

const THEME_STORAGE_KEY = 'user-theme';
/** Matches the CSS fade-out transition of the theme prompt overlay. */
const PROMPT_CLOSE_MS = 400;

@Injectable({ providedIn: 'root' })
export class ThemeService {
  private readonly document = inject(DOCUMENT);

  readonly theme = signal<Theme>('dark');
  /** First-visit theme prompt overlay state. */
  readonly showThemePrompt = signal<boolean>(false);
  readonly themePromptClosing = signal<boolean>(false);

  constructor() {
    const savedTheme = this.readSavedTheme();
    if (savedTheme === 'light' || savedTheme === 'dark') {
      this.theme.set(savedTheme);
      this.showThemePrompt.set(false);
    } else {
      // Show the theme prompt on first visit
      this.showThemePrompt.set(true);
    }

    // Sync the theme signal to the body class
    effect(() => {
      const body = this.document.body;
      if (this.theme() === 'light') {
        body.classList.add('light-theme');
      } else {
        body.classList.remove('light-theme');
      }
    });
  }

  /** Switch between dark and light, and persist the choice. */
  toggleTheme(): void {
    const nextTheme: Theme = this.theme() === 'dark' ? 'light' : 'dark';
    this.theme.set(nextTheme);
    this.saveTheme(nextTheme);
  }

  /** Apply the choice made in the first-visit prompt, then fade the prompt out. */
  selectInitialTheme(selected: Theme): void {
    this.theme.set(selected);
    this.saveTheme(selected);

    this.themePromptClosing.set(true);
    setTimeout(() => {
      this.showThemePrompt.set(false);
      this.themePromptClosing.set(false);
    }, PROMPT_CLOSE_MS);
  }

  private readSavedTheme(): string | null {
    try {
      if (typeof window !== 'undefined' && window.localStorage && typeof window.localStorage.getItem === 'function') {
        return window.localStorage.getItem(THEME_STORAGE_KEY);
      }
    } catch {
      // Storage can be blocked (private mode, tests); fall back to the prompt
    }
    return null;
  }

  private saveTheme(theme: Theme): void {
    try {
      if (typeof window !== 'undefined' && window.localStorage && typeof window.localStorage.setItem === 'function') {
        window.localStorage.setItem(THEME_STORAGE_KEY, theme);
      }
    } catch {
      // Storage can be blocked (private mode, tests); the choice just isn't remembered
    }
  }
}
