# Group Comparison Page (Stage 1) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Publish `/groupings/<n>/compare/` for each of the 18 merger committees, showing members side by side on pupils, own-school enrollment (latest year and fall 2019), education spending and homestead tax rates, with a CSV download and a coverage report.

**Architecture:** A new `tools/src/compare/` module reads the enrollment CSV, the registry, the committee rosters, the group budgets and the FY2026 tax table, and builds one JSON document (`site/src/generated/group-compare.json`), one coverage JSON and 18 CSV files during `npm run build:data`. Cells carry states and codes only; the Astro page and one site lib turn them into 5th-grade wording. Rows are defined in one YAML file, so a later stage adds a dataset without page code.

**Tech Stack:** TypeScript (tsx), vitest, `yaml`, Astro 7. No new dependencies.

**Spec:** `docs/superpowers/specs/2026-12-08-group-comparison-page-design.md` (approved 2026-12-08). Read it with this plan. Also read `AGENT.md` first.

## Scope

In stage 1: VED enrollment plus the pupil, spending and tax figures the repo already holds (spec Decision 3).

Not in stage 1, each needs its own plan once its file is fetched:
- Any other VED dataset, and with them: building ranges for withheld values (the enrollment file withholds nothing; the cell type and CSV columns for ranges ship now, the range builder does not), supervisory-union spanning cells, the chronic-absence glossary entry, and the `vt:fetch --links` option.
- Capturing the RFP and the AOE memo. Until they are in `intake/`, no page text mentions the state's planned tools.

## Global Constraints

- All public text at a 5th-grade reading level (AGENT.md). The copy in this plan is the starting wording; read each page aloud once before merging.
- Anything from `*.vermont.gov` is fetched only with `npm run vt:fetch -- <url> --out <dir>`. Never a browser, curl or a generic fetch tool. Never weaken TLS verification.
- No score, rank or colour verdict. No averaged ratios. No double counting: a group total sums distinct schools, never columns.
- Nothing that looks official: the page says it is not an AOE or State Board tool.
- No blank without a reason. No figure appears without its source file and year.
- The page never calls a figure "verified". These figures are "sourced".
- The engine (`model/`) is not touched.
- Enrollment: only `DC#06_FALL_ADM_Official` rows; count full-time and part-time kindergarten plus grades 1-12; file year N is school year N-1 to N.
- 2020-21 (file year 2021) is a comparison year only as a labelled last resort.
- Work on branch `site/group-compare` in the worktree `/workspace/scratch/wt-group-compare`. Commit; do not push.
- Checks that must pass at the end: `npm run typecheck`, `npx vitest run`, `npm run build:data`, `cd site && npm run build && npm run check`.

## Review Focus

1. A member line that maps to two registry records (West River, Lamoille North) where only one has a spending figure: the cell must not show half a total. Test in Task 4.
2. A roster slug that is not in the registry (a committee list changes): the build must stop and name the slug, not print an empty column. Test in Task 3.
3. A new file year arrives with a school ID the registry does not know: the build must finish, list the school in the coverage report and mark the cells it could affect. Test in Task 3.
4. A member name with a comma, quote or ampersand in the CSV ("Lamoille North MUSD & Lamoille USD"): a spreadsheet must open it with the columns intact. Test in Task 5.
5. A member town that is missing from the tax table, or has no rate: the tax cell must say so, not show a low-to-high built from the other towns. Test in Task 4.

## File Structure

| File | Responsibility |
|---|---|
| `registry/compare-rows.yaml` (create) | The row definitions: heading, label, source, timing. |
| `registry/joint-districts.yaml` (create) | Joint districts and the roster members that share them. |
| `tools/src/compare/types.ts` (create) | Shared types for the compare document. |
| `tools/src/compare/rows.ts` (create) | Parse and check `compare-rows.yaml`. |
| `tools/src/compare/earlier-year.ts` (create) | Pick the comparison year. |
| `tools/src/compare/enrollment-read.ts` (create) | Strict read of the enrollment CSV, with an audit. |
| `tools/src/compare/rollup.ts` (create) | Attach schools to members per year; group totals; marks. |
| `tools/src/compare/build.ts` (create) | Build the compare document and the coverage document. |
| `tools/src/compare/csv.ts` (create) | One long-format CSV per group. |
| `tools/src/cli/build-data.ts` (modify) | Call the builder; write JSON and CSVs. |
| `tools/src/paths.ts` (modify) | Add `compareRows`, `jointDistricts`. |
| `site/src/lib/compare.ts` (create) | Cell wording, row labels, column order. |
| `site/src/pages/groupings/[number]/compare.astro` (create) | The page. |
| `site/src/pages/groupings/[number].astro` (modify) | Link to the compare page. |
| `site/src/pages/admin/compare-coverage.astro` (create) | The coverage report. |

Tests sit beside each file as `<name>.test.ts`.

---

### Task 1: Row definitions and the comparison year

**Files:**
- Create: `registry/compare-rows.yaml`, `tools/src/compare/types.ts`, `tools/src/compare/rows.ts`, `tools/src/compare/earlier-year.ts`
- Modify: `tools/src/paths.ts` (add `compareRows: join(REPO_ROOT, 'registry', 'compare-rows.yaml')` and `jointDistricts: join(REPO_ROOT, 'registry', 'joint-districts.yaml')`)
- Test: `tools/src/compare/rows.test.ts`, `tools/src/compare/earlier-year.test.ts`

**Interfaces:**
- Produces (in `types.ts`):

```ts
export type HeadingId = 'who' | 'chances' | 'doing' | 'help' | 'staff' | 'money';
export type RowSource =
  | 'pupils_live_here' | 'enrollment_latest' | 'enrollment_earlier'
  | 'education_spending' | 'homestead_rate'
  | 'not_loaded' | 'state_does_not_publish';
export type Timing = 'fall' | 'full_year';
export interface CompareRowDef {
  readonly id: string;
  readonly heading: HeadingId;
  readonly label: string;
  readonly source: RowSource;
  readonly dataset: string | null;      // VED dataset name for not_loaded rows
  readonly timing: Timing | null;       // required for enrollment_* rows
  readonly unit: 'count' | 'dollars' | 'rate';
}
export interface Heading { readonly id: HeadingId; readonly label: string; readonly state_term: string | null }
export type EarlierBasis = 'anchor' | 'earlier' | 'after_pandemic' | 'pandemic_year';
```

