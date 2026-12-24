# Portfolio codebase review: 2026-12-20

**Reviewer:** Claude. **Implementer:** Antigravity.
**Baseline:** `main` @ `2fbb4c3`. Backend tests pass (16), frontend tests pass (7), `ng build` passes, and the IaC type-checks.
Fix these in order, one PR per group, and don't mix them with the Projects section work (`docs/specs/projects-section.md`).

---

## P0: the live site isn't served the way the IaC describes

### 1. The home page is served through CloudFront's error path
`curl -I https://aditya.weinventify.com/` returns `x-cache: Error from cloudfront` with `server: AmazonS3`, while `/index.html` returns `Hit from cloudfront`. The live distribution has no working default root object. S3 returns 403 for `/`, and the "403 → /index.html, 200" fallback hides it. Effects:
- Every home-page visit is an error response, cached for only 10 s (`ttl` on `errorResponses`), so most visitors miss the cache.
- **Every URL returns 200** (`/nope`, `/robots.txt` and so on all return index.html). These are soft 404s, which hurts SEO, and there's no real robots.txt.

**Cause:** `iac/cdk.json` sets `distributionId`, `bucketName` and `distributionDomainName`, so `PortfolioStack` takes the *reuse existing* branch. It **imports** a hand-made distribution and bucket. None of the distribution settings in `portfolio-stack.ts` (OAC, default root object, TLS policy, error responses) apply to the live site. The README describes infrastructure that isn't what's running.

**Fix (choose one, and ask the owner first):**
- (a) Recommended: let CDK own the distribution. Create the managed distribution, move the domain alias onto it, then delete the hand-made one. Until then, run `aws cloudfront get-distribution-config --id E2GV3YO0H8G1TK` and set `DefaultRootObject: index.html` by hand.
- (b) Keep the import, but write the README honestly ("distribution managed outside CDK").

Then, since the site has no Angular router, remove the 403/404 → index.html rewrites (or keep only 404 → a real `404.html`). Add `public/robots.txt` and `public/sitemap.xml`.

### 2. No security headers on the live site
The response has no `Strict-Transport-Security`, `Content-Security-Policy`, `X-Content-Type-Options`, `X-Frame-Options`/`frame-ancestors` or `Referrer-Policy`. Add a `cloudfront.ResponseHeadersPolicy` to the managed distribution. The CSP must allow `fonts.googleapis.com`, `fonts.gstatic.com` and the contact API origin in `connect-src`, or better, self-host the fonts (see #12).

---

## P1: security and privacy

### 3. The backend deploy role can give itself admin
In `iac/lib/portfolio-oidc-stack.ts`, the backend role has `iam:CreateRole`, `iam:PutRolePolicy` and `iam:PassRole` on `role/portfolio-*` with **no condition**. `AttachRolePolicy` is limited to the Lambda basic and VPC policies, but `PutRolePolicy` (inline) isn't. So a workflow running on `main` could create `portfolio-x` with an inline `*:*` policy, pass it to a `portfolio-*` Lambda, and act as admin. **Fix:** add a permissions boundary. Require `iam:PermissionsBoundary` on `CreateRole` and `PutRolePolicy`, and set the boundary in `template.yaml` (`PermissionsBoundary` under Globals). Also limit `PassRole` with `iam:PassedToService = lambda.amazonaws.com`.

### 4. The frontend role's tight scoping mostly does nothing
The frontend role can `sts:AssumeRole` into `cdk-*-deploy-role-*`. With default bootstrapping, that role deploys through the CloudFormation execution role, which has **AdministratorAccess**. The carefully scoped S3 and CloudFront statements don't limit anything. **Fix:** re-bootstrap with `--cloudformation-execution-policies` set to a least-privilege policy (S3, CloudFront, Route 53 and the stack's own resources only). Otherwise drop the extra statements and document that CDK deploys run as admin.

### 5. Personal email and phone number in a public repo
- `ka09934147002@gmail.com` is hard-coded in `backend/src/index.ts:8`, in the `backend/template.yaml` default and in `frontend/src/app/app.ts:385`, so spammers can scrape it from GitHub.
- **Fix:** remove the defaults, require `RecipientEmail` as a deploy parameter (a GitHub secret), and show the network-error message without the address (or with `contact@weinventify.com`).
- Also confirm with the owner that the WhatsApp number in `app.html` (`wa.me/91…`) is meant to be public.

### 6. Contact form: one spammer blocks everyone, and there's no bot check
The stage-wide throttle is POST `/contact` at 1 rps with a burst of 1, and it applies to **all callers together**. One script sending 1 rps locks real visitors out, and 429 is the only defence. **Fix:**
- Add a hidden honeypot field. Accept it silently and drop the message if it's filled in.
- Add a minimum time-to-submit check.
- Optionally, a per-IP rate-based rule in AWS WAF, if the cost is acceptable.
- Request SES production access so you're not tied to the sandbox's 1/s rate.

