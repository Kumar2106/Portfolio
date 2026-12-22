import { describe, it, expect } from 'vitest';
import {
  EMAIL_REGEX,
  MAX_EMAIL_LENGTH,
  MAX_MESSAGE_LENGTH,
  MAX_NAME_LENGTH,
  isBlank,
  isValidEmail,
  validateContactFields,
} from '../src/contact-rules';

const VALID = { name: 'Alex', email: 'alex@example.com', message: 'Hello!' };

/** An address of exactly `length` characters that matches EMAIL_REGEX. */
function emailOfLength(length: number): string {
  const domain = '@example.com';
  return 'a'.repeat(length - domain.length) + domain;
}

describe('contact rules: limits', () => {
  it('keeps the limits the form and the API have always used', () => {
    expect(MAX_NAME_LENGTH).toBe(100);
    expect(MAX_EMAIL_LENGTH).toBe(254);
    expect(MAX_MESSAGE_LENGTH).toBe(5000);
  });
});

describe('isBlank', () => {
  it.each([
    [undefined, true],
    [null, true],
    ['', true],
    ['   ', true],
    ['\n\t', true],
    [0, true],
    [42, true],
    [{}, true],
    [['a'], true],
    ['a', false],
    ['  a  ', false],
  ])('isBlank(%j) is %s', (value, expected) => {
    expect(isBlank(value)).toBe(expected);
  });
});

describe('isValidEmail', () => {
  it.each([
    ['alex@example.com', true],
    ['  alex@example.com ', true],
    ['a.b+c@sub.example.co.in', true],
    ['', false],
    ['   ', false],
    ['alex', false],
    ['alex@example', false],
    ['alex@example..com', false],
    ['alex@.com', false],
    ['alex@example.', false],
    ['al ex@example.com', false],
    ['alex@@example.com', false],
    [undefined, false],
    [null, false],
    [123, false],
  ])('isValidEmail(%j) is %s', (value, expected) => {
    expect(isValidEmail(value)).toBe(expected);
  });

  it('does not check length, so an over-long well-formed address is still valid here', () => {
    const tooLong = emailOfLength(MAX_EMAIL_LENGTH + 1);
    expect(EMAIL_REGEX.test(tooLong)).toBe(true);
    expect(isValidEmail(tooLong)).toBe(true);
  });
});

describe('validateContactFields', () => {
  it('returns no errors for valid input', () => {
    expect(validateContactFields(VALID)).toEqual({});
  });

  it('accepts values with surrounding whitespace', () => {
    expect(
      validateContactFields({
        name: '  Alex ',
        email: ' alex@example.com  ',
        message: '\nHello!\n',
      }),
    ).toEqual({});
  });

  it.each(['name', 'email', 'message'] as const)('requires %s', (field) => {
    for (const blank of [undefined, null, '', '   ', 7, {}]) {
      expect(validateContactFields({ ...VALID, [field]: blank })).toEqual({ [field]: 'required' });
    }
  });

  it('reports every blank field at once', () => {
    expect(validateContactFields({})).toEqual({
      name: 'required',
      email: 'required',
      message: 'required',
    });
  });

  it.each([
    ['name', MAX_NAME_LENGTH, (n: number) => 'n'.repeat(n)],
    ['email', MAX_EMAIL_LENGTH, emailOfLength],
    ['message', MAX_MESSAGE_LENGTH, (n: number) => 'm'.repeat(n)],
  ] as const)('accepts %s at its limit and rejects one character more', (field, limit, make) => {
    expect(validateContactFields({ ...VALID, [field]: make(limit) })).toEqual({});
    expect(validateContactFields({ ...VALID, [field]: make(limit + 1) })).toEqual({
      [field]: 'too_long',
    });
  });

  it('measures length after trimming', () => {
    const padded = `   ${'n'.repeat(MAX_NAME_LENGTH)}   `;
    expect(validateContactFields({ ...VALID, name: padded })).toEqual({});
  });

  it('reports a malformed email as invalid', () => {
    expect(validateContactFields({ ...VALID, email: 'alex@example..com' })).toEqual({
      email: 'invalid',
    });
  });

  it('reports an over-long malformed email as too long, so the regex never runs on it', () => {
    const overLongMalformed = 'a'.repeat(MAX_EMAIL_LENGTH + 1);
    expect(validateContactFields({ ...VALID, email: overLongMalformed })).toEqual({
      email: 'too_long',
    });
  });
});
