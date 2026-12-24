# Fix #5: the contact recipient comes only from configuration

**Branch:** create `fix/recipient-email-config` from the latest `main`. Commit locally and **don't push**; the reviewer (Claude) pushes after checking.
**Review item:** #5 in `docs/reviews/2026-12-20-codebase-review.md`.

## What the owner decided
- **The Gmail address stays public on the site.** The Contact section's `mailto:` link stays.
- **The WhatsApp number and phone number stay public.**
- So this fix isn't about hiding the address. It's about **configuration**: where contact messages go must come from a GitHub secret, never from a hard-coded fallback. Today a fork, a misconfigured stage or a local deploy silently sends every visitor's message to the owner's personal inbox, and the backend code carries that address in four places.

## Where the address is hard-coded today
| File | Line | Use | Change |
|---|---|---|---|
| `backend/src/index.ts` | 8 | `RECIPIENT_EMAIL` fallback | remove the fallback (item 1) |
| `backend/template.yaml` | 10 | `RecipientEmail` default | remove the default (item 2) |
| `.github/workflows/deploy-backend.yml` | 123 | secret fallback | remove the fallback and fail fast (item 3) |
| `backend/README.md` | 16, 91, 126 | diagram, SES verify command, secrets list | use a placeholder (item 4) |
| `frontend/src/app/app.html` | 1014, 1064 | public mailto, error fallback text | keep, but read from one constant (item 5) |
| `frontend/src/app/app.ts` | 385 | network-error message | keep, but read from one constant (item 5) |

## 1. `backend/src/index.ts`
- Change to `const RECIPIENT_EMAIL = process.env.RECIPIENT_EMAIL;`, with no fallback. Leave `SENDER_EMAIL` and `ALLOWED_ORIGIN` as they are.
- In the handler, **after** CORS/OPTIONS handling and **before** validation or calling SES: if `RECIPIENT_EMAIL` is missing or empty, `console.error` a short configuration message and return **500** with the same generic error body the handler already uses for SES failures. Don't put the reason in the response.
- **Tests** (`backend/test/contact.test.ts`):
  - With `RECIPIENT_EMAIL` unset, a valid POST returns 500 and SES is **not** called.
  - With it set, the existing tests still pass.
  - The env var is read when the module loads, so set it before `import`, or use `vi.resetModules()` with a dynamic import. Follow whatever pattern the test file already uses for env vars.

## 2. `backend/template.yaml`
Remove `Default:` from `RecipientEmail`, so the parameter becomes required. Update its `Description` to say it's supplied by the `CONTACT_RECIPIENT_EMAIL` secret in CI, or by `--parameter-overrides` locally. Change nothing else in the template.

## 3. `.github/workflows/deploy-backend.yml`
- Change to `RECIPIENT_EMAIL: ${{ secrets.CONTACT_RECIPIENT_EMAIL }}`, with no fallback.
- Next to the existing `LAMBDA_BOUNDARY_ARN` check, add:
  `[ -n "$RECIPIENT_EMAIL" ] || { echo "::error::Repository secret CONTACT_RECIPIENT_EMAIL is not set (see backend/README.md)"; exit 1; }`
- Don't change `SENDER_EMAIL`. It's a no-reply domain address, not personal data.

## 4. `backend/README.md`
- The diagram's `Inbox[...]` node becomes `Inbox[Owner inbox]`.
- The SES verify command uses `"$RECIPIENT_EMAIL"`, with a line above it: `RECIPIENT_EMAIL=you@example.com   # the inbox that receives contact messages`.
- Change the `CONTACT_RECIPIENT_EMAIL` row in the secrets list to **(Required)** and drop "defaults to …".
- In the local "Deploy SAM Application" section, the non-guided command passes both parameters:
  `sam deploy --parameter-overrides LambdaPermissionsBoundaryArn="$BOUNDARY_ARN" RecipientEmail="$RECIPIENT_EMAIL"`
  Mention that `--guided` will now also prompt for `RecipientEmail`.

## 5. Frontend: keep the public address, but define it once
- In `frontend/src/app/app.ts`, add one class field, `readonly contactEmail = 'ka09934147002@gmail.com';`. It's the public address the owner chose to show.
- Use it in all three places: the `mailto:` link and its text at `app.html:1014`, the error fallback at `app.html:1064`, and the network-error message at `app.ts:385`. Use `{{ contactEmail }}` / `[href]="'mailto:' + contactEmail"` in the template, and a template literal in the TS.
- The visible text and links must stay exactly the same. The only change is that the address is defined once.
- If an existing frontend test checks these strings, keep it passing. Add no new frontend tests.

## Out of scope
- The WhatsApp and phone links (they stay as they are).
- The sender address.
- Git history. Rewriting history isn't worth it, since the address is public on the site anyway.

## Rollout (the reviewer will do this; just document it in `backend/README.md` under the secrets list)
1. Before merging, create the repository secret `CONTACT_RECIPIENT_EMAIL` with the inbox address. Otherwise the backend deploy stops with the error from item 3.
2. Merge. The backend pipeline deploys with the secret's value.

## Done when
- [ ] `cd backend && npm test && npx tsc --noEmit && sam validate --lint` all pass, with the new test included.
- [ ] `cd frontend && CI=true npm test -- --watch=false && CI=true npm run build` both pass.
- [ ] `git grep -n ka09934147002` matches **only** the `contactEmail` field in `frontend/src/app/app.ts`.
- [ ] `git diff main --stat` shows only:
  - `backend/src/index.ts`
  - `backend/test/contact.test.ts`
  - `backend/template.yaml`
  - `backend/README.md`
  - `.github/workflows/deploy-backend.yml`
  - `frontend/src/app/app.ts`
  - `frontend/src/app/app.html`
- [ ] One commit or a few, using `fix(contact): …` messages. Not pushed.
