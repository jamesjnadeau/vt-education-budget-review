# Wizard analytics events Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Send step, field, "In legal words", district-pick and survey-trigger events from the three wizard pages through one typed tracking module, with no typed value ever in an event.

**Architecture:** `lib/track.ts` owns the event catalogue and the only `window.posthog` access. `scripts/wizard/wizard-tracker.ts` holds the per-page logic (de-duplication, completion, survey pair, abandon) as pure code with an injected sink. The three page scripts feed it from existing seams (`onStep`, `input`/`toggle` listeners, picks).

**Tech Stack:** TypeScript, Astro 7, vitest (node environment, no DOM library), posthog-js loaded by the existing inline snippet.

**Spec:** `docs/superpowers/specs/2026-12-18-wizard-analytics-events-design.md`

Branch: `posthog-events` in worktree `/workspace/vt-posthog-events`. Do not push.

## Global Constraints

- Production-only opt-in is unchanged: `posthogConfig` and `PUBLIC_POSTHOG_ENABLED === '1'`. `window.posthog` is absent in dev and previews; every call must tolerate that.
- No event property holds, derives from, or reconstructs a typed value. Fields are named by box id, rows by row key, districts by slug.
- No `identify()`; `person_profiles: 'identified_only'`, `autocapture: false`, `disable_session_recording: true` stay.
- Existing event names and properties are unchanged. `page` is attached exactly as each event does today (model-tool: only when the wizard names a page; combiner: always; `town_selected`: never).
- Page ids: `funding_taxes`, `foundation_best_guess`, `combiner` (`data-page` on `[data-wizard]`).
- Checks: root `npm run typecheck`, root `npx vitest run`, `cd site && npm run build && npm run check`. Read `AGENT.md` first; do not fetch `*.vermont.gov` except with `npm run vt:fetch`.
- Worktree setup: use the `vt-worktree-setup-and-parity` skill (the worktree has no `node_modules`).

## Review Focus

1. A page loaded with `window.posthog` undefined (dev, previews, blocked script): no call throws, nothing queued.
2. Deep link opening on a mid-wizard step, or on `result` / `compare`: the opening step is still viewed once, and completion/survey fire if it is a completion/survey step.
3. A redraw of the math rows re-fires `toggle` for open rows: `legal_words_opened` still once per row.
4. Shared-link load fills many fields programmatically: no `wizard_field_changed` with `source: typed`, and no `district_selected` from `applyState`.
5. Hidden tab / fast navigation: `wizard_abandoned` is not sent after `wizard_completed`, and not sent when no step was viewed.

---

### Task 1: Baseline in the worktree

**Files:** none changed.

- [ ] **Step 1:** In `/workspace/vt-posthog-events` follow `vt-worktree-setup-and-parity` to install dependencies.
- [ ] **Step 2:** Run `npm run typecheck`, `npx vitest run`, and `cd site && npm run build && npm run check`. Record pass/fail counts in the task's report. Expected: all green on `origin/main` plus the two docs commits. If any is red before edits, stop and report.

### Task 2: `lib/track.ts` and its catalogue

**Files:**
- Create: `site/src/lib/track.ts`, `site/src/lib/track.test.ts`

**Interfaces:**
- Produces:
  - `type PageId = 'funding_taxes' | 'foundation_best_guess' | 'combiner'`
  - `interface EventMap` mapping each event name to its property object. Existing: `model_result_viewed`, `parameter_mode_selected`, `scenario_link_shared`, `shared_link_opened`, `district_prefill_applied`, `estimate_suggestion_toggled`, `town_selected` (properties exactly as sent today; copy from `model-tool.ts:1049-1057, 1204, 1403, 1468, 1486-1508`, `combiner-tool.ts:594`, `lib/journey-event.ts`). New: `wizard_step_viewed {step: string; index: number}`, `wizard_field_changed {field: string; step: string; source: 'typed'|'suggestion'|'prefill'}`, `wizard_completed {}`, `wizard_abandoned {last_step: string}`, `legal_words_opened {row: string; kind: 'legal'|'law'}`, `district_selected {entity: string; source: 'wizard'|'combiner'}`, `survey_step_reached {}`. New events also carry `page`.
  - `type Sink = (event: string, properties: Record<string, string|number|boolean> | undefined, beacon: boolean) => void`
  - `track<K extends keyof EventMap>(name: K, props: EventMap[K], opts?: { page?: PageId | string; beacon?: boolean }): void` — adds `page` only when `opts.page` is given; no-op when `window.posthog` is absent or `window` is undefined; with `beacon` calls `posthog.capture(name, props, { transport: 'sendBeacon' })`.
  - One `declare global { interface Window { posthog?: ... } }` for the whole site.
  - `trackWith(sink): typeof track` for tests (same logic, injected sink).

