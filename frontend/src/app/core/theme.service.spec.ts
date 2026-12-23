import { TestBed } from '@angular/core/testing';
import { ThemeService } from './theme.service';
// @ts-expect-error The builder inlines the file as text; TypeScript has no type for it
import indexHtml from '../../index.html' with { loader: 'text' };

/** Whether the test DOM has a localStorage depends on the Node version, so each test installs its own. */
function stubStorage(initial: Record<string, string> = {}): Map<string, string> {
  const store = new Map(Object.entries(initial));
  vi.stubGlobal('localStorage', {
    getItem: (key: string) => store.get(key) ?? null,
    setItem: (key: string, value: string) => void store.set(key, value),
  });
  return store;
}

/** jsdom has no matchMedia. Installs one for the OS colour scheme and returns a way to change it live. */
function stubSystemTheme(initial: 'light' | 'dark'): { change(next: 'light' | 'dark'): void } {
  const listeners = new Set<(event: { matches: boolean }) => void>();
  const query = {
    matches: initial === 'light',
    addEventListener: (_type: string, listener: (event: { matches: boolean }) => void) =>
      void listeners.add(listener),
  };
  vi.stubGlobal('matchMedia', (media: string) => {
    expect(media).toBe('(prefers-color-scheme: light)');
    return query;
  });
  return {
    change(next) {
      query.matches = next === 'light';
      listeners.forEach((listener) => listener({ matches: query.matches }));
    },
  };
}

