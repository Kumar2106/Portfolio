# Spec: "Projects" section (build · maintain · notes)

**Implementer:** Claude. **Reviewer:** independent review agents, then Kumar.
**Updated:** 2026-12-25, against `main` @ `928a9bd`. Pull `main` before you start.
**Delivery:** two PRs to `main`, in this order. Don't merge them yourself.
1. `feature/status-endpoint`: the backend route (part 2, Backend).
2. `feature/projects-section`: everything else. Open it only after PR 1 is merged and deployed, because the live smoke test fails on console errors and `/status` must already answer.

## Goal
At the moment the site shows simulated demos (the Playground) and job history, but nothing real that I've built and still run. Add a **Projects** section that proves three things:
1. **I build:** real products, live, with the hard problems I solved.
2. **I maintain:** they're up *right now*, and I keep them healthy.
3. **I think:** short engineering notes on real bugs.

## Where it goes
- New standalone component in `frontend/src/app/sections/projects/`: `projects.ts`, `.html`, `.css`, `.spec.ts`, and `projects.data.ts` (typed, readonly), following the other folders in `sections/`.
- Import it in `frontend/src/app/app.ts` and put `<app-projects />` in `app.html` between `<app-playground />` and `<app-experience />`. The host section is `<section id="projects">`.
- Renumber the `section-label` comments: Projects is `// 03.`, Experience `// 04.`, Certifications `// 05.`, Hosting `// 05a.`, Contact `// 06.` (About, Skills and Playground keep `01`, `02`, `02a`).
- Add `<li><a href="#projects" (click)="closeMobileMenu()">Projects</a></li>` before Experience in `layout/header/header.html`. That one list is both the desktop nav and the mobile menu.
- Match the existing look: the same `section-header`, card styles, dark and light themes, and responsive behaviour (mobile, laptop, ultra-wide). Honour `prefers-reduced-motion`, and keep the contrast and focus ring the site already has. Hide decorative icons with `aria-hidden`.
- `app.spec.ts` lists the page's components in order and expects 8 children in `main`: add `app-projects` and make it 9.

## Frontend conventions (Angular 22)
- Standalone component, `ChangeDetectionStrategy.OnPush`, signals for state, `inject()`. No new libraries.
- The site has a strict CSP in `src/index.html`: no inline scripts, no third-party images or fonts.

## 1. Build: project cards
Each card has: name, one-line pitch, role, stack chips, 2–3 "hard problems solved" bullets, a **Live** link, and a status dot (see part 2). These repos are **private**, so there are no code links. Use **exactly** this content. Don't invent metrics or features.

**Desi Tongue**: https://desitongue.weinventify.com
- Pitch: Marketplace connecting Indian families abroad with tutors for their native languages.
- Role: Solo, designed, built and deployed.
- Stack: Angular · Java 21 on AWS Lambda (SnapStart) · PostgreSQL on RDS (IAM auth, Flyway) · AWS CDK · SAM · GitHub Actions OIDC.
- Problems:
  - Fixed a SnapStart snapshot failure the tests had missed: a library preloaded classes that weren't packaged, which only happens during the snapshot.
  - Cut cold first requests from about 5 s to about 2 s by warming the request path and database code during init and doubling the memory.
  - Made double booking impossible with Postgres exclusion constraints and idempotent booking requests.
  - Built GDPR and India DPDP account deletion and data export, including children's data with parental consent.

**Rangmaati Sangrah**: https://rangmaati-sangrah.weinventify.com
- Pitch: A demo storefront for folk paintings and GI-tagged handicrafts from Bihar, with a sample catalogue.
- Role: Solo.
- Stack: TypeScript · AWS Lambda · CloudFront · custom domain · GitHub Actions OIDC.
- Problems: one or two bullets from this repo's git history only (`Kumar2106/mithila-virasat`). If nothing solid is there, use the pitch alone.

**AffectSense**: Co-built at Lunex Solutions. No live link unless I give you one.
- Pitch: AI photo analysis that reports visible expression cues, with no claims about hidden emotions.
- Stack: FastAPI on Lambda (Mangum) · MongoDB Atlas · Cognito · SQS · EventBridge · S3 · React 19.
- Problems: analysis jobs run on a queue, and an EventBridge dispatcher recovers any job whose hand-off to the queue was interrupted.