- Produces: `parseCompareRows(doc: unknown): { headings: Heading[]; rows: CompareRowDef[] }` in `rows.ts`; `readCompareRows(path: string)` that reads the YAML and calls it.
- Produces: `pickEarlierYear(available: readonly number[], timing: Timing, latest: number): { file_year: number; basis: EarlierBasis } | null` in `earlier-year.ts`.

- [ ] **Step 1: Write `registry/compare-rows.yaml`** with exactly this content (the copy is public text):

```yaml
schema_version: "1.0"
headings:
  - { id: who,     label: "Who goes here",          state_term: null }
  - { id: chances, label: "Chances to learn",       state_term: "Access and opportunity" }
  - { id: doing,   label: "How students are doing", state_term: "Outcomes" }
  - { id: help,    label: "Help for students",      state_term: "Supports" }
  - { id: staff,   label: "Staff",                  state_term: "Resources" }
  - { id: money,   label: "Money",                  state_term: null }
rows:
  - { id: pupils_live_here,   heading: who, label: "Pupils who live here", source: pupils_live_here, unit: count }
  - { id: enrollment_latest,  heading: who, label: "Pupils in its own schools", source: enrollment_latest, timing: fall, unit: count }
  - { id: enrollment_earlier, heading: who, label: "Same count", source: enrollment_earlier, timing: fall, unit: count }
  - { id: advanced_courses,   heading: chances, label: "Pupils in advanced classes", source: not_loaded, dataset: "Course Enrollment", unit: rate }
  - { id: work_based,         heading: chances, label: "Learning on the job", source: state_does_not_publish, unit: rate }
  - { id: extracurricular,    heading: chances, label: "Clubs, sports and other activities", source: state_does_not_publish, unit: rate }
  - { id: chronic_absence,    heading: doing, label: "Missed 10% or more of school days", source: not_loaded, dataset: "Chronic Absenteeism", unit: rate }
  - { id: assessment,         heading: doing, label: "State test results", source: not_loaded, dataset: "Assessment", unit: rate }
  - { id: graduation,         heading: doing, label: "Finished high school on time", source: not_loaded, dataset: "Student Information", unit: rate }
  - { id: discipline,         heading: doing, label: "Sent home or out of class for discipline", source: not_loaded, dataset: "Exclusionary Discipline", unit: rate }
  - { id: student_supports,   heading: help, label: "Pupils who get extra help", source: not_loaded, dataset: "Student Characteristics", unit: rate }
  - { id: mental_health,      heading: help, label: "Help with mental health", source: state_does_not_publish, unit: rate }
  - { id: mtss,               heading: help, label: "A school-wide plan for extra help", source: state_does_not_publish, unit: rate }
  - { id: pupils_per_teacher, heading: staff, label: "Pupils per teacher", source: not_loaded, dataset: "Staff Information", unit: rate }
  - { id: education_spending, heading: money, label: "Education spending", source: education_spending, unit: dollars }
  - { id: homestead_rate,     heading: money, label: "Homestead school tax rate", source: homestead_rate, unit: rate }
```

- [ ] **Step 2: Write the failing tests**

```ts
// rows.test.ts
it('reads the real file: 6 headings, 16 rows, ids unique', () => {
  const { headings, rows } = readCompareRows(PATHS.compareRows);
  expect(headings.map((h) => h.id)).toEqual(['who', 'chances', 'doing', 'help', 'staff', 'money']);
  expect(rows).toHaveLength(16);
  expect(new Set(rows.map((r) => r.id)).size).toBe(16);
});
it('rejects a row with an unknown heading', () => {
  expect(() => parseCompareRows({ headings: [], rows: [{ id: 'x', heading: 'nope', label: 'X', source: 'not_loaded', dataset: 'D', unit: 'rate' }] })).toThrow(/heading/);
});
it('rejects an enrollment row with no timing, a not_loaded row with no dataset, and a duplicate id', () => { /* three expect(...).toThrow, naming /timing/, /dataset/, /duplicate/ */ });
it('rejects an unknown key on a row', () => { /* toThrow(/unknown/) */ });

// earlier-year.test.ts
const all = Array.from({ length: 23 }, (_, i) => 2004 + i); // 2004..2026
it('fall count: fall 2019 is file year 2020', () =>
  expect(pickEarlierYear(all, 'fall', 2026)).toEqual({ file_year: 2020, basis: 'anchor' }));
it('full-year measure: 2018-19 is file year 2019', () =>
  expect(pickEarlierYear(all, 'full_year', 2026)).toEqual({ file_year: 2019, basis: 'anchor' }));
it('anchor missing: nearest earlier year within three years', () =>
  expect(pickEarlierYear([2016, 2018, 2021, 2023, 2026], 'fall', 2026)).toEqual({ file_year: 2018, basis: 'earlier' }));
it('nothing within three years before: nearest year from 2021-22 on', () =>
  expect(pickEarlierYear([2015, 2021, 2023, 2024, 2026], 'fall', 2026)).toEqual({ file_year: 2023, basis: 'after_pandemic' }));
it('2020-21 only as the last resort', () =>
  expect(pickEarlierYear([2021, 2026], 'fall', 2026)).toEqual({ file_year: 2021, basis: 'pandemic_year' }));
it('full-year: 2019-20 is pandemic-affected, used only before 2020-21', () =>
  expect(pickEarlierYear([2020, 2021, 2026], 'full_year', 2026)).toEqual({ file_year: 2020, basis: 'pandemic_year' }));
it('never returns the latest year, and null when there is no other year', () => {
  expect(pickEarlierYear([2022, 2026], 'fall', 2026)).toEqual({ file_year: 2022, basis: 'after_pandemic' });
  expect(pickEarlierYear([2026], 'fall', 2026)).toBeNull();
});
```

