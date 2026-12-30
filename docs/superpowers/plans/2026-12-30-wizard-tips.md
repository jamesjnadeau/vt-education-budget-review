# Guided tips on the step-by-step tools: implementation plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add a "Show me around" tour and a "Tips: on / off" switch, built on driver.js, to `/model/`, `/model/foundation/` and `/combiner/`. The tour walks a first-time visitor through each step's screen, its two columns, and where to get help.

**Architecture:** The wizard shell gains one `wizard:step` DOM event. Three new modules sit beside it:
- `tips.ts`: pure rules for on/off, the first-visit offer and auto-play.
- `tips-content.ts`: pure data, the tips for each page and step.
- `tips-dom.ts`: thin glue that draws the controls and markers and loads driver.js on demand.

A `WizardTips.astro` row sits inside `.wizard`, just above the step bar, on both wizard components. Styles go in `wizard.css`, which all three tools load.

**Tech Stack:** Astro 7, TypeScript, vitest (node only, no jsdom), driver.js 1.14.0 (MIT), Playwright + axe-core (`scripts/a11y-check.mjs`).

**Spec:** `docs/superpowers/specs/2026-12-30-wizard-tips-design.md` (approved by the owner 2026-12-30)

**Branch:** `feat/wizard-tips` in `/workspace/scratch/wt-wizard-tips`. Cut it from `docs/wizard-tips-design`, so the spec and plan travel with the code; that branch is at `origin/main` `e295e85` plus docs only. Set up with `npm ci --no-audit --no-fund`, then `npm run build:data`. Do not push or open a PR until the owner says so.

## Refinements of the spec (also written into the spec)

- The ? markers are the site's own `<button>`s that open one tip with driver.js `highlight()` and `overlayOpacity: 0`. They are not `driver.js/hints` beacons, so we control their names and placement. Only `driver.js` and `driver.js/dist/driver.css` are imported.
- The shell's new event is named `wizard:step`, with `detail: { index: number; id: string }`. It is dispatched on the `[data-wizard]` root, right after `opts.onStep?.(to)` in `finish()`. Nothing else in the shell changes.

## Global Constraints

- driver.js pinned exactly: `"driver.js": "1.14.0"` in `site/package.json` `dependencies`.
- driver.js and its CSS are loaded with dynamic `import()` only when a tour or marker opens. The default page load gets no driver.js chunk.
- Tour config: `overlayOpacity: 0.15`, `showProgress: true`, `allowClose: true`, `popoverClass: 'vtsb-tip'`, `animate: !matchMedia('(prefers-reduced-motion: reduce)').matches`, `nextBtnText: 'Next'`, `prevBtnText: 'Back'`, `doneBtnText: 'Done'`. Marker config: the same, but `overlayOpacity: 0` and `showProgress: false`.
- `localStorage` keys: `vtsb-tips` (`'on'` | `'off'`) and `vtsb-tips-offered` (`'1'`). No cookie; nothing sent to a server.
  - No saved choice, or a `localStorage` that throws, means tips off.
  - If storage throws, the offer line is never shown.
- Auto-play: only from `wizard:step`, only when tips are on, once per step id per page load, and never while `document.activeElement` is an `INPUT`, `SELECT` or `TEXTAREA`. The opening step never auto-plays; the shell never fires `onStep` for it.
- A tip whose element is missing, hidden (`offsetParent === null` and not `position: fixed`) or empty (`textContent.trim() === ''`) is skipped. A tour with no tips left does not open.
- Tours point at sections and controls, never at a form field (`input`, `select`, `textarea`).
- Public copy rules (AGENT.md):
  - about 5th grade, short sentences, one idea each
  - gloss each legal term the first time it is used
  - never the word "what-if" (`site/src/scripts/rename.test.ts` counts it in pages)
  - no engine ids (`town/…`, `ud/…`)
  - no copy that narrates how the page was built
