# Group Comparison Page, Stage 2 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add chronic absence, attendance and four-year graduation to the 18 compare pages, from two more Vermont Education Dashboard files.

**Architecture:** Two strict readers turn the state's CSV files into typed maps. A small unions module says which supervisory unions a group's members belong to. A new `measure-rows.ts` builds seven rows from those and hands them to the existing `buildGroupCompare`. Union-level figures reuse the `shared` cells stage 1 built for the Jay/Westfield school, so the page and the column order need only new wording.

**Tech Stack:** TypeScript (tsx), vitest, `yaml`, Astro 7. No new dependencies.

**Spec:** `docs/superpowers/specs/2026-12-08-group-comparison-page-design.md`, above all its section "Stage 2 findings and decisions (2026-12-09)". Read `AGENT.md` first. Stage 1's plan is `docs/superpowers/plans/2026-12-08-group-comparison-page.md`.

## Scope

In: chronic absence by district and by supervisory union, attendance and four-year graduation by supervisory union, each with the latest year, and an earlier year for all but the union chronic row.

Out: assessment (stage 3), truancy and promotion (mostly withheld), the four datasets not on data.vermont.gov, ranges for withheld values (no file here supports one; spec item 8).

## Global Constraints

- Everything in stage 1's Global Constraints still holds: 5th-grade public text; `*.vermont.gov` only through `npm run vt:fetch`; no score, rank or averaged ratio; no double counting; never "verified"; no blank without a reason; do not touch `model/`.
- A member or group rate is built from counts or it is not shown. A percent is never averaged, and never rebuilt from another percent.
- A hidden figure is never worked back out: not from a union total minus its schools, and not from a published count and percent.
- 2018-19 (file year 2019) is the comparison year for these measures; `pickEarlierYear(years, 'full_year', latest)` already encodes the fallback.
- Work on branch `site/group-compare` in `/workspace/scratch/wt-group-compare`. Commit; do not push.
- The numbers pinned below come from the files with these hashes. If a re-fetched file has a different hash, stop and report; do not edit the numbers to fit.
  - Chronic absence: `4d457ad89641bfc83dba26c18ae199fd36304c96d188a021e55791449b694dea` (6,727,804 bytes)
  - Student information: `0cea9395a43d89dbbea1821493bf20196c5b216b6591cecf9bbb5321ac2a06fe` (5,235,930 bytes)
- Checks at the end: `npm run validate`, `npm run typecheck`, `npx vitest run`, `npm run build:data`, `cd site && npm run build && npm run check`.

## Review Focus

1. A published count between 1 and 11, or a withheld marker other than `***`, in a refreshed file: the file's pattern has changed, so the reader must stop and say so. Test in Task 3.
2. A school row that publishes the absent count but hides the other count (527 such rows exist, six of them all-students school rows): the school must be treated as withheld, never completed from the percent. Test in Task 3.
3. A graduation year that carries both the old label ("Four-year") and the new one ("4-year Graduation Rate") for the same school: the reader must stop, not pick one. Test in Task 4.
4. A supervisory union with members in another group (seven today): its cell must say so, and the group cell must not total it. Test in Task 6.
5. A union whose 2018-19 figure exists under an id the registry no longer has (`SU041`), or a current union with no 2018-19 row: the cell says "Not published", and nothing is matched by name. Test in Task 6.

## File Structure

| File | Responsibility |
|---|---|
| `intake/aoe-ved/2026-chronic-absenteeism/` (create) | The raw file, `provenance.yaml`, `README.md`. |
| `intake/aoe-ved/2026-student-information/` (create) | The same for student information. |
| `registry/compare-suppression.yaml` (create) | What each file says, and shows, about withheld values. |
| `registry/compare-rows.yaml` (modify) | Seven rows replace two "not loaded" rows. |
| `tools/src/compare/types.ts`, `rows.ts` (modify) | New sources, unit, states, notes, reasons. |
| `tools/src/compare/chronic-read.ts` (create) | Strict read of the chronic absence file. |
| `tools/src/compare/student-info-read.ts` (create) | Strict read of the student information file. |
| `tools/src/compare/unions.ts` (create) | A group's supervisory unions and who shares them. |
| `tools/src/compare/measure-rows.ts` (create) | Build the seven rows. |
| `tools/src/compare/build.ts`, `rollup.ts`, `csv.ts`, `tools/src/cli/build-data.ts`, `tools/src/paths.ts` (modify) | Wire the rows in. |
| `site/src/lib/compare.ts`, `site/src/pages/groupings/[number]/compare.astro`, `site/src/pages/admin/compare-coverage.astro` (modify) | Wording and display. |

