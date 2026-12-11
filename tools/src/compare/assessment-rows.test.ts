import { describe, expect, it } from 'vitest';

import type { Registry, RegistryEntity } from '../registry/types.ts';
import type { AssessmentSource } from './assessment-extract.ts';
import type { AssessmentRead, GoalCount } from './assessment-read.ts';
import { assessmentRow, assessmentSource, assessmentUnionRow } from './assessment-rows.ts';
import type { MeasureContext } from './measure-rows.ts';
import { committeesForCompare } from './rollup.ts';
import type { CommitteeForCompare, CompareInputs, CompareRowDef, JointDistrict, SourceRef, Subject } from './types.ts';
import { unionsOfGroup } from './unions.ts';

// ---------------------------------------------------------------- the small world

const ent = (slug: string, type: RegistryEntity['type'], over: Partial<RegistryEntity> = {}): RegistryEntity => ({
  slug,
  name: slug,
  type,
  aoe_server_id: null,
  edfi_id: null,
  effective_from: null,
  effective_from_basis: 'unknown',
  effective_to: null,
  effective_to_basis: 'unknown',
  successor: null,
  successor_basis: null,
  supervisory_union: null,
  operated_by: null,
  reporting_only: false,
  member_towns: [],
  grades: [],
  website: null,
  latitude: null,
  longitude: null,
  manual_overrides: [],
  notes: null,
  ...over,
});

// Unions: su/a SU001 (x, y) | su/b SU002 (v) | su/c SU003 (p in group 1, w in group 3)
//         su/d SU004 (z) | su/e SU005 (k) | su/f SU006 (l)
// Group 1: X, Y, P.  Group 2: V alone.  Group 3: W, Z.  Group 4: K, L.
// sd/xy-joint is run jointly by x and y. School PS011 has no operator; its registry union su/a is
// wholly in group 1. The extract has no union column: a school's union is its registry union.
const world: RegistryEntity[] = [
  ent('su/a', 'su', { aoe_org_id: 'SU001', name: 'A Union' }),
  ent('su/b', 'su', { aoe_org_id: 'SU002', name: 'B Union' }),
  ent('su/c', 'su', { aoe_org_id: 'SU003', name: 'C Union' }),
  ent('su/d', 'su', { aoe_org_id: 'SU004', name: 'D Union' }),
  ent('su/e', 'su', { aoe_org_id: 'SU005', name: 'E Union' }),
  ent('su/f', 'su', { aoe_org_id: 'SU006', name: 'F Union' }),
  ent('town/x', 'town', { supervisory_union: 'su/a' }),
  ent('town/y', 'town', { supervisory_union: 'su/a' }),
  ent('ud/p', 'ud', { supervisory_union: 'su/c' }),
  ent('town/v', 'town', { supervisory_union: 'su/b' }),
  ent('town/w', 'town', { supervisory_union: 'su/c' }),
  ent('town/z', 'town', { supervisory_union: 'su/d' }),
  ent('town/k', 'town', { supervisory_union: 'su/e' }),
  ent('town/l', 'town', { supervisory_union: 'su/f' }),
  ent('sd/xy-joint', 'sd', { supervisory_union: 'su/a' }),
  ent('school/x1', 'school', { aoe_org_id: 'PS001', operated_by: 'town/x', supervisory_union: 'su/a' }),
  ent('school/x2', 'school', { aoe_org_id: 'PS002', operated_by: 'town/x', supervisory_union: 'su/a' }),
  ent('school/y1', 'school', { aoe_org_id: 'PS003', operated_by: 'town/y', supervisory_union: 'su/a' }),
  ent('school/j', 'school', { aoe_org_id: 'PS004', operated_by: 'sd/xy-joint', supervisory_union: 'su/a' }),
  ent('school/p1', 'school', { aoe_org_id: 'PS005', operated_by: 'ud/p', supervisory_union: 'su/c' }),
  ent('school/v1', 'school', { aoe_org_id: 'PS006', operated_by: 'town/v', supervisory_union: 'su/b' }),
  ent('school/w1', 'school', { aoe_org_id: 'PS007', operated_by: 'town/w', supervisory_union: 'su/c' }),
  ent('school/z1', 'school', { aoe_org_id: 'PS008', operated_by: 'town/z', supervisory_union: 'su/d' }),
  ent('school/k1', 'school', { aoe_org_id: 'PS009', operated_by: 'town/k', supervisory_union: 'su/e' }),
  ent('school/l1', 'school', { aoe_org_id: 'PS010', operated_by: 'town/l', supervisory_union: 'su/f' }),
  ent('school/n', 'school', { aoe_org_id: 'PS011', operated_by: null, supervisory_union: 'su/a' }),
];
const registryOf = (es: readonly RegistryEntity[]): Registry => new Map(es.map((e) => [e.slug, e]));
const registry = registryOf(world);
const withSchool = (slug: string, over: Partial<RegistryEntity>): Registry =>
  registryOf(world.map((e) => (e.slug === slug ? { ...e, ...over } : e)));

