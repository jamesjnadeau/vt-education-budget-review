# What-if Wizard Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Turn `/model/` into a seven-step, left-to-right wizard whose per-step formulas are drawn from the engine's own calculation tree.

**Architecture:** The engine gets an optional side-table of node tags (`step`, `key`, `slot`, `hint`) recorded on the `EngineContext`, with no change to any value, id or label. A pure site module turns tagged nodes into formula rows. A generic wizard shell (pure state plus a small DOM layer) slides panels, and `model/index.astro` regroups the existing form boxes into those panels. The engine island keeps finding boxes by id.

**Tech Stack:** TypeScript, Astro 7, Vitest (`environment: 'node'`, no DOM), plain CSS.

**Spec:** `docs/superpowers/specs/2026-12-16-model-wizard-design.md` (approved 2026-12-16). Read it first; this plan only records what the spec leaves to the builder.

**Mockups (reference only, throwaway):** `/workspace/scratch/wizard-mockups/.superpowers/brainstorm/66648-1797430006/content/wizard-v2.html` runs the real engine and shows the intended look, motion, chips and step bar. It sorts nodes by label; the real build uses tags. Pins below came from `/workspace/scratch/wizard-mockups/v2/t.cjs` (runs the same pipeline as `recompute()` against `engine.js`).

## Global Constraints

