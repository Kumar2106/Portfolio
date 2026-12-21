import { ChangeDetectionStrategy, Component, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import {
  MAX_EMAIL_LENGTH,
  MAX_MESSAGE_LENGTH,
  MAX_NAME_LENGTH,
  isBlank,
  isValidEmail,
} from '../../../../../backend/src/contact-rules';

@Component({
  selector: 'app-contact',
  imports: [FormsModule],
  templateUrl: './contact.html',
  styleUrl: './contact.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class Contact {
  // Public contact email
  readonly contactEmail = 'ka09934147002@gmail.com';

  /** Field length limits shared with the API, bound to the inputs' maxlength. */
  protected readonly limits = {
    name: MAX_NAME_LENGTH,
    email: MAX_EMAIL_LENGTH,
    message: MAX_MESSAGE_LENGTH,
  };

  // Contact Form Model
  protected readonly contactForm = {
    name: signal(''),
    email: signal(''),
    message: signal(''),
    website: signal('')
  };
  private formStartedAt = Date.now();

  // Form submission status
  protected readonly formStatus = signal<'idle' | 'sending' | 'success' | 'error'>('idle');
  protected readonly formErrorMessage = signal<string>('');
  private readonly contactApiUrl = (() => {
    if (typeof window !== 'undefined' && (window as any)?.__ENV?.CONTACT_API_URL) {
      return (window as any).__ENV.CONTACT_API_URL;
    }
    // In local development or testing environments, default to local simulation (empty URL)
    if (
      typeof window !== 'undefined' &&
      (window.location.hostname === 'localhost' ||
        window.location.hostname === '127.0.0.1' ||
        window.location.hostname === '')
    ) {
      return '';
    }
    // On deployed environments, route to live AWS Contact API
    return 'https://f50b2igl9b.execute-api.ap-south-1.amazonaws.com/prod/contact';
  })();
  protected readonly formErrors = {
    name: signal(false),
    email: signal(false),
    message: signal(false)
  };

  // --- Contact Form Actions ---
  protected async onSubmit(event: Event): Promise<void> {
    event.preventDefault();
    
    // Reset status & errors
    this.formStatus.set('idle');
    this.formErrorMessage.set('');
    this.formErrors.name.set(false);
    this.formErrors.email.set(false);
    this.formErrors.message.set(false);

    // Same rules as the API (backend/src/contact-rules.ts)
    const nameError = isBlank(this.contactForm.name());
    const emailError = !isValidEmail(this.contactForm.email());
    const messageError = isBlank(this.contactForm.message());

    this.formErrors.name.set(nameError);
    this.formErrors.email.set(emailError);
    this.formErrors.message.set(messageError);

    if (nameError || emailError || messageError) {
      return;
    }

    this.formStatus.set('sending');

    const payload = {
      name: this.contactForm.name().trim(),
      email: this.contactForm.email().trim(),
      message: this.contactForm.message().trim(),
      website: this.contactForm.website(),
      elapsedMs: Date.now() - this.formStartedAt,
    };

    // If Contact API URL is configured (API Gateway), send to Lambda
    if (this.contactApiUrl) {
      try {
        const response = await fetch(this.contactApiUrl, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
          },
          body: JSON.stringify(payload),
        });

        if (response.ok) {
          this.formStatus.set('success');
          this.contactForm.name.set('');
          this.contactForm.email.set('');
          this.contactForm.message.set('');
          this.contactForm.website.set('');
          this.formStartedAt = Date.now();
        } else if (response.status === 429) {
          this.formErrorMessage.set('Too many messages are being sent right now. Please wait a few seconds and try again.');
          this.formStatus.set('error');
        } else {
          const data = await response.json().catch(() => ({}));
          this.formErrorMessage.set(data?.error || 'Failed to deliver message. Please try again.');
          this.formStatus.set('error');
        }
      } catch {
        this.formErrorMessage.set(`Network error. Please try again or email ${this.contactEmail} directly.`);
        this.formStatus.set('error');
      }
    } else {
      // Local development simulation fallback
      setTimeout(() => {
        this.formStatus.set('success');
        this.contactForm.name.set('');
        this.contactForm.email.set('');
        this.contactForm.message.set('');
        this.contactForm.website.set('');
        this.formStartedAt = Date.now();
      }, 1000);
    }
  }
}