const line = (name: string, maps_to: string[]) => ({ name_as_written: name, maps_to, kind: 'district', adm_as_published: null });
const committees: CommitteeForCompare[] = committeesForCompare(
  {
    reassignment: {
      roster_published: true,
      committees: [
        { number: 1, name: 'G1', roster: [line('X', ['town/x']), line('Y', ['town/y']), line('P', ['ud/p'])] },
        { number: 2, name: 'G2', roster: [line('V', ['town/v'])] },
        { number: 3, name: 'G3', roster: [line('W', ['town/w']), line('Z', ['town/z'])] },
        { number: 4, name: 'G4', roster: [line('K', ['town/k']), line('L', ['town/l'])] },
      ],
    },
  },
  registry,
);
const joint: JointDistrict[] = [{ operator: 'sd/xy-joint', members: ['town/x', 'town/y'], note: 'x and y' }];

const ctxOf = (n: number, reg: Registry = registry): MeasureContext => {
  const committee = committees.find((c) => c.number === n)!;
  return { committee, committees, registry: reg, joint, unions: unionsOfGroup(committee, committees, reg) };
};

const def = (over: Partial<CompareRowDef>): CompareRowDef => ({
  id: 'ela_goal',
  heading: 'doing',
  label: "Met the state's goal in reading and writing",
  source: 'assessment',
  dataset: 'Assessment',
  timing: 'full_year',
  unit: 'percent',
  measure: null,
  year: 'latest',
  subject: 'ela',
  ...over,
});
const ELA = def({});
const MATH = def({ id: 'math_goal', subject: 'math', label: "Met the state's goal in math" });
const ELA_UNION = def({ id: 'ela_goal_union', source: 'assessment_union' });
const ELA_UNION_EARLIER = def({ id: 'ela_goal_union_earlier', source: 'assessment_union', year: 'earlier', label: 'Same measure' });

// ---------------------------------------------------------------- reads

type G = readonly [low: number | null, high: number | null, tested: number | null];
const WH: G = [null, null, null]; // withheld ("***")
const k = (count: number, tested: number): G => [count, count, tested];

const E = (grade: number): string => `English Language Arts Grade ${String(grade).padStart(2, '0')}`;
const M = (grade: number): string => `Math Grade ${String(grade).padStart(2, '0')}`;

interface SchoolSpec {
  readonly id: string;
  readonly subject?: Subject;
  readonly grades: Readonly<Record<string, G>>;
  readonly union: Readonly<Record<string, G>>;
}

const goal = ([low, high, tested]: G): GoalCount => ({ low, high, tested });
const readOf = (fileYear: number, schools: readonly SchoolSpec[], over: Partial<AssessmentRead> = {}): AssessmentRead => ({
  file_year: fileYear,
  exact: true,
  school_figures_usable: true,
  schools: new Map(
    schools.map((s) => [
      `${s.subject ?? 'ela'}|${s.id}`,
      {
        name: `School ${s.id}`,
        grades: new Map(Object.entries(s.grades).map(([t, g]) => [t, goal(g)])),
        union_grades: new Map(Object.entries(s.union).map(([t, g]) => [t, goal(g)])),
      },
    ]),
  ),
  ...over,
});

/**
 * 2025-26, English. Districts: X = PS001 (50/100) + PS002 (10/40) = 60/140; Y = 12/24; P = 15/20;
 * shared PS004 9/30; PS011 (no district) 6/12. Group 1 = 102/226.
 * Unions: A = 50/100 + 20/50 + 10/40 + 9/30 + 6/12 = 95/232; C = 15/20 (on PS005) + 40/80 (on PS007,
 * a group 3 school) = 55/100; E = 3/6; F = 8/16.
 */