**LLM Gateway**: Co-built at Lunex Solutions.
- Pitch: One OpenAI-compatible endpoint across many LLM providers, with key rotation, 429 cooldown and failover to the next provider.
- Credit, shown on the card: "Based on freellmapi (MIT)".

**This portfolio** goes last: a short card pointing to the existing `#hosting` section.

## 2. Maintain: live status board
**Backend (PR 1: `backend/`, SAM, TypeScript):**
- Add `GET /status` to the existing contact service: a new `Api` event in `template.yaml` and a branch in the handler in `src/index.ts`, next to `/health`. Put the checking logic in its own file, `src/status.ts`.
- Use a **hard-coded allowlist** of exactly these URLs, and never take a URL from the request:
  - `desi-tongue`, "Desi Tongue API": `https://desitongue.weinventify.com/api/health`
  - `rangmaati`, "Rangmaati Sangrah API": `https://rangmaati-sangrah.weinventify.com/api/health`
  - `portfolio`, "Portfolio contact API": this function itself. Report it as up without a network call.
- Check them in parallel with the built-in `fetch` and a **3 s timeout** each. Return `[{ id, name, up: boolean, httpStatus: number | null, latencyMs: number | null, checkedAt: string }]`. Don't pass upstream response bodies through.
- Any non-2xx response, network error or timeout is `up: false`. `/status` itself still returns **200**: a 5XX would set off the contact API's error alarm.
- On 2026-12-25 Desi Tongue returned **503** (`database: unavailable`) and Rangmaati Sangrah returned 200. A down service must show as down. Don't hide it.
- Cache results in memory for 60 s, and send `Cache-Control: public, max-age=60`.
- Use the existing `CORS_HEADERS`. Add no new IAM permissions and keep the permissions boundary.
- The API throttle is low and shared by all visitors (see `MethodSettings`). Don't raise the `POST /contact` limit.
- Add Vitest tests for: all up, one down, a timeout, a non-2xx response, the cache being hit, and a request containing a URL being ignored.

**Frontend (PR 2):**
- Add `statusApiUrl` to both environment files: production `https://f50b2igl9b.execute-api.ap-south-1.amazonaws.com/prod/status`, development `''` (show "unknown", make no call). The CSP already allows this origin.
- Fetch on load and again every 60 s while the tab is visible. Stop the timer when the component is destroyed.
- One row per service with a dot (green, red, or grey for unknown), a text label so colour isn't the only signal, the latency and a relative "checked X ago" time.
- If the call fails, including a 429, show "Status unavailable" and keep the rest of the page working.
- Update `e2e/smoke.spec.ts` to answer `GET /status` with fake data. The pre-deploy smoke test runs from localhost, where CORS would block the real call and log a console error.

**Maintenance signals** (static, in the data file): the last notable upkeep for each project, e.g. for this portfolio "Dec 2026: cleared all open Dependabot alerts; added email alarms for contact API errors". Use only facts from each repo's git log.

## 3. Engineering notes
Three short cards, each with a title, a 2–3 sentence summary and a "what I learned" line:
- **SnapStart: green tests, failed deploy.** Source: desi-tongue PR #21 and #22.
- **A regex that could hang my Lambda.** Source: Portfolio commit `eff2057` (98 KB of input took about 3 s; after the fix, 977 KB takes about 5 ms).
- **The GitHub OIDC subject that never matched.** Source: desi-tongue PR #4.

There's no blog backend. The text lives in the data file.

## Out of scope / don't
- Don't name work employers' clients or products in this section. Leave the Experience section as it is.
- Don't change the deploy workflows, CDK stack, CSP or IAM roles. The only infrastructure change is the new route in `template.yaml`.
- Don't add analytics, trackers or new dependencies without asking.

## Done when
- [ ] `frontend/`: `npm run lint`, `npm run format:check`, `npm test` and `npm run build` pass.
- [ ] `backend/`: `npm run lint`, `npm run format:check`, `npm test`, `npm run build` and `sam validate --lint` pass.
- [ ] `e2e/`: `npm test` passes against the local build.
- [ ] `iac/`: `npm test` passes (build the frontend first).
- [ ] The section looks right in dark and light themes, at 375 px, 1280 px and 2560 px wide.
- [ ] The status board shows Desi Tongue as **down** while it returns 503.
- [ ] The PR description lists what changed and how you tested it.
