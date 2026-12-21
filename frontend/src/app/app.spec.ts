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
      .map(el => el.tagName.toLowerCase())
      .filter(tag => tag.startsWith('app-') && !tag.startsWith('app-playground-'));

    expect(hosts).toEqual([
      'app-header',
      'app-hero',
      'app-about',
      'app-tech',
      'app-playground',
      'app-experience',
      'app-certifications',
      'app-hosting',
      'app-contact',
      'app-footer',
    ]);
    expect(compiled.querySelector('main')?.children.length).toBe(8);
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
    const covered = [compiled.querySelector('main')!, compiled.querySelector('app-footer')!];
    const header = compiled.querySelector('app-header')!;

    expect(covered.map(el => el.hasAttribute('inert'))).toEqual([false, false]);

    uiState.toggleMobileMenu();
    await fixture.whenStable();
    expect(covered.map(el => el.hasAttribute('inert'))).toEqual([true, true]);
    expect(header.hasAttribute('inert')).toBe(false);
    expect(header.closest('[inert]')).toBeNull();

    uiState.closeMobileMenu();
    await fixture.whenStable();
    expect(covered.map(el => el.hasAttribute('inert'))).toEqual([false, false]);
  });
});