const UA = { [E(3)]: k(50, 100), [E(4)]: k(20, 50), [E(5)]: k(10, 40), [E(6)]: k(9, 30), [E(7)]: k(6, 12) };
const UC = { [E(3)]: k(15, 20), [E(9)]: k(40, 80) };
const base2026: SchoolSpec[] = [
  { id: 'PS001', grades: { [E(3)]: k(30, 50), [E(4)]: k(20, 50) }, union: { [E(3)]: UA[E(3)]!, [E(4)]: UA[E(4)]! } },
  { id: 'PS002', grades: { [E(5)]: k(10, 40) }, union: { [E(5)]: UA[E(5)]! } },
  { id: 'PS003', grades: { [E(3)]: k(12, 24) }, union: { [E(3)]: UA[E(3)]! } },
  { id: 'PS004', grades: { [E(6)]: k(9, 30) }, union: { [E(6)]: UA[E(6)]! } },
  { id: 'PS005', grades: { [E(3)]: k(15, 20) }, union: { [E(3)]: UC[E(3)]! } },
  { id: 'PS006', grades: { [E(3)]: k(5, 10) }, union: { [E(3)]: k(5, 10) } },
  { id: 'PS007', grades: { [E(9)]: k(40, 80) }, union: { [E(9)]: UC[E(9)]! } },
  { id: 'PS008', grades: { [E(3)]: k(7, 14) }, union: { [E(3)]: k(7, 14) } },
  { id: 'PS009', grades: { [E(3)]: k(3, 6) }, union: { [E(3)]: k(3, 6) } },
  { id: 'PS010', grades: { [E(3)]: k(8, 16) }, union: { [E(3)]: k(8, 16) } },
  { id: 'PS011', grades: { [E(7)]: k(6, 12) }, union: { [E(7)]: UA[E(7)]! } },
  // Math: PS001's grade 3 is hidden. It does not touch English.
  { id: 'PS001', subject: 'math', grades: { [M(3)]: WH, [M(4)]: k(25, 50) }, union: { [M(3)]: WH, [M(4)]: k(25, 50) } },
  { id: 'PS002', subject: 'math', grades: { [M(5)]: k(8, 40) }, union: { [M(5)]: k(8, 40) } },
];
/** Replace (or add) one school's spec; `null` drops the school. */
const edit = (specs: readonly SchoolSpec[], id: string, s: Partial<SchoolSpec> | null, subject: Subject = 'ela'): SchoolSpec[] => {
  const match = (x: SchoolSpec) => x.id === id && (x.subject ?? 'ela') === subject;
  if (s === null) return specs.filter((x) => !match(x));
  if (!specs.some(match)) return [...specs, { id, subject, grades: {}, union: {}, ...s }];
  return specs.map((x) => (match(x) ? { ...x, ...s } : x));
};

/** 2023-24: two places, so union figures can be ranges. E = 2..3 of 6 at grade 3 plus 4 of 10 at grade 4. */
const base2024: SchoolSpec[] = [
  ...base2026.filter((s) => !['PS009', 'PS010'].includes(s.id)),
  { id: 'PS009', grades: { [E(3)]: [2, 3, 6] }, union: { [E(3)]: [2, 3, 6], [E(4)]: k(4, 10) } },
  { id: 'PS010', grades: { [E(3)]: [8, 9, 16] }, union: { [E(3)]: [8, 9, 16] } },
];

const SRC26: SourceRef = { file: 'warehouse/aoe-assessment/2026-all-students-ela-math.csv', sha256: 'sha2026', label: 'A 2026' };
const SRC24: SourceRef = { file: 'warehouse/aoe-assessment/2024-all-students-ela-math.csv', sha256: 'sha2024', label: 'A 2024' };
const readsOf = (s26: readonly SchoolSpec[] = base2026, s24: readonly SchoolSpec[] = base2024): CompareInputs['assessments'] => [
  { read: readOf(2026, s26), source: SRC26 },
  { read: readOf(2024, s24, { exact: false }), source: SRC24 },
];
const READS = readsOf();

const sharedOf = (row: ReturnType<typeof assessmentUnionRow>, label: string) => {
  const s = row.shared.find((x) => x.label === label);
  if (!s) throw new Error(`no shared cell ${label}`);
  return s;
};

// ---------------------------------------------------------------- year and source

