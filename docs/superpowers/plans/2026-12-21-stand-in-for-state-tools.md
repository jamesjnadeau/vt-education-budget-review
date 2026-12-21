# Stand in for the State's Foundation Formula Calculator: Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** By 2027-01-15, a district or merger committee can use this site where they would use the State's Foundation Formula Calculator: foundation formula in the `/model/` mode switch, the JFO/AIR recommended formula beside Act 73's, and the equity data we can fetch easily.

**Architecture:** Follow `model/src/foundation-payment.ts`: a pure builder, its own parameter-key prefix, a parameter set joined by `mergeParameterSets`, nodes tagged to an existing step. AIR is payment-only and shows an "at least" figure, because 0 of 120 districts have every AIR input.

**Tech Stack:** TypeScript, vitest, Astro 7, YAML parameter files; `npm run vt:fetch` for `*.vermont.gov`.

**Spec:** `docs/superpowers/specs/2026-12-21-stand-in-for-state-tools-design.md` (approved 2026-12-21; owner decisions 1-8 in it are authoritative).

**One branch, one PR.** The owner wants all of this work pushed to `spec/stand-in-by-jan-15` and its draft PR until it is ready, then the PR moves out of draft. This overrides "one plan per phase". Before every push: `gh pr view <N> --json state` and read it (the owner squash-merges mid-session). The PR stays a draft until Task 14 passes; then `gh pr ready <N>`.

## Status and owner rulings during the build (2026-12-21)