- The controls row and markers do not print. The controls row is in the markup with `hidden`; `tips-dom.ts` shows it.
- Only `/model/`, `/model/foundation/` and `/combiner/` may change in `site/dist`. Every other built page must stay byte-identical, apart from content-hashed asset names.
- Step lists (count them in the source):
  - `/model/` has 8 steps: start, students, extra_weight, sparse_small, spending_town, state_figure, result, compare.
  - `/model/foundation/` has 7: the same without result.
  - `/combiner/` has 9: start, districts, students, extra_weight, sparse_small, spending_town, state_figure, result, compare.

## Review Focus

1. **A visitor types in a box on a step, then presses Next.** The next step's tour must not steal focus mid-typing. When focus is on the `h2` after the slide, the tour plays. Test: `shouldAutoPlay` returns false for an active `INPUT`, and true for `H2`.
2. **The combiner on real data hides boxes.** Poverty, EL and small-school boxes are hidden when AOE weights cover every pick. A tip pointing at a hidden box must be skipped, never shown floating over nothing. Test in Task 3: the skip rule rejects a hidden element. Browser walk in Task 6: the combiner `extra_weight` step's tour on Group 19.
3. **Private browsing, where `localStorage` throws.** The offer must not come back on every load, and the button must still work. Test in Task 2.
4. **A shared link that opens on Result.** With tips on, the page must not auto-tour on load; the markers show. Walk in Task 6: `/combiner/?y=2026&d=town%2Falburgh%2Ctown%2Fsouth-hero%2Cud%2Fchamplain-islands-66` with `vtsb-tips=on`.
5. **The `/model/` Start card auto-advances after 250 ms** (`model-page.ts` `advanceSoon`). A Start tour must close cleanly when the wizard slides, and the next step's tour must play once. Test in Task 5: `tips-dom` destroys an open tour on `wizard:step`. Walk in Task 6.

---

### Task 1: Dependency and the shell's `wizard:step` event

**Files:**
- Modify: `site/package.json`, `package-lock.json` (run `npm install driver.js@1.14.0 --save-exact -w @vt-budget/site`)
- Modify: `site/src/scripts/wizard/shell.ts` (`finish()`, after `opts.onStep?.(to);`)
- Test: `site/src/scripts/wizard/shell.test.ts`

**Interfaces:**
- Produces: `export const WIZARD_STEP_EVENT = 'wizard:step'` and `export interface WizardStepDetail { index: number; id: string }`, both from `shell.ts`. The root dispatches `new CustomEvent<WizardStepDetail>(WIZARD_STEP_EVENT, { detail })` after each slide.

- [ ] **Step 1: Write the failing tests** in `shell.test.ts`:
  - `it('dispatches wizard:step on the root after onStep, with the new index and step id')`: build a 3-step wizard. Record the order of `onStep` calls and root events. Call `wizard.go(1)` and end the slide the way the existing tests do. Expect the order `['onStep 1', 'event 1 b']`, where `b` is step 1's id.
  - `it('does not dispatch wizard:step for the opening step')`: build with `start: 2`. Expect no event.

  The test's `FakeEl` needs a `dispatchEvent(e)` that calls the listeners registered for `e.type`; add it beside `dispatch`.
- [ ] **Step 2:** Run `npx vitest run site/src/scripts/wizard/shell.test.ts`. Expected: the 2 new tests FAIL.
- [ ] **Step 3:** Add the constant, the interface and the one dispatch line in `finish()`.
- [ ] **Step 4:** Run the same file. Expected: all pass. Then run `npx vitest run site/src/scripts/wizard`. Expected: no change from baseline.
- [ ] **Step 5:** Commit: `git add site/package.json package-lock.json site/src/scripts/wizard/shell.ts site/src/scripts/wizard/shell.test.ts && git commit -m "feat(wizard): wizard:step event after each slide; add driver.js 1.14.0"`

### Task 2: The rules (`tips.ts`)

**Files:**
- Create: `site/src/scripts/wizard/tips.ts`
- Test: `site/src/scripts/wizard/tips.test.ts`

