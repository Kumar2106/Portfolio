import { Injectable, signal } from '@angular/core';

/** The mobile menu exists up to 768px wide (header.css); from this width up its toggle is hidden. */
const DESKTOP_QUERY = '(min-width: 769px)';

/** UI state shared between the header and the page-level scroll lock. */
@Injectable({ providedIn: 'root' })
export class UiStateService {
  readonly mobileMenuOpen = signal<boolean>(false);

  constructor() {
    this.closeMenuOnDesktopWidth();
  }

  toggleMobileMenu(): void {
    this.mobileMenuOpen.update(v => !v);
  }

  closeMobileMenu(): void {
    this.mobileMenuOpen.set(false);
  }

  /**
   * Rotating a phone or widening the window hides the menu button. Close the menu then, or the page
   * stays scroll-locked and inert with no control left to close it.
   */
  private closeMenuOnDesktopWidth(): void {
    try {
      if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
        return;
      }
      // Optional call: Safari before 14 has no addEventListener on MediaQueryList
      window.matchMedia(DESKTOP_QUERY).addEventListener?.('change', event => {
        if (event.matches) {
          this.closeMobileMenu();
        }
      });
    } catch {
      // matchMedia can throw (old browsers, tests); the menu then only closes from its button
    }
  }
}
