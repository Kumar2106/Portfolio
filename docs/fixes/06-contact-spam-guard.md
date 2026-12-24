# Fix #6: stop basic bots from spamming the contact form

**Branch:** create `fix/contact-spam-guard` from the latest `main`. Commit locally and **don't push**; the reviewer (Claude) pushes after checking.
**Review item:** #6 in `docs/reviews/2026-12-20-codebase-review.md`.

## The problem
- `POST /contact` is throttled at **1 req/s, burst 1, across all callers together** (API Gateway stage `MethodSettings`). One script posting once a second locks every real visitor out.
- Worse, SES is in the sandbox, which allows **200 emails/day**. A bot that gets through can use up the whole day's quota in a few minutes, and then real messages fail until the next day.
- The handler has no bot check at all: any well-formed JSON with a name, an email and a message gets emailed.

## The fix: two cheap checks, no new AWS cost
Both checks drop the message **silently**. The handler returns exactly the same `200` success response it returns today, and doesn't call SES. That way a bot can't tell it was caught. This stops naive form-fillers and scripts that post straight to the API. It won't stop a targeted attacker. Per-IP limiting (AWS WAF) is out of scope; see the end of this spec.

### 1. Backend (`backend/src/index.ts`)
- Read two more fields from the payload: `website` (the honeypot) and `elapsedMs` (milliseconds between the form loading and the submit).
- Add `const MIN_SUBMIT_MS = 3000;`.
- **Where the check goes:** after the existing JSON parse succeeds and **before** the name/email/message validation. Then a bot gets the same 200 whether or not its other fields are valid.
- **Drop the message** (return the normal success response, don't call SES) if any of these is true:
  - `website` is present and, after `String(...).trim()`, isn't empty
  - `elapsedMs` is missing, isn't a finite number (`typeof !== 'number' || !Number.isFinite`), or is `< MIN_SUBMIT_MS`
- **Logging:** log one line, `console.warn('contact: dropped submission', { reason })`, where `reason` is `'honeypot'` or `'too_fast'`. **Don't log the name, email, message, IP or any other request data.**
- **Don't** put `website` or `elapsedMs` in the email.
- Leave the existing validation, length limits, SES call and error handling unchanged. To build the success response, factor the existing success object into a small helper so both paths return identical JSON. Don't duplicate the literal.

### 2. Frontend (`frontend/src/app/app.ts` and `app.html`)
- Add the field `contactForm.website = signal('')`, and a private `formStartedAt = Date.now()`. Set it when the component is created, and **reset it to `Date.now()` after a successful send**, alongside the existing field resets.
- Add `website: this.contactForm.website()` and `elapsedMs: Date.now() - this.formStartedAt` to the `payload`. Don't trim or validate `website` on the client.
- **The honeypot input in `app.html`:** add it inside the form, before the submit button.
  - Wrap it in `<div class="hp-field" aria-hidden="true">`.
  - Give it a `<label>` with the text "Leave this field empty" and an `<input type="text" name="website" tabindex="-1" autocomplete="off">`.
  - Bind it with `[ngModel]` / `(ngModelChange)`, the same way as the other fields.
- In `app.css`, `.hp-field` is `position: absolute; left: -10000px; top: auto; width: 1px; height: 1px; overflow: hidden;`. **Don't use `display: none`**; some bots skip fields hidden that way.
- Keep the submit flow and all existing messages as they are.

### 3. Tests
- **Backend** (`backend/test/contact.test.ts`):
  - Every existing *valid* payload now includes `elapsedMs: 5000` (a helper or default is fine), so the existing tests keep sending email.
  - New tests, each checking that the status is 200, the body equals the normal success body, and `mockSend` was **not** called:
    - honeypot filled (`website: 'http://spam.example'`)
    - `elapsedMs: 500`
    - `elapsedMs` missing
    - `elapsedMs: 'fast'` (not a number)
  - A test with honeypot filled and an **invalid** email still returns 200 with no SES call. That proves the check runs before validation.
  - A test where `website: '   '` (whitespace only) plus `elapsedMs: 5000` **does** send.
- **Frontend:** if `app.spec.ts` already tests submit, extend it to check that the payload includes `website: ''` and a numeric `elapsedMs`. Otherwise add no frontend tests.

### 4. Docs (`backend/README.md`)
- Under "Abuse Protection", add one sentence for each check, and say that dropped submissions get the normal success response.
- Update the local `curl` example to include `"elapsedMs": 5000`. Without it, the local test is silently dropped.

## Rollout notes (the reviewer handles this)
A single merge triggers both the frontend and the backend pipelines. If the backend deploys first, submissions from the **old** frontend are dropped until the new frontend is live, because they have no `elapsedMs`. That window is a couple of minutes, which is acceptable. The reviewer will send a real test message after both deploys finish.

## Out of scope
- AWS WAF per-IP rate limiting, which costs about $5–6/month. It's a separate decision for the owner.
- SES production access (an AWS console request the owner makes).
- Changing the API Gateway throttle values.
- CAPTCHA.

## Done when
- [ ] `cd backend && npm test && npx tsc --noEmit && sam validate --lint` all pass.
- [ ] `cd frontend && CI=true npm test -- --watch=false && CI=true npm run build` both pass.
- [ ] `git diff main --stat` shows only:
  - `backend/src/index.ts`
  - `backend/test/contact.test.ts`
  - `backend/README.md`
  - `frontend/src/app/app.ts`
  - `frontend/src/app/app.html`
  - `frontend/src/app/app.css`
  - `frontend/src/app/app.spec.ts`, only if it was changed
- [ ] One commit or a few, using `fix(contact): …` messages. Not pushed.
