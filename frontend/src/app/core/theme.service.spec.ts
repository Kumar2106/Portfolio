import { TestBed } from '@angular/core/testing';
import { ThemeService } from './theme.service';

/** Whether the test DOM has a localStorage depends on the Node version, so each test installs its own. */
function stubStorage(initial: Record<string, string> = {}): Map<string, string> {
  const store = new Map(Object.entries(initial));
  vi.stubGlobal('localStorage', {
    getItem: (key: string) => store.get(key) ?? null,
    setItem: (key: string, value: string) => void store.set(key, value),
  });
  return store;
}

describe('ThemeService', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.useRealTimers();
    document.body.classList.remove('light-theme');
  });

  it('should apply a saved light theme and hide the prompt', () => {
    stubStorage({ 'user-theme': 'light' });
    const service = TestBed.inject(ThemeService);
    TestBed.tick();

    expect(service.theme()).toBe('light');
    expect(service.showThemePrompt()).toBe(false);
    expect(document.body.classList.contains('light-theme')).toBe(true);
  });

  it('should show the prompt when no theme is saved', () => {
    stubStorage();
    const service = TestBed.inject(ThemeService);

    expect(service.theme()).toBe('dark');
    expect(service.showThemePrompt()).toBe(true);
  });

  it('should show the prompt when the saved value is invalid', () => {
    stubStorage({ 'user-theme': 'sepia' });
    const service = TestBed.inject(ThemeService);

    expect(service.theme()).toBe('dark');
    expect(service.showThemePrompt()).toBe(true);
  });

  it('should persist the theme when toggled', () => {
    const store = stubStorage({ 'user-theme': 'dark' });
    const service = TestBed.inject(ThemeService);

    service.toggleTheme();
    expect(service.theme()).toBe('light');
    expect(store.get('user-theme')).toBe('light');

    service.toggleTheme();
    expect(service.theme()).toBe('dark');
    expect(store.get('user-theme')).toBe('dark');
  });

  it('should persist the prompt choice and close the prompt after the fade', () => {
    vi.useFakeTimers();
    const store = stubStorage();
    const service = TestBed.inject(ThemeService);

    service.selectInitialTheme('light');
    expect(service.theme()).toBe('light');
    expect(store.get('user-theme')).toBe('light');
    expect(service.themePromptClosing()).toBe(true);
    expect(service.showThemePrompt()).toBe(true);

    vi.advanceTimersByTime(400);
    expect(service.showThemePrompt()).toBe(false);
    expect(service.themePromptClosing()).toBe(false);
  });

  it('should fall back to the prompt when localStorage is missing', () => {
    vi.stubGlobal('localStorage', undefined);
    const service = TestBed.inject(ThemeService);

    expect(service.showThemePrompt()).toBe(true);
    expect(() => service.toggleTheme()).not.toThrow();
    expect(service.theme()).toBe('light');
  });

  it('should not throw when localStorage is blocked', () => {
    vi.stubGlobal('localStorage', {
      getItem: () => {
        throw new Error('blocked');
      },
      setItem: () => {
        throw new Error('blocked');
      },
    });

    const service = TestBed.inject(ThemeService);
    expect(service.showThemePrompt()).toBe(true);
    expect(() => service.toggleTheme()).not.toThrow();
    expect(service.theme()).toBe('light');
  });
});
