import { TestBed } from '@angular/core/testing';
import { Header } from './header';
import { UiStateService } from '../../core/ui-state.service';

describe('Header', () => {
  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [Header],
    }).compileComponents();
  });

  it('should toggle mobile menu open/closed', () => {
    const fixture = TestBed.createComponent(Header);
    const header = fixture.componentInstance;

    // Default state
    expect(header['mobileMenuOpen']()).toBeFalsy();

    // Toggle menu
    header['toggleMobileMenu']();
    expect(header['mobileMenuOpen']()).toBeTruthy();

    // Close menu
    header['closeMobileMenu']();
    expect(header['mobileMenuOpen']()).toBeFalsy();
  });

  it('should switch and save the theme when the theme button is clicked', async () => {
    const store = new Map<string, string>();
    vi.stubGlobal('localStorage', {
      getItem: (key: string) => store.get(key) ?? null,
      setItem: (key: string, value: string) => void store.set(key, value),
    });
    vi.stubGlobal('matchMedia', () => ({ matches: false }));
    const root = document.documentElement;

    try {
      const fixture = TestBed.createComponent(Header);
      await fixture.whenStable();
      const button = (fixture.nativeElement as HTMLElement).querySelector<HTMLButtonElement>(
        '.theme-toggle',
      );
      expect(button).not.toBeNull();
      expect(root.classList.contains('light-theme')).toBe(false);

      button!.click();
      await fixture.whenStable();
      expect(root.classList.contains('light-theme')).toBe(true);
      expect(store.get('user-theme')).toBe('light');

      button!.click();
      await fixture.whenStable();
      expect(root.classList.contains('light-theme')).toBe(false);
      expect(store.get('user-theme')).toBe('dark');
    } finally {
      vi.unstubAllGlobals();
      root.classList.remove('light-theme');
    }
  });

  describe('mobile menu disclosure', () => {
    async function setup() {
      const fixture = TestBed.createComponent(Header);
      document.body.appendChild(fixture.nativeElement);
      await fixture.whenStable();
      const el = fixture.nativeElement as HTMLElement;
      const toggle = el.querySelector<HTMLButtonElement>('.mobile-menu-toggle')!;
      const nav = el.querySelector<HTMLElement>('nav')!;
      // jsdom's window is always 1024px wide, where header.css hides this button, and a hidden button
      // cannot take focus. Show it as the mobile layout does.
      toggle.style.display = 'flex';
      return { fixture, el, toggle, nav, uiState: TestBed.inject(UiStateService) };
    }

    afterEach(() => {
      vi.unstubAllGlobals();
      document.querySelectorAll('app-header, [ng-version]').forEach((node) => node.remove());
    });

    it('should tie the button to the nav it opens and report the open state', async () => {
      const { fixture, toggle, nav } = await setup();

      expect(toggle.getAttribute('aria-controls')).toBe(nav.id);
      expect(nav.id).toBeTruthy();
      expect(toggle.getAttribute('aria-expanded')).toBe('false');
      expect(nav.classList.contains('mobile-open')).toBe(false);

      toggle.click();
      await fixture.whenStable();
      expect(toggle.getAttribute('aria-expanded')).toBe('true');
      expect(nav.classList.contains('mobile-open')).toBe(true);
    });

    it('should not present the menu as a dialog and should keep the nav landmark', async () => {
      const { el, nav } = await setup();

      expect(nav.tagName).toBe('NAV');
      expect(el.querySelector('[role="dialog"], [aria-modal]')).toBeNull();
    });

    it('should put the menu button before the nav so Tab moves from the button into the links', async () => {
      const { toggle, nav } = await setup();

      expect(toggle.compareDocumentPosition(nav) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    });

    it('should close on Escape and return focus to the menu button', async () => {
      const { fixture, toggle, nav, uiState } = await setup();
      toggle.click();
      await fixture.whenStable();
      const link = nav.querySelector<HTMLAnchorElement>('a')!;
      link.focus();
      expect(document.activeElement).toBe(link);

      link.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
      await fixture.whenStable();

      expect(uiState.mobileMenuOpen()).toBe(false);
      expect(toggle.getAttribute('aria-expanded')).toBe('false');
      expect(document.activeElement).toBe(toggle);
    });

    it('should close on Escape when focus is outside the header', async () => {
      const { fixture, toggle, uiState } = await setup();
      toggle.click();
      await fixture.whenStable();
      toggle.blur();

      document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
      await fixture.whenStable();

      expect(uiState.mobileMenuOpen()).toBe(false);
      expect(document.activeElement).toBe(toggle);
    });

    it('should leave focus alone on Escape while the menu is closed', async () => {
      const { fixture, el } = await setup();
      const themeButton = el.querySelector<HTMLButtonElement>('.theme-toggle')!;
      themeButton.focus();

      themeButton.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
      await fixture.whenStable();

      expect(document.activeElement).toBe(themeButton);
    });

    it('should close when a nav link is used', async () => {
      const { fixture, toggle, nav, uiState } = await setup();
      toggle.click();
      await fixture.whenStable();

      const link = nav.querySelector<HTMLAnchorElement>('a')!;
      link.addEventListener('click', (event) => event.preventDefault());
      link.click();
      await fixture.whenStable();

      expect(uiState.mobileMenuOpen()).toBe(false);
    });

    it('should make the closed drawer inert at once on mobile, so a link cannot take focus while it fades out', async () => {
      vi.stubGlobal('matchMedia', () => ({ matches: false, addEventListener: () => undefined }));
      const { fixture, toggle, nav } = await setup();
      expect(nav.hasAttribute('inert')).toBe(true);

      toggle.click();
      await fixture.whenStable();
      expect(nav.hasAttribute('inert')).toBe(false);

      toggle.click();
      await fixture.whenStable();
      expect(nav.hasAttribute('inert')).toBe(true);
      vi.unstubAllGlobals();
    });

    it('should never make the nav inert on a desktop-width window', async () => {
      vi.stubGlobal('matchMedia', () => ({ matches: true, addEventListener: () => undefined }));
      const { nav } = await setup();
      expect(nav.hasAttribute('inert')).toBe(false);
      vi.unstubAllGlobals();
    });

    it('should hide the button icons from assistive technology', async () => {
      const { fixture, el, toggle } = await setup();
      const icons = () => Array.from(el.querySelectorAll('button svg'));

      expect(icons().length).toBe(2);
      expect(icons().every((svg) => svg.getAttribute('aria-hidden') === 'true')).toBe(true);

      toggle.click();
      await fixture.whenStable();
      expect(icons().every((svg) => svg.getAttribute('aria-hidden') === 'true')).toBe(true);
    });
  });
});
