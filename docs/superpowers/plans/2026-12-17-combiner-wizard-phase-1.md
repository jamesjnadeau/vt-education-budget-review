# Combine districts wizard, phase 1: Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Turn `/combiner/` into a nine-step wizard with a formula strip beside each step's boxes, a per-town rate view, and a final "New formula" step, built on the shared wizard shell.

**Architecture:** The what-if wizard's shell and pure modules (`site/src/scripts/wizard/`) are generalised so a page passes its own step list, box maps and opening rules; `/model/` passes what it passes today. `model/src/combine.ts` gains additive tags and two additive result fields; the combiner page gets its own page component, step list, and pure view modules.

**Tech Stack:** TypeScript, Astro 7, Vitest (node environment, no DOM; fake DOM in `shell.test.ts`), the `@vt-budget/model` engine.

**Spec:** `docs/superpowers/specs/2026-12-17-combiner-wizard-design.md` (approved 2026-12-17). Read it first; this plan does not repeat its reasoning. Phase 2 (`/model/` and `/model/foundation/`) has its own plan, `2026-12-17-combiner-wizard-phase-2.md`, and starts only after this phase merges.

**Branch:** `feat/combiner-wizard`, worktree `/workspace/scratch/wt-combiner-wizard`, cut from `origin/main` `cbbeb3b`. Commit after every task. Never push; before any later push to an existing PR branch run `gh pr view N --json state`.

## Refinements of the design (found while planning)

- Shared helper names: `makeStepSet` (page-steps.ts), `FormulaMaps`/`MODEL_MAPS` (steps.ts), `wizard/status.ts`, `wizard/town-picker.ts`, `combiner-groups.ts`, `combiner-steps.ts`, `combiner-foundation.ts`, `foundation-params.ts`.
- `FormulaRow` gets `foldNoun: string | null`; the "sum of 3 districts" fold is a row property, not a view special case.
- The design's `canLeave(i)` is `canLeave(from: number): boolean`, checked on every forward move.
- Group order (pinned from the real data, rule in spec): `[17,18,19,10,9,4,7,8,11,20,5,2,15,3,14,1,13,12]`. Groups 14, 1, 13 and 12 have fewer than two ready districts and go last.
- Task 1 is the parity pin: no engine task may change a value it records.

## Global Constraints

- Public text at about a 5th-grade reading level (AGENT.md); gloss *supervisory union*, *average daily membership*, *common level of appraisal* on first use. No "saving", ranking, scoring or "best" (README rule 3).
- Tests run in node: logic that needs tests lives in pure modules; `.ts` import specifiers; generated JSON is imported only in `.astro` frontmatter and handed to the island on `window` globals.
- No engine value, parameter, weight, citation or sign-off changes. Tags and added result fields must not change any existing value, id, label, explanation or status.
- The 30 `combiner-*` ids stay, except `combiner-grouping`, `-grouping-status`, `-picked`, `-picked-heading`, `-picker` (replaced).
- `/model/` and `/model/foundation/` built pages are byte-identical in text and structure after this phase.
- Checks before any "done": `npm run typecheck` (root), `npx vitest run`, `cd site && npm run build && npm run check`. Setup in a fresh worktree: `npm ci`, then `npm run build:data` (needs git-lfs; if `git lfs` is missing, install the release binary to `~/.local/bin`).

## Review Focus

1. A study group with one ready district (Group 14: 1 of 1) or none: the card says it can't run and why; "Use this group" never dead-ends. (Task 6, Task 11)
2. An old share link that picks districts the State withholds: Result runs on the ready ones, says so in one sentence, and the link still carries all picks. (Task 7, Task 13)
3. Blank or bad boxes (spending factor blank, 0, negative; average blank): Result names the box with a link to its step; no `NaN`, no crash. (Task 7)
4. A town served by two districts, or with no CLA: a table row with the engine's reason, no tab, no step-9 row, no crash in the per-town loop. (Task 2, Task 8, Task 10)
5. A member with no FY2025 spending: step 9 shows dashes and the card's "needs" line, never a sum with a hole. (Task 9, Task 10)

---

### Task 1: Pin today's `runCombiner` output (parity baseline)

**Files:** Create `model/src/combine-parity.test.ts`, `model/src/combine.fixtures.ts` (export the member builders from `combine.test.ts` that the new tests need; leave `combine.test.ts` importing them).

