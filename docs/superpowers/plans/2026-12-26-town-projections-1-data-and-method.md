# Town Projections, Phase 1: Data and Method. Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Commit a tested, rerunnable projection of each Vermont town's students for FY2029 to FY2034, with ranges and a backtest. No page changes.

**Architecture:** Birth reports go to `intake/` as text, then to a warehouse record. A pure TypeScript module ages each town forward, computes the county split, and averages them. A CLI writes `derived/town-projections/` with provenance. The Python scripts in `docs/town-projections/` are the reference: the TypeScript must reproduce their output, then they are deleted.

**Tech Stack:** TypeScript (Node >= 22, `tsx`), vitest, `yaml`, `pdftotext` (poppler) for import only.

**Spec:** `docs/superpowers/specs/2026-12-26-town-enrollment-projections-design.md`

**Branch:** `feat/town-projections-data`, a fresh worktree cut from `docs/town-enrollment-projections`.

## Owner decision on the method (2026-12-26)

The approved rule said: if half and half fails the gate, ship option 1. With the corrected data it fails one of four windows (SY2020 to SY2026, 5.89 against 5.67). The owner was shown that and chose to **ship the average anyway**. `SHIPPED_METHOD` is `'average'`, with that decision in its comment. Both methods are always computed and tested, and the gate result, failure included, is published in the output.

## Global Constraints

- SY2026 means the school year ending in 2026. Fiscal year N averages school years N-2 and N-1.
- Never estimate or solve for a withheld count. A town-year with any withheld band is left out of the backtest.
- Raw text in `intake/` is never edited. Re-run importers; never hand-edit `warehouse/` or `derived/`.
- `vt:fetch` and AGENT.md are not changed. The birth importer downloads from `www.healthvermont.gov` itself, as `census-import.ts` does for census.gov.
- No file under `site/` changes. A site build before and after differs only in timestamps and the changelog.
- Checks: `npm run validate`, `npm run typecheck`, `npx vitest run`.

## Refinements of the spec

- **PDFs are not committed.** The 16 reports total about 155 MB. `intake/` holds the `pdftotext -layout` text; each provenance note records the PDF's URL, sha256 and byte count.
- **Prekindergarten entry rate:** one rate for ages 3 and 4, fitted from the FY2026 calculator's statewide prekindergarten count (0.7328).
- **Range cells with fewer than 30 past cases** (towns under 100 students, four or more years out) use the largest of: their own figure, the shorter horizon's figure, and the three-year figure scaled by how the 100-299 class grows.

## Review Focus

1. A birth report whose layout shifts (footnoted names like `ESSEX(1)`, a blank population, an extra column): the import fails on a county total mismatch and never writes a partial record.
2. A town with no births in some years or very few students (Granby, Buels Gore): finite, non-negative output, no division by zero.
3. A place in the ADM files with no birth row or county (Orford NH, Ferdinand, Averill): listed as not projected, with a reason.
4. Births after the last published year: use the 2022-2024 average, never repeat the last year.
5. A new calculator file with different town rows: the run stops and names the towns that do not match.

## File Structure

- Create `tools/src/births/parse.ts`, `parse.test.ts`: one report's text to births by town.
- Create `tools/src/cli/births-import.ts`; `intake/health-vital-statistics/<year>/`; `warehouse/births/vt-town-births.yaml`; `schemas/births-1.0.schema.json`.
- Create `tools/src/projection/units.ts` (town names and merged units), `inputs.ts` (loaders), `method.ts` (the math), `backtest.ts` (windows, ranges, gate), each with a test.
- Create `tools/src/cli/town-projections.ts`; `derived/town-projections/`; `schemas/town-projections-1.0.schema.json`.
- Modify `tools/src/validate/schemas.ts`, `tools/src/cli/validate.ts`, `tools/src/warehouse-budgets.ts`, `package.json`.
- Create `docs/town-projections/README.md`; delete the four `.py` files there.

