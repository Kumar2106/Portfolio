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

  describe('accessibility', () => {
    async function render() {
      const fixture = TestBed.createComponent(Contact);
      const el = fixture.nativeElement as HTMLElement;
      document.body.append(el);
      await fixture.whenStable();
      return { fixture, el, app: fixture.componentInstance };
    }

    function fillIn(app: Contact) {
      app['contactApiUrl'] = 'https://api.example.test/contact';
      app['contactForm'].name.set('Jane Doe');
      app['contactForm'].email.set('jane@example.com');
      app['contactForm'].message.set('Hello');
    }

    it('should link each error to its field and focus the first invalid one', async () => {
      const { fixture, el, app } = await render();
      app['contactForm'].name.set('Jane Doe');
      await app['onSubmit'](new Event('submit'));
      await fixture.whenStable();

      expect(el.querySelector('#name')?.getAttribute('aria-invalid')).toBe('false');
      expect(el.querySelector('#name')?.hasAttribute('aria-describedby')).toBe(false);
      for (const id of ['email', 'message']) {
        const field = el.querySelector(`#${id}`);
        expect(field?.getAttribute('aria-invalid')).toBe('true');
        const error = el.querySelector(`#${field?.getAttribute('aria-describedby')}`);
        expect(error?.classList.contains('error-message'), id).toBe(true);
      }
      expect(document.activeElement?.id).toBe('email');
      expect(el.querySelector('[role="status"]')?.textContent).toContain('check: email, message.');
    });

    it('should show each result inside a status region that is always present', async () => {
      const { fixture, el, app } = await render();
      const region = el.querySelector('[role="status"]');
      expect(region?.textContent?.trim()).toBe('');

      fillIn(app);
      const fetchSpy = vi.mocked(globalThis.fetch);
      const submit = async () => {
        await app['onSubmit'](new Event('submit'));
        await fixture.whenStable();
        expect(el.querySelector('[role="status"]')).toBe(region);
        return region?.textContent;
      };

      fetchSpy.mockResolvedValueOnce(new Response('{}', { status: 429 }));
      expect(await submit()).toContain('Too many messages');
      fetchSpy.mockResolvedValueOnce(new Response('{"error":"Name is required"}', { status: 400 }));
      expect(await submit()).toContain('Name is required');
      fetchSpy.mockResolvedValueOnce(new Response('not json', { status: 502 }));
      expect(await submit()).toContain('Failed to deliver message');
      fetchSpy.mockRejectedValueOnce(new TypeError('offline'));
      expect(await submit()).toContain('Network error');
      expect(await submit()).toContain('Message Sent Successfully');
    });

    it('should keep focus while sending, ignore a second submit, then focus the result', async () => {
      const { fixture, el, app } = await render();
      fillIn(app);
      let respond!: (response: Response) => void;
      const fetchSpy = vi
        .mocked(globalThis.fetch)
        .mockReturnValue(new Promise((resolve) => (respond = resolve)));
      const button = el.querySelector<HTMLButtonElement>('button[type="submit"]')!;
      button.focus();

      const sent = app['onSubmit'](new Event('submit'));
      await fixture.whenStable();
      expect(button.getAttribute('aria-disabled')).toBe('true');
      expect(document.activeElement).toBe(button);
      await app['onSubmit'](new Event('submit'));
      expect(fetchSpy).toHaveBeenCalledTimes(1);

      respond(new Response('{}'));
      await sent;
      await fixture.whenStable();
      expect(document.activeElement).toBe(el.querySelector('.form-success-alert'));
    });

    it('should not take focus from a visitor who has left the form', async () => {
      const { fixture, el, app } = await render();
      fillIn(app);
      const elsewhere = document.createElement('button');
      document.body.append(elsewhere);
      elsewhere.focus();

      await app['onSubmit'](new Event('submit'));
      await fixture.whenStable();
      expect(el.querySelector('.form-success-alert')).not.toBeNull();
      expect(document.activeElement).toBe(elsewhere);
      elsewhere.remove();
    });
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
