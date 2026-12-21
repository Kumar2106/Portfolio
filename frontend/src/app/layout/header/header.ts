import { ChangeDetectionStrategy, Component, ElementRef, inject } from '@angular/core';
import { ThemeService } from '../../core/theme.service';
import { UiStateService } from '../../core/ui-state.service';

@Component({
  selector: 'app-header',
  imports: [],
  templateUrl: './header.html',
  styleUrl: './header.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { '(document:keydown.escape)': 'closeMenuOnEscape()' },
})
export class Header {
  private readonly themeService = inject(ThemeService);
  private readonly uiState = inject(UiStateService);

  protected readonly theme = this.themeService.theme;
  protected readonly mobileMenuOpen = this.uiState.mobileMenuOpen;
  private readonly host: ElementRef<HTMLElement> = inject(ElementRef);

  protected toggleTheme(): void {
    this.themeService.toggleTheme();
  }

  protected toggleMobileMenu(): void {
    this.uiState.toggleMobileMenu();
  }

  protected closeMobileMenu(): void {
    this.uiState.closeMobileMenu();
  }

  /** Escape closes the menu from anywhere and puts focus back on the button that opened it. */
  protected closeMenuOnEscape(): void {
    if (!this.mobileMenuOpen()) {
      return;
    }
    this.uiState.closeMobileMenu();
    this.host.nativeElement.querySelector<HTMLButtonElement>('.mobile-menu-toggle')?.focus();
  }
}