- [ ] **Step 1: Write failing tests** in `track.test.ts` (vitest, node; stub `globalThis.window`): `track` is a no-op and does not throw with no `window` and with `window.posthog` undefined; `page` is merged only when given; `beacon: true` passes `{ transport: 'sendBeacon' }` as the third argument and `false/undefined` passes none; properties object passed in is not mutated.
- [ ] **Step 2:** Run `npx vitest run site/src/lib/track.test.ts`. Expected: FAIL (module missing).
- [ ] **Step 3:** Implement `track.ts` as specified.
- [ ] **Step 4:** Run the test. Expected: PASS. Run `npm run typecheck`. Expected: a duplicate-declaration error in `my-picker.ts` (its own `Window.posthog` type). Remove that `declare global` block in this task so typecheck is green at every commit.
- [ ] **Step 5:** Commit `feat(site): typed track() module for analytics events`.

### Task 3: Move existing events onto `track()` and add the guardrail

**Files:**
- Modify: `site/src/scripts/model-tool.ts` (wrapper at 780-786 and its 8 call sites), `site/src/scripts/combiner-tool.ts` (wrapper 572-576, call at 594), `site/src/scripts/my-picker.ts` (declare global at 14-18, call at 57)
- Create: `site/src/lib/track-guardrail.test.ts`

**Interfaces:**
- Consumes: `track`, `EventMap` from Task 2; `withWizardPage` stays as is for the combiner.