- [ ] **Step 3: Run** `npx vitest run tools/src/compare` — expected: FAIL, modules not found.

- [ ] **Step 4: Implement `types.ts`, `rows.ts`, `earlier-year.ts`.** `parseCompareRows` fills `dataset` and `timing` with `null` when absent and throws on anything the tests name. `pickEarlierYear` order: anchor (fall 2020, full_year 2019); then the largest year in `[anchor-3, anchor-1]`; then the smallest year `>= 2022` and `< latest`; then, for `full_year` only, 2020; then 2021; else `null`.

- [ ] **Step 5: Run** `npx vitest run tools/src/compare` — expected: PASS.

- [ ] **Step 6: Commit** `feat(compare): row definitions and comparison-year rule`.

---

### Task 2: Strict read of the enrollment file

**Files:**
- Create: `tools/src/compare/enrollment-read.ts`
- Test: `tools/src/compare/enrollment-read.test.ts`

**Interfaces:**
- Consumes: `parseCsv`, `parseFallEnrollment`, `FALL_COLLECTION`, `type FallEnrollment` from `tools/src/small-sparse/enrollment.ts` (do not change that file).
- Produces:

```ts
export interface EnrollmentRead {
  readonly counts: FallEnrollment;                 // school id -> file year -> K-12 count
  readonly su: ReadonlyMap<string, string>;        // `${schoolId}|${fileYear}` -> Supervisory Union Identifier
  readonly names: ReadonlyMap<string, string>;     // school id -> latest Organization Name
  readonly collections: readonly string[];         // distinct Data Collection Name values, sorted
  readonly skipped_rows: number;                   // fall rows with a bad id, year or count cell
  readonly conflicting_school_years: number;       // school-years whose fall rows disagree
  readonly total_mismatches: number;               // fall rows where K-12 != Total - Preschool - both Adult columns
  readonly years: readonly number[];               // file years with fall rows, ascending
}
export const KNOWN_COLLECTIONS: readonly string[];
export function readFallEnrollment(csvText: string): EnrollmentRead;
export function assertCleanEnrollment(read: EnrollmentRead): void; // throws, naming each non-zero count and each unknown collection
```

`KNOWN_COLLECTIONS` is exactly these 21 names: `DC#06_FALL_ADM_Official`, `DC#04_YearEndCollection_Official`, `Career Technical Education`, `CTE End of Year`, `CTE Fall`, `CTE Spring`, `DC#03_NightlyCollection_Unofficial`, `DC#05_Tuition_Students_Official`, `DC#08_AdditionalDataSources_Unofficial`, `DC#10_R4K_Unofficial`, `December Child Count`, `English Language Learner2018`, `Federal Calculation`, `GenericAssessment`, `Glenn Bouchard`, `Independent Census`, `June Child Count`, `Post Secondary`, `Ready for Kindergarten`, `SmarterBalance`, `State Assigned`.

- [ ] **Step 1: Write the failing tests**

```ts
const HEADER = 'School Year,Supervisory Union Identifier,Supervisory Union Name,School Identifier,Organization Name,Preschool,Kindergarten Full Time,Kindergarten Part Time,First Grade,Second Grade,Third Grade,Fourth Grade,Fifth Grade,Sixth Grade,Seventh Grade,Eighth Grade,Ninth Grade,Tenth Grade,Eleventh Grade,Twelfth Grade,Adult Without Diploma,Adult With Diploma,Total,Non Preschool Total,Data Collection Name';
const row = (year: number, su: string, id: string, k: number, pre: number, coll = 'DC#06_FALL_ADM_Official') =>
  `${year},${su},SU,${id},School ${id},${pre},${k},0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,${k + pre},${k},${coll}`;

it('counts K-12 only and keeps the union id per school-year', () => {
  const r = readFallEnrollment([HEADER, row(2026, 'SU001', 'PS001', 10, 5)].join('\n'));
  expect(r.counts.get('PS001')!.get(2026)).toBe(10);
  expect(r.su.get('PS001|2026')).toBe('SU001');
  expect(r.years).toEqual([2026]);
});
it('an exact duplicate row counts once and is not a conflict', () => {
  const r = readFallEnrollment([HEADER, row(2016, 'SU001', 'PS001', 10, 0), row(2016, 'SU001', 'PS001', 10, 0)].join('\n'));
  expect(r.counts.get('PS001')!.get(2016)).toBe(10);
  expect(r.conflicting_school_years).toBe(0);
});
it('reports disagreeing rows, a bad count cell, a wrong total and an unknown collection, and assertClean throws on each', () => {
  // four small files; expect conflicting_school_years 1, skipped_rows 1, total_mismatches 1, and
  // collections to include 'New Thing'; each assertCleanEnrollment(...) toThrow naming it.
});
it('a missing column throws', () =>
  expect(() => readFallEnrollment('School Year,School Identifier\n2026,PS001')).toThrow(/column/));
it('the real file is clean', () => {
  const r = readFallEnrollment(readFileSync(join(PATHS.intake, 'aoe-enrollment/2026-dashboard/Vermont-Education-Dashboard-Enrollment-2004-2026.csv'), 'utf8'));
  expect(() => assertCleanEnrollment(r)).not.toThrow();
  expect(r.collections).toHaveLength(21);
  expect(r.years[0]).toBe(2004);
  expect(r.years.at(-1)).toBe(2026);
  expect([...r.counts.values()].filter((y) => y.has(2026))).toHaveLength(285);
  expect([...r.counts.values()].filter((y) => y.has(2020))).toHaveLength(292);
  expect([...r.counts.values()].reduce((t, y) => t + (y.get(2026) ?? 0), 0)).toBe(68199);
});
```