---

### Task 1: Births by town

**Files:** Create `tools/src/births/parse.ts`, `tools/src/births/parse.test.ts`, `tools/src/cli/births-import.ts`, `schemas/births-1.0.schema.json`. Modify `tools/src/validate/schemas.ts`, `tools/src/cli/validate.ts`, `tools/src/warehouse-budgets.ts` (add `'births'` to `NON_BUDGET_DIRS`), `package.json` (`births:import`).

**Interfaces — Produces:**
```ts
export interface BirthReport { year: number; towns: { name: string; county: string; births: number }[]; counties: Record<string, number> }
export function parseBirthReport(text: string, year: number): BirthReport; // throws on any county mismatch
// warehouse/births/vt-town-births.yaml:
// { schema_version, source, years: number[], towns: { name, key, county, births: Record<year, number|null> }[], extracted_by, extracted_date }
```

- [ ] **Step 1: Failing tests.** Fixtures are short cuts of real text in `/workspace/scratch/proj/births-txt/vs<year>.txt` (Addison County for 2024; Chittenden for 2022 and 2023; Windsor plus the lines after it for 2015).

```ts
it('reads a town row', () => expect(find(parseBirthReport(ADDISON_2024, 2024), 'ADDISON').births).toBe(6));
it('reads a footnoted name with no population', () => expect(find(parseBirthReport(CHITTENDEN_2022, 2022), 'ESSEX JUNCTION').births).toBe(66));
it('reads ESSEX(1) as Essex', () => expect(find(parseBirthReport(CHITTENDEN_2022, 2022), 'ESSEX').births).toBe(131));
it('stops at the end of the town table', () => expect(total(parseBirthReport(WINDSOR_2015, 2015), 'WINDSOR')).toBe(448));
it('throws when towns do not add up to the county', () =>
  expect(() => parseBirthReport(ADDISON_2024.replace(/(Bridport\s+[\d,]+\s+)\d+/i, '$199'), 2024)).toThrow(/Addison/i));
```

- [ ] **Step 2:** `npx vitest run tools/src/births` fails: module not found.
- [ ] **Step 3: Implement `parseBirthReport`.** Port `births()` in `docs/town-projections/probe.py`: births are the second number in a row; Windsor is the last county, so its rows end where names stop being alphabetical; 2022's Essex Junction has no population, so births are its first number.
- [ ] **Step 4:** The tests pass.
- [ ] **Step 5: Implement the CLI.** One pinned `REPORTS: { year, url }[]` for 2009-2024. Copy the URLs from the Health Department's Annual Vital Statistics Reports page (`https://www.healthvermont.gov/stats/vital-records/annual-vital-statistics-reports`). Default run: fetch, hash, run `pdftotext -layout`, write text and `provenance.yaml`, build the warehouse record. `--from-intake` rebuilds with no network and no `pdftotext`. If the held text differs from a new fetch, stop as `census-import.ts` does.
- [ ] **Step 6: Run it, then pin the real record.**

```ts
expect(stateTotals(record)).toEqual({ 2009: 6109, 2010: 6224, 2011: 6078, 2012: 6007, 2013: 5972, 2014: 6131, 2015: 5903, 2016: 5756,
  2017: 5655, 2018: 5432, 2019: 5361, 2020: 5127, 2021: 5379, 2022: 5312, 2023: 5062, 2024: 5023 });
```

- [ ] **Step 7:** Add the `births` schema and its route in `validate.ts`. `npm run validate` reports 0 errors.
- [ ] **Step 8:** Commit `feat(data): import births by town, 2009-2024`.

### Task 2: Units and inputs

**Files:** Create `tools/src/projection/units.ts`, `inputs.ts`, `units.test.ts`, `inputs.test.ts`.

