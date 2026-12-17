# Foundation Formula Best Guess page and the Funding & Taxes rename: Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A new page, `/model/foundation/` ("Foundation Formula Best Guess"), in the Modeling menu, with a seven-step wizard that ends in the same foundation card as step 8 of `/model/`; and the "What-if tool" renamed "Funding & Taxes".

**Architecture:** The step list becomes a value (`StepSet`, one registry, keyed by a page id) that `formula.ts`, `math-view.ts` and `model-page.ts` take as a defaulted argument. The 699-line `pages/model/index.astro` moves into one shared component that takes a page id and slots; `/model/` and `/model/foundation/` are thin pages around it. The new page drops only the Result step, and keeps the Result panel's elements in a hidden holder so `initModelTool` still starts.

**Tech Stack:** TypeScript, vitest, Astro 7. Repo checks: `npm run typecheck`, `npx vitest run`, `npm run validate`, `cd site && npm run build && npm run check && SITE_URL=https://www.vermont-school-budgets.org npm run check:seo`.

**Spec:** `docs/superpowers/specs/2026-12-17-foundation-page-design.md` (approved 2026-12-17). Read it first. Executors read both documents.

## Global Constraints

- Work in worktree `/workspace/scratch/wt-foundation-page`, branch `design/foundation-page` (cut from `design/foundation-compare` `87f13e8`, `origin/main` `312b49f` merged at `5e5915e`). `node_modules` are symlinks to `/workspace/scratch/wt-foundation`'s; never run `npm install`. Commit per task. **Never push** (the owner decides; before any push to an existing PR branch run `gh pr view N --json state`). git-lfs lives in `/var/lib/pn/.local/bin`; put it on `PATH`.
- No change to `model/` (engine, parameter files, signatures, goldens) and no change to any current-law number. `model-tool.ts` changes only by the `page` analytics property (Task 5).
- Public copy: 5th-grade reading level (`AGENT.md`), short sentences, no "savings" wording (README rule 3). The new page says it is a best guess, not law yet, and leaves a lot out.
- Names: menu and h1 for the renamed tool: `Funding & Taxes`. New page: menu label, h1 and `<title>` text `Foundation Formula Best Guess`. URL `/model/foundation/`. `/model/` keeps its address.
- The 27 form ids on the page stay exactly as today (`steps.test.ts` pins them); no id appears twice on a page.
- Heredoc scripts are blocked in unattended turns; use the file tools. Put scratch scripts under `/workspace/scratch/`.
- Before Task 1 run `npx vitest run` and `npm run typecheck` once and note any test already failing, so no task is blamed for it.

## Plan decisions that refine the design

1. **Nothing is hidden in place; only Result is dropped.** The first recon missed the small school (it changed one of its two linked boxes at a time, so the weight never switched on). The Task 1 attempt found that above the excess-spending threshold today's rate uses weighted membership, which includes the small-school weight, so the card reads `small-school-name` and `small-school-enrollment` too. Only `prior-year-membership` never changes the card, and it appears only when a small school is named, exactly as on Funding & Taxes, so the new page leaves it alone. Every kept step has the same boxes as on `/model/`. The only panel the new page drops is Result; its `#summary`, `#blockers`, `#walkthrough` (and the share elements) go in a `<div hidden>` holder.
2. **`StepSet` with defaulted arguments.** `stepRows`, `blockerTarget`, `renderMath`, `modelWizard` gain a last argument defaulting to the full set, so every existing call and test keeps working unchanged.
3. **`data-page`, not `data-steps`.** `[data-wizard]` carries `data-page="funding_taxes"` or `"foundation_best_guess"`; the script looks the set up. One registry holds both lists.
4. **Template slots.** The shared component has slots `intro`, `assumptions-intro` and `limits`; everything else (notices, form, panels, folds, scripts) is shared.

## Review Focus

