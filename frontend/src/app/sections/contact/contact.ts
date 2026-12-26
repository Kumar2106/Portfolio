import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  Injector,
  afterNextRender,
  computed,
  inject,
  signal,
} from '@angular/core';
import { FormsModule } from '@angular/forms';
import {
  MAX_EMAIL_LENGTH,
  MAX_MESSAGE_LENGTH,
  MAX_NAME_LENGTH,
  isBlank,
  isValidEmail,
} from '../../../../../backend/src/contact-rules';
import { environment } from '../../../environments/environment';

@Component({
  selector: 'app-contact',
  imports: [FormsModule],
  templateUrl: './contact.html',
  styleUrl: './contact.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class Contact {
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly injector = inject(Injector);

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
    website: signal(''),
  };
  private formStartedAt = Date.now();

  // Form submission status
  protected readonly formStatus = signal<'idle' | 'sending' | 'success' | 'error'>('idle');
  protected readonly formErrorMessage = signal<string>('');
  private contactApiUrl: string = environment.contactApiUrl;
  protected readonly formErrors = {
    name: signal(false),
    email: signal(false),
    message: signal(false),
  };
  /** The fields that failed the last check, for the screen reader announcement. */
  protected readonly invalidFields = computed(() =>
    (['name', 'email', 'message'] as const).filter((f) => this.formErrors[f]()).join(', '),
  );

  // --- Contact Form Actions ---
  protected async onSubmit(event: Event): Promise<void> {
    event.preventDefault();
    if (this.formStatus() === 'sending') {
      return;
    }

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
      this.focusAfterRender(nameError ? '#name' : emailError ? '#email' : '#message');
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

    // Production posts to the API (API Gateway -> Lambda)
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
          this.showSuccess();
        } else if (response.status === 429) {
          this.formErrorMessage.set(
            'Too many messages are being sent right now. Please wait a few seconds and try again.',
          );
          this.formStatus.set('error');
        } else {
          const data = await response.json().catch(() => ({}));
          this.formErrorMessage.set(data?.error || 'Failed to deliver message. Please try again.');
          this.formStatus.set('error');
        }
      } catch {
        this.formErrorMessage.set(
          `Network error. Please try again or email ${this.contactEmail} directly.`,
        );
        this.formStatus.set('error');
      }
    } else {
      // Local development simulation fallback
      setTimeout(() => this.showSuccess(), 1000);
    }
  }

  private showSuccess(): void {
    // The form is about to be removed. Keep the keyboard position if it was in the form, but don't
    // pull focus back from a visitor who has moved on.
    const form = this.host.nativeElement.querySelector('form');
    if (form?.contains(document.activeElement)) {
      this.focusAfterRender('.form-success-alert');
    }

    this.formStatus.set('success');
    this.contactForm.name.set('');
    this.contactForm.email.set('');
    this.contactForm.message.set('');
    this.contactForm.website.set('');
    this.formStartedAt = Date.now();
  }

  private focusAfterRender(selector: string): void {
    afterNextRender(() => this.host.nativeElement.querySelector<HTMLElement>(selector)?.focus(), {
      injector: this.injector,
    });
  }
}
