import { TestBed } from '@angular/core/testing';
import { Contact } from './contact';

describe('Contact', () => {
  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [Contact],
    }).compileComponents();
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
});
