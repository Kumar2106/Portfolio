/**
 * Contact form validation rules: the single source of truth.
 *
 * Two packages compile this file: the contact Lambda (backend/) and the Angular app (frontend/),
 * which imports it by relative path. Keep it free of imports and of Node or DOM APIs, or one of
 * the two builds will break. Changing it runs both deploy pipelines.
 */

export const MAX_NAME_LENGTH = 100;
export const MAX_EMAIL_LENGTH = 254;
export const MAX_MESSAGE_LENGTH = 5000;

// Only plain ASCII addresses that SES accepts as Reply-To. Anything else (`a..b@x.com`, `a<b@x.com`)
// would fail when sending, as a server error instead of a message the visitor can act on.
// No part between dots can contain '.', so every '.' has exactly one place to match and the regex
// can't backtrack polynomially on crafted input (CodeQL js/polynomial-redos).
export const EMAIL_REGEX =
  /^[\w!#$%&'*+/=?^`{|}~-]+(\.[\w!#$%&'*+/=?^`{|}~-]+)*@[a-z0-9-]+(\.[a-z0-9-]+)+$/i;

/** True when the value is not a string, or is empty after trimming. */
export function isBlank(value: unknown): boolean {
  return typeof value !== 'string' || !value.trim();
}

/** True when the trimmed value is non-empty and matches EMAIL_REGEX. No length check. */
export function isValidEmail(value: unknown): boolean {
  return typeof value === 'string' && EMAIL_REGEX.test(value.trim());
}

export type ContactFieldError = 'required' | 'too_long' | 'invalid';

export interface ContactFieldErrors {
  name?: ContactFieldError;
  email?: ContactFieldError;
  message?: ContactFieldError;
}

function checkText(value: unknown, maxLength: number): ContactFieldError | undefined {
  if (isBlank(value)) {
    return 'required';
  }
  return (value as string).trim().length > maxLength ? 'too_long' : undefined;
}

/**
 * Full server-side check of the three text fields. The email format check runs only after the
 * length cap, so the regex never sees unbounded input.
 */
export function validateContactFields(input: {
  name?: unknown;
  email?: unknown;
  message?: unknown;
}): ContactFieldErrors {
  const errors: ContactFieldErrors = {};

  const nameError = checkText(input.name, MAX_NAME_LENGTH);
  if (nameError) {
    errors.name = nameError;
  }

  const emailError =
    checkText(input.email, MAX_EMAIL_LENGTH) ?? (isValidEmail(input.email) ? undefined : 'invalid');
  if (emailError) {
    errors.email = emailError;
  }

  const messageError = checkText(input.message, MAX_MESSAGE_LENGTH);
  if (messageError) {
    errors.message = messageError;
  }

  return errors;
}