describe('assessment rows: year and source', () => {
  it('latest is the largest file year in the reads, whatever their order', () => {
    for (const reads of [READS, [...READS].reverse()]) {
      expect(assessmentRow(ELA, ctxOf(1), reads)).toMatchObject({ school_year: '2025-26', year: 'latest', earlier_basis: null });
      expect(assessmentUnionRow(ELA_UNION, ctxOf(1), reads)).toMatchObject({ school_year: '2025-26', year: 'latest', earlier_basis: null });
    }
  });

  it('earlier is pickEarlierYear over the file years: 2023-24, basis after_pandemic', () => {
    for (const reads of [READS, [...READS].reverse()]) {
      expect(assessmentUnionRow(ELA_UNION_EARLIER, ctxOf(1), reads)).toMatchObject({
        school_year: '2023-24',
        year: 'earlier',
        earlier_basis: 'after_pandemic',
      });
    }
  });

  it("the row's source is that year's SourceRef", () => {
    expect(assessmentRow(ELA, ctxOf(1), READS).source).toEqual(SRC26);
    expect(assessmentUnionRow(ELA_UNION, ctxOf(1), READS).source).toEqual(SRC26);
    expect(assessmentUnionRow(ELA_UNION_EARLIER, ctxOf(1), READS).source).toEqual(SRC24);
  });

  it("the SourceRef names the extract, carries the download's hash and the extract's own, and says which full file it came from", () => {
    const entry: AssessmentSource = {
      file_year: 2026,
      source_url: 'https://data.vermont.gov/api/views/5z63-tfni/rows.csv?accessType=DOWNLOAD',
      document_page: 'https://education.vermont.gov/accountability-data/vermont-education-dashboard/ved-assessment',
      retrieved_date: '2026-12-09',
      retrieved_by: 'npm run vt:fetch',
      download: { name: 'rows.csv', bytes: 1, sha256: '263406663117134162324e7007968cef6472facce3e7687589147fe6abfbd60c' },
      inner: null,
      extract: { file: '2026-all-students-ela-math.csv', rows: 1, sha256: 'ffff' },
      extractor_version: 1,
    };
    expect(assessmentSource(entry, 'warehouse/aoe-assessment/2026-all-students-ela-math.csv')).toEqual({
      file: 'warehouse/aoe-assessment/2026-all-students-ela-math.csv',
      sha256: '263406663117134162324e7007968cef6472facce3e7687589147fe6abfbd60c',
      extract_sha256: 'ffff',
      label: 'Vermont Education Dashboard: Assessment 2025-26 (Agency of Education), https://education.vermont.gov/accountability-data/vermont-education-dashboard/ved-assessment; full file rows.csv, file fingerprint (sha256) 263406663117…',
    });
  });

  it("the label names the state's dataset page, the school year and the file's name as the state gives it (not the saved copy's)", () => {
    const entry: AssessmentSource = {
      file_year: 2024,
      source_url: 'https://education.vermont.gov/sites/aoe/files/documents/Assessment%202024.zip',
      document_page: 'https://education.vermont.gov/document/vermont-education-dashboard-2024-dataset-assessment',
      retrieved_date: '2026-12-09',
      retrieved_by: 'npm run vt:fetch',
      download: { name: 'Assessment_2024.zip', bytes: 1, sha256: '57ba53f7d7b8b790aac6ebecf643841526e8e4728bd6e79033a520b71b6f82da' },
      inner: { name: 'Assessment 2024/Math_ELA_General_Assessment_2024.xlsx', sha256: 'eeee' },
      extract: { file: '2024-all-students-ela-math.csv', rows: 1, sha256: 'dddd' },
      extractor_version: 1,
    };
    expect(assessmentSource(entry, 'warehouse/aoe-assessment/2024-all-students-ela-math.csv').label).toBe(
      'Vermont Education Dashboard: Assessment 2023-24 (Agency of Education), https://education.vermont.gov/document/vermont-education-dashboard-2024-dataset-assessment; full file Assessment 2024.zip, file fingerprint (sha256) 57ba53f7d7b8…',
    );
  });

  it('with no earlier year in the reads, every cell of an earlier row is not_published', () => {
    const only = [READS[0]!];
    const r = assessmentUnionRow(ELA_UNION_EARLIER, ctxOf(1), only);
    expect(r.school_year).toBeNull();
    for (const c of Object.values(r.cells)) expect(c.state).toBe('not_published');
    expect(r.group.state).toBe('not_published');
  });
});

// ---------------------------------------------------------------- by district