- [ ] **Step 2: Run** `npx vitest run tools/src/compare/enrollment-read.test.ts` — expected: FAIL.
- [ ] **Step 3: Implement.** `counts` comes from `parseFallEnrollment`; the audit is a second pass over `parseCsv` rows that applies the same skip and conflict rules and counts them.
- [ ] **Step 4: Run** the same command — expected: PASS.
- [ ] **Step 5: Commit** `feat(compare): strict enrollment read with audit`.

---

### Task 3: Attach schools to members, per year

**Files:**
- Create: `registry/joint-districts.yaml`, `tools/src/compare/rollup.ts`
- Test: `tools/src/compare/rollup.test.ts`

**Interfaces:**
- Consumes: `EnrollmentRead` (Task 2); `RegistryEntity`, `Registry` from `tools/src/registry/types.ts`.
- Produces (add the first three to `types.ts`):

```ts
export interface CompareMember { readonly key: string; readonly name: string; readonly slugs: readonly string[] } // key = slugs[0]
export interface CommitteeForCompare {
  readonly number: number; readonly name: string;
  readonly members: readonly (CompareMember & { readonly adm_as_published: number | null })[];
  readonly tech_centers: readonly string[];      // names as written
}
export interface JointDistrict { readonly operator: string; readonly members: readonly string[]; readonly note: string }

export function readJointDistricts(path: string): JointDistrict[];
export function committeesForCompare(groupingsDoc: unknown, registry: Registry): CommitteeForCompare[]; // [] when the roster is not published; throws on a roster slug not in the registry
export interface SchoolRef { readonly id: string; readonly name: string; readonly count: number }
export interface YearRollup {
  readonly file_year: number;
  readonly byMember: ReadonlyMap<string, readonly SchoolRef[]>;            // member key -> its schools that year
  readonly shared: readonly { readonly group: number; readonly members: readonly string[]; readonly school: SchoolRef }[];
  readonly groupOnly: readonly { readonly group: number; readonly school: SchoolRef; readonly su: string }[]; // no operator, whole union in one group
  readonly unplaced: readonly { readonly school: SchoolRef; readonly su: string | null; readonly why: 'no_operator' | 'not_in_registry' }[];
  readonly outside: readonly { readonly school: SchoolRef; readonly operator: string }[]; // operator on no committee
  readonly marked: ReadonlySet<string>;          // member keys to mark "may leave out closed schools"
  readonly markedGroups: ReadonlySet<number>;    // groups whose total leaves a school out
}
export function rollupYear(fileYear: number, read: EnrollmentRead, registry: Registry, committees: readonly CommitteeForCompare[], joint: readonly JointDistrict[]): YearRollup;
export function groupTotal(r: YearRollup, group: number, committee: CommitteeForCompare): number; // distinct schools: members + shared + groupOnly
```

- [ ] **Step 1: Write `registry/joint-districts.yaml`:**

```yaml
# A joint district is on no committee list, but the districts that share it are.
# Its school is shown once across those members' columns and counted once.
schema_version: "1.0"
joint_districts:
  - operator: sd/jay-westfield-joint-elementary
    members: [town/jay, town/westfield]
    note: "Jay/Westfield Joint Elementary School. Both districts are on committee 12."
```

- [ ] **Step 2: Write the failing tests.** Unit tests use a small hand-built registry and `EnrollmentRead`; the last block is the golden check on real data.

```ts
it('a school counts for its operator in that year even if it is closed today');
it('a member with no row that year has no schools; a member with a row has them');
it('a joint school is shared by its members, is in neither member list, and counts once in the group total');
it('a school with no operator whose union members are all in one group counts in that group only, and marks those members');
it('a school with no operator whose union spans two groups is unplaced, and marks both groups and the union\'s members');
it('a school id not in the registry is unplaced as not_in_registry and marks the members of the union on its row');
it('a school whose operator is on no committee is outside and on no page');
it('committeesForCompare throws naming a roster slug that is not in the registry', () =>
  expect(() => committeesForCompare(docWith('ud/not-a-district'), registry)).toThrow(/ud\/not-a-district/));

describe('real data', () => {
  // registry = readRegistry(); committees = committeesForCompare(parseYaml(PATHS.groupings), registry)
  it('has 18 committees and 116 member columns', ...);
  const y26 = rollupYear(2026, read, registry, committees, joint);
  it('2025-26: group totals', () => {
    expect(groupTotal(y26, 3, c(3))).toBe(1383);
    expect(groupTotal(y26, 12, c(12))).toBe(3124);
    expect(groupTotal(y26, 14, c(14))).toBe(3270);
    expect(committees.reduce((t, k) => t + groupTotal(y26, k.number, k), 0)).toBe(67566);
  });
  it('2025-26: Readsboro and Taconic and Green keep schools that closed on 2026-06-30', () => {
    expect(sum(y26.byMember.get('town/readsboro'))).toBe(29);
    expect(sum(y26.byMember.get('ud/taconic-and-green-regional-63'))).toBe(840);
    expect(y26.byMember.get('town/winhall') ?? []).toEqual([]);
  });
  it('2025-26: West River sums its two records', () =>
    expect(sum(y26.byMember.get('ud/west-river-valley-union-education-district-a-72'))).toBe(405));
  it('2025-26: Jay/Westfield is shared, 67 pupils, group 12', () =>
    expect(y26.shared).toEqual([{ group: 12, members: ['town/jay', 'town/westfield'], school: { id: 'PS374', name: expect.any(String), count: 67 } }]));
  it('2025-26: four schools are outside every committee (633 pupils), none unplaced', ...);
  const y20 = rollupYear(2020, read, registry, committees, joint);
  it('fall 2019: three closed schools count in their group only', () => {
    expect(y20.groupOnly.map((g) => [g.school.id, g.group, g.school.count]).sort()).toEqual([['PS002', 1, 61], ['PS148', 19, 20], ['PS287', 15, 427]]);
    expect(groupTotal(y20, 15, c(15))).toBe(4142);
    expect(sum(y20.byMember.get('town/stowe'))).toBe(336);
    expect(y20.marked.has('town/stowe')).toBe(true);
  });
  it('fall 2019: Black River is unplaced and marks groups 3 and 7', () => {
    expect(y20.unplaced.map((u) => [u.school.id, u.school.count, u.why])).toEqual([['PS035', 105, 'no_operator']]);
    expect([...y20.markedGroups].sort((a, b) => a - b)).toEqual([3, 7]);
    expect(groupTotal(y20, 3, c(3))).toBe(1648);
  });
});
```

