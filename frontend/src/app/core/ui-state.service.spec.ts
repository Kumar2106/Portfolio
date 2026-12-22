import { TestBed } from '@angular/core/testing';
import { UiStateService } from './ui-state.service';

/** jsdom has no matchMedia. Installs one and returns a way to report a width change. */
function stubMatchMedia(options: { withListener?: boolean; desktop?: boolean } = {}) {
  const listeners: Array<(event: { matches: boolean }) => void> = [];
  const queries: string[] = [];
  vi.stubGlobal('matchMedia', (media: string) => {
    queries.push(media);
    return options.withListener === false
      ? { matches: options.desktop ?? false, media }
      : {
          matches: options.desktop ?? false,
          media,
          addEventListener: (_type: string, listener: (event: { matches: boolean }) => void) =>
            listeners.push(listener),
        };
  });
  return {
    queries,
    change: (matches: boolean) => listeners.forEach((listener) => listener({ matches })),
  };
}

describe('UiStateService', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('should toggle and close the mobile menu', () => {
    const service = TestBed.inject(UiStateService);
    expect(service.mobileMenuOpen()).toBe(false);

    service.toggleMobileMenu();
    expect(service.mobileMenuOpen()).toBe(true);

    service.closeMobileMenu();
    expect(service.mobileMenuOpen()).toBe(false);
  });

  it('should close the menu when the viewport grows past the mobile breakpoint', () => {
    const media = stubMatchMedia();
    const service = TestBed.inject(UiStateService);
    expect(media.queries).toEqual(['(min-width: 769px)']);

    service.toggleMobileMenu();
    media.change(true);

    expect(service.mobileMenuOpen()).toBe(false);
  });

  it('should keep the menu open when the viewport shrinks back to mobile', () => {
    const media = stubMatchMedia();
    const service = TestBed.inject(UiStateService);

    service.toggleMobileMenu();
    media.change(false);

    expect(service.mobileMenuOpen()).toBe(true);
  });

  it('should report the mobile layout, and follow width changes', () => {
    const media = stubMatchMedia();
    const service = TestBed.inject(UiStateService);
    expect(service.compactLayout()).toBe(true);

    media.change(true);
    expect(service.compactLayout()).toBe(false);

    media.change(false);
    expect(service.compactLayout()).toBe(true);
  });

  it('should not report the mobile layout on a desktop-width window', () => {
    stubMatchMedia({ desktop: true });
    expect(TestBed.inject(UiStateService).compactLayout()).toBe(false);
  });

  it('should work when matchMedia is missing', () => {
    vi.stubGlobal('matchMedia', undefined);
    const service = TestBed.inject(UiStateService);
    expect(service.compactLayout()).toBe(false);

    service.toggleMobileMenu();
    expect(service.mobileMenuOpen()).toBe(true);
  });

  it('should work when the media query list cannot be listened to', () => {
    stubMatchMedia({ withListener: false });
    const service = TestBed.inject(UiStateService);

    service.toggleMobileMenu();
    expect(service.mobileMenuOpen()).toBe(true);
  });

  it('should work when matchMedia throws', () => {
    vi.stubGlobal('matchMedia', () => {
      throw new Error('blocked');
    });
    const service = TestBed.inject(UiStateService);

    service.toggleMobileMenu();
    expect(service.mobileMenuOpen()).toBe(true);
  });
});
