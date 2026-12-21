import { TestBed } from '@angular/core/testing';
import { Header } from './header';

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
      const button = (fixture.nativeElement as HTMLElement).querySelector<HTMLButtonElement>('.theme-toggle');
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
});
