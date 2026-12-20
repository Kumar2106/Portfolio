import { Injectable, signal } from '@angular/core';

/** UI state shared between the header and the page-level scroll lock. */
@Injectable({ providedIn: 'root' })
export class UiStateService {
  readonly mobileMenuOpen = signal<boolean>(false);

  toggleMobileMenu(): void {
    this.mobileMenuOpen.update(v => !v);
  }

  closeMobileMenu(): void {
    this.mobileMenuOpen.set(false);
  }
}