---

### Task 1: Put the two files in `intake/` and record what they say about withheld values

**Files:**
- Create: `intake/aoe-ved/2026-chronic-absenteeism/{rows.csv,provenance.yaml,README.md}`, `intake/aoe-ved/2026-student-information/{rows.csv,provenance.yaml,README.md}`, `registry/compare-suppression.yaml`
- Modify: `tools/src/paths.ts` (add `compareSuppression`, `vedChronic`, `vedStudentInfo` paths)

- [ ] **Step 1: Fetch.**

```bash
npm run vt:fetch -- "https://data.vermont.gov/api/views/u4te-7p3s/rows.csv?accessType=DOWNLOAD" --out intake/aoe-ved/2026-chronic-absenteeism
npm run vt:fetch -- "https://data.vermont.gov/api/views/fjrz-5mmw/rows.csv?accessType=DOWNLOAD" --out intake/aoe-ved/2026-student-information
```

Expected: each prints `200 raw`, and the sha256 and byte count match Global Constraints. If not, stop and report.

- [ ] **Step 2: Write each `provenance.yaml`** on the model of `intake/aoe-enrollment/2026-dashboard/provenance.yaml` (same keys; `retrieved_date` today; `retrieval_method: http-fetch`; `source_url` as fetched). In `note`, state: dataset name and id; rows (58,519 and 50,192); school years (2018-2026 and 2004-2026); "rows updated" date from `https://data.vermont.gov/api/views/<id>.json` (2026-11-23 for both; fetch it with `vt:fetch` to `/tmp` to confirm). Write a short `README.md` beside each with the column list and the facts from the spec's stage 2 section. The CSVs go in plain git, as the enrollment CSV does.

- [ ] **Step 3: Write `registry/compare-suppression.yaml`:**

```yaml
# What each dashboard file states, and shows, about withheld values. The compare importers read
# this file. A rule is "stated" only when the state's own words give it. "observed" is what we
# saw in the hashed file, and is used only to detect that a file has changed its pattern.
schema_version: "1.0"
files:
  - dataset: "Chronic Absenteeism Download"
    intake: intake/aoe-ved/2026-chronic-absenteeism/rows.csv
    stated_rule: null
    stated_words: "Please note, the data in this file is heavily suppressed, as required by FERPA to protect student privacy."
    stated_where: "data.vermont.gov dataset description, u4te-7p3s"
    marker: "***"
    observed:
      published_counts: "0, or 12 and up; never 1 to 11"
      supports_a_range: false
      why: >-
        A hidden school row does not mean a count of 1 to 11. In 123 union-years with one
        hidden school and a published union total, the gap between the union total and its
        published schools was 12 or more in 74.
  - dataset: "Vermont Education Dashboard: Student Information"
    intake: intake/aoe-ved/2026-student-information/rows.csv
    stated_rule: null
    stated_words: null
    stated_where: null
    marker: "***"
    observed:
      published_counts: "percents only; no counts in the file"
      supports_a_range: false
      why: "No counts, so nothing to bound."
```

- [ ] **Step 4: Run** `npm run validate` — expected: it passes, and the two new provenance files are counted.
- [ ] **Step 5: Commit** `feat(intake): chronic absence and student information dashboard files`.

---

### Task 2: Row definitions and types

**Files:**
- Modify: `registry/compare-rows.yaml`, `tools/src/compare/types.ts`, `tools/src/compare/rows.ts`, `tools/src/compare/rollup.ts` (the `SchoolRef` type only)
- Test: `tools/src/compare/rows.test.ts`

**Interfaces (all in `types.ts` unless noted):**

