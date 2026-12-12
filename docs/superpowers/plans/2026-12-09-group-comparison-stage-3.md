# Group Comparison Page, Stage 3 (State Test Results) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Show, on each of the 18 compare pages, the share of pupils who met the state's goal in reading and writing and in math: by district for 2025-26, and by supervisory union for 2025-26 and 2023-24.

**Architecture:** A one-time extractor turns each large state file into a small CSV and records the download's address, size and hash in `warehouse/aoe-assessment/sources.json`; the full file is not kept. A reader turns an extract into pupil counts (exact for 2026, a narrow low-to-high for 2024, whose percents are given to two places). `assessment-rows.ts` builds six rows with the helpers stage 2 added.

**Tech Stack:** TypeScript (tsx), vitest, the repo's `read-excel-file` adapter (`tools/src/aoe/adm/xlsx.ts`), system `unzip`. No new dependencies.

**Spec:** `docs/superpowers/specs/2026-12-08-group-comparison-page-design.md`, section "Stage 3 decisions: state test results (2026-12-09)". Read `AGENT.md` first.

**Needs stage 2 to be merged into the branch first** (`docs/superpowers/plans/2026-12-09-group-comparison-stage-2.md`). This plan uses its `MeasureContext`, `GroupUnion`, `unionsOfGroup`, the `percent` unit, the `year` and `school_year` row fields, the `shown_in_union` state and the `whole_union` / `union_in_other_groups` notes. If a name differs in the code, use the code's name and say so in the report.

## Scope

In: English language arts and math, all students, "Total Proficient and Above", grades 3 to 9 added together from counts. File years 2026 and 2024.

