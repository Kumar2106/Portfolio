# Fix #14: follow the OS theme on first visit, and remove the theme prompt

**Branch:** create `fix/theme-default` from the latest `main`. Commit locally and **don't push**; the reviewer (Claude) pushes after checking.
**Review item:** #14 in `docs/reviews/2026-12-20-codebase-review.md`.

## The problem
- On a first visit, a modal asks the visitor to pick a theme. It covers the page and locks scrolling before they have seen anything.
- The theme defaults to dark, whatever the visitor's OS prefers.
- The theme class is set by Angular after it boots, so a visitor with a saved light theme sees the dark theme first.

## What changes for visitors
- **First visit, nothing saved:** no modal. The site uses the OS preference (light or dark), and follows a live OS change until the visitor uses the header toggle.
- **Returning visitor with a saved theme:** exactly the saved theme, as today. The key (`user-theme`) and values (`light`, `dark`) don't change.
- **Header toggle:** works as today and is the only thing that saves a choice. After a toggle, the site stops following the OS. There is no "back to system" control; that is accepted to keep the change small.
- **No flash:** the right theme is set before the first paint.
- **Nothing else looks different** in either theme.

## Design: class on `<html>`, set by an inline `<head>` script
Three designs were prototyped and tested in headless Chrome with the stylesheet delayed by 1.5 s:

| Design | Result |
|---|---|
| Inline `<head>` script sets the class on `<html>`; three CSS selectors renamed | **Chosen.** Correct colour from the first paint, no transition on `body`. |
| `<head>` script with a `MutationObserver` that classes `<body>` when the parser creates it | Also clean, but a bigger script, timing-dependent, and measured only in Chrome. |
| Script as the first child of `<body>` | **Rejected: it flashes.** The script waits for the stylesheets above it, and Chrome paints the dark body first. |

Two facts drive the design:
- `document.body` doesn't exist while a `<head>` script runs, so the class moves from `<body>` to `<html>`.
- **Critical CSS inlining has to be turned off.** With `inlineCritical: true`, the build inlines only the rules that match the static HTML. The class isn't in the static HTML, so every `light-theme` rule is dropped from the inlined block and arrives later with the async stylesheet. A light visitor would still paint dark first, wherever the script sits. This was confirmed on a build.

## 1. `frontend/src/index.html`
Add this immediately after the `<meta name="viewport">` line, above the favicon and font links:

```html
  <!-- Sets the theme class before first paint: saved choice, else the OS preference. Mirrors
       ThemeService (src/app/core/theme.service.ts); keep the two in step. It must stay above the
       stylesheet links so it never waits on them, and inlineCritical must stay false in
       angular.json, or light visitors paint dark first. A future CSP needs this script's sha256
       hash in script-src, recomputed whenever a byte of it changes. -->
  <script>(function(){try{var t;try{t=localStorage.getItem('user-theme')}catch(e){}if(t!=='light'&&t!=='dark')t=matchMedia('(prefers-color-scheme: light)').matches?'light':'dark';if(t==='light')document.documentElement.classList.add('light-theme')}catch(e){}})()</script>
```

- Copy the script byte for byte. The inner `try` keeps a blocked `localStorage` from skipping the OS check.
- Don't add `<meta name="color-scheme">` or the CSS `color-scheme` property. Either would restyle native controls and scrollbars, which is a visible change.

## 2. `frontend/angular.json`
In `projects.*.architect.build.configurations.production.optimization.styles`, change `"inlineCritical": true` to `false`. Change nothing else.

- Cost: `styles-*.css` (8.6 kB raw, about 2 kB transferred, same origin) becomes a normal render-blocking link. The Google Fonts stylesheet already blocks rendering.
- Side benefit: the build no longer injects its own inline script and inline `<style>`, so the page has exactly one inline script for a future CSP to allow.

## 3. `frontend/src/styles.css`
Rename exactly three selectors (near lines 64, 209 and 221):

| From | To |
|---|---|
| `body.light-theme {` | `html.light-theme {` |
| `body.light-theme .gradient-text-blue {` | `html.light-theme .gradient-text-blue {` |
| `body.light-theme .gradient-text-orange {` | `html.light-theme .gradient-text-orange {` |

- Change the comment above the first one to: `/* Light Theme Variables. The class sits on <html> so the inline script in index.html can set it before <body> exists; ThemeService keeps it in sync after boot. */`
- Change the comment above `body.modal-active` to `/* Scroll lock while the mobile menu is open */`. The `body.modal-active` rule itself stays on `body`.
- **Don't touch** the five `body.light-theme …` rules in `hosting.css` (4) and `header.css` (1), or their NOTE comments. They never matched and still don't.

## 4. `frontend/src/app/core/theme.service.ts`
Replace the class body so that:

- `PROMPT_CLOSE_MS`, `showThemePrompt`, `themePromptClosing` and `selectInitialTheme` are removed.
- A private `hasExplicitChoice = false` flag is added. It becomes `true` when a valid saved theme is read, and in `toggleTheme()` **before** the signal is set.
- The constructor: a saved `light` or `dark` wins. Anything else (nothing saved, an invalid value, storage missing or throwing) calls `followSystemTheme()`. Nothing is written to storage on a first visit.
- `followSystemTheme()` is wrapped in one `try/catch`:
  - guard `typeof window.matchMedia === 'function'`; if it's missing, stay on dark
  - set the signal from `matchMedia('(prefers-color-scheme: light)').matches`
  - register the listener with an optional call, `query.addEventListener?.('change', …)`, and update the signal only while `hasExplicitChoice` is `false`
  - don't add listener removal; the service is a root singleton
