# Multi-town view on Funding & Taxes and Foundation Best Guess, phase 2: Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Let a reader tick several towns of a loaded district on `/model/` and `/model/foundation/` and see a rate for each, with a formula tab per town.

**Architecture:** The shared town picker (`wizard/town-picker.ts`), tab logic, `FormulaMaps` and `makeStepSet`, all built in phase 1, are reused. `/model/`'s tax chain and foundation builder run once per ticked town on the district's own membership and spending; `ModelResult` keeps `billed` and `compare` as the first ticked town's, so every existing consumer still works.

**Tech Stack:** as phase 1.

**Spec:** `docs/superpowers/specs/2026-12-17-combiner-wizard-design.md`, sections "Phases" and "Multi-town view (shared by all three pages)", and "Decided by the owner" question 3.

**Branch:** `feat/combiner-wizard-phase-2`, cut from `origin/main` after phase 1 is merged (run `gh pr view <phase-1 PR> --json state` first; if it is not merged, branch from `feat/combiner-wizard` and rebase with `git rebase --onto origin/main <old phase-1 tip>` after the squash). Worktree `/workspace/scratch/wt-combiner-phase-2`. Commit per task; never push without being told.

**Do not start until phase 1 is merged and its checks pass.** Re-read `wizard/town-picker.ts`, `wizard/formula.ts` (`FormulaMaps`) and `makeStepSet` as merged: this plan names them by the signatures in the phase 1 plan; if the merged code differs, update this plan first.

## Refinements of the design (found while planning)

- `ModelResult` gains `towns: ModelTownResult[]` (first entry = the ticked town shown by default); `billed` and `compare` stay and equal `towns[0]`'s. Nothing that reads one town changes.
- The tax chain per town is a pure function in a new `site/src/scripts/model-towns.ts`, so it is tested in node. `recompute()` calls it.
- The picker's rows come from `district-inputs.ts`: `planCla` returns every town (`cla: number | null`), so the picker can list a town with no CLA, unticked, with its reason.

## Global Constraints

As the phase 1 plan, plus: with one town ticked, or on any district with one town, in "Type my own" and in example mode, every number, id, label and built page on `/model/` and `/model/foundation/` equals what it was before this phase. Example mode and "Type my own" show no picker.

## Review Focus

1. A district with 11 towns (the most): all ticked renders a readable table and a select, not 11 tabs; each town's number equals the number from ticking that town alone. (Tasks 2, 5)
2. A town with no published CLA, and a town another district also serves: listed with a reason, handled by the default (unticked for no CLA; ticked with the one-sentence label for a shared town). (Tasks 1, 4)
3. Ticking a second town while a typed CLA is in the box: the typed CLA is dropped with a note, and unticking back to one refills it from the district. (Task 4)
4. An old `/model/` link (no `district`, no `towns`): opens as before, same numbers. A new link with an unknown town slug: ignored with a note. (Task 6)
5. A blank `cla` with several towns ticked is not "blank": no "has blanks" mark and no "CLA is blank" line. (Task 4)

---

### Task 1: The district plan lists every town

**Files:** Modify `site/src/scripts/district-inputs.ts:35-55,119-125` (`planCla`, `claSelectOptions`); test `district-inputs.test.ts`.

**Interfaces:** `InputPlan` `choose` keeps its shape but `choices` gains entries with `cla: null` (`{town, label, cla: number | null}`); `towns.length === 1` is decided from the district's town count, not from the held count. New `pickerTownsFor(plan: InputPlan, data: CombinerData, entity: string): PickerTown[]` (`reason` = "The common level of appraisal for this town is not published." when `cla` is null; `reason` = null otherwise) and `sharedTownNote(entity: string, town: string, data: CombinerData): string | null` using `townDistricts(data)`: "This town is also in another district. This is this district's part of its bill." Consumed by Tasks 4, 5.

- [ ] Step 1: Failing tests: a district with three towns, one without a CLA, returns three `PickerTown`s, one with a reason; a one-town district with a CLA is still `suggest`; one town without a CLA is still `refuse`; `sharedTownNote` is non-null for a town two districts list and null otherwise; `claSelectOptions` for the old callers still lists only held CLAs.
- [ ] Step 2: Run: FAIL. Step 3: Implement. Step 4: `npx vitest run site/src/scripts/district-inputs site/src/scripts/model-tool` PASS. Commit.