**Interfaces:** Produces `snapshotOf(result: CombinerResult): unknown` (per town: town, cla, today/pooled billed value, status, label, notComputable; pooled per-pupil value; caveats; assumptions) and `SCENARIOS: Record<string, {members, opts}>` with: a two-district pool; a pool where one member's grade count is null; a pool with a town listed by two members; a pool with a small school; a pool with `pooled_act84_decrease` above 0. Every scenario that is not about a null count passes `pooled_inputs {state_placed_fte: 2, poverty_185_fpl: 10, english_learners: 3}` so those inputs are live nodes. Consumed by Tasks 2, 3, 9, 10, 14.

- [ ] Step 1: Write `combine-parity.test.ts`: for each scenario `expect(snapshotOf(runCombiner(params, members, opts))).toMatchInlineSnapshot()`, with `params` from `testing/synthetic.ts` as `combine.test.ts` does.
- [ ] Step 2: Run `npx vitest run model/src/combine-parity.test.ts -u` so the inline snapshots are written from today's code. Read them once to confirm they hold real numbers (not nulls everywhere).
- [ ] Step 3: Run it again without `-u`: PASS. Commit `test: pin runCombiner output before the wizard work`.

### Task 2: `runCombiner` returns `ctx` and each town's rate trees

**Files:** Modify `model/src/combine.ts:117-129` (types), `:165` (`ctx`), `:348-360` (the two `townRate` calls), `:~400` (return). Test: `model/src/combine.test.ts`.

**Interfaces:** Produces on `CombinerResult`: `ctx: EngineContext` and `townTrees: ReadonlyArray<{ town: string; today: TownRateResult; pooled: TownRateResult }>` (one per town the loop reaches past the multi-district `continue`; present even when a rate is blank). Existing fields unchanged. Consumed by Tasks 8, 9, 10.

- [ ] Step 1: Failing tests in `combine.test.ts`: (a) `result.ctx` is defined and `tagOf(result.ctx, node)` works on `result.pooled.perPupil`; (b) for the null-count scenario a town row has `pooled === null` and `townTrees` still has its entry with `pooled.billedRate.value === null`; (c) for the two-member-town scenario that town has a row with `notComputable` and no entry in `townTrees`.
- [ ] Step 2: Run: FAIL (`ctx` undefined).
- [ ] Step 3: Add the fields; push each `{town, today, pooled}` to a `townTrees` array where `rows.push` of a computed row happens. Do not touch any existing value.
- [ ] Step 4: `npx vitest run model/src/combine` PASS, including Task 1's snapshots unchanged. Commit.

### Task 3: Tags on the combiner's own nodes, and the coverage test

**Files:** Modify `model/src/combine.ts:265-282` (spending nodes) and `:495-517` (`blockBlankSmallSchools`). Create `model/src/combine-tags.test.ts`.

**Interfaces:** Tags (all `step: 'spending_town'` unless noted): member spending input `spend.member.<slug>`; combined sum `spend.pooled_base`; consolidation factor input `spend.factor` (`slot: null`); pooled product `spend.pooled`. Blank-school nodes, `step: 'sparse_small'`: weights `sparse.blank_school.<school>`; the four replacement sums `sparse.blank_school.demographic_total`, `.all_weights_total`, `.before_floor`, `.total`. Uses `tag` from `model/src/tags.ts`. Consumed by Tasks 7, 9.

- [ ] Step 1: Write `combine-tags.test.ts` over Task 1's `SCENARIOS`, walking every node from `result.pooled.perPupil`, `result.pooled.membership.total` and each `townTrees[i].pooled.billedRate`: (a) every non-input, non-parameter node has a tag; (b) one key maps to one label (the rule `tag-coverage.test.ts` uses for `/model/`); (c) no key appears on two distinct nodes in one tree except `spend.cla`/`spend.cla_ratio`/`result.billed` across different towns; (d) **state_figure is town-independent**: for two towns, the values of nodes tagged `state_figure` are equal key by key; nodes tagged `spend.cla` and `result.billed` differ when CLAs differ; (e) the Task 1 snapshots still pass.
- [ ] Step 2: Run: FAIL on (a).
- [ ] Step 3: Add the tags with `tag(ctx, node, {...})` at the construction sites; the keys above.
- [ ] Step 4: `npx vitest run model` PASS (goldens, `tag-coverage.test.ts` unchanged). Commit.