**Interfaces — Produces:**
```ts
export const UNIT_ALIASES: Readonly<Record<string, string>>;          // 'essex-junction' -> 'essex', ... (12 entries, from probe.py)
export function unitOf(townSlug: string): string;                      // accepts 'town/x' or 'x'
export type Grade = -2 | -1 | 0 | 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9 | 10 | 11 | 12;   // -2, -1 = ages 3, 4; 0 = K
export interface GradeGroup { grades: readonly Grade[]; count: number }
export interface ProjectionInputs {
  births(unit: string | null, year: number, birthCase: number): number;  // null = statewide
  county: ReadonlyMap<string, string>;
  stateGrades: ReadonlyMap<number, readonly number[]>;                    // SY -> K..12
  stateGradesClean: ReadonlyMap<number, readonly number[]>;               // SY2017-2019 without the doubled schools
  doubledSchools: readonly string[];
  townYears: ReadonlyMap<string, ReadonlyMap<number, readonly GradeGroup[]>>;  // unit -> SY -> groups; withheld years absent
  calculators: ReadonlyMap<2026 | 2028, ReadonlyMap<string, readonly GradeGroup[]>>;
  notProjected: readonly { town: string; reason: string }[];
}
export function loadProjectionInputs(): ProjectionInputs;
```

- [ ] **Step 1: Failing tests on the real files.**

```ts
expect(inputs.doubledSchools).toEqual(['PS033','PS056','PS091','PS181','PS232','PS233','PS258','PS305','PS331','PS357']);
expect(sum(inputs.stateGrades.get(2026)!)).toBe(68199);
expect(inputs.calculators.get(2028)!.size).toBe(248);
expect(totalOf(inputs.calculators.get(2028)!)).toBeCloseTo(79076.4, 1);
expect(totalOf(inputs.calculators.get(2026)!)).toBeCloseTo(82460.3, 1);
expect(inputs.births(null, 2027, 1)).toBeCloseTo((5312 + 5062 + 5023) / 3, 6);
expect(inputs.births(null, 2027, 0.9)).toBeCloseTo(0.9 * (5312 + 5062 + 5023) / 3, 6);
expect(inputs.births(null, 2007, 1)).toBe(6109);                        // before the first year: the first year
expect(unitOf('town/essex-junction')).toBe('essex');
expect(inputs.notProjected.map((x) => x.town)).toContain('town/ferdinand');
```

- [ ] **Step 2:** They fail.
- [ ] **Step 3: Implement.** Reuse `parseCsv` and `FALL_COLLECTION` from `tools/src/small-sparse/enrollment.ts`. A school is doubled in SY2018 when its K-12 count is more than 1.6 times both its SY2017 and SY2019 counts. FY2026 K-5 is `lt_adm` less the other three bands. A town with no matching birth name or county goes to `notProjected`; if it has 30 or more students, throw instead.
- [ ] **Step 4:** Tests pass. **Step 5:** Commit `feat(projection): units and inputs`.

### Task 3: The method

**Files:** Create `tools/src/projection/method.ts`, `method.test.ts`.

**Interfaces — Consumes:** Task 2. **Produces:**
```ts
export type Method = 'share' | 'average';
export const SHIPPED_METHOD: Method = 'average';   // owner decision 2026-12-26, overriding the gate's one failure
export interface UnitProjection { aged: number; share: number; average: number }
export function gradeRatios(inputs: ProjectionInputs, lastSchoolYear: number, window?: number): ReadonlyMap<number, number>;
export function project(inputs: ProjectionInputs, o: {
  start: ReadonlyMap<string, readonly GradeGroup[]>; startYear: number; lastSchoolYear: number;
  targets: readonly number[]; birthCase?: number; basis: 'fiscal' | 'school';
}): ReadonlyMap<number, ReadonlyMap<string, UnitProjection>>;
```

- [ ] **Step 1: Failing tests.**