Note for the implementer: the three `groupOnly` schools and Black River move into member columns when Task 8 lands. Task 8 updates these four assertions.

- [ ] **Step 3: Run** `npx vitest run tools/src/compare/rollup.test.ts` — expected: FAIL.
- [ ] **Step 4: Implement.** A school's union for a year is the row's `Supervisory Union Identifier` mapped to a registry `su/...` slug by `aoe_org_id`. "The union's members" are roster members (any committee) whose registry record has that `supervisory_union`. A member with several slugs owns the schools of every slug.
- [ ] **Step 5: Run** the same command — expected: PASS.
- [ ] **Step 6: Commit** `feat(compare): per-year school roll-up with joint and unplaced schools`.

---

### Task 4: Build the compare document and the coverage document

**Files:**
- Create: `tools/src/compare/build.ts`
- Test: `tools/src/compare/build.test.ts`

**Interfaces:**
- Consumes: Tasks 1-3; `GroupingBudgets` from `tools/src/grouping-budgets.ts`; `normalizeTown` from `tools/src/combiner-data.ts`.
- Produces (add to `types.ts`):

```ts
export type CellState =
  | 'value' | 'range' | 'no_school' | 'state_does_not_publish' | 'not_published'
  | 'not_loaded' | 'withheld' | 'not_totaled' | 'cannot_be_totaled' | 'hidden';
export type CellNote = 'may_leave_out_closed_schools' | 'shared_school' | 'varies_by_town';
export type ReasonCode = 'one_member' | 'part_missing' | 'mixed_years' | 'no_town_list' | 'town_without_rate' | 'two_records_one_figure' | null;
export interface SourceRef { readonly file: string; readonly sha256: string | null; readonly label: string }
export interface CompareCell {
  readonly state: CellState;
  readonly value: number | null; readonly low: number | null; readonly high: number | null;
  readonly reason: ReasonCode; readonly notes: readonly CellNote[];
  readonly year: string | null;                 // "2025-26" for school years, "FY2026" for money
  readonly schools: readonly SchoolRef[];       // for enrollment cells; [] otherwise
}
export interface CompareRow {
  readonly id: string; readonly heading: HeadingId; readonly label: string; readonly unit: 'count' | 'dollars' | 'rate';
  readonly dataset: string | null;
  readonly fall_year: number | null;            // calendar year of the fall count, for the label
  readonly earlier_basis: EarlierBasis | null;
  readonly source: SourceRef | null;
  readonly cells: Readonly<Record<string, CompareCell>>;   // by member key
  readonly shared: readonly { readonly members: readonly string[]; readonly label: string; readonly cell: CompareCell }[];
  readonly group: CompareCell;
}
export interface GroupCompare {
  readonly number: number; readonly name: string;
  readonly members: readonly CompareMember[]; readonly tech_centers: readonly string[];
  readonly headings: readonly Heading[]; readonly rows: readonly CompareRow[];
}
export interface GroupCompareDoc { readonly generated: string; readonly groups: readonly GroupCompare[] }
export interface CompareCoverage {
  readonly latest_file_year: number;
  readonly not_in_registry: readonly { id: string; name: string; years: readonly number[] }[];
  readonly open_without_latest_row: readonly { id: string; name: string }[];
  readonly closed_with_latest_row: readonly { id: string; name: string; closed: string }[];
  readonly no_operator: readonly { id: string; name: string; file_year: number; count: number; su: string | null; counted_in_group: number | null }[];
  readonly outside_committees: readonly { id: string; name: string; operator: string; count: number }[];
  readonly skipped_rows: number; readonly conflicting_school_years: number; readonly unknown_collections: readonly string[];
}
export interface CompareInputs {
  readonly committees: readonly CommitteeForCompare[];
  readonly rosterSource: SourceRef;             // the facilitators' list
  readonly registry: Registry;
  readonly defs: { readonly headings: readonly Heading[]; readonly rows: readonly CompareRowDef[] };
  readonly enrollment: EnrollmentRead; readonly enrollmentSource: SourceRef;
  readonly joint: readonly JointDistrict[];
  readonly groupingBudgets: readonly GroupingBudgets[];
  readonly taxRates: { readonly fiscal_year: number; readonly source: string; readonly sha256: string; readonly towns: readonly { readonly town: string; readonly homestead_rate?: number | null }[] };
  readonly today: string;                       // YYYY-MM-DD
  readonly generated: string;
}
export function buildGroupCompare(inputs: CompareInputs): { doc: GroupCompareDoc; coverage: CompareCoverage };
```

Rules the tests pin (each is one `it`):

- [ ] **Step 1: Write the failing tests** on a small fixture (two committees: one with three members, one with a single member), then the real-data block.