### Task 4: Step sets built from a page's own list

**Files:** Modify `site/src/scripts/wizard/steps.ts:14` (`StepDef.id: string`), `wizard/page-steps.ts`. Test: `wizard/page-steps.test.ts`.

**Interfaces:** Produces `makeStepSet(input: { page: string; steps: readonly StepDef[]; compareBoxes: readonly string[]; extraBoxes: readonly string[] }): StepSet`; `StepSet.page: string`; `numberOf(step: string)`, `titleOf(step: string)`. `PageId`, `stepSetFor`, `FULL_STEP_SET`, `pageIdOf` keep their behaviour (they call `makeStepSet`). Consumed by Tasks 5, 8.

- [ ] Step 1: Failing test: `makeStepSet({page:'t', steps:[{id:'start',...},{id:'districts',...}], compareBoxes:[], extraBoxes:[]})` gives `ids ['start','districts']`, `numberOf('districts') === 2`, `numberOf('nope') === 0`, `stepOfBox` maps each step's boxes.
- [ ] Step 2: Run: FAIL (no export).
- [ ] Step 3: Move `build()`'s body into `makeStepSet`; widen types. Run `npx vitest run site/src/scripts/wizard` and `npm run typecheck`: every existing wizard test passes unchanged. Commit.

### Task 5: Opening step and the shell's gate

**Files:** Modify `wizard/state.ts:25` (`openingStep`), `wizard/shell.ts` (`WizardOptions`, `go`). Tests: `wizard/state.test.ts`, `wizard/shell.test.ts`.

**Interfaces:** `openingStep(search, hash, stepIds, opts?: { fieldsOf?: (search: string) => string[]; modeField?: string; resultId?: string; compareId?: string; compareBoxes?: readonly string[] })`: defaults reproduce today. `WizardOptions.canLeave?: (from: number) => boolean`; `go(index)` for `index > cur` returns without moving when `canLeave(cur)` is false; Back and bar clicks to visited earlier steps are never blocked. Consumed by Task 12.

- [ ] Step 1: Failing tests. State: with `fieldsOf: () => ['y']` and ids `['start','districts','result']` a link opens at `result`; with `fieldsOf: () => []` it opens at 0; `#step-2` still wins. Shell (fake DOM): with `canLeave: () => false`, clicking Next leaves `current() === 0`; Back from step 1 works; with no `canLeave`, behaviour is unchanged (existing tests).
- [ ] Step 2: Run: FAIL.
- [ ] Step 3: Implement; the default `fieldsOf` is today's `decodeScenario(search)` keys.
- [ ] Step 4: `npx vitest run site/src/scripts/wizard` PASS. Commit.

### Task 6: Formula maps, status module, fold rows

**Files:** Modify `wizard/formula.ts` (`boxOf`, `nameOf`, `termFor`, `stepRows`, `blockerTarget`, `blankBoxesLine`), `wizard/steps.ts` (export `MODEL_MAPS`), `wizard/math-view.ts`; create `wizard/status.ts` (move `STATUS_CLASS`, `STATUS_LABEL` out of `model-tool.ts`, which imports them back). Tests: `formula.test.ts`, `math-view.test.ts`.

