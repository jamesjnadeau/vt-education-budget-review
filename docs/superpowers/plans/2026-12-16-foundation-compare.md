# Foundation Formula Compare Card (phase 1) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** On `/model/`, a compare card at the end of the Result step shows what the foundation formula (Act 73 as Act 170 changed it) would do to the reader's budget and homestead rate, FY2030–FY2034, with a phase-in slider and dollars restated with a BEA price series.

**Architecture:** A BEA price series becomes a hashed intake file, a warehouse record and a pure `model/src/deflator.ts`. The formula is a new engine module, `model/src/foundation-payment.ts`, that builds tagged `CalcNode`s from the page's existing nodes plus three card boxes, so every card number is a node. A pure card model turns those nodes into lines and words; a thin DOM view draws them. New parameters live in `model/parameters/fy2030-foundation.yaml`, unverified, so live modes show no number until the owner countersigns.

**Tech Stack:** TypeScript, vitest, Astro 7, `read-excel-file` (via `tools/src/aoe/adm/xlsx.ts`), `yaml`, ajv schemas. Repo checks: `npm run typecheck`, `npx vitest run`, `npm run validate`, `cd site && npm run build && npm run check && npm run check:seo`.

**Spec:** `docs/superpowers/specs/2026-12-16-foundation-compare-design.md` (read it and "Checked against main" first). Sign-off worksheet: `docs/foundation-signoff-worksheet.md`. Statute snapshots: `model/statute/2026-12-16/`, `model/statute/2026-11-29/16-vsa-4010.txt`, `intake/vt-legislature/2026-acts/ACT170 As Enacted.txt`.

**Scope:** phase 1 only. The selectable mode (phase 2) and the `/model/foundation/` page get their own plans.

## Global Constraints

- Work in worktree `/workspace/scratch/wt-foundation`, branch `design/foundation-compare` (already rebased on `main` `1859219`). Commit per task. **Never push** (the owner decides; check `gh pr view N --json state` before any push to an existing PR branch).
- `npm run vt:fetch` is the only way to get `*.vermont.gov`. No new statute fetch is needed. BEA is not `*.vermont.gov`; plain `curl` is fine.
- No existing current-law value, node, golden or parameter file changes. `model/parameters/fy2027.yaml` and `model/src/foundation.ts` stay untouched.
- New parameter keys use the prefix `foundation_formula.` and carry `citation.verified: false`, `contingent: true`, `is_law: true`. **Never write `verified_by`/`verified_date`**: only the owner signs (skill `vt-parameter-signoff`).
- Dollars: the card works in **today's dollars** (latest full Vermont fiscal year, July–June average of four BEA quarters). Round **up** to a whole dollar for the base and for restated FY2025 spending.
- Public copy: 5th-grade reading level (`AGENT.md`), short sentences, no "savings" wording, and every foundation figure reads "at least", "at most" or "an assumption", and is marked "not law yet".
- The new boxes and the slider sit **outside** the `<form>`; `steps.test.ts` still reads 27 form ids.
- BEA credit wherever the series is shown: "Source: U.S. Bureau of Economic Analysis".
- Heredoc scripts may be blocked in unattended turns; use the file tools.
- Before Task 1 run `npx vitest run` and `npm run typecheck` once and note any test that already fails on `main`, so no task is blamed for it.

## Plan decisions that refine the design

1. **Roots.** Compare roots are **not** appended to `ModelResult.roots` (five years of same-keyed nodes would repeat rows). `ModelResult` gains `compare: FoundationResult | null`; `model-page.ts` draws the `data-math="compare"` box from `compare.rootsFor(selectedYear)`.
2. **Statewide rate is a card box**, prefilled with `tax.homestead_base_rate`, not a parameter. The design's `foundation_formula.statewide_rate_assumed` key is dropped (an assumption is not law and cannot be verified).
3. **By-year keys:** `foundation_formula.supplemental_cap_share.fy2030` … `.fy2034`; `foundation_formula.phase_in.share.fy2030` … `.fy2033` (2034 has none: the formula payment stands alone).
4. **Direction words** ("at least", "at most", "assumption") are static per card line in the card model, not a field on `Parameter`.
5. **Merged districts.** The registry has no predecessor links (`successor` is null on all 268 towns and 64 union districts) and the picker lists only current districts that all have FY2025 spending, so the "sum the old districts" rule has **no caller today**. Task 7 ships it as a tested pure helper; wiring waits for the combiner hand-off. The owner should know this.
6. **New tag vocabulary:** `NodeHint` gains `'data'` and `'rounded_up'`; `Slot` gains `fy2025_spending`, `statewide_rate`, `supplemental_yield`.

## Review Focus

Failure modes the spec implies that no happy-path task exercises; each has a pinned test in the task named.

1. **Zero or tiny membership** (the district loads with 0 students) must give dashes, never `NaN` or `Infinity` (Task 5).
2. **A FY2025 spending below the formula payment** makes the phase-in gap negative; payments fall below the formula in FY2030–33 (Task 5, pinned below).
3. **A supplemental yield of 0 or less** must leave the extra part blank with a plain "type a yield above 0" line, not a negative or infinite rate (Task 5, Task 7).
4. **The price series is missing, stale or has no full year after FY2025.** With no later full year the ratio is 1 (the base stays $15,033); with the series absent, or FY2025 incomplete, the ratio is null and the card shows dashes and says the series is missing (Tasks 2, 5, 7).
5. **Mode or year switched after a result**, and the "no parameter file" early return: the card must clear, not keep last year's numbers (`model-tool.ts:885` follow-up) (Task 8).
6. **Share link round trip** with the three new boxes, and a link opened with only those boxes opens at Result (Task 7).

## Pinned values (re-derive with `python3 docs/superpowers/plans/foundation-compare-pins.py`)

The engine tests use the synthetic set from Task 3 (`exampleFoundationParameters()`, `exampleDeflator()`): base 10,000 (FY2025 $); weights prek −0.5, poverty 1.0, English learner (lowest level) 0.1; cap share 0.10 for FY2030–34; phase-in shares 0.8/0.6/0.4/0.2; series FY2025 index 100, FY2026 index 110, 2026Q3 = 120 (incomplete). Inputs: long-term membership 1000, prek 50, poverty 200, English learners 20, FY2025 spending 12,000,000 (FY2025 $), CLA 0.9 with statewide adjustment 1.0, today's equalized rate 1.20, assumed statewide rate 1.00, yield 10,000.

Derived: base in today's dollars **11,000**; weighted membership **1177**; formula payment **12,947,000**; FY2025 spending today **13,200,000**; gap **253,000**; cap **1,100,000**; today's billed rate **1.333333**; statewide part billed **1.111111**.

