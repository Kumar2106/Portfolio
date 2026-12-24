# Spec: "Projects" section (build · maintain · notes)

**Implementer:** Antigravity. **Reviewer:** Claude.
**Branch:** `feature/projects-section`, opened as a PR to `main`. Don't merge it yourself.

## Goal
At the moment the site shows simulated demos (the Playground) and job history, but nothing real that I've built and still run. Add a **Projects** section that proves three things:
1. **I build:** real products, live, with the hard problems I solved.
2. **I maintain:** they're up *right now*, and I keep them healthy.
3. **I think:** short engineering notes on real bugs.

## Where it goes
- Put it in a new `<section id="projects">` between `#playground` and `#experience`. Renumber the `// 0N.` section labels after it.
- Add "Projects" to the desktop nav and the mobile drawer.
- Match the existing look: the same `section-header`, card styles, dark and light themes, and responsive behaviour (mobile, laptop, ultra-wide).

## Frontend structure (Angular 22, standalone, signals)
- Don't make `app.ts` and `app.html` any bigger. Create `src/app/projects/projects.ts`, `.html` and `.css` as a standalone component, and put the project data in `src/app/projects/projects.data.ts` (typed, readonly).
- Use signals for state, as the rest of the app does. Add no new UI libraries.

## 1. Build: project cards
Each card has: name, one-line pitch, role, stack chips, 2–3 "hard problems solved" bullets, a **Live** link, and a status dot (see part 2). These repos are **private**, so there are no code links. Use **exactly** this content. Don't invent metrics or features.

**Desi Tongue**: https://desitongue.weinventify.com
- Pitch: Marketplace connecting Indian families abroad with tutors for their native languages.
- Role: Solo, designed, built and deployed.
- Stack: Angular · Java 21 on AWS Lambda (SnapStart) · PostgreSQL on RDS (IAM auth, Flyway) · AWS CDK · SAM · GitHub Actions OIDC.
- Problems:
  - Fixed a SnapStart snapshot failure that no test could catch: a library preloaded classes that weren't packaged, which only happens during the snapshot.
  - Cut cold first requests from about 4–5 s by warming the request path and database code during init.
  - Made double booking impossible with Postgres exclusion constraints and idempotent booking requests.
  - Built GDPR and India DPDP account deletion and data export, including children's data with parental consent.

**Rangmaati Sangrah**: https://rangmaati-sangrah.weinventify.com
- Pitch: A storefront for authentic folk paintings and GI-tagged handicrafts from Bihar.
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
**Backend (`backend/`, SAM, TypeScript):**
- Add `GET /status` to the existing contact service.
- Use a **hard-coded allowlist** of exactly these URLs, and never take a URL from the request:
  - Desi Tongue API: `https://desitongue.weinventify.com/api/health`
  - Rangmaati Sangrah API: `https://rangmaati-sangrah.weinventify.com/api/health`
  - Portfolio contact API: this function's own health check. Report it as up without making a network call.
- Check them in parallel with a **3 s timeout** each. Return `[{ id, name, up: boolean, httpStatus, latencyMs, checkedAt }]`. Don't pass upstream response bodies through.
- Treat any non-2xx response as `up: false`. Desi Tongue currently returns **503** (`database: unavailable`), so it must show as down. Don't hide that.
- Cache results in memory for 60 s, and send `Cache-Control: public, max-age=60`.
- Use the same CORS origin as `/contact` (`ALLOWED_ORIGIN`). Add no new IAM permissions.
- Add Vitest tests for: all up, one down, a timeout, a non-2xx response, the cache being hit, and a request containing a URL being ignored.

**Frontend:**
- Fetch `/status` once on load and again every 60 s while the tab is visible.
- Show one row per service with a dot (green, red, or grey for unknown), the latency and a relative "checked X ago" time.
- If the status call fails, show "Status unavailable" and keep the rest of the page working.

**Maintenance signals** (static, in the data file): the last notable upkeep for each project, e.g. "Oct 2026: fixed a ReDoS that CodeQL found in contact validation; pinned the PR-Agent action; tightened IAM". Use only facts from these repos' git logs.

## 3. Engineering notes
Three short cards, each with a title, a 2–3 sentence summary and a "what I learned" line:
- **SnapStart: green tests, broken production.** Source: desi-tongue PR #21 and #22.
- **A regex that could hang my Lambda.** Source: Portfolio commit `eff2057` (98 KB of input took about 3 s; after the fix, 977 KB takes about 5 ms).
- **The GitHub OIDC subject that never matched.** Source: desi-tongue PR #4.

There's no blog backend. The text lives in the data file.

## Out of scope / don't
- Don't name work employers' clients or products in this section. Leave the Experience section as it is.
- Don't change the deploy workflows, CDK stack or IAM roles, apart from wiring the new route in `template.yaml`.
- Don't add analytics, trackers or new dependencies without asking.

## Done when
- [ ] `cd frontend && npm run build` and `npm test` pass. `cd backend && npm test` passes.
- [ ] `sam validate` passes for `backend/template.yaml`.
- [ ] The section looks right in dark and light themes, at 375 px, 1280 px and 2560 px wide.
- [ ] The status board shows Desi Tongue as **down** while it returns 503.
- [ ] The PR description lists what changed and how you tested it.