```ts
const r = gradeRatios(inputs, 2026);
expect(r.get(1)).toBeCloseTo(1.0076, 4); expect(r.get(7)).toBeCloseTo(0.9791, 4); expect(r.get(9)).toBe(1); expect(r.get(12)).toBeCloseTo(0.9237, 4);
// FY2028 start, statewide total by birth case (the same under either method)
expect(stateTotal(1.0)).toEqual({ 2029: 77451.3, 2030: 75912.6, 2031: 74501.3, 2032: 73158.6, 2033: 72188.5, 2034: 71351.0 });
expect(stateTotal(0.9)[2034]).toBe(69592.3); expect(stateTotal(1.1)[2034]).toBe(73109.6);
// one town at FY2034: [share, average]
expect(at('burlington')).toEqual([3032.13, 3029.32]); expect(at('stowe')).toEqual([642.48, 622.40]);
expect(at('essex')).toEqual([2911.86, 2890.94]);      expect(at('bennington')).toEqual([1542.64, 1598.18]);
expect(at('addison')).toEqual([137.28, 141.48]);
```
Also: every output is finite and at least 0 (Granby and Buels Gore named); share totals and aged totals match in every county; a synthetic unit with zero births and 5 students stays finite.

- [ ] **Step 2:** They fail.
- [ ] **Step 3: Implement**, porting `project()` in `docs/town-projections/method.py` exactly, including `SHRINK = 30` and the `0.15 * SHRINK * survival / 9` smoothing term. `basis: 'fiscal'` averages the birth cohorts of school years N-2 and N-1; `'school'` uses the one year. Name each constant and say in a comment what it does.
- [ ] **Step 4:** Tests pass. **Step 5:** Commit `feat(projection): age towns forward from births`.

### Task 4: Backtest, ranges and gate

**Files:** Create `tools/src/projection/backtest.ts`, `backtest.test.ts`.

**Interfaces — Produces:**
```ts
export interface Window { basis: 'school' | 'fiscal'; from: number; to: number; units: number; median: { none: number; share: number; aged: number; average: number } } // percent
export function runBacktest(inputs: ProjectionInputs): Window[];           // 6 school-year windows, then 19 fiscal
export interface GateResult { pass: boolean; failures: string[] }
export function gate(windows: readonly Window[], method: Method): GateResult; // school windows only, the approved rule
export const SIZE_CLASSES = [{ label: 'under 100', below: 100 }, { label: '100 to 299', below: 300 }, { label: '300 to 999', below: 1000 }, { label: '1,000 or more', below: Infinity }] as const;
export function rangeTable(inputs: ProjectionInputs, method: Method): number[][];  // [class][horizon 1..6], fractions
```

- [ ] **Step 1: Failing tests.** Pin the six school-year windows to two decimals:

| Window | None | Share | Aged | Average |
|---|---|---|---|---|
| SY21→23 | 6.04 | 4.62 | 5.11 | 5.07 |
| SY23→26 | 6.22 | 4.01 | 3.83 | 3.93 |
| SY19→23 | 7.00 | 6.26 | 6.46 | 6.19 |
| SY21→26 | 9.03 | 5.70 | 5.89 | 5.38 |
| SY20→26 | 9.58 | 5.67 | 6.63 | 5.89 |
| SY19→26 | 10.89 | 7.08 | 7.40 | 5.66 |

```ts
expect(gate(w, 'share')).toEqual({ pass: true, failures: [] });
expect(gate(w, 'average').failures).toEqual(['SY2020 to SY2026: average 5.89 is above share 5.67']);
expect(prekHeldShare(inputs)).toBeCloseTo(14.30, 2);  // SY24→26; "no change" is 16.15
```
Range table in percent, horizons 1-6 (raw cells; thin cells are then filled by the rule under Refinements):