describe('assessmentRow (by district, latest year only)', () => {
  it("places that year's schools with the roll-up, by the school's registry union (the extract has none)", () => {
    // PS011 has no district; its registry union (su/a) is wholly in group 1, so it counts there.
    const g1 = assessmentRow(ELA, ctxOf(1), READS).group;
    expect(g1.schools.map((s) => s.id)).toEqual(['PS011']);
    // Put PS011 under su/c (groups 1 and 3): it is placed nowhere, and the groups are marked.
    const reg = withSchool('school/n', { supervisory_union: 'su/c' });
    const moved = assessmentRow(ELA, ctxOf(1, reg), READS).group;
    expect(moved.state).toBe('value');
    expect(moved.value).toBeCloseTo(96 / 214, 12);
    expect(moved.notes).toContain('may_leave_out_closed_schools');
    expect(moved.schools).toEqual([]);
  });

  it('uses the latest year only: an earlier file does not change a district cell', () => {
    const changed = readsOf(base2026, edit(base2024, 'PS002', { grades: { [E(5)]: WH } }));
    expect(assessmentRow(ELA, ctxOf(1), changed).cells['town/x']).toEqual(assessmentRow(ELA, ctxOf(1), READS).cells['town/x']);
  });

  it('a school is withheld when any of its grades for the subject is withheld', () => {
    const reads = readsOf(edit(base2026, 'PS001', { grades: { [E(3)]: k(30, 50), [E(4)]: WH } }));
    const x = assessmentRow(ELA, ctxOf(1), reads).cells['town/x']!;
    expect(x).toMatchObject({ state: 'withheld', value: null, withheld_schools: 1 });
    expect(x.schools.find((s) => s.id === 'PS001')).toMatchObject({ rate_state: 'withheld', count: 0, rate: null });
    // Math has its own grades: PS001's hidden math grade 3 withholds math only.
    expect(assessmentRow(ELA, ctxOf(1), READS).cells['town/x']!.state).toBe('value');
    expect(assessmentRow(MATH, ctxOf(1), READS).cells['town/x']).toMatchObject({ state: 'withheld', withheld_schools: 1 });
  });

  it('a member with no school that year is no_school', () => {
    const reads = readsOf(edit(base2026, 'PS010', null));
    expect(assessmentRow(ELA, ctxOf(4), reads).cells['town/l']).toMatchObject({ state: 'no_school', value: null, year: '2025-26' });
    // Members whose only school is shared have no school of their own.
    expect(assessmentRow(MATH, ctxOf(1), READS).cells['town/y']).toMatchObject({ state: 'no_school' });
  });

  it('any school withheld makes the member cell withheld, with withheld_schools and every school listed', () => {
    const reads = readsOf(edit(base2026, 'PS002', { grades: { [E(5)]: WH } }));
    const x = assessmentRow(ELA, ctxOf(1), reads).cells['town/x']!;
    expect(x).toMatchObject({ state: 'withheld', value: null, withheld_schools: 1, year: '2025-26' });
    expect(x.schools.map((s) => [s.id, s.rate_state])).toEqual([
      ['PS001', 'value'],
      ['PS002', 'withheld'],
    ]);
  });

  it('else the member value is the sum of counts over the sum tested, over every grade of every school', () => {
    const x = assessmentRow(ELA, ctxOf(1), READS).cells['town/x']!;
    expect(x.state).toBe('value');
    expect(x.value).toBeCloseTo(60 / 140, 12);
    expect(x.year).toBe('2025-26');
    expect(assessmentRow(ELA, ctxOf(1), READS).cells['town/y']!.value).toBeCloseTo(12 / 24, 12);
  });

  it('each SchoolRef carries count = pupils tested (0 when withheld), rate and rate_state', () => {
    const x = assessmentRow(ELA, ctxOf(1), READS).cells['town/x']!;
    expect(x.schools).toEqual([
      { id: 'PS001', name: 'School PS001', count: 100, rate: 0.5, rate_state: 'value' },
      { id: 'PS002', name: 'School PS002', count: 40, rate: 0.25, rate_state: 'value' },
    ]);
    const m = assessmentRow(MATH, ctxOf(1), READS).cells['town/x']!;
    expect(m.schools[0]).toEqual({ id: 'PS001', name: 'School PS001', count: 0, rate: null, rate_state: 'withheld' });
  });

  it('a jointly run school is a shared cell, counted once', () => {
    const r = assessmentRow(ELA, ctxOf(1), READS);
    expect(r.shared).toHaveLength(1);
    expect(r.shared[0]!.members).toEqual(['town/x', 'town/y']);
    expect(r.shared[0]!.label).toBe('School PS004');
    expect(r.shared[0]!.cell).toMatchObject({ state: 'value', notes: ['shared_school'], year: '2025-26' });
    expect(r.shared[0]!.cell.value).toBeCloseTo(9 / 30, 12);
    expect(r.shared[0]!.cell.schools).toEqual([{ id: 'PS004', name: 'School PS004', count: 30, rate: 0.3, rate_state: 'value' }]);
  });

  it('the group cell is hidden for a one-member group', () => {
    expect(assessmentRow(ELA, ctxOf(2), READS).group).toMatchObject({ state: 'hidden', reason: 'one_member' });
  });

  it('the group cell is cannot_be_totaled / part_withheld when any school in the group is withheld', () => {
    // A member's school, the shared school, and the school with no district each do it.
    for (const id of ['PS003', 'PS004', 'PS011']) {
      const spec = base2026.find((s) => s.id === id && !s.subject)!;
      const t = Object.keys(spec.grades)[0]!;
      const g = assessmentRow(ELA, ctxOf(1), readsOf(edit(base2026, id, { grades: { [t]: WH } }))).group;
      expect(g, id).toMatchObject({ state: 'cannot_be_totaled', reason: 'part_withheld', value: null, withheld_schools: 1 });
      expect(g.schools.map((s) => s.id), id).toEqual(['PS001', 'PS002', 'PS003', 'PS004', 'PS005', 'PS011']);
    }
  });

  it("else the group value is the quotient over the group's distinct schools; a school with no district is listed with its note", () => {
    const g = assessmentRow(ELA, ctxOf(1), READS).group;
    expect(g.state).toBe('value');
    expect(g.value).toBeCloseTo(102 / 226, 12); // 60/140 + 12/24 + 15/20 + 9/30 (once) + 6/12
    expect(g.notes).toEqual(['includes_school_without_district']);
    expect(g.schools).toEqual([{ id: 'PS011', name: 'School PS011', count: 12, rate: 0.5, rate_state: 'value' }]);
    const g3 = assessmentRow(ELA, ctxOf(3), READS).group;
    expect(g3).toMatchObject({ state: 'value', notes: [], schools: [] });
    expect(g3.value).toBeCloseTo(47 / 94, 12);
  });

  it('grades are added as counts: 10 of 100 and 90 of 100 pupils give 50%, and 10 of 100 and 9 of 10 give 19 of 110', () => {
    const half = readsOf(edit(base2026, 'PS009', { grades: { [E(3)]: k(10, 100), [E(4)]: k(90, 100) } }));
    expect(assessmentRow(ELA, ctxOf(4), half).cells['town/k']!.value).toBeCloseTo(0.5, 12);
    const uneven = readsOf(edit(base2026, 'PS009', { grades: { [E(3)]: k(10, 100), [E(4)]: k(9, 10) } }));
    const kCell = assessmentRow(ELA, ctxOf(4), uneven).cells['town/k']!;
    expect(kCell.value).toBeCloseTo(19 / 110, 12);
    expect(kCell.value).not.toBeCloseTo(0.5, 3); // never the average of 10% and 90%
    // Across schools too: group 4 is (19 + 8) / (110 + 16).
    expect(assessmentRow(ELA, ctxOf(4), uneven).group.value).toBeCloseTo(27 / 126, 12);
  });

  it('throws when the read says its school figures are not usable: district rows come from an exact year', () => {
    const reads: CompareInputs['assessments'] = [{ read: readOf(2026, base2026, { school_figures_usable: false }), source: SRC26 }];
    expect(() => assessmentRow(ELA, ctxOf(1), reads)).toThrow(/exact/);
  });

  it('throws on a school grade whose count is not exact (low and high differ): never a guessed count', () => {
    const reads = readsOf(edit(base2026, 'PS003', { grades: { [E(3)]: [12, 13, 24] } }));
    expect(() => assessmentRow(ELA, ctxOf(1), reads)).toThrow(/PS003/);
  });

  it('throws on a district row asked for the earlier year', () => {
    expect(() => assessmentRow(def({ year: 'earlier' }), ctxOf(1), READS)).toThrow(/latest/);
  });

  it('a grade with nobody tested adds nothing; a school with nobody tested at all has no rate and is not_published', () => {
    const extra = readsOf(edit(base2026, 'PS001', { grades: { [E(3)]: k(30, 50), [E(4)]: k(20, 50), [E(5)]: k(0, 0) } }));
    expect(assessmentRow(ELA, ctxOf(1), extra).cells['town/x']!.value).toBeCloseTo(60 / 140, 12);

    const nobody = readsOf(edit(base2026, 'PS003', { grades: { [E(3)]: k(0, 0) } }));
    const r = assessmentRow(ELA, ctxOf(1), nobody);
    expect(r.cells['town/y']).toMatchObject({ state: 'not_published', value: null });
    expect(r.cells['town/y']!.schools).toEqual([{ id: 'PS003', name: 'School PS003', count: 0, rate: null, rate_state: 'not_published' }]);
    expect(r.group).toMatchObject({ state: 'not_totaled', reason: 'part_missing', value: null });
  });

  it('every cell carries the school year', () => {
    const r = assessmentRow(ELA, ctxOf(1), READS);
    for (const c of [...Object.values(r.cells), r.group, ...r.shared.map((s) => s.cell)]) expect(c.year).toBe('2025-26');
  });
});

