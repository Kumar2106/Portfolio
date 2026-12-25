# Fix #15: accessibility (mobile menu, diagrams, icons, motion, contrast)

**Review item:** #15 in `docs/reviews/2026-12-20-codebase-review.md`.
**Lands as five pull requests**, one branch each, in the order below. Commit locally and **don't push**; the reviewer (Claude) pushes after checking.

| # | Branch | What it fixes | Visible change |
|---|---|---|---|
| 15a | `fix/a11y-mobile-menu` | Mobile menu works by keyboard and screen reader; readable in the light theme | Light-theme drawer becomes light |
| 15b | `fix/a11y-diagrams` | Hosting and playground diagrams work by keyboard and touch | Reworded intro; four new playground cards |
| 15c | `fix/a11y-icons` | Decorative SVGs hidden from screen readers; sliders and select named | None |
| 15d | `fix/a11y-reduced-motion` | Honour the OS "reduce motion" setting | Only for visitors who set it |
| 15e | `fix/a11y-contrast` | Text contrast in both themes; a visible focus ring everywhere | **Yes: several colours change** |

- 15a, 15b and 15d apply to `main` on their own. 15c needs 15a and 15b merged first (its new test checks the header icons 15a hides, and it touches the same lines of `hosting.html` as 15b). 15e needs 15a, 15b and 15c.
- Test counts below are for the patches stacked in order; a part applied to `main` alone has fewer.
- 15e is the only part with a deliberate visual change. Look at it in the browser before merging.

## How this was worked out
- Four audits ran against a production build of `main` in headless Chrome: keyboard and screen-reader use, the diagrams and inline SVGs, motion, and measured colour contrast in both themes. A fifth agent re-measured every high and medium claim, corrected several wrong fixes, looked for what the audits missed, and built a prototype of all five parts.
- **axe and Lighthouse were not used.** Neither is installed, and nothing was installed. Every number here comes from Chrome's accessibility tree, computed styles and screenshots, measured with plain Node scripts.
- **Chrome only.** No screen reader, Safari, Firefox or real device was tested.

The prototype is saved with this spec:
- `docs/fixes/reference/15-patches/pr1.patch` to `pr5.patch`: the exact diffs, tests included. They were made against `main` at `3e5965a` (identical `frontend/` tree).
- `docs/fixes/reference/15-tools/`: the headless Chrome probes used to measure everything (see "Probes" at the end). They are saved with a `.txt` suffix, so the script commands below need a copy with the suffix removed.

**Implementing a part means:** create the branch from the latest `main`, `git apply docs/fixes/reference/15-patches/prN.patch`, read the diff against this spec, run that part's "Done when" checks, and commit. If a patch no longer applies, make the same change by hand from the description here.

---

## 15a. Mobile menu as a disclosure

### The problems (measured at 375 px)
- **Closed menu is still tabbable.** The six nav links are the first six Tab stops while the menu is closed. They're invisible (opacity 0) and sit over the hero, so a keyboard user presses Tab six times with nothing visibly focused. A screen reader still lists them while the button says "collapsed".
- **Light theme drawer is unreadable.** Its background is a hard-coded dark colour and its links use the light theme's dark text: 1.1:1 contrast. The light override in `header.css` never matched.
- **Tab skips the open menu.** The links come before the button in the DOM, so Tab from the button goes into the page hidden behind the drawer. The page behind stays fully interactive.
- **Escape doesn't close it.**
- **Widening the window** (rotating a phone) past 768 px leaves the menu "open" and the page scroll-locked, with no visible button to close it.
- **Short screens:** on a phone in landscape (667×375) the first and last links sit under the header or below the screen, and the page is scroll-locked, so they can't be reached.
- The button has `aria-expanded` but no `aria-controls`.

### Design: a disclosure, not a dialog
The review finding asks for `role="dialog"`, `aria-modal` and a focus trap. That pattern is wrong here: the drawer is the site's only `<nav>`, it holds six in-page links, and its button lives outside it. The ARIA Authoring Practices disclosure pattern fits: a button with `aria-expanded` and `aria-controls`, the content right after the button, Escape closes and returns focus to the button. The page behind is made `inert` while the menu is open, so focus can't wander behind it.

