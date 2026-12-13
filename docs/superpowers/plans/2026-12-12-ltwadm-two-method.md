# LTWADM Two Methods Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Compute FY2026 weighted long-term membership (LTWADM) both as AOE administered it (single-year poverty and EL counts) and as 16 V.S.A. § 4001(7)/§ 4010 require (two-year average), carry both through the existing tax chain, and show the per-SU and per-town effect on a new public page.

**Architecture:** A new importer turns three AOE workbooks into `warehouse/aoe-weighting/fy20xx.yaml`. A new engine module computes LTWADM from AOE's published components by either counting method, sharing one averaging helper with `computeWeightedMembership`. A build-time module (`tools/src/ltwadm-correction.ts`) runs the existing `townRate` chain twice per district, blends multi-district towns with AOE's weights, and writes `site/src/generated/ltwadm-correction.json` for a new page and one line on each SU and town page.

**Tech Stack:** TypeScript (tsx, vitest), `read-excel-file` via `tools/src/aoe/adm/xlsx.ts`, `yaml`, Astro 7 site.

**Spec:** `docs/superpowers/specs/2026-12-12-ltwadm-two-method-design.md` (owner-approved 2026-12-12, including the three "defaults" decisions at its end). Read it first.

## Global Constraints

- Fetch anything on `*.vermont.gov` with `npm run vt:fetch -- <url> --out <dir>` (AGENT.md). The four source files are already fetched into `/workspace/scratch/ltwadm/`; copy them, don't re-download unless a hash differs.
- Public copy at a 5th-grade reading level (AGENT.md). Gloss LTWADM on first use as "the weighted student count the State uses to set tax rates". Say "may have"; never say anyone was "overcharged".
- Warehouse records are importer output with a "Do not hand-edit" header; raw intake files are never edited and are sha256-checked against `provenance.yaml`.
- Do not change `model/parameters/fy2025.yaml` or `fy2026.yaml` values or status (both `status: verified`; the parser rejects unverified entries in them). The "as administered" fact lives in the warehouse record (`counts_as_administered: single_year`).
- Weights: poverty 1.03, EL 2.49 (`weights.poverty_185_fpl`, `weights.english_learner`); read them from the parameter set, don't hard-code them in tools.
- Hold everything except LTWADM fixed: yield, statewide adjustment 0.7236, excess-spending base 13497, Act 84 decreases (`warehouse/aoe-act84/fy2025.yaml`, unlisted = 0), CLAs, education spending.
- Unorganized towns and gores (UTGs) get no figure: Averill, Avery's Gore, Buels Gore, Ferdinand, Glastenbury, Lewis, Somerset, Warner's Grant, Warren Gore.
- "Per $100,000" means $100,000 of assessed (listed) value: billed-rate change × 1,000.
- FY2025: shown as "can't work out yet" (no FY24 counts on the Act 127 measure). FY2027: imported, not shown.
- Checks before claiming done: `npm run typecheck`, `npx vitest run`, `npm run validate`, `npm run build:data`, `cd site && npm run build && npm run check`.

## Review Focus

1. **Towns joined to the wrong tax row.** Nine edspend names differ from the Tax Department's: a reader expects Bennington ID's rate, not Bennington town's. → Task 5 test asserts every alias pair, and that no two edspend towns share a tax row.
2. **A district whose as-administered rebuild misses AOE.** The reader expects no corrected number there. → Task 4 test feeds a perturbed component and asserts `gate: 'mismatch'`; Task 5 asserts the null statutory figure downstream.
3. **Town in two districts with a missing blend weight** (member row absent): expect "no figure" with a reason, not a rate weighted by 0. → Task 5 test.
4. **Rate chain doesn't reproduce the published rate** (25 towns today, e.g. Canaan, Hartford, Woodstock). Expect the change still shown, with a flag naming the gap. → Task 5 test on Hartford.
5. **Rounding drift in the corrected count.** The statewide statutory total must be the sum of the district figures, not a separately rounded number. → Task 4 test asserts the sum equals the per-district sum exactly.

---

### Task 1: Intake artifacts and provenance

