import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { Theme, ThemeService } from '../../core/theme.service';

@Component({
  selector: 'app-theme-prompt',
  imports: [],
  templateUrl: './theme-prompt.html',
  styleUrl: './theme-prompt.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ThemePrompt {
  private readonly themeService = inject(ThemeService);

  protected readonly showThemePrompt = this.themeService.showThemePrompt;
  protected readonly themePromptClosing = this.themeService.themePromptClosing;

  protected selectInitialTheme(selected: Theme): void {
    this.themeService.selectInitialTheme(selected);
  }
}