```ts
export type RowSource = /* stage 1 values */ | 'chronic_absence' | 'chronic_absence_union' | 'union_rate';
export type UnionMeasure = 'attendance' | 'graduation';
export interface CompareRowDef { /* stage 1 fields */
  readonly unit: 'count' | 'dollars' | 'rate' | 'percent';
  readonly measure: UnionMeasure | null;          // required for union_rate, else null
  readonly year: 'latest' | 'earlier' | null;     // required for the three new sources, else null
}
export type CellState = /* stage 1 values */ | 'shown_in_union';   // the member's figure is in a shared cell
export type CellNote = /* stage 1 values */ | 'whole_union' | 'union_in_other_groups';
export type ReasonCode = /* stage 1 values */ | 'part_withheld' | 'rate_only' | 'union_outside_group';
export interface CompareCell { /* stage 1 fields */
  readonly withheld_schools?: number;             // how many of `schools` are hidden
  readonly other_groups?: readonly number[];      // with note union_in_other_groups
}
export interface CompareRow { /* stage 1 fields */
  readonly unit: CompareRowDef['unit'];
  readonly school_year: string | null;            // "2025-26"; null for stage 1 rows
  readonly year: 'latest' | 'earlier' | null;
}
// rollup.ts
export interface SchoolRef { /* id, name, count */
  readonly rate?: number | null;                  // the school's own figure, 0..1; null when it has none
  readonly rate_state?: 'value' | 'withheld' | 'not_published';
}
```

- [ ] **Step 1: Edit `registry/compare-rows.yaml`.** Delete the rows `chronic_absence` and `graduation`. Under heading `doing`, before `assessment`, add (public text):

```yaml
  - { id: chronic_absence,         heading: doing, label: "Missed 10% or more of school days", source: chronic_absence, year: latest, timing: full_year, unit: percent, dataset: "Chronic Absenteeism" }
  - { id: chronic_absence_earlier, heading: doing, label: "Same measure", source: chronic_absence, year: earlier, timing: full_year, unit: percent, dataset: "Chronic Absenteeism" }
  - { id: chronic_absence_union,   heading: doing, label: "Missed 10% or more of school days, by supervisory union", source: chronic_absence_union, year: latest, timing: full_year, unit: percent, dataset: "Chronic Absenteeism" }
  - { id: attendance,              heading: doing, label: "Share of school days pupils were in school", source: union_rate, measure: attendance, year: latest, timing: full_year, unit: percent, dataset: "Student Information" }
  - { id: attendance_earlier,      heading: doing, label: "Same measure", source: union_rate, measure: attendance, year: earlier, timing: full_year, unit: percent, dataset: "Student Information" }
  - { id: graduation,              heading: doing, label: "Finished high school in four years", source: union_rate, measure: graduation, year: latest, timing: full_year, unit: percent, dataset: "Student Information" }
  - { id: graduation_earlier,      heading: doing, label: "Same measure", source: union_rate, measure: graduation, year: earlier, timing: full_year, unit: percent, dataset: "Student Information" }
```

- [ ] **Step 2: Write the failing tests** (replace the stage 1 count):

```ts
it('reads the real file: 21 rows, ids unique', ...);                       // was 16
it('rejects a union_rate row with no measure', () => /* toThrow(/measure/) */);
it('rejects a chronic_absence, chronic_absence_union or union_rate row with no year or no timing', ...); // /year/, /timing/
it('rejects measure or year on a stage 1 source', ...);                    // toThrow(/measure|year/)
it('accepts unit percent');
```

- [ ] **Step 3: Run** `npx vitest run tools/src/compare/rows.test.ts` — expected: FAIL.
- [ ] **Step 4: Implement** the type additions and the parser rules. `measure` and `year` default to `null`. In `build.ts`, set `school_year: null` and `year: null` on stage 1 rows, and add a `case` for the three new sources that throws `not built yet` (Task 6 replaces it), so the switch stays exhaustive. Update any stage 1 test that pins "16 rows" to 21 and any that lists `chronic_absence` or `graduation` as `not_loaded`.
- [ ] **Step 5: Run** `npx vitest run tools/src/compare site/src/lib/compare.test.ts && npm run typecheck` — expected: PASS except tests that build real data, which now hit `not built yet`; mark only those `it.todo` with the comment `stage 2, Task 6` and restore them in Task 6.
- [ ] **Step 6: Commit** `feat(compare): row definitions for chronic absence, attendance and graduation`.

---

### Task 3: Read the chronic absence file

**Files:**
- Create: `tools/src/compare/chronic-read.ts`
- Test: `tools/src/compare/chronic-read.test.ts`

**Interfaces:**