**Files:**
- Create: `intake/aoe-weighting/fy2026/FY26 Weighting FINAL summary.xlsx` (from `/workspace/scratch/ltwadm/aoe/FY26_Weighting_FINAL_summary.xlsx`, sha256 `9507aad14d14d638b1550ba2fd2c2fe66afbacfcf6f27166555cab1cfa6ce24a`)
- Create: `intake/aoe-weighting/fy2025/F.17.-F.18.-District-Level-Data.xlsx` (from `/workspace/scratch/ltwadm/taskforce/`; compute its sha256 when copying)
- Create: `intake/aoe-weighting/fy2025/W_Nicole_Lee_FY25_Weighting_comparison_2-21-2024.pdf` (sha256 `b063357440d8329971244bcdeac8407aa30dd734f58401ed81a8467164fff315`)
- Create: `intake/aoe-weighting/fy2027/FY27 LTWADM.xlsx` (sha256 `a920b3d02d330cfe5335c967b4026e1d89d396bd4fe3b210d68a03aaa3cae793`)
- Create: `intake/aoe-guidance/2026-12-11-ltwadm-calculation-error/press-release.txt` (from `/workspace/scratch/ltwadm/education.vermont.gov_press-release_secretary-saunders-issues-statement-ltwadm-calculation-error.txt`, sha256 `ef8a474d…` as printed by vt:fetch)
- Create: one `provenance.yaml` per directory, in the shape of `intake/aoe-edspend/fy2026/provenance.yaml` (`entity: source/aoe-weighting`).

- [ ] **Step 1:** Copy the files. Use `git lfs` only if `.gitattributes` routes `*.xlsx`/`*.pdf` there (check; memory notes git-lfs must be installed to `~/.local/bin` if needed).
- [ ] **Step 2:** Write the provenance files. Source URLs: `https://education.vermont.gov/sites/aoe/files/documents/FY26%20Weighting%20FINAL%20summary.xlsx`; `https://map.vermont.gov/education/redistricting-data-requests/Section-F--Statewide-Data/F.17.-F.18.-District-Level-Data.xlsx`; `https://legislature.vermont.gov/Documents/2024/WorkGroups/House%20Ways%20and%20Means/Bills/H.850/W~Nicole%20Lee~FY25%20Weighting%20comparison~2-21-2024.pdf`; `https://education.vermont.gov/sites/aoe/files/documents/FY27%20LTWADM.xlsx`. All retrieved 2026-12-12, `retrieval_method: download`. The F.17 note must say: AOE's response to Redistricting Task Force item F.13 (linked under F.13 though named F.17/F.18); the link was found in the JS-only map.vermont.gov viewer with a browser, with the owner's approval on 2026-12-12, then fetched with `vt:fetch`. The FY26 note: rows are towns within districts; counts sit on member rows; weighted amounts are rounded per row.
- [ ] **Step 3:** Run `npm run validate`. Expected: no new findings.
- [ ] **Step 4:** Commit `intake: AOE weighting workbooks FY25-FY27 and LTWADM press release`.

### Task 2: Parse the three workbooks

**Files:**
- Create: `tools/src/aoe/weighting/parse.ts`, `tools/src/aoe/weighting/parse.test.ts`

**Interfaces:**
- Produces:
```ts
export interface WeightingRow {            // one town-in-district row (FY26) or district row (FY25)
  readonly district_id: string;            // 'U014', 'T005'
  readonly town_id: string | null;         // member town for FY26 rows; null for FY25
  readonly lt_adm: number;
  readonly grade_weighted: { prek: number; middle: number; secondary: number }; // published weighted amounts
  readonly poverty_count: number; readonly poverty_weighted: number | null;     // weighted null in FY25
  readonly el_count: number; readonly el_weighted: number | null;
  readonly sparsity_weighted: number; readonly small_school_weighted: number;
  readonly ltwadm: number | null;          // member-row LTW ADM (FY26 col 30)
}
export interface Fy26Weighting { rows: WeightingRow[]; district_ltwadm: Record<string, number>; town_total_ltwadm: Record<string, number>; statewide_ltwadm: number }
export interface Fy25Weighting { rows: WeightingRow[]; ed_spending: Record<string, number> }
export interface Fy27Row { district_id: string; two_year_adm: number; grade: number; poverty_plus_el: number | 'suppressed'; sparsity: number | 'suppressed'; small_school: number | 'suppressed'; ltwadm: number | 'suppressed' }
export async function parseFy26(path: string): Promise<Fy26Weighting>;
export async function parseFy25(path: string): Promise<Fy25Weighting>;
export async function parseFy27(path: string): Promise<Fy27Row[]>;
```