### Task 2: One tax chain and foundation run per ticked town (pure)

**Files:** Create `site/src/scripts/model-towns.ts`, `model-towns.test.ts`.

**Interfaces:** `interface ModelTownResult { town: string; label: string; cla: number | null; rate: TownRateResult; compare: FoundationResult | null }`; `runTowns(ctx: EngineContext, args: { perPupil: CalcNode; towns: ReadonlyArray<TownTaxInput & { label: string }>; statewideAverage: number | null; adjustments: ExcessSpendingAdjustments; transition: TransitionInput; foundation: (rate: TownRateResult) => FoundationResult | null }): ModelTownResult[]`. It calls `townRate` once per town in order and the `foundation` callback with that town's result. Consumed by Tasks 3, 5.

- [ ] Step 1: Failing tests on the example parameter set: (a) `runTowns` with one town equals the `townRate` result `recompute()` builds today for the same inputs (billed value, equalized value, `claDivisor` value); (b) with three towns of different CLA, `rate.equalizedRate.value` is the same for all three and `billedRate.value` differs only through the CLA; (c) a town with `cla: null` has `billedRate.value === null` and does not stop the others; (d) the `foundation` callback is called once per town.
- [ ] Step 2: Run: FAIL. Step 3: Implement. Step 4: PASS. Commit.

### Task 3: `recompute()` runs the ticked towns

**Files:** Modify `site/src/scripts/model-tool.ts:1075-1180` (the `townRate` call, `buildFoundation` call, `hooks.onResult`), `:816-827` (`ModelResult`).

**Interfaces:** `ModelResult.towns: ModelTownResult[]`; `billed` and `compare` equal `towns[0]`'s. `ModelHooks` gains `ticked(): readonly string[]` (the picker's ticked slugs; empty means "use the `cla` box as today"). With no ticked towns the code path is today's: one town named `'your town'`, CLA from `numberField('cla')`. `model_result_viewed` fires once, on the first ticked town's rate.

- [ ] Step 1: Failing tests (a new `model-tool.towns.test.ts`, driving the pure parts only): with no ticked towns `towns` has one entry equal to today's single result; with two ticked, `towns[0].rate.billedRate` equals `billed`.
- [ ] Step 2: Run: FAIL. Step 3: Implement through `runTowns`. Step 4: `npx vitest run site/src/scripts` PASS with no existing test edited. Commit.

### Task 4: The picker on the Spending step

**Files:** Modify `site/src/components/ModelWizardPage.astro:395-415` (replace the hidden `cla-town` select with the picker fold `#town-picker`: checklist, "All", "None"), `wizard/steps.ts:80,180` (`cla-town` leaves `boxes`), `wizard/district-reset.ts:35-47`, `model-tool.ts:1310-1371` (`claTown` handlers), `wizard/model-page.ts:57-68` (`isBlank` for `cla`), `wizard/formula.ts:229-232`. Tests: `district-reset.test.ts`, `steps.test.ts` (box lists), `model-page-source.test.ts`.

**Interfaces:** Consumes `town-picker.ts` and Task 1. Rules (spec): one-town district: picker hidden and `cla` fills as today. Several towns: all workable towns ticked at load. With exactly one ticked town the `cla` box fills from that town; with several ticked it is read-only with placeholder "each town's own value" and counts as filled when at least one ticked town has a CLA. Ticking a second town drops a typed CLA and shows a note; unticking back to one town refills it. A shared town (Task 1) shows its label in the list. "Type my own" and example mode: picker hidden, `cla` as today. Start cards and `clearDistrictForm` clear the picker.

- [ ] Step 1: Failing tests: `clearDistrictForm` empties and hides `#town-picker`; `steps.ts` no longer lists `cla-town`; `isBlank('cla')` is false when two towns are ticked and one has a CLA, true when none do; the source test finds `#town-picker` and no `id="cla-town"`.
- [ ] Step 2: Run: FAIL. Step 3: Implement. Step 4: `npx vitest run site/src/scripts` PASS. Commit.