- **Done:** Tasks 1-7 and 10. The owner signed all 14 AIR entries (worksheet reading 5: 185% of the poverty line is the reduced-price lunch line and 135% the free-lunch line, so AOE's count and AIR's lunch count are the same group).
- **Task 8 dropped by the owner.** `/model/` already shows the foundation card at step 8 and `/model/foundation/` is built around it; a new picker option would touch the mode type, share links and about 8 pinned test files to re-show a card that is already there.
- **Task 9 became option A (owner's choice).** A later year whose grade counts are hidden or missing for the loaded district loads FY2026 instead, with a note, because AOE's FY2026 long-term counts cover all 120 listed districts. `loadYearFallback` in `adm-prefill.ts`; 71 of 120 districts move (22 with no FY2026 or FY2027 row, 49 with a hidden band), counted by `/workspace/scratch/adm-gap.py`. Per-town rows on `/model/` and AOE counts in every mode were not built.
- **Tasks 11-13 ended at the fetch (owner's choice: skip).** `vt:fetch --links` found the four VED files; they are 2021 snapshots (Staff Information through school year 2021, Exclusionary Discipline 2018-2021, Student Characteristics posted 2021-11-05) and Course Enrollment has no file. Nothing was imported. The four compare rows now read "No current figure. The state has not posted a current public file for this." A draft request to AOE for current files is PR #199.
- **Still to do:** Task 14.

## Refinements of the spec

- AIR is a card inside step 8 ("compare"), not a new step. A new step moves `STEP_KEYS` and the step-count tests for no reader benefit.
- Each phase's tasks are independent of the others' except where an Interfaces block says so. If Jan 15 is at risk, cut in this order: Task 13, 12, 9-11 (equity data), then 5-6. Tasks 1-4 (AIR) and 7 (the yield default) stay.
- Exhibit 11 check, run 2026-12-21 (`/workspace/scratch/ex11.py`, unrounded weight x base x count): own weights (low 0.71, medium 0.65) give $10,622,833 total and $5,427,633 weight-based, matching the report. Exhibit 3 weights (0.65, 0.89) give $10,617,534 and $5,422,334. The report disagrees with itself, so the second golden is hand-worked, not a reproduction.

## Global Constraints

- AGENT.md: fetch anything on `*.vermont.gov` with `npm run vt:fetch -- <url> --out <dir>`, never curl, a browser or web_extract. Read AGENT.md before any fetch or public text.
- Public copy: 5th-grade reading level, no "savings", humanizer pass; AIR is always labelled "recommended, not law".
- No score, rank or verdict anywhere (README rule 3).
- AIR weights and base are cited and typed into a parameter file; no AIR table or text is copied (all rights reserved).
- Only a person signs `verified: true`. No task sets it. The AIR column shows no number until the owner signs (Task 4's worksheet).
- Per-entry `node_modules` in the worktree (never a folder symlink); `npm run build:data` before vitest.
- Heredocs and `-e/-c` scripts are refused in unattended turns; use `write_file`.

## Review Focus

1. A district with no school (18 of 120): the school-scale term is 0, the page says so, nothing divides by zero.
2. A district whose SU total is missing (10 of 120): SU-scale term is blank, so the figure is labelled "at least", not 0.
3. A reader types special education or CTE counts: they add to the figure, a negative or non-number is refused.
4. AIR parameters unsigned: no AIR dollar figure appears anywhere, and no blank looks like $0.
5. FY2030-33 in the mode switch: today's-law nodes still feed the phase-in; picking foundation must not change the Act 73 rate chain.

## File Structure

- Create `model/src/air-formula.ts`, `air-formula.test.ts`: the AIR builder.
- Create `model/parameters/fy2030-air-recommended.yaml`: weights and base, `is_law: false`, unsigned. (FY2030: the foundation start year; the design left the year open.)
- Create `model/goldens/air/exhibit-11.yaml`, `exhibit-3-hand-worked.yaml`, `model/src/air-goldens.test.ts`.
- Modify `model/src/index.ts` (export), `site/src/lib/parameter-sets.ts` (`SUFFIX_LABEL`), `site/src/pages/methodology/index.astro` (heading).
- Create `site/src/scripts/air-card.ts`, `air-card.test.ts`; modify the step-8 markup in `ModelWizardPage.astro` and `site/src/pages/model/foundation/index.astro`.
- Modify `site/src/scripts/adjusted-mode.ts`, `model-tool.ts`, `model-compute.ts`, `share-link.ts`, `wizard/steps.ts` (mode switch).
- Create `tools/src/fetch/links.ts` and modify `tools/src/cli/vt-fetch.ts` (`--links`).
- Create `tools/src/ved/` importers, `warehouse/ved-*/`, `intake/aoe-ved/`; modify `registry/compare-rows.yaml`.
- Create `docs/air-signoff-worksheet.md`.

---

### Task 1: Pin today's output before anything moves

**Files:** Create `model/src/foundation-snapshot.test.ts`.

**Interfaces:** Produces: an inline snapshot of `buildFoundation` output for FY2030-34 on the example set and on the signed set, plus the `/model/` result nodes for one live FY2027 district. Every later engine and page task keeps it green.

- [ ] **Step 1:** Write the test from the untouched code, using `exampleFoundationParameters()` and `fy2030-foundation.yaml`; generate the inline snapshots before any edit.
- [ ] **Step 2:** `npx vitest run model/src/foundation-snapshot.test.ts` passes.
- [ ] **Step 3:** Commit `test: pin foundation output before the AIR work`.

### Task 2: AIR builder and its parameter file

**Files:** Create `model/src/air-formula.ts`, `model/parameters/fy2030-air-recommended.yaml`; test `air-formula.test.ts`; modify `model/src/index.ts`.

**Interfaces:** Produces:
```ts
export const AIR_KEY = 'air';
export interface AirInputs {
  longTermMembership: CalcNode;      // district LTWADM
  economicDisadvantage: CalcNode;    // AOE 185%-poverty count
  englishLearners: CalcNode;
  prekindergarten: CalcNode;
  grades6to8: CalcNode;
  grades9to12: CalcNode;
  schoolScaleCount: CalcNode | null;   // sum over schools of min(50, enrollment); null = not on file
  suScaleCount: CalcNode | null;       // 150 x LTWADM / SU LTWADM, capped at LTWADM; null = not on file
  typed: { sped: [number|null, number|null, number|null, number|null]; cteStandard: number|null; cteHigh: number|null };
  priceRatio: CalcNode;              // BEA ratio the foundation card already uses
}
export interface AirResult { payment: CalcNode; atLeast: boolean; missing: string[] }
export function buildAir(ctx: EngineContext, inputs: AirInputs): AirResult;
```
Parameter keys `air.base_amount` ($12,988, 2025 dollars) and `air.weights.*` from Exhibit 3: economic_disadvantage 0.99; sped_low 0.65, medium 0.89, high 1.97, very_high 4.92; english_learner 1.40; prekindergarten -0.54; grades_6_8 0.22; grades_9_12 0.49; cte_standard 0.54; cte_high 0.98; school_scale 0.58; su_scale 0.43. Every entry: `is_law: false`, citation names the AIR report (Volume I, Exhibit 3), no `V.S.A.` (the parser refuses `is_law: false` with a V.S.A. cite, `parse.ts:182`), `verified: false`.

- [ ] **Step 1:** Failing tests: (a) with Exhibit 11's counts and weights loaded as a test-only set, `payment` = 10,622,833 (within $1); (b) `atLeast` is true and `missing` lists "special education" and "career and technical education" when `typed` is all null; (c) a null `schoolScaleCount` adds "school scale" to `missing`; (d) a district with 0 schools gives school-scale term 0 and no NaN; (e) typed counts raise the payment by exactly weight x base x count; (f) with the real unsigned file, `payment` has a blocker `unverified_parameter` and no value.
- [ ] **Step 2:** Run; expect FAIL (module missing).
- [ ] **Step 3:** Implement `buildAir` following `buildFoundation`'s pattern (parameterNode, tag to the `compare` step). The base is moved to today's dollars with the same `priceRatioNode`/`restatedUp` the foundation card uses.
- [ ] **Step 4:** Run `npx vitest run model/src` ; Task 1's snapshot stays green. Pinned tests that may move and must be updated by hand with a reason: `combine-tags.test.ts`/`tags.test.ts` only if they enumerate parameter keys.
- [ ] **Step 5:** Run `npm run validate` (it loads every YAML in `model/parameters/`); commit.

### Task 3: AIR goldens in their own folder

**Files:** Create `model/goldens/air/exhibit-11.yaml`, `model/goldens/air/exhibit-3-hand-worked.yaml`, `model/src/air-goldens.test.ts`.

**Interfaces:** Consumes `buildAir` (Task 2). Produces nothing later tasks use.

- [ ] **Step 1:** Test `exhibit 11 reproduces the report's $10,622,833` (own weights, within $1) and `exhibit 3 weights give $10,617,534 and this is hand-worked, not a published figure`.
- [ ] **Step 2:** Add the YAML fixtures with counts from Exhibit 11 (LTADM 400; SU 1,500; ED 164.0; sped 54.8 / 12.0 / 12.0 / 7.2; EL 8.8; PK 34.8; 6-8 90.0; 9-12 116.4; CTE 5.6 / 1.2; school scale 100.0; SU scale 40.0). Re-derive with `/workspace/scratch/ex11.py`.
- [ ] **Step 3:** Confirm `goldens.test.ts` ignores the subfolder (it reads only the top level; `allFixtures()` walks it for the publication gate: run the whole file and read any complaint about the new fixtures; fix the fixtures, not the gate).
- [ ] **Step 4:** Run, commit.

### Task 4: Sign-off worksheet, labels, methodology heading

**Files:** Create `docs/air-signoff-worksheet.md`; modify `site/src/lib/parameter-sets.ts`, `parameter-sets.test.ts`, `site/src/pages/methodology/index.astro`.

- [ ] **Step 1:** Failing test in `parameter-sets.test.ts`: `parameterSetLabel({file: '.../fy2030-air-recommended.yaml', fiscal_year: 2030})` returns `FY2030, the AIR recommended formula (not law, a recommendation)`.
- [ ] **Step 2:** Add the `SUFFIX_LABEL['air-recommended']` entry. Change the `/methodology/` "Numbers from the law" heading so the AIR set sits under a separate "Recommended, not law" heading (read `methodology/index.astro:180` and how the foundation and small-sparse sets are grouped there). Add a test that the AIR set is not listed under the law heading.
- [ ] **Step 3:** Generate the worksheet with `scripts/signoff-worksheet.mjs` (see the vt-parameter-signoff skill) so each entry quotes its AIR line and page. Do not mark anything signed. The owner ticks it.
- [ ] **Step 4:** Run `npx vitest run site/src/lib`, commit.

### Task 5: The AIR card, in step 8

**Files:** Create `site/src/scripts/air-card.ts`, `air-card.test.ts`; modify `ModelWizardPage.astro` (step-8 markup), `site/src/pages/model/foundation/index.astro`, `model-compute.ts`.

**Interfaces:** Consumes `buildAir`, the `/model/` district load (`state-parts.ts`), `combiner.json` per-district counts. Produces `airCardView(result: AirResult, ...)` returning the rows the page prints.

- [ ] **Step 1:** Failing tests: (a) with the real unsigned file, the card prints "Not signed yet: no figure shown" and no dollar sign; (b) with a signed test-only set, the card prints an "at least" figure, lists every missing input by name, and its label contains "recommended, not law"; (c) Act 73's card and AIR's card both print the departures list (185%-poverty count instead of lunch counts; BEA ratio moves the base; PK weight is Act 73's; Act 73 card omits special education A/B/C, sparsity, small-school, and uses the lowest EL weight); (d) typed boxes for four special education tiers and two CTE tiers accept non-negative numbers only.
- [ ] **Step 2:** Run; expect FAIL.
- [ ] **Step 3:** Implement the view and wire it into `model-compute.ts`; school-scale and SU-scale counts from warehouse enrollment (`min(50, enrollment)` per school; `150 x district / SU` capped at the district). Counts of districts with each input are pinned from `combiner.json` by a script (expected today: economic disadvantage, EL, PK, 6-8, 9-12 120 of 120; school counts 100; SU total 110; re-derive and replace if they differ).
- [ ] **Step 4:** `npx vitest run site/src` for touched files plus `built-model-pages.test.ts`, `model-page-source.test.ts`; update text pins by hand with a reason.
- [ ] **Step 5:** Humanizer pass on the new copy; commit and push (read PR state first).

### Task 6: Share links and printable report carry AIR

**Files:** Modify `site/src/scripts/share-link.ts`, `report/*` for `/model/foundation/report/`.

- [ ] **Step 1:** Failing test: a shared link round-trips the typed AIR boxes; the printed report includes the AIR card with the same label and the same "not signed" line when unsigned.
- [ ] **Step 2:** Implement; run link and report tests; commit.

### Task 7: Yield default for the foundation card

**Files:** Modify `foundation-card.ts`, its test, `foundation-params.ts` if the default lives there.

- [ ] **Step 1:** Failing test: with the yield box blank, the foundation card offers a labelled what-if default of $9,401 (FY2027 property yield; source `docs/foundation-transition-review-worksheet.md:168`, re-read the line first) and says it is a what-if, not the § 5401(23) figure; a typed value overrides it.
- [ ] **Step 2:** Implement; Task 1's snapshot may move only for the blank-box case: update that pin by hand and say why; commit.

### Task 8: Foundation in the `/model/` mode switch

**Files:** Modify `adjusted-mode.ts` (+ `adjusted-mode.test.ts`), `model-tool.ts`, `model-compute.ts`, `share-link.ts`, `ModelWizardPage.astro`, `wizard/steps.ts`; tests `wizard/steps.test.ts`, `page-steps.test.ts`, `built-model-pages.test.ts`, `model-page-source.test.ts`.

**Interfaces:** `Mode` gains `{ kind: 'foundation'; year: 2030|2031|2032|2033|2034 }`; `parseMode`, `modeValue`, `liveModeOptions` handle it; round-trip tested. FY2030-33 keep today's-law nodes underneath (the phase-in reads `currentEqualizedRate`, `foundation-payment.ts:275-279`); FY2034 does not need them.

- [ ] **Step 1:** Failing tests: `parseMode('foundation-2030')` round-trips through `modeValue`; unknown strings still fall back to `example`; the picker lists the five foundation options after the live years; choosing one shows the foundation card first and hides the today's-law-only boxes it does not read.
- [ ] **Step 2:** Before editing, perturb the inputs: change each `/model/` box one at a time in a foundation mode and record which results move (a throwaway script, output pinned in a test) so the hidden-box list is proven, not guessed. Include a start with the § 4010(e) floor switched on in a scratch parameter copy.
- [ ] **Step 3:** Implement; run the files above; update pins by hand with reasons; Task 1's snapshot stays green.
- [ ] **Step 4:** Commit and push.

### Task 9: Per-town rows and AOE counts on `/model/` in every mode

**Files:** Modify `district-inputs.ts`, `state-parts.ts` (`:274-281`), `model-compute.ts`.

- [ ] **Step 1:** Failing tests: loading a multi-town district in foundation mode lists a row per town as the combiner does (`combiner-foundation.ts:127-196`); AOE long-term counts fill for all 120 listed districts, not only FY2026 live mode.
- [ ] **Step 2:** Implement by importing the combiner's helpers (extract to a shared module first if they are inline; prove byte-identical combiner output with `combiner-*.test.ts`).
- [ ] **Step 3:** Diff `site/dist` for `/combiner/`, `/su/`, `/my/` before and after (only timestamps may differ); commit.

### Task 10: `vt:fetch --links`

**Files:** Create `tools/src/fetch/links.ts`, `links.test.ts`; modify `tools/src/cli/vt-fetch.ts`, `tools/src/fetch/vermont.ts`.

**Interfaces:** `extractLinks(html: string, baseUrl: string): { href: string; text: string }[]`; `--links` writes `<name>.links.json` beside the saved text. Still vermont.gov hosts only (refuse others before any request).

- [ ] **Step 1:** Failing tests on a saved sample of the dashboard page: relative links resolve; non-vermont.gov links are listed but never fetched; duplicates collapse.
- [ ] **Step 2:** Implement; run `npx vitest run tools/src/fetch`; commit.

### Task 11: Fetch the VED files and report what we got

**Files:** Create `intake/aoe-ved/<date>/` and `sources.json` (address, size, sha256 of each download; follow the existing `intake/aoe-enrollment/2026-dashboard/` layout).

- [ ] **Step 1:** `npm run vt:fetch -- https://education.vermont.gov/accountability-data/vermont-education-dashboard --links --out /workspace/scratch/ved-links`; read the links; find the full-dataset zip and the four files: Course Enrollment, Exclusionary Discipline, Student Characteristics, Staff Information (staff data is one of the VED dashboards).
- [ ] **Step 2:** Fetch each with `vt:fetch`; record HTTP status, sha256, and each file's latest school year and row count (script-counted). A file that returns 403/404 or needs a browser is reported and left out; do not fall back to a browser.
- [ ] **Step 3:** Commit the files that arrived (LFS: see memory note; `git lfs push origin <branch>` before `git push`). Write the findings to `warehouse/ved/import-findings.md`. **Stop and tell the owner** which of the four arrived before Tasks 12-13: their scope depends on it.

### Task 12: Import each file that arrived

**Files:** Create `tools/src/ved/<dataset>.ts` + tests, `warehouse/ved-<dataset>/`; modify `tools/src/cli/build-data.ts` if the registry needs the series.

One sub-task per dataset, same shape as the existing chronic-absence importer (copy its pattern; read it first). Each: failing parse test from a few real rows; importer; warehouse YAML; `npm run validate` and `npm run coverage` clean; commit.

### Task 13: Fill the compare rows

**Files:** Modify `registry/compare-rows.yaml`, `registry/compare-suppression.yaml` (record what each file says about withheld values), `tools/src/compare/measure-rows.ts`, compare tests.

- [ ] **Step 1:** For each imported dataset, change its row from `source: not_loaded` to the real source. Pupils per teacher comes from Staff Information. Rows whose file did not arrive stay `not_loaded`.
- [ ] **Step 2:** Failing test per row: a known district's value on `/groupings/<n>/compare/` matches the file; a withheld cell shows as withheld, never 0; no score or rank is introduced.
- [ ] **Step 3:** Update `handoff.md` "Still not loaded" lines; commit.

### Task 14: Audit leftovers, accessibility check, RFP papers

**Files:** `site/src/pages/ltwadm-error/index.astro`, `.github/workflows/`, `intake/aoe-rfp/`.

- [ ] **Step 1 (E10):** Failing test that the page links AOE's newest FY2028 calculator (read the newest file in `intake/` and `docs/law-and-aoe-audit/README.md` E10 first); update the link and the "December 11" sentence.
- [ ] **Step 2 (C3):** Owner decision needed: apply the § 4019(d) inflation adjustment or keep the label only. Ask before building; if "apply", it is its own task with a before/after table of every page that moves.
- [ ] **Step 3 (accessibility):** Add an axe check over the built pages in CI; first run it locally, list findings, fix or file them. The check must pass on the PR's head before the PR is marked ready.
- [ ] **Step 4 (RFP papers):** `vt:fetch` the RFP, deck, memo and SOW into `intake/aoe-rfp/` with sha256; update `docs/aoe-rfp-gap-analysis.md` sources.
- [ ] **Step 5:** Run the full chain on the head: `npm run validate`, `npm run typecheck`, `npx vitest run`, `npm run build:data && cd site && npm run build && npm run check`. Report each result and what was not run.
- [ ] **Step 6:** Update `docs/aoe-rfp-gap-analysis.md` status; `gh pr view <N> --json state`; push; rewrite the PR body (Summary tree, Evidence, Merge Danger); only then `gh pr ready <N>`.

## Spec coverage

| Spec line | Task |
|---|---|
| Foundation in the mode switch | 8 |
| Per-town rows and AOE counts for 120 districts | 9 |
| Yield stays typed with what-if default | 7 |
| AIR payment only, same page, "recommended, not law" | 2, 5 |
| Typed special education and CTE | 2, 5 |
| Owner signs AIR entries | 4 |
| Goldens in own folder; Exhibit 3 hand-worked | 3 |
| `is_law: false`, methodology heading, label | 2, 4 |
| Labelled departures from AIR inputs | 5 |
| Equity data, stop at files that fight us | 10-13 |
| C3, E10, accessibility, RFP papers | 14 |
| Questions to AIR go to the owner to send | not a task; listed in the PR body |

## Not covered by this plan

Saved side-by-side configurations; any rubric or score; AIR tax rates; sending anything to AIR or AOE.