- [ ] **Step 1: Write the failing guardrail test.** It reads every `site/src/**/*.ts` and `*.astro` file except `*.test.ts` and `lib/track.ts` as text and asserts: (a) no `posthog?.capture` or `posthog.capture` outside `lib/track.ts` and the inline snippet in `components/posthog.astro`; (b) no `track(` call whose argument text (up to the matching close paren) contains `.value`, `valueOf(`, `.textContent`, or `.innerText`. Pin both rules with a deliberately failing in-test string sample so a regression in the scanner itself is caught (the scanner function is exported from the test file's helper section and called on literal bad samples).
- [ ] **Step 2:** Run it. Expected: FAIL on the three current direct-capture sites.
- [ ] **Step 3:** Replace the model-tool wrapper body with `track(event as keyof EventMap, props, { page: wizardPage })` style calls — simplest: delete the local `capture` and call `track('name', {...}, { page: wizardPage })` at each site. Same in combiner (`{ page: root.dataset.page }`), and `my-picker.ts` (`track('town_selected', captured.properties)`; delete its `declare global`). Properties and names must be byte-identical to today.
- [ ] **Step 4:** Run `npx vitest run` and `npm run typecheck`. Expected: PASS.
- [ ] **Step 5:** Commit `refactor(site): send existing analytics events through track()`.

### Task 4: Wizard tracker logic

**Files:**
- Create: `site/src/scripts/wizard/wizard-tracker.ts`, `site/src/scripts/wizard/wizard-tracker.test.ts`

**Interfaces:**
- Consumes: `trackWith`'s sink shape from Task 2.
- Produces:
  - `interface TrackerConfig { page: PageId; stepIds: readonly string[]; stepOfBox: ReadonlyMap<string, string>; completion: { step: string; needsRate: boolean }; send: ReturnType<typeof trackWith> }`
  - `createWizardTracker(config): WizardTracker` with methods:
    - `stepShown(index: number): void` — sends `wizard_step_viewed` once per step id (`step = stepIds[index]`, `index + 1`); sends `survey_step_reached` once the first time either of `stepIds.slice(-2)` is shown (once per page load per pair, i.e. at most once); evaluates completion.
    - `rateComputed(): void` — marks a non-null billed rate seen; evaluates completion.
    - `fieldChanged(boxId: string, source: 'typed'|'suggestion'|'prefill'): void` — once per `boxId` per load; ignores ids missing from `stepOfBox`; sends `{ field, step, source }`.
    - `legalWordsOpened(row: string, kind: 'legal'|'law'): void` — once per row.
    - `districtSelected(entity: string, source: 'wizard'|'combiner'): void` — once per entity slug per load.
    - `abandon(): void` — sends `wizard_abandoned { last_step }` with beacon only if at least one step was viewed and `wizard_completed` has not been sent; at most once.
  - Completion rule: `wizard_completed` fires once when `completion.step` has been shown and (if `needsRate`) a rate has been computed, in either order. Configs: `funding_taxes` `{ step: 'result', needsRate: true }`; `foundation_best_guess` `{ step: 'compare', needsRate: false }`; `combiner` `{ step: 'result', needsRate: false }`.

- [ ] **Step 1: Write failing tests** with a recording sink, covering: step dedupe (shown twice → one event, `index` 1-based); opening step sent when `stepShown(startIndex)` is called first; survey fires once at the first of the last two steps and not again on the second; per-page last-two pairs (`result,compare` for funding and combiner; `state_figure,compare` for foundation, using the real ids from `page-steps.ts` / `COMBINER_STEP_SET.ids`); completion order independence on funding (rate before result, result before rate) and no completion on funding when step shown but no rate; foundation completes on `compare` alone; field dedupe and unknown-id ignore; `fieldChanged` never receives or sends a value (the signature has no value parameter); legal-words and district dedupe; abandon only after a viewed step, not after completion, only once, and sent with `beacon: true`.
- [ ] **Step 2:** Run the test file. Expected: FAIL.
- [ ] **Step 3:** Implement `wizard-tracker.ts` (plain closures and Sets; no DOM).
- [ ] **Step 4:** Run the test file. Expected: PASS.
- [ ] **Step 5:** Commit `feat(site): wizard tracker for step, field and survey events`.

### Task 5: Wire the `/model/` pages

**Files:**
- Modify: `site/src/scripts/wizard/model-page.ts` (`mount`, `initWizard` call near 298-312, `onResult` at 162), `site/src/scripts/model-tool.ts` (field `input` and suggestion handlers near 1186-1215, `applyDistrictInputs` at 1228, `load-entity` change at 1415)
- Create: `site/src/scripts/wizard/wizard-tracker-dom.ts`, `site/src/scripts/wizard/wizard-tracker-dom.test.ts`

**Interfaces:**
- Produces: `attachTrackerListeners(root: EventTarget & { addEventListener: ... }, tracker: WizardTracker, win: { addEventListener: ... }): void` — delegated `input` listener (typed; uses `event.target.id`); capture-phase `toggle` listener that, for a target with `matches('details.wizard-why')` and `open === true`, calls `legalWordsOpened(target.closest('[data-row]')?.dataset.row, kind)` (`kind` = `'legal'` when the summary text is `In legal words`, else `'law'`; skip when no row); `pagehide` → `tracker.abandon()`. The parts that read DOM objects take small structural types so the test can pass fakes (node has `EventTarget`/`Event`).
- Consumes: `createWizardTracker` (Task 4).

- [ ] **Step 1: Write failing tests** for `attachTrackerListeners` with fake targets: an `input` event on an id in the box map sends one `typed` event; a `toggle` with `open: false` sends nothing; a `toggle` on a `details.wizard-fold` (no `wizard-why`) sends nothing; opening the same row twice sends once; `kind` is `law` when the summary says `From the law`; `pagehide` after completion sends nothing.
- [ ] **Step 2:** Run. Expected: FAIL.
- [ ] **Step 3:** Implement `wizard-tracker-dom.ts`.
- [ ] **Step 4:** Wire `model-page.ts`: create the tracker in `mount` from the page's `set` (`set.ids`, `set.stepOfBox`) and the table in Task 4; call `tracker.stepShown(start)` right after `initWizard` returns, where `start` is the `openingStep(...)` value already passed to `initWizard`, `tracker.stepShown(i)` in `onStep`, `tracker.rateComputed()` from `onResult` when the result's billed rate is non-null (read `ModelResult` at `model-tool.ts:1078` for the field), and `attachTrackerListeners(root, tracker, window)`. In `model-tool.ts`, tag `suggestion` at the checkbox handler (after the existing `estimate_suggestion_toggled`) and `prefill` for the fields written by `applyDistrictInputs`/year prefills, via a `hooks.onFieldSet?.(id, source)` hook that `model-page.ts` points at `tracker.fieldChanged`; send `district_selected` (`source: 'wizard'`) from the `load-entity` `change` handler when `loadEntity.value !== ''`, user-initiated only (not from share-link `applyScenario`).
- [ ] **Step 5:** Run `npx vitest run`, `npm run typecheck`. Expected: PASS; fix any existing test that scans these files as text (grep the test tree for `model-tool.ts` and `model-page.ts` paths first).
- [ ] **Step 6:** Commit `feat(site): wizard analytics events on the model pages`.

### Task 6: Wire the combiner

**Files:**
- Modify: `site/src/scripts/combiner-tool.ts` (`initWizard` at 1439, opening step at 1385-1390, `setPicks` callers at 392/436/466, `applyState` at 667)

**Interfaces:**
- Consumes: Tasks 4 and 5.

- [ ] **Step 1: Write the failing test** in `site/src/scripts/combiner-tracking.test.ts`: a pure helper `userPickEntities(before: string[], after: string[]): string[]` (new slugs only, so removals and a reset send nothing) exported from `combiner-pick-steps.ts` (or a new small file next to it, your call); assert added slugs only, nothing on a removal, nothing for an empty diff.
- [ ] **Step 2:** Run. Expected: FAIL.
- [ ] **Step 3:** Implement the helper. In `combiner-tool.ts` create the tracker with `COMBINER_STEP_SET.ids`, an empty `stepOfBox` built from `COMBINER_STEP_SET` boxes (read `combiner-steps.ts`), completion `{ step: 'result', needsRate: false }`; call `stepShown(opening)` after `initWizard` returns, `stepShown(i)` in `onStep`, attach listeners, and send `districtSelected(slug, 'combiner')` for each slug from `userPickEntities` at the two click sites (436, 466 flows) only, never in `applyState` or the start-card reset. Combiner `input` ids are `combiner-*` and must map to steps through `stepOfBox`; typed events for the estimate checkboxes use `source: 'suggestion'` next to the existing `estimate_suggestion_toggled` call.
- [ ] **Step 4:** Confirm in the code that combiner math rows carry `data-row` and `details.wizard-why` (grep `math-view.ts` usage in `combiner-tool.ts`); if the strips use another fold, report it rather than widening the selector.
- [ ] **Step 5:** Run `npx vitest run`, `npm run typecheck`. Expected: PASS.
- [ ] **Step 6:** Commit `feat(site): wizard analytics events on the combiner`.

### Task 7: URL stripping audit

**Files:**
- Modify: `site/src/components/posthog.astro` (`urlProps` list), `site/src/lib/analytics.test.ts`

- [ ] **Step 1:** In a browser with a stub, or from posthog-js's documented property list, list every event property that can hold the page URL for the pinned `defaults: '2026-08-30'` (including `$prev_pageview_pathname`, `$prev_pageview_last_content`, `$set_once` copies of `$initial_*`, `$referring_domain`, and any `$pageview` fired by `history.replaceState`). Report the list with its source.
- [ ] **Step 2: Write the failing test:** `analytics.test.ts` reads `posthog.astro` as text and asserts the `urlProps` array contains each URL-bearing property you found, and that `before_send` also strips nested `$set` / `$set_once` URL keys.
- [ ] **Step 3:** Extend `urlProps` and the strip so the test passes. Run `npx vitest run site/src/lib/analytics.test.ts`. Expected: PASS.
- [ ] **Step 4:** Commit `fix(site): strip every URL-bearing PostHog property`.

### Task 8: Docs

**Files:**
- Create: `docs/analytics.md`
- Modify: `README.md` (analytics paragraph near line 220), `docs/follow-ups.md` (line ~267: events unverified live)

- [ ] **Step 1:** Write `docs/analytics.md`: one table of every event and property (generated by hand from `EventMap`; a test in `track.test.ts` asserts every `EventMap` key appears in the doc by name), the funnels to build per page (`wizard_step_viewed` by `step` → `wizard_completed`), a "most used" breakdown (`wizard_field_changed` by `field`), the legal-words and district breakdowns, and the survey definition: triggers on `survey_step_reached`, once per visitor, a 1-5 rating plus optional comment, with the line "Please don't include personal details or your own budget numbers." Include the owner-only steps: surveys enabled in the PostHog project, "Discard client IP data" on (already done).
- [ ] **Step 2:** Add the doc-names test, update README, run `npx vitest run`. Expected: PASS.
- [ ] **Step 3:** Commit `docs: analytics events, funnels and survey definitions`.

### Task 9: Whole-branch verification

- [ ] **Step 1:** Run `npm run typecheck`, `npx vitest run`, `cd site && npm run build && npm run check`. Report exact results against the Task 1 baseline.
- [ ] **Step 2:** Serve the built site (ports 4100-4119, bound to 0.0.0.0), open `/model/`, `/model/foundation/` and the combiner page in the browser, define `window.posthog = { capture: (...a) => log.push(a) }` before load via a stub script, and walk each wizard. Report the event list per page; confirm no property holds a typed number (type recognizable fake values like 12345 into every box and search the log), `survey_step_reached` fires on the page's last two steps only, `legal_words_opened` once per row, `district_selected` once per pick.
- [ ] **Step 3:** Report what was not run (live PostHog delivery; production-only loading).

## Spec coverage

| Spec requirement | Task |
|---|---|
| `track.ts` catalogue, existing events unchanged | 2, 3 |
| Guardrail (no `.value` in `track(`, no direct capture) | 3 |
| `wizard_step_viewed` incl. opening step | 4, 5, 6 |
| `wizard_field_changed` with source | 4, 5, 6 |
| `wizard_completed` per-page rules | 4, 5, 6 |
| `wizard_abandoned` via beacon | 4, 5 |
| `legal_words_opened` with row and kind | 5 |
| `district_selected` (model and combiner, user picks only) | 5, 6 |
| `survey_step_reached`, survey definition | 4, 8 |
| URL stripping audit | 7 |
| README and `docs/analytics.md` | 8 |
