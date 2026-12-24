# Fix #13: one source of truth for the contact form's validation rules

**Branch:** create `refactor/shared-contact-rules` from the latest `main`. Commit locally and **don't push**; the reviewer (Claude) pushes after checking.
**Review item:** #13 in `docs/reviews/2026-12-20-codebase-review.md`.

## The problem
- The email regex is written out twice: in `backend/src/index.ts` and inline in `frontend/src/app/sections/contact/contact.ts`.
- The length limits (100 / 254 / 5000) are constants in the backend and hard-coded `maxlength="…"` attributes in `contact.html`.
- Nothing fails if one side changes and the other doesn't.

## The rule for this fix: no behaviour change
- The API returns the same status codes and error messages, in the same order.
- The form flags the same fields, for the same inputs.
- The rendered `maxlength` attributes stay 100, 254 and 5000.
- All existing tests pass unmodified.

## Design: the rules live in the backend, and the frontend imports them
Three designs were compared against the real build config: the file owned by the backend, a top-level `shared/` folder, and a checked copy with a drift test. The backend-owned file won:
- `backend/tsconfig.json` has `rootDir: ./src`, so a file in `backend/src` compiles to `dist/contact-rules.js` next to `dist/index.js`. `CodeUri: dist/` and `Handler: index.handler` stay as they are.
- A top-level `shared/` folder would change the handler path to `backend/src/index.handler`. A mismatch there fails only when the Lambda starts, and no CI step catches it.
- A checked copy isn't a single source of truth.
- The Angular build and `ng test` both follow a relative import that leaves `frontend/`.

## 1. New file: `backend/src/contact-rules.ts`
- **No imports, and no Node or DOM APIs.** Two packages compile this file under different settings.
- Use the frontend's Prettier style: single quotes, lines under 100 columns.
- Start with a header comment that says:
  - it's the single source of truth for the contact rules
  - the Lambda and the Angular app both compile it
  - it must stay import-free
  - changing it redeploys both sides

Exports:
```ts
export const MAX_NAME_LENGTH = 100;
export const MAX_EMAIL_LENGTH = 254;
export const MAX_MESSAGE_LENGTH = 5000;

// Move the existing comment about polynomial backtracking here, unchanged.
export const EMAIL_REGEX = /^[^\s@]+@[^\s@.]+(\.[^\s@.]+)+$/;

/** True when the value is not a string, or is empty after trimming. */
export function isBlank(value: unknown): boolean;

/** True when the trimmed value is non-empty and matches EMAIL_REGEX. No length check. */
export function isValidEmail(value: unknown): boolean;

export type ContactFieldError = 'required' | 'too_long' | 'invalid';
export interface ContactFieldErrors {
  name?: ContactFieldError;
  email?: ContactFieldError;
  message?: ContactFieldError;
}

/** Full server-side check. The email regex runs only after the length cap. */
export function validateContactFields(input: {
  name?: unknown;
  email?: unknown;
  message?: unknown;
}): ContactFieldErrors;
```
- For each field: `'required'` if `isBlank`, else `'too_long'` if the trimmed length is over its limit.
- For email only: after those two checks, `'invalid'` if it doesn't match `EMAIL_REGEX`.
- `MIN_SUBMIT_MS` **stays in `backend/src/index.ts`**. The frontend never used it, so it isn't duplicated.

## 2. `backend/src/index.ts`
- Import the three limits and `validateContactFields` from `./contact-rules`.
- Delete the three local limit constants, `EMAIL_REGEX` and its comment.
- Replace the block from `// Validate fields` up to `// Sanitize input` with one `validateContactFields({ name, email, message })` call, followed by the **same five 400 responses in the same order**:

| Order | Condition | Message |
|---|---|---|
| 1 | `name === 'required'` | `Name is required` |
| 2 | `email === 'required'` | `A valid email address is required` |
| 3 | `message === 'required'` | `Message is required` |
| 4 | any field `=== 'too_long'` | the existing `Input too long. Limits: …` string, built from the imported constants |
| 5 | `email === 'invalid'` | `A valid email address is required` |

- After those checks, TypeScript no longer knows the three values are strings. Narrow them once (for example `const validName = name as string;`) and use those in the sanitize lines.
- Don't change the honeypot check, the `elapsedMs` check, the SES call, the error log or any response.