**Interfaces:**
- Produces:
  - `export const TIPS_KEY = 'vtsb-tips'; export const OFFERED_KEY = 'vtsb-tips-offered';`
  - `export interface TipsStore { get(key: string): string | null; set(key: string, value: string): void }`
  - `export function safeStore(storage: () => Storage): TipsStore & { broken: boolean }`. It wraps every call in try/catch. `broken` becomes true after any throw: `get` then returns null and `set` does nothing.
  - `export interface TipsState { on: boolean; showOffer: boolean }`
  - `export function readState(store: TipsStore & { broken: boolean }): TipsState`
    - `on` is true only when the value is `'on'`.
    - `showOffer` is true when the offered key is unset and the store is not broken.
  - `export function answerOffer(store: TipsStore, yes: boolean): TipsState`: sets both keys.
  - `export function setOn(store: TipsStore, on: boolean): TipsState`: also sets the offered key, because the switch counts as an answer.
  - `export function shouldAutoPlay(input: { on: boolean; stepId: string; toured: ReadonlySet<string>; activeTag: string | null }): boolean`

- [ ] **Step 1: Write the failing tests** (in-memory store, plus a store whose `getItem` and `setItem` throw):
  - Fresh store: `readState` gives `{ on: false, showOffer: true }`.
  - `answerOffer(store, true)`: `{ on: true, showOffer: false }`, and `vtsb-tips` is `'on'`, `vtsb-tips-offered` is `'1'`.
  - `answerOffer(store, false)`: `{ on: false, showOffer: false }`.
  - `setOn(store, false)` on a fresh store also sets the offered key, so `showOffer` becomes false.
  - Any value other than `'on'` (`'yes'`, `'true'`, `''`) reads as off.
  - Throwing store: `readState` gives `{ on: false, showOffer: false }`, and `answerOffer` does not throw.
  - `shouldAutoPlay` is true for `{ on: true, stepId: 'students', toured: new Set(), activeTag: 'H2' }`.
  - It is false when `on` is false, when `toured` has the step, and for each of `'INPUT'`, `'SELECT'`, `'TEXTAREA'`.
  - It is true for `activeTag: null`.
- [ ] **Step 2:** Run `npx vitest run site/src/scripts/wizard/tips.test.ts`. Expected: FAIL (module missing).
- [ ] **Step 3:** Implement the exports above. Pure, no DOM; `safeStore` takes a thunk so a `window.localStorage` getter that throws is also caught.
- [ ] **Step 4:** Run the file again. Expected: PASS.
- [ ] **Step 5:** Commit: `feat(wizard): tips on/off and offer rules`

### Task 3: The tips (`tips-content.ts`)

**Files:**
- Create: `site/src/scripts/wizard/tips-content.ts`
- Test: `site/src/scripts/wizard/tips-content.test.ts`

**Interfaces:**
- Consumes: `PageId` from `site/src/lib/track.ts` (`'funding_taxes' | 'foundation_best_guess' | 'combiner'`).
- Produces:
  - `export interface Tip { key: string; selector: string; title: string; text: string; side?: 'top' | 'right' | 'bottom' | 'left' }`. The selector is relative to the step's panel; the special value `':panel'` means the panel itself.
  - `export function tourFor(page: PageId, stepId: string): readonly Tip[]`
  - `export function markersFor(page: PageId, stepId: string): ReadonlyArray<{ key: string; selector: string; label: string }>`. These are the ? markers; each `key` is one of that step's tips.
  - `export function canShow(el: { offsetParent: unknown; textContent: string | null; tagName: string; position: string } | null): boolean`. It encodes the skip rule from Global Constraints and the "never a form field" rule.