```ts
it('pupils_live_here: each cell is adm_as_published; the group is their sum; a missing figure makes the cell not_published and the group not_totaled/part_missing');
it('enrollment_latest: value with schools listed; no_school when the member has no row that year; year is "2025-26"; fall_year is 2025');
it('enrollment_earlier: uses pickEarlierYear; fall_year 2019; earlier_basis "anchor"');
it('a marked member carries the note may_leave_out_closed_schools; a marked group carries it on the group cell');
it('a joint school appears in row.shared with note shared_school, and its members\' own cells are no_school only if they have no other school');
it('education_spending: the member figure and its own year, "FY2026" or "FY2027"; null spending is not_loaded');
it('education_spending: a two-record member with one figure missing is not_loaded with reason two_records_one_figure, never a half sum');   // Review Focus 1
it('education_spending: group is the sum when every member has a figure for the same fiscal year; otherwise not_totaled with part_missing or mixed_years');
it('homestead_rate: one town gives a value; several give a range with low, high and note varies_by_town; equal rates give a value');
it('homestead_rate: a ud member with empty member_towns is not_loaded/no_town_list');
it('homestead_rate: a town missing from the table or with a null rate makes the cell not_published/town_without_rate');   // Review Focus 5
it('homestead_rate: the group cell is the low-to-high across every member town, or not_totaled/part_missing if any member cell is not a value or range');
it('not_loaded and state_does_not_publish rows give that state in every member cell and the group cell');
it('a one-member group has group cells in state hidden with reason one_member, on every row');
it('every value or range cell has a non-null row.source and year');

describe('real data', () => {
  // inputs built the way build-data.ts will build them (Task 5)
  it('18 groups, 16 rows each; group 14 group cells are hidden');
  it('group 3 enrollment_latest: group 1383; town/winhall is no_school; town/readsboro is 29');
  it('group 15 enrollment_earlier: group 4142; town/stowe is 336 with the closed-schools note');
  it('group 12: Jay and Westfield are no_school in their own cells and share a 67-pupil cell');
  it('coverage: 33 not_in_registry, 8 open_without_latest_row, 7 closed_with_latest_row, 4 no_operator rows for file year 2020, 4 outside_committees, 0 skipped, 0 conflicts, no unknown collections');
});
```

For the coverage test, `open` means `effective_to` is null or later than `today`; pass `today: '2026-12-08'`. `no_operator` lists file years 2020 and the latest year only.

Known on today's data, so the real-data block also pins them:
- Spending figures are not all FY2026. The group budgets file holds each member's latest figure, and today those are a mix of FY2025, FY2026 and FY2027 (the spec assumed FY2026). Each spending cell's `year` is `FY<that member's fiscal_year>`. A group whose members differ is `not_totaled`/`mixed_years`. The tax row stays FY2026 and says so.
- Eight member tax cells have no figure: four `ud/...` members have an empty `member_towns` (`not_loaded`/`no_town_list`), and four have a member town the FY2026 tax table does not list under that name (`not_published`/`town_without_rate`): `BENNINGTON ID` (Southwest Vermont Union Elementary, group 4), `BRADFORD ID` (Oxbow, group 10), `BARTON ID` (Lake Region Union Elementary-Middle, group 12), `UNDERHILL TOWN` (Mount Mansfield, group 13). Do not add name aliases to make these match; that is a registry question for the owner. Assert: exactly 4 cells with each reason across all groups.

- [ ] **Step 2: Run** `npx vitest run tools/src/compare/build.test.ts` — expected: FAIL.
- [ ] **Step 3: Implement `buildGroupCompare`.** A member's spending is the sum over its slugs of `GroupingBudgetMember.budget.education_spending`, taken from the `GroupingBudgets` entry with the same `number`. A member's towns: the town's own name for a `town/...` slug; the names of `member_towns` for a `ud/...` slug; match to the tax table with `normalizeTown`. Call `assertCleanEnrollment` first.
- [ ] **Step 4: Run** the same command — expected: PASS.
- [ ] **Step 5: Commit** `feat(compare): build the member-by-measure document and coverage`.

---

### Task 5: CSV and the build step

**Files:**
- Create: `tools/src/compare/csv.ts`
- Modify: `tools/src/cli/build-data.ts` (after `grouping-budgets.json` is written; keep that result in a `const groupingBudgets`)
- Test: `tools/src/compare/csv.test.ts`

**Interfaces:**
- Consumes: `GroupCompare` (Task 4).
- Produces: `compareCsv(group: GroupCompare): string`.
- Produces on disk: `site/src/generated/group-compare.json` (`GroupCompareDoc`), `site/src/generated/group-compare-coverage.json` (`CompareCoverage`), `site/public/data/groupings/<n>-compare.csv`.

