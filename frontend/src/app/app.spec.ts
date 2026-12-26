import { TestBed } from '@angular/core/testing';
import { App } from './app';
import { UiStateService } from './core/ui-state.service';

describe('App', () => {
  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [App],
    }).compileComponents();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    document.body.classList.remove('modal-active');
  });

  it('should create the app', () => {
    const fixture = TestBed.createComponent(App);
    const app = fixture.componentInstance;
    expect(app).toBeTruthy();
  });

  it('should render title', async () => {
    const fixture = TestBed.createComponent(App);
    await fixture.whenStable();
    const compiled = fixture.nativeElement as HTMLElement;
    expect(compiled.querySelector('h1')?.textContent).toContain('Kumar Aditya');
  });

  it('should render the header, every section in order, and the footer', async () => {
    const fixture = TestBed.createComponent(App);
    await fixture.whenStable();
    const compiled = fixture.nativeElement as HTMLElement;

    const hosts = Array.from(compiled.querySelectorAll('*'))
      .map((el) => el.tagName.toLowerCase())
      .filter((tag) => tag.startsWith('app-') && !tag.startsWith('app-playground-'));

    expect(hosts).toEqual([
      'app-header',
      'app-hero',
      'app-about',
      'app-tech',
      'app-playground',
      'app-projects',
      'app-experience',
      'app-certifications',
      'app-hosting',
      'app-contact',
      'app-footer',
    ]);
    expect(compiled.querySelector('main')?.children.length).toBe(9);
  });

  it('should start with a skip link to the main content', async () => {
    const fixture = TestBed.createComponent(App);
    await fixture.whenStable();
    const compiled = fixture.nativeElement as HTMLElement;

    const first = compiled.querySelector('a, button, input, [tabindex]');
    expect(first?.textContent).toBe('Skip to content');
    const target = compiled.querySelector<HTMLElement>(first!.getAttribute('href')!)!;
    expect(target.tagName).toBe('MAIN');

    // Focusable only while in use: otherwise a click on any text would focus it as well
    document.body.append(compiled);
    expect(target.hasAttribute('tabindex')).toBe(false);
    (first as HTMLElement).click();
    expect(document.activeElement).toBe(target);
    target.blur();
    expect(target.hasAttribute('tabindex')).toBe(false);
  });

  it('should never skip a heading level, on any tab', async () => {
    const fixture = TestBed.createComponent(App);
    await fixture.whenStable();
    const compiled = fixture.nativeElement as HTMLElement;
    const skipped = new Set<string>();
    const check = () => {
      let previous = 0;
      for (const heading of Array.from(compiled.querySelectorAll('h1, h2, h3, h4, h5, h6'))) {
        const level = Number(heading.tagName[1]);
        if (level > previous + 1) {
          skipped.add(`h${previous} to h${level}: ${heading.textContent?.trim()}`);
        }
        previous = level;
      }
    };

    check();
    for (const tab of Array.from(compiled.querySelectorAll<HTMLButtonElement>('.tab-btn'))) {
      tab.click();
      await fixture.whenStable();
      check();
    }
    expect([...skipped]).toEqual([]);
  });

  it('should not lock page scroll on a first visit', async () => {
    vi.stubGlobal('localStorage', { getItem: () => null, setItem: () => undefined });
    const fixture = TestBed.createComponent(App);
    await fixture.whenStable();

    expect(document.body.classList.contains('modal-active')).toBe(false);
  });

  it('should lock page scroll while the mobile menu is open', async () => {
    const fixture = TestBed.createComponent(App);
    const uiState = TestBed.inject(UiStateService);
    await fixture.whenStable();
    expect(document.body.classList.contains('modal-active')).toBe(false);

    uiState.toggleMobileMenu();
    await fixture.whenStable();
    expect(document.body.classList.contains('modal-active')).toBe(true);

    uiState.closeMobileMenu();
    await fixture.whenStable();
    expect(document.body.classList.contains('modal-active')).toBe(false);
  });

  it('should make the page behind the open mobile menu inert, and only while it is open', async () => {
    const fixture = TestBed.createComponent(App);
    const uiState = TestBed.inject(UiStateService);
    await fixture.whenStable();
    const compiled = fixture.nativeElement as HTMLElement;
    const covered = ['.skip-link', 'main', 'app-footer'].map((s) => compiled.querySelector(s)!);
    const header = compiled.querySelector('app-header')!;

    expect(covered.map((el) => el.hasAttribute('inert'))).toEqual([false, false, false]);

    uiState.toggleMobileMenu();
    await fixture.whenStable();
    expect(covered.map((el) => el.hasAttribute('inert'))).toEqual([true, true, true]);
    expect(header.hasAttribute('inert')).toBe(false);
    expect(header.closest('[inert]')).toBeNull();

    uiState.closeMobileMenu();
    await fixture.whenStable();
    expect(covered.map((el) => el.hasAttribute('inert'))).toEqual([false, false, false]);
  });

  it('should hide every decorative SVG from assistive technology and name the two diagrams', async () => {
    const fixture = TestBed.createComponent(App);
    await fixture.whenStable();
    const compiled = fixture.nativeElement as HTMLElement;
    const seen = new Set<string>();
    const unlabelled: string[] = [];

    const check = () => {
      for (const svg of Array.from(compiled.querySelectorAll('svg'))) {
        const hidden = svg.getAttribute('aria-hidden') === 'true';
        const named =
          !!svg.getAttribute('role') &&
          (svg.hasAttribute('aria-label') || svg.hasAttribute('aria-labelledby'));
        if (!hidden && !named) {
          unlabelled.push(svg.outerHTML.slice(0, 80));
        }
        if (named) {
          seen.add(svg.getAttribute('role')!);
        }
      }
    };

    // Each tab renders its own icons, so visit them all
    const tabs = Array.from(compiled.querySelectorAll<HTMLButtonElement>('.tab-btn'));
    expect(tabs.length).toBe(9);
    check();
    for (const tab of tabs) {
      tab.click();
      await fixture.whenStable();
      check();
    }

    expect(unlabelled).toEqual([]);
    expect([...seen].sort()).toEqual(['group', 'img']);
  });
});