| Spending | Year | Payment | Supplemental | Extra part (billed) | Foundation billed | Difference |
|---|---|---|---|---|---|---|
| 14,000,000 | 2030 | 13,149,400 | 850,600 | 0.094511 | 1.383400 | +0.050067 |
| | 2031 | 13,098,800 | 901,200 | 0.100133 | 1.344578 | +0.011244 |
| | 2032 | 13,048,200 | 951,800 | 0.105756 | 1.305756 | −0.027578 |
| | 2033 | 12,997,600 | 1,002,400 | 0.111378 | 1.266933 | −0.066400 |
| | 2034 | 12,947,000 | 1,053,000 | 0.117000 | 1.228111 | −0.105222 |
| 15,000,000 (over cap) | 2034 | 12,947,000 | 1,100,000 | 0.122222 | 1.233333 | −0.100000 |
| 12,000,000 (none) | 2034 | 12,947,000 | 0 | 0 | 1.111111 | −0.222222 |

Negative gap (FY2025 spending 10,000,000, so today 11,000,000, gap −1,947,000): payments 2030–2034 are 11,389,400 / 11,778,800 / 12,168,200 / 12,557,600 / 12,947,000.

Real data (from the BEA workbook, computed with the spec's formulas): FY2025 index **132.00075**, FY2026 **136.416**, FY2027 incomplete (null); latest full year **2026**; $15,033 restated to FY2026 dollars **15,536**; the sheet `T10109-Q` has **319** quarters, `1947Q1` = 5.184, `2024Q3` = 131.290, `2026Q3` = 142.997; header row is index 7, line 26 ("State and local", `A829RD`) is row index 33, first value in column index 3.

## File structure

| File | Responsibility |
|---|---|
| `intake/bea-deflator/fy2027/` (new) | The BEA workbook (LFS) and its `provenance.yaml` |
| `tools/src/bea/parse.ts`, `record.ts` (new) | Read line 26 of `T10109-Q`; build and load the warehouse record |
| `tools/src/cli/deflator-import.ts` (new) | `npm run deflator:import` |
| `schemas/bea-deflator-1.0.schema.json` (new); `tools/src/cli/validate.ts` | Warehouse validation |
| `model/src/deflator.ts` (new) | Pure fiscal-year index and restate functions; the record type |
| `model/parameters/fy2030-foundation.yaml` (new) | Unverified foundation parameters |
| `model/src/parameters/merge.ts` (new) | `mergeParameterSets`, which throws on a shared key |
| `model/src/foundation-example.ts` (new) | SYNTHETIC parameters and series for example mode and tests |
| `model/src/foundation-payment.ts` (new) | The formula as tagged nodes |
| `model/src/node.ts`, `membership.ts`, `tax.ts`, `tags.ts` | `lesserOf`, exposed nodes, `claDivisor`, new step/hint/slots |
| `site/src/scripts/foundation-card.ts` (new) | Pure card model: lines, directions, strip, omissions |
| `site/src/scripts/foundation-prefill.ts` (new) | FY2025 spending box fill; predecessor sum |
| `site/src/scripts/foundation-card-view.ts` (new) | DOM: slider, lines, strip |
| `site/src/scripts/wizard/{formula,math-view,steps,tree-matrix}.ts`, `model-page.ts` | `compare` rows, `data` term, "smaller of", names |
| `site/src/scripts/model-tool.ts`, `share-link.ts`, `pages/model/index.astro` | Wiring, share fields, markup |

---

### Task 1: BEA workbook, import and warehouse record

**Files:**
- Create: `intake/bea-deflator/fy2027/Section1All_xls.xlsx`, `intake/bea-deflator/fy2027/provenance.yaml`, `tools/src/bea/parse.ts`, `tools/src/bea/parse.test.ts`, `tools/src/bea/record.ts`, `tools/src/cli/deflator-import.ts`, `schemas/bea-deflator-1.0.schema.json`, `warehouse/bea-deflator/state-local-deflator.yaml` (generated)
- Modify: `package.json` (script `deflator:import`), `tools/src/cli/validate.ts` (branch for `warehouse/bea-deflator/`)

**Interfaces:**
- Consumes: `readAllSheetRows(file)` from `tools/src/aoe/adm/xlsx.ts` (`{ name, rows }[]`); `PATHS`, `rel` from `tools/src/paths.ts`; the pattern of `tools/src/cli/weighting-import.ts`.
- Produces: `parseDeflatorSheet(rows: Cell[][]): { quarters: Record<string, number>; seriesId: string; lineLabel: string }`; `buildDeflatorRecord(parsed, opts: { source: string; released: string; extracted_by: string; extracted_date: string }): DeflatorRecord`; `deflatorPath(): string`; `loadDeflatorRecord(): DeflatorRecord` (type from Task 2: import it from `@vt-budget/model` once Task 2 exists, so write the record type in `model/src/deflator.ts` first if you do this task alone and keep the two in step).

- [ ] **Step 1: Make LFS work.** `git lfs version` fails in this sandbox; install the release binary to `~/.local/bin` (see memory note), then `git lfs install --local`. Run `git check-attr filter intake/bea-deflator/fy2027/Section1All_xls.xlsx` and expect `filter: lfs`.
- [ ] **Step 2: Fetch and record the workbook.** `mkdir -p intake/bea-deflator/fy2027 && curl -fsSL -o intake/bea-deflator/fy2027/Section1All_xls.xlsx https://apps.bea.gov/national/Release/XLS/Survey/Section1All_xls.xlsx`. Write `provenance.yaml` like `intake/aoe-weighting/fy2027/provenance.yaml` (`entity: source/bea-deflator`, `fiscal_year: 2027`, one artifact with `sha256`, `bytes`, `retrieved_date`, `retrieval_method: http-fetch`, `retrieved_by: James Nadeau`, `document_type: spreadsheet`, a `note` saying NIPA Table 1.1.9 line 26, public domain per `https://www.bea.gov/help/faq/147`, credit line). If BEA has published a newer release than 2026-11-25, the pins below change; re-derive them with the same parser and say so in the commit.
- [ ] **Step 3: Write the failing parser tests** in `tools/src/bea/parse.test.ts`, reading the real workbook (skip when the file is an unfetched LFS pointer, the repo's existing pattern):
  - `it('reads 319 quarters from 1947Q1 to 2026Q3')`: `Object.keys(q).length === 319`; `q['1947Q1'] === 5.184`; `q['2024Q3'] === 131.29`; `q['2026Q3'] === 142.997`.
  - `it('says which series it read')`: `seriesId === 'A829RD'`, `lineLabel.trim() === 'State and local'`.
  - `it('refuses a sheet whose line 26 moved')`: pass rows with line 26's label changed; expect a thrown error naming the sheet.
- [ ] **Step 4: Run to see them fail.** `npx vitest run tools/src/bea/parse.test.ts` → FAIL (module missing).
- [ ] **Step 5: Implement `parseDeflatorSheet`** (header row = the row whose first cell is `Line`; line 26 = the row whose first cell is `'26'`; quarter columns = headers matching `/^\d{4}Q[1-4]$/`). Then `record.ts` and `deflator-import.ts`: check the file's sha256 against `provenance.yaml` first, take the `T10109-Q` sheet by name, write `warehouse/bea-deflator/state-local-deflator.yaml` with the "do not hand-edit" header, `released: 2026-11-25` (from the sheet's "Data published" line), `credit`, and the `quarters` map. Add `--check` like the weighting import.
- [ ] **Step 6: Schema and validator.** `schemas/bea-deflator-1.0.schema.json` requires `schema_version`, `source`, `series`, `released`, `credit`, `quarters` (keys `^\d{4}Q[1-4]$`, numbers > 0). Add a branch in `validate.ts` like the `aoe-weighting` one (schema only; no registry refs). Add a test in `tools/src/` beside the other schema tests: a record with a bad quarter key fails.
- [ ] **Step 7: Run.** `npm run deflator:import` writes the file; `npm run validate` exits 0; `npx vitest run tools/src/bea` passes.
- [ ] **Step 8: Commit.** `git add intake/bea-deflator tools schemas warehouse/bea-deflator package.json && git commit -m "data: BEA state and local deflator (NIPA 1.1.9 line 26): intake, import, warehouse record"`

---

### Task 2: The deflator module and its site data

**Files:**
- Create: `model/src/deflator.ts`, `model/src/deflator.test.ts`
- Modify: `model/src/index.ts` (export), `tools/src/cli/build-data.ts` (write `site/src/generated/deflator.json`)

**Interfaces:**
- Produces:
  ```ts
  export interface DeflatorRecord { readonly series: { readonly id: string; readonly table: string; readonly name: string; readonly base: string }; readonly released: string; readonly credit: string; readonly source: string; readonly quarters: Readonly<Record<string, number>> }
  export function fiscalYearQuarters(fy: number): readonly [string, string, string, string]  // 2026 -> ['2025Q3','2025Q4','2026Q1','2026Q2']
  export function fiscalYearIndex(series: DeflatorRecord, fy: number): number | null          // mean of the four quarters; null if any is missing
  export function latestFullFiscalYear(series: DeflatorRecord): number | null
  export function lastQuarter(series: DeflatorRecord): string                                  // '2026Q3'
  export function restate(amount: number, fromFY: number, toFY: number, series: DeflatorRecord, opts?: { roundUp?: boolean }): number | null
  ```
  `restate` returns `amount × index(toFY) ÷ index(fromFY)`, or null if either year is incomplete; with `roundUp` it rounds up to a whole number, ignoring float noise below 1e-9.
- Consumes: `loadDeflatorRecord` (Task 1) in `build-data.ts`.

- [ ] **Step 1: Write the failing tests** in `deflator.test.ts`, with a small inline series (2024Q3–2026Q3 quarters from the pinned real values above) and one test that loads the real warehouse YAML:
  - `fiscalYearQuarters(2026)` equals `['2025Q3','2025Q4','2026Q1','2026Q2']`.
  - `fiscalYearIndex(real, 2025)` `toBeCloseTo(132.00075, 5)`; `(real, 2026)` `toBeCloseTo(136.416, 5)`; `(real, 2027)` is `null`.
  - `latestFullFiscalYear(real) === 2026`; with quarters truncated after `2025Q2` it is `2025`; with none it is `null`.
  - `restate(15033, 2025, 2026, real, { roundUp: true }) === 15536`, and without `roundUp` `toBeCloseTo(15535.8339, 3)`.
  - `restate(100, 2025, 2027, real) === null` (FY2027 incomplete).
  - `lastQuarter(real) === '2026Q3'`.
- [ ] **Step 2: Run to fail.** `npx vitest run model/src/deflator.test.ts`.
- [ ] **Step 3: Implement** the functions in `deflator.ts` (a pure module: no I/O). Export from `index.ts`.
- [ ] **Step 4: Emit site data.** In `build-data.ts` write `deflator.json` (the record as is) with `writeJson`, next to `parameters.json`. Run `npm run build:data` and confirm `site/src/generated/deflator.json` exists and holds 319 quarters.
- [ ] **Step 5: Run and commit.** `npx vitest run model/src/deflator.test.ts && npm run typecheck`, then `git commit -m "model: deflator module (fiscal-year index, restate) and generated site data"`

---

### Task 3: Unverified parameters, the merge, and the synthetic example set

**Files:**
- Create: `model/parameters/fy2030-foundation.yaml`, `model/src/parameters/merge.ts`, `model/src/parameters/merge.test.ts`, `model/src/foundation-example.ts`, `model/src/foundation-example.test.ts`
- Modify: `model/src/index.ts`, `model/src/parameters/index.ts`, `site/src/scripts/wizard/steps.ts` (`LAW_NAME`), `site/src/scripts/wizard/formula.test.ts` (`NEVER_A_TERM`), `docs/parameter-verification.md`

**Interfaces:**
- Produces: `mergeParameterSets(base: ParameterSet, extra: ParameterSet): ParameterSet` (keeps `base.fiscal_year`/`status`/`note`; **throws** `Error` naming the key when both sets define it; merges `inputs` the same way). `exampleFoundationParameters(): ParameterSet` (fiscal_year 2030, SYNTHETIC citation `verified: true`), `exampleDeflator(): DeflatorRecord`. `FOUNDATION_KEYS` is **not** exported: the keys are listed here once.
- Keys in the YAML and in the example set (identical sets; units in brackets): `foundation_formula.base_amount` 15033 [usd_per_pupil]; `.categorical_base_amount` 6800; `.weights.prekindergarten` −0.54; `.weights.poverty_185_fpl` 1.02; `.weights.english_learner.level_1` 2.11, `.level_2_3` 1.41, `.level_4` 1.20, `.level_5_6` 0.12; `.weights.english_learner.newcomer_slife` 0.42; `.weights.special_education.category_a` 0.79, `.category_b` 1.89, `.category_c` 2.49; `.supplemental_cap_share.fy2030`–`.fy2034` 0.10 [ratio]; `.phase_in.share.fy2030` 0.80, `.fy2031` 0.60, `.fy2032` 0.40, `.fy2033` 0.20 [ratio]. Weights are `multiplier`. Example values are the synthetic ones in "Pinned values" (base 10000, prek −0.5, poverty 1, `level_5_6` 0.1; the other weights any round numbers).

- [ ] **Step 1: Write the failing tests.**
  - `merge.test.ts`: `mergeParameterSets` of two disjoint sets has both keys; sharing `foundation.base_amount` throws an error whose message contains that key; the result's `fiscal_year` is the base's.
  - `foundation-example.test.ts`: the example set's key set **equals** the key set of `loadParameterFile('model/parameters/fy2030-foundation.yaml')`; every example parameter has `citation.verified === true` and `statute` containing `SYNTHETIC`; every real parameter has `verified === false`, `verified_by === null`, `contingent === true`; `exampleDeflator()` gives `fiscalYearIndex(…, 2025) === 100`, `(…, 2026) === 110`, `(…, 2027) === null`, `latestFullFiscalYear === 2026`.
  - Name test (already in `formula.test.ts:766`): runs unchanged and must pass after Step 4.
  - `liveSets` (exported from `site/src/scripts/model-tool.ts`, no test today): given sets whose `file` ends `fy2027.yaml`, `fy2030-foundation.yaml` and `fy2030-small-sparse.yaml`, it returns only the first, so the year picker's labels do not change.
- [ ] **Step 2: Run to fail.** `npx vitest run model/src/parameters/merge.test.ts model/src/foundation-example.test.ts`.
- [ ] **Step 3: Write `fy2030-foundation.yaml`** (`schema_version: "1.0"`, `fiscal_year: 2030`, `status: draft`, a header comment like `fy2030-small-sparse.yaml`'s). One entry per key above, shaped like the `foundation.base_amount` entry at `fy2027.yaml:586`, each with `citation.quote` copied **verbatim** from the files the worksheet quotes (`docs/foundation-signoff-worksheet.md` gives file and line numbers), `verified: false`, `verified_date: null`, `verified_by: null`, `contingent: true`, `range: null`. `structural_note` on `base_amount`: the base is in FY2025 dollars; the card restates it. On the phase-in and cap keys: Act 170 Secs. 80–82 as read in the worksheet readings R2–R5. Then `npm run params` is the repo's parameter check; run it if it accepts a file argument, otherwise `npm run validate`.
- [ ] **Step 4: Implement** `merge.ts`, `foundation-example.ts`, the exports, and the names: add to `LAW_NAME` (plain, ≤45 characters, sentence case) `foundation_formula.base_amount` "foundation base amount", `.weights.prekindergarten` "pre-K weight (new formula)", `.weights.poverty_185_fpl` "low-income weight (new formula)", `.weights.english_learner.level_5_6` "English learner weight (new formula)", `.supplemental_cap_share.fy2030`–`fy2034` "limit on extra spending, as a share", `.phase_in.share.fy2030`–`fy2033` "this year's share of the move". Add every other `foundation_formula.*` key to `NEVER_A_TERM` (`formula.test.ts`).
- [ ] **Step 5: Docs.** In `docs/parameter-verification.md` mark `foundation.base_amount` and `foundation.statewide_homestead_rate` as superseded for the foundation card (they stay, signed, in `fy2027.yaml`), and add a section for the new keys saying all are unverified until the owner signs, pointing to the worksheet.
- [ ] **Step 6: Run and commit.** `npx vitest run model site/src/scripts/wizard/formula.test.ts && npm run typecheck && npm run validate`; `git commit -m "model: foundation parameters (unverified), merge guard, synthetic example set"`

---

### Task 4: Engine building blocks: `lesserOf`, exposed nodes, the CLA divisor

**Files:**
- Modify: `model/src/node.ts`, `model/src/membership.ts`, `model/src/tax.ts`, `model/src/tags.ts`
- Test: `model/src/engine.test.ts` (add), `model/src/tags.test.ts`, `model/src/goldens.test.ts` (must not change)

**Interfaces:**
- Produces: `lesserOf(ctx, label, a, b, unit): CalcNode` (op `'min'`, mirror of `greaterOf`, explanation says "the lesser of"); `MembershipResult` gains `prekindergartenMembership: CalcNode`, `povertyCount: CalcNode`, `englishLearnerCount: CalcNode` (the **existing** nodes, not copies); `TownRateResult` gains `claDivisor: CalcNode` (the existing CLA ÷ statewide-adjustment node); `NodeHint` gains `'data' | 'rounded_up'`; `Slot` gains `'fy2025_spending' | 'statewide_rate' | 'supplemental_yield'`; `StepKey` and `STEP_KEYS` gain `'compare'` **last**.
- Consumes: nothing new.

- [ ] **Step 1: Write the failing tests.**
  - `lesserOf`: of nodes 3 and 5 → 3; of 5 and 3 → 3; a blocked input blocks the result; `op === 'min'`.
  - Identity: after `computeWeightedMembership`, `result.prekindergartenMembership` is a node whose id appears in `walk(result.total)`; `povertyCount`/`englishLearnerCount` likewise (use both the two-year and the single-count paths); `result.longTermMembership` unchanged.
  - `townRate(...).claDivisor === townRate(...).billedRate.inputs[1]` and its tag key is `spend.cla_ratio`.
  - `tags.test.ts:96`: `STEP_KEYS` equals the six old keys then `'compare'`.
  - Run the **existing** suite first as the baseline: every golden value is unchanged.
- [ ] **Step 2: Run to fail.** `npx vitest run model/src/engine.test.ts model/src/tags.test.ts`.
- [ ] **Step 3: Implement.** `billedHomesteadRate` keeps its signature and result; add an internal `billedHomesteadRateParts` returning `{ billed, divisor }` that it wraps; `townRate` fills `claDivisor`. In `membership.ts` expose the nodes already built for the prek band (`bandMemberships.get('prekindergarten')`) and the two counts (`counts?.poverty ?? <the input>` as used in the weight; keep a local variable and return it).
- [ ] **Step 4: Fix exhaustiveness.** `npm run typecheck` will list every `Record<StepKey,…>`/`Record<Slot,…>`/`switch`; give `compare`/new slots entries (`BOX_FOR_SLOT`: `fy2025_spending: 'fy2025-spending'`, `statewide_rate: 'foundation-rate'`, `supplemental_yield: 'foundation-yield'`). `steps.test.ts:62` becomes `['start', ...STEP_KEYS.filter((k) => k !== 'compare')]`.
- [ ] **Step 5: Run everything and commit.** `npx vitest run && npm run typecheck` (no golden changes); `git commit -m "model: lesserOf, exposed membership nodes, CLA divisor; compare step key"`

---

### Task 5: The foundation engine module

**Files:**
- Create: `model/src/foundation-payment.ts`, `model/src/foundation-payment.test.ts`
- Modify: `model/src/index.ts`

**Interfaces:**
- Consumes: `DeflatorRecord`, `fiscalYearIndex`, `latestFullFiscalYear`, `lastQuarter`, `restate` (Task 2); `exampleFoundationParameters`, `exampleDeflator`, `mergeParameterSets` (Task 3); `lesserOf`, `derive`, `input`, `parameterNode`, `sum`, `difference`, `product`, `quotient` (node.ts); `tag`.
- Produces:
  ```ts
  export const FOUNDATION_YEARS = [2030, 2031, 2032, 2033, 2034] as const;
  export type FoundationYear = (typeof FOUNDATION_YEARS)[number];
  export interface FoundationBoxValues { fy2025Spending: number | null; statewideRate: number | null; supplementalYield: number | null }
  export interface FoundationInputs {
    longTermMembership: CalcNode; prekindergartenMembership: CalcNode; povertyCount: CalcNode; englishLearnerCount: CalcNode;
    spending: CalcNode;              // the existing "Education spending" input (today's dollars, assumed)
    claDivisor: CalcNode; currentEqualizedRate: CalcNode; currentBilledRate: CalcNode;
    boxes: FoundationBoxValues; series: DeflatorRecord | null;
  }
  export interface FoundationYearResult {
    year: FoundationYear; share: CalcNode | null;      // null in 2034
    payment: CalcNode; supplemental: CalcNode; overCap: boolean | null;
    statewidePartBilled: CalcNode; extraPartBilled: CalcNode;   // extra part value null while the yield is blank or <= 0
    equalizedRate: CalcNode; billedRate: CalcNode; difference: CalcNode;   // difference = billedRate - currentBilledRate
    roots: CalcNode[];                                  // the nodes the compare box draws, shared nodes included
  }
  export interface FoundationResult {
    baseToday: CalcNode; priceRatio: CalcNode; formulaPayment: CalcNode; weightedMembership: CalcNode; cap: CalcNode;
    fy2025SpendingToday: CalcNode; gap: CalcNode;
    asOf: { latestFullFiscalYear: number | null; lastQuarter: string | null };
    years: Readonly<Record<FoundationYear, FoundationYearResult>>;
    rootsFor(year: FoundationYear): CalcNode[];
  }
  export function buildFoundation(ctx: EngineContext, inputs: FoundationInputs): FoundationResult
  ```
  `ctx.parameters` must hold the merged foundation keys. Every new computed node is tagged `{ step: 'compare', key: 'compare.<name>' }` with the same key in every year (rows are drawn for one year at a time); the three box inputs are tagged with the new slots; the price ratio is an `input` node with tag hint `'data'` and a `source` text "U.S. Bureau of Economic Analysis, NIPA Table 1.1.9 line 26, FY2025 to FY<latest> (through <lastQuarter>)"; the rounded-up nodes carry hint `'rounded_up'`; the clamp at 0 carries `'clamped_at_0'` as `excessSpending` does.
- Arithmetic (from the spec's Engine section): `priceRatio = index(latest full FY) ÷ index(2025)`, null when the series is absent or either year is incomplete. `baseToday = ceil(base × priceRatio)` (via `derive`, op `'product'`, hint `rounded_up`). `weightedMembership = LTM + prek × w_prek + poverty × w_pov + EL × w_el(level_5_6)`. `formulaPayment = baseToday × weightedMembership`. `fy2025SpendingToday = ceil(box × priceRatio)`. `gap = fy2025SpendingToday − formulaPayment`. Payment: 2034 is `formulaPayment`; 2030–33 is `formulaPayment + share × gap`. `cap = cap_share(year) × baseToday × LTM`. `supplemental = lesserOf(max(0, spending − payment), cap)`; `overCap` is true when the raw excess is above the cap, null when not computable. Equalized rate = `statewideRate + supplemental ÷ LTM ÷ yield + share × (currentEqualizedRate − statewideRate)` (the share term is absent in 2034). Billed = equalized ÷ `claDivisor`; `statewidePartBilled = statewideRate ÷ claDivisor`; `extraPartBilled = (supplemental ÷ LTM ÷ yield) ÷ claDivisor`. A yield of 0 or below, or a blank yield, makes the extra part and everything built on it null with a blocker saying "type a yield above 0".

- [ ] **Step 1: Write the failing tests** (`foundation-payment.test.ts`). Build `ctx` from `mergeParameterSets(<a small current-law synthetic set>, exampleFoundationParameters())`; make plain `input()` nodes for the inputs in "Pinned values" (LTM 1000, prek 50, poverty 200, EL 20, spending 14,000,000, divisor = quotient(0.9, 1.0), current equalized 1.20 and billed 1.20÷0.9). Assert, with `toBe` on dollars and `toBeCloseTo(x, 6)` on rates:
  - `baseToday.value === 11000`; `weightedMembership.value === 1177`; `formulaPayment.value === 12947000`; `fy2025SpendingToday.value === 13200000`; `gap.value === 253000`; `cap.value === 1100000`.
  - `it('pays the formula plus a share of the gap, FY2030-33')`: payments 13,149,400 / 13,098,800 / 13,048,200 / 12,997,600; 2034 is 12,947,000 and equals `formulaPayment.value`.
  - `it('measures extra spending above the payment')`: supplemental 850,600 / 901,200 / 951,800 / 1,002,400 / 1,053,000.
  - `it('caps extra spending')`: spending 15,000,000 → 1,100,000 in 2034 and `overCap === true`; spending 12,000,000 → 0 and `overCap === false`.
  - `it('builds the rate once, on equalized rates')`: the "Pinned values" table's `billedRate`, `extraPartBilled` (0.094511 … 0.117000), `difference`; `statewidePartBilled` 1.111111; every year's `billedRate` has the **same** `claDivisor` node (same id) among its inputs, so the divisor is built once.
  - `it('reads a negative gap')`: FY2025 box 10,000,000 → payments 11,389,400 / 11,778,800 / 12,168,200 / 12,557,600 / 12,947,000.
  - `it('gives dashes, not NaN, for a district with no students')`: LTM 0 → `weightedMembership`, payments and rates are `null`, with no non-finite value anywhere in `walk`.
  - `it('needs a yield above 0')`: yield `null`, `0` and `-5` → `extraPartBilled.value === null` and `billedRate.value === null`, while `payment` and `supplemental` still have values.
  - `it('needs the FY2025 box only for FY2030-33')`: box `null` → payments 2030–33 `null`, 2034 still 12,947,000.
  - `it('has no number while a parameter is unverified')`: for **each** key `buildFoundation` reads (base, prek, poverty, EL level_5_6, cap fy2030–34, phase-in fy2030–33), set that one parameter's `citation.verified` to false and assert the year(s) that use it have `payment.value === null` (base and weights: all years). Also with the **real** `fy2030-foundation.yaml` loaded every `payment.value` is `null` and `payment.status === 'unverified'`.
  - `it('restates to the latest full year')`: with `exampleDeflator()` truncated after 2025Q2, `baseToday.value === 10000` and `asOf.latestFullFiscalYear === 2025`; with `series: null`, `priceRatio.value === null` and everything below it is `null`.
  - `it('tags every computed node as compare')`: each non-parameter node reachable from `rootsFor(2034)` is tagged; the ratio is `hint: 'data'`.
- [ ] **Step 2: Run to fail.** `npx vitest run model/src/foundation-payment.test.ts`.
- [ ] **Step 3: Implement `foundation-payment.ts`** as specified. Use `derive` for the two round-ups and the clamp, `lesserOf` for the cap, and `quotient` for the divisions. Leave `foundation.ts` alone.
- [ ] **Step 4: Run** `npx vitest run model && npm run typecheck`; goldens unchanged.
- [ ] **Step 5: Commit.** `git commit -m "model: foundation payment, cap, phase-in and rate as tagged nodes"`

---

### Task 6: Wizard plumbing for the `compare` step

**Files:**
- Modify: `site/src/scripts/wizard/formula.ts`, `math-view.ts`, `steps.ts`, `tree-matrix.ts`, `tag-coverage.test.ts`, `formula.test.ts`, `math-view.test.ts`, `steps.test.ts`
- Test: same files

**Interfaces:**
- Consumes: `buildFoundation`, `FoundationResult` (Task 5); `STEP_KEYS` with `compare` (Task 4).
- Produces: `FormulaRow.operator` gains `'smaller'` (from node op `min`); `Term` gains `{ kind: 'data'; nodeId: string; value: number | null; text: string; name: string; source: string }` (a node tagged `hint: 'data'`, source text taken from the node's own `source` as `input()` stores it); `FormulaRow.hint` gains `'rounded_up'`; `SHORT_NAME` entries for every `compare.*` key; `BOX_LABEL` for `fy2025-spending` ("Your district's education spending in FY2025"), `foundation-rate` ("Statewide tax rate to assume"), `foundation-yield` ("Yield for extra spending"); `tree-matrix.ts` gains a foundation scenario (`treeMatrix()` entries carry `compare: FoundationResult`).

- [ ] **Step 1: Write the failing tests.**
  - `formula.test.ts`: `stepRows(ctx, result.rootsFor(2034), 'compare', blank)` returns one row per computed `compare` node with `operator` `'+'`, `'×'`, `'÷'`, `'larger'` or `'smaller'` as built, and the cap row's operator is `'smaller'`; the price-ratio term is `kind: 'data'` with a source containing "Bureau of Economic Analysis"; the base row carries `hint: 'rounded_up'`; a term from `students` is `carried` with `fromStep: 'students'`.
  - `formula.test.ts`: with the FY2025 box in `blankBoxes`, the 2030 payment row has `needs` naming "Your district's education spending in FY2025"; the 2034 payment row has none.
  - `tag-coverage.test.ts`: the foundation scenario's nodes are all tagged, inputs have slots, and every expected `compare.*` key occurs.
  - `steps.test.ts`: every `compare.*` key present has a `SHORT_NAME`; every `foundation_formula.*` key in `LAW_NAME` is ≤45 characters (already enforced by the name test).
  - `math-view.test.ts`: a `data` chip renders its source in its title and is not a button; the "smaller" operator reads "smaller of" in the markup.
- [ ] **Step 2: Run to fail.** `npx vitest run site/src/scripts/wizard`.
- [ ] **Step 3: Implement.** `OPERATOR` gets `min: 'smaller'`; `termFor` returns the `data` kind before the `input` branch; `math-view.ts` draws `data` chips (class, title "From a public source: …"), the "smaller of" operator and the `rounded_up` hint text "Rounded up to a whole dollar, as the law says."; names per the interface.
- [ ] **Step 4: Run** `npx vitest run site && npm run typecheck`.
- [ ] **Step 5: Commit.** `git commit -m "wizard: compare step rows (smaller-of operator, data chip, names)"`

---

### Task 7: Card model, FY2025 prefill, share fields (pure)

**Files:**
- Create: `site/src/scripts/foundation-card.ts`, `foundation-card.test.ts`, `foundation-prefill.ts`, `foundation-prefill.test.ts`
- Modify: `site/src/scripts/share-link.ts` (+ its test), `site/src/scripts/wizard/boxes.ts` (+ test)

**Interfaces:**
- Consumes: `FoundationResult`, `FoundationYear` (Task 5); `formatValue`; `PrefillSpending` from `edspend-prefill.ts`; `ALL_BOXES` in `model-page.ts`.
- Produces:
  ```ts
  export type Direction = 'at_least' | 'at_most' | 'assumption' | 'exact';
  export interface CardLine { id: 'payment' | 'extra_spending' | 'limit' | 'statewide_part' | 'extra_part' | 'compare'; label: string; text: string; direction: Direction | null; needs: string | null }
  export interface CardModel {
    year: FoundationYear; yearWords: string; blocked: 'none' | 'unverified' | 'no_series';
    lines: CardLine[]; todayText: string; foundationText: string; differenceText: string;
    strip: { year: FoundationYear; paymentText: string; rateText: string }[];
    dollarsNote: string; omissions: string[]; capNote: string; notLawNote: string;
  }
  export function cardModel(result: FoundationResult, year: FoundationYear, blank: ReadonlySet<string>): CardModel
  export const SLIDER_WORDS: Record<FoundationYear, string>
  export function fy2025SpendingFill(spending: PrefillSpending | undefined): { value: string; note: string }
  export function sumPredecessorSpending(predecessors: readonly string[], spending: Readonly<Record<string, Readonly<Record<string, PrefillSpending>>>>): { value: number; note: string } | null
  ```
  Words (5th grade): `SLIDER_WORDS[2030]` "Year 1 of 4 of the move to the new formula", 2031 "Year 2 of 4 …", 2032 "Year 3 of 4 …", 2033 "Year 4 of 4 …", 2034 "The move is done". Directions: `payment` is `at_least` (special education and the newcomer weight are left out), `extra_spending` is `at_most` below the cap and `at_least` when `overCap`, `limit` is `at_least` (built from the same lower base), `statewide_part` and `extra_part` are `assumption`. `omissions` lists, each with its direction: "special education and newcomer counts (would raise the payment)", "the floor that protects a district whose students fell by a lot", "small and sparse school grants", "old building debt and building costs (outside the limit)", "the income-based homestead exemption", "tuition rules for the first four years". `capNote`: the limit keeps falling, 9% in 2035 to 5% from 2039. `notLawNote`: "This is not law yet. It follows Act 73 as Act 170 changed it." `blocked: 'unverified'` when `payment` is null with status `unverified`, and then **every** line text is "—" with `needs` null and one top line "These numbers are not checked yet." `blocked: 'no_series'` when the price ratio is null.
  `sumPredecessorSpending` returns null (no sum) unless **every** listed predecessor has a FY2025 figure above 0; the note says "a sum of N old districts". The three new share fields: `{ id: 'fy2025-spending', param: 'fy2025_spending' }`, `{ id: 'foundation-rate', param: 'foundation_rate' }`, `{ id: 'foundation-yield', param: 'foundation_yield' }` appended to `SHARE_FIELDS`. `EXTRA_BOXES = ['fy2025-spending','foundation-rate','foundation-yield']` exported from `boxes.ts`.

- [ ] **Step 1: Write the failing tests.**
  - `foundation-card.test.ts` (use the Task 5 scenario, spending 14,000,000): `cardModel(result, 2034, new Set())` — `lines.find(payment).text` is "$12,947,000" and `direction === 'at_least'`; `extra_spending` "$1,053,000", `at_most`; `limit` "$1,100,000"; `statewide_part` "$1.11" (per $100) `assumption`; `strip` has five entries with payments `13,149,400 … 12,947,000`; at 2030 `yearWords === SLIDER_WORDS[2030]`. With spending 15,000,000: `extra_spending.direction === 'at_least'` and the line says the amount is capped. With the box in `blank` and year 2030: the payment line is "—" and `needs` names the FY2025 box; year 2034 is unaffected. With a blank yield: `extra_part.text === '—'` and `needs` says "type a yield above 0". With the real unverified file: `blocked === 'unverified'` and no line shows a digit. With `series: null`: `blocked === 'no_series'`. `omissions` has six entries and each names its direction.
  - `foundation-prefill.test.ts`: `fy2025SpendingFill({ value: 12000000, … })` → value "12000000"; undefined → value "" and a note "not available from AOE for FY2025; field left blank". `sumPredecessorSpending(['town/a','town/b'], {...})` with both above 0 → their sum and "a sum of 2 old districts"; one missing or `0` → `null`; empty list → `null`.
  - `share-link.test.ts`: round-trip a scenario with the three new fields; a query carrying only `fy2025_spending` decodes and `openingStep` returns the last step (`state.test.ts`'s rule).
  - `boxes.test.ts`: `EXTRA_BOXES` are not in `COUNT_BOXES` and not in any `WIZARD_STEPS[].boxes`.
- [ ] **Step 2: Run to fail.** `npx vitest run site/src/scripts/foundation-card.test.ts site/src/scripts/foundation-prefill.test.ts site/src/scripts/share-link.test.ts`.
- [ ] **Step 3: Implement** the two modules (no DOM, no import from `wizard/shell.ts`), the share fields and `EXTRA_BOXES`. Plain-word copy only; a test scans every string in a model built from the synthetic scenario for words from this list and fails on any: "utilize", "approximately", "thereby", "pursuant", "aggregate".
- [ ] **Step 4: Run** `npx vitest run site && npm run typecheck`.
- [ ] **Step 5: Commit.** `git commit -m "site: foundation card model, FY2025 spending prefill, share fields"`

---

### Task 8: Page wiring and the card view

**Files:**
- Create: `site/src/scripts/foundation-card-view.ts`, `site/src/styles/foundation-card.css`
- Modify: `site/src/pages/model/index.astro`, `site/src/scripts/model-tool.ts`, `site/src/scripts/wizard/model-page.ts`, `site/src/scripts/wizard/steps.test.ts`

**Interfaces:**
- Consumes: Tasks 2, 3, 5, 6, 7. The foundation parameter set and the series reach the island through new fields: `initModelTool(..., hooks, foundation: { set: RawParameterSet | null; series: DeflatorRecord | null })`, with `liveParameters` unchanged (the foundation set is found by `s.file` matching `/fy2030-foundation\.yaml$/`; `liveSets` already excludes it).
- Produces: `ModelResult` gains `compare: FoundationResult | null`. `renderFoundationCard(root: HTMLElement, model: CardModel, onYear: (y: FoundationYear) => void): void`. Markup ids: `#foundation-card` (the card), `#foundation-year` (the range input, min 2030, max 2034, step 1, value 2034), `#fy2025-spending`, `#foundation-rate`, `#foundation-yield` (number boxes, outside the `<form>`), and `<div class="wizard-math" data-math="compare">` inside the card.

- [ ] **Step 1: Write the failing tests** where the repo has seams (the DOM has no automated tests by repo convention, so keep logic out of it):
  - `steps.test.ts`: the page still has 27 form ids; none of the five new ids is among them; each of `fy2025-spending`, `foundation-rate`, `foundation-yield`, `foundation-year` exists once in `index.astro`.
  - `model-tool` seam (add to its existing test file, or `foundation-wire.test.ts` if there is none): a pure `foundationBoxValues(read: (id: string) => string | null, baseRate: number | null)` returns `{ fy2025Spending, statewideRate, supplementalYield }` as numbers or null, with `statewideRate` defaulting to `baseRate` when the box is blank; and `foundationFor(parameters: ParameterSet, foundationSet: RawParameterSet | null, example: boolean)` returns the merged set (example mode uses `exampleFoundationParameters()` and `exampleDeflator()`; live mode uses the file's set and the generated series; no set → `null`).
  - Clearing: a pure `shouldClearCard(parameters: ParameterSet): boolean` is true when the set has no parameters (the early return at `model-tool.ts:885`).
- [ ] **Step 2: Run to fail.** `npx vitest run site/src/scripts`.
- [ ] **Step 3: Markup.** In `index.astro`, after the share-link row and before the "Show the work" heading, add the card section: heading "How the foundation formula would work", the not-law-yet note, the slider with its words, the three boxes with help text, the `data-math="compare"` box, the strip, the dollars note ("All dollars are FY… dollars. Source: U.S. Bureau of Economic Analysis, through <quarter>."), the omissions list and the cap note. All copy comes from `cardModel`; the markup holds only containers and labels. Link `foundation-card.css`.
- [ ] **Step 4: Wire `model-tool.ts`.** After `townRate`, when `foundationFor(...)` is not null: `mergeParameterSets` into the context's parameters **before** `createContext` (so create the context from the merged set), call `buildFoundation(ctx, { …membership nodes, spending, townRate's claDivisor/equalizedRate/billedRate, boxes: foundationBoxValues(...), series })`, and pass it as `compare` in `hooks.onResult`. Prefill `fy2025-spending` on district load from `spendingByEntity[entity]['2025']` via `fy2025SpendingFill`, never overwriting a typed value (the same `userEditedAdm` rule as `spending`); prefill `foundation-rate` with the year's `tax.homestead_base_rate` when blank. On the early return, call the card's clear.
- [ ] **Step 5: Wire `model-page.ts`.** `ALL_BOXES = [...WIZARD_STEPS.flatMap((s) => s.boxes), ...EXTRA_BOXES]`; in `onResult`, for the `compare` container call `stepRows(ctx, result.compare.rootsFor(selectedYear), 'compare', blank)` and `renderFoundationCard` with `cardModel(result.compare, selectedYear, blank)`; the slider's `input` event re-renders from the last `compare` **without** calling `recompute()`; the three boxes' `input` events do trigger `recompute()`. Hide the whole card when `result.compare` is null.
- [ ] **Step 6: View and CSS.** `renderFoundationCard` draws lines (label, value, direction word as visible text, `needs` line), the strip as a table with `<caption>`, and sets `aria-live="polite"` on the lines region. The slider has a `<label>`, `aria-valuetext` set to the year words, and keyboard use works natively. CSS: no sideways scroll at 390px; the card and the wizard's fixed-height panel scroll together (check `wizard.css:23-24`).
- [ ] **Step 7: Check in a real browser** (serve on a port from 4100–4119 bound to 0.0.0.0 and give the owner the URL): example mode shows numbers and the year slider changes the lines; a live year shows "These numbers are not checked yet."; load a district and see the FY2025 box fill; type a yield; move the slider with the keyboard; narrow to 390px; switch mode and year and see the card clear and redraw; copy the share link, open it, see the three boxes restored. Save two screenshots for the PR.
- [ ] **Step 8: Run** `npx vitest run && npm run typecheck && cd site && npm run build && npm run check`.
- [ ] **Step 9: Commit.** `git commit -m "site: foundation compare card, phase-in slider and FY2025 spending box on /model/"`

---

### Task 9: Page copy, follow-ups and the full check

**Files:**
- Modify: `site/src/pages/model/index.astro` (the "Show what this tool leaves out", "Show what we assumed" and "Laws and sources used" lists), `docs/follow-ups.md`, `docs/foundation-signoff-worksheet.md` (regenerate via `/workspace/scratch/foundation-worksheet/mkws.py` only if a key name changed during the build), the design doc's status line

- [ ] **Step 1:** Add to "Show what this tool leaves out" the omissions the card names (one line each, same words as `cardModel.omissions`); to "Show what we assumed" the three card assumptions (today's budget stands in for the comparator; today's rate stands in for FY2029; the statewide rate you type); to the laws list Act 170 Secs. 77 and 80–82 and 16 V.S.A. § 4001(16)–(17), § 4010(d), 32 V.S.A. § 5402(f). Reading level per `AGENT.md`.
- [ ] **Step 2:** `docs/follow-ups.md`: record (a) the merged-district sum has no caller until the combiner hand-off, (b) other measures to restate with the deflator (the spending history is the pilot), (c) the per-keystroke cost measured in Task 8, (d) the reading R1–R10 sign-off status.
- [ ] **Step 3: Run every check and record the output:** `npm run typecheck`; `npx vitest run`; `npm run validate`; `npm run build:data`; `cd site && npm run build && npm run check && npm run check:seo` (if only `SITE_URL` is missing, see the last row of `docs/follow-ups.md`). Report what each returned and anything not run.
- [ ] **Step 4: Measure** the keystroke redraw in the dev build the way `follow-ups.md` did (median and p90 of `recompute()` plus the draw) and write the numbers in the PR text.
- [ ] **Step 5: Commit** `git commit -m "docs and copy: foundation card in the model page lists; follow-ups"`. List branches with unpushed commits in the report.

---

## Spec coverage (spec line → task)

| Spec requirement | Task |
|---|---|
| BEA series as hashed intake, import, validator, warehouse "do not hand-edit" | 1 |
| `fiscalYearIndex`, `latestFullFiscalYear`, `restate` (round up), FY2025 132.00075 / FY2026 136.416 / $15,536 | 2 |
| Generated site JSON; BEA credit shown with last quarter | 2, 8 |
| `fy2030-foundation.yaml`, new prefix, unverified, `fy2027.yaml` untouched | 3 |
| Merge cannot overwrite a signed key | 3 |
| Example mode: synthetic parameters and synthetic series | 3, 8 |
| Name test over all parameter files (`LAW_NAME`/`NEVER_A_TERM`) | 3 |
| `lesserOf` ("smaller of") | 4 |
| One shared CLA divisor node | 4, 5 |
| Foundation weights (prek −0.54, poverty 1.02, lowest EL 0.12) | 3, 5 |
| Base restated to today's dollars; no forecast box | 5 |
| Phase-in 0.8/0.6/0.4/0.2 on payment and rate; 2034 none | 5 |
| Frozen-gap approximation named | 7 (omissions/dollars note), 9 |
| Supplemental spending, 10% cap, over-cap wording | 5, 7 |
| Statewide part and extra part; yield blank shows no rate | 5, 7 |
| "At least"/"at most"/assumption words | 7 |
| No number while any parameter is unverified; test per parameter | 5 |
| `compare` step key, tests that pin the keys | 4, 6 |
| `smaller` operator and `data` term in the row model | 6 |
| Card after the share link, before "Show the work"; slider opens on 2034 with five stops; five-row strip | 7, 8 |
| FY2025 spending box outside the form, prefilled from AOE; share link field | 7, 8 |
| Sum the old districts, with guard rails | 7 (helper only; see decision 5) |
| Blank boxes give "—" and "needs" lines | 6, 7 |
| Card clears on mode/year change and early return | 8 |
| Left-out list named with direction | 7, 9 |
| Engine and card independent of `wizard/shell.ts` (keeps C open) | 5, 7 |
| Keystroke cost measured | 8, 9 |
| Existing goldens unchanged | 4, 5 |

## Not in this plan

Phase 2 (a selectable foundation mode, per-mode step lists, full input group); the `/model/foundation/` page; restating other site measures (follow-up); any signature (the owner's, per the worksheet); pushing or opening a PR.