Out: science; the other score bands; the 25 student groups; the alternate assessment; 2022-23 and 2024-25; district figures for 2023-24 (a district built from several schools would be a wider range than a union's; all 1,300 school percents do match a whole count).

## Global Constraints

- Stage 1 and stage 2 Global Constraints still hold: 5th-grade public text; `*.vermont.gov` only through `npm run vt:fetch`; no score, rank or averaged ratio; no double counting; never "verified"; no blank without a reason; do not touch `model/`.
- A rate is built from counts. Grades are added as counts, never by averaging grade percents.
- A hidden figure is never worked back out.
- 2018-19 is not used: the test changed in 2023. The earlier year is file year 2024, and `pickEarlierYear([2024, 2026], 'full_year', 2026)` returns it with basis `after_pandemic`.
- The full state files are never committed. Only the extract and `sources.json` are.
- Downloads this plan's numbers come from. If a fresh download has a different hash, stop and report.
  - 2026: `https://data.vermont.gov/api/views/5z63-tfni/rows.csv?accessType=DOWNLOAD`, 98,264,493 bytes, sha256 `263406663117134162324e7007968cef6472facce3e7687589147fe6abfbd60c`
  - 2024: `https://education.vermont.gov/sites/aoe/files/documents/Assessment%202024.zip`, 20,280,442 bytes, sha256 `57ba53f7d7b8b790aac6ebecf643841526e8e4728bd6e79033a520b71b6f82da`; inner file `Assessment 2024/Math_ELA_General_Assessment_2024.xlsx`
- Work on branch `site/group-compare` in `/workspace/scratch/wt-group-compare`. Commit; do not push.
- Checks at the end: `npm run validate`, `npm run typecheck`, `npx vitest run`, `npm run build:data`, `cd site && npm run build && npm run check`.

## Review Focus

1. A state file whose column names are a fourth spelling (three exist already): the extractor must stop and list the header it found, not write an empty extract. Test in Task 1.
2. A percent that no whole number of pupils could produce, given the number tested: the reader must stop for a union figure, since the page would otherwise show a rate built on a guess. Test in Task 3.
3. A school that publishes the percent but hides the number tested, or the reverse: the grade is withheld, never completed. Test in Task 3.
4. Two schools in one supervisory union carrying different union figures for the same test (a school that changed unions): the union cell must say "Not published" with a reason, not pick one. Test in Task 4.
5. A district whose schools teach only some of grades 3 to 9: its figure covers only the grades it teaches, and the page must say so beside the row. Test in Task 5.

## File Structure

| File | Responsibility |
|---|---|
| `tools/src/compare/assessment-extract.ts` (create) | Pure: rows of any of the three layouts in, extract rows out. |
| `tools/src/cli/assessment-extract.ts` (create) | Hash the download, unzip if needed, write the extract and `sources.json`. |
| `warehouse/aoe-assessment/{2026,2024}-all-students-ela-math.csv`, `sources.json` (create) | The extracts and where they came from. |
| `tools/src/compare/assessment-read.ts` (create) | Extract in, pupil counts (or bounds) out. |
| `tools/src/compare/assessment-rows.ts` (create) | Build the six rows. |
| `registry/compare-rows.yaml`, `registry/compare-suppression.yaml`, `tools/src/compare/{types,rows,build,csv}.ts`, `tools/src/cli/build-data.ts`, `tools/src/paths.ts`, `package.json` (modify) | Wire it in. |
| `site/src/lib/compare.ts`, `site/src/pages/groupings/[number]/compare.astro`, `site/src/pages/admin/compare-coverage.astro` (modify) | Wording and display. |

---

### Task 1: The extractor and the two extracts

**Files:**
- Create: `tools/src/compare/assessment-extract.ts`, `tools/src/cli/assessment-extract.ts`, `warehouse/aoe-assessment/2026-all-students-ela-math.csv`, `warehouse/aoe-assessment/2024-all-students-ela-math.csv`, `warehouse/aoe-assessment/sources.json`, `warehouse/aoe-assessment/README.md`
- Modify: `package.json` (script), `tools/src/paths.ts` (`assessmentDir`)
- Test: `tools/src/compare/assessment-extract.test.ts`

**Interfaces:**

```ts
export const EXTRACT_HEADER = ['school_year', 'school_id', 'school_name', 'test', 'indicator', 'school_value', 'union_value'] as const;
export const EXTRACTOR_VERSION = 1;
/** `rows[0]` is the header. Returns the extract's lines, header first, each ending "\n" when joined. */
export function extractRows(rows: readonly (readonly (string | number | null)[])[]): string[][];
export interface AssessmentSource {
  readonly file_year: number; readonly source_url: string; readonly document_page: string;
  readonly retrieved_date: string; readonly retrieved_by: string;
  readonly download: { readonly name: string; readonly bytes: number; readonly sha256: string };
  readonly inner: { readonly name: string; readonly sha256: string } | null;   // the xlsx inside a zip
  readonly extract: { readonly file: string; readonly rows: number; readonly sha256: string };
  readonly extractor_version: number;
}
// sources.json: { "schema_version": "1.0", "files": AssessmentSource[] }, sorted by file_year
```

Rules for `extractRows`. Columns are found by name; three layouts are accepted and any other header throws, printing the header:

| Extract column | 2026 CSV | 2023-2024 xlsx | 2025 CSV |
|---|---|---|---|
| school_year | `SchoolYear` | `SchoolYear` | `SchoolYear` |
| school_id | `School Identifier` | `SchoolIdentifier` | `SchoolIdentifier` |
| school_name | `Organization Name` | `OrgName` | `OrgName` |
| test | `Test Name` | `TestName` | `TestName` |
| indicator | `Indicator Label` | `IndicatorLabel` | `IndicatorLabel` |
| (filter) | `Assessment Label` | `AssessLabel` | `AssessLabel` |
| school_value | `School Value` | `SchoolValue` | `Value_W` |
| union_value | `Supervisory Union Value` | `SupervisoryUnionValue` | `Value_W_SUSD` |

Keep a row when its assessment label is `All Students`, its test starts with `English Language Arts ` or `Math `, its indicator is `Total Proficient and Above` or `Number of Students Tested`, and its school id matches `/^P[SI]\d+$/`. Copy values as text, unchanged (numbers from xlsx are written with `String()`). Sort by school_id, then test, then indicator. Quote a field only when it holds a comma or a quote.

The CLI: `npm run compare:assessment-extract -- --year <fileYear> --file <path> --url <source_url> --page <document_page>`. It hashes the file; if `sources.json` already has that year with a different download hash it stops. For a `.zip` it runs `unzip` into a temp folder and reads `Assessment <year>/Math_ELA_General_Assessment_<year>.xlsx` with `readSheetRows`; for a `.csv` it reads with `parseCsv`. It writes the extract and upserts the year's entry in `sources.json`. Add the script as `"compare:assessment-extract": "node --stack-size=50000 --import tsx tools/src/cli/assessment-extract.ts"`: without the larger stack the spreadsheet library sometimes fails with `Maximum call stack size exceeded` on these 645,000-row sheets. Reading the 2024 sheet takes about 22 seconds and 1.4 GB of memory.

- [ ] **Step 1: Write the failing tests**

```ts
it('accepts each of the three layouts and writes the same seven columns');
it('stops on an unknown header and prints it', () =>                       // Review Focus 1
  expect(() => extractRows([['SY', 'ORG_ID', 'Test_Name'], ['2027', 'PS001', 'Math Grade 03']])).toThrow(/SY, ORG_ID, Test_Name/));
it('keeps only all-students English and math rows for the two indicators, and only PS/PI ids (not VT001, SU…, or "null")');
it('copies *** and numbers as text and sorts by school, test, indicator');
it('quotes a school name that holds a comma');
it('the committed extracts match sources.json', () => {
  // for each entry: sha256 of the extract file equals extract.sha256; line count - 1 equals extract.rows
  // 2026: 4084 rows, 276 schools.  2024: 4284 rows, 284 schools.
  // download hashes and byte counts equal the ones in this plan's Global Constraints
});
```

- [ ] **Step 2: Run** `npx vitest run tools/src/compare/assessment-extract.test.ts` — expected: FAIL.
- [ ] **Step 3: Implement** `extractRows` and the CLI.
- [ ] **Step 4: Download and extract.** Save the downloads outside the repo.

```bash
npm run vt:fetch -- "https://data.vermont.gov/api/views/5z63-tfni/rows.csv?accessType=DOWNLOAD" --out /workspace/scratch/assessment/2026
npm run vt:fetch -- "https://education.vermont.gov/sites/aoe/files/documents/Assessment%202024.zip" --out /workspace/scratch/assessment/2024
npm run compare:assessment-extract -- --year 2026 --file /workspace/scratch/assessment/2026/rows.csv \
  --url "https://data.vermont.gov/api/views/5z63-tfni/rows.csv?accessType=DOWNLOAD" \
  --page "https://education.vermont.gov/accountability-data/vermont-education-dashboard/ved-assessment"
npm run compare:assessment-extract -- --year 2024 --file /workspace/scratch/assessment/2024/Assessment_2024.zip \
  --url "https://education.vermont.gov/sites/aoe/files/documents/Assessment%202024.zip" \
  --page "https://education.vermont.gov/document/vermont-education-dashboard-2024-dataset-assessment"
```

Expected: each `vt:fetch` prints the hash and size from Global Constraints; the extractor prints 4084 and 4284 rows. Run the 2026 extract a second time and confirm `git diff` is empty (the extract is repeatable).

- [ ] **Step 5: Write `warehouse/aoe-assessment/README.md`:** what the folder holds, that the full files are not kept by the owner's decision of 2026-12-09, the filter, and the command to rebuild and check an extract.
- [ ] **Step 6: Add two entries to `registry/compare-suppression.yaml`** (same keys as stage 2's): for both, `stated_rule: null`, `marker: "***"`, `supports_a_range: false`; `intake` is the extract's path. `stated_words` for both is `null`. In `observed.published_counts` write, for 2026, `the smallest published number tested is 11; percent times number tested is a whole number in every published cell`, and for 2024, `percents are given to two decimal places; every union percent matches at least one whole count; all 1,300 school percents match at least one whole count (checked 2026-12-09; the percents are cut off or rounded)`.
- [ ] **Step 7: Run** `npx vitest run tools/src/compare/assessment-extract.test.ts && npm run validate` — expected: PASS. If `validate` objects to a `.csv` or `.json` in `warehouse/`, stop and report its message; do not move the files to quiet it.
- [ ] **Step 8: Commit** `feat(compare): state test extracts for 2026 and 2024, with the downloads' hashes`.

---

### Task 2: Row definitions and types

**Files:**
- Modify: `registry/compare-rows.yaml`, `tools/src/compare/types.ts`, `tools/src/compare/rows.ts`
- Test: `tools/src/compare/rows.test.ts`

**Interfaces:**

```ts
export type RowSource = /* earlier values */ | 'assessment' | 'assessment_union';
export type Subject = 'ela' | 'math';
export interface CompareRowDef { /* earlier fields */ readonly subject: Subject | null }   // required for the two new sources
export type CellNote = /* earlier values */ | 'rounded_in_source';
export type ReasonCode = /* earlier values */ | 'union_values_disagree';
```

- [ ] **Step 1: Edit `registry/compare-rows.yaml`.** Delete the row `assessment`. In its place add (public text):

```yaml
  - { id: ela_goal,                heading: doing, label: "Met the state's goal in reading and writing", source: assessment, subject: ela, year: latest, timing: full_year, unit: percent, dataset: "Assessment" }
  - { id: ela_goal_union,          heading: doing, label: "Met the state's goal in reading and writing, by supervisory union", source: assessment_union, subject: ela, year: latest, timing: full_year, unit: percent, dataset: "Assessment" }
  - { id: ela_goal_union_earlier,  heading: doing, label: "Same measure", source: assessment_union, subject: ela, year: earlier, timing: full_year, unit: percent, dataset: "Assessment" }
  - { id: math_goal,               heading: doing, label: "Met the state's goal in math", source: assessment, subject: math, year: latest, timing: full_year, unit: percent, dataset: "Assessment" }
  - { id: math_goal_union,         heading: doing, label: "Met the state's goal in math, by supervisory union", source: assessment_union, subject: math, year: latest, timing: full_year, unit: percent, dataset: "Assessment" }
  - { id: math_goal_union_earlier, heading: doing, label: "Same measure", source: assessment_union, subject: math, year: earlier, timing: full_year, unit: percent, dataset: "Assessment" }
```

- [ ] **Step 2: Write the failing tests:** the real file has 26 rows (was 21); an `assessment` or `assessment_union` row with no `subject`, no `year` or no `timing` throws (`/subject/`, `/year/`, `/timing/`); `subject` on any other source throws; `source: assessment` with `year: earlier` throws (`/district.*earlier|earlier/`), since district figures exist only for the latest year.
- [ ] **Step 3: Run** `npx vitest run tools/src/compare/rows.test.ts` — expected: FAIL.
- [ ] **Step 4: Implement.** Add a `not built yet` case in `build.ts` for the two sources, as stage 2 did; mark only the real-data tests it breaks as `it.todo('stage 3, Task 4')`.
- [ ] **Step 5: Run** `npx vitest run tools/src/compare && npm run typecheck` — expected: PASS.
- [ ] **Step 6: Commit** `feat(compare): row definitions for state test results`.

---

### Task 3: Read an extract into counts

**Files:**
- Create: `tools/src/compare/assessment-read.ts`
- Test: `tools/src/compare/assessment-read.test.ts`

**Interfaces:**

```ts
/** Pupils at or above the line, and pupils tested. `low === high` when the count is exact. All null when withheld. */
export interface GoalCount { readonly low: number | null; readonly high: number | null; readonly tested: number | null }
export interface AssessmentRead {
  readonly file_year: number;
  readonly exact: boolean;                                   // every published school count is exact
  /** `${subject}|${schoolId}` -> test name -> counts, for the school and for the union figure on its rows. */
  readonly schools: ReadonlyMap<string, { readonly name: string; readonly grades: ReadonlyMap<string, GoalCount>; readonly union_grades: ReadonlyMap<string, GoalCount> }>;
  readonly school_figures_usable: boolean;                   // false when any school percent matches no whole count
}
export type PercentMode = 'exact' | 'two_places';
export function countBounds(percent: string, tested: number, mode: PercentMode): { low: number; high: number } | null;
export function readAssessmentExtract(csvText: string): AssessmentRead;
```

Rules.
- The mode belongs to the whole file, not to one figure (an exact file writes one half as `0.5`, and a two-place file can land on a whole number by chance). A file is `exact` when, for every published school and union figure, percent × tested is within 0.01 of a whole number; otherwise it is `two_places`. `AssessmentRead.exact` reports which.
- `countBounds` in `exact` mode: `k = Math.round(percent × tested)`, or `null` if the product is more than 0.01 from a whole number. In `two_places` mode: the whole numbers `k` from 0 to `tested` for which `k / tested`, cut off **or** rounded (halves up) to two decimal places, equals `percent`; it returns the smallest and largest, or `null` when there is none.
- A grade is withheld (`low`, `high`, `tested` all `null`) when either the percent or the number tested is `***`. Any other non-numeric text throws.
- A **union** figure with no matching count throws, naming the school, test and values. A **school** figure with no matching count sets `school_figures_usable` to `false` and leaves that grade's `low`/`high` `null` with `tested` kept; it does not throw.
- `subject` is `ela` for tests starting `English Language Arts `, `math` for `Math `.
- The file must hold exactly one school year; otherwise throw.

- [ ] **Step 1: Write the failing tests**

```ts
it('countBounds, exact mode', () => {
  expect(countBounds('0.366666666666667', 150, 'exact')).toEqual({ low: 55, high: 55 });
  expect(countBounds('0.5', 250, 'exact')).toEqual({ low: 125, high: 125 });
  expect(countBounds('0.5', 7, 'exact')).toBeNull();
});
it('countBounds, two_places mode: every count that cuts off or rounds to the percent', () => {
  expect(countBounds('0.37', 29, 'two_places')).toEqual({ low: 11, high: 11 });      // 11/29 = 0.3793 cuts off to 0.37
  expect(countBounds('0.4', 1235, 'two_places')).toEqual({ low: 488, high: 506 });   // rounds from 0.395, cuts off below 0.41
  expect(countBounds('0.37', 200, 'two_places')).toEqual({ low: 73, high: 75 });     // 73/200 = 0.365 rounds up; not 74 alone
});
it('a grade with a hidden percent or a hidden number tested is withheld on all three fields');   // Review Focus 3
it('a union figure that matches no whole count stops the read, naming the school and test');     // Review Focus 2
it('a school figure that matches no whole count marks school figures unusable and does not stop');
it('stops on two school years in one file, and on text that is neither a number nor ***');
it('the 2026 extract', () => {
  const r = readAssessmentExtract(read('2026-all-students-ela-math.csv'));
  expect(r.file_year).toBe(2026); expect(r.exact).toBe(true); expect(r.school_figures_usable).toBe(true);
  expect(new Set([...r.schools.keys()].map((k) => k.split('|')[1]))).toHaveLength(276);
});
it('the 2024 extract', () => {
  const r = readAssessmentExtract(read('2024-all-students-ela-math.csv'));
  expect(r.file_year).toBe(2024); expect(r.exact).toBe(false); expect(r.school_figures_usable).toBe(true);   // corrected 2026-12-09: all 1,300 school percents match a whole count
  expect(new Set([...r.schools.keys()].map((k) => k.split('|')[1]))).toHaveLength(284);
});
```

- [ ] **Step 2: Run** `npx vitest run tools/src/compare/assessment-read.test.ts` — expected: FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** the same command — expected: PASS.
- [ ] **Step 5: Commit** `feat(compare): read state test extracts into pupil counts`.

---

### Task 4: Build the six rows

**Files:**
- Create: `tools/src/compare/assessment-rows.ts`
- Modify: `tools/src/compare/build.ts`, `tools/src/compare/types.ts` (`CompareInputs`), `tools/src/compare/csv.ts`, `tools/src/cli/build-data.ts`
- Test: `tools/src/compare/assessment-rows.test.ts`; extend `build.test.ts`, `csv.test.ts`

**Interfaces:**

```ts
// types.ts
export interface CompareInputs { /* earlier fields */
  readonly assessments: readonly { readonly read: AssessmentRead; readonly source: SourceRef }[];   // one per file year
}
// assessment-rows.ts
export function assessmentRow(def: CompareRowDef, ctx: MeasureContext, reads: CompareInputs['assessments']): CompareRow;
export function assessmentUnionRow(def: CompareRowDef, ctx: MeasureContext, reads: CompareInputs['assessments']): CompareRow;
```

Rules.

*Year.* `latest` is the largest `file_year` in `reads`; `earlier` is `pickEarlierYear(years, 'full_year', latest)`. The row's `source` is that year's `SourceRef`, whose `file` is the extract's path and whose `sha256` is the **download's** hash from `sources.json`, with label `Vermont Education Dashboard: Assessment <file year> (Agency of Education); full file <download name>, sha256 <first 12 characters>…`.

*`assessmentRow` (by district, latest year only).* Place that year's schools with `rollupYear` (count 1 each; a school's union for placement is its registry `supervisory_union`). A school is withheld when any of its grades for the subject is withheld. Member cell: no school → `no_school`; any school withheld → `withheld` with `withheld_schools` and `schools`; else `value` = Σ counts ÷ Σ tested over every grade of every school. Each `SchoolRef` carries `count` = pupils tested (0 when withheld), `rate` and `rate_state`. Joint schools are `shared` cells. Group cell: `hidden` for one member; `cannot_be_totaled` / `part_withheld` if any school in the group is withheld; else the quotient over the group's distinct schools. If the read has `school_figures_usable: false`, throw: district rows must come from an exact year.

*`assessmentUnionRow`.* One `shared` entry per `GroupUnion`, with `whole_union` and `union_in_other_groups` as in stage 2. The union's figure for a test is the `union_grades` value on its schools' rows, taken over every school in the extract whose registry union is that union (not only the group's schools). If two schools give different figures for one test, the cell is `not_published` with reason `union_values_disagree`. If any test is withheld, the cell is `withheld`. Otherwise sum `low`, `high` and `tested` over the tests: when `low === high` the cell is `value`; when they differ it is `range` with `low` and `high` as rates and note `rounded_in_source`. Every member's own cell is `shown_in_union`; `schools` is `[]`. A union with no rows that year is `not_published`. Group cell: `hidden` for one member; `not_totaled` / `union_outside_group` if any union has `other_groups`; `cannot_be_totaled` / `part_withheld` if any union is not a value or range; else the sums over the group's unions, as a `value` or a `range`.

- [ ] **Step 1: Write the failing unit tests** on a fixture, one `it` per sentence above, plus:

```ts
it('grades are added as counts: 10 of 100 and 90 of 100 pupils give 50%, and 10 of 100 and 9 of 10 give 19 of 110');
it('two schools in one union with different union figures for a test give not_published / union_values_disagree');   // Review Focus 4
it('a union range is the sum of the low counts and the sum of the high counts over the sum tested');
```

- [ ] **Step 2: Write the failing real-data tests** in `build.test.ts` (restore the Task 2 `it.todo`s):

```ts
it('18 groups, 26 rows each');
it('ela_goal 2025-26: 58 member cells are value, 42 withheld, 16 no_school; group cells: 2 value, 15 cannot_be_totaled, 1 hidden');
it('ela_goal 2025-26: Addison Northwest 229/425; Stowe 299/376; Addison Central withheld for 3 of 8 schools; group 18 is 1907/3151; the Jay/Westfield shared cell is withheld');
it('math_goal 2025-26: Addison Northwest 189/427; Stowe 254/377; group 18 is 1544/3146');
it('ela_goal_union 2025-26: 48 of 50 unions have a figure, 2 are withheld; Addison Northwest 231/427; North Country 474/1209');
it('ela_goal_union 2025-26, group 1: the group cell is 995/1809');      // 497/826 + 231/427 + 267/556
it('math_goal_union 2025-26: Addison Northwest 189/429; North Country 401/1207');
it('ela_goal_union_earlier is 2023-24 with basis after_pandemic: 41 unions have a figure and 9 are withheld; Addison Northwest is the value 223/411; North Country is a range from 491/1235 to 501/1235 with note rounded_in_source');
it('math_goal_union_earlier: 40 with a figure, 10 withheld; Addison Northwest 178/411; North Country 332/1236 to 346/1236');
it('group 14: every group cell on the six rows is hidden');
```

- [ ] **Step 3: Run** `npx vitest run tools/src/compare` — expected: FAIL.
- [ ] **Step 4: Implement `assessment-rows.ts`** and replace the `not built yet` case in `build.ts`. Add a `coverage.datasets` entry `Assessment` (latest 2026, earlier 2024, 276 schools, schools withheld = schools with any English or math grade hidden).
- [ ] **Step 5: Wire `build-data.ts`:** read `warehouse/aoe-assessment/sources.json`, then each extract it lists.
- [ ] **Step 6: CSV.** `REASON_WORDS`: `union_values_disagree` → `schools in this supervisory union carry different union figures in the state's file`. `NOTE_WORDS`: `rounded_in_source` → `the state's file gives this percent to two decimal places`. A `range` line with note `rounded_in_source` writes `range_reason` as `rounded in the state's file`, not `varies by town` (the stage 1 wording stays for the tax row). Test both in `csv.test.ts`.
- [ ] **Step 7: Run** `npx vitest run tools/src/compare && npm run typecheck && npm run build:data` — expected: PASS.
- [ ] **Step 8: Commit** `feat(compare): state test result rows`.

---

### Task 5: Page wording and display

**Files:**
- Modify: `site/src/lib/compare.ts`, `site/src/pages/groupings/[number]/compare.astro`
- Test: `site/src/lib/compare.test.ts`

Exact wording (public text):

| Input | Text |
|---|---|
| `range`, unit percent, 0.39757 to 0.40567 | `39.8% to 40.6%` |
| note `rounded_in_source` | `The state's file rounds this year's numbers, so we show the lowest and highest it could be` |
| `not_published`, `union_values_disagree` | `Not published. The state's file gives this union more than one figure.` |
| `withheld`, district cell, 3 of 8 schools | `Withheld to protect students. The state hides a result for 3 of its 8 schools.` |
| `withheld`, all of several schools | `Withheld to protect students. The state hides a result for all of its schools.` |
| `withheld`, one school | `Withheld to protect students. The state hides a result for its school.` |
| `cannot_be_totaled`, `part_withheld`, 6 of 17 | `Cannot be totaled. The state hides a result for 6 of the 17 schools in this group.` |
| `rowNote`, the two district rows | `Grades 3 to 9, for the grades this district's schools teach. The state calls this "proficient".` |
| `rowNote`, the two union rows for the latest year | `Grades 3 to 9. The state calls this "proficient".` |
| `rowNote`, the two earlier-year rows | `Grades 3 to 9. A supervisory union may have had different schools then.` |
| `rowLabel`, earlier row, 2023-24, `after_pandemic` | `Same measure, 2023-24 (after the pandemic)` |

Stage 2's chronic absence wording ("hides the count for …") stays for chronic absence rows; the wording here is chosen by the row's `dataset`.

- [ ] **Step 1: Write the failing tests:** an `it.each` over the table, including that a district row's note names the grades it covers (Review Focus 5); `orderColumns` on group 12's real rows still keeps every union's members side by side.
- [ ] **Step 2: Run** `npx vitest run site/src/lib/compare.test.ts` — expected: FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Edit `compare.astro`.** Under the "Why some numbers are withheld" paragraph add: `A note on test results: Vermont began a new state test in 2023. Results from before then cannot be set beside these, so the earlier year here is 2023-24.` Each test row's source line names the state's full file and its hash, from the row's `source.label`.
- [ ] **Step 5: Run** `npm run build:data && cd site && npm run build && npm run check && ls dist/groupings/*/compare/index.html | wc -l` — expected: pass, `18`.
- [ ] **Step 6: Read the six rows aloud** on group 12 and group 14, and check group 12 at a phone width. Fix any sentence that sounds like a spec, keeping the table and tests in step.
- [ ] **Step 7: Commit** `feat(site): state test results on the compare pages`.

---

### Task 6: Final checks and handoff

- [ ] **Step 1: Run** `npm run validate && npm run typecheck && npx vitest run && npm run build:data && (cd site && npm run build && npm run check)` — expected: all pass. Record each result; name any command not run.
- [ ] **Step 2: Confirm no full state file is in the commit:** `git diff --stat main...HEAD -- warehouse/aoe-assessment` lists only the two extracts, `sources.json` and `README.md`, and `git ls-files | xargs ls -l | awk '$5 > 5000000'` lists no assessment file.
- [ ] **Step 3: Update `handoff.md`:** what stage 3 added; that the full test files are not kept and how to check an extract; that 42 of 100 district cells are withheld for 2025-26; what is still not loaded (staff, student characteristics, course enrollment, discipline, which need the `vt:fetch --links` work).
- [ ] **Step 4: Commit** `docs: handoff for the compare pages (stage 3)`. Report unpushed commits. Do not push.
