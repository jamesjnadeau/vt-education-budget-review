# Wizard math box follows the box you are in — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** On `/model/` and `/model/foundation/`, focusing a box narrows that step's math box to the rows that use the box, draws a line from the box to those rows, and keeps every other row behind a "Show me all the math steps" link.

**Architecture:** `stepRows` records which form boxes each row rests on (read from the engine's node tree). A new pure module (`math-focus.ts`) turns rows plus the reader's selection into a view (which rows, how many hidden, whether a line). `mathMarkup`/`renderMath` take that view as an optional argument, so with no selection the output is byte-identical to today. `model-page.ts` holds the selection and redraws; a small module (`math-lines.ts`) draws the SVG line.

**Tech Stack:** TypeScript, Astro 7 site, vitest (`environment: 'node'`, no DOM), plain CSS in `site/src/styles/wizard.css`.

**Spec:** `docs/superpowers/specs/2026-12-17-wizard-math-follows-box-design.md` (approved by the owner 2026-12-17). Mockup B: `/workspace/scratch/wizard-math-align-mockups/align-v1.html`. Read both before starting.

**Branch / worktree:** `site/wizard-math-follows-box` in `/workspace/scratch/wt-math-align` (already holds the spec). Do not push; the owner says when.

## Global Constraints

- All paths below are under `site/src/` unless they start with `docs/`.
- No change to any engine value, parameter, citation or row. `stepRows` still keeps only rows tagged with the step.
- With no box selected, `mathMarkup` and `renderMath` output must be byte-identical to `origin/main` (pinned by Task 1). The compare step's math box (drawn by `renderFoundationCard` through `renderMath`) is never given a focus view.
- Narrowing applies only when the selected box feeds at least 1 row and at least 1 row does not use it. The line is drawn only when narrowing applies and 1 to 4 rows use the box. Line hidden at `max-width: 760px`.
- Link text, verbatim from the owner: `Show me all the math steps`. Mine: ` (N more)` after it; `Show only the math for this box` when showing all; title line `Math that uses “<box label>”`. Public words at about 5th-grade level (AGENT.md); run the humanizer pass on these three strings and the CSS-free copy in Task 4.
- Tests are `environment: 'node'`: no DOM. Logic that needs tests lives in pure modules.
- Setup for running tests in the worktree (no `node_modules` there): `mkdir node_modules`, symlink every entry of `/workspace/vt-education-budget-review/node_modules` into it **except** `@vt-budget`, then create `node_modules/@vt-budget/{model,site,tools}` as symlinks to the worktree's own `model`, `site`, `tools`. (A plain symlink to the main checkout resolves `@vt-budget/model` to an older copy and `tag is not a function` follows.) Delete `node_modules` before the final report; it is ignored by git.
- Checks before "done", all of them: `cd site && npm run build && npm run check`; root `npm run typecheck`; `npx vitest run`. Report each result, and name any you did not run.

## Review Focus

1. A box that feeds no row (blank capital reserve, bond exclusion, small-school boxes): panel unchanged, no link, no line. (Task 3)
2. A box that feeds every row or nearly (statewide average on the `example set`: 6 of 6): nothing hidden, no link, no line. (Task 3)
3. Clicking the link blurs the box: the selection must survive, and keyboard focus must land on the redrawn link. (Task 6)
4. Every keystroke redraws the math box: selection, show-all and open "In legal words" sections survive. (Task 6)
5. Going to another step clears the selection; a step opens showing every row. (Task 6)
6. The density box selects the sparsity row (`PICKED_BY`) even where no node rests on it. (Task 3)

---

### Task 1: Pin today's math markup before any edit

**Files:**
- Create: `scripts/wizard/math-baseline.test.ts`

**Interfaces:**
- Consumes: `treeMatrix()` from `tree-matrix.ts`, `stepRows` from `formula.ts`, `mathMarkup` from `math-view.ts`, `WIZARD_STEPS` from `steps.ts`.
- Produces: a test that fails if `mathMarkup(rows, step, null, new Set())` changes for any matrix scenario and any step but `start`; also for the compare roots of the three `foundation card` scenarios (`s.compare.rootsFor(year)` with step `'compare'`, every year in `FOUNDATION_YEARS`).

- [ ] **Step 1:** Write `math-baseline.test.ts`: build one string by concatenating `${scenario.name}|${step}|${mathMarkup(...)}` over every scenario and step (with `blank = new Set()`), plus the compare roots, and assert its sha256 (`node:crypto`) equals a constant `BASELINE`. Start with `BASELINE = ''`.
- [ ] **Step 2:** Run `npx vitest run site/src/scripts/wizard/math-baseline.test.ts` from the repo root. It fails and prints the actual hash.
- [ ] **Step 3:** Paste the printed hash into `BASELINE`. Run again: passes. This hash comes from untouched code, so do it before Task 2.
- [ ] **Step 4:** Commit: `git add site/src/scripts/wizard/math-baseline.test.ts && git commit -m "test: pin the math box markup before the focus change"`.

### Task 2: `FormulaRow.boxes`

**Files:**
- Modify: `scripts/wizard/formula.ts` (the `FormulaRow` interface; the `rows.push({...})` in `stepRows`)
- Test: `scripts/wizard/formula.test.ts`

**Interfaces:**
- Produces: `FormulaRow.boxes: readonly string[]` — the ids of every form box (via the existing `boxOf(tagOf(ctx, node))`) on any input node under the row's node, through all of its inputs, sorted by first appearance in `inputsFirst` order, no duplicates. Rule-check parameter nodes count as inputs of nothing (they carry no box).

- [ ] **Step 1: Write failing tests** in `formula.test.ts` (use the file's `scenarioNamed`/`rows` helpers). Pins from a tree walk on 2026-12-17; re-derive them with a throwaway script if the matrix differs:
  - `example set`, step `students`: row `pre-K average` has `boxes` equal `['prek-1','prek-2']` (as a set); `grades 9–12 average` is `g912-1`,`g912-2`; `students counted` is those eight year boxes plus `state-placed` (9); `students entered, both years` is the eight year boxes.
  - `example set`, `extra_weight`: `extra for low-income homes` includes `econ` and not `el`; `extra for English learners` includes `el` and not `econ`.
  - `FY2027 file`, `state_figure` (10 rows): exactly 8 rows include `statewide-avg`; exactly 4 include `act84-decrease`.
  - `example set`, `state_figure` (6 rows): all 6 include `statewide-avg`.
  - `FY2027 file, every box blank`, `sparse_small` (3 rows): all 3 include `density`.
  - A row of a step with no input of its own (`example set`, `result`, `your tax rate as billed`) has a `boxes` array (it may list earlier steps' boxes).
- [ ] **Step 2:** Run `npx vitest run site/src/scripts/wizard/formula.test.ts`; expect the new tests to fail (`boxes` undefined).
- [ ] **Step 3:** Add the field and fill it in `stepRows` with one memoised walk over `n.inputs` per call (a `Map<string, Set<string>>` keyed by node id). One-line approach: reuse `inputsFirst`'s visit order; collect only where `n.op === 'input'`.
- [ ] **Step 4:** Run the whole file and `math-baseline.test.ts`: all pass (the field does not touch markup).
- [ ] **Step 5:** Commit: `feat: each formula row names the form boxes it rests on`.

### Task 3: `math-focus.ts` (pure)

**Files:**
- Modify: `scripts/wizard/steps.ts` (export the row-to-box map), `scripts/wizard/math-view.ts` (import it instead of its local `PICKED_BY`)
- Create: `scripts/wizard/math-focus.ts`, `scripts/wizard/math-focus.test.ts`
- Test: `scripts/wizard/steps.test.ts` (one line pinning the map)

**Interfaces:**
- Produces in `steps.ts`: `export const PICKED_BY_ROW: Readonly<Record<string, string>> = { 'sparse.weight': 'density' }` (moved from `math-view.ts`, unchanged value and comment).
- Produces in `math-focus.ts`:
  - `export const LINE_MAX_ROWS = 4;`
  - `export interface MathFocus { readonly selected: string | null; readonly showAll: boolean }`
  - `export interface FocusView { readonly narrowed: boolean; readonly shown: readonly FormulaRow[]; readonly related: ReadonlySet<string>; readonly hiddenCount: number; readonly line: boolean }` (`related` holds `nodeId`s; empty when not narrowed).
  - `export function rowUsesBox(row: FormulaRow, box: string): boolean` — `row.boxes.includes(box) || PICKED_BY_ROW[row.key] === box`.
  - `export function focusView(rows: readonly FormulaRow[], focus: MathFocus): FocusView`. `narrowed = selected !== null && 1 <= related.size < rows.length`. `shown` = related rows (in order) when `narrowed && !showAll`, else every row. `hiddenCount = rows.length - shown.length`. `line = narrowed && related.size <= LINE_MAX_ROWS`.

- [ ] **Step 1: Write failing tests** in `math-focus.test.ts` over real rows from the matrix (same helpers as Task 2):
  - `selected: null` → `narrowed` false, `shown` is all rows, `hiddenCount` 0, `line` false.
  - `example set` `students`, `selected: 'k5-2'` → narrowed, `shown` names are `K–5 average`, `students counted`, `students entered, both years`; `hiddenCount` 3; `line` true. With `showAll: true` → `shown` is all 6, `hiddenCount` 0, `related.size` 3, `line` true.
  - `selected: 'state-placed'` → `shown` is only `students counted`; `line` true.
  - Review Focus 1: `example set` `state_figure`, `selected: 'capital-reserve'` → not narrowed, all rows shown, no line.
  - Review Focus 2: `example set` `state_figure`, `selected: 'statewide-avg'` → not narrowed (6 of 6), `line` false. `FY2027 file` `state_figure`, `statewide-avg` → narrowed (8 of 10), `hiddenCount` 2, `line` false (8 > 4). `act84-decrease` → narrowed, 4 related, `line` true (the boundary: exactly 4).
  - Review Focus 6: `example set` `sparse_small`, `selected: 'density'` → narrowed, shown is the row keyed `sparse.weight` only. `FY2027 file, every box blank` `sparse_small`, `density` → 3 of 3: not narrowed.
  - `selected` naming a box on no row of the step (`'econ-prior'` on `extra_weight`) → not narrowed.
  - Invariant over every scenario × step × box of that step: `shown.length + hiddenCount === rows.length`; and `narrowed` implies `related.size >= 1` and `shown.length < rows.length` when `showAll` is false.
- [ ] **Step 2:** Run; fail (module missing).
- [ ] **Step 3:** Implement the module and the `steps.ts` move. In `steps.test.ts` add `expect(PICKED_BY_ROW).toEqual({ 'sparse.weight': 'density' })`.
- [ ] **Step 4:** Run `math-focus`, `steps`, `math-view`, `math-baseline` tests: all pass.
- [ ] **Step 5:** Commit: `feat: pure view of which math rows a box selects`.

### Task 4: Markup and `renderMath` take a focus view

**Files:**
- Modify: `scripts/wizard/math-view.ts` (`mathMarkup`, `rowMarkup`, `renderMath`)
- Test: `scripts/wizard/math-view.test.ts`

**Interfaces:**
- Consumes: `FocusView` from Task 3.
- Produces:
  - `export interface MathFocusDraw { readonly view: FocusView; readonly selected: string; readonly showAll: boolean }`
  - `mathMarkup(rows, step, lit, open, set = FULL_STEP_SET, focus?: MathFocusDraw): string` — appended parameter. Draws the same rows as `focus.view.shown` (so pass the full `rows`; `mathMarkup` filters by `view.shown`'s `nodeId`s). When `focus` is undefined or `!focus.view.narrowed`: byte-identical to today.
  - When narrowed: directly after the title, `<p class="wizard-math-for">Math that uses “LABEL”</p>` (`LABEL` = `BOX_LABEL[selected] ?? selected`, escaped); a row in `view.related` gets class `wizard-row rel`; with `showAll`, a row not in `related` gets `wizard-row dim`; after the rows and before the legend: `<p class="wizard-more"><button type="button" class="wizard-more-btn" data-show-all>TEXT</button></p>` where TEXT is `Show me all the math steps (N more)` (N = `view.hiddenCount`) or, when `showAll`, `Show only the math for this box`.
  - `renderMath(container, rows, onGoto, onFocusBox, set = FULL_STEP_SET, focus?: { draw: MathFocusDraw; onToggleAll: () => void })` — a click on `[data-show-all]` calls `onToggleAll` (checked before the other click cases). With no `focus`, behaviour is today's.

- [ ] **Step 1: Write failing tests** (existing helpers; build the view with `focusView`):
  - Narrowed `students` / `k5-2`: the markup holds exactly 3 `data-row=` rows; contains `Math that uses “FY2027 kindergarten through grade 5”` (check the real `BOX_LABEL['k5-2']` text and use it); contains `Show me all the math steps (3 more)`; exactly one `data-show-all`; the 3 rows carry `rel`; the legend appears once.
  - Same with `showAll: true`: 6 rows, 3 `rel`, 3 `dim`, link text `Show only the math for this box`, no "(N more)".
  - Not narrowed (`state_figure` / `capital-reserve`, and `selected: null`): markup `toBe` the markup from the call with no `focus`; no `data-show-all`, no `wizard-math-for`.
  - Escapes: a label with `<` cannot occur (labels are constants); assert the `BOX_LABEL` text is passed through the existing `esc`.
  - `renderMath` source check (the file has no DOM tests; follow `model-page-source.test.ts`'s style of reading source text): `math-view.ts` contains the `data-show-all` branch before the `data-goto` branch in `container.onclick`.
- [ ] **Step 2:** Run; fail.
- [ ] **Step 3:** Implement. `rowMarkup` gets a `cls` parameter appended to `wizard-row`. Humanizer pass on the three strings.
- [ ] **Step 4:** Run `math-view`, `math-baseline`, `formula` tests: pass (baseline proves the no-focus path did not move).
- [ ] **Step 5:** Commit: `feat: the math box can show only the rows a box uses`.

### Task 5: `math-lines.ts`

**Files:**
- Create: `scripts/wizard/math-lines.ts`, `scripts/wizard/math-lines.test.ts`

**Interfaces:**
- Produces:
  - `export function linePath(x1: number, y1: number, x2: number, y2: number): string` — `M x1,y1 C mx,y1 mx,y2 x2,y2` with `mx = (x1 + x2) / 2`, numbers rounded to 1 decimal.
  - `export function drawLines(cols: HTMLElement, box: HTMLElement, rows: readonly HTMLElement[]): void` — finds or creates one `<svg class="wizard-lines" aria-hidden="true">` as the last child of `cols`, empties it, and for each row adds a gold path (`stroke: var(--gold-dark)`, width 2.5, round caps) from the box's right edge middle to `(row.left - 12, row.top + 16)` and a dot at each end, all relative to `cols`' rect.
  - `export function clearLines(cols: HTMLElement): void` — empties the svg if present.

- [ ] **Step 1:** Test `linePath` only (pure): `linePath(0, 10, 100, 50)` equals `'M0,10 C50,10 50,50 100,50'`; a decimal input rounds to 1 place.
- [ ] **Step 2:** Run; fail. **Step 3:** Implement both. **Step 4:** Run; pass.
- [ ] **Step 5:** Commit: `feat: draw a line from a box to the math rows that use it`.

### Task 6: Wire it into the page, style it, check it in a browser

**Files:**
- Modify: `scripts/wizard/model-page.ts` (state, `drawMath`, `focusin`, step change, link, lines), `styles/wizard.css`
- Test: `scripts/wizard/model-page-source.test.ts` (source-text checks, same style as that file)

**Interfaces:**
- Consumes: `focusView`, `renderMath`'s new argument, `drawLines`/`clearLines`.
- Produces (inside `modelWizard`): `let selection: { step: StepKey; box: string } | null`, `let showAll: boolean`, `function drawMath(): void` (redraws every step's math box from `last`, passing a focus only to the box of `selection.step`; compare and start are untouched), `function drawLinesNow(): void`.

- [ ] **Step 1: Behaviour, in code.**
  - `onResult` calls `drawMath()` instead of its inline loop (keep the `blank`, `drawCard`, blocker-list lines as they are).
  - The existing `form` `focusin` handler also sets `selection` when `e.target.id` is in `set.stepOfBox` with a step that has a math box (not `start`, not `compare`) **and** differs from the current box; then `showAll = false`, `drawMath()`. A `focusin` on a non-box element changes nothing. `focusout` does **not** clear `selection`.
  - `onStep` (the `initWizard` option) clears `selection`, sets `showAll = false`, calls `drawMath()` and `clearLines` on every panel.
  - `onToggleAll`: flip `showAll`, `drawMath()`, then `container.querySelector<HTMLElement>('[data-show-all]')?.focus()` (the redraw replaced the button).
  - Lines: after `drawMath`, if `window.matchMedia('(max-width: 760px)').matches` is false and the selected step's view has `line`, call `drawLines(cols, boxElement, container.querySelectorAll('.wizard-row.rel'))` for the active panel's `.wizard-cols`; otherwise `clearLines`. Redraw lines on `window` `scroll` and `resize` (one `requestAnimationFrame` at a time) and when `selection` changes.
- [ ] **Step 2: Source tests** in `model-page-source.test.ts` (read `model-page.ts` as text): contains no `focusout` handler that assigns `selection`; calls `drawMath()` from `onResult`; passes no focus to the `compare` box (`renderMath(box, stepRows(ctx, compare.rootsFor(year), 'compare'`... line has no sixth argument).
- [ ] **Step 3: CSS** in `wizard.css`: `.wizard-math-for` (muted, 0.82rem), `.wizard-row.rel` (gold-soft gradient and a gold left edge, as in the mockup's `.row.rel`), `.wizard-row.dim { opacity: .4 }`, `.wizard-more` and `.wizard-more-btn` (link look, focus ring in `--wizard-lit`), `.wizard-cols { position: relative }` and `.wizard-lines { position: absolute; inset: 0; width: 100%; height: 100%; pointer-events: none; overflow: visible; z-index: 3 }`. In the `@media (max-width: 760px)` block add `.wizard-lines { display: none }`. Check `.wizard`'s `overflow: clip` does not cut the line at the panel edge.
- [ ] **Step 4: Run** `npx vitest run`, then `cd site && npm run build && npm run check`, then root `npm run typecheck`.
- [ ] **Step 5: Walk it in a browser** (serve `site/dist` with `python3 -m http.server 4105 --bind 0.0.0.0`; port from 4100–4119, background): at 1100px and 390px on `/model/` and `/model/foundation/`, "Use the example", and check each of: Students step, click `FY2027 kindergarten` box → 3 rows, one link, a line to each; click the link → 6 rows, dimmed, keyboard focus on the link; scroll the page → the line follows; Weights step, `econ` → 1 row; State figure step, statewide average (FY2027 file) → 8 of 10, no line; Act 84 box → 4 rows and a line; capital reserve → panel unchanged; Next, then Back → selection cleared; the compare step's math box looks as before. Take a screenshot of each and read the console for errors. Stop the server.
- [ ] **Step 6:** Commit: `feat: the wizard math box follows the box you are in`.

---

## Self-review

**Spec coverage** (spec line → task):

| Spec line | Task |
|---|---|
| Focus a box, math narrows to rows that use it | 2, 3, 4, 6 |
| Line from box to rows; only 1–4 rows; hidden at 760px; follows scroll/resize | 3 (`line`), 5, 6 |
| "Show me all the math steps" link, `(N more)`, return link | 4, 6 |
| No box touched → every row, as today | 1, 3, 4 |
| `selected` persists after blur; clears on step change | 6 |
| Narrowing only when it hides ≥1 row and ≥1 row uses the box | 3 |
| Box feeding no row / every row → panel as is | 3 |
| Show-all dims the rows that do not use the box | 4 |
| Rows come from the node tree, not the chips | 2 |
| Density selects its row | 3 |
| Compare step untouched; chips, lit chips, "In legal words" unchanged | 1, 4, 6 |
| Both pages | 6 (shared code; walked on both) |
| Humanizer pass on new words | 4 |
| `aria-hidden` line | 5 |
| Math panel live-region wording (left to builder) | decision: none added; state it in the PR |

**Refinements of the spec:** the link is a `<button>` that is re-focused after the redraw (the spec said only "a real button"); the selection also changes when a box chip in the math box is clicked, because that focuses the box. Neither changes what the owner sees.

**Type consistency:** `FocusView`, `MathFocus`, `MathFocusDraw`, `PICKED_BY_ROW`, `drawLines`, `clearLines`, `linePath` are named identically wherever used above.