```ts
export interface AbsenceCounts { readonly absent: number | null; readonly not_absent: number | null } // both null when withheld
export interface ChronicRead {
  readonly schools: ReadonlyMap<string, AbsenceCounts & { readonly su: string; readonly name: string }>; // `${schoolId}|${fileYear}`
  readonly unions: ReadonlyMap<string, AbsenceCounts>;                                                   // `${SU id}|${fileYear}`
  readonly years: readonly number[];
  readonly one_sided_rows: number;      // all-students rows with one count published and one hidden
}
export function readChronicAbsence(csvText: string): ChronicRead;
```

Rules: read only rows with `GroupDescription` exactly `All students` (the `GroupType` spelling varies; ignore it). `OrganizationType` `School` goes to `schools` (`su` is `ADMINORGID`); `Authorizing District` and `LEA` go to `unions`; `State` is skipped; any other type throws. A count is withheld when it is `***`. If either count of a row is withheld, both are `null`. Strip a leading byte-order mark. Never read `ChronicallyAbsentPercent`.

- [ ] **Step 1: Write the failing tests**

```ts
const H = 'SchoolYear,ADMINORGID,ADMINORGNAME,OrganizationIdentifier,OrganizationName,OrganizationType,GroupDescription,GroupType,ChronicallyAbsentCount,ChronicallyAbsentPercent,NotChronicallyAbsentCount';
it('keeps school and union counts for all-students rows and skips other groups and the state row');
it('a row with either count hidden is withheld on both, and is counted in one_sided_rows when only one is hidden', () => {   // Review Focus 2
  const r = readChronicAbsence([H, '2026,SU061,BARRE SD,PS276,SPAULDING UHS,School,All students,All students,19,0.76,***'].join('\n'));
  expect(r.schools.get('PS276|2026')).toMatchObject({ absent: null, not_absent: null });
  expect(r.one_sided_rows).toBe(1);
});
it('stops on a published count from 1 to 11', () =>                                                                          // Review Focus 1
  expect(() => readChronicAbsence([H, '2026,SU001,X,PS001,Y,School,All students,All students,7,0.1,63'].join('\n'))).toThrow(/1 to 11/));
it('stops on a marker it does not know ("<10", "n/a", an empty cell)', ...);                                                 // Review Focus 1
it('stops on a second all-students row for the same school and year, an unknown OrganizationType, and a missing column');
it('the real file', () => {
  const r = readChronicAbsence(readFileSync(PATHS.vedChronic, 'utf8'));
  expect(r.years).toEqual([2018, 2019, 2020, 2021, 2022, 2023, 2024, 2025, 2026]);
  const in26 = [...r.schools].filter(([k]) => k.endsWith('|2026'));
  expect(in26).toHaveLength(283);
  expect(in26.filter(([, v]) => v.absent === null)).toHaveLength(68);
  const u26 = [...r.unions].filter(([k]) => k.endsWith('|2026'));
  expect(u26).toHaveLength(52);
  expect(u26.filter(([, v]) => v.absent === null)).toHaveLength(7);
  expect(r.unions.get('SU001|2019')).toEqual({ absent: 160, not_absent: 1351 });
  expect(r.unions.get('SU031|2026')).toEqual({ absent: null, not_absent: null });
  expect(r.one_sided_rows).toBe(6);
});
```

- [ ] **Step 2: Run** `npx vitest run tools/src/compare/chronic-read.test.ts` — expected: FAIL.
- [ ] **Step 3: Implement**, using `parseCsv` from `tools/src/small-sparse/enrollment.ts`.
- [ ] **Step 4: Run** the same command — expected: PASS.
- [ ] **Step 5: Commit** `feat(compare): strict read of the chronic absence file`.

---

### Task 4: Read the student information file

**Files:**
- Create: `tools/src/compare/student-info-read.ts`
- Test: `tools/src/compare/student-info-read.test.ts`

**Interfaces:**

```ts
export interface RateValue { readonly state: 'value' | 'withheld' | 'not_published'; readonly value: number | null }
export interface StudentInfoRead {
  readonly schools: ReadonlyMap<string, RateValue & { readonly su: string; readonly name: string }>; // `${measure}|${schoolId}|${fileYear}`
  readonly unions: ReadonlyMap<string, RateValue>;                                                    // `${measure}|${SU id}|${fileYear}`
  readonly years: Readonly<Record<UnionMeasure, readonly number[]>>;   // years with at least one union value
}
export function readStudentInfo(csvText: string): StudentInfoRead;
```