1. **A link or hash that names a step the page lacks.** `/model/foundation/#step-8` must open at step 1 (there are seven); `#step-7` is the card there but Result on `/model/`. A query with form fields and no Result step opens at the last step (the card). (Task 2, `openingStep` cases.)
2. **A chip that points at a step the page does not have** (today's rate is tagged `step: 'result'`; sparse-area rows) must be a plain chip, never "Worked out on step 0" and never a link. (Task 3.)
3. **A district over the excess-spending threshold that names a small school.** Today's rate and the card's rates include the small-school weight, so the new page must ask for both small-school boxes, and the card must move when they change. (Task 1; Task 5 browser check.)
4. **`data-page` missing or unknown** (an old cached page, a test harness) must fall back to the full set, not throw. (Task 2.)
5. **The new page must not print or announce the hidden holder** (`hidden` attribute, no `data-wizard-panel`, no `data-math`). (Task 5.)

---

## File structure

- Create `site/src/scripts/wizard/page-steps.ts` (+ `page-steps.test.ts`): `PageId`, `StepSet`, `stepSetFor`, `FULL_STEP_SET`, `pageIdOf`, the two step lists.
- Create `site/src/scripts/wizard/card-boxes.test.ts`: the perturbation test.
- Modify `site/src/scripts/wizard/formula.ts`, `math-view.ts`, `model-page.ts`: take a `StepSet`.
- `git mv site/src/pages/model/index.astro site/src/components/ModelWizardPage.astro`; create thin `site/src/pages/model/index.astro` and `site/src/pages/model/foundation/index.astro`.
- Modify `site/src/scripts/wizard/steps.test.ts` (PAGE path), `site/src/layouts/Base.astro`, `site/src/lib/suggest-edit.ts` (+ its test), `site/src/scripts/model-tool.ts` (analytics wrapper), `docs/follow-ups.md`, the rename spots listed in Task 6.

---

### Task 1: Pin which boxes the card reads (perturbation test)

**Files:**
- Create: `site/src/scripts/wizard/card-boxes.test.ts`

**Interfaces:**
- Consumes: `buildScenario`, `treeMatrix`, `type Boxes` from `./tree-matrix.ts` (`buildScenario(name, parameters, boxes, foundation?)` returns a scenario with `.compare: FoundationResult | null`); `cardModel(compare, year, blank, {example})` from `../foundation-card.ts`; `FOUNDATION_YEARS`, `mergeParameterSets`, `exampleFoundationParameters` from `@vt-budget/model`; `loadParameterFile` from `@vt-budget/model/parameters`; real files `model/parameters/fy2026.yaml`, `fy2027.yaml`.
- Produces: nothing other tasks import. It pins the reading that the new page keeps every box of every kept step.

A scratch version of this test already ran (deleted): from a filled start on the example set, FY2026 with adjusted counts, and FY2027, one box changed at a time. Re-create it as a real test.

- [ ] **Step 1: Write the test.** One `describe`. A signature of a scenario is `JSON.stringify` of, for each year in `FOUNDATION_YEARS`, `[cardModel(...).lines.map(l => l.text), todayText, foundationText]` with `blank = new Set()` and `{ example: true }`. A table of perturbations, each a function `Boxes -> Boxes`, one per box id: the 8 grade boxes (`value*2+3`), `state-placed` (+7), `econ`, `el`, `econ-prior`, `el-prior` (`*2+3`), `density` (150, a different weight band; and a second entry `density-blank` setting `null`), `small-school-name` (name `'Hill School'` with enrollment 80 if blank), `small-school-enrollment` (name `'Hill School'`, enrollment 150), `prior-year-membership` (`*2+3`), `spending` (`*1.1+1000`), `cla` (0.95), `statewide-avg` (`*1.1`), `capital-reserve` (100,000), `bond-exclusion` (50,000), `act84-decrease` (0.02). Starts: from the `foundation card, filled` scenario's `boxes` and `foundation` (card boxes and series); sets: `example` (the scenario's own parameters), `fy2026` and `fy2027` each `mergeParameterSets(loadParameterFile(...), exampleFoundationParameters())`; FY2026 starts with `povertyEarlier: 25, englishEarlier: 4`, the others leave both `undefined`; start variants: `filled`, `small school named` (`smallSchoolName: 'Hill School', smallSchoolEnrollment: 60`), `over threshold` (`spending: 20_000_000`), `over threshold with bonds` (`spending: 20_000_000, capitalReserve: 100_000, bondExclusion: 50_000`). For each (set, start) the test collects the ids whose perturbation changes the signature.
- [ ] **Step 2: Assert**, with the values the Task 1 attempt measured (3 sets x 4 starts):
  - the union over all (set, start) of changed ids equals exactly: the 8 grade ids, `state-placed`, `econ`, `el`, `econ-prior`, `el-prior`, `density` (including `density-blank`), `small-school-name`, `small-school-enrollment`, `spending`, `cla`, `statewide-avg`, `capital-reserve`, `bond-exclusion`, `act84-decrease`; and `prior-year-membership` is **not** in it (a comment says: the card does not read it; the page shows it only when a small school is named, as `/model/` does);
  - `small-school-name` and `small-school-enrollment` change the card only in the two `over threshold` starts (never in `filled` or `small school named` at 3,370,000 spending); `statewide-avg`, `capital-reserve`, `bond-exclusion` change it only in an `over threshold` start; `act84-decrease` changes it in FY2026 from `filled`;
  - a pinned example (the Task 1 attempt's own numbers; derive them again and use what you measure if the engine gives the same): on the example set at spending 20,000,000, adding the school `Hill School` with enrollment 80 changes weighted membership from 476.5 to 492.5 and today's rate from $7.4932 to $7.1523 (`todayText`), and the new-formula rate from $6.3820 to $6.1093; at spending 4,000,000 nothing moves;
  - `prior-year-membership` set to `null` (blank) equals the signature with it filled, in every (set, start), and `cardModel(...).blocked === 'none'` for all five years in every start.
- [ ] **Step 3: Run** `npx vitest run site/src/scripts/wizard/card-boxes.test.ts`. Expected: PASS. If the union differs from the list above, **stop and report to the controller**: the page's boxes change and the owner must hear it.
- [ ] **Step 4: Mutation probe.** Edit `foundation-card.ts` locally so a line ignores `density` (or drop the small-school weight from today's rate) and confirm the test fails; revert.
- [ ] **Step 5: Commit** `test: pin the boxes the foundation card reads`.

---

### Task 2: The step-set registry

**Files:**
- Create: `site/src/scripts/wizard/page-steps.ts`, `site/src/scripts/wizard/page-steps.test.ts`
- Modify: none (nothing consumes it yet)

**Interfaces:**
- Consumes: `WIZARD_STEPS`, `COMPARE_BOXES`, type `StepDef` from `./steps.ts`; `EXTRA_BOXES` from `./boxes.ts`; `openingStep` from `./state.ts`; type `StepKey` from `@vt-budget/model`.
- Produces (exact names later tasks import):
  - `type PageId = 'funding_taxes' | 'foundation_best_guess'`
  - `interface StepSet { readonly page: PageId; readonly steps: readonly StepDef[]; readonly ids: readonly string[]; readonly boxes: readonly string[]; readonly allBoxes: readonly string[]; readonly boxOrder: readonly string[]; readonly stepOfBox: ReadonlyMap<string, StepKey | 'start'>; numberOf(step: StepKey | 'start'): number; titleOf(step: StepKey | 'start'): string }`
    - `boxes`: the form boxes of the page's steps in order; `allBoxes`: `boxes` plus `EXTRA_BOXES` (equals today's `ALL_BOXES` for the full set); `boxOrder`: `boxes` plus `COMPARE_BOXES` (today's `BOX_ORDER` in `formula.ts`); `stepOfBox`: each box to its step, the compare boxes to `'compare'` (today's `STEP_OF_BOX` in both `formula.ts` and `math-view.ts`); `numberOf`: 1-based position, **0 when the step is not on the page**; `titleOf`: the step's title, `''` when not on the page.
  - `stepSetFor(page: PageId): StepSet`; `const FULL_STEP_SET: StepSet` (= `stepSetFor('funding_taxes')`); `pageIdOf(value: string | null | undefined): PageId` (unknown or missing → `'funding_taxes'`).

- [ ] **Step 1: Write `page-steps.test.ts` (failing).** Assertions, with the spec's values:
  - `stepSetFor('funding_taxes').steps` deep-equals `WIZARD_STEPS` (8 steps); its `allBoxes` equals `[...WIZARD_STEPS.flatMap(s => s.boxes), ...EXTRA_BOXES]`.
  - `stepSetFor('foundation_best_guess').ids` equals `['start','students','extra_weight','sparse_small','spending_town','state_figure','compare']`; **every one of its steps deep-equals the step with the same id in `WIZARD_STEPS`** (same title, bar, ask, boxes, required: no step is trimmed; only Result is left out).
  - Both sets: every step id exists in `WIZARD_STEPS`; `required` is a subset of `boxes` for each step; no box appears in two steps; `numberOf('result')` is 7 on funding (Result is the seventh of eight steps; `compare` is the eighth) and **0** on the new page; `numberOf('compare')` is 8 and 7; `titleOf('result')` is `'Result'` and `''`.
  - `pageIdOf(undefined)`, `pageIdOf('')`, `pageIdOf('nope')` are `'funding_taxes'`; `pageIdOf('foundation_best_guess')` is itself.
  - **Review Focus 1:** with `openingStep(search, hash, ids)` on the new page's seven ids: `('', '#step-8')` → 0; `('', '#step-7')` → 6; `('?spending=1000', '')` → 6 (no Result step, so the last); a query with only card boxes (`fy2025-spending`) → 6.
- [ ] **Step 2: Run, expect FAIL** (`page-steps.ts` missing).
- [ ] **Step 3: Implement `page-steps.ts`.** The new page's list is `WIZARD_STEPS` without the `result` step, by id. No copy changes.
- [ ] **Step 4: Run, expect PASS.** Then `npm run typecheck`.
- [ ] **Step 5: Commit** `wizard: step sets by page`.

---

### Task 3: Thread the step set through the wizard code

**Files:**
- Modify: `site/src/scripts/wizard/formula.ts` (lines 88–93 maps, 257–272 `blockerTarget`, `stepRows`, `needsFor`/`blankBoxesUnder` rank), `site/src/scripts/wizard/math-view.ts` (lines 18–22 map, 57 `stepNumber`, 95, 145, `renderMath`), `site/src/scripts/wizard/model-page.ts` (lines 21, 31, 70, 216–219)
- Test: `site/src/scripts/wizard/formula.test.ts`, `math-view.test.ts`, `steps.test.ts` (existing, must pass unchanged), plus new cases below.

**Interfaces:**
- Consumes: `StepSet`, `FULL_STEP_SET`, `pageIdOf`, `stepSetFor` (Task 2).
- Produces: `stepRows(ctx, roots, step, blankBoxes, set: StepSet = FULL_STEP_SET)`; `blockerTarget(ctx, roots, ref, set: StepSet = FULL_STEP_SET)`; `renderMath(container, rows, onGoto, onFocusBox, set: StepSet = FULL_STEP_SET)`; `modelWizard(root, set: StepSet = stepSetFor(pageIdOf(root.dataset.page)))`; `ALL_BOXES` still exported from `model-page.ts` (= `FULL_STEP_SET.allBoxes`).
- The module-level `BOX_ORDER`, `STEP_OF_BOX` (in both files) and `stepNumber` become reads from the set; delete the duplicate map (one source: `set.stepOfBox`, `set.boxOrder`, `set.numberOf`).

- [ ] **Step 1: Write the failing tests.**
  - `formula.test.ts`: `blockerTarget` with the new page's set returns, for every box on the page, the same `box` as with the full set and a `stepIndex` equal to the full set's (the new page loses only the Result step, which holds no box, so every box keeps its step index); with the default argument the existing results do not change.
  - `math-view.test.ts` (**Review Focus 2**): draw a row whose carried term has `fromStep: 'result'` with the new page's set: the chip has no `data-goto` attribute, its title does not contain `step 0`, and its text does not end in `· step 0`; with the full set the same row still has `data-goto="result"` and "step 7" wording. A "Needs:" line naming a box on a step the page has gets its "Go to step N" button with N from the **page's** numbering (use `compare`'s `fy2025-spending`: 7 on the new page, 8 on the full set).
  - `steps.test.ts`: unchanged (it must still pass).
- [ ] **Step 2: Run the new tests, expect FAIL.**
- [ ] **Step 3: Implement** the argument and the defaults; `modelWizard` passes `set.steps`, `Object.fromEntries(set.steps.map(...required))` and `set.ids` to `initWizard` / `openingStep`, and `set.allBoxes` into `blankBoxes(...)` calls where it used `ALL_BOXES`. `goToStep` finds the index in `set.ids`.
- [ ] **Step 4: Run** `npx vitest run site/src/scripts/wizard site/src/scripts/foundation-wire.test.ts` and `npm run typecheck`: all pass; the full suite count equals the baseline plus the new tests.
- [ ] **Step 5: Mutation probes** (revert each): make `numberOf` return 1-based for a missing step; make `blockerTarget` ignore the set; each must fail a test above.
- [ ] **Step 6: Commit** `wizard: formula, math view and page glue take a step set`.

---

### Task 4: Move the page into one shared template (Funding & Taxes only, output unchanged)

**Files:**
- `git mv site/src/pages/model/index.astro site/src/components/ModelWizardPage.astro`
- Create: `site/src/pages/model/index.astro` (thin)
- Modify: `site/src/scripts/wizard/steps.test.ts` (`PAGE` constant → the component path; line 12)

**Interfaces:**
- Consumes: `pageIdOf`, `stepSetFor` (Task 2).
- Produces: component `ModelWizardPage.astro` with props `{ page: PageId; title: string; description: string; h1: string }` and slots `intro` (the "About this tool" fold), `assumptions-intro` (the paragraph at the top of "What we assumed"), `limits` (the "What this tool will not do" fold's merger text). It renders `<div class="wizard" data-wizard data-page={page}>`. For this task `page` is always `'funding_taxes'`.

- [ ] **Step 1: Baseline.** In a scratch worktree (skill `vt-site-build-parity-check`, steps 1–3) check out the commit this task starts from (the head of Task 3), build it, and keep its `site/dist` as the baseline. Note the page count (`check:seo` reports it).
- [ ] **Step 2: Move and parametrize.** All markup stays hand-written in the component, in the same order, with the same `data-step` sections (the source-text tests read it). Text that differs per page goes through the props and slots; the Funding & Taxes page fills the slots with today's exact text. Add `data-page={page}` to the `[data-wizard]` element. The mount `<script>` is unchanged.
- [ ] **Step 3: Point `steps.test.ts`** at the component file. Run `npx vitest run site/src/scripts/wizard/steps.test.ts`: all 8-panel, form-id and fold tests pass unchanged.
- [ ] **Step 4: Parity.** Build the branch; compare `site/dist/model/index.html` with the baseline (token-diff, as the skill step 4). **The only allowed difference is the new attribute `data-page="funding_taxes"`.** Every other built file is byte-identical (`diff -rq`). Record the command and result in the commit message.
- [ ] **Step 5: Run** `npx vitest run`, `npm run typecheck`, `cd site && npm run build && npm run check` (0 errors).
- [ ] **Step 6: Commit** `site: the model page is one shared component`.

---

### Task 5: The new page, the menu entry and the analytics property

**Files:**
- Create: `site/src/pages/model/foundation/index.astro`
- Modify: `site/src/components/ModelWizardPage.astro` (page-conditional panels, driven by `stepSetFor(page)`), `site/src/layouts/Base.astro` (`modelingNav`, line 52), `site/src/lib/suggest-edit.ts` (`STATIC_PAGE_SOURCES`) and `suggest-edit.test.ts`, `site/src/scripts/model-tool.ts` (the `capture` wrapper at lines 865–872), `docs/follow-ups.md`
- Test: `site/src/scripts/wizard/steps.test.ts` (new `describe` for the new page), `site/src/scripts/wizard/model-page-source.test.ts` (new: reads the component's source text), `site/src/scripts/wizard/built-model-pages.test.ts` (new: reads the built `site/dist` HTML and is skipped when `site/dist` is missing; the controller runs it right after a build)

**Interfaces:**
- Consumes: `stepSetFor` (Task 2); the component and slots (Task 4).
- Produces: route `/model/foundation/`; `modelingNav` entry `['/model/foundation/', 'Foundation Formula Best Guess']` directly after `['/model/', 'What-if tool']` (the rename is Task 6); PostHog property `page` on every event sent through the `capture` wrapper, read from `document.querySelector('[data-wizard]')?.dataset.page`, omitted when absent.

- [ ] **Step 1: Write the failing tests.**
  - `model-page-source.test.ts` (the component's source text, as `steps.test.ts` does): each of the eight `<section ... data-step="X">` panels is guarded by a test on the set (`set.ids.includes('X')`, or the helper the implementer names, but one pattern for all eight); the holder is `<div hidden>`, carries no `data-wizard-panel` and no `data-math`, and contains `id="summary"`, `id="blockers"`, `id="walkthrough"`; every form id appears once in the source.
  - `built-model-pages.test.ts` (**Review Focus 5**, on `site/dist/model/foundation/index.html` and `site/dist/model/index.html`): the new page has exactly seven `data-wizard-panel` sections with `data-step` in the order of `stepSetFor('foundation_best_guess').ids`, none with `data-step="result"`; the holder is present, `hidden`, and outside every `data-wizard-panel`; `id="citations"` and `id="assumptions"` appear once; every form id appears once; the sparse step on the new page holds the same boxes as on `/model/` (`density`, `small-school-name`, `small-school-enrollment`, `prior-year-membership`); the h1 and `<title>` contain `Foundation Formula Best Guess`; the new page contains no "savings"; `/model/` still has eight panels.

- [ ] **Step 2: Run the source test, expect FAIL** (the built test is skipped until Step 4's build).
- [ ] **Step 3: Implement.** The component renders only the panels in `set.ids`; the Result panel's holder replaces it for a page without Result. The new page's slots: an `intro` fold in 5th-grade words (best guess, not law yet, leaves a lot out, link to Funding & Taxes for today's rate), an `assumptions-intro` that does not mention merging schools, and a `limits` fold that lists `OMISSION_FACTS`. Menu entry, `STATIC_PAGE_SOURCES` entry (page file), analytics property, and a `docs/follow-ups.md` row: "A shareable link for the Best Guess page (share-link.ts is tied to the main form's boxes)".
- [ ] **Step 4: Run** `npx vitest run`, `npm run typecheck`, then `cd site && SITE_URL=https://www.vermont-school-budgets.org npm run build && npm run check && npm run check:seo`, then `npx vitest run site/src/scripts/wizard/built-model-pages.test.ts` from the root (it needs the build). Expected: all pass; the page count is the baseline plus exactly 1.
- [ ] **Step 5: Controller's browser check** on the built page (serve `site/dist` on a port from 4100–4119, bound to 0.0.0.0): at `/model/foundation/` load Addison Central, FY2027; there are seven steps; step 7 shows the card with figures and the "Your rate as billed today" line with a number; fill `density`, `act84-decrease`; Next is disabled on step 7; step 4 shows the same boxes as on Funding & Taxes (density and the small-school boxes); with spending over the threshold, naming a school with an enrollment moves the card's "today" rate; no sideways scroll at 390 px; Funding & Taxes still has eight steps and the card as step 8. Compare the card's figures on both pages for the same inputs: equal.
- [ ] **Step 6: Commit** `site: the Foundation Formula Best Guess page`.

---

### Task 6: Rename the What-if tool to Funding & Taxes

**Files:**
- Modify: `site/src/layouts/Base.astro:53`, `site/src/pages/model/index.astro` (title, h1 props), `site/src/pages/combiner/index.astro:21`, `site/src/pages/index.astro:86`, `site/src/pages/methodology/index.astro:112`, `site/src/pages/groupings/[number].astro:351`; comments saying "the what-if tool" in `site/src/scripts/{wizard/shell.ts,share-link.ts,district-inputs.ts,model-tool.ts,combiner-share.ts,adjusted-mode.ts}`
- Test: `site/src/scripts/wizard/model-page-source.test.ts` (add)

- [ ] **Step 1: Write the failing test.** Over `site/src/pages`, `site/src/layouts`, `site/src/components` (not tests), no file contains `What-if tool` or `what-if tool` (case-insensitive, with or without "The"); `Base.astro`'s `modelingNav` first entry is `['/model/', 'Funding & Taxes']` and the second `['/model/foundation/', 'Foundation Formula Best Guess']`; the `/model/` page's `<title>` starts `Funding & Taxes`. The common noun "what-if" (a scenario) stays allowed: assert the other hits are unchanged by counting them (the count from `grep -rniE "what-?if" site/src/pages site/src/layouts` minus the six name spots; pin the number the implementer measures before editing, and say it in the test name).
- [ ] **Step 2: Run, expect FAIL. Implement** the seven name spots and the six comments. The home card heading becomes `Funding & Taxes`; its sentence stays unless it says "what-if tool". `/model/`'s meta description and "About this tool" text stay.
- [ ] **Step 3: Parity again** (skill steps 3–4), against a build of Task 5's head: the built `/model/` differs only in `<title>`, the h1 and the menu label; every other built page differs only in the menu label text in the header (and, on the five pages with a name spot, that sentence). List the changed pages and confirm the set is "every page (menu)" and nothing else.
- [ ] **Step 4: Run** `npx vitest run`, typecheck, build, `check`, `check:seo`.
- [ ] **Step 5: Commit** `site: rename the What-if tool to Funding & Taxes`.

---

### Task 7: Whole-branch verification and hand-off

**Files:** none (a report: `.superpowers/sdd/2026-12-17-foundation-page/final-report.md`, git-ignored)

- [ ] **Step 1: Checks, all reported with their output:** `npm run typecheck`; `npx vitest run` (counts vs the baseline); `npm run validate`; `cd site && SITE_URL=https://www.vermont-school-budgets.org npm run build && npm run check && npm run check:seo`.
- [ ] **Step 2: Browser walk** of both pages, in example mode and in live FY2027 with a loaded district, at desktop width and 390 px: step counts (8 and 7), the step-bar names, Next/Back at the ends, the card on both pages for identical inputs (equal figures), no sideways scroll, the print preview of the new page has no hidden holder text. List what was not checked (screen reader, real phone).
- [ ] **Step 3: Report** branches with unpushed commits, the parity results, anything the owner must decide (the sparse-step copy; whether to add a pointer from step 8 to the new page; the share link follow-up). Do not push.

---

## Self-review

**Spec coverage** (spec line → task):

| Spec requirement | Task |
|---|---|
| New page `/model/foundation/`, h1/title, seven steps | 2 (list), 5 |
| Rename to Funding & Taxes (menu, h1, title, home, combiner, methodology, groupings, comments) | 6 |
| Full card in both places (step 8 stays) | 4 (unchanged), 5 (check equal figures) |
| One template, one card component, no copy | 4, 5 |
| Step list as a value, no page branch in shared code | 2, 3 |
| `data-page` lookup, default on unknown | 2, 3, 4 |
| Keep every box of every kept step; drop only Result (small school boxes stay: the card reads them over the threshold) | 1, 2, 5 |
| Result holder with `#summary/#blockers/#walkthrough`, no `data-wizard-panel`, no `data-math` | 5 |
| `#citations`, `#assumptions` kept in both pages' folds | 4, 5 |
| Chips for absent steps plain; no "step 0" | 3 |
| Perturbation test pinned over matrix and live sets | 1 |
| Card figures equal on both pages for the same inputs | 1 (engine level), 5 (browser) |
| `STATIC_PAGE_SOURCES` entry; sitemap automatic; `check:seo` | 5 |
| PostHog `page` property | 5 |
| No Copy link on the new page; follow-up row | 5 |
| Parity: Funding & Taxes unchanged except the name | 4, 6 |
| `steps.test.ts` pointed at the component | 4 |
| `openingStep` deep-link behavior on seven steps | 2 |

**Not in the design but in the plan:** none. **In the design, left out of the plan on purpose:** the final intro words (the builder writes them, Task 5); a pointer from step 8 to the new page (a "my call": none).

**Type consistency:** `StepSet`, `FULL_STEP_SET`, `stepSetFor`, `pageIdOf` are defined in Task 2 and used under those names in Tasks 3–5. The defaulted last argument keeps every pre-Task-3 call valid, so Task 3 touches no test that passes today.

**Task order:** Task 1 uses only existing symbols. Task 2 uses existing symbols. Task 3 uses Task 2's. Task 4 uses `pageIdOf`. Task 5 uses Tasks 2 and 4. Task 6 edits the page Task 4 created and the menu Task 5 edited.

**Proportion:** the plan states interfaces, test names, assertions and pinned values, not function bodies.
