import { ChangeDetectionStrategy, Component, effect, inject } from '@angular/core';
import { DOCUMENT } from '@angular/common';
import { ThemeService } from './core/theme.service';
import { UiStateService } from './core/ui-state.service';
import { Header } from './layout/header/header';
import { Footer } from './layout/footer/footer';
import { ThemePrompt } from './layout/theme-prompt/theme-prompt';
import { Hero } from './sections/hero/hero';
import { About } from './sections/about/about';
import { Tech } from './sections/tech/tech';
import { Playground } from './sections/playground/playground';
import { Experience } from './sections/experience/experience';
import { Certifications } from './sections/certifications/certifications';
import { Hosting } from './sections/hosting/hosting';
import { Contact } from './sections/contact/contact';

@Component({
  selector: 'app-root',
  imports: [
    Header,
    Footer,
    ThemePrompt,
    Hero,
    About,
    Tech,
    Playground,
    Experience,
    Certifications,
    Hosting,
    Contact,
  ],
  templateUrl: './app.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class App {
  private readonly document = inject(DOCUMENT);
  private readonly themeService = inject(ThemeService);
  private readonly uiState = inject(UiStateService);

  constructor() {
    // Lock page scroll while the theme prompt or the mobile menu is open
    effect(() => {
      const active = this.themeService.showThemePrompt() || this.uiState.mobileMenuOpen();
      const body = this.document.body;
      if (active) {
        body.classList.add('modal-active');
      } else {
        body.classList.remove('modal-active');
      }
    });
  }
}