- Work in a worktree off `origin/main` (already: `/workspace/scratch/wt-model-wizard`, branch `design/model-wizard`; implement on a new branch `feat/model-wizard` from it). Commit; never push until the owner says so.
- No change to any engine value, parameter, weight, citation, node id, label or explanation. Existing tests and goldens pass unchanged.
- Public text at about a 5th-grade reading level (AGENT.md); keep load-bearing terms with a plain gloss on first use.
- Slide: 1s (`--wizard-slide: 1s`), own keyframes (do not install or copy Animate.css; it is Hippocratic License 2.1), 2000px distance, box clips overflow. Reduced motion: 150 ms crossfade.
- Height: a fixed 80% of the screen (`height: 80vh; height: 80dvh`, owner change; no minimum height); a step change centres the box (`block: 'center'`); step bar and Back/Next stay in view; a step scrolls inside. Math sits beside the boxes; stacks under below 760px wide. Print shows every step in order (`@media print`).
- Next is never blocked by a blank box. Step bar "done" means visited; a "has blanks" marker; clicks only to visited steps (back, or forward again to a visited one).
- Start step: "Use the example" = example mode with the made-up counts; "Type my own" = clear the made-up counts; "Load a district" fills from the district (owner decision). Cards only choose among the existing controls `parameter-mode`, `load-entity`, `load-year`. Every card first clears a loaded district (picker, notes, suggestions, estimates).
- Repo checks (the plan's "done"): root `npm run typecheck`, `npx vitest run`; `cd site && SITE_URL=https://vermont-school-budgets.org npm run build && npm run check && SITE_URL=https://vermont-school-budgets.org npm run check:seo` (`check:seo` in production mode fails unless the build also ran with `SITE_URL`; after a plain build use `npm run check:seo -- --preview`); `npm run build:data` only if generated data is touched.
- `node_modules` is gitignored; in a fresh worktree set it up as a directory of per-entry symlinks (`setup-node.sh`), not one `ln -s`.

## Review Focus

Failure modes the spec implies but no happy-path task exercises, most likely first. Each has a test in the owning task.

1. Every box blank ("Type my own"): no throw; each formula shows "—" and a plain "needs" line naming the blank boxes (Task 4, Task 7).
2. FY2026-adjusted mode (older-year poverty and English-learner boxes): every node is tagged and rows draw (Task 2, Task 4).
3. The hold-harmless floor with the prior-year box blank: the floor row says "unknown", it is not skipped (Task 2, Task 4). No live year has the floor today (fy2025/26/27 set `membership.hold_harmless_applies: false`; § 4010(e) is suspended in FY2025–FY2029), so the tests switch it on in a copy of a year file.
4. A year with excess spending suspended (a `passthrough` with no inputs): renders as a labeled value, not as a formula (Task 3, Task 4).
5. Interrupted motion: a click during a slide finishes it; a hidden tab does not strand a panel; reduced motion never slides (Task 6, Task 8).
6. Links: `?mode=…` alone opens at Start; any other scenario field opens at Result; `#step-N` wins over both (Task 5).

---

### Task 1: Tag API in the engine

**Files:**
- Create: `model/src/tags.ts`, `model/src/tags.test.ts`
- Modify: `model/src/types.ts` (`EngineContext`), `model/src/node.ts` (`createContext`), `model/src/index.ts`

**Interfaces:**
- Produces (exported from `@vt-budget/model`):
  - `type StepKey = 'students' | 'extra_weight' | 'sparse_small' | 'spending_town' | 'state_figure' | 'result'`
  - `const STEP_KEYS: readonly StepKey[]` (that order)
  - `type NodeHint = 'clamped_at_0' | 'rounded' | 'rule_check'`
  - `type Slot` = a string union of exactly these: `adm.{prek|k5|g68|g912}.{earlier|later}` (8), `state_placed`, `poverty_185.{earlier|later}`, `english_learners.{earlier|later}`, `density`, `small_school_enrollment`, `prior_year_membership`, `spending`, `cla`, `statewide_average`, `capital_reserve`, `bond_exclusion`, `act84_decrease`
  - `interface NodeTag { readonly step: StepKey; readonly key: string; readonly slot?: Slot | null; readonly hint?: NodeHint }`
  - `tag<T extends CalcNode>(ctx: EngineContext, node: T, t: NodeTag): T` records `t` under `node.id` in `ctx.tags` and returns the same node object.
  - `tagOf(ctx: EngineContext, node: CalcNode): NodeTag | undefined`
- `EngineContext` gains `readonly tags: Map<string, NodeTag>`; `createContext` creates it empty.

- [ ] **Step 1: Write failing tests** in `tags.test.ts`: `tag` returns the identical object (`toBe`); `tagOf` reads it back; an untagged node gives `undefined`; tagging does not change `node.value`, `node.id` or `node.explanation` (compare a `sum` node before and after); two contexts do not share tags; tagging the same node twice with a different step throws (`Error` message contains the node id).
- [ ] **Step 2: Run** `npx vitest run model/src/tags.test.ts`. Expected: FAIL (module missing).
- [ ] **Step 3: Implement** the types and functions above. The "twice" rule: same tag again is a no-op; a different tag throws.
- [ ] **Step 4: Run** `npx vitest run model` then `npm run typecheck`. Expected: all pass, no new type errors.
- [ ] **Step 5: Commit** `model: node tags (step, key, slot, hint) on the engine context`.

---

### Task 2: Tag the membership nodes, with a coverage test

**Files:**
- Create: `site/src/scripts/wizard/tag-coverage.test.ts`, `site/src/scripts/wizard/tree-matrix.ts`
- Modify: `model/src/membership.ts`, `model/src/demographic-counts.ts` (and `model/src/small-sparse.ts` only if the what-if page's tree calls it; the test says)

**Interfaces:**
- Consumes: `tag`, `tagOf`, `STEP_KEYS` (Task 1); `computeWeightedMembership`, `createContext`, `walk`/`toSteps` from `@vt-budget/model`; `exampleParameters` from `../model-tool.ts`; `loadParameterFile`, `listParameterFiles` for `model/parameters/fy2025.yaml`, `fy2026.yaml`, `fy2027.yaml`.
- Produces: `treeMatrix(): Array<{ name: string; ctx: EngineContext; roots: CalcNode[] }>` exported from the test file's sibling helper `site/src/scripts/wizard/tree-matrix.ts`, used again in Tasks 3 and 4. A scenario builds `computeWeightedMembership` (and from Task 3 on, `perWeightedPupil` and `townRate`) exactly as `recompute()` does (`site/src/scripts/model-tool.ts`, the block starting `const ctx = createContext(parameters)`), with `roots` = the membership result's `total`, `enteredHeadcountBothYears`, `gradeWeightTotal`, `demographicWeightTotal`, `allWeightsTotal`.

Scenario list for `treeMatrix` (each one a row): example parameters; each of the three real year files; for the example set: hold-harmless floor on (set `membership.hold_harmless_applies` true with a prior-year figure) and floor on with the prior-year figure `null`; adjusted two-year counts (older-year poverty and English-learner counts supplied); sparsity band 36–55 and 55–100 and none (density `null`); small school present (name and enrollment) and absent; every box `null`.

Tag table for this task (step / key / slot / hint). Keys are `<step>.<name>` and, for per-band nodes, `<step>.<name>.<band>` with band in `prek|k5|g68|g912`:

| Node (label as built today) | step | key | slot | hint |
|---|---|---|---|---|
| `FY<y> <band>` ADM inputs | students | `students.adm.<band>.<earlier\|later>` | `adm.<band>.<earlier\|later>` | |
| `Long-term membership, <band>` (mean) | students | `students.band_mean.<band>` | | |
| `Long-term membership under the statutory averaging rule, <band>` (sum) | students | `students.band.<band>` | | |
| the averaging-window parameter fed through `ruleAsZero` | students | `students.rule_window` | | `rule_check` |
| State-placed input | students | `students.state_placed` | `state_placed` | |
| `Long-term membership` | students | `students.total` | | |
| `Students entered across the averaged years` | students | `students.entered` | | |
| `Additional weighting for <band>` | extra_weight | `weights.grade.<band>` | | |
| poverty and English-learner inputs and `Additional weighting for…` products | extra_weight | `weights.poverty`, `weights.english` (inputs also `poverty_185.<earlier\|later>`, `english_learners.<earlier\|later>`) | as listed | |
| `Extra pupils from grade weights` | extra_weight | `weights.grade_total` | | |
| `Extra pupils from demographic weights` / `all weights` | sparse_small | `weights.demographic_total`, `weights.all_total` | | (moved from extra_weight: they include the sparsity and small-school weights, so a carried number on step 3 would come from a later step) |
| density input; sparsity and small-school nodes | sparse_small | `sparse.density`, `sparse.weight`, `sparse.small_school.*` | `density`, `small_school_enrollment` | |
| `Weighted long-term membership before the hold harmless floor` | sparse_small | `sparse.before_floor` | | |
| hold-harmless prior-year input, floor, and rule node | sparse_small | `sparse.prior_year`, `sparse.floor`, `sparse.rule_floor` | `prior_year_membership` (input) | `rule_check` on the rule node |
| `Weighted long-term membership` | sparse_small | `sparse.weighted_total` | | |

An input the engine makes with no box behind it (for example a placeholder when membership is missing) is tagged with `slot: null`, written explicitly.

- [ ] **Step 1: Write the failing coverage test.** For every scenario, walk every node reachable from `roots` (de-duplicated by id). Assert: every node with `op !== 'parameter'` has a tag whose `step` is in `STEP_KEYS` and whose `key` is non-empty; every node with `op === 'input'` has `slot` defined (a `Slot` or explicit `null`); no `key` is used for two different labels within one scenario unless it ends in a band suffix; every `rule_check` node has `op === 'parameter'` and `value` 0 or `null` (`ruleAsZero` in `membership.ts` returns a copy of the parameter node with a new id, `value` 0, or `null` when blocked, so tag the returned copy). For this task limit `roots` to the membership roots and accept steps `students`, `extra_weight`, `sparse_small` only.
- [ ] **Step 2: Run** `npx vitest run site/src/scripts/wizard/tag-coverage.test.ts`. Expected: FAIL listing untagged labels per scenario.
- [ ] **Step 3: Tag the call sites** with `tag(ctx, node, {...})` per the table, until the test passes. Wrap at the line where each node is created, so the returned object is the one passed on to its parents. For `ruleAsZero(ctx, node)` pass the hint through the function's call sites.
- [ ] **Step 4: Run** `npx vitest run model site/src/scripts/wizard` then `npm run typecheck`. Expected: all pass. Existing goldens unchanged.
- [ ] **Step 5: Commit** `model: tag membership nodes; coverage test over a matrix of tree shapes`.

---

### Task 3: Tag the tax nodes

**Files:**
- Modify: `model/src/tax.ts`, `site/src/scripts/wizard/tree-matrix.ts`, `site/src/scripts/wizard/tag-coverage.test.ts` (`perPupilEducationSpending` in `model/src/membership.ts` is the one `perWeightedPupil` aliases; tag its `quotient` there), and `site/src/scripts/model-tool.ts` (the spending input is built only in `recompute()`; it is tagged there through the exported `SPENDING_INPUT_TAG`, no value change)

**Interfaces:**
- Consumes: Tasks 1–2.
- Produces: `treeMatrix()` roots now also include the `townRate` result's `billedRate`; scenarios gain: statewide average present and `null`; capital reserve and bond adjustments present; excess spending suspended (`tax.excess_spending_suspended` true); a year with the Act 84 transition (use the fiscal year that has `tax.transition.phase_out_share`; set the figure present and `null`).

Tag table (same columns):

| Node | step | key | slot | hint |
|---|---|---|---|---|
| `Education spending` input | spending_town | `spend.spending` | `spending` | |
| `Per pupil education spending` | spending_town | `spend.per_pupil` | | |
| town appraisal input and `…common level of appraisal over the statewide adjustment` | spending_town | `spend.cla`, `spend.cla_ratio` | `cla` (input) | |
| statewide average input; `Excess spending threshold` | state_figure | `state.average`, `state.threshold` | `statewide_average` (input) | |
| capital reserve, bond, net adjustment, per pupil adjustment, compared sum | state_figure | `state.capital_reserve`, `state.bond`, `state.net_adjustment`, `state.per_pupil_adjustment`, `state.compared` | `capital_reserve`, `bond_exclusion` (inputs) | |
| `Excess spending` (both the difference and the suspended `passthrough`) | state_figure | `state.excess` | | `clamped_at_0` on the difference only |
| `Per pupil education spending plus excess spending`; yield quotient; `Education property tax spending adjustment`; `Equalized homestead education tax rate` | state_figure | `state.plus_excess`, `state.vs_yield`, `state.adjustment`, `state.equalized` | | |
| Act 84 input, phased product, decrease quotient, the subtraction and floor | state_figure | `state.act84_input`, `state.act84_phased`, `state.act84_decrease`, `state.act84_after`, `state.act84_floor` | `act84_decrease` (input) | `rounded` on the decrease quotient |
| `<town> homestead education tax rate as billed` | result | `result.billed` | | |

- [ ] **Step 1: Extend the test and matrix** as above; the coverage test now accepts all six `StepKey`s and `roots` include `billedRate`. Add: the suspended-year scenario's `Excess spending` node has `op === 'passthrough'` and no hint; the Act 84 scenario's decrease node has hint `rounded`.
- [ ] **Step 2: Run** the coverage test. Expected: FAIL naming untagged tax nodes.
- [ ] **Step 3: Tag the call sites** per the table. Nodes in `combine.ts`, `small-sparse.ts` and `scenario.ts` stay untagged.
- [ ] **Step 4: Pin the values do not move.** Add one test that runs the example scenario from `example-parameters.test.ts` (ADM 10/100/50/50 and 20/200/100/100, poverty 40, English learners 8, density 30, spending 3,370,000, appraisal ratio 0.8, statewide average `exampleParameters().inputs.get('statewide_average_per_pupil')` = 20,000) and asserts: long-term membership 315, weighted membership 483, per-pupil spending `toBeCloseTo(3370000 / 483, 6)` (6977.2257), excess spending 0, threshold 24,000, equalized rate 1, billed rate 1.25. (The hand check: 315 + 0 + 0 + 37.5 + 75 + 20 + 4 + 31.5 = 483.)
- [ ] **Step 5: Run** `npx vitest run` and `npm run typecheck`. Expected: all pass.
- [ ] **Step 6: Commit** `model: tag tax nodes`.

---

### Task 4: Formula model (pure)

**Files:**
- Create: `site/src/scripts/wizard/formula.ts`, `site/src/scripts/wizard/formula.test.ts`, `site/src/scripts/wizard/steps.ts`, `site/src/scripts/wizard/steps.test.ts`

**Interfaces:**
- Consumes: `tagOf`, `StepKey`, `NodeHint`, `Slot`, `toSteps`, `formatValue`, `CalcNode`, `EngineContext`; `treeMatrix()` (Tasks 2–3).
- Produces in `steps.ts`:
  - `interface StepDef { id: StepKey | 'start'; title: string; bar: string; ask: string; boxes: string[]; required: string[] }` and `const WIZARD_STEPS: readonly StepDef[]` (7 entries: start, then the six keys in `STEP_KEYS` order). `title`, `bar` and `ask` are copied from the mockup's `STEP` list and rewritten at 5th-grade level where needed. `boxes` is the partition of all 27 form ids below; `required` is the subset whose blank state marks "has blanks". (As built, a listed box counts only where it applies to the year: `boxApplies` in `boxes.ts` limits the Act 84 box to sets with the transition, last year's membership to sets with the floor on, the older-year counts to adjusted modes, the small school's enrollment to a named school, and the State's figure to years that do not pause excess spending.)
  - `BOX_FOR_SLOT: Record<Slot, string>` (for example `'adm.k5.later' → 'k5-2'`, `'poverty_185.later' → 'econ'`, `'poverty_185.earlier' → 'econ-prior'`, `'statewide_average' → 'statewide-avg'`).
  - `BOX_FOR_KEY: Record<string, string>`: the two slot-less placeholder inputs `sparse.weight` and `sparse.small_school.weight`, both → `density` (only the density box clears them).
  - `BOX_LABEL: Record<string, string>` plain names for blank-box messages ("Education spending").
  - `SHORT_NAME: Record<string, string>` keyed by tag `key` (and `key` prefix for per-band keys), plain chip names from the mockup's `nm()`.
  - `LAW_NAME` and `LAW_NAME_FALLBACK` (law chip names by parameter key), `LAW_GLOSS` (a plain sentence after a law line), `RULE_NAME` and `RULE_NAME_FALLBACK` (rule badges by parameter key). Tests fail if a fallback shows.
- Produces in `formula.ts`:
  - `type Term = { kind: 'input'; nodeId: string; value: number | null; text: string; name: string; box: string | null } | { kind: 'law'; nodeId: string; value: number | null; text: string; name: string; key: string | null; citation: string; verified: boolean } | { kind: 'carried'; nodeId: string; value: number | null; text: string; name: string; fromStep: StepKey } | { kind: 'local'; nodeId: string; value: number | null; text: string; name: string }`
  - `interface FormulaRow { nodeId: string; key: string; name: string; operator: '+' | '−' | '×' | '÷' | 'average' | 'larger' | 'value'; terms: Term[]; resultText: string; resultValue: number | null; status: NodeStatus; range: { low: number; high: number } | null; rangeText: string | null; estimated: boolean; estimateNote: string | null; badges: string[]; hint: NodeHint | null; needs: string | null; blankBoxes: string[]; explanation: string }`
  - `stepRows(ctx: EngineContext, roots: readonly CalcNode[], step: StepKey, blankBoxes: ReadonlySet<string>): FormulaRow[]`
  - also `blankBoxesLine(boxes, decorate?)` and `blockerTarget(ctx, roots, ref): BlockerTarget | null` (`{ stepIndex, box }`, for "Go to step N").

Rules for `stepRows` (all from the spec; the mockup's `rowFor` is a working draft):
- Rows are the tagged nodes with `tag.step === step`, `op` not `input`/`parameter`, ordered inputs-first (children before parents), each node once.
- A node whose inputs are exactly one computed node plus `rule_check` parameters is **folded**: it gets no row; its badge text ("rule checked: <plain rule name> (adds nothing)", the name from `RULE_NAME` by parameter key) attaches to the row of the computed input. Terms that point at a folded node point at the node itself (same value).
- Term kinds: `input` for `op: 'input'` (box via `BOX_FOR_SLOT[tag.slot]`, else `BOX_FOR_KEY[tag.key]`, else `null`); `law` for non-rule `parameter`s (name from `LAW_NAME` by parameter key, `citation` from `parameters[0].citation.statute`, `verified` from `.verified`); `carried` for a node tagged with an earlier step; `local` for the same step.
- `operator` from `op`: sum `+`, difference `−`, product `×`, quotient `÷`, mean `average`, max `larger`; `passthrough` and `screen` and anything unknown give `value` with no terms (never a wrong formula).
- Hints: `clamped_at_0` and `rounded` pass through on the row; `rule_check` becomes a badge.
- `needs`: when `resultValue === null`: if any blank box in `blankBoxes` feeds a descendant input (via slot → box) that is itself missing, a plain list line: "A is blank", "A and b are blank", "A, b and c are blank", "A, b, c and N more are blank", this step's boxes first, then in wizard order (`blankBoxes` on the row holds them); otherwise the node's first blocker `detail`. Never the engine's "not published" wording for a blank box. A named box on another step gets "(Go to step N)" after it.
- A blank input shows `text: '—'`; an input that the engine fed 0 for a blank optional box has `text: 'none entered (counted as 0)'`.

- [ ] **Step 1: Write failing tests** `steps.test.ts`: the union of all `boxes` equals the 27 ids in `site/src/pages/model/index.astro`'s `<form>` (read the file, regex `id="…"` on `<input|<select`, excluding the "use suggestion" checkboxes) with no id twice; every `required` id is in its step's `boxes`; every `Slot` has a `BOX_FOR_SLOT` entry that is one of the 27 ids.
- [ ] **Step 2: Write failing tests** `formula.test.ts`: (a) example scenario (Task 3 pin) — step `students` first row for the band means reads `average` with two input terms, and the `students.total` row has five terms and `resultValue` 315; step `spending_town` per-pupil row `÷` with terms 3,370,000 and a `carried` term from `sparse_small` valued 483; step `result` has one row `÷` with a `carried` term from `state_figure` (value 1) and one from `spending_town` (0.8) and `resultValue` 1.25; (b) every row's terms recombine: for `sum`, `product`, `quotient`, `difference`, `mean`, the operator applied to term values equals `resultValue` within 1e-9, except rows with a `clamped_at_0` or `rounded` hint, which must carry the hint; (c) folded nodes: the weighted-membership node has no row in the example scenario (floor not in force) and its badge sits on the `sparse.before_floor` row; (d) review focus 1: with every box `null` no call throws, every row with `resultValue === null` has a non-null `needs`, and none contains "published"; (e) review focus 2, 3, 4 from `treeMatrix()`: adjusted scenario rows exist for `extra_weight`; the floor-on scenario with the prior-year figure `null` has `needs` text on the floor row that names "last year's membership"; the suspended scenario's `state.excess` row has operator `value` and no terms.
- [ ] **Step 3: Run** both files. Expected: FAIL (modules missing).
- [ ] **Step 4: Implement** `steps.ts` and `formula.ts` to the interfaces and rules above.
- [ ] **Step 5: Run** `npx vitest run site/src/scripts/wizard`, `npm run typecheck`. Expected: pass.
- [ ] **Step 6: Commit** `site: wizard step definitions and formula model`.

---

### Task 5: Wizard state (pure)

**Files:**
- Create: `site/src/scripts/wizard/state.ts`, `site/src/scripts/wizard/state.test.ts`

**Interfaces:**
- Consumes: `decodeScenario` from `../share-link.ts`.
- Produces:
  - `openingStep(search: string, hash: string, stepCount: number): number` (0-based). Rule: a valid `#step-N` (1..stepCount) wins; else if `decodeScenario(search)` has at least one key other than `parameter-mode`, the last step; else 0.
  - `visitedUpTo(opening: number): Set<number>` (all steps `0..opening`).
  - `stepHasBlanks(requiredBoxes: readonly string[], isBlank: (id: string) => boolean): boolean`
  - `barState(i: number, current: number, visited: ReadonlySet<number>): 'current' | 'visited' | 'ahead'`
  - `hashFor(stepIndex: number): string` (`#step-3`).

- [ ] **Step 1: Write failing tests** for review focus 6: `?mode=2026` → 0; `?mode=2026&spending=100` → last; `?su=abc` (unknown param) → 0; `?spending=100#step-2` → 1; `#step-0`, `#step-9`, `#step-x` ignored; `visitedUpTo(3)` is `{0,1,2,3}`; `stepHasBlanks` true when any required id is blank; `barState` cases; `hashFor(2)` is `#step-3`.
- [ ] **Step 2: Run** `npx vitest run site/src/scripts/wizard/state.test.ts`. Expected: FAIL.
- [ ] **Step 3: Implement** to the signatures above.
- [ ] **Step 4: Run** the test and `npm run typecheck`. Expected: pass.
- [ ] **Step 5: Commit** `site: wizard state rules (opening step, bar state, hash)`.

---

### Task 6: Wizard shell, styles and the page restructure

**Files:**
- Create: `site/src/scripts/wizard/shell.ts`, `site/src/styles/wizard.css`
- Modify: `site/src/pages/model/index.astro`

**Interfaces:**
- Consumes: `WIZARD_STEPS`, state helpers (Tasks 4–5).
- Produces: `initWizard(root: HTMLElement, opts: { steps: readonly { id: string; title: string; bar: string; ask: string }[]; required: Record<string, readonly string[]>; isBlank: (id: string) => boolean; onStep?: (index: number) => void; start?: number }): { go(index: number): void; current(): number }` (`start` is the opening step, put in place with no slide, scroll or focus move). The shell knows nothing about the what-if tool (Combine districts reuses it). Markup contract: `root` contains `[data-wizard-bar]`, `[data-wizard-stage]` with one `<section data-wizard-panel>` per step, and `[data-wizard-back]`, `[data-wizard-next]`, `[data-wizard-where]`.

Behavior to implement (all from the spec's Shell section): slide forward with the out-left/in-right pair and back with the mirrors, own `@keyframes` in `wizard.css`, `--wizard-slide: 1s`; clip overflow on the stage; panels off screen are `inert` and `display: none`; after a slide, focus the new panel's `h2` and update a polite live region ("Step 3 of 7: …"); finish on `animationend` with a timeout fallback of slide time + 80 ms; a call to `go()` during a slide finishes the current slide first; `history.replaceState` to `hashFor(i)`; `prefers-reduced-motion` and a `.reduce` class switch to the 150 ms crossfade; Next never disabled except on the last step; bar buttons for visited steps only. Height (as built, after the owner's change): the wizard is a flex column with a fixed `height: 80vh; height: 80dvh` and no minimum height; a step change scrolls it into view with `block: 'center'` (never at page load); each panel scrolls (`overflow-y: auto`), the math column is `position: sticky` and scrolls itself, below 760px the grid is one column; `@media print` shows every panel in order. Use the site's CSS variables and the look in the mockup (blue math panel, dashed law chips, green carried chips, yellow lit chip).

Page restructure in `index.astro`: wrap the existing fieldsets and fields, unchanged and with the same ids, into seven `<section data-wizard-panel>` panels per `WIZARD_STEPS[].boxes`; move `state-placed` to Students; put `#student-summary` and the two year totals in the students steps; pin `#example-warning`, `#adjusted-notice`, `#blocked-bands` above the step bar; give each panel a `<div data-math="<stepKey>">` beside its boxes (empty for now); put `#summary`, `#blockers`, `#walkthrough` and the share button in the Result panel; keep "Laws and sources", "What we assumed" and "What this tool will not do" below the wizard. Step 1 gets the three cards (no behavior yet) and keeps the three existing controls. Add the import `import '../../styles/wizard.css';` and mount `initWizard` from a new inline `<script>`.

- [ ] **Step 1: Write the failing test for what can be tested without a DOM:** extend `steps.test.ts` to assert that the panel ids in `index.astro` (regex `data-wizard-panel`) number 7 and every id in `boxes` appears inside the panel at its step's index (split the file text on `data-wizard-panel`).
- [ ] **Step 2: Run** it. Expected: FAIL.
- [ ] **Step 3: Implement** `shell.ts`, `wizard.css` and the page restructure.
- [ ] **Step 4: Run** `npx vitest run`, `npm run typecheck`, `cd site && npm run build && npm run check`. Expected: pass.
- [ ] **Step 5: Browser walk** (serve with `cd site && npm run dev -- --host 0.0.0.0 --port 4101`; URL `https://dev-4101.media.jamesjnadeau.com/model/`). With the browser tool, check and note: forward and back slide for 1s; double click on Next moves one step; no horizontal scrollbar mid-slide at 390px wide; wizard height at viewport heights 1000, 640 and 520 (after the owner's 80% change: the box is 80% of each height, top and bottom on screen after a step change); reduced motion crossfade; a hidden tab mid-slide recovers (`Page.bringToFront` afterwards shows one `.on` panel). All existing boxes still compute: the rate for the example inputs is unchanged on the Result step.
- [ ] **Step 6: Commit** `site: wizard shell, styles and step panels on /model/ (math boxes empty)`.

---

### Task 7: Math boxes, start choices, blockers, links

**Files:**
- Create: `site/src/scripts/wizard/math-view.ts`; as built also `site/src/scripts/wizard/boxes.ts` (count boxes, which boxes apply, which are blank, Start values), `site/src/scripts/wizard/district-reset.ts` (what a Start card clears of a loaded district) and `site/src/scripts/wizard/model-page.ts` (the page glue), each with tests where pure
- Modify: `site/src/scripts/model-tool.ts`, `site/src/pages/model/index.astro` (the script block only; later also the Result panel's order)

**Interfaces:**
- Consumes: `stepRows`, `WIZARD_STEPS`, `BOX_FOR_SLOT`, `BOX_LABEL` (Task 4); `initWizard` (Task 6); `openingStep`, `visitedUpTo` (Task 5).
- Produces: in `model-tool.ts`, `export interface ModelResult { ctx: EngineContext; roots: CalcNode[]; billed: CalcNode }` and a new optional last parameter of `initModelTool(…, hooks?: { onResult?: (r: ModelResult) => void })`, called at the end of every successful `recompute()`. `roots` are the membership roots from Task 2 plus `billedRate`. Nothing else in `recompute()` changes (analytics events keep their triggers). As built, `initModelTool` also returns `ModelTool { resetDistrict(): boolean }`, and `model-tool.ts` also exports `SPENDING_INPUT_TAG`, `STATUS_LABEL` and `STATUS_CLASS`. In `math-view.ts`: `renderMath(container: HTMLElement, rows: FormulaRow[], onGoto: (stepKey: StepKey) => void, onFocusBox: (id: string) => void): void`.

Behavior: render each `[data-math]` container from `stepRows`, in the mockup's visual language (term chips, `Needs:` line, an "In legal words" disclosure from `explanation` (the engine's wording is legal, not plain; the design called it "In plain words"), badges); clicking a box lights the matching input chips (`data-chip`), clicking an input chip focuses its box (or goes to its step), clicking a carried chip goes to its step; a law chip is a button named with its citation and each row has a "Law:" line; the legend line explains yellow, dashed, green; the Result panel shows the billed-rate row on top (first in the markup), then the existing summary and "Show the work". Per-step blockers: the `needs` line only (never the engine's wording for a blank box), with "Go to step N" links; the full blocker list stays in `#blockers` on Result, where a blocker that names a box gets a "Go to step N" link too. Step 1 cards: each first clears any loaded district; "Use the example" sets `parameter-mode` to `example` and keeps the made-up counts, "Type my own" clears the count boxes (`COUNT_BOXES` = the 8 grade boxes, `state-placed`, `econ`, `el`, `density`, `spending`, `cla`) and leaves the State's figure, "Load a district" is the existing `load-entity` picker revealed in place; each choice advances one step after 250 ms. Opening step comes from `openingStep(location.search, location.hash, 7)`; the bar's blank marker uses `required` with `isBlank` reading the box values and `boxApplies` (a box the year does not read is never blank). Where a year's statewide average is on file the existing prefill still runs.

- [ ] **Step 1: Write the failing test** for the glue that can run in node: `math-view` exports a pure `chipClass(term: Term): string` (`'c in'`, `'c law'`, `'c carry'`, `'c'`, plus `' na'` when the value is null); test the four kinds and the `na` suffix. Run `npx vitest run site/src/scripts/wizard/math-view.test.ts`. Expected: FAIL.
- [ ] **Step 2: Implement** `math-view.ts`, the `onResult` hook, the cards and the wiring.
- [ ] **Step 3: Run** `npx vitest run`, `npm run typecheck`, `cd site && SITE_URL=https://vermont-school-budgets.org npm run build && npm run check && SITE_URL=https://vermont-school-budgets.org npm run check:seo` (or a plain build and `npm run check:seo -- --preview`). Expected: pass.
- [ ] **Step 4: Browser walk** on the dev server. Record in the commit message body: (a) example inputs: students counted 315, weighted 483, per-pupil $6,977, equalized $1.0000, billed $1.2500, each equal to the "Show the work" list; (b) "Type my own" then to every step: rows show "—" with `Needs: … is blank`, no console errors; (c) FY2026-adjusted mode shows the two older-year boxes on the extra-weight step and their rows; (d) a link `…/model/?spending=3370000` opens at Result, `…/model/?mode=2026` at Start, `…/model/?spending=1#step-2` at Students; (e) click a lit chip and a carried chip; (f) 390px wide, 640px tall; (g) keyboard only from first box to Result and back, with focus on each step's heading and the live region text.
- [ ] **Step 5: Commit** `site: formula boxes, start choices and step links on /model/`.

---

### Task 8: Final verification and hand-off

**Files:**
- Modify: none expected (fix what the checks find)

- [ ] **Step 1: Run the full checks** from a clean tree: `npm run typecheck`; `npx vitest run`; `cd site && SITE_URL=https://vermont-school-budgets.org npm run build && npm run check && SITE_URL=https://vermont-school-budgets.org npm run check:seo`. Expected: all exit 0. Record the output summary lines.
- [ ] **Step 2: Compare rates** for the example scenario on `origin/main` and on this branch with one throwaway script outside the repo (reuse `/workspace/scratch/wizard-mockups/v2/t.cjs` after rebuilding its bundle with `esbuild` for each tree). Expected: identical `value` for every node in the tree.
- [ ] **Step 3: Read the page aloud:** check every new public string against AGENT.md (short sentences, glossed terms). Fix any that read like a statute.
- [ ] **Step 4: Report** what was run, what was not (DOM behavior has no automated tests; it was walked by hand), the branches with unpushed commits, and the worktree path. Do not push; before any push to an existing PR branch run `gh pr view N --json state`.
- [ ] **Step 5: Commit** any fixes: `site: wizard follow-ups from final checks`.