**Interfaces:** `interface FormulaMaps { boxForSlot: Record<string,string>; boxForKey: Record<string,string>; shortName: Record<string,string>; boxLabel: Record<string,string>; nameOfKey?: (key: string) => string | undefined; foldNoun?: Record<string,string> }`. `MODEL_MAPS: FormulaMaps` (today's tables). Every function above gets a trailing `maps: FormulaMaps = MODEL_MAPS`. `Term` input gains `source: string`. `FormulaRow.foldNoun: string | null`; `math-view.ts` draws a row with `foldNoun` inside a `<details>` whose summary reads `sum of N <noun>`. Consumed by Tasks 8, 9.

- [ ] Step 1: Failing tests: (a) the same tree with custom `boxForSlot` changes the chip's `box`; (b) `nameOfKey` is used before `shortName`; (c) a row with `foldNoun: 'districts'` and 3 terms renders `sum of 3 districts` and all 3 terms; with `foldNoun: null` the markup equals today's.
- [ ] Step 2: Run: FAIL.
- [ ] Step 3: Implement; keep every existing call site working through the default.
- [ ] Step 4: `npx vitest run site/src/scripts` and `npm run typecheck` PASS with no existing test edited. Commit.

### Task 7: Plan: left-out districts and `{box, text}` blockers

**Files:** Modify `site/src/scripts/combiner-view.ts:105-120,180-262`. Test: `combiner-view.test.ts`.

**Interfaces:** `CombinerPlan` becomes `| {kind:'too_few'; message: string} | {kind:'input'; message: string; items: ReadonlyArray<{ box: string | null; text: string }>} | {kind:'ready'; members; options; leftOut: ReadonlyArray<{ slug: string; name: string; reason: string }>}`; the `blocked` kind is removed. A pick the State withholds goes to `leftOut`; with fewer than two ready picks the plan is `too_few` (message: "Pick at least two districts that can be combined."). `blockedReason(d: CombinerDistrict): string` ("The State hides N of its student counts." / "The State has no student count for it."). Input items carry `box` = `combiner-factor`, `combiner-act84`, `combiner-density`, `combiner-state-placed`, `combiner-poverty`, `combiner-el`, `combiner-avg`, `combiner-enrollment`, `combiner-school`, `combiner-school-in`. Consumed by Tasks 10, 12, 13.

- [ ] Step 1: Failing tests: a pick of `[ready A, ready B, withheld C]` is `ready` with `leftOut` `[C]` and 2 members; `[A, C]` is `too_few`; `[A, B]` with blank factor is `input` with an item `{box:'combiner-factor'}`; factor `0` and `-1` give the "above 0" text; a slug not in the data is left out with the "not in the data this page was built with" reason; `blockedReason` for a district with 4 withheld-count blockers reads "The State hides 4 of its student counts." and for a "No average daily membership" blocker reads "The State has no student count for it."
- [ ] Step 2: Run: FAIL.
- [ ] Step 3: Implement; update `combiner-tool.ts` call sites only as far as typecheck needs (the real rewiring is Tasks 11 to 14). Commit.

### Task 8: The combiner's step list, maps and step set

**Files:** Create `site/src/scripts/combiner-steps.ts`, `combiner-steps.test.ts`.

**Interfaces:** `COMBINER_STEPS: readonly StepDef[]` with ids and boxes: `start` [`combiner-year`]; `districts` []; `students` [`combiner-state-placed`]; `extra_weight` [`combiner-poverty`,`combiner-el`]; `sparse_small` [`combiner-density`,`combiner-school`,`combiner-enrollment`,`combiner-school-in`]; `spending_town` [`combiner-factor`]; `state_figure` [`combiner-avg`,`combiner-act84`]; `result` []; `compare` [] (the card's boxes are `COMBINER_COMPARE_BOXES = ['combiner-fy2025','combiner-frate','combiner-fyield']`). `required` per step: `students` []; `extra_weight` [poverty, el]; `sparse_small` [density]; `spending_town` [factor]; `state_figure` [avg, act84]. `COMBINER_MAPS: FormulaMaps` (box ↔ slot/key: `state_placed`→state-placed, `density`, `cla` not a box, `act84_decrease`, `statewide_average`, key `spend.factor`→factor; names for every new Task 3 key via `nameOfKey` for `spend.member.*` and `sparse.blank_school.*`; `foldNoun: {'spend.pooled_base': 'districts'}`). `COMBINER_STEP_SET: StepSet = makeStepSet(...)`. Consumed by Tasks 9 to 14.

- [ ] Step 1: Failing tests: ids in order are the nine above; `numberOf('students') === 3`; every box id in `COMBINER_STEPS` appears as `id="…"` in `components/CombinerWizardPage.astro` (read as text, as `model-page-source.test.ts` does; the file exists after Task 11, so this one assertion is added in Task 11); every key Task 3 adds has a name via `COMBINER_MAPS`.
- [ ] Step 2: Run: FAIL. Step 3: Implement. Step 4: PASS. Commit.

### Task 9: Group and picker logic, town picker state (pure)

**Files:** Create `site/src/scripts/combiner-groups.ts`, `wizard/town-picker.ts` and tests.

**Interfaces:**
- `combiner-groups.ts`: `groupRows(data: CombinerData): GroupRow[]` (`{number, name, total, ready, canRun, names: string, memberSlugs}`; order: canRun (≥2 ready) first, then ready share high to low, then number); `suRows(data, query: string): SuRow[]`; `districtRows(data, {query: string; showBlocked: boolean}): DistrictRow[]` (`{slug, name, suName, towns, ready, reason: string | null}`; blocked rows only when `showBlocked`); `checkSummary(picked: string[], data): {ready: string[]; leftOut: {slug;name;reason}[]; towns: number; students: {slug;name;count:number|null}[]; pooledStudents: number | null}`.
- `town-picker.ts`: `interface PickerTown { slug: string; label: string; cla: number | null; reason: string | null }`; `initialTicks(towns): Set<string>` (ticks every town with `reason === null`); `toggleTick(ticks, slug, towns): Set<string>` (never leaves zero ticked, never ticks a town with a reason); `setAll(towns, on: boolean)`; `tabStyle(count: number): 'tabs' | 'select'` (`'select'` above 5); `activeTown(ticks, towns, current: string | null): string | null`. Consumed by Tasks 11 to 14 and Phase 2.

- [ ] Step 1: Failing tests, using a fixture sliced from the real `combiner.json` (131 districts is too big; commit a 25-district slice built by a script: Group 2's 8 members, Groups 14 and 17's members, and 4 supervisory unions): `groupRows(...).map(g => g.number)` over the **full** real data, loaded in a test that skips with a message when `site/src/generated/combiner.json` is missing, equals `[17,18,19,10,9,4,7,8,11,20,5,2,15,3,14,1,13,12]`; Group 14 `canRun === false`; Group 2 `ready === 3`; `checkSummary(group2.memberSlugs)` has 3 ready, 5 left out, `towns === 5`; `districtRows` with `showBlocked:false` returns 53 rows on the full data and 131 with `true`; `initialTicks` skips a town with a reason; `toggleTick` refuses to untick the last one; `tabStyle(5)` is `'tabs'`, `tabStyle(6)` is `'select'`.
- [ ] Step 2: Run: FAIL. Step 3: Implement. Step 4: PASS. Commit.

### Task 10: Foundation data and the step-9 model

**Files:** Create `site/src/scripts/foundation-params.ts` (move `FOUNDATION_FILE`, `foundationSetOf`, `foundationFor`, `foundationOrNull` out of `model-tool.ts`, which re-exports them), `site/src/scripts/combiner-foundation.ts`, `foundation-data.ts` (`trimDeflator`, `fy2025Slice`); modify `foundation-card.ts` (`CardOptions`). Tests alongside.

**Interfaces:** `trimDeflator(series: DeflatorRecord, fromFiscalYear: number): DeflatorRecord` keeps quarters from `fiscalYearQuarters(from)[0]` on. `fy2025Slice(resolvedAdmSpending: Record<string, Record<string, PrefillSpending>>, slugs: readonly string[]): Record<string, Record<string, PrefillSpending>>`. `CardOptions` gains `labels?: Partial<{ todayRate: string; changeFromToday: string }>` and `boxNames?: Record<string,string>`; defaults unchanged. `foundationForTowns(result: CombinerResult, input: { boxes: FoundationBoxValues; series: DeflatorRecord | null; fy2025: { value: number; note: string } | null; spendingBase: CalcNode }): { district: FoundationResult | null; towns: Array<{ town: string; foundation: FoundationResult }> }` (one `buildFoundation(ctx, …)` per `townTrees` entry with that town's `claDivisor`, `equalizedRate`, `billedRate` and the pooled membership nodes). `foundationTownRows(...)` gives `{town, cla, combinedTodayText, combinedFoundationText, differenceText}` through `formatValue`. Consumed by Task 14.

- [ ] Step 1: Failing tests: (a) `trimDeflator` on a synthetic record leaves `fiscalYearIndex(…, 2025)` and `latestFullFiscalYear` unchanged and drops 1947 to 2024Q2; (b) `fy2025Slice` keeps only listed slugs; (c) `sumPredecessorSpending` (existing) returns null when one member has no FY2025 figure, and `foundationForTowns` then has `fy2025Spending` dashes; (d) with the example foundation set merged (`mergeParameterSets(syntheticParameters, toParameterSet(foundationExample))`), `runCombiner` output equals Task 1's snapshots (the parity test); (e) per-town foundation: the payment is equal across towns, the town rates differ only through `claDivisor`; (f) a multi-district town has no entry.
- [ ] Step 2: Run: FAIL. Step 3: Implement. Step 4: `npx vitest run site/src/scripts model` PASS (including `model-tool.live-sets.test.ts` unchanged). Commit.

### Task 11: The page component and markup

**Files:** Create `site/src/components/CombinerWizardPage.astro`; modify `site/src/pages/combiner/index.astro` (frontmatter: keep `combiner`, `parameters`; add `resolvedAdm` spending slice via `fy2025Slice`, `deflator` via `trimDeflator`, foundation set; render the component); modify `site/src/styles/wizard.css` (cards, group rows, picker list, tray, tabs, strips beside boxes, print). Test: `site/src/scripts/combiner-page-source.test.ts`.

**Interfaces:** the component renders `[data-wizard]` with nine panels in `COMBINER_STEPS` order, each `<h2 tabindex="-1">`, a `data-math="<step>"` holder beside the boxes of steps 3 to 7, the picker markup (cards; `#combiner-group-list`, `#combiner-su-search`, `#combiner-su-list`; `#combiner-search` **outside** the `<form>`; `#combiner-show-blocked`; `#combiner-tray`), the step-3 summary (`#combiner-check`), the town picker fold (`#combiner-town-picker`) and table (`#combiner-result`, `#combiner-result-status` keep their ids), `#combiner-share`, the card markup for step 9 (reuse the foundation card partial, boxes `combiner-fy2025`, `combiner-frate`, `combiner-fyield`), `data-page="combiner"`. Notice split per spec (fold "Why are some boxes blank?" on steps 3 to 5; the State-rate warning on Result).

- [ ] Step 1: Failing source test (text of the component): every id in Task 8's boxes appears; the 25 kept ids appear; `combiner-picker` does not; `<form id="combiner-form">` contains no `id="combiner-search"`; nine `data-wizard-panel`.
- [ ] Step 2: Run: FAIL. Step 3: Build the component and CSS (copy for 5th-grade level; the spec fixes: "Pick at least two districts that can be combined.", "The State hides N of its student counts.", "These rates are for the N districts that can be combined, not all M in Group G."). Step 4: `cd site && npm run build` succeeds; add Task 8's source assertion. Commit.

### Task 12: Steps 1 to 3 in the island

**Files:** Modify `site/src/scripts/combiner-tool.ts` (remove the dropdown/accordion code at `:150-292`; add card, group-row, SU-row, district-list, tray and check-step views; the `update()` skip rule at `:777-787`). Test: only pure helpers (Task 9); a manual walk in Task 15.

**Interfaces:** Consumes Tasks 7, 8, 9. Keeps `picked: string[]` as the single state; "Use this group" and "Use these" set `picked` to all member slugs (blocked ones included) and open step 2 (`wizard.go(1)`); the tray lists ready picks and the Check step lists left-out picks with reasons and a "What does that mean?" fold; Next on step 2 is gated by `canLeave: (from) => from !== 1 || checkSummary(picked, data).ready.length >= 2`; steps 3 to 9 show "Go back to step 2" when fewer than two are ready.

- [ ] Step 1: Implement the views as small functions fed by Task 9's rows; announce changes in the existing `aria-live` regions; focus the step's `<h2>` after a slide (the shell does it).
- [ ] Step 2: `npm run typecheck` and `npx vitest run site/src/scripts` PASS. Commit `site: combiner steps 1 to 3`.

### Task 13: Wizard wiring, opening step, links

**Files:** Modify `combiner-tool.ts` (`initWizard` call, `readState`/`applyState`, load order at `:738-790`), `combiner-share.ts`. Tests: `combiner-share.test.ts`.

**Interfaces:** `CombinerShareState` gains `frate: string`, `fyield: string`, `fy2025: string` (linked only when the visitor changed it from the computed sum); `encodeCombiner`/`decodeCombiner` carry them as `frate`, `fyield`, `fy2025`; unknown params still ignored; old links decode unchanged. The opening step: `openingStep(location.search, location.hash, COMBINER_STEP_SET.ids, { fieldsOf: rawKeys, modeField: 'y', resultId: 'result', compareId: 'compare', compareBoxes: ['frate','fyield','fy2025'] })`. A link that opens at Result shows its link notes above Result as well as on step 3.

- [ ] Step 1: Failing tests: round trip of the three fields; a link without them decodes with `''`; `?frate=0.9` alone opens at the compare step; `?d=ud/a,ud/b` opens at Result; no params opens at Start.
- [ ] Step 2: Run: FAIL. Step 3: Implement; call `initWizard(root, {steps: COMBINER_STEP_SET.steps, required, isBlank, canLeave, start})`. Step 4: PASS. Commit.

### Task 14: Strips, tabs, Result table, step 9

**Files:** Modify `combiner-tool.ts` (`renderResult`, `renderTowns` at `:617`), create `site/src/scripts/combiner-strips.ts` (pure: `stripRowsFor(result, town: string | null, step: StepKey, blank, maps)`), `combiner-view` helpers; modify `foundation-card-view.ts` only through `CardOptions`. Tests: `combiner-strips.test.ts`.

**Interfaces:** `stripRowsFor` calls `stepRows(result.ctx, roots, step, blank, COMBINER_STEP_SET, COMBINER_MAPS)` with roots: `students`/`extra_weight`/`sparse_small`/`state_figure`: the pooled membership totals and `townTrees[0].pooled.billedRate`; `spending_town`/`result`: the chosen town's `pooled.billedRate`; `compare`: the town's foundation roots. A blank plan (Task 7 `input`) draws the plan's `{box,text}` line instead of rows. Tabs only on `spending_town`, `result`, `compare`, from `town-picker.ts`. The Result table keeps today's columns and gains the picker's ticked-only filter and the multi-district reason rows.

- [ ] Step 1: Failing tests: for `SCENARIOS` two-district pool, rows on `students` contain a row whose name is the pooled long-term membership and whose chip `box` is `combiner-state-placed` for the state-placed term; `state_figure` rows are equal for two towns; `spending_town` rows differ between two towns only in the CLA rows; every row's `resultValue` equals its node's value; a null-count scenario returns rows with `needs` text, not an exception.
- [ ] Step 2: Run: FAIL. Step 3: Implement; wire `renderMath` for each `[data-math]` holder, rebuild on every `input` event (one tree per ticked town, only the open tab's rows drawn). Step 4: PASS. Commit.

### Task 15: Share, analytics, copy, print, final checks

**Files:** `combiner-tool.ts` (`capture` calls gain `page: root.dataset.page`), copy review in the component, `docs/follow-ups.md` (one row: the page-weight check and the sign-off sentence the owner may want reworded).

- [ ] Step 1: Reading level: read every new public string aloud against AGENT.md; each load-bearing term glossed once; no "saving" or ranking words (`grep -n -i "saving\|best\|rank" site/src/components/CombinerWizardPage.astro` returns nothing new).
- [ ] Step 2: Run the three repo checks (Global Constraints). All PASS, and report their output.
- [ ] Step 3: Parity: use the `vt-site-build-parity-check` skill to show built `/model/` and `/model/foundation/` text and structure equal `origin/main`'s.
- [ ] Step 4: Browser walk (`npm run build`, serve `site/dist` on a port in 4100-4119): Group 17 start to Result by Next only (the Result names the missing boxes with "Go to step N" links); Group 2 (3 ready, 5 left out, sentence on Result and step 9); "pick them myself" with a search; Back and Next during a slide; 390px width (no sideways scroll); print preview shows every step. Note what you did not run.
- [ ] Step 5: Commit; report branches with unpushed commits.

---

## Self-review: spec coverage

| Spec line | Task |
|---|---|
| Wizard shell reuse; nine steps; step table and box-to-step | 4, 8, 11 |
| Group-making steps; hide switch; group order; left-out; Next gate | 7, 9, 12 |
| Formula strips; `ctx`; town rate trees; tags; folds; names | 2, 3, 6, 8, 14 |
| Per-town tabs only on `spending_town`/`result`/`compare` | 9 (`tabStyle`), 14 |
| Town picker (shared module, combiner use) | 9, 11, 14 |
| Step 9: pooled lines, per-town table, FY2025 sum, labels, price series trim, foundation set merge | 10, 14 |
| Share fields; opening step; link notes above Result | 5, 13 |
| `canLeave`; step ids widened; page component; status module | 4, 5, 6, 11 |
| `{box,text}` blockers; Result on ready only; one-sentence label | 7, 11, 14 |
| Analytics `page`; print; copy | 11, 15 |
| `/model/` unchanged after phase 1 | 4, 5, 6, 10, 15 |
| Sign-off sentence left alone, listed | 15 |