**Content** (the spec's "Tip content" section is the outline). Write the final words to these rules and pin them in the test. Each step's tour has 4 to 6 tips; the shared column tips are built once and reused by key.
- Middle steps (`students`, `extra_weight`, `sparse_small`, `spending_town`, `state_figure`, on all three pages), in this order:
  1. `ask`: selector `.wizard-ask`. Title "This step". Text: the step's purpose from the spec's list.
  2. `boxes`: `.wizard-boxes`
  3. `math`: `.wizard-math`
  4. `legend`: `.wizard-math .wizard-legend`
  5. `help`: `.wizard-math`. Text names "In legal words" and the "Why" notes.
  6. `next`: the `.wizard-foot` holding `[data-wizard-next]`. That is outside the panel, so make the selector absolute: give `Tip` an `absolute?: true` flag.
- `start`: the cards `.wizard-cards`, the year box's field, and a last tip on the cards that says what happens after a pick.
  - `/model/`: "the next step opens by itself".
  - `/combiner/`: picking a group or union fills in the districts and moves to the next step.
- `districts` (combiner only): `#combiner-search`'s field, `#combiner-district-list`, the `.combiner-tray-box` aside, and a tip saying Next waits for two districts that can be combined.
- `result`: the math column, `#summary` / `#blockers` on `/model/` (`table.combiner-towns` on `/combiner/`), the share and download controls, and a help tip.
- `compare`: the year slider, the card's three boxes as one tip (on the card's box area), the card's math `[data-math=compare]`, and a last tip with the help links:
  - "About this tool" (top of the page)
  - `/combiner/how-to/` (combiner only; include it only once #218 has merged into this branch's base, otherwise leave it out)
  - `/who-made-this/#contact`
- Markers: on middle steps, `boxes` and `math`. On start, the cards. On districts, the tray. On result, the math. On compare, the card's math.

Before writing a selector, read it in `ModelWizardPage.astro`, `CombinerWizardPage.astro` and `FoundationCard.astro` on this branch; the design's column table is the map.

- [ ] **Step 1: Write the failing tests:**
  - `it('gives every step of each page a tour of 4 to 6 tips')`: walk `stepSetFor('funding_taxes').ids`, `stepSetFor('foundation_best_guess').ids` and `COMBINER_STEPS.map(s => s.id)`.
  - `it('uses keys unique within a step, and every marker key names a tip of its step')`
  - `it('points only at selectors that exist in the page markup')`: read the three component sources plus `FoundationCard.astro` as text. For each tip, check that the class or id it names appears in the source. Exceptions: `.wizard-legend` (from `math-view.ts`), `table.combiner-towns` (from `combiner-tool.ts`), `.wizard-foot` and `.wizard-cards`. For those, check the producing file instead.
  - `it('keeps tip copy plain')`: each `text` has no sentence longer than 22 words, and no match for `/what-if/i`, `/\b(town|ud|su)\/[a-z]/`, `/\bnode\b|\bengine\b/`. Each title is at most 4 words.
  - `canShow` returns false for `null`, for `offsetParent: null` with `position: 'static'`, for `textContent: '  '`, and for tagName `'INPUT'`. It returns true for a filled `DIV` with an `offsetParent`.
- [ ] **Step 2:** Run `npx vitest run site/src/scripts/wizard/tips-content.test.ts`. Expected: FAIL.
- [ ] **Step 3:** Write the content and the two functions.
- [ ] **Step 4:** Run the file again. Expected: PASS. Read every tip aloud once; fix anything that sounds like a statute.
- [ ] **Step 5:** Commit: `feat(wizard): tip content for the three tools`

### Task 4: The controls row, its placement and styles

**Files:**
- Create: `site/src/components/WizardTips.astro`
- Modify: `site/src/components/ModelWizardPage.astro` (inside `<div class="wizard" data-wizard …>`, before `<nav class="wizard-bar"`)
- Modify: `site/src/components/CombinerWizardPage.astro` (same place)
- Modify: `site/src/styles/wizard.css` (new "Tips" block, plus the `@media print` list)
- Test: `site/src/scripts/wizard/steps.test.ts` (`PAGE_IDS_BEFORE_WIZARD`), `site/src/scripts/combiner-page-source.test.ts` (no assertion changes expected), new `site/src/scripts/wizard/tips-markup.test.ts`

**Interfaces:**
- Produces markup that `tips-dom.ts` reads:
  - `<div class="wizard-tips" data-wizard-tips hidden>`, holding:
    - `<button type="button" class="wizard-tips-tour" data-tips-tour>Show me around</button>`
    - a switch: `<button type="button" class="wizard-tips-switch" data-tips-switch aria-pressed="false">Tips: off</button>`. A toggle button with `aria-pressed`; its text reads "Tips: on" or "Tips: off".
    - `<p class="wizard-tips-offer" data-tips-offer hidden>New here? <button type="button" data-tips-offer-yes>Take a short tour</button> <button type="button" data-tips-offer-no>No thanks</button></p>`
  - The component adds no `id` attributes, so the pinned id lists don't move. If an id turns out to be needed, add it to `PAGE_IDS_BEFORE_WIZARD` in the same commit.
- CSS classes `tips-dom.ts` uses:
  - `.wizard-tip-marker`: a 1.5rem round "?" button. The minimum target is 24×24 px. The focus ring comes from `global.css`.
  - `.vtsb-tip`: the driver.js popover theme, using the site's `--surface`, `--border` and `--accent` colours, `font: inherit`, and `max-width: min(22rem, calc(100vw - 2rem))`.

- [ ] **Step 1: Write the failing test** `tips-markup.test.ts`:
  - Both components contain `<WizardTips` exactly once, after `data-wizard` and before `data-wizard-bar`.
  - `WizardTips.astro` contains `data-wizard-tips hidden`, `data-tips-tour`, `data-tips-switch`, `aria-pressed="false"` and `data-tips-offer hidden`, and no `id="`.
  - `wizard.css`'s `@media print` block lists `.wizard-tips` and `.wizard-tip-marker` with `display: none`.
- [ ] **Step 2:** Run it. Expected: FAIL.
- [ ] **Step 3:** Write the component and place it on both pages. Add the CSS block. Keep a no-hover reset on the buttons, as `.wizard-bar-step:hover` has it, so blue text never sits on the dark `button:hover` fill. Keep each word and the element or `{expr}` after it on one source line: Astro drops the line break and glues them together.
- [ ] **Step 4:** Run `npx vitest run site/src/scripts/wizard site/src/scripts/combiner-page-source.test.ts site/src/scripts/wizard/tips-markup.test.ts`. Expected: PASS, with no other test edited except the id list, if needed.
- [ ] **Step 5:** Commit: `feat(wizard): tips controls row on the three tools`

### Task 5: The glue (`tips-dom.ts`) and wiring

**Files:**
- Create: `site/src/scripts/wizard/tips-dom.ts`
- Modify: the page scripts that already mount the wizard. Call `mountTips(root, page)` once after `initWizard` returns:
  - `site/src/scripts/wizard/model-page.ts`, after the `startTracking(...)` line (`:339`), with `pageIdOf(root.dataset.page)`
  - `site/src/scripts/combiner-tool.ts`, after `startTracking(...)` near `:1821`, with `'combiner'`
- Modify: `site/src/lib/track.ts`. Add to `EventMap` and `EVENT_NAME_SET`:
  - `tips_offer_answered: { answer: 'yes' | 'no' }`
  - `tips_tour_started: { step: string; source: 'button' | 'auto' | 'marker' | 'offer' }`
  - `tips_tour_finished: { step: string; reached_end: boolean }`

  These carry `page` like the wizard events. Follow the `vt-site-analytics-events` skill. Update `track.test.ts` if it lists names.
- Test: `site/src/scripts/wizard/tips-dom.test.ts`. Use the fake DOM pattern from `small-school-rows-dom.test-support.ts`; inject the driver factory so no real driver.js loads in node.

**Interfaces:**
- Consumes:
  - `WIZARD_STEP_EVENT`, `WizardStepDetail` (Task 1)
  - `safeStore`, `readState`, `answerOffer`, `setOn`, `shouldAutoPlay` (Task 2)
  - `tourFor`, `markersFor`, `canShow`, `Tip` (Task 3)
  - the markup hooks from Task 4
  - `track` from `lib/track.ts`
- Produces: `export function mountTips(root: HTMLElement, page: PageId, deps?: { store?: TipsStore & { broken: boolean }; loadDriver?: () => Promise<DriverFactory>; send?: typeof track; doc?: Document }): { destroy(): void }`. Here `type DriverFactory = typeof import('driver.js').driver`.
  - The default `loadDriver` runs `Promise.all([import('driver.js'), import('driver.js/dist/driver.css')])` and returns `.driver`.
  - The current step is `root.querySelector('.wizard-panel.on')?.dataset.step`.

Behaviour, in order:
1. On mount:
   - un-hide `[data-wizard-tips]`
   - set the switch from `readState`
   - show the offer when `showOffer`
   - draw markers for the current step if on
2. The tour button tours the current step (`source: 'button'`).
3. "Take a short tour" calls `answerOffer(yes)`, hides the offer, sets the switch on, draws markers and tours (`source: 'offer'`). "No thanks" calls `answerOffer(no)` and hides the offer.
4. The switch calls `setOn(!on)`, updates `aria-pressed` and the text, and draws or removes markers.
5. On `wizard:step`:
   - destroy any open tour and remove the old step's markers
   - if on, draw the new step's markers
   - if `shouldAutoPlay(...)`, add the step to `toured` and tour it (`source: 'auto'`)
6. Building a tour:
   - `tourFor(page, step)` resolved against the panel (or the document, for `absolute` tips), filtered by `canShow` with `getComputedStyle(el).position`
   - none left means no tour
   - add `{ step, reached_end }` tracking through `onDestroyed`: `reached_end` is true when the last index was shown
7. Markers:
   - one `<button type="button" class="wizard-tip-marker" aria-label="Tip: <label>">?</button>`, inserted as the first child of the marked element, once per element
   - a click opens that tip with the marker config (`source: 'marker'`)
   - markers are removed when tips go off or the step changes

- [ ] **Step 1: Write the failing tests** with a fake driver factory that records the configs it receives:
  - `it('shows the row, sets the switch off and shows the offer on a fresh store')`
  - `it('Take a short tour: stores on, hides the offer, tours the current step with overlayOpacity 0.15')`
  - `it('No thanks: stores off and hides the offer; no tour')`
  - `it('auto-plays a step once per load, not while a box has focus, and not when off')`: dispatch `wizard:step` for `students` twice. With `doc.activeElement` an `INPUT`, expect no tour.
  - `it('destroys an open tour on wizard:step')`: the fake driver's `destroy` is called. This pins Review Focus 5.
  - `it('drops tips whose element is hidden or missing, and opens nothing when none are left')`
  - `it('a marker opens one tip with overlayOpacity 0 and a named button')`
  - `it('a broken store never shows the offer, and the tour button still tours')`
  - `it('sends tips_* events with page and no typed values')`
- [ ] **Step 2:** Run `npx vitest run site/src/scripts/wizard/tips-dom.test.ts`. Expected: FAIL.
- [ ] **Step 3:** Implement `mountTips` and the two wiring calls. Keep the decisions in Task 2 and 3 functions; this file only reads and writes the DOM and calls driver.js.
- [ ] **Step 4:** Run `npx vitest run site/src/scripts/wizard site/src/lib/track.test.ts site/src/scripts/combiner-tracking.test.ts site/src/scripts/wizard/model-page-tracking.test.ts`. Expected: PASS. Then run `npm run typecheck`. Expected: 0 errors, unpiped (`echo $?` is 0).
- [ ] **Step 5:** Commit: `feat(wizard): tours, tips switch and markers on the three tools`

### Task 6: Accessibility pass with tips on, built-page proof, and a browser walk

**Files:**
- Modify: `scripts/a11y-check.mjs`. Add `export const TIPS_PAGES = ['/model/', '/model/foundation/', '/combiner/']`. After the main loop, open each with `page.addInitScript(() => localStorage.setItem('vtsb-tips', 'on'))`, wait for `[data-wizard-tips]:not([hidden])`, click `[data-tips-tour]`, wait for `.driver-popover`, and run axe. Report under `${path} (tips on)` and count it in the total.
- Modify: `site/src/scripts/wizard/built-model-pages.test.ts`, or a new `site/src/scripts/wizard/built-tips.test.ts` that `skipIf`s when there is no `site/dist`:
  - the three tool pages have `data-wizard-tips hidden` once
  - `/combiner/how-to/` (if present), `/`, `/town/alburgh/` and `/methodology/` have none
  - no built HTML outside the three tools references a `driver` chunk

- [ ] **Step 1: Write the built-page test.** Run it after `cd site && npm run build`. Expected: PASS.
- [ ] **Step 2:** Parity. Build `origin/main`'s `site/dist` in a scratch detached worktree, then compare every `.html` with this branch's build, normalising content-hashed `/_astro/*.<hash>.(js|css)` names (`vt-worktree-setup-and-parity` skill, `scripts/parity.sh`). Expected: only `model/index.html`, `model/foundation/index.html`, `combiner/index.html` and `changelog/` differ. List anything else and stop.
- [ ] **Step 3:** Run the a11y check: `A11Y_CHROMIUM=/opt/playwright/chromium-1255/chrome-linux64/chrome node scripts/a11y-check.mjs --tools /workspace/scratch/pw`. Expected: `0 new`, and three "(tips on)" lines with 0 violations. A new violation inside `.driver-popover` gets fixed through `popoverClass` CSS or `onPopoverRender`, not added to `a11y-known.json`.
- [ ] **Step 4:** Browser walk on the served build, at 1280 px and 390 px (`vt-worktree-setup-and-parity` walk notes; check that the server's bundle hash is yours). Record each check:
  - fresh visit: the offer shows
  - "No thanks", then reload: no offer
  - clear storage, "Take a short tour": the tour plays at about 15% dimming, and the numbers next to it can still be read
  - Esc closes it, and focus returns
  - Next on each step of each page plays that step's tour once
  - `/model/` "Use an example" card mid-tour: the tour closes, the slide happens, and the students tour plays once
  - the combiner Group 19 `extra_weight` step: hidden boxes get no tip
  - a shared link with tips on: no tour on load, markers present
  - a marker opens one tip with no dimming
  - `scrollWidth == clientWidth` at 390 px
  - print emulation: no tip controls
  - with `prefers-reduced-motion` emulated: no popover animation
- [ ] **Step 5:** Run the full chain at HEAD, one at a time:
  - `npm run build:data`
  - `cd site && npm run build && npm run check`
  - `npm run typecheck`
  - `npx vitest run` (with `site/dist` present)

  Report the counts. Failures in `tools/src/aoe/weighting/*` mean git-lfs stubs: copy the real files per the skill, or name them as stubs. Rerun a 5-second timeout alone before calling it real.
- [ ] **Step 6:** Commit: `test(wizard): tips accessibility pass and built-page checks`

---

## Self-review

| Spec requirement | Task |
|---|---|
| "Show me around" tours the current step | 5 (button), 3 (content) |
| Tips switch; markers while on | 4, 5 |
| First-visit offer, never auto-start; unset = off; blocked storage = off, no offer | 2, 5 |
| Once per step per page load, any arrival; never while typing; never on the opening step | 1, 2, 5 |
| Shared link: no auto tour, markers show | 1 (no event for the opening step), 6 walk |
| Tour light dimming 15%; markers none | Global Constraints, 5 tests |
| Shared column tips on middle steps; own sets for start, districts, result, compare | 3 |
| Start tour handles the `/model/` auto-advance | 3 (copy), 5 (destroy on step), 6 walk |
| Skip hidden, empty or missing elements; never a form field | 3 (`canShow`), 5 |
| Help: In legal words, Why notes, About this tool, guide page, contact | 3 |
| 5th grade, no "what-if", no engine ids | 3 test, 4 (glued words) |
| Keyboard, Esc, focus return, reduced motion | Global Constraints, 6 walk |
| a11y with tips on | 6 |
| Phone 390 px, print | 4 CSS, 6 walk |
| `localStorage` keys only | 2 |
| driver.js pinned and loaded on demand | 1, 5, 6 built-page test |
| Other pages unchanged; no-JS row hidden | 4, 6 parity |
| Analytics events, no typed values | 5 |
| The guide page (#218) stays; last tip links to it once merged | 3 |
