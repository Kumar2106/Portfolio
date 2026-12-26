import { ChangeDetectionStrategy, Component, effect, inject } from '@angular/core';
import { DOCUMENT } from '@angular/common';
import { UiStateService } from './core/ui-state.service';
import { Header } from './layout/header/header';
import { Footer } from './layout/footer/footer';
import { Hero } from './sections/hero/hero';
import { About } from './sections/about/about';
import { Tech } from './sections/tech/tech';
import { Playground } from './sections/playground/playground';
import { Projects } from './sections/projects/projects';
import { Experience } from './sections/experience/experience';
import { Certifications } from './sections/certifications/certifications';
import { Hosting } from './sections/hosting/hosting';
import { Contact } from './sections/contact/contact';

@Component({
  selector: 'app-root',
  imports: [
    Header,
    Footer,
    Hero,
    About,
    Tech,
    Playground,
    Projects,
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
  private readonly uiState = inject(UiStateService);

  protected readonly menuOpen = this.uiState.mobileMenuOpen;

  constructor() {
    // Lock page scroll while the mobile menu is open
    effect(() => {
      const active = this.uiState.mobileMenuOpen();
      const body = this.document.body;
      if (active) {
        body.classList.add('modal-active');
      } else {
        body.classList.remove('modal-active');
      }
    });
  }

  /**
   * <main> can take focus only while the skip link is using it. With a permanent tabindex, a click on
   * any text would focus <main> too, and the next Tab would jump back to the top of the page.
   */
  protected focusMain(main: HTMLElement): void {
    main.tabIndex = -1;
    main.focus();
    main.addEventListener('blur', () => main.removeAttribute('tabindex'), { once: true });
  }
}
