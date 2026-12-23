import { TestBed } from '@angular/core/testing';
import { Contact } from './contact';

describe('Contact', () => {
  // No test may reach the real API, whatever configuration it runs under.
  beforeEach(async () => {
    vi.spyOn(globalThis, 'fetch').mockImplementation(async () => new Response('{}'));
    await TestBed.configureTestingModule({
      imports: [Contact],
    }).compileComponents();
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  // Tests run with the development environment, so a test can never email anyone.
  it('should simulate sending, without any request, when no API URL is configured', () => {
    vi.useFakeTimers();
    const fetchSpy = vi.mocked(globalThis.fetch);
    const app = TestBed.createComponent(Contact).componentInstance;
    expect(app['contactApiUrl']).toBe('');

    app['contactForm'].name.set('Jane Doe');
    app['contactForm'].email.set('jane@example.com');
    app['contactForm'].message.set('Hello');
    app['onSubmit'](new Event('submit'));

    expect(app['formStatus']()).toBe('sending');
    vi.advanceTimersByTime(1000);
    expect(app['formStatus']()).toBe('success');
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it('should post the message to the configured API URL', async () => {
    const fetchSpy = vi.mocked(globalThis.fetch);
    const app = TestBed.createComponent(Contact).componentInstance;
    app['contactApiUrl'] = 'https://api.example.test/contact';

    app['contactForm'].name.set('Jane Doe');
    app['contactForm'].email.set('jane@example.com');
    app['contactForm'].message.set('Hello');
    await app['onSubmit'](new Event('submit'));

    expect(fetchSpy).toHaveBeenCalledWith(
      'https://api.example.test/contact',
      expect.objectContaining({ method: 'POST' }),
    );
    expect(app['formStatus']()).toBe('success');
  });

  it('should hide every icon from assistive technology in each form state', async () => {
    const fixture = TestBed.createComponent(Contact);
    const el = fixture.nativeElement as HTMLElement;
    const unhidden = () =>
      Array.from(el.querySelectorAll('svg')).filter(
        (svg) => svg.getAttribute('aria-hidden') !== 'true',
      );
    const counts: number[] = [];

    for (const status of ['idle', 'sending', 'error', 'success'] as const) {
      fixture.componentInstance['formStatus'].set(status);
      await fixture.whenStable();
      counts.push(el.querySelectorAll('svg').length);
      expect(unhidden(), status).toEqual([]);
    }
    // The success state shows its own icon, so it is really checked
    expect(counts[3]).toBeGreaterThan(0);
  });

  it('should flag errors when submitting empty contact form', () => {
    const fixture = TestBed.createComponent(Contact);
    const app = fixture.componentInstance;

    const mockEvent = new Event('submit');
    app['onSubmit'](mockEvent);

    expect(app['formErrors'].name()).toBe(true);
    expect(app['formErrors'].email()).toBe(true);
    expect(app['formErrors'].message()).toBe(true);
    expect(app['formStatus']()).toBe('idle');
  });

  it('should pass validation with valid contact inputs', () => {
    const fixture = TestBed.createComponent(Contact);
    const app = fixture.componentInstance;

    app['contactForm'].name.set('Jane Doe');
    app['contactForm'].email.set('jane@example.com');
    app['contactForm'].message.set('Excited to collaborate!');

    const mockEvent = new Event('submit');
    app['onSubmit'](mockEvent);

    expect(app['formErrors'].name()).toBe(false);
    expect(app['formErrors'].email()).toBe(false);
    expect(app['formErrors'].message()).toBe(false);
    expect(app['formStatus']()).toBe('sending');
  });

  it('should accept an email with surrounding whitespace (e.g. from autofill)', () => {
    const fixture = TestBed.createComponent(Contact);
    const app = fixture.componentInstance;

    app['contactForm'].name.set('Jane Doe');
    app['contactForm'].email.set('  jane@example.com ');
    app['contactForm'].message.set('Excited to collaborate!');

    app['onSubmit'](new Event('submit'));

    expect(app['formErrors'].email()).toBe(false);
    expect(app['formStatus']()).toBe('sending');
  });

  it('should reject an email with an empty domain label', () => {
    const fixture = TestBed.createComponent(Contact);
    const app = fixture.componentInstance;

    app['contactForm'].name.set('Jane Doe');
    app['contactForm'].email.set('jane@example..com');
    app['contactForm'].message.set('Excited to collaborate!');

    app['onSubmit'](new Event('submit'));

    expect(app['formErrors'].email()).toBe(true);
    expect(app['formStatus']()).toBe('idle');
  });

  it('should render the shared length limits as maxlength attributes', async () => {
    const fixture = TestBed.createComponent(Contact);
    fixture.detectChanges();
    await fixture.whenStable();
    const el = fixture.nativeElement as HTMLElement;

    expect(el.querySelector('#name')?.getAttribute('maxlength')).toBe('100');
    expect(el.querySelector('#email')?.getAttribute('maxlength')).toBe('254');
    expect(el.querySelector('#message')?.getAttribute('maxlength')).toBe('5000');
  });

  it('should flag an over-long malformed email as invalid', () => {
    const fixture = TestBed.createComponent(Contact);
    const app = fixture.componentInstance;

    app['contactForm'].name.set('Jane Doe');
    app['contactForm'].email.set('a'.repeat(300));
    app['contactForm'].message.set('Excited to collaborate!');

    app['onSubmit'](new Event('submit'));

    expect(app['formErrors'].email()).toBe(true);
    expect(app['formStatus']()).toBe('idle');
  });
});