FY26 sheet `FY26 Final v02`, zero-based columns: 0 town id, 2 district id, 4 key (`U014T159`), 8 LT ADM, 9/10 preK count/weight, 11/12 middle, 13/14 secondary, 15/16 poverty, 17/18 EL, 20/22/24 sparsity weights, 26/28 small-school weights, 30 member-row LTW ADM, 32 district LTW ADM, 34 town total LTW ADM. Data rows start with a T/U id; `Z999` is the statewide row. Row kinds: a member row has counts; a `UxxxUxxx` row holds only col 32; a `TxxxTxxx` row with all zeros holds only col 34 (the town's blend total); a town district's own `TxxxTxxx` row carries counts **and** cols 30/32/34. Re-check against the header rows (rows 6–11) before relying on these indexes. FY25 sheet `Sheet1`: header in row 0; poverty = sum of `Econ. Disadv. count EEE`, `…PreK`, `…Count K-Adult`; EL likewise; 122 district rows then a blank row and a spending total. FY27: header row 3, data from row 4, cells may be the string `Suppressed`.

- [ ] **Step 1: Write failing tests** against the real intake files (pinned from the parse done 2026-12-12; if the implementer's parse differs, stop and re-check column indexes, don't edit the pins):
```ts
it('FY26: 122 districts summing to AOE statewide', async () => {
  const d = await parseFy26(FY26);
  expect(Object.keys(d.district_ltwadm)).toHaveLength(122);
  expect(sum(Object.values(d.district_ltwadm))).toBeCloseTo(142564.12, 2);
  expect(sum(d.rows.map(r => r.poverty_count))).toBeCloseTo(36734.17, 2);
  expect(sum(d.rows.map(r => r.el_count))).toBeCloseTo(1943.30, 2);
  expect(d.district_ltwadm.U014).toBe(2935.85);
  expect(d.town_total_ltwadm.T159).toBeCloseTo(822.82, 2);           // Pownal
  expect(d.rows.find(r => r.district_id === 'U014' && r.town_id === 'T159')!.ltwadm).toBeCloseTo(363.45, 2);
});
it('FY25: 122 districts matching AOE testimony', async () => {
  const d = await parseFy25(FY25);
  expect(d.rows).toHaveLength(122);
  expect(sum(d.rows.map(r => r.lt_adm))).toBeCloseTo(83368.11, 2);
  expect(sum(d.rows.map(r => r.poverty_count))).toBeCloseTo(36258.06, 2);
  expect(sum(d.rows.map(r => r.el_count))).toBeCloseTo(1873.07, 2);
  expect(sum(Object.values(d.ed_spending))).toBe(1880641427);
});
it('FY27: 122 rows, 7 with a suppressed cell, statewide 141361.77', async () => {
  const d = await parseFy27(FY27);
  expect(d).toHaveLength(122);
  expect(d.filter(r => Object.values(r).includes('suppressed'))).toHaveLength(7);
  expect(sum(d.map(r => (typeof r.ltwadm === 'number' ? r.ltwadm : 0)))).toBeCloseTo(141361.77, 1);
});
it('every FY25 district id appears in FY26 and vice versa', …);
```
- [ ] **Step 2:** `npx vitest run tools/src/aoe/weighting/parse.test.ts` → FAIL (module missing).
- [ ] **Step 3:** Implement the three parsers. Throw on an unrecognized header row rather than guessing.
- [ ] **Step 4:** Run the test again → PASS. If the FY27 statewide sum doesn't reach 1-decimal closeness because of suppressed rows, assert instead against the sheet's own row-1 total (141361.77) and record the sum of unsuppressed rows as a second pin.
- [ ] **Step 5:** Commit `aoe-weighting: parse FY25-FY27 weighting workbooks`.

### Task 3: Engine — two counting methods

**Files:**
- Create: `model/src/demographic-counts.ts`, `model/src/demographic-counts.test.ts`
- Modify: `model/src/membership.ts` (`AdmYear`, `MembershipInput`, `computeWeightedMembership`), `model/src/index.ts` (export)

**Interfaces:**
- Produces:
```ts
export type DemographicCountMethod = 'single_year' | 'two_year';
/** Poverty and EL counts as CalcNodes: the newest year alone, or the mean of the
 *  same years long-term membership averages. A missing count in any averaged year
 *  makes the two_year result not computable (never a silent single-year fallback). */
export function demographicCounts(
  ctx: EngineContext,
  years: readonly { fiscal_year: number; poverty_185_fpl: number | null; english_learners: number | null }[],
  method: DemographicCountMethod,
  source: string,
): { poverty: CalcNode; englishLearners: CalcNode };

export interface PublishedComponents {           // one district, one fiscal year
  readonly entity: string; readonly fiscal_year: number; readonly source: string;
  readonly rows: readonly { lt_adm: number; grade_weighted: number; sparsity_weighted: number; small_school_weighted: number;
                             poverty_count: number; el_count: number }[];   // FY26 member rows
  readonly prior_year_counts: { poverty_185_fpl: number | null; english_learners: number | null }; // FY25 district totals
}
export interface MethodResult { total: CalcNode; method: DemographicCountMethod }
/** LTWADM from AOE's published non-demographic components plus poverty/EL computed by `method`.
 *  single_year: per row, round2(count × weight) summed (AOE's own rounding).
 *  two_year: published total − Σ single-year poverty/EL amounts + round2(w_p × P̄) + round2(w_e × Ē),
 *  where P̄, Ē are the district means of prior-year and current-year totals. */
export function weightedMembershipFromComponents(ctx: EngineContext, c: PublishedComponents, method: DemographicCountMethod): MethodResult;
```
- Changes to existing: `AdmYear` gains optional `poverty_185_fpl?: number | null; english_learners?: number | null`. `MembershipInput` gains optional `demographic_count_method?: DemographicCountMethod`. When any `adm_years` entry carries counts, `computeWeightedMembership` uses `demographicCounts` with the given method (default `'two_year'`); otherwise it uses the existing top-level single values exactly as today. Node labels: "Pupils in poverty, average of FY2025 and FY2026" / "Pupils in poverty, FY2026 only (how AOE worked it out)"; same pattern for English learners.

- [ ] **Step 1: Failing tests** in `demographic-counts.test.ts` with the synthetic parameter set (`model/src/testing/synthetic.ts`):
  - `two_year` of poverty 100 (FY25) and 120 (FY26) gives 110; `single_year` gives 120.
  - `two_year` with FY25 poverty `null` → node status not computable, value null.
  - `weightedMembershipFromComponents` on the real U014 rows (copy the five FY26 member rows and FY25 totals from the parsers' output into the test as literals) gives single_year 2935.85 and two_year 2881.43; T005 Arlington 635.53 → 628.08; U080 Granville-Hancock 192.43 → 178.01; U061 Mt. Abraham 1938.61 → 1941.11.
  - Existing `membership`/`engine`/`goldens` tests still pass unchanged (run them).
- [ ] **Step 2:** `npx vitest run model/src/demographic-counts.test.ts` → FAIL.
- [ ] **Step 3:** Implement. `computeWeightedMembership` calls `demographicCounts` so both paths share the averaging rule.
- [ ] **Step 4:** `npx vitest run model` → PASS, including all goldens.
- [ ] **Step 5:** Commit `model: poverty and EL counts by single-year or two-year method`.

### Task 4: Importer, schema, warehouse records, reproduction gate

**Files:**
- Create: `tools/src/aoe/weighting/record.ts`, `tools/src/aoe/weighting/record.test.ts`, `tools/src/cli/weighting-import.ts`, `schemas/weighting-1.0.schema.json`, `warehouse/aoe-weighting/fy2025.yaml`, `fy2026.yaml`, `fy2027.yaml`, `tools/src/ltwadm-gate.test.ts`
- Modify: `package.json` (`"weighting:import": "tsx tools/src/cli/weighting-import.ts"`), `tools/src/validate/schemas.ts` and `tools/src/cli/validate.ts` (route `warehouse/aoe-weighting/` to the new schema, like `aoe-edspend`)

**Interfaces:**
- Consumes: Task 2 parsers; Task 3 `weightedMembershipFromComponents`.
- Produces: warehouse record shape (per year) `{ schema_version: '1.0', source, sha256, fiscal_year, counts_as_administered: 'single_year', counts_as_administered_source: 'intake/aoe-guidance/2026-12-11-ltwadm-calculation-error/press-release.txt', districts: [{ entity, aoe_org_id, rows: […], ltwadm_published, poverty_count, el_count }], towns: [{ entity, aoe_org_id, total_ltwadm, by_district: [{ entity, ltwadm }] }] }` (FY26 has `towns`; FY25 has district totals and `education_spending`; FY27 keeps suppression as `{ suppressed: true }`). Entities join on `aoe_org_id` through `warehouse/aoe-edspend/fy2026.yaml` (no IDs changed between FY25 and FY26).
- Produces: `export function loadWeighting(fy: 2025 | 2026 | 2027): WeightingRecord` in `record.ts`.

- [ ] **Step 1: Failing tests.** `record.test.ts`: every FY26 `aoe_org_id` resolves to an edspend entity; Pownal has `by_district` for U014 (363.45) and U087 (459.37) summing to its 822.82. `ltwadm-gate.test.ts` (reads the warehouse, outside `model/goldens/`): for all 122 FY26 districts, `weightedMembershipFromComponents(…,'single_year')` equals `ltwadm_published` within 0.01 (measured 2026-12-12: max gap 0.000); statewide single-year sum 142564.12; statewide two-year sum equals the sum of the 122 two-year district values exactly and is 142231.59 ± 0.02 (−332.53); and a test that perturbs one row's `grade_weighted` by 0.5 gets `gate: 'mismatch'` from `gateDistrict()` (below).
- [ ] **Step 2:** Run → FAIL.
- [ ] **Step 3:** Implement the record builder, CLI (`--check` mode like `edspend-import.ts`, sha256 verified against provenance), schema, and `export function gateDistrict(c: PublishedComponents, published: number): { gate: 'match' | 'mismatch'; gap: number }` in `tools/src/ltwadm-correction.ts` (file created here, extended in Task 5).
- [ ] **Step 4:** `npm run weighting:import`, then `npm run validate`, `npx vitest run tools/src/aoe/weighting tools/src/ltwadm-gate.test.ts` → PASS.
- [ ] **Step 5:** Commit `aoe-weighting: importer, schema, FY25-FY27 records, reproduction gate`.

### Task 5: Rates both ways, per district and per town

**Files:**
- Modify: `tools/src/ltwadm-correction.ts`; Create: `tools/src/ltwadm-correction.test.ts`
- Modify: `tools/src/cli/build-data.ts` (write `site/src/generated/ltwadm-correction.json`)

**Interfaces:**
- Consumes: `loadWeighting`, `gateDistrict`, `weightedMembershipFromComponents`, model `townRate`, `perPupilEducationSpending`, `input`, `createContext`, `parseParameterSet`.
- Produces:
```ts
export const TAX_NAME_ALIASES: Readonly<Record<string, string>>; // edspend name → Tax Dept name
export const UNORGANIZED_TOWNS: readonly string[];               // the nine UTGs, edspend names
export interface DistrictCorrection { entity: string; su: string; ltwadm_published: number; ltwadm_two_year: number | null;
  pct_change: number | null; equalized_as_administered: number | null; equalized_two_year: number | null; gate: 'match' | 'mismatch'; reason: string | null }
export interface TownCorrection { entity: string; su: string; districts: string[];
  published_billed: number | null; billed_as_administered: number | null; billed_two_year: number | null;
  change: number | null; change_per_100k: number | null; rebuild_gap: number | null; // as-administered − published, flagged when |gap| > 0.0001
  blended: boolean; reason: string | null }
export interface LtwadmCorrection { generated: string; fiscal_year: 2026; statewide: { published: number; two_year: number; pct_change: number };
  districts: DistrictCorrection[]; towns: TownCorrection[]; years: { 2025: 'blocked'; 2027: 'not_shown' }; blocked_reason_2025: string }
export function buildLtwadmCorrection(inputs: { weighting25: …; weighting26: …; edspend26: …; taxRates26: …; act84: …; parameters26: ParameterSet; generated: string }): LtwadmCorrection;
```
Rules: district equalized rate = `townRate(ctx, perPupil, {cla: 1, …}, 13497 from the parameter set's FY2026 input, {weightedMembership}, {fy2025RateDecrease: act84 or 0}).equalizedRate`. Town equalized = blend Σ (town's `by_district` LTWADM ÷ town `total_ltwadm`) × district rate, weights from the FY26 record for both methods (owner decision 2). Billed = equalized ÷ `cla_over_sa` from `warehouse/tax-rates/fy2026.yaml`. Keep unrounded values; round only for display (4 places). `TAX_NAME_ALIASES` = Middlebury ID→Middlebury, Bennington ID→Bennington, North Bennington ID→North Bennington, Mt. Tabor→Mount Tabor, Underhill Town→Underhill, Winooski ID→Winooski, Bradford ID→Bradford, Barton ID→Barton, Mt. Holly→Mount Holly; otherwise join on names normalized to lowercase letters. A district failing the gate yields `ltwadm_two_year: null` and every town using it gets `change: null` with the reason.

- [ ] **Step 1: Failing tests** (real warehouse data; values measured 2026-12-12 with the same chain):
  - 259 edspend towns → 250 town rows with a figure; the nine UTGs have `change: null` and a UTG reason. (Six UTGs have no district at all; Buels Gore, Ferdinand and Somerset do and must still be excluded.)
  - Every alias resolves; no tax row is used by two edspend towns.
  - Pownal (`blended: true`, U014 + U087): as-administered equalized 1.36579 (published 1.3658), two-year equalized 1.38393 ± 0.00002; billed 1.3945 → 1.4130 (±0.0001); `change_per_100k` ≈ 18.52.
  - Arlington: billed 1.6221 → 1.6413; Bristol: 1.8984 → 1.8959 (a decrease); Granville: 1.6908 → 1.8289.
  - `rebuild_gap` within 0.0001 for 225 of the 250 towns with a figure (the 25 others include Canaan, Hartford, Woodstock, Troy); Hartford's row has a non-null `change` and a non-null `rebuild_gap`.
  - Removing Pownal's U087 `by_district` entry from the input gives Pownal `change: null` with a reason.
  - `statewide.pct_change` ≈ −0.233.
- [ ] **Step 2:** Run → FAIL.
- [ ] **Step 3:** Implement; wire into `build-data.ts` next to `homestead-comparison.json`.
- [ ] **Step 4:** `npx vitest run tools/src/ltwadm-correction.test.ts` and `npm run build:data` → PASS, JSON written.
- [ ] **Step 5:** Commit `ltwadm: FY2026 rates as administered and with the two-year average`.

### Task 6: Public page and the line on SU and town pages

**Files:**
- Create: `site/src/pages/ltwadm-error/index.astro`, `site/src/lib/ltwadm-copy.ts`, `site/src/lib/ltwadm-copy.test.ts`, `site/src/components/LtwadmLine.astro`
- Modify: `site/src/pages/su/[slug].astro`, `site/src/pages/town/[slug].astro`, nav or methodology link list where explainers are listed, `site/src/pages/changelog` source if entries are hand-written (check `site/src/lib/changelog.ts`)

**Interfaces:**
- Consumes: `site/src/generated/ltwadm-correction.json` (Task 5 `LtwadmCorrection`).
- Produces: `export function townLine(t: TownCorrection, statewidePct: number): string | null` and `export function districtComparison(d: DistrictCorrection, statewidePct: number): string` in `ltwadm-copy.ts`.

Page content (5th-grade level): what happened (AOE used one year of poverty and English-learner counts where the law says to average two; cite and link the press release); what we did (worked FY2026 out both ways, everything else held as it was); what that leaves out (Education Fund total not re-balanced, income-based side not shown, AOE's own figures still to come, with a reserved column); FY2025 "We can't work this out yet" with the reason; FY2027 "coming later". A table grouped SU → district → town: published rate, rate with the two-year average, change, change per $100,000 of assessed value, and the district's count change beside the state's −0.23 % (owner decision 3). Rows with `rebuild_gap` carry a short flag; rows with `change: null` show the reason. Sortable with the site's existing table pattern (find one under `site/src/components` before writing a new one). Gloss "weighted student count" with the existing `weightedCount` glossary link.

- [ ] **Step 1: Failing tests** for `ltwadm-copy.ts`: `townLine` for Pownal returns a sentence containing "FY2026", "may have" and "1.9 cents" (0.0185 per $100 → "about 1.9 cents per $100"), and links nothing itself; Bristol's sentence says the rate would have been lower; a UTG returns `null`; `districtComparison` for Addison Central (−4.85 %) says its count would have gone down more than the state's.
- [ ] **Step 2:** Run → FAIL. **Step 3:** Implement copy helpers, page, component; add `<LtwadmLine>` to SU pages (per district in the SU) and town pages, rendering nothing when there's no figure.
- [ ] **Step 4:** `npx vitest run site/src/lib/ltwadm-copy.test.ts`, then `cd site && npm run build && npm run check` → PASS. Open the built page and one SU page (`dist/`) and confirm the table and line render.
- [ ] **Step 5:** Commit `site: FY2026 LTWADM error page and per-SU/town line`.

### Task 7: Full check run and handoff note

- [ ] **Step 1:** Run `npm run typecheck`, `npx vitest run`, `npm run validate`, `npm run build:data`, `cd site && npm run build && npm run check`. All pass; note any pre-existing failures separately with evidence they fail on `origin/main` too.
- [ ] **Step 2:** Add a short section to `model/goldens/README.md`: the FY2026 per-district reproduction lives in `tools/src/ltwadm-gate.test.ts`, not as fixtures, and why.
- [ ] **Step 3:** Commit `docs: note the LTWADM reproduction gate`. Do not push.