## 3. Frontend
**`frontend/src/app/sections/contact/contact.ts`**
- Import from `'../../../../../backend/src/contact-rules'`: the three limits, `isBlank` and `isValidEmail`.
- Add `protected readonly limits = { name: MAX_NAME_LENGTH, email: MAX_EMAIL_LENGTH, message: MAX_MESSAGE_LENGTH };`.
- In `onSubmit`, replace the three inline checks and the inline `emailRegex`:
  - name error: `isBlank(this.contactForm.name())`
  - email error: `!isValidEmail(this.contactForm.email())`
  - message error: `isBlank(this.contactForm.message())`
- Use `isBlank` and `isValidEmail` here, **not** `validateContactFields`. Today the form flags an over-long malformed email as invalid, and `validateContactFields` would class it as `too_long` and not flag it.
- Nothing else in `onSubmit` changes.

**`frontend/src/app/sections/contact/contact.html`**
- `maxlength="100"` → `[maxlength]="limits.name"`
- `maxlength="254"` → `[maxlength]="limits.email"`
- `maxlength="5000"` → `[maxlength]="limits.message"`
- Use `[maxlength]`, not `[attr.maxlength]`. It keeps Angular's `MaxLengthValidator` attached, as the static attribute does today.

**`frontend/tsconfig.json`**
- Add `"rootDir": ".."` to `compilerOptions`. Without it, plain `tsc` and the editor report TS6059 on the cross-package import, even though `ng build` passes.
- If this changes the build output path or breaks either build, remove it, and say so in your report.

## 4. CI: `.github/workflows/deploy.yml`
Add `- 'backend/src/contact-rules.ts'` to **both** `paths` lists (`push` and `pull_request`). Without it, a limits change would redeploy only the Lambda, and the site would keep the old values with nothing failing. `deploy-backend.yml` needs no change.

## 5. Tests
- **Backend (`backend/test/contact.test.ts`):** add a table-driven `describe('validateContactFields')` covering:
  - each field missing, non-string, and whitespace-only → `'required'`
  - the boundaries 100/101, 254/255 and 5000/5001, measured after trimming
  - an over-long malformed email → `'too_long'`, not `'invalid'`
  - emails: valid, missing `@`, empty domain label (`a@b..com`), surrounding whitespace accepted
  - `isBlank` and `isValidEmail` directly
- **Frontend (`contact.spec.ts`):** one test that, after change detection, `#name`, `#email` and `#message` render `maxlength` attributes `100`, `254` and `5000`.
- All existing tests on both sides stay unmodified and pass.

## 6. Docs
One or two sentences in `backend/README.md`: `src/contact-rules.ts` is the single source of truth, the frontend compiles it too, it must stay import-free, and a change to it runs both pipelines.

## Done when
- [ ] `cd backend && npm test` passes. It was 23; report the new count.
- [ ] `cd backend && npm run build` passes, and `dist/index.js` and `dist/contact-rules.js` both exist.
- [ ] `cd backend && node -e "console.log(typeof require('./dist/index').handler)"` prints `function`.
- [ ] `cd backend && sam validate --lint` passes.
- [ ] `cd backend && sam build` passes, and `.aws-sam/build/ContactFunction/` contains `index.js` and `contact-rules.js`. **Don't deploy.**
- [ ] `cd frontend && CI=true npm test -- --watch=false` passes. It was 23; report the new count.
- [ ] `cd frontend && CI=true npm run build` passes with no new warnings, and the output is still `dist/portfolio-app/browser`.
- [ ] `cd frontend && npx tsc -p tsconfig.app.json --noEmit` and `npx tsc -p tsconfig.spec.json --noEmit` both exit 0.
- [ ] `grep -rn "aws-sdk\|aws-lambda" frontend/dist/portfolio-app/browser/*.js` prints nothing.
- [ ] `grep -rn "\[^\\\\s@\]" backend/src frontend/src --include='*.ts' | grep -v spec` shows the regex only in `backend/src/contact-rules.ts`.
- [ ] `grep -n 'maxlength="' frontend/src/app/sections/contact/contact.html` prints nothing.
- [ ] `git diff main --stat` shows only:
  - `backend/src/contact-rules.ts` (new)
  - `backend/src/index.ts`
  - `backend/test/contact.test.ts`
  - `backend/README.md`
  - `frontend/src/app/sections/contact/contact.ts`
  - `frontend/src/app/sections/contact/contact.html`
  - `frontend/src/app/sections/contact/contact.spec.ts`
  - `frontend/tsconfig.json`
  - `.github/workflows/deploy.yml`
- [ ] Commit with `refactor(contact): …` messages. Not pushed.