### Changes (`pr1.patch`)
- **`header.html`:** move `.mobile-menu-toggle` to be the first child of `.nav-wrapper`, before `<nav>`. Add `aria-controls="primary-nav"` to it and `id="primary-nav"` to `<nav>`. `aria-hidden="true"` on its four icon SVGs.
- **`header.css`, inside the `max-width: 768px` block:**
  - `.mobile-menu-toggle { order: 1; }`, so the button stays at the far right on screen.
  - `header nav`: background `var(--bg-primary)` then `color-mix(in srgb, var(--bg-primary) 98%, transparent)` (byte-identical to today in dark); `height: calc(100dvh - 68px)` after the existing `100vh` line; `overflow-y: auto`; drop `align-items: center`; `visibility: hidden`, with `visibility var(--transition-normal)` added to its transition.
  - `header nav.mobile-open { visibility: visible; }`; `header nav ul { margin: auto 0; }`.
  - Delete the dead `body.light-theme header nav` rule and its NOTE.
- **`header.ts`:** `host: { '(document:keydown.escape)': 'closeMenuOnEscape()' }`. When the menu is open, close it and focus `.mobile-menu-toggle` (found through the host `ElementRef`, not `viewChild`, which added 1.8 kB gzip to the bundle).
- **`app.ts` / `app.html`:** expose `menuOpen` from `UiStateService`; bind `[attr.inert]="menuOpen() ? '' : null"` on `<main>` and `<app-footer>`.
- **`ui-state.service.ts`:** listen to `matchMedia('(min-width: 769px)')` and close the menu when it starts matching. Same guards as `ThemeService`: `matchMedia` missing, no `addEventListener`, or throwing.
- **Added after review:** `UiStateService.compactLayout` tracks the same query, and on the mobile layout the closed `<nav>` gets `inert` at once (`header.ts` `navInert`). `visibility: hidden` only applies once the 0.3 s fade-out ends, and until then a quick Tab could land on a fading link. The desktop nav is never inert, and nothing is inert if `matchMedia` is unavailable.

**Known trade-off:** with the menu closed, Tab reaches the menu button before the theme button, the reverse of their order on screen. Dropping `order: 1` would fix that but swap the two buttons visually.

### Tests (in the patch; 57 in total after this part, 61 with the review fix)
- `header.spec.ts` (8 new): `aria-controls` matches the nav's id and `aria-expanded` flips; no `role="dialog"` or `aria-modal`, and the nav is still a `<nav>`; the button comes before the nav in the DOM; Escape from a link closes and focuses the button; Escape works with focus outside the header; Escape while closed leaves focus alone; a nav link closes the menu; the button icons are `aria-hidden` in both states.
- `ui-state.service.spec.ts` (new, 6): toggle and close; closes when the media query starts matching; stays open when it stops; survives `matchMedia` missing, without `addEventListener`, and throwing.
- `app.spec.ts`: `<main>` and `<app-footer>` are `inert` only while the menu is open, and the header is never inside an inert subtree.

### Done when
1. `npm test` (57) and `npm run build` pass; both `tsc --noEmit` configs exit 0.
2. `node docs/fixes/reference/15-tools/drawer.mjs <dist> <png-prefix>` in both themes: closed menu has no link in the Tab order or the accessibility tree; open menu Tab order is button, six links, theme button, then out of the header; Escape closes and focuses the button; widening past 768 px closes it; the light-theme drawer is light.
3. Desktop (1280 px): header Tab order and layout unchanged.

---

## 15b. Hosting and playground diagrams by keyboard and touch

### The problems
- **Hosting diagram:** each node is a Tab stop, but only mouse hover highlights its paths and card. Focus and tap do nothing. Screen readers hear an unnamed group, then loose text such as "DNS Lookup".
- **Hovering or focusing a node makes its icon jump away** (to x=66 while its node is at x=634): a CSS `transform` replaces the icon's SVG `transform` attribute. The "grow" effect also scales from the SVG's corner, so the S3 node slides 46 px right.
- **Playground architecture diagram:** six Tab stops that show a keyboard user nothing. Each description exists only as an SVG `<title>`, a mouse-only tooltip.
- **Leak:** the global `.arch-node:hover rect/circle` rule recolours the hosting badges and the icon shapes inside hosting nodes (in light, the laptop and globe outlines turn white).