Rules: `attendance` is group `Student Information`, label `Attendance Rate`. `graduation` is group `Graduation Rate` with label `Four-year` or `4-year Graduation Rate` (the `Dropout Rate` group also has a `Four-year` label; it is not graduation). Only rows whose `OrganizationIdentifier` starts with `PS` or `PI` are schools; `SU…` and `VT…` rows are skipped. A school's value is `SchoolPercentage`: a number is `value`, `***` is `withheld`, `null` or empty is `not_published`. A union's value is the `SupervisoryUnionPercentage` on its schools' rows (empty and `null` are ignored); two different values for one union and year throw. Any other non-numeric text throws. A school that appears twice for one measure and year with the same school and union percents (three do in 2026, under two spellings of their name: PS168, PS201, PS394) is kept once; two rows that disagree throw.

- [ ] **Step 1: Write the failing tests**

```ts
it('maps both graduation labels to one measure and ignores the dropout rows');
it('stops when a school has both graduation labels in one year');                       // Review Focus 3
it('stops when a union has two different percents in one year');
it('keeps one of two identical rows for a school and year, and stops when the two disagree');
it('reads ***, null and empty as withheld, not_published and not_published');
it('the real file', () => {
  const r = readStudentInfo(readFileSync(PATHS.vedStudentInfo, 'utf8'));
  const n = (m: string, y: number, map: ReadonlyMap<string, unknown>) => [...map.keys()].filter((k) => k.startsWith(`${m}|`) && k.endsWith(`|${y}`)).length;
  expect(n('attendance', 2026, r.schools)).toBe(282);   // 285 rows; three schools appear twice under two spellings of their name
  expect(n('attendance', 2026, r.unions)).toBe(52);
  expect(n('graduation', 2026, r.schools)).toBe(55);
  expect(n('graduation', 2026, r.unions)).toBe(45);
  expect(n('graduation', 2019, r.unions)).toBe(48);
  expect(r.unions.get('attendance|SU001|2026')).toEqual({ state: 'value', value: 0.94470618 });
  expect(r.unions.get('attendance|SU001|2019')).toEqual({ state: 'value', value: 0.962400019 });
  expect(r.unions.get('graduation|SU001|2026')).toEqual({ state: 'value', value: 0.8921 });
  expect(r.unions.get('graduation|SU001|2019')).toEqual({ state: 'value', value: 0.859000027 });
  expect([...r.schools].filter(([k, v]) => k.startsWith('graduation|') && k.endsWith('|2026') && v.state === 'withheld')).toHaveLength(2);
  expect(r.years.graduation).toContain(2019);
});
```

- [ ] **Step 2: Run** `npx vitest run tools/src/compare/student-info-read.test.ts` — expected: FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** the same command — expected: PASS.
- [ ] **Step 5: Commit** `feat(compare): strict read of the student information file`.

---

### Task 5: A group's supervisory unions

**Files:**
- Create: `tools/src/compare/unions.ts`
- Modify: `tools/src/compare/rollup.ts` (loosen one parameter type)
- Test: `tools/src/compare/unions.test.ts`

**Interfaces:**

```ts
export interface GroupUnion {
  readonly slug: string; readonly aoe_org_id: string; readonly name: string;
  readonly members: readonly string[];        // member keys in this group, roster order
  readonly other_groups: readonly number[];   // other committees with a member in this union, ascending
}
export function unionsOfGroup(committee: CommitteeForCompare, committees: readonly CommitteeForCompare[], registry: Registry): GroupUnion[]; // order of first member
```

A member's union is the `supervisory_union` of its registry records. A member with none, or with slugs in two unions, throws naming the member (none today).

Also change `rollupYear`'s second parameter to `Pick<EnrollmentRead, 'counts' | 'su' | 'names'>`, so other datasets can place schools with it. No behaviour change.

- [ ] **Step 1: Write the failing tests**

```ts
it('groups members by union in roster order and lists other groups');
it('throws naming a member with no union, and one whose records sit in two unions');
describe('real data', () => {
  it('group 12: North Country with 14 members, Orleans Central with 2, no other groups', ...);
  it('group 3: Two Rivers has other_groups [7]; group 10: Caledonia Central has [11, 20]', ...);
  it('seven unions have members in more than one group', ...);   // greater-rutland-county, two-rivers, windham-southwest, windham-central, southwest-vermont, caledonia-central, orleans-southwest
  it('every one of the 116 members has exactly one union; there are 50 unions in all', ...);
});
```