CSV header, exactly: `measure,member,value,value_low,value_high,range_reason,cell_state,school_year,source_file,file_sha256,note`. One line per member cell, one per shared cell (`member` is the members' names joined with ` + `), one per group cell (`member` is `Whole group`). `value` is filled for state `value` only; `value_low`/`value_high`/`range_reason` for `range` only (`range_reason` is `varies by town`). `note` is the cell's notes joined with `; ` using the words `may leave out closed schools`, `shared school`. Fields are quoted when they contain a comma, a quote or a newline; quotes are doubled. Lines end with `\n`.

- [ ] **Step 1: Write the failing tests**

```ts
it('writes the header and one line per member, shared and group cell');
it('quotes a member name with a comma, a quote or an ampersand so the row still has 11 fields', () => {   // Review Focus 4
  const csv = compareCsv(groupWithMember('Lamoille North MUSD & Lamoille USD, "A"'));
  const line = parseCsv(csv)[1]!;            // parseCsv from small-sparse/enrollment.ts
  expect(line).toHaveLength(11);
  expect(line[1]).toBe('Lamoille North MUSD & Lamoille USD, "A"');
});
it('a range leaves value empty and fills low, high and reason; a no_school cell leaves all three empty');
it('every line with a value or range has a source_file and a school_year');
```

- [ ] **Step 2: Run** `npx vitest run tools/src/compare/csv.test.ts` — expected: FAIL.
- [ ] **Step 3: Implement `compareCsv`.**
- [ ] **Step 4: Wire `build-data.ts`.** Build `CompareInputs` from: `committeesForCompare(groupings, registry)`; `readCompareRows(PATHS.compareRows)`; `readJointDistricts(PATHS.jointDistricts)`; `readFallEnrollment` of the CSV in `intake/aoe-enrollment/2026-dashboard/`; `enrollmentSource` = that file's repo-relative path, the `sha256` from its `provenance.yaml`, label `Vermont Education Dashboard: Enrollment 2004-2026 (Agency of Education)`; `rosterSource` = file `registry/groupings.yaml`, sha256 `null`, label `Merger study committee list of <reassignment.roster_as_of> (<reassignment.by>)`; the parsed `warehouse/tax-rates/fy2026.yaml`; `groupingBudgets`. When there are no committees, write `{ generated, groups: [] }` and an empty coverage and skip the CSVs. Add one `console.log` line with the group count.
- [ ] **Step 5: Run** `npx vitest run tools/src/compare && npm run build:data && ls site/public/data/groupings/*-compare.csv | wc -l` — expected: tests PASS, build prints the new line, count is `18`.
- [ ] **Step 6: Run** `npm run typecheck` — expected: no errors.
- [ ] **Step 7: Commit** `feat(compare): CSV export and build-data wiring`.

---

### Task 6: The compare page

**Files:**
- Create: `site/src/lib/compare.ts`, `site/src/pages/groupings/[number]/compare.astro`
- Modify: `site/src/pages/groupings/[number].astro` (near the `TrackerLink`, about line 149)
- Test: `site/src/lib/compare.test.ts`

**Interfaces:**
- Consumes: `group-compare.json` typed with the types in `tools/src/compare/types.ts` (import types across packages the way `tracker.astro` imports `GroupSourcesDoc`).
- Produces in `site/src/lib/compare.ts`:

```ts
export function rowLabel(row: CompareRow): string;
export function cellText(cell: CompareCell, unit: CompareRow['unit']): string;
export function noteText(note: CellNote): string;
export function orderColumns(members: readonly CompareMember[], rows: readonly CompareRow[]): CompareMember[]; // roster order, but members of a shared cell sit next to the first of them
```

Exact wording (public text):

| Input | Text |
|---|---|
| `rowLabel`, `enrollment_latest`, fall_year 2025 | `Pupils in its own schools (count on Oct. 1, 2025)` |
| `rowLabel`, `enrollment_earlier`, 2019, `anchor` | `Same count, fall 2019 (before the pandemic)` |
| same, `earlier` (2017) | `Same count, fall 2017 (before the pandemic)` |
| same, `after_pandemic` (2022) | `Same count, fall 2022 (after the pandemic)` |
| same, `pandemic_year` (2020) | `Same count, fall 2020 (a pandemic year)` |
| any other row | the row's `label` |
| `value`, count 1400 | `1,400` |
| `value`, dollars 12345678 | `$12,345,678` |
| `value`, rate 1.8916 | `$1.8916` |
| `range`, rate | `$1.4052 to $1.8916` |
| `no_school` | `No school of its own that year, so there is nothing to count here` |
| `state_does_not_publish` | `The state does not publish this` |
| `not_published` | `Not published` |
| `not_published`, `town_without_rate` | `Not published for every town here` |
| `not_loaded` | `Not loaded yet` |
| `not_loaded`, `no_town_list` | `Not loaded yet. We do not have this district's list of towns.` |
| `not_loaded`, `two_records_one_figure` | `Not loaded yet. We have only part of this district's figure.` |
| `withheld` | `Withheld to protect students` |
| `not_totaled`, `part_missing` | `Not totaled. One or more districts have no figure.` |
| `not_totaled`, `mixed_years` | `Not totaled. The figures are from different years.` |
| `hidden` | (empty string; the page does not draw the column) |
| note `may_leave_out_closed_schools` | `May leave out closed schools` |
| note `shared_school` | `Shared school, counted once` |
| note `varies_by_town` | `Varies by town` |

- [ ] **Step 1: Write the failing tests:** one `it.each` over the table above for `rowLabel`, `cellText` and `noteText`; `orderColumns` keeps roster order with no shared cells, and for members `[A, Jay, B, Westfield]` with a shared cell `[Jay, Westfield]` returns `[A, Jay, Westfield, B]`.
- [ ] **Step 2: Run** `npx vitest run site/src/lib/compare.test.ts` — expected: FAIL.
- [ ] **Step 3: Implement `site/src/lib/compare.ts`.**
- [ ] **Step 4: Run** the same command — expected: PASS.
- [ ] **Step 5: Write `compare.astro`.** `getStaticPaths` returns one path per entry in `group-compare.json` `groups`. Layout: `Base`, title `<name>: compare districts | Vermont School Budgets`, back link to the group page, `h1` `<name>: compare its districts`, then in order:
  - Lede: `See the districts in this group side by side. Every number says where it comes from.`
  - A box with class `compare-not`, heading `What this page is not`, text: `This page is not from the Agency of Education or the State Board of Education. It is not a state tool. It does not say if these districts should merge. It does not rank them. It puts the numbers side by side so you can look for yourself.`
  - Buttons: `Print` (`window.print()`), and a link `Download table (CSV)` to `${base}/data/groupings/${number}-compare.csv`.
  - One `<table>` per heading, inside a `div` with `overflow-x:auto`; the first column is sticky. Caption is the heading label, with the state's term under it in small type as `The state calls this: <state_term>`. Column headers are `orderColumns(...)` names, then `Whole group` unless the group cells are `hidden`. A shared cell is one `<td colspan>` over its members, showing the school's name, the value and the note. An enrollment cell with schools has a `<details>` titled `Schools` listing each school and count. Notes go under the value in small type.
  - Under each row that has a `source`: `Source: <label>, <year>.` using the existing `source-line` class.
  - If the group cells are hidden: `This group has one district, so there is no group total.`
  - If `tech_centers` is not empty: `<names> is a career and technical center. It is part of this group, but it is not a district. It has no pupils who live in it, so it has no column here.` (use `are` and `centers`, `They are`, `they have` for more than one).
  - Intro terms: link `supervisory union` and `ADM` with `GlossaryLink` the first time each appears in the text. "Pupils who live here" gets one line under the first table: `"Pupils who live here" is the count printed on the committee list. It counts pupils by where they live. "Pupils in its own schools" counts pupils by the school they go to. The two will not match.`
  - A `<style>` block with an `@media print` rule scoped to this page: hide nav and buttons, show every `details` open, remove the horizontal scroll, keep the `compare-not` box and source lines, and `break-inside: avoid` on each table.
- [ ] **Step 6: Link from the group page.** In `[number].astro`, when `committee` is not null, add under the heading: `<p><a href={`${base}/groupings/${grouping.number}/compare/`}>Compare the districts in this group side by side</a>: pupils, spending and tax rates.</p>`
- [ ] **Step 7: Run** `npm run build:data && cd site && npm run build && npm run check && ls dist/groupings/*/compare/index.html | wc -l` — expected: build and check pass, count is `18`; `ls dist/groupings/6/compare 2>/dev/null` prints nothing.
- [ ] **Step 8: Read the page text aloud once** (group 12, the widest, and group 14, the one-member group). Rewrite any sentence that sounds like a spec, keeping the table above and the tests in step with it. Check group 12 at a phone width: the first column stays in view while the table scrolls.
- [ ] **Step 9: Commit** `feat(site): compare page for each merger committee`.

---

### Task 7: The coverage report page

**Files:**
- Create: `site/src/pages/admin/compare-coverage.astro`
- Modify: `site/src/pages/admin/coverage.astro` (one link to the new page)

**Interfaces:**
- Consumes: `site/src/generated/group-compare-coverage.json` (`CompareCoverage`, Task 4).

- [ ] **Step 1: Write the page.** Title `Compare pages: what did not match`. Lede: `These lists show where the state's enrollment file and our master list of schools do not line up. Each one is explained.` One section per list, each with a count in its heading and a table, skipped when empty except the first:
  - `Schools in the state file that are not on our list` (`not_in_registry`: id, name, years). Text: `These are older schools. Their pupils are left out of the years shown, and the districts near them are marked "may leave out closed schools".`
  - `Open schools with no count in the latest year` (`open_without_latest_row`).
  - `Closed schools that still have a count in the latest year` (`closed_with_latest_row`). Text: `These schools closed after the count was taken. Their pupils still count for that year.`
  - `Schools with no district on our list` (`no_operator`: id, name, year, pupils, and `Counted in group <n> only` or `Not counted in any group`).
  - `Schools whose district is on no committee` (`outside_committees`). Text: `These districts are not on any committee list, so their schools are on no compare page.`
  - A last line: `Rows we could not read: <skipped_rows>. School years with rows that disagree: <conflicting_school_years>. New kinds of rows we have not seen before: <unknown_collections or "none">.`
- [ ] **Step 2: Add the link** on `coverage.astro`: `Compare pages: what did not match`.
- [ ] **Step 3: Run** `cd site && npm run build && npm run check && test -f dist/admin/compare-coverage/index.html && echo ok` — expected: `ok`.
- [ ] **Step 4: Commit** `feat(site): coverage report for the compare pages`.

---

### Task 8: Put three closed schools under their districts (needs documents)

This task is research. It does not block Tasks 1-7 or the release. The owner confirmed the facts and the columns on 2026-12-08, but `registry/corrections.yaml` accepts an `operated_by` change only with `cited_document` evidence: a named document and a verbatim quote (`tools/src/registry/corrections.ts`, `EVIDENCE_FOR_CLASS.structural`).

| School | `operated_by` to record |
|---|---|
| Stowe Middle/High (PS287) | `town/stowe` |
| Black River (PS035) | `ud/ludlow-mt-holly-83` |
| Addison Central School (PS002) | `ud/addison-northwest-54` |

Isle La Motte (PS148) is left alone until the owner names its district.

**Files:**
- Modify: `registry/corrections.yaml`, `registry/entities/school.json` (through the registry sync, never by hand), `tools/src/compare/rollup.test.ts`, `tools/src/compare/build.test.ts`

- [ ] **Step 1: Find a public document for each school** that names the district that ran it (State Board of Education minutes, an AOE closed-schools list, the district's own records). Fetch anything on `*.vermont.gov` with `npm run vt:fetch -- <url> --out intake/<folder>` and record it in that folder's `provenance.yaml` as the neighbouring folders do.
- [ ] **Step 2: If a school has no such document, stop for that school** and report which documents were tried. Do not write a correction from the owner's statement alone, and do not edit `school.json` by hand.
- [ ] **Step 3: For each school with a document, add a correction** to `registry/corrections.yaml` following the existing entries (`field: operated_by`, `aoe_value: null`, `our_value` from the table, `evidence.class: cited_document` with the verbatim quote), run `npm run validate`, then `npm run registry:sync` and confirm the school's `operated_by` in `registry/entities/school.json`.
- [ ] **Step 4: Update the golden assertions** for each school that moved. With all three: fall 2019 `town/stowe` is 763 and unmarked, `ud/addison-northwest-54` is 861, `ud/ludlow-mt-holly-83` is 283, group 3 is 1753, `groupOnly` is `[['PS148', 19, 20]]`, `unplaced` is empty, `markedGroups` is empty, coverage `no_operator` for file year 2020 has 1 row.
- [ ] **Step 5: Run** `npx vitest run && npm run build:data` — expected: PASS.
- [ ] **Step 6: Commit** `fix(registry): districts for three schools closed in 2020`.

---

### Task 9: Final checks and status docs

**Files:**
- Modify: `handoff.md` (one short section: what shipped, what stage 2 needs, the open Isle La Motte question, Task 8's outcome)

- [ ] **Step 1: Run** `npm run typecheck && npx vitest run && npm run build:data && (cd site && npm run build && npm run check)` — expected: all pass. Record each command's result for the final report, and name any that was not run.
- [ ] **Step 2: Check the spec's "Done means" list** line by line against the built site: 18 pages, every number with a source and year, the coverage report published, page text read aloud.
- [ ] **Step 3: Update `handoff.md`** and commit `docs: handoff for the compare pages (stage 1)`.
- [ ] **Step 4: Report** the unpushed commits on `site/group-compare`. Do not push.