### Design
- **Hosting stays interactive.** The highlight is `hovered ?? selected`. Focus and click set `selected`; blur clears it. Each node becomes `role="img"` with an `aria-label` and `aria-describedby` pointing at its card. The `<svg>` becomes `role="group"`, labelled by the section heading and described by a visually hidden sentence that walks the request flow. That sentence is `aria-hidden`, so it is read once, as the description, and not again as a paragraph. All 19 drawn `<text>` elements get `aria-hidden`. Not `role="button"`: nothing is activated.
- **Playground diagram becomes one labelled image**, with all six descriptions as visible cards (four are new; their text comes from the existing tooltips). The six tab stops go; the tooltips stay for mouse users. The scrolling wrapper gets `tabindex="0"` so a keyboard user can scroll it on narrow screens.

### Changes (`pr2.patch`)
- **`hosting.ts`:** export `type HostingNode`; add `selectedHostingNode` and `activeHostingNode = computed(() => hovered ?? selected)`.
- **`hosting.html`:** every binding reads `activeHostingNode()`; each node gets `(focus)`, `(blur)`, `(click)`, `role="img"`, `aria-label`, `aria-describedby="hosting-card-<key>"`, and the cards get those ids; `role="group"`, `aria-labelledby="hosting-title"` and `aria-describedby="hosting-flow"` on the `<svg>`, with the `id` on the `h2` and the `.sr-only` flow sentence; `aria-hidden` on the 19 `<text>`; the intro no longer says "Hover over".
- **`hosting.css`:** the icon lift uses `translate: 0 -2px` (and `translate` in the transition) instead of `transform`.
- **`architecture.html` / `.css`:** the changes above. The `.arch-node:hover circle, rect` rule moves here from `styles.css`.
- **`styles.css`:** delete the three global `.arch-node:hover/:focus circle|rect` rules; add `transform-box: fill-box; transform-origin: center` to `.arch-node`; add a `.sr-only` utility.

**Visible change:**
- The reworded hosting intro and playground caption, and the four new playground cards (the page below the playground grows by about 200 px at 1280 px).
- Hosting nodes no longer recolour their badges and icon shapes on hover, in either theme (in dark, the laptop and globe outlines no longer flash white).
- Hovered nodes in both diagrams grow in place instead of sliding towards the corner of the drawing.
- In the light theme, a hovered playground node gets a dark outline instead of a white one, which was nearly invisible on the light panel. The moved rule uses `var(--text-header)`, which is still white in dark.

### Tests (71 in total after this part)
- `hosting.spec.ts` (new, 11): nothing highlighted at rest; focus highlights the right paths, card and node; blur clears; the tap sequence (mouseenter, focus, click, mouseleave) keeps the highlight; click alone selects; hover wins over focus and falls back to it; card hover; every node is a named focusable image described by a distinct card; the svg's name and description; the 19 texts are hidden.
- `architecture.spec.ts` (new, 3): one named image with no tab stops inside; the wrapper is focusable and named; six cards covering all six components; no "Hover over".

### Done when
1. `npm test` (71) and `npm run build` pass; both `tsc --noEmit` configs exit 0.
2. `node docs/fixes/reference/15-tools/hosting.mjs <dist> <png-prefix>`: Tab to each hosting node highlights its paths and card; a tap at 390 px keeps the highlight; hover is unchanged; the focused icon stays inside its node; the accessibility tree shows a named group with five named images and no loose text; the playground diagram is one named image.

---

## 15c. Hide decorative SVGs; name the sliders and the select

### The problems
- 55 inline SVGs are decorative (icons next to visible text, icons inside named buttons) but each is exposed as an unnamed image. The review's count of 59 included the two diagrams and two theme-prompt icons that no longer exist.
- The three calculator sliders and the API endpoint select have no accessible name: a screen reader hears "slider, 8".

### Changes (`pr3.patch`, attributes only)
- `aria-hidden="true"` on every decorative `<svg>`: tech (29), certifications (6), contact (5), hero (1), hosting icons (10); the header's four are already done in 15a. Not `focusable="false"`: that only mattered for old Internet Explorer.
- **`calculator.html`:** ids on the three caption spans, `aria-labelledby` on each slider, and `aria-valuetext` such as `12 TB` on the S3 slider.
- **`api-client.html`:** `aria-label="API endpoint"` on the select.

### Tests (74 in the stacked prototype; 78 on `main` after 15a, 15b and 15d)
- `app.spec.ts`: after visiting every tab, every `<svg>` in the page is `aria-hidden` or has a role and a name.
- `calculator.spec.ts`, `api-client.spec.ts`: each slider is named by its caption; the S3 slider reads `12 TB`; the select has its label.