- [ ] **Step 2: Run** `npx vitest run tools/src/compare/unions.test.ts` — expected: FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** `npx vitest run tools/src/compare && npm run typecheck` — expected: PASS (stage 1 roll-up tests unchanged).
- [ ] **Step 5: Commit** `feat(compare): supervisory unions of a group`.

---

### Task 6: Build the seven rows

**Files:**
- Create: `tools/src/compare/measure-rows.ts`
- Modify: `tools/src/compare/build.ts`, `tools/src/compare/types.ts` (`CompareInputs`, `CompareCoverage`), `tools/src/compare/csv.ts`, `tools/src/cli/build-data.ts`
- Test: `tools/src/compare/measure-rows.test.ts`; extend `build.test.ts`, `csv.test.ts`

**Interfaces:**
- Consumes: Tasks 2-5; `rollupYear`, `pickEarlierYear`, `YearRollup`.
- Produces:

```ts
// types.ts
export interface CompareInputs { /* stage 1 fields */
  readonly chronic: ChronicRead; readonly chronicSource: SourceRef;
  readonly studentInfo: StudentInfoRead; readonly studentInfoSource: SourceRef;
}
export interface CompareCoverage { /* stage 1 fields */
  readonly datasets: readonly {
    readonly dataset: string; readonly latest_file_year: number; readonly earlier_file_year: number | null;
    readonly schools_latest: number; readonly withheld_latest: number;
    readonly not_in_registry: readonly { id: string; name: string; years: readonly number[] }[];
  }[];
}
// measure-rows.ts
export interface MeasureContext {
  readonly committee: CommitteeForCompare; readonly committees: readonly CommitteeForCompare[];
  readonly registry: Registry; readonly joint: readonly JointDistrict[]; readonly unions: readonly GroupUnion[];
}
export function chronicRow(def: CompareRowDef, ctx: MeasureContext, read: ChronicRead, source: SourceRef): CompareRow;
export function chronicUnionRow(def: CompareRowDef, ctx: MeasureContext, read: ChronicRead, source: SourceRef): CompareRow;
export function unionRateRow(def: CompareRowDef, ctx: MeasureContext, read: StudentInfoRead, source: SourceRef): CompareRow;
```

Rules the tests pin:

*Year.* `latest` is the last of the reader's years; `earlier` is `pickEarlierYear(years, 'full_year', latest)`. Set `school_year` ("2025-26"), `earlier_basis`, `year`. No earlier year: every cell `not_published`.

*`chronicRow` (by district).* Place schools with `rollupYear` on an index built from that year's `read.schools` (count 1 each). For each member: no school → `no_school`; any school withheld → `withheld` with `withheld_schools` and `schools`; otherwise `value` = Σabsent ÷ Σ(absent + not_absent). Each `SchoolRef` carries `count` = absent + not_absent (0 when withheld), `rate` and `rate_state`. A joint school is a `shared` cell as in stage 1. Marks from the roll-up carry over as `may_leave_out_closed_schools`. Group cell: `hidden` for one member; `no_school` if no school; `cannot_be_totaled` / `part_withheld` with `withheld_schools` and all the group's schools if any school in the group (members, shared, group-only) is withheld; otherwise the same quotient over the group's distinct schools.

*`chronicUnionRow` and `unionRateRow` (by supervisory union).* One `shared` entry per `GroupUnion`: `members` the union's members in this group, `label` the union's registry name, notes `whole_union` plus `union_in_other_groups` with `other_groups` when the union has any. The cell is `value` (chronic: absent ÷ (absent + not_absent) from the union row; rates: the union percent), `withheld`, or `not_published` when the union has no row that year. Unions are matched by `aoe_org_id` only. Every member's own cell is `shown_in_union`. For `unionRateRow`, the shared cell's `schools` are the group's schools in that union (placed with `rollupYear` on that measure's school rows) with each school's `rate` and `rate_state`; for `chronicUnionRow`, `schools` is `[]`. Group cell: `hidden` for one member. `unionRateRow`: `not_totaled` / `rate_only`. `chronicUnionRow`: `not_totaled` / `union_outside_group` if any union has `other_groups`; `cannot_be_totaled` / `part_withheld` if any union is withheld or has no row; else the quotient over the group's unions.