### 7. Third-party actions pinned to movable tags
`actions/checkout@v4`, `setup-node@v4`, `configure-aws-credentials@v4`, `setup-sam@v2`, `upload/download-artifact@v4`, and `checkout@v7` in codeql (which doesn't match the other workflows). The jobs that use them can assume AWS roles. **Fix:** pin every action to a full commit SHA with a `# vX.Y.Z` comment, as `pr-agent.yml` already does. Add Dependabot for `github-actions`.

### 8. `id-token: write` is granted to the whole backend workflow
`deploy-backend.yml` sets it at the top level, so the PR test job gets it as well. **Fix:** set `permissions: contents: read` at the top level, and `id-token: write` only on the deploy job, as `deploy.yml` does.

---

## P2: reliability and maintainability

### 9. Errors go unnoticed
If SES fails, the visitor sees "try again" and the message is lost. There's no alarm. **Fix:**
- Log the payload metadata (not the message body) at error level.
- Add a CloudWatch alarm on Lambda `Errors > 0` and API 5XX, sending to SNS → email.
- Optionally, write failed messages to an SQS DLQ or DynamoDB so nothing is lost.
- Add `GatewayResponses.DEFAULT_5XX` with CORS too (only `DEFAULT_4XX` has it now).

### 10. Prod bucket set to `DESTROY` + `autoDeleteObjects`
`portfolio-stack.ts:63-64`. One accidental `cdk destroy` or replacement wipes the site. **Fix:** `RETAIN` and no auto-delete for prod (make it configurable for dev stacks).

### 11. Hard-coded API URL and an unused `__ENV` hook
`app.ts:91` hard-codes `f50b2igl9b.execute-api…`, and nothing ever sets `window.__ENV`. **Fix:** use Angular `environment.ts` / `fileReplacements`, or have the pipeline write the SAM output `ContactApiEndpoint` into a `config.json` at deploy time. Better still, route `/api/*` through CloudFront to API Gateway, as desi-tongue does. That makes the request same-origin, so no CORS, a stable URL, and the CSP stays simple.

### 12. One component holds the whole site
`app.ts` (398 lines), `app.html` (1,184 lines) and `app.css` (1,650 lines) cover nine sections. **Fix:** split into standalone components per section (hero, about, tech, playground (with its four tabs), experience, certifications, hosting, contact, theme-prompt), with content in typed `*.data.ts` files. Use `inject(DOCUMENT)` instead of constructor `@Inject`. Combine the three duplicated `localStorage` try/catch blocks into one `ThemeService`. Remove the unused `@angular/router` dependency, or use it.

### 13. Duplicated validation rules
The email regex and the length limits (100/254/5000) are defined separately in the frontend and backend. **Fix:** share one `contact-rules.ts` (both sides are TypeScript), or at least add a test that both regexes behave the same.

---

## P3: UX, accessibility and SEO

14. **Theme prompt modal on first visit** blocks the page before the visitor sees anything. Default to `prefers-color-scheme` and keep the toggle. Also set the theme class in an inline `<head>` script so there's no flash of the dark theme.
15. **Accessibility:**
    - The theme modal and mobile drawer have no `role="dialog"`, `aria-modal`, focus trap or Esc-to-close.
    - The hosting diagram only reacts to `(mouseenter)`, so keyboard and touch users can't explore it. Add `tabindex="0"` with `(focus)`/`(click)`, and `aria-label`s on the 59 inline SVGs, or `aria-hidden` on decorative ones.
    - There's no `prefers-reduced-motion` handling.
    - Run Lighthouse and axe and fix contrast in the light theme.
16. **SEO and sharing:** there's no `<meta name="description">`, Open Graph or Twitter tags, social preview image, canonical link or JSON-LD `Person`. A LinkedIn share currently shows a bare link.
17. **No GitHub link** anywhere on a developer portfolio. Add the profile (`Kumar2106`) to the hero and contact sections.
18. **The Playground is presented as real.** The "28% savings" calculator, a made-up Jenkins/ECS pipeline, and an account ID `123456789012` in the logs. Label it clearly as an interactive demo, or link each tab to real work. Remove "Jenkins Pipeline run #412"-style fake specifics.
19. **Google Fonts** blocks rendering and sends a request to a third party. Self-host the two fonts (woff2, `font-display: swap`) and subset them.

---

## P4: tests and tooling

20. Frontend tests (7) only cover the contact form and the menu. Add tests for the theme persistence, the API simulator responses and the pipeline timers being cleared on destroy. Add a Playwright smoke test (page loads, no console errors, contact form → mocked 200) to `deploy.yml` after publishing.
21. Add the `npm test` for `iac/` with CDK assertions (for example, the bucket blocks public access and the distribution has the headers policy) so the P0/P1 fixes stay fixed.
22. There's no lint step (`ng lint` / ESLint) and Prettier isn't wired into CI. Add `npm run lint` and a format check to the PR workflows.
23. Node 22 in CI and Lambda (`nodejs22.x`) while desi-tongue is on 24. Upgrade both when Lambda supports it, and keep them in step.
24. `deploy-aws.sh` and `deployment_guide.md` duplicate the CI deploy and may drift. Keep one documented local path, or delete the script.

---

## Not a code issue, but noted
- `backups/` (105 MB of old project zips) is gitignored and local only. It's fine, but it isn't backed up anywhere. Move it out of the repo folder.