// ---------------------------------------------------------------- by supervisory union

describe('assessmentUnionRow', () => {
  it('one shared entry per GroupUnion, with whole_union and union_in_other_groups as in stage 2', () => {
    const r = assessmentUnionRow(ELA_UNION, ctxOf(1), READS);
    expect(r.shared.map((s) => [s.label, s.members])).toEqual([
      ['A Union', ['town/x', 'town/y']],
      ['C Union', ['ud/p']],
    ]);
    expect(sharedOf(r, 'A Union').cell.notes).toEqual(['whole_union']);
    expect(sharedOf(r, 'A Union').cell.other_groups).toBeUndefined();
    expect(sharedOf(r, 'C Union').cell).toMatchObject({ notes: ['whole_union', 'union_in_other_groups'], other_groups: [3] });
  });

  it("a union's figure is the union value on its schools' rows, over every school in the file whose registry union it is", () => {
    // C Union in group 1: grade 3 from PS005 (group 1) and grade 9 from PS007 (a group 3 school).
    const c = sharedOf(assessmentUnionRow(ELA_UNION, ctxOf(1), READS), 'C Union').cell;
    expect(c).toMatchObject({ state: 'value', year: '2025-26' });
    expect(c.value).toBeCloseTo(55 / 100, 12);
    const a = sharedOf(assessmentUnionRow(ELA_UNION, ctxOf(1), READS), 'A Union').cell;
    expect(a.value).toBeCloseTo(95 / 232, 12); // each test once, though PS001 and PS003 both carry grade 3
  });

  it('two schools in one union with different union figures for a test give not_published / union_values_disagree', () => {
    // PS003 carries a different union figure for grade 3 than PS001 does (as a school that changed unions would).
    const reads = readsOf(edit(base2026, 'PS003', { union: { [E(3)]: k(51, 100) } }));
    const a = sharedOf(assessmentUnionRow(ELA_UNION, ctxOf(1), reads), 'A Union').cell;
    expect(a).toMatchObject({ state: 'not_published', reason: 'union_values_disagree', value: null, low: null, high: null });
    // A hidden figure on one school and a figure on another also disagree.
    const hidden = readsOf(edit(base2026, 'PS003', { union: { [E(3)]: WH } }));
    expect(sharedOf(assessmentUnionRow(ELA_UNION, ctxOf(1), hidden), 'A Union').cell).toMatchObject({
      state: 'not_published',
      reason: 'union_values_disagree',
    });
  });

  it('if any test is withheld, the union cell is withheld', () => {
    const reads = readsOf(edit(base2026, 'PS002', { union: { [E(5)]: WH } }));
    expect(sharedOf(assessmentUnionRow(ELA_UNION, ctxOf(1), reads), 'A Union').cell).toMatchObject({ state: 'withheld', value: null });
  });

  it('when the summed low and high agree the cell is a value', () => {
    const e = sharedOf(assessmentUnionRow(ELA_UNION, ctxOf(4), READS), 'E Union').cell;
    expect(e).toMatchObject({ state: 'value', low: null, high: null, notes: ['whole_union'] });
    expect(e.value).toBeCloseTo(3 / 6, 12);
  });

  it('when they differ the cell is a range, low and high as rates, with note rounded_in_source', () => {
    const f = sharedOf(assessmentUnionRow(ELA_UNION_EARLIER, ctxOf(4), READS), 'F Union').cell;
    expect(f).toMatchObject({ state: 'range', value: null, year: '2023-24', notes: ['whole_union', 'rounded_in_source'] });
    expect(f.low).toBeCloseTo(8 / 16, 12);
    expect(f.high).toBeCloseTo(9 / 16, 12);
  });

  it('a union range is the sum of the low counts and the sum of the high counts over the sum tested', () => {
    // E Union 2023-24: grade 3 is 2..3 of 6, grade 4 is 4 of 10: 6..7 of 16.
    const e = sharedOf(assessmentUnionRow(ELA_UNION_EARLIER, ctxOf(4), READS), 'E Union').cell;
    expect(e.state).toBe('range');
    expect(e.low).toBeCloseTo(6 / 16, 12);
    expect(e.high).toBeCloseTo(7 / 16, 12);
  });

  it("every member's own cell is shown_in_union, and a union cell lists no schools", () => {
    for (const n of [1, 3, 4]) {
      const r = assessmentUnionRow(ELA_UNION, ctxOf(n), READS);
      for (const c of Object.values(r.cells)) expect(c).toMatchObject({ state: 'shown_in_union', year: '2025-26' });
      for (const s of r.shared) expect(s.cell.schools).toEqual([]);
    }
  });

  it('a union with no rows that year is not_published', () => {
    const reads = readsOf(edit(base2026, 'PS010', null));
    const r = assessmentUnionRow(ELA_UNION, ctxOf(4), reads);
    expect(sharedOf(r, 'F Union').cell).toMatchObject({ state: 'not_published', reason: null, value: null });
  });

  it('a union whose tests add up to nobody tested is not_published, never 0 of 0', () => {
    const reads = readsOf(edit(base2026, 'PS009', { union: { [E(3)]: k(0, 0) } }));
    const r = assessmentUnionRow(ELA_UNION, ctxOf(4), reads);
    expect(sharedOf(r, 'E Union').cell).toMatchObject({ state: 'not_published', value: null });
    expect(r.group).toMatchObject({ state: 'cannot_be_totaled', reason: 'part_withheld' });
  });

  it('the group cell is hidden for a one-member group', () => {
    expect(assessmentUnionRow(ELA_UNION, ctxOf(2), READS).group).toMatchObject({ state: 'hidden', reason: 'one_member' });
  });

  it('the group cell is not_totaled / union_outside_group when any union has other groups', () => {
    for (const n of [1, 3]) {
      expect(assessmentUnionRow(ELA_UNION, ctxOf(n), READS).group, `group ${n}`).toMatchObject({
        state: 'not_totaled',
        reason: 'union_outside_group',
        value: null,
        year: '2025-26',
      });
    }
  });

  it('the group cell is cannot_be_totaled / part_withheld when any union is not a value or a range', () => {
    const withheld = readsOf(edit(base2026, 'PS009', { union: { [E(3)]: WH } }));
    expect(assessmentUnionRow(ELA_UNION, ctxOf(4), withheld).group).toMatchObject({ state: 'cannot_be_totaled', reason: 'part_withheld', value: null });
    const missing = readsOf(edit(base2026, 'PS010', null));
    expect(assessmentUnionRow(ELA_UNION, ctxOf(4), missing).group).toMatchObject({ state: 'cannot_be_totaled', reason: 'part_withheld' });
  });

  it("else the group cell is the sums over the group's unions, as a value or a range", () => {
    const g = assessmentUnionRow(ELA_UNION, ctxOf(4), READS).group;
    expect(g).toMatchObject({ state: 'value', year: '2025-26' });
    expect(g.value).toBeCloseTo(11 / 22, 12); // 3/6 + 8/16
    const e = assessmentUnionRow(ELA_UNION_EARLIER, ctxOf(4), READS).group;
    expect(e).toMatchObject({ state: 'range', value: null, year: '2023-24', notes: ['rounded_in_source'] });
    expect(e.low).toBeCloseTo((6 + 8) / (16 + 16), 12);
    expect(e.high).toBeCloseTo((7 + 9) / (16 + 16), 12);
  });

  it('a union row reads the 2023-24 union figures even though its school figures are not exact', () => {
    const reads: CompareInputs['assessments'] = [
      { read: readOf(2026, base2026), source: SRC26 },
      { read: readOf(2024, base2024, { exact: false, school_figures_usable: false }), source: SRC24 },
    ];
    expect(sharedOf(assessmentUnionRow(ELA_UNION_EARLIER, ctxOf(4), reads), 'F Union').cell.state).toBe('range');
  });
});
