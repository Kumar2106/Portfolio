import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { ThemeService } from '../../core/theme.service';
import { UiStateService } from '../../core/ui-state.service';

@Component({
  selector: 'app-header',
  imports: [],
  templateUrl: './header.html',
  styleUrl: './header.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class Header {
  private readonly themeService = inject(ThemeService);
  private readonly uiState = inject(UiStateService);

  protected readonly theme = this.themeService.theme;
  protected readonly mobileMenuOpen = this.uiState.mobileMenuOpen;

  protected toggleTheme(): void {
    this.themeService.toggleTheme();
  }

  protected toggleMobileMenu(): void {
    this.uiState.toggleMobileMenu();
  }

  protected closeMobileMenu(): void {
    this.uiState.closeMobileMenu();
  }
}
