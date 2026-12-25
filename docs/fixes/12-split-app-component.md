# Fix #12: split the single App component into section components

**Branch:** create `refactor/split-app-component` from the latest `main`. Commit locally and **don't push**; the reviewer (Claude) pushes after checking.
**Review item:** #12 in `docs/reviews/2026-12-20-codebase-review.md`.

## The rule for this whole fix: refactor only, nothing visible changes
- The rendered site must look and behave **exactly** the same, in both themes, on desktop and mobile.
- Same text, same markup, same class names, same `id`s (`#about`, `#tech`, the SVG path ids, the form field ids), same animations, same timings.
- **Don't** fix copy, restyle anything, change the contact API URL logic (that's fix #11), or upgrade packages.
- `*ngIf` and `[ngClass]` may stay as they are. Converting them to `@if` is allowed only where you're moving that markup anyway, and only if the output is identical.
- The reviewer compares before and after screenshots of every section in both themes and at both widths, and runs the contact form end to end.

## Today
All in `frontend/src/app/`:
- `app.ts`: 409 lines
- `app.html`: 1,197 lines
- `app.css`: 1,659 lines

Together they hold the header, the 8 sections, the footer and the theme modal. The theme `localStorage` try/catch appears three times. `@angular/router` is a dependency, but nothing uses it.

## Target structure
Use standalone components with `ChangeDetectionStrategy.OnPush` and signals, under `frontend/src/app/`:

| Path | Takes from today's files |
|---|---|
| `core/theme.service.ts` | `theme` signal, saved-theme read, `toggleTheme`, `selectInitialTheme` (persist + close animation), `showThemePrompt`, `themePromptClosing`, and the effect that toggles `body.light-theme` |
| `layout/header/` | `<header>`: logo, nav links, theme toggle, mobile menu. Owns `mobileMenuOpen` |
| `layout/footer/` | `<footer>` |
| `layout/theme-prompt/` | the theme selection modal (`@if (showThemePrompt())` block) |
| `sections/hero/` | `.hero-sec` |
| `sections/about/` | `#about` |
| `sections/tech/` | `#tech`, with its `activeTab` |
| `sections/playground/` | `#playground` shell and tab bar, with `activePlaygroundTab` |
| `sections/playground/architecture/` | Architecture Flow tab |
| `sections/playground/calculator/` | Savings Calculator tab: its signals and computeds |
| `sections/playground/api-client/` | Mock API Client tab: its signals, `updateApiResponse`, `triggerApiRequest` |
| `sections/playground/pipeline/` | CI/CD Pipeline tab: its signals, timers, `triggerPipelineDemo`. Clears timers in `ngOnDestroy` |
| `sections/experience/` | `#experience` |
| `sections/certifications/` | `#certifications` |
| `sections/hosting/` | `#hosting` with `hoveredHostingNode` |
| `sections/contact/` | `#contact`: form signals, `formStartedAt`, honeypot, validation, `onSubmit`, `contactApiUrl` (moved unchanged), `contactEmail` |

- Each component gets its own `.ts`, `.html` and `.css`. Selectors are `app-<name>` (for example `app-hero`, `app-playground-calculator`).
- `app.html` becomes the header, `<main>` with the sections in today's order, the footer and the theme prompt.
- `App` itself keeps only the scroll-lock effect.

### Shared state
- **Scroll lock:** the `body.modal-active` effect depends on both `showThemePrompt` (ThemeService) and `mobileMenuOpen` (header).
  - Put `mobileMenuOpen` in a small `core/ui-state.service.ts`, or in `ThemeService` if you prefer. The header uses it, and `App` keeps the one effect that reads both.
  - **Don't** split this into two effects that fight over the class.
- **Theme toggle:** the header injects `ThemeService` for `theme()` and `toggleTheme()`. The theme prompt injects it for `selectInitialTheme()`.
- **`localStorage`:** one private `ThemeService` helper does all access, with a single try/catch for get and one for set. This replaces the three duplicated blocks. Behaviour stays the same: an invalid or missing saved value shows the prompt.
- **Document access:** use `inject(DOCUMENT)`, not constructor `@Inject`.