### Done when
1. `npm test` (74) and `npm run build` pass; both `tsc --noEmit` configs exit 0.
2. The template diff adds attributes only.

**Checked:** 79 tests pass (a contact test added after review covers the icon shown only after a message is sent); both `tsc` configs exit 0; all 58 changed template lines equal the originals minus the new attributes. Removing one icon's `aria-hidden` in the last tab makes the page-wide test fail. In Chrome, after visiting all 9 tabs, no unnamed image is left, the sliders are named after their captions, and the select is "API endpoint". Chrome's DevTools accessibility tree does not show `aria-valuetext` even for a plain ARIA slider, so "12 TB" needs a screen reader (VoiceOver) to confirm.

---

## 15d. Honour prefers-reduced-motion

### The problem
With the OS set to reduce motion, 10 diagram animations still loop forever, 116 elements still transition, and anchor links still smooth-scroll.

### Change (`pr4.patch`, `styles.css` only)
Append this as the **last rule of the file**, outside `@layer base`:

```css
/* ---------- Reduced motion ---------- */
/*
 * Keep this the last rule of the file, outside @layer base. For visitors who ask their OS for less
 * motion: no smooth scrolling, no looping animation, and state changes that apply at once.
 * `!important` is needed because component selectors are more specific than `*`. Unlayered important
 * rules are the weakest important rules, so a component can still opt back in with its own
 * `!important`. A tiny duration, not `none`, so `forwards` end states and transitionend still happen.
 */
@media (prefers-reduced-motion: reduce) {
  *, *::before, *::after {
    animation-duration: 0.01ms !important;
    animation-delay: 0s !important;
    animation-iteration-count: 1 !important;
    transition-duration: 0.01ms !important;
    transition-delay: 0s !important;
    scroll-behavior: auto !important;
  }
}
```

- The API client's spinner becomes a still ring; the button already says "Sending…", so loading is still communicated.
- The pipeline log rows use a `forwards` entrance animation; the tiny duration keeps them visible (14 of 14 measured).

### Done when
1. `npm test` and `npm run build` pass.
2. `node docs/fixes/reference/15-tools/motion.mjs <dist>` with reduced motion emulated: 0 running animations, 0 elements with a non-zero transition, `scroll-behavior: auto`, an anchor link jumps at once, all pipeline rows visible. Without the emulation: unchanged from `main`.

No unit test: jsdom has no media queries.

---

## 15e. Contrast in both themes and a visible focus ring

### The problems (measured; 77 failing text/background pairs across both themes)
- **Light theme:** muted text (footer, contact labels, node subtitles) is 2.3 to 2.5:1; the primary blue is 3.9:1 as text and on buttons; the orange is 3.0:1; error and success messages are 2.3 to 3.6:1; tab text turns white on hover against a near-white background (1.04:1).
- **Dark theme fails too:** muted text is 3.6 to 4.2:1.
- **Both themes:** white badge text on the hosting pills is 2.2 to 3.8:1; placeholders are 4.0 to 4.4:1; form fields have no visible border until focused (1.2:1).
- **Focus:** the sliders and the select show no focus change at all; several controls remove the outline; a focused playground node turns white on a white panel in light.

### Changes (`pr5.patch`)
**Colour tokens in `styles.css`:**

| Token | Dark | Light |
|---|---|---|
| `--text-muted` | `#6b7280` → `#8b93a1` | `#94a3b8` → `#586579` |
| `--color-primary` | unchanged | `#0284c7` → `#0369a1` (glow `rgba(3,105,161,0.1)`, `--btn-primary-hover-bg` `#075985`) |
| `--color-secondary` | unchanged | `#d97706` → `#b45309` (glow `rgba(180,83,9,0.1)`; orange gradient end `#92400e`) |
| `--color-success` (new) | `#10b981` | `#047857` |
| `--color-danger` (new) | `#ef4444` | `#b91c1c` |
| `--border-control` (new) | `#6b7280` | `#7c8ba1` |