- The effect becomes: `this.document.documentElement.classList.toggle('light-theme', this.theme() === 'light');`
- `readSavedTheme` and `saveTheme` are unchanged, apart from the first one's comment saying "fall back to the OS preference".
- The class doc comment says: the theme is the saved choice, else the OS preference, else dark; only the header toggle saves; the inline script in `index.html` applies the same rule and the two must stay in step; the service is created because `Header` injects it.

Don't reformat the rest of the file.

## 5. Remove the prompt
- Delete the folder `frontend/src/app/layout/theme-prompt/` (three files).
- `app.html`: remove `<app-theme-prompt />` and the blank line before it.
- `app.ts`: remove the `ThemePrompt` import and its `imports` entry, and the `ThemeService` import and injection. The scroll-lock effect becomes `const active = this.uiState.mobileMenuOpen();`, with the comment "Lock page scroll while the mobile menu is open".

## 6. Tests
**`frontend/src/app/core/theme.service.spec.ts`:** replace the file with `docs/fixes/reference/14-theme.service.spec.ts.txt`. It passed against the prototype (40 tests in the whole suite). It has:
- `stubStorage()` and `stubSystemTheme()` helpers. jsdom has no `matchMedia`, so the helper installs one with `vi.stubGlobal` and can fire a live change.
- Service tests: saved light and saved dark beat the OS; nothing saved follows the OS and writes nothing; an invalid saved value is ignored; live OS changes are followed until the first toggle; the toggle persists; `matchMedia` missing or throwing gives dark; `localStorage` missing or blocked follows the OS, and an unsaved toggle still holds for the session.
- A `pre-paint script in index.html` block. It imports `index.html` as text, checks there is exactly one inline script, in `<head>`, above every stylesheet, then runs the script over nine saved/OS combinations and expects the `<html>` class to equal `ThemeService.theme()`. This is the test that stops the script and the service drifting apart. Keep it; if the text import ever breaks, load the file another way.

If section 4's optional-call guard makes a test in that file wrong, fix the test, not the guard.

**`frontend/src/app/app.spec.ts`:**
- Remove `'app-theme-prompt'` from the expected host list.
- In the mobile-menu scroll-lock test, remove the `localStorage` stub, its comment, and the `vi.unstubAllGlobals()` at the end.
- Add `should not lock page scroll on a first visit`: stub an empty `localStorage`, create the app, expect `document.body` not to have `modal-active`.
- Add `afterEach(() => vi.unstubAllGlobals())` to the file, so a failed assertion can't leak a stub.

## Out of scope
- Accessibility of the mobile drawer, reduced motion and contrast (finding #15).
- Any CSP or header change (findings #1 and #2).
- A "follow system" control, `color-scheme`, and syncing the theme across tabs.
- Reformatting files with Prettier.

## Done when
Run each of these and paste the output.

1. `cd frontend && CI=true NG_CLI_ANALYTICS=false npm test -- --watch=false` passes. It was 25 tests; expect about 40.
2. `CI=true NG_CLI_ANALYTICS=false npm run build` passes with no warnings.
3. `npx tsc -p tsconfig.app.json --noEmit` and `npx tsc -p tsconfig.spec.json --noEmit` both exit 0.
4. In `dist/portfolio-app/browser/index.html`:
   - exactly one inline `<script>`, in `<head>`, above every stylesheet link, byte-identical to the source
   - a plain `<link rel="stylesheet" href="styles-….css">`, no inlined `<style>` block and no `media="print"` link
5. `grep -rn "theme-prompt\|showThemePrompt\|selectInitialTheme" frontend/src` prints nothing.
6. `grep -rn "light-theme" frontend/src --include=*.css` shows three `html.light-theme` selectors in `styles.css`, and the five untouched `body.light-theme` rules in `hosting.css` and `header.css`.
7. Mutation check: rename the class inside the inline script, confirm the drift tests fail, then revert.
8. Flash probe, if Google Chrome is installed: copy `docs/fixes/reference/14-flash-probe.mjs.txt` to a temp folder as `probe.mjs` and run `node probe.mjs <absolute path to dist/portfolio-app/browser> 1500 3000`. Pass the two delays as separate arguments. For all four scenarios, the first sampled pixel is already the right theme's colour and the list of transitions on `body` is empty.
9. `git diff --stat main` lists only: `frontend/src/index.html`, `frontend/angular.json`, `frontend/src/styles.css`, `frontend/src/app/core/theme.service.ts`, `frontend/src/app/core/theme.service.spec.ts`, `frontend/src/app/app.ts`, `frontend/src/app/app.html`, `frontend/src/app/app.spec.ts`, and the three deleted files under `frontend/src/app/layout/theme-prompt/`.

## Not covered by these checks
- Safari, Firefox and real devices. The prototypes were measured in Chrome only.
- The light-theme scrollbar colour after the class moves to `<html>`. It should be unchanged, because the scrollbar rules read variables that `body` inherits; check it by eye in Chrome and Safari.
- A pixel comparison of the two themes before and after.