describe('ThemeService', () => {
  const root = document.documentElement;

  afterEach(() => {
    vi.unstubAllGlobals();
    root.classList.remove('light-theme');
  });

  it('should apply a saved light theme, whatever the OS prefers', () => {
    stubStorage({ 'user-theme': 'light' });
    stubSystemTheme('dark');
    const service = TestBed.inject(ThemeService);
    TestBed.tick();

    expect(service.theme()).toBe('light');
    expect(root.classList.contains('light-theme')).toBe(true);
    expect(document.body.classList.contains('light-theme')).toBe(false);
  });

  it('should apply a saved dark theme, whatever the OS prefers', () => {
    stubStorage({ 'user-theme': 'dark' });
    const system = stubSystemTheme('light');
    // As if the inline script in index.html had got it wrong: the service corrects the class
    root.classList.add('light-theme');
    const service = TestBed.inject(ThemeService);
    TestBed.tick();

    expect(service.theme()).toBe('dark');
    expect(root.classList.contains('light-theme')).toBe(false);

    system.change('dark');
    system.change('light');
    expect(service.theme()).toBe('dark');
  });

  it('should follow a light OS preference when no theme is saved, without saving it', () => {
    const store = stubStorage();
    stubSystemTheme('light');
    const service = TestBed.inject(ThemeService);
    TestBed.tick();

    expect(service.theme()).toBe('light');
    expect(root.classList.contains('light-theme')).toBe(true);
    expect(store.has('user-theme')).toBe(false);
  });

  it('should follow a dark OS preference when no theme is saved', () => {
    stubStorage();
    stubSystemTheme('dark');
    const service = TestBed.inject(ThemeService);
    TestBed.tick();

    expect(service.theme()).toBe('dark');
    expect(root.classList.contains('light-theme')).toBe(false);
  });

  it('should follow the OS preference when the saved value is invalid', () => {
    stubStorage({ 'user-theme': 'sepia' });
    stubSystemTheme('light');
    const service = TestBed.inject(ThemeService);

    expect(service.theme()).toBe('light');
  });

  it('should follow live OS changes until the visitor toggles', () => {
    const store = stubStorage();
    const system = stubSystemTheme('dark');
    const service = TestBed.inject(ThemeService);

    system.change('light');
    TestBed.tick();
    expect(service.theme()).toBe('light');
    expect(root.classList.contains('light-theme')).toBe(true);
    expect(store.has('user-theme')).toBe(false);

    service.toggleTheme();
    expect(service.theme()).toBe('dark');
    expect(store.get('user-theme')).toBe('dark');

    system.change('dark');
    system.change('light');
    expect(service.theme()).toBe('dark');
  });

  it('should persist the theme when toggled', () => {
    const store = stubStorage({ 'user-theme': 'dark' });
    stubSystemTheme('dark');
    const service = TestBed.inject(ThemeService);

    service.toggleTheme();
    expect(service.theme()).toBe('light');
    expect(store.get('user-theme')).toBe('light');

    service.toggleTheme();
    expect(service.theme()).toBe('dark');
    expect(store.get('user-theme')).toBe('dark');
  });

  it('should default to dark when matchMedia is missing', () => {
    stubStorage();
    vi.stubGlobal('matchMedia', undefined);
    const service = TestBed.inject(ThemeService);

    expect(service.theme()).toBe('dark');
    expect(() => service.toggleTheme()).not.toThrow();
    expect(service.theme()).toBe('light');
  });

  it('should use the OS preference even when the media query cannot be listened to', () => {
    stubStorage();
    // Safari before 14: MediaQueryList has no addEventListener
    vi.stubGlobal('matchMedia', () => ({ matches: true }));

    const service = TestBed.inject(ThemeService);
    TestBed.tick();

    expect(service.theme()).toBe('light');
    expect(root.classList.contains('light-theme')).toBe(true);
  });

  it('should default to dark when matchMedia throws', () => {
    stubStorage();
    vi.stubGlobal('matchMedia', () => {
      throw new Error('unsupported');
    });
    const service = TestBed.inject(ThemeService);

    expect(service.theme()).toBe('dark');
  });

  it('should follow the OS preference when localStorage is missing', () => {
    vi.stubGlobal('localStorage', undefined);
    stubSystemTheme('light');
    const service = TestBed.inject(ThemeService);

    expect(service.theme()).toBe('light');
    expect(() => service.toggleTheme()).not.toThrow();
    expect(service.theme()).toBe('dark');
  });

  it('should follow the OS preference and keep an unsaved toggle when localStorage is blocked', () => {
    vi.stubGlobal('localStorage', {
      getItem: () => {
        throw new Error('blocked');
      },
      setItem: () => {
        throw new Error('blocked');
      },
    });
    const system = stubSystemTheme('light');

    const service = TestBed.inject(ThemeService);
    expect(service.theme()).toBe('light');
    expect(() => service.toggleTheme()).not.toThrow();
    expect(service.theme()).toBe('dark');

    // The toggle still counts as the visitor's choice for this session
    system.change('dark');
    system.change('light');
    expect(service.theme()).toBe('dark');
  });
  describe('pre-paint script in index.html', () => {
    const doc = new DOMParser().parseFromString(indexHtml as string, 'text/html');
    // Executable ones: a JSON-LD block is data the browser never runs.
    const inlineScripts = Array.from(
      doc.querySelectorAll('script:not([src]):not([type="application/ld+json"])'),
    );
    const script = inlineScripts[0]?.textContent ?? '';

    it('should be the only inline script and sit in <head> above every stylesheet', () => {
      expect(inlineScripts.length).toBe(1);
      expect(inlineScripts[0].parentElement?.tagName).toBe('HEAD');
      const sheets = Array.from(doc.querySelectorAll('link[rel="stylesheet"], style'));
      // The build adds the app stylesheet at the end of <head>; any written here must follow too
      expect(
        sheets.every(
          (s) => s.compareDocumentPosition(inlineScripts[0]) & Node.DOCUMENT_POSITION_PRECEDING,
        ),
      ).toBe(true);
    });

    it.each([
      { saved: 'light', os: 'dark' },
      { saved: 'dark', os: 'light' },
      { saved: 'sepia', os: 'light' },
      { saved: undefined, os: 'light' },
      { saved: undefined, os: 'dark' },
      { saved: 'blocked', os: 'light' },
      { saved: 'light', os: undefined },
      { saved: undefined, os: undefined },
      { saved: undefined, os: 'throws' },
    ])('should pick the same theme as the service (saved: $saved, OS: $os)', ({ saved, os }) => {
      if (saved === 'blocked') {
        vi.stubGlobal('localStorage', {
          getItem: () => {
            throw new Error('blocked');
          },
        });
      } else {
        stubStorage(saved ? { 'user-theme': saved } : {});
      }
      if (os === 'light' || os === 'dark') {
        stubSystemTheme(os);
      } else {
        vi.stubGlobal(
          'matchMedia',
          os === 'throws'
            ? () => {
                throw new Error('x');
              }
            : undefined,
        );
      }
      expect(script.length).toBeGreaterThan(0);
      expect(() => new Function(script)()).not.toThrow();
      const scriptTheme = root.classList.contains('light-theme') ? 'light' : 'dark';
      expect(scriptTheme).toBe(TestBed.inject(ThemeService).theme());
    });
  });
});