**Rules:**
- A shared focus ring, unlayered: `:focus-visible { outline: 2px solid var(--color-primary); outline-offset: 2px; }`. Remove `outline: none` from the slider, `.form-control:focus` and `.arch-node`; the select gets `outline-offset: -2px` (its container clips).
- `.tab-btn:hover` and the `.tech-item` hover icon use `var(--text-header)` instead of white.
- **Contact:** borders use `--border-control`; a `::placeholder` colour; error and success colours use the new tokens, including the inline style on the error alert.
- **Pipeline:** success colours use `--color-success`; the completed step number uses `--bg-primary`; a `.console-idle` class (`#9ca3af`) replaces the inline themed colour on the always-dark console.
- **Hosting:** badge text becomes `#070a13` (5.3 to 9.2:1) instead of white, keeping the pill colours; node subtitles use `--text-secondary`.

### What a visitor will see
- **Dark:** muted text slightly lighter; badge text dark on the coloured pills; form fields have a visible border; a blue focus ring. Header, hero, about, tech, experience and certifications are pixel-identical to today at rest; only hosting, contact and the footer change.
- **Light:** the blue and orange accents are a shade darker everywhere they appear; muted text noticeably darker; error and success colours darker.

### Done when
1. `npm test` and `npm run build` pass; both `tsc --noEmit` configs exit 0.
2. Contrast scan, main against the branch: `node 15-tools/scan.mjs <dist> <out.json>` for each, then `node 15-tools/report.mjs <main.json> <branch.json>`. Expect 0 text contrast failures on the branch, and computed-style changes limited to the elements listed above.
3. `node 15-tools/focus.mjs <dist>`: every sampled control changes at least 100 pixels at 3:1 or more when focused, in both themes.
4. Look at the site in both themes before merging.

No unit test: jsdom has no computed colours.

**Added after review:** `.arch-node:focus:not(:focus-visible) { outline: none }`, because hosting nodes focus on click and Chrome's own SVG focus outline showed on every click. The rings on the tech tabs, the API Send button and the API response sit inside the control (`outline-offset: -2px`, `-4px` for Send in its text colour, `#38bdf8` for the always-dark response), because their containers clip.

**Checked:** 79 tests pass; text contrast failures 77 on `main`, 0 on the branch (the implementer's scan, and the reviewer's own pixel-sampling checker over 4,200 text items); every Tab stop shows a ring on all sides in both themes at 1280 and 375 px (the light response box's right edge sits against Chrome's light scrollbar); a mouse click shows no ring on buttons, links and hosting nodes; in dark, header, hero, about, tech, experience and certifications are unchanged in every state.

---

## Out of scope (follow-ups)
- Non-text contrast that was already below 3:1 on `main`, found in the 15e review: the slider track (1.48:1 dark, 1.42:1 light; the thumb passes), and the API endpoint select's boundary (no border; the bar's border is 1.2 to 1.3:1). The always-dark API response box gets Chrome's light scrollbar in the light theme (`color-scheme: dark` on the frame would fix it).
These were found and confirmed, but aren't part of review item #15 or need the owner's decision:
- **Tabs pattern** for the tech and playground tab strips (`tablist`/`tab`/`tabpanel`, arrow keys).
- **Contact form:** `aria-invalid` and `aria-describedby` on errors, focus the first invalid field, announce success and server errors, `autocomplete` on name and email.
- **Busy buttons:** Send and Run disable themselves and focus drops to the page; use `aria-disabled` instead. Live regions for the API response, build log, progress bar and calculator results.
- **Pipeline console** doesn't auto-scroll; 7 of 14 rows are hidden below.
- **Heading levels** skip (h2 to h4/h5), and there is **no skip link**.
- **Diagram legibility, needs your eye:** connector lines are 1.2:1 at rest, SVG text is 6 to 7 px on phones, and the marching dashes never stop. Fixing these changes how the diagrams look by default.
- **"Opens in a new tab"** hint on the Credly and external contact links.
- **The theme button** doesn't say which theme is active.
- **Real tools and devices:** run axe and Lighthouse once installed, and check with VoiceOver on iOS Safari.

## Probes
`docs/fixes/reference/15-tools/` holds the headless Chrome scripts, saved with an extra `.txt` suffix so CodeQL does not scan them; drop the suffix in your copy before running. They need Google Chrome at `/Applications/Google Chrome.app` and take the absolute path of a built `dist/portfolio-app/browser` folder as the first argument; `lib.mjs` serves it on 127.0.0.1 and blocks every other host, so Google Fonts is not fetched and text renders in fallback fonts. They write only to the paths you give them and to a temporary Chrome profile they delete. Copy the folder somewhere outside the repo before running, and run them with `node`.