### Task 5: Rate table, tabs and the compare table

**Files:** Modify `wizard/model-page.ts` (`onResult`, `drawCard`), `ModelWizardPage.astro` (Result step table `#town-rates`; compare step table `#town-compare`), `wizard.css`, `foundation-card-view.ts` (only through options). Test: `wizard/model-page-source.test.ts` and a pure `model-town-rows.test.ts`.

**Interfaces:** `townRateRows(towns: ModelTownResult[], ticked: ReadonlySet<string>): Array<{town; label; claText; billedText; note: string | null}>` and `townCompareRows(...)` adding today's rate and the new-formula rate and the signed difference, from the loaded district's own inputs (estimate marks shown, per spec). Tabs (or the select above five) from `tabStyle` on `spending_town`, `result` and `compare`; `state_figure` and steps 2 to 4 have none; one tree per town, the open tab's rows drawn. `/model/foundation/` (no Result step): only `#town-compare`.

- [ ] Step 1: Failing tests: rows for three towns have three entries in picker order; a blank-rate town has `billedText` "—" and a `note` with the engine's reason; `townCompareRows` difference equals new rate minus today's rate for each town; the foundation page's step set has `compare` but no `result` (existing `page-steps.test.ts`) and the source test finds `#town-compare` on both pages and `#town-rates` only on Result.
- [ ] Step 2: Run: FAIL. Step 3: Implement. Step 4: PASS. Commit.

### Task 6: Share links carry the district and the towns

**Files:** Modify `site/src/scripts/share-link.ts:39-67` and its decode/encode, `model-tool.ts` (load order at start-up). Test: `share-link.test.ts`.

**Interfaces:** New params `district` (the entity slug) and `towns` (comma-separated ticked slugs). Decode order on load: open the district first (as the Start card does), then apply the scenario, then the ticked towns. Unknown slugs: ignored, with one plain note under the picker. A link without them opens as today.

- [ ] Step 1: Failing tests: round trip of `district` and `towns`; an old link decodes with neither; a link with an unknown town returns it in an `unknown` list; params appear in `SHARE_FIELDS` order after `parameter-mode`.
- [ ] Step 2: Run: FAIL. Step 3: Implement. Step 4: PASS. Commit.

### Task 7: Tag-coverage matrix, analytics, final checks

**Files:** Modify `wizard/tree-matrix.ts:~286` (add a several-town case), `tag-coverage.test.ts`; `docs/follow-ups.md`.

- [ ] Step 1: Extend the matrix with a three-town case (`runTowns` trees); the test asserts every town's tree is tagged and its `state_figure` values equal across towns.
- [ ] Step 2: Run the three repo checks (phase 1 Global Constraints). Report their output.
- [ ] Step 3: Parity (`vt-site-build-parity-check`): built `/model/` and `/model/foundation/` differ from `origin/main` only by the picker, `#town-rates` and `#town-compare` markup. Report the diff.
- [ ] Step 4: Browser walk: a one-town district (numbers as before); the 11-town district (all ticked, then one); a shared town (label shown); a district with a town lacking a CLA (unticked, reason); typed CLA then second tick (note); an old link and a new link; Back and Next mid-slide; 390px. State what was not run.
- [ ] Step 5: Commit; report branches with unpushed commits.

---

## Self-review: spec coverage

| Spec line | Task |
|---|---|
| Picker on the Spending step, replaces `cla-town`; one-town works as today | 1, 4 |
| `cla` box read-only with several ticked; filled-count rule; typed CLA dropped | 4 |
| Run chain and foundation builder once per ticked town | 2, 3 |
| Result rate table; compare per-town table with the district's own "today"; foundation page compare only | 5 |
| Tabs on `spending_town`, `result`, `compare`; select above five | 5 |
| Shared towns: keep numbers, one-sentence label (owner default) | 1, 4 |
| Share link `district`, `towns` | 6 |
| `model_result_viewed` on the first ticked town | 3 |
| `district-reset.ts`, `steps.ts`, tag-coverage matrix | 4, 7 |