- [ ] **Step 1: Write the failing unit tests** on a small fixture, one `it` per sentence above, plus:

```ts
it('a union with members in another group says so and the group cell is not totaled');          // Review Focus 4
it('a union with no row for the earlier year is not_published; an old union id is never matched by name');   // Review Focus 5
it('a member rate is the quotient of summed counts, not the mean of its schools\' rates', () => {
  // schools 10/100 and 90/100 pupils absent out of 100 and 900: expect 100/1000 = 0.1, not 0.5
});
```

- [ ] **Step 2: Write the failing real-data tests** in `build.test.ts` (restore the Task 2 `it.todo`s here):

```ts
it('18 groups, 21 rows each');
it('chronic_absence 2025-26: across all groups 53 member cells are value, 47 withheld, 16 no_school', ...);
it('chronic_absence 2025-26, group 1: Addison Northwest is 85/773; Addison Central is withheld for 4 of its 8 schools; Mt. Abraham for 1 of 5; the group cell is cannot_be_totaled for 5 of 17 schools', () => {
  expect(cell('ud/addison-northwest-54').value).toBeCloseTo(85 / 773, 10);
});
it('chronic_absence 2025-26, group 12: Jay and Westfield share one cell, 17/68', ...);
it('chronic_absence 2025-26, group 15: Stowe is 74/698', ...);
it('chronic_absence_earlier is 2018-19 with basis anchor; group 18 is 1348/7013; group 13 carries may_leave_out_closed_schools', ...);
it('chronic_absence_union 2025-26: 43 of the 50 unions have a figure and 7 are withheld; Mt. Abraham (SU001) and North Country (SU031) are withheld', ...);
it('attendance 2025-26, group 1: three single-member unions at 0.94470618, 0.946164057, 0.939795214; the group cell is not_totaled/rate_only', ...);
it('attendance 2025-26, group 12: North Country spans 14 members at 0.89178631', ...);
it('graduation: 2025-26 Mt. Abraham 0.8921; 2018-19 Mt. Abraham 0.859000027 (old label)', ...);
it('group 14: every group cell on the seven rows is hidden');
it('coverage.datasets has two entries; chronic: latest 2026, earlier 2019, 283 schools, 68 withheld, not_in_registry PS338, PS368, PS393', ...);
```

- [ ] **Step 3: Run** `npx vitest run tools/src/compare` — expected: FAIL.
- [ ] **Step 4: Implement `measure-rows.ts`**, replace the `not built yet` case in `build.ts`, and build `coverage.datasets`.
- [ ] **Step 5: Wire `build-data.ts`:** read both files from `intake/aoe-ved/…` (paths from Task 1); sources are each file's repo-relative path, the sha256 from its `provenance.yaml`, and the labels `Chronic Absenteeism Download (Agency of Education)` and `Vermont Education Dashboard: Student Information (Agency of Education)`. Update the empty-coverage object with `datasets: []`.
- [ ] **Step 6: CSV.** Add `REASON_WORDS`: `part_withheld` → `the state hides the count for one or more schools`; `rate_only` → `the state gives a percent, not counts, so the parts cannot be added up`; `union_outside_group` → `a supervisory union here also has districts in another group`. Add `NOTE_WORDS`: `whole_union` → `whole supervisory union`; `union_in_other_groups` → `also has districts in group <n>` (join several with ` and `). A `shown_in_union` member line has an empty value and note `see the supervisory union line`. Test each in `csv.test.ts`.
- [ ] **Step 7: Run** `npx vitest run tools/src/compare && npm run typecheck && npm run build:data` — expected: PASS; the build line still reports 18 groups.
- [ ] **Step 8: Commit** `feat(compare): chronic absence, attendance and graduation rows`.

---

### Task 7: Page wording and display

**Files:**
- Modify: `site/src/lib/compare.ts`, `site/src/pages/groupings/[number]/compare.astro`, `site/src/pages/admin/compare-coverage.astro`
- Test: `site/src/lib/compare.test.ts`

Exact wording (public text). `cellText` gains a third argument only if the implementer needs it; the strings are what is fixed.