### Content data
Move long hard-coded content arrays and objects into typed `*.data.ts` files next to their component. Examples:
- the mock API responses in `api-client`
- the pipeline `logSteps`
- tech tab lists or experience entries, **only** if they're already data-like in the template or class

**Don't** turn static template markup into `@for` loops just to create data files. Templates that are plain markup today stay plain markup.

## CSS: where each rule goes
1. Rules used by **one** component move into that component's `.css`.
2. Rules shared by several components move to `src/styles.css` (global), grouped under a `/* Shared */` comment. Examples:
   - `.container`
   - section headings
   - `.glass-card`
   - buttons
   - `.tab-btn`
   - general section spacing
   - responsive rules that touch several components

   Keep their order relative to each other. Specificity and cascade order matter here.
3. **Theme selectors:** component styles are encapsulated, so selectors that start with `body.light-theme` or `body.modal-active` won't match inside a component stylesheet.
   - In a component `.css`, rewrite them as `:host-context(body.light-theme) .x`, or move them to `styles.css`.
   - `app.css` has 5 such selectors today. Check every one.
4. A media query that covers several components is split: each component gets the matching block for its own selectors.
5. No component stylesheet may exceed the `anyComponentStyle` budget in `angular.json` (warning at 32 kB). Don't change the budgets.
6. When you're done, `app.css` should be empty or nearly empty. Delete it if it's empty, and remove its `styleUrl`.

## Dependencies
- Remove `@angular/router`, using `npm uninstall @angular/router` in `frontend/` so `package-lock.json` updates. Nothing imports it, and `app.config.ts` doesn't provide routes.
- No other dependency changes.

## Tests
- Move the existing tests in `app.spec.ts` to the component that now owns the behaviour, with the same assertions:
  - mobile menu → header
  - contact form validation and whitespace handling → contact
  - "should create" and "render title" stay in `app.spec.ts`
- Add small specs:
  - **`ThemeService`:**
    - a saved `light` value sets the theme and hides the prompt
    - no saved value shows the prompt
    - `toggleTheme` persists the value
    - a throwing `localStorage` doesn't throw
  - **Calculator:** with default inputs, `annualSavings` equals `((8*144)+(12*23)+(4*260) - round(that*0.72)) * 12`
  - **Pipeline:** use fake timers. `triggerPipelineDemo` ends in `success` with 14 log lines, and destroying the component clears pending timers.
  - **App:** renders all section hosts in order (header, hero, about, tech, playground, experience, certifications, hosting, contact, footer).

## Done when
- [ ] `cd frontend && CI=true npm test -- --watch=false` passes. Report the count; it was 7.
- [ ] `cd frontend && CI=true npm run build` passes with **no new budget warnings**. Paste the bundle size lines and compare the initial total with `main`.
- [ ] Every `app.ts` member is either moved into the component that owns it or deleted because it moved. `grep -rn "@Inject(" src/app` prints nothing.
- [ ] `grep -rn "localStorage" src/app --include=*.ts | grep -v spec` matches only `core/theme.service.ts`.
- [ ] `grep -rn "@angular/router" src package.json` prints nothing.
- [ ] `git diff main --stat` touches only `frontend/` files.
- [ ] Run `ng serve` and check by hand:
  - both themes
  - the theme prompt on first visit (clear `localStorage`)
  - mobile menu at 375 px width
  - all 5 tech tabs and all 4 playground tabs
  - the calculator sliders
  - the API client
  - the pipeline run
  - hovering the hosting diagram
  - contact form validation errors (don't submit to the live API)

  Say in your report that you did this.
- [ ] Commit in logical steps, for example: services, then layout, then sections, then CSS, then tests, then router removal. Use `refactor(frontend): …` messages. Not pushed.