| Class | Share | Average |
|---|---|---|
| under 100 | 9.1, 14.3, 19.7, then filled | 8.7, 13.6, 19.7, then filled |
| 100-299 | 5.0, 9.1, 11.1, 13.9, 15.1, 16.5 | 4.8, 8.3, 10.4, 12.2, 14.2, 14.9 |
| 300-999 | 2.7, 4.7, 5.9, 7.1, 7.8, 8.4 | 2.7, 4.6, 5.5, 6.4, 7.1, 7.2 |
| 1,000+ | 1.9, 3.1, 4.0, 4.7, 5.7, 6.0 | 1.9, 3.0, 3.8, 4.7, 4.9, 5.3 |

Filled cells, under 100, horizons 4-6: average 25.6, 31.5, 31.5; share 24.7, 27.3, 29.3. Each row must never shrink as the horizon grows.

- [ ] **Step 2:** They fail.
- [ ] **Step 3: Implement**, porting `gate.py` and the backtest half of `method.py`. The 80th percentile is `sorted[floor(0.8 * n)]`. Towns and supervisory-union sums share one pool per class.
- [ ] **Step 4:** Tests pass. **Step 5:** Commit `feat(projection): backtest, ranges and the ship gate`.

### Task 5: The committed output

**Files:** Create `tools/src/cli/town-projections.ts`, `schemas/town-projections-1.0.schema.json`, `tools/src/projection/output.test.ts`, `derived/town-projections/*`. Modify `schemas.ts`, `validate.ts:343-351`, `package.json` (`project:towns`).

**Interfaces — Produces** `derived/town-projections/vt-town-projections.yaml`:
```ts
{ schema_version: '1.0', algorithm: 'projection/town-students', algorithm_version: '1.0.0', method: Method,
  start: { fiscal_year: 2028, status: 'preliminary', data_as_of: '2026-12-18' }, compared_with_fiscal_year: 2026,
  years: [2029, 2030, 2031, 2032, 2033, 2034],
  units: { unit: string; towns: string[]; county: string; fy2026: number; fy2028: number;
           growth: Record<year, { mid: number; low_births: number; high_births: number }> }[],  // projected / fy2026, 4 decimals
  ranges: { label: string; below: number | null; by_years_ahead: number[] }[],
  backtest: Window[], gate: GateResult, not_projected: { town: string; reason: string }[] }
```

- [ ] **Step 1: Failing test:** 248 units; every town in the FY2026 calculator is in exactly one unit or in `not_projected`; `low_births <= mid <= high_births`; Burlington's 2034 `mid` is 0.8792 (share) or 0.8784 (average).
- [ ] **Step 2:** It fails.
- [ ] **Step 3: Implement the CLI.** Provenance is `kind: derived`, modelled on `school-municipality.ts`, with sha256 pins for every input file. The run exits 1 and writes nothing if the gate's failures are not exactly `ACCEPTED_GATE_FAILURES` (one entry, the SY2020 to SY2026 window the owner accepted), so a new failure stops it.
- [ ] **Step 4:** In `validate.ts`, pick the schema by directory: `derived/town-projections/` uses `town-projections`, everything else keeps `derived-municipality`.
- [ ] **Step 5:** `npm run project:towns` twice gives an identical data file. `npm run validate` reports 0 errors.
- [ ] **Step 6:** Commit `feat(projection): commit town projections through FY2034`.

### Task 6: Method doc, cleanup, full checks

- [ ] **Step 1:** Write `docs/town-projections/README.md`: sources, the method in order, every constant, the backtest tables, known limits, how to rerun when AOE certifies FY2028 or the Health Department posts 2025 births.
- [ ] **Step 2:** Delete `probe.py`, `bands.py`, `twoyear.py`, `method.py` and `gate.py`. Point the design's "Figures come from" line at the README and `npm run project:towns`.
- [ ] **Step 3:** Run validate, typecheck and the full `npx vitest run`. Record counts against the baseline taken before Task 1.
- [ ] **Step 4:** Build the site here and at the branch base. Pages must match except timestamps and `/changelog/`.
- [ ] **Step 5:** Commit `docs: town projection method`. Do not push until the owner says so.