| Input | Text |
|---|---|
| `value`, unit percent, 0.10996 | `11.0%` (one decimal) |
| `rowLabel`, a row with `year: latest` and `school_year` 2025-26 | `<label> (2025-26)` |
| `rowLabel`, `year: earlier`, 2018-19, basis `anchor` or `earlier` | `Same measure, 2018-19 (before the pandemic)` |
| same, `after_pandemic` (2021-22) | `Same measure, 2021-22 (after the pandemic)` |
| same, `pandemic_year` | `Same measure, 2019-20 (a pandemic year)` |
| `withheld`, `withheld_schools` 4 of 8 schools | `Withheld to protect students. The state hides the count for 4 of its 8 schools.` |
| `withheld`, all of several schools | `Withheld to protect students. The state hides the count for all of its schools.` |
| `withheld`, a member with one school | `Withheld to protect students. The state hides the count for its school.` |
| `withheld`, a union cell | `Withheld to protect students` |
| `cannot_be_totaled`, `part_withheld`, 5 of 17 | `Cannot be totaled. The state hides the count for 5 of the 17 schools in this group.` |
| `cannot_be_totaled`, `part_withheld`, union row | `Cannot be totaled. The state hides the figure for one or more supervisory unions.` |
| `not_totaled`, `rate_only` | `Not totaled. The state gives a percent here, not counts, so the parts cannot be added up.` |
| `not_totaled`, `union_outside_group` | `Not totaled. A supervisory union here also has districts in another group.` |
| note `whole_union`, one member, no other groups | `This district is its whole supervisory union` |
| note `whole_union`, otherwise | `Whole supervisory union: <label>` |
| note `union_in_other_groups`, [7] | `Also has districts in group 7` |
| same, [11, 20] | `Also has districts in groups 11 and 20` |
| a school in a list, `rate_state` withheld | `<name>: withheld` |
| same, not_published | `<name>: not published` |
| same, value 0.25 | `<name>: 25.0%` |
| `rowNote`, a union row with `year: earlier` | `A supervisory union may have had different schools then.` |

- [ ] **Step 1: Write the failing tests:** one `it.each` over the table; `orderColumns` on group 12's real rows keeps every union's members side by side and Jay next to Westfield; `rowCells` draws a `shown_in_union` member only through its shared cell.
- [ ] **Step 2: Run** `npx vitest run site/src/lib/compare.test.ts` — expected: FAIL.
- [ ] **Step 3: Implement** in `site/src/lib/compare.ts`. `noteText` needs the cell and its span for the two union notes; change its signature to `noteText(note: CellNote, ctx?: { label: string; span: number; other_groups: readonly number[] })` and update its callers.
- [ ] **Step 4: Edit `compare.astro`.** Union cells use the existing shared-cell drawing; their `Schools` list shows each school's own figure with the wording above. Add one paragraph under the "What this page is not" box, heading `Why some numbers are withheld`: `The state hides some numbers to protect students' privacy. Its files do not say what rule it uses. So we do not guess at a hidden number, and we do not try to work it out.` Link `supervisory union` with `GlossaryLink` on its first use in the "How students are doing" table.
- [ ] **Step 5: Edit `compare-coverage.astro`:** one section per `coverage.datasets` entry, heading `<dataset>`, text `Latest year: <school year>. Schools: <n>. Schools with a hidden figure: <n>.`, then the `not_in_registry` table if it is not empty.
- [ ] **Step 6: Run** `npm run build:data && cd site && npm run build && npm run check && ls dist/groupings/*/compare/index.html | wc -l` — expected: pass, `18`.
- [ ] **Step 7: Read the "How students are doing" table aloud** for group 12 and group 14, and check group 12 at a phone width. Fix any sentence that sounds like a spec, keeping the table above and its tests in step.
- [ ] **Step 8: Commit** `feat(site): chronic absence, attendance and graduation on the compare pages`.

---

### Task 8: Final checks and handoff

- [ ] **Step 1: Run** `npm run validate && npm run typecheck && npx vitest run && npm run build:data && (cd site && npm run build && npm run check)` — expected: all pass. Record each result; name any command not run.
- [ ] **Step 2: Check** on the built group 1 page that every figure on the seven new rows has a source line with a file and a year, and that no cell is empty.
- [ ] **Step 3: Update `handoff.md`:** what stage 2 added, that 47 of 100 district chronic-absence cells are withheld and why there are no ranges, and what stage 3 (assessment) needs.
- [ ] **Step 4: Commit** `docs: handoff for the compare pages (stage 2)`. Report unpushed commits. Do not push.
