import { createHash } from 'node:crypto';
import { existsSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';

import { parse as parseYaml } from 'yaml';
import { beforeAll, describe, expect, it } from 'vitest';

import { operativeGroupings, type GroupingsDoc } from '../committees.ts';
import { prefillSpending, type EdspendRecord } from '../edspend-prefill.ts';
import { walkFiles } from '../fs-walk.ts';
import {
  buildGroupingBudgets,
  type BudgetInput,
  type GroupingBudgetMember,
  type GroupingBudgets,
} from '../grouping-budgets.ts';
import { PATHS, REPO_ROOT, rel } from '../paths.ts';
import { readRegistry } from '../registry/store.ts';
import type { Registry, RegistryEntity } from '../registry/types.ts';
import { isBudgetRecordPath } from '../warehouse-budgets.ts';
import { readAssessments } from './assessment-rows.ts';
import { buildGroupCompare } from './build.ts';
import { readChronicAbsence } from './chronic-read.ts';
import { readFallEnrollment, type EnrollmentRead } from './enrollment-read.ts';
import { readCompareRows } from './rows.ts';
import { committeesForCompare, readJointDistricts } from './rollup.ts';
import { readStudentInfo } from './student-info-read.ts';
import type {
  CommitteeForCompare,
  CompareCell,
  CompareInputs,
  CompareRow,
  CompareRowDef,
  GroupCompare,
  GroupCompareDoc,
  CompareCoverage,
  Heading,
  JointDistrict,
} from './types.ts';
import { unionsOfGroup } from './unions.ts';

// ---------------------------------------------------------------- helpers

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

const regOf = (...es: RegistryEntity[]): Registry => new Map(es.map((e) => [e.slug, e]));

const HEADER =
  'School Year,Supervisory Union Identifier,Supervisory Union Name,School Identifier,Organization Name,Preschool,Kindergarten Full Time,Kindergarten Part Time,First Grade,Second Grade,Third Grade,Fourth Grade,Fifth Grade,Sixth Grade,Seventh Grade,Eighth Grade,Ninth Grade,Tenth Grade,Eleventh Grade,Twelfth Grade,Adult Without Diploma,Adult With Diploma,Total,Non Preschool Total,Data Collection Name';
const row = (year: number, su: string, id: string, k: number, total = k) =>
  `${year},${su},SU,${id},School ${id},0,${k},0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,${total},${k},DC#06_FALL_ADM_Official`;
const readOf = (...rows: string[]): EnrollmentRead => readFallEnrollment([HEADER, ...rows].join('\n'));

const line = (name: string, maps_to: string[], kind = 'district', adm: number | null = null) => ({
  name_as_written: name,
  maps_to,
  kind,
  ...(kind === 'district' ? { adm_as_published: adm } : {}),
});

// ---------------------------------------------------------------- the small world
//
// Unions: su/a (SU001) x, y | su/b (SU002) v | su/c (SU003) p-a, p-b | su/d (SU004) out
// Group 1: X (town/x), Y (town/y), P (ud/p-a + ud/p-b, two records), one tech center.
// Group 2: V (town/v) alone.  Joint district sd/xy-joint is shared by x and y.

const world = (): RegistryEntity[] => [
  ent('su/a', 'su', { aoe_org_id: 'SU001' }),
  ent('su/b', 'su', { aoe_org_id: 'SU002' }),
  ent('su/c', 'su', { aoe_org_id: 'SU003' }),
  ent('su/d', 'su', { aoe_org_id: 'SU004' }),
  ent('town/x', 'town', { name: 'Xville', supervisory_union: 'su/a' }),
  ent('town/y', 'town', { name: 'Yton', supervisory_union: 'su/a' }),
  ent('ud/p-a', 'ud', { name: 'P-A', supervisory_union: 'su/c', member_towns: ['town/pa', 'town/pb'] }),
  ent('ud/p-b', 'ud', { name: 'P-B', supervisory_union: 'su/c', member_towns: ['town/pc'] }),
  ent('town/pa', 'town', { name: 'Pa Town' }),
  ent('town/pb', 'town', { name: 'Pb Town' }),
  ent('town/pc', 'town', { name: 'Mt. Pc' }), // the tax table writes it "Mount Pc"
  ent('town/v', 'town', { name: 'Vton', supervisory_union: 'su/b' }),
  ent('town/out', 'town', { supervisory_union: 'su/d' }),
  ent('sd/xy-joint', 'sd', { supervisory_union: 'su/a' }),
  ent('techcenter/tech-one', 'techcenter'),
  ent('school/s1', 'school', { aoe_org_id: 'PS001', operated_by: 'town/x', name: 'X School' }),
  ent('school/s2', 'school', { aoe_org_id: 'PS002', operated_by: 'town/y', effective_to: '2026-06-30' }),
  ent('school/s3', 'school', { aoe_org_id: 'PS003', operated_by: 'sd/xy-joint', name: 'XY Joint School' }),
  ent('school/s4', 'school', { aoe_org_id: 'PS004', operated_by: null }),
  ent('school/s7', 'school', { aoe_org_id: 'PS007', operated_by: 'town/out' }),
  ent('school/s8', 'school', { aoe_org_id: 'PS008', operated_by: 'ud/p-a' }),
  ent('school/s9', 'school', { aoe_org_id: 'PS009', operated_by: 'ud/p-b' }),
  ent('school/s10', 'school', { aoe_org_id: 'PS010', operated_by: 'town/v', effective_to: '2026-06-30' }),
  ent('school/s12', 'school', { aoe_org_id: 'PS012', operated_by: 'town/v' }), // open, no rows at all
];
const small = regOf(...world());
const withEntity = (slug: string, over: Partial<RegistryEntity>): Registry => {
  const m = new Map(small);
  m.set(slug, { ...small.get(slug)!, ...over });
  return m;
};
const withoutEntity = (slug: string): Registry => {
  const m = new Map(small);
  m.delete(slug);
  return m;
};

const committeesOf = (admY: number | null = null): CommitteeForCompare[] =>
  committeesForCompare(
    {
      reassignment: {
        roster_published: true,
        committees: [
          { number: 2, slug: 'committee-2', name: 'Group 2', roster: [line('V District', ['town/v'], 'district', 50)] },
          {
            number: 1,
            slug: 'committee-1',
            name: 'Group 1',
            roster: [
              line('X District', ['town/x'], 'district', 10),
              line('Tech One', ['techcenter/tech-one'], 'career_technical_center'),
              line('Y District', ['town/y'], 'district', admY),
              line('P District', ['ud/p-a', 'ud/p-b'], 'district', 20),
            ],
          },
        ],
      },
    },
    small,
  );

const smallJoint: JointDistrict[] = [{ operator: 'sd/xy-joint', members: ['town/x', 'town/y'], note: 'x and y' }];

const read = readOf(
  // Fall 2025 (file year 2026)
  row(2026, 'SU001', 'PS001', 10),
  row(2026, 'SU001', 'PS003', 7),
  row(2026, 'SU003', 'PS008', 5),
  row(2026, 'SU003', 'PS009', 6),
  row(2026, 'SU002', 'PS010', 33),
  row(2026, 'SU004', 'PS007', 50),
  // Fall 2020 (file year 2021): no operator. Coverage does not list this year.
  row(2021, 'SU003', 'PS004', 8),
  // Fall 2019 (file year 2020)
  row(2020, 'SU001', 'PS001', 9),
  row(2020, 'SU001', 'PS002', 15),
  row(2020, 'SU003', 'PS004', 40), // no operator; its union (su/c) is wholly in group 1
  row(2020, 'SU001', 'PS006', 4), // not in the registry; its union (su/a) is in group 1
  row(2020, 'SU003', 'PS008', 3),
);

const defs: { headings: Heading[]; rows: CompareRowDef[] } = {
  headings: [
    { id: 'who', label: 'Who goes here', state_term: null },
    { id: 'chances', label: 'Chances to learn', state_term: 'Access and opportunity' },
    { id: 'money', label: 'Money', state_term: null },
  ],
  rows: [
    { id: 'pupils_live_here', heading: 'who', label: 'Pupils who live here', source: 'pupils_live_here', dataset: null, timing: null, unit: 'count', measure: null, year: null, subject: null },
    { id: 'enrollment_latest', heading: 'who', label: 'Pupils in its own schools', source: 'enrollment_latest', dataset: null, timing: 'fall', unit: 'count', measure: null, year: null, subject: null },
    { id: 'enrollment_earlier', heading: 'who', label: 'Same count', source: 'enrollment_earlier', dataset: null, timing: 'fall', unit: 'count', measure: null, year: null, subject: null },
    { id: 'advanced_courses', heading: 'chances', label: 'Pupils in advanced classes', source: 'not_loaded', dataset: 'Course Enrollment', timing: null, unit: 'rate', measure: null, year: null, subject: null },
    { id: 'work_based', heading: 'chances', label: 'Learning on the job', source: 'state_does_not_publish', dataset: null, timing: null, unit: 'rate', measure: null, year: null, subject: null },
    { id: 'education_spending', heading: 'money', label: 'Education spending', source: 'education_spending', dataset: null, timing: null, unit: 'dollars', measure: null, year: null, subject: null },
    { id: 'homestead_rate', heading: 'money', label: 'Homestead school tax rate', source: 'homestead_rate', dataset: null, timing: null, unit: 'rate', measure: null, year: null, subject: null },
  ],
};

// Spending: slug -> [fiscal year, figure]. A slug left out has no budget at all.
// A third element 'aoe' means the figure is the one AOE states (no budget file); 'nofile' is a
// budget figure whose record has no file path (an old input).
type Fig = readonly [number, number | null, ('aoe' | 'nofile')?];
const budgetFile = (slug: string, fy: number): string => `warehouse/${slug.replace('/', '-')}/fy${fy}-approved.yaml`;
const budgetMember = (slug: string, fig: Fig | undefined, status: string | null | undefined = undefined): GroupingBudgetMember => ({
  slug,
  name_as_written: null,
  budget: fig
    ? {
        entity: slug,
        fiscal_year: fig[0],
        education_spending: fig[1],
        source: 'test',
        ...(fig[2] === undefined ? { file: budgetFile(slug, fig[0]) } : {}),
      }
    : null,
  resolution: fig ? 'direct' : 'missing',
  fiscal_year: fig ? fig[0] : null,
  status: status !== undefined ? status : fig ? 'approved' : null,
  spending_basis: fig && fig[1] !== null ? (fig[2] === 'aoe' ? 'aoe_edspend' : 'budget') : null,
  pupils: null,
});
const budgetsOf = (figs: Record<string, Fig | undefined>, statuses: Record<string, string | null> = {}): GroupingBudgets[] =>
  [
    { number: 1, slugs: ['town/x', 'town/y', 'ud/p-a', 'ud/p-b'] },
    { number: 2, slugs: ['town/v'] },
  ].map(({ number, slugs }) => ({
    number,
    slug: `committee-${number}`,
    name: `Group ${number}`,
    members: slugs.map((s) => budgetMember(s, figs[s], statuses[s])),
    resolved_count: 0,
    member_count: slugs.length,
    fiscal_years_present: [],
  }));
const baseFigs: Record<string, Fig> = {
  'town/x': [2026, 1000],
  'town/y': [2026, 2000],
  'ud/p-a': [2026, 300],
  'ud/p-b': [2026, null],
  'town/v': [2027, 500],
};

const baseTax = {
  fiscal_year: 2026,
  source: 'warehouse/tax-rates/fy2026.yaml',
  sha256: 'taxhash',
  towns: [
    { town: 'Xville', homestead_rate: 1.5 },
    { town: 'Yton', homestead_rate: 1.7 },
    { town: 'Pa Town', homestead_rate: 1.2 },
    { town: 'Pb Town', homestead_rate: 1.9 },
    { town: 'Mount Pc', homestead_rate: 1.4 },
    { town: 'Vton', homestead_rate: 1.1 },
  ],
};
const taxWith = (towns: { town: string; homestead_rate?: number | null }[]) => ({ ...baseTax, towns });

const inputsOf = (over: Partial<CompareInputs> = {}): CompareInputs => ({
  committees: committeesOf(),
  rosterSource: { file: 'registry/groupings.yaml', sha256: 'rosterhash', label: "Facilitators' committee list" },
  registry: small,
  defs,
  enrollment: read,
  enrollmentSource: { file: 'intake/enrollment.csv', sha256: 'enrollhash', label: 'AOE enrollment file' },
  // The small world's rows read neither file: empty reads.
  chronic: { schools: new Map(), unions: new Map(), years: [], one_sided_rows: 0 },
  chronicSource: { file: 'intake/chronic.csv', sha256: 'chronichash', label: 'AOE chronic absence file' },
  studentInfo: { schools: new Map(), unions: new Map(), years: { attendance: [], graduation: [] } },
  studentInfoSource: { file: 'intake/student.csv', sha256: 'studenthash', label: 'AOE student information file' },
  // No state test rows in the small world's definitions: no files.
  assessments: [],
  joint: smallJoint,
  groupingBudgets: budgetsOf(baseFigs),
  taxRates: baseTax,
  today: '2026-12-08',
  generated: '2026-12-08T00:00:00Z',
  ...over,
});

const compile = (over: Partial<CompareInputs> = {}) => buildGroupCompare(inputsOf(over));
const groupOf = (doc: GroupCompareDoc, n: number): GroupCompare => {
  const g = doc.groups.find((x) => x.number === n);
  if (!g) throw new Error(`no group ${n}`);
  return g;
};
const rowOf = (doc: GroupCompareDoc, n: number, id: string): CompareRow => {
  const r = groupOf(doc, n).rows.find((x) => x.id === id);
  if (!r) throw new Error(`no row ${id}`);
  return r;
};
const cellOf = (doc: GroupCompareDoc, n: number, id: string, key: string): CompareCell => {
  const c = rowOf(doc, n, id).cells[key];
  if (!c) throw new Error(`no cell ${id}/${key}`);
  return c;
};

// ---------------------------------------------------------------- the small world's tests

describe('buildGroupCompare', () => {
  const { doc } = compile();

  it('lists the groups in order, each with its members, technical centers, headings and one row per definition', () => {
    expect(doc.generated).toBe('2026-12-08T00:00:00Z');
    expect(doc.groups.map((g) => g.number)).toEqual([1, 2]);
    const g1 = groupOf(doc, 1);
    expect(g1.name).toBe('Group 1');
    expect(g1.members.map((m) => m.key)).toEqual(['town/x', 'town/y', 'ud/p-a']);
    expect(g1.tech_centers).toEqual(['Tech One']);
    expect(g1.headings.map((h) => h.id)).toEqual(['who', 'chances', 'money']);
    expect(g1.rows.map((r) => r.id)).toEqual(defs.rows.map((r) => r.id));
    expect(g1.rows.map((r) => r.label)).toEqual(defs.rows.map((r) => r.label));
    expect(rowOf(doc, 1, 'advanced_courses').dataset).toBe('Course Enrollment');
    expect(rowOf(doc, 1, 'homestead_rate').unit).toBe('rate');
  });

  it('stops when the enrollment file is not clean', () => {
    const dirty = readOf(row(2026, 'SU001', 'PS001', 10, 99)); // Total does not match the grades
    expect(() => compile({ enrollment: dirty })).toThrow(/not clean/);
  });

  // ---------------------------------------------------------------- pupils who live here

  it('pupils_live_here: each cell is adm_as_published; the group is their sum; a missing figure makes the cell not_published and the group not_totaled/part_missing', () => {
    const r = rowOf(doc, 1, 'pupils_live_here');
    expect(r.source).toEqual({ file: 'registry/groupings.yaml', sha256: 'rosterhash', label: "Facilitators' committee list" });
    expect(r.cells['town/x']).toMatchObject({ state: 'value', value: 10, year: 'FY2025', schools: [] });
    expect(r.cells['ud/p-a']).toMatchObject({ state: 'value', value: 20, year: 'FY2025' });
    expect(r.cells['town/y']).toMatchObject({ state: 'not_published', value: null, year: 'FY2025' });
    expect(r.group).toMatchObject({ state: 'not_totaled', value: null, reason: 'part_missing' });

    const full = compile({ committees: committeesOf(5) }).doc;
    const g = rowOf(full, 1, 'pupils_live_here');
    expect(g.cells['town/y']).toMatchObject({ state: 'value', value: 5 });
    expect(g.group).toMatchObject({ state: 'value', value: 35, reason: null, year: 'FY2025' });
  });

  // ---------------------------------------------------------------- enrollment

  it('enrollment_latest: value with schools listed; no_school when the member has no row that year; year is "2025-26"; fall_year is 2025', () => {
    const r = rowOf(doc, 1, 'enrollment_latest');
    expect(r.fall_year).toBe(2025);
    expect(r.earlier_basis).toBeNull();
    expect(r.source).toEqual({ file: 'intake/enrollment.csv', sha256: 'enrollhash', label: 'AOE enrollment file' });
    expect(r.cells['town/x']).toMatchObject({ state: 'value', value: 10, year: '2025-26', notes: [] });
    expect(r.cells['town/x']!.schools).toEqual([{ id: 'PS001', name: 'School PS001', count: 10 }]);
    // Two records, two schools, one cell.
    expect(r.cells['ud/p-a']).toMatchObject({ state: 'value', value: 11, year: '2025-26' });
    expect(r.cells['ud/p-a']!.schools.map((s) => s.id)).toEqual(['PS008', 'PS009']);
    // Y has no school of its own that year: not a zero, not a blank.
    expect(r.cells['town/y']).toMatchObject({ state: 'no_school', value: null, year: '2025-26', schools: [] });
    // Group: x 10 + the shared school 7 once + p 11.
    expect(r.group).toMatchObject({ state: 'value', value: 28, year: '2025-26', notes: [] });
    // A school closed today still counts in a year it had a row (a one-member group is hidden).
    expect(cellOf(doc, 2, 'enrollment_latest', 'town/v')).toMatchObject({ state: 'value', value: 33 });
  });

  it('enrollment_earlier: uses pickEarlierYear; fall_year 2019; earlier_basis "anchor"', () => {
    const r = rowOf(doc, 1, 'enrollment_earlier');
    expect(r.fall_year).toBe(2019);
    expect(r.earlier_basis).toBe('anchor');
    expect(r.cells['town/x']).toMatchObject({ state: 'value', value: 9, year: '2019-20' });
    expect(r.cells['town/y']).toMatchObject({ state: 'value', value: 15, year: '2019-20' }); // PS002 closed since
    expect(r.cells['ud/p-a']).toMatchObject({ state: 'value', value: 3 });
    // 9 + 15 + 3 + the no-operator school (40) whose whole union is in this group.
    expect(r.group).toMatchObject({ state: 'value', value: 67, year: '2019-20' });
    expect(cellOf(doc, 2, 'enrollment_earlier', 'town/v')).toMatchObject({ state: 'no_school', year: '2019-20' });
  });

  it('enrollment_earlier: with no fall 2019 count it takes the nearest earlier year the file has, and says so', () => {
    const r = compile({
      enrollment: readOf(row(2026, 'SU001', 'PS001', 10), row(2019, 'SU001', 'PS001', 12), row(2018, 'SU001', 'PS001', 14)),
    }).doc;
    const e = rowOf(r, 1, 'enrollment_earlier');
    expect(e.earlier_basis).toBe('earlier');
    expect(e.fall_year).toBe(2018);
    expect(e.cells['town/x']).toMatchObject({ state: 'value', value: 12, year: '2018-19' });
  });

  it('enrollment_earlier: with no earlier year at all, the row is not_published in every cell and says so', () => {
    const r = compile({ enrollment: readOf(row(2026, 'SU001', 'PS001', 10)) }).doc;
    const e = rowOf(r, 1, 'enrollment_earlier');
    expect(e.earlier_basis).toBeNull();
    expect(e.fall_year).toBeNull();
    expect(e.cells['town/x']).toMatchObject({ state: 'not_published', value: null, year: null });
    expect(e.group).toMatchObject({ state: 'not_totaled', reason: 'part_missing' });
  });

  it('a marked member carries the note may_leave_out_closed_schools; a marked group carries it on the group cell', () => {
    const r = rowOf(doc, 1, 'enrollment_earlier');
    // PS006 is not in the registry and sits in su/a (x and y); PS004 has no operator and sits in su/c (p).
    for (const key of ['town/x', 'town/y', 'ud/p-a']) expect(r.cells[key]!.notes).toContain('may_leave_out_closed_schools');
    expect(r.group.notes).toContain('may_leave_out_closed_schools');
    // In 2025-26 nothing is unplaced, so there is no mark.
    const l = rowOf(doc, 1, 'enrollment_latest');
    expect(l.cells['town/x']!.notes).toEqual([]);
    expect(l.group.notes).toEqual([]);
    // A member with no school that year is not marked when nothing could affect it.
    expect(cellOf(doc, 2, 'enrollment_earlier', 'town/v').notes).toEqual([]);
  });

  it('a school with no operator whose union is wholly in one group marks the members and explains the group total', () => {
    // Without PS006, only PS004 (no operator, wholly in group 1) is left: members of su/c are marked; the group
    // is not marked as leaving out closed schools, but its total includes PS004, so it says so and lists it.
    const only = compile({
      enrollment: readOf(row(2026, 'SU001', 'PS001', 10), row(2020, 'SU001', 'PS001', 9), row(2020, 'SU003', 'PS004', 40), row(2020, 'SU003', 'PS008', 3)),
    }).doc;
    const r = rowOf(only, 1, 'enrollment_earlier');
    expect(r.cells['ud/p-a']!.notes).toContain('may_leave_out_closed_schools');
    expect(r.cells['town/x']!.notes).toEqual([]);
    expect(r.group.notes).toEqual(['includes_school_without_district']);
    expect(r.group.value).toBe(52);
    expect(r.group.schools.map((s) => [s.id, s.count])).toEqual([['PS004', 40]]);
  });

  it('the group cell lists only the schools with no district, never the members\' schools', () => {
    const r = rowOf(doc, 1, 'enrollment_earlier');
    expect(r.group.notes).toContain('includes_school_without_district');
    expect(r.group.schools.map((s) => s.id)).toEqual(['PS004']);
    const memberSum = Object.values(r.cells).reduce((t, c) => t + (c.value ?? 0), 0);
    const sharedSum = r.shared.reduce((t, s) => t + (s.cell.value ?? 0), 0);
    expect(r.group.value).toBe(memberSum + sharedSum + r.group.schools.reduce((t, s) => t + s.count, 0));
  });

  it('a group total with no school of the kind has no note and no schools', () => {
    const r = rowOf(doc, 1, 'enrollment_latest');
    expect(r.group.notes).not.toContain('includes_school_without_district');
    expect(r.group.schools).toEqual([]);
  });

  it("a joint school appears in row.shared with note shared_school, and its members' own cells are no_school only if they have no other school", () => {
    const r = rowOf(doc, 1, 'enrollment_latest');
    expect(r.shared).toHaveLength(1);
    const s = r.shared[0]!;
    expect(s.members).toEqual(['town/x', 'town/y']);
    expect(s.label).toBe('School PS003');
    expect(s.cell).toMatchObject({ state: 'value', value: 7, year: '2025-26', notes: ['shared_school'] });
    expect(s.cell.schools).toEqual([{ id: 'PS003', name: 'School PS003', count: 7 }]);
    // X has its own school as well; Y has none, and says so.
    expect(r.cells['town/x']!.state).toBe('value');
    expect(r.cells['town/y']!.state).toBe('no_school');
    // The shared school is in neither member's list.
    expect(r.cells['town/x']!.schools.map((x) => x.id)).not.toContain('PS003');
    // No shared school in a year that had none.
    expect(rowOf(doc, 1, 'enrollment_earlier').shared).toEqual([]);
    // Rows that are not enrollment never have one.
    expect(rowOf(doc, 1, 'education_spending').shared).toEqual([]);
  });

  // ---------------------------------------------------------------- spending

  it('education_spending: the member figure and its own year, "FY2026" or "FY2027"; null spending is not_loaded', () => {
    const r = rowOf(doc, 1, 'education_spending');
    expect(r.source).toBeNull(); // each figure carries its own source
    expect(r.cells['town/x']).toMatchObject({ state: 'value', value: 1000, year: 'FY2026', schools: [] });
    expect(cellOf(doc, 2, 'education_spending', 'town/v')).toMatchObject({ state: 'value', value: 500, year: 'FY2027' });

    const no = compile({ groupingBudgets: budgetsOf({ ...baseFigs, 'town/y': [2026, null] }) }).doc;
    expect(cellOf(no, 1, 'education_spending', 'town/y')).toMatchObject({ state: 'not_loaded', value: null, reason: null });
    // A member with no budget record at all is the same.
    const none = compile({ groupingBudgets: budgetsOf({ ...baseFigs, 'town/y': undefined }) }).doc;
    expect(cellOf(none, 1, 'education_spending', 'town/y')).toMatchObject({ state: 'not_loaded', value: null });
    // No entry for the group in the budgets file.
    const missingGroup = compile({ groupingBudgets: budgetsOf(baseFigs).filter((g) => g.number !== 1) }).doc;
    expect(cellOf(missingGroup, 1, 'education_spending', 'town/x').state).toBe('not_loaded');
  });

  it('education_spending: a two-record member with one figure missing is not_loaded with reason two_records_one_figure, never a half sum; two figures from different years are not_totaled with reason mixed_years', () => {
    const p = cellOf(doc, 1, 'education_spending', 'ud/p-a'); // p-a has 300, p-b has none
    expect(p).toMatchObject({ state: 'not_loaded', value: null, low: null, high: null, reason: 'two_records_one_figure' });
    // The other way round, too.
    const flip = compile({ groupingBudgets: budgetsOf({ ...baseFigs, 'ud/p-a': [2026, null], 'ud/p-b': [2026, 400] }) }).doc;
    expect(cellOf(flip, 1, 'education_spending', 'ud/p-a')).toMatchObject({ state: 'not_loaded', reason: 'two_records_one_figure' });
    // Both figures, same year: the sum.
    const both = compile({ groupingBudgets: budgetsOf({ ...baseFigs, 'ud/p-b': [2026, 400] }) }).doc;
    expect(cellOf(both, 1, 'education_spending', 'ud/p-a')).toMatchObject({ state: 'value', value: 700, year: 'FY2026', reason: null });
    // Both figures, different fiscal years: no honest sum. Both figures exist, so it is not a missing figure.
    const diff = compile({ groupingBudgets: budgetsOf({ ...baseFigs, 'ud/p-b': [2027, 400] }) }).doc;
    expect(cellOf(diff, 1, 'education_spending', 'ud/p-a')).toMatchObject({
      state: 'not_totaled',
      value: null,
      low: null,
      high: null,
      reason: 'mixed_years',
    });
    expect(cellOf(diff, 1, 'education_spending', 'ud/p-a').source ?? null).toBeNull();
    // Neither has a figure: not_loaded, and no reason to give.
    const neither = compile({ groupingBudgets: budgetsOf({ ...baseFigs, 'ud/p-a': [2026, null] }) }).doc;
    expect(cellOf(neither, 1, 'education_spending', 'ud/p-a')).toMatchObject({ state: 'not_loaded', reason: null });
  });

  it('education_spending: each member figure carries the file it came from, with a plain label', () => {
    const x = cellOf(doc, 1, 'education_spending', 'town/x');
    expect(x.source).toEqual({ file: 'warehouse/town-x/fy2026-approved.yaml', sha256: null, label: 'X District budget, FY2026 (approved)' });
    // An AOE-stated figure names the AOE file for its own fiscal year.
    const aoe = compile({ groupingBudgets: budgetsOf({ ...baseFigs, 'town/y': [2026, 2000, 'aoe'] }) }).doc;
    expect(cellOf(aoe, 1, 'education_spending', 'town/y').source).toEqual({
      file: 'warehouse/aoe-edspend/fy2026.yaml',
      sha256: null,
      label: 'State education spending figures, FY2026 (Agency of Education)',
    });
    // No label uses the request number.
    expect(JSON.stringify(aoe)).not.toMatch(/Data Request|#853/);
    // A two-record member adds two records: it names the first file and says so.
    const two = compile({ groupingBudgets: budgetsOf({ ...baseFigs, 'ud/p-b': [2026, 400] }) }).doc;
    expect(cellOf(two, 1, 'education_spending', 'ud/p-a')).toMatchObject({
      value: 700,
      source: { file: 'warehouse/ud-p-a/fy2026-approved.yaml', sha256: null, label: 'P District budgets, FY2026 (two records added; approved)' },
    });
    // Cells with no figure carry no source.
    expect(cellOf(doc, 1, 'education_spending', 'ud/p-a').source ?? null).toBeNull();
    expect(cellOf(doc, 1, 'pupils_live_here', 'town/x').source ?? null).toBeNull();
  });

  describe('education_spending: the label says what stage the budget was at', () => {
    const labelOf = (statuses: Record<string, string | null>, figs: Record<string, Fig | undefined> = baseFigs, key = 'town/x') => {
      const d = compile({ groupingBudgets: budgetsOf(figs, statuses) }).doc;
      return cellOf(d, 1, 'education_spending', key).source!.label;
    };

    it.each([
      ['approved', 'X District budget, FY2026 (approved)'],
      ['warned', 'X District budget, FY2026 (the budget voters were asked to vote on; we have not checked the result)'],
      ['proposed', 'X District budget, FY2026 (a proposed budget; we have not checked the vote)'],
      ['actual', 'X District budget, FY2026 (what was spent by the end of the year)'],
    ])('%s', (status, label) => {
      expect(labelOf({ 'town/x': status })).toBe(label);
    });

    it('an AOE-stated figure keeps its label and gets no budget stage', () => {
      expect(labelOf({}, { ...baseFigs, 'town/x': [2026, 1000, 'aoe'] })).toBe('State education spending figures, FY2026 (Agency of Education)');
      expect(labelOf({ 'town/x': 'aoe_stated' }, { ...baseFigs, 'town/x': [2026, 1000, 'aoe'] })).toBe(
        'State education spending figures, FY2026 (Agency of Education)',
      );
    });

    it('two records at the same stage name it once; at different stages say so', () => {
      const both = { ...baseFigs, 'ud/p-b': [2026, 400] as Fig };
      expect(labelOf({ 'ud/p-a': 'warned', 'ud/p-b': 'warned' }, both, 'ud/p-a')).toBe(
        'P District budgets, FY2026 (two records added; the budget voters were asked to vote on; we have not checked the result)',
      );
      expect(labelOf({ 'ud/p-a': 'approved', 'ud/p-b': 'warned' }, both, 'ud/p-a')).toBe(
        'P District budgets, FY2026 (two records added; the two records are at different stages)',
      );
    });

    it('a budget and a state figure added together name the stage of the budget part', () => {
      const mixed = { ...baseFigs, 'ud/p-b': [2026, 400, 'aoe'] as Fig };
      expect(labelOf({ 'ud/p-a': 'approved' }, mixed, 'ud/p-a')).toBe(
        'P District budget and state figures, FY2026 (two records added; the budget part is approved)',
      );
    });

    it('stops, naming the member, when a budget figure has no stage or one we do not know', () => {
      expect(() => compile({ groupingBudgets: budgetsOf(baseFigs, { 'town/x': null }) })).toThrow(/town\/x.*stage/);
      expect(() => compile({ groupingBudgets: budgetsOf(baseFigs, { 'town/x': 'adopted' }) })).toThrow(/town\/x.*adopted/);
    });
  });

  it('education_spending: a figure whose budget has no file path stops the build, naming the member', () => {
    expect(() => compile({ groupingBudgets: budgetsOf({ ...baseFigs, 'town/x': [2026, 1000, 'nofile'] }) })).toThrow(/town\/x/);
  });

  it('education_spending: the group total says it is a sum of the members shown; the row has no single source', () => {
    const same = compile({ groupingBudgets: budgetsOf({ ...baseFigs, 'ud/p-b': [2026, 400] }) }).doc;
    const g = rowOf(same, 1, 'education_spending').group;
    expect(g).toMatchObject({ state: 'value', value: 3700 });
    expect(g.source).toEqual({ file: '(sum of the districts shown)', sha256: null, label: 'Sum of the district figures shown above' });
    expect(rowOf(same, 1, 'education_spending').source).toBeNull();
    // A group that is not totaled has no source.
    expect(rowOf(doc, 1, 'education_spending').group.source ?? null).toBeNull();
  });

  it('education_spending: group is the sum when every member has a figure for the same fiscal year; otherwise not_totaled with part_missing or mixed_years', () => {
    // p is missing a figure, so the group cannot be totaled.
    expect(rowOf(doc, 1, 'education_spending').group).toMatchObject({ state: 'not_totaled', value: null, reason: 'part_missing' });

    const same = compile({ groupingBudgets: budgetsOf({ ...baseFigs, 'ud/p-b': [2026, 400] }) }).doc;
    expect(rowOf(same, 1, 'education_spending').group).toMatchObject({ state: 'value', value: 3700, year: 'FY2026', reason: null });

    const mixed = compile({ groupingBudgets: budgetsOf({ ...baseFigs, 'ud/p-b': [2026, 400], 'town/x': [2027, 1000] }) }).doc;
    expect(rowOf(mixed, 1, 'education_spending').group).toMatchObject({ state: 'not_totaled', value: null, reason: 'mixed_years' });
    // The members still show their own figures and years.
    expect(cellOf(mixed, 1, 'education_spending', 'town/x')).toMatchObject({ state: 'value', value: 1000, year: 'FY2027' });
    expect(cellOf(mixed, 1, 'education_spending', 'town/y')).toMatchObject({ state: 'value', value: 2000, year: 'FY2026' });

    // A missing part wins over mixed years.
    const both = compile({ groupingBudgets: budgetsOf({ ...baseFigs, 'town/x': [2027, 1000] }) }).doc;
    expect(rowOf(both, 1, 'education_spending').group.reason).toBe('part_missing');
  });

  // ---------------------------------------------------------------- tax

  it('homestead_rate: one town gives a value; several give a range with low, high and note varies_by_town; equal rates give a value', () => {
    const r = rowOf(doc, 1, 'homestead_rate');
    expect(r.source).toEqual({ file: 'warehouse/tax-rates/fy2026.yaml', sha256: 'taxhash', label: expect.any(String) });
    expect(r.cells['town/x']).toMatchObject({ state: 'value', value: 1.5, year: 'FY2026', notes: [] });
    // p: Pa Town 1.2, Pb Town 1.9, and "Mt. Pc" matched to "Mount Pc" 1.4.
    expect(r.cells['ud/p-a']).toMatchObject({ state: 'range', value: null, low: 1.2, high: 1.9, year: 'FY2026', notes: ['varies_by_town'] });

    const equal = compile({
      taxRates: taxWith([
        { town: 'Xville', homestead_rate: 1.5 },
        { town: 'Yton', homestead_rate: 1.7 },
        { town: 'Pa Town', homestead_rate: 1.2 },
        { town: 'Pb Town', homestead_rate: 1.2 },
        { town: 'Mount Pc', homestead_rate: 1.2 },
        { town: 'Vton', homestead_rate: 1.1 },
      ]),
    }).doc;
    expect(cellOf(equal, 1, 'homestead_rate', 'ud/p-a')).toMatchObject({ state: 'value', value: 1.2, low: null, high: null, notes: [] });
  });

  it('homestead_rate: a ud member with empty member_towns is not_loaded/no_town_list', () => {
    const reg = withEntity('ud/p-a', { member_towns: [] });
    const r = compile({ registry: reg }).doc;
    expect(cellOf(r, 1, 'homestead_rate', 'ud/p-a')).toMatchObject({ state: 'not_loaded', value: null, reason: 'no_town_list', year: 'FY2026' });
    // A two-record member where only one record has no list is still not a full list.
    const half = compile({ registry: withEntity('ud/p-b', { member_towns: [] }) }).doc;
    expect(cellOf(half, 1, 'homestead_rate', 'ud/p-a')).toMatchObject({ state: 'not_loaded', reason: 'no_town_list' });
  });

  it('homestead_rate: a town missing from the table or with a null rate makes the cell not_published/town_without_rate', () => {
    const missing = compile({ taxRates: taxWith(baseTax.towns.filter((t) => t.town !== 'Pb Town')) }).doc;
    // No low-to-high from the other two towns.
    expect(cellOf(missing, 1, 'homestead_rate', 'ud/p-a')).toMatchObject({
      state: 'not_published',
      value: null,
      low: null,
      high: null,
      reason: 'town_without_rate',
    });
    const nullRate = compile({ taxRates: taxWith(baseTax.towns.map((t) => (t.town === 'Xville' ? { ...t, homestead_rate: null } : t))) }).doc;
    expect(cellOf(nullRate, 1, 'homestead_rate', 'town/x')).toMatchObject({ state: 'not_published', reason: 'town_without_rate' });
    // A rate row with no rate key at all is the same.
    const noKey = compile({ taxRates: taxWith(baseTax.towns.map((t) => (t.town === 'Xville' ? { town: 'Xville' } : t))) }).doc;
    expect(cellOf(noKey, 1, 'homestead_rate', 'town/x').reason).toBe('town_without_rate');
    // Names match with normalizeTown only: an "ID" suffix is not stripped.
    const idName = compile({ taxRates: taxWith(baseTax.towns.map((t) => (t.town === 'Xville' ? { ...t, town: 'Xville ID' } : t))) }).doc;
    expect(cellOf(idName, 1, 'homestead_rate', 'town/x')).toMatchObject({ state: 'not_published', reason: 'town_without_rate' });
  });

  it('homestead_rate: the group cell is the low-to-high across every member town, or not_totaled/part_missing if any member cell is not a value or range', () => {
    expect(rowOf(doc, 1, 'homestead_rate').group).toMatchObject({
      state: 'range',
      value: null,
      low: 1.2,
      high: 1.9,
      year: 'FY2026',
      notes: ['varies_by_town'],
    });
    const gone = compile({ taxRates: taxWith(baseTax.towns.filter((t) => t.town !== 'Yton')) }).doc;
    expect(rowOf(gone, 1, 'homestead_rate').group).toMatchObject({ state: 'not_totaled', value: null, low: null, high: null, reason: 'part_missing' });
    const noList = compile({ registry: withEntity('ud/p-a', { member_towns: [] }) }).doc;
    expect(rowOf(noList, 1, 'homestead_rate').group).toMatchObject({ state: 'not_totaled', reason: 'part_missing' });
    // Every member the same rate: one value.
    const flat = compile({ taxRates: taxWith(baseTax.towns.map((t) => ({ ...t, homestead_rate: 1.3 }))) }).doc;
    expect(rowOf(flat, 1, 'homestead_rate').group).toMatchObject({ state: 'value', value: 1.3, notes: [] });
  });

  // ---------------------------------------------------------------- other rows

  it('not_loaded and state_does_not_publish rows give that state in every member cell and the group cell', () => {
    for (const [id, state] of [
      ['advanced_courses', 'not_loaded'],
      ['work_based', 'state_does_not_publish'],
    ] as const) {
      const r = rowOf(doc, 1, id);
      expect(r.source).toBeNull();
      expect(r.fall_year).toBeNull();
      for (const m of groupOf(doc, 1).members) expect(r.cells[m.key]).toMatchObject({ state, value: null, reason: null, year: null });
      expect(r.group).toMatchObject({ state, value: null, reason: null });
    }
  });

  it('a one-member group has group cells in state hidden with reason one_member, on every row', () => {
    const g2 = groupOf(doc, 2);
    expect(g2.rows).toHaveLength(defs.rows.length);
    for (const r of g2.rows) expect(r.group).toMatchObject({ state: 'hidden', reason: 'one_member', value: null });
    // Its member cells are still there.
    expect(cellOf(doc, 2, 'pupils_live_here', 'town/v')).toMatchObject({ state: 'value', value: 50 });
    // A group of three is not hidden anywhere.
    for (const r of groupOf(doc, 1).rows) expect(r.group.state).not.toBe('hidden');
  });

  it('every value or range cell has a non-null source (its own, else the row\'s) and year', () => {
    let seen = 0;
    for (const g of doc.groups)
      for (const r of g.rows) {
        const cells = [...Object.values(r.cells), r.group, ...r.shared.map((s) => s.cell)];
        for (const c of cells)
          if (c.state === 'value' || c.state === 'range') {
            seen++;
            expect(c.source ?? r.source, `${g.number}/${r.id} source`).not.toBeNull();
            expect(c.year, `${g.number}/${r.id} year`).not.toBeNull();
          }
      }
    expect(seen).toBeGreaterThan(15);
  });

  // ---------------------------------------------------------------- coverage

  it('coverage: lists schools the registry does not know, open schools with no latest row, closed schools with one, no-operator rows (2020 and latest only), and outside schools', () => {
    const { coverage } = compile();
    expect(coverage.latest_file_year).toBe(2026);
    expect(coverage.not_in_registry).toEqual([{ id: 'PS006', name: 'School PS006', years: [2020] }]);
    // PS004 (no operator) and PS012 are open and have no 2026 row. PS002 is closed and has none either: not listed.
    expect(coverage.open_without_latest_row.map((s) => s.id)).toEqual(['PS004', 'PS012']);
    expect(coverage.closed_with_latest_row).toEqual([{ id: 'PS010', name: 'school/s10', closed: '2026-06-30' }]);
    // File year 2020: PS004 is counted in group 1. File year 2021 is not listed.
    expect(coverage.no_operator).toEqual([
      { id: 'PS004', name: 'School PS004', file_year: 2020, count: 40, su: 'su/c', counted_in_group: 1 },
    ]);
    expect(coverage.outside_committees).toEqual([{ id: 'PS007', name: 'School PS007', operator: 'town/out', count: 50 }]);
    expect(coverage).toMatchObject({ skipped_rows: 0, conflicting_school_years: 0, unknown_collections: [] });
  });

  it('coverage: "open" means effective_to is null or later than today', () => {
    const open = (today: string, to: string | null) =>
      compile({ today, registry: withEntity('school/s12', { effective_to: to }) }).coverage.open_without_latest_row.map((s) => s.id);
    expect(open('2026-12-08', '2026-12-09')).toContain('PS012'); // later than today: open
    expect(open('2026-12-08', '2026-12-08')).not.toContain('PS012'); // ends today: closed
    expect(open('2026-12-08', '2026-06-30')).not.toContain('PS012');
    // A school closing after today with a latest row is not "closed with latest row".
    const later = compile({ registry: withEntity('school/s10', { effective_to: '2027-06-30' }) }).coverage;
    expect(later.closed_with_latest_row).toEqual([]);
  });

  it('coverage: an unplaced no-operator school (union in two groups) has counted_in_group null', () => {
    // Put ud/p-a in group 2 as well: su/c now spans two groups, so PS004 is left out of both totals.
    const reg = withEntity('town/v', { supervisory_union: 'su/c' });
    const { coverage, doc: d } = compile({ registry: reg });
    expect(coverage.no_operator.map((n) => [n.id, n.file_year, n.counted_in_group])).toEqual([['PS004', 2020, null]]);
    // Left out of the group total, and the group is marked.
    const e = rowOf(d, 1, 'enrollment_earlier');
    expect(e.group.value).toBe(27);
    expect(e.group.notes).toContain('may_leave_out_closed_schools');
  });
});

// ---------------------------------------------------------------- real data

describe('real data', () => {
  const csvPath = join(PATHS.intake, 'aoe-enrollment/2026-dashboard/Vermont-Education-Dashboard-Enrollment-2004-2026.csv');
  const csvText = readFileSync(csvPath, 'utf8');
  const sha = (text: string): string => createHash('sha256').update(text).digest('hex');
  const registry = readRegistry();
  const groupingsText = readFileSync(PATHS.groupings, 'utf8');
  const groupings = parseYaml(groupingsText) as GroupingsDoc;
  const committees = committeesForCompare(groupings, registry);

  // The budget inputs the way build-data.ts builds them (readBudgets, the edspend records, operativeGroupings).
  const budgets = walkFiles(PATHS.warehouse, (n) => n.endsWith('.yaml') || n.endsWith('.json'))
    .filter((file) => isBudgetRecordPath(rel(file)))
    .map((file) => {
      const text = readFileSync(file, 'utf8');
      // build-data.ts adds `_file` the same way.
      return { ...(file.endsWith('.json') ? JSON.parse(text) : parseYaml(text)), _file: rel(file) } as BudgetInput;
    });
  const edspend = walkFiles(join(PATHS.warehouse, 'aoe-edspend'), (n) => /^fy\d{4}\.yaml$/.test(n)).map(
    (file) => parseYaml(readFileSync(file, 'utf8')) as EdspendRecord,
  );
  const groupingBudgets = buildGroupingBudgets(operativeGroupings(groupings), registry, budgets, prefillSpending(edspend));

  const taxText = readFileSync(join(PATHS.warehouse, 'tax-rates', 'fy2026.yaml'), 'utf8');
  const taxRates = parseYaml(taxText) as CompareInputs['taxRates'];

  const chronicRead = readChronicAbsence(readFileSync(PATHS.vedChronic, 'utf8'));
  const studentRead = readStudentInfo(readFileSync(PATHS.vedStudentInfo, 'utf8'));
  // Only the extracts and sources.json: never the full state files.
  const assessments = readAssessments(PATHS.assessmentDir);

  let doc: GroupCompareDoc;
  let coverage: CompareCoverage;
  // Built once, before the tests (the three files are read here).
  beforeAll(() => {
    ({ doc, coverage } = buildGroupCompare({
    committees,
    rosterSource: { file: rel(PATHS.groupings), sha256: sha(groupingsText), label: "Facilitators' committee list" },
    registry,
    defs: readCompareRows(PATHS.compareRows),
    enrollment: readFallEnrollment(csvText),
    enrollmentSource: { file: rel(csvPath), sha256: sha(csvText), label: 'AOE Vermont Education Dashboard enrollment file' },
    chronic: chronicRead,
    chronicSource: { file: rel(PATHS.vedChronic), sha256: null, label: 'Chronic Absenteeism Download (Agency of Education)' },
    studentInfo: studentRead,
    studentInfoSource: { file: rel(PATHS.vedStudentInfo), sha256: null, label: 'Vermont Education Dashboard: Student Information (Agency of Education)' },
    assessments,
    joint: readJointDistricts(PATHS.jointDistricts),
    groupingBudgets,
    taxRates,
    today: '2026-12-08',
    generated: '2026-12-08T00:00:00Z',
  }));
  });

  it('18 groups, 26 rows each; group 14 group cells are hidden', () => {
    expect(doc.groups).toHaveLength(18);
    for (const g of doc.groups) expect(g.rows, `group ${g.number}`).toHaveLength(26);
    for (const r of groupOf(doc, 14).rows) expect(r.group, r.id).toMatchObject({ state: 'hidden', reason: 'one_member' });
    expect(doc.groups.filter((g) => g.members.length === 1).map((g) => g.number)).toEqual([14]);
  });

  it('group 3 enrollment_latest: group 1383; town/winhall is no_school; town/readsboro is 29', () => {
    expect(rowOf(doc, 3, 'enrollment_latest').group).toMatchObject({ state: 'value', value: 1383, year: '2025-26' });
    expect(cellOf(doc, 3, 'enrollment_latest', 'town/winhall')).toMatchObject({ state: 'no_school', value: null });
    expect(cellOf(doc, 3, 'enrollment_latest', 'town/readsboro')).toMatchObject({ state: 'value', value: 29 });
  });

  it('group 15 enrollment_earlier: group 4142; town/stowe is 336 with the closed-schools note', () => {
    expect(rowOf(doc, 15, 'enrollment_earlier').group).toMatchObject({ state: 'value', value: 4142, year: '2019-20' });
    const stowe = cellOf(doc, 15, 'enrollment_earlier', 'town/stowe');
    expect(stowe).toMatchObject({ state: 'value', value: 336 });
    expect(stowe.notes).toContain('may_leave_out_closed_schools');
  });

  it('fall 2019: groups 15 and 19 show a total above their columns, and the note names the school that explains it', () => {
    const gap = (n: number) => {
      const r = rowOf(doc, n, 'enrollment_earlier');
      const members = Object.values(r.cells).reduce((t, c) => t + (c.value ?? 0), 0);
      const shared = r.shared.reduce((t, s) => t + (s.cell.value ?? 0), 0);
      return { r, gap: r.group.value! - members - shared };
    };
    // PS035 and PS002 now have a district (Task 8), so only Stowe Middle/High and Isle La Motte are left.
    for (const [n, id, count] of [[15, 'PS287', 427], [19, 'PS148', 20]] as const) {
      const { r, gap: g } = gap(n);
      expect(r.group.notes, `group ${n}`).toContain('includes_school_without_district');
      expect(r.group.schools.map((s) => [s.id, s.count]), `group ${n}`).toEqual([[id, count]]);
      expect(g, `group ${n}`).toBe(count);
    }
  });

  it('fall 2019: Addison Central (group 1) and Black River (group 3) sit in their districts, with no note', () => {
    const one = rowOf(doc, 1, 'enrollment_earlier');
    expect(one.group).toMatchObject({ state: 'value', value: 3700, year: '2019-20', schools: [] });
    expect(one.group.notes).not.toContain('includes_school_without_district');
    expect(one.cells['ud/addison-northwest-54']).toMatchObject({ state: 'value', value: 861 }); // 800 + 61
    expect(one.cells['ud/addison-northwest-54']!.schools.map((s) => s.id)).toContain('PS002');
    expect(Object.values(one.cells).reduce((t, c) => t + (c.value ?? 0), 0)).toBe(3700);

    const three = rowOf(doc, 3, 'enrollment_earlier');
    expect(three.group).toMatchObject({ state: 'value', value: 1753, year: '2019-20', notes: [] });
    expect(three.cells['ud/ludlow-mt-holly-83']).toMatchObject({ state: 'value', value: 283, notes: [] }); // 178 + 105
    expect(three.cells['ud/ludlow-mt-holly-83']!.schools.map((s) => s.id)).toContain('PS035');
    expect(rowOf(doc, 7, 'enrollment_earlier').group).toMatchObject({ state: 'value', value: 2784, notes: [] });
    for (const g of doc.groups) expect(rowOf(doc, g.number, 'enrollment_earlier').group.notes, `group ${g.number}`).not.toContain('may_leave_out_closed_schools');
  });

  it('every group, both enrollment rows: the total is the member cells, plus each shared school once, plus the listed schools with no district', () => {
    for (const g of doc.groups) {
      for (const id of ['enrollment_latest', 'enrollment_earlier']) {
        const r = rowOf(doc, g.number, id);
        if (r.group.state !== 'value') continue;
        const members = Object.values(r.cells).reduce((t, c) => t + (c.value ?? 0), 0);
        const shared = new Map(r.shared.map((s) => [s.cell.schools[0]!.id, s.cell.value ?? 0]));
        const sharedSum = [...shared.values()].reduce((t, n) => t + n, 0);
        const own = r.group.schools.reduce((t, s) => t + s.count, 0);
        expect(r.group.value, `group ${g.number} ${id}`).toBe(members + sharedSum + own);
        // The note and the list go together.
        expect(r.group.notes.includes('includes_school_without_district'), `group ${g.number} ${id}`).toBe(r.group.schools.length > 0);
      }
    }
  });

  it('group 12: Jay and Westfield are no_school in their own cells and share a 67-pupil cell', () => {
    const r = rowOf(doc, 12, 'enrollment_latest');
    expect(r.cells['town/jay']).toMatchObject({ state: 'no_school' });
    expect(r.cells['town/westfield']).toMatchObject({ state: 'no_school' });
    expect(r.shared).toHaveLength(1);
    expect(r.shared[0]!.members).toEqual(['town/jay', 'town/westfield']);
    expect(r.shared[0]!.cell).toMatchObject({ state: 'value', value: 67, notes: ['shared_school'] });
    expect(r.group.value).toBe(3124);
  });

  it('every value or range cell has a source (its own, else the row\'s) and a year', () => {
    for (const g of doc.groups)
      for (const r of g.rows)
        for (const c of [...Object.values(r.cells), r.group, ...r.shared.map((s) => s.cell)])
          if (c.state === 'value' || c.state === 'range') {
            expect(c.source ?? r.source, `${g.number}/${r.id}`).not.toBeNull();
            expect(c.year, `${g.number}/${r.id}`).not.toBeNull();
          }
  });

  it('spending: every member figure names a real file on disk, never a directory', () => {
    let n = 0;
    for (const g of doc.groups)
      for (const [key, c] of Object.entries(rowOf(doc, g.number, 'education_spending').cells)) {
        if (c.state !== 'value') continue;
        n++;
        const src = c.source ?? rowOf(doc, g.number, 'education_spending').source;
        expect(src, `${g.number}/${key}`).not.toBeNull();
        const path = join(REPO_ROOT, src!.file);
        expect(src!.file.endsWith('/'), src!.file).toBe(false);
        expect(existsSync(path) && statSync(path).isFile(), src!.file).toBe(true);
        expect(src!.label).not.toMatch(/Data Request|#853/);
        expect(src!.label).toContain(c.year!);
      }
    expect(n).toBeGreaterThan(80);
  });

  it('spending: every budget-based figure says what stage its budget was at; the state-stated ones say nothing of the kind', () => {
    const count: Record<string, number> = {};
    for (const g of doc.groups)
      for (const [key, c] of Object.entries(rowOf(doc, g.number, 'education_spending').cells)) {
        if (c.state !== 'value') continue;
        const label = c.source!.label;
        if (c.source!.file.startsWith('warehouse/aoe-edspend/')) {
          expect(label, `${g.number}/${key}`).not.toMatch(/approved|voters|proposed|spent/);
          count['state'] = (count['state'] ?? 0) + 1;
          continue;
        }
        const stage = /\((?:two records added; )?(approved|the budget voters were asked to vote on[^)]*|a proposed budget[^)]*|what was spent[^)]*)\)$/.exec(label)?.[1];
        expect(stage, `${g.number}/${key}: ${label}`).toBeDefined();
        const word = stage!.startsWith('approved') ? 'approved' : stage!.startsWith('the budget voters') ? 'warned' : stage!.startsWith('a proposed') ? 'proposed' : 'actual';
        count[word] = (count[word] ?? 0) + 1;
      }
    console.log('spending cells by stage:', JSON.stringify(count));
    expect(count).toEqual({ state: 97, approved: 1, warned: 18 });
  });

  it('spending: figures are a mix of FY2025, FY2026 and FY2027, each with its own year; mixed-year groups are not totaled', () => {
    const years = new Set<string>();
    for (const g of doc.groups)
      for (const c of Object.values(rowOf(doc, g.number, 'education_spending').cells)) if (c.state === 'value') years.add(c.year!);
    expect([...years].sort()).toEqual(['FY2025', 'FY2026', 'FY2027']);

    const mixed = doc.groups.filter((g) => rowOf(doc, g.number, 'education_spending').group.reason === 'mixed_years');
    expect(mixed.length).toBeGreaterThan(0);
    for (const g of mixed) expect(rowOf(doc, g.number, 'education_spending').group).toMatchObject({ state: 'not_totaled', value: null });

    for (const g of doc.groups) {
      const r = rowOf(doc, g.number, 'education_spending');
      if (r.group.state === 'value') {
        const cells = Object.values(r.cells);
        expect(cells.every((c) => c.state === 'value'), `group ${g.number}`).toBe(true);
        expect(new Set(cells.map((c) => c.year)).size).toBe(1);
        expect(r.group.year).toBe(cells[0]!.year);
        expect(r.group.value).toBe(cells.reduce((t, c) => t + (c.value ?? 0), 0));
      }
    }
  });

  it('tax: exactly 4 cells not_loaded/no_town_list and 4 not_published/town_without_rate', () => {
    const noList: string[] = [];
    const noRate: string[] = [];
    for (const g of doc.groups)
      for (const [key, c] of Object.entries(rowOf(doc, g.number, 'homestead_rate').cells)) {
        if (c.state === 'not_loaded' && c.reason === 'no_town_list') noList.push(`${g.number}:${key}`);
        if (c.state === 'not_published' && c.reason === 'town_without_rate') noRate.push(`${g.number}:${key}`);
      }
    expect(noList).toHaveLength(4);
    expect(noRate).toHaveLength(4);
    // West River A, Lamoille North A, Hazen Union and North Country Union Junior High have no town list.
    expect(noList.sort()).toEqual([
      '12:ud/north-country-union-junior-high',
      '15:ud/hazen-union-high-26',
      '15:ud/lamoille-north-modified-a-058',
      '5:ud/west-river-valley-union-education-district-a-72',
    ]);
    // The towns the table does not list under that name: BENNINGTON ID, BRADFORD ID, BARTON ID, UNDERHILL TOWN.
    expect(noRate.sort()).toEqual([
      '10:ud/oxbow-91',
      '12:ud/lake-region-union-elementary-middle',
      '13:ud/mount-mansfield-401',
      '4:ud/southwest-vermont-union-elementary-87',
    ]);
    // The row's year is FY2026.
    expect(cellOf(doc, 3, 'homestead_rate', 'town/winhall').year).toBe('FY2026');
  });

  it('coverage: 33 not_in_registry, 8 open_without_latest_row, 7 closed_with_latest_row, 2 no_operator rows for file year 2020 (PS148, PS287), 4 outside_committees, 0 skipped, 0 conflicts, no unknown collections', () => {
    expect(coverage.latest_file_year).toBe(2026);
    expect(coverage.not_in_registry).toHaveLength(33);
    expect(coverage.open_without_latest_row).toHaveLength(8);
    expect(coverage.closed_with_latest_row).toHaveLength(7);
    expect(coverage.no_operator.map((n) => n.id).sort()).toEqual(['PS148', 'PS287']);
    expect(coverage.no_operator.every((n) => n.file_year === 2020)).toBe(true);
    expect(coverage.outside_committees).toHaveLength(4);
    expect(coverage.skipped_rows).toBe(0);
    expect(coverage.conflicting_school_years).toBe(0);
    expect(coverage.unknown_collections).toEqual([]);
  });
  // ---------------------------------------------------------------- stage 2: the seven rows

  const STAGE_2_ROWS = [
    'chronic_absence',
    'chronic_absence_earlier',
    'chronic_absence_union',
    'attendance',
    'attendance_earlier',
    'graduation',
    'graduation_earlier',
  ];
  /** A group's union shared cell, found by the union's AOE id (through the registry, never by name). */
  const unionCell = (n: number, rowId: string, aoeId: string) => {
    const committee = committees.find((c) => c.number === n)!;
    const u = unionsOfGroup(committee, committees, registry).find((x) => x.aoe_org_id === aoeId);
    if (!u) throw new Error(`group ${n} has no union ${aoeId}`);
    const s = rowOf(doc, n, rowId).shared.find((x) => x.members.join() === u.members.join());
    if (!s) throw new Error(`group ${n} ${rowId}: no shared cell for ${aoeId}`);
    return s;
  };

  it('every group has the seven stage 2 rows', () => {
    for (const g of doc.groups) for (const id of STAGE_2_ROWS) expect(g.rows.some((r) => r.id === id), `group ${g.number} ${id}`).toBe(true);
  });

  it('chronic_absence 2025-26: across all groups 53 member cells are value, 47 withheld, 16 no_school', () => {
    const states: Record<string, number> = {};
    for (const g of doc.groups) {
      const r = rowOf(doc, g.number, 'chronic_absence');
      expect(r).toMatchObject({ school_year: '2025-26', year: 'latest', unit: 'percent' });
      for (const c of Object.values(r.cells)) states[c.state] = (states[c.state] ?? 0) + 1;
    }
    expect(states).toEqual({ value: 53, withheld: 47, no_school: 16 });
  });

  it('chronic_absence 2025-26, group 1: Addison Northwest is 85/773; Addison Central is withheld for 4 of its 8 schools; Mt. Abraham for 1 of 5; the group cell is cannot_be_totaled for 5 of 17 schools', () => {
    const cell = (key: string) => cellOf(doc, 1, 'chronic_absence', key);
    expect(cell('ud/addison-northwest-54').state).toBe('value');
    expect(cell('ud/addison-northwest-54').value).toBeCloseTo(85 / 773, 10);
    const ac = cell('ud/addison-central-55');
    expect(ac).toMatchObject({ state: 'withheld', value: null, withheld_schools: 4 });
    expect(ac.schools).toHaveLength(8);
    expect(ac.schools.filter((s) => s.rate_state === 'withheld')).toHaveLength(4);
    const ma = cell('ud/mt-abraham-61');
    expect(ma).toMatchObject({ state: 'withheld', value: null, withheld_schools: 1 });
    expect(ma.schools).toHaveLength(5);
    const g = rowOf(doc, 1, 'chronic_absence').group;
    expect(g).toMatchObject({ state: 'cannot_be_totaled', reason: 'part_withheld', value: null, withheld_schools: 5 });
    expect(g.schools).toHaveLength(17);
  });

  it('chronic_absence 2025-26, group 12: Jay and Westfield share one cell, 17/68', () => {
    const r = rowOf(doc, 12, 'chronic_absence');
    expect(r.shared).toHaveLength(1);
    expect(r.shared[0]!.members).toEqual(['town/jay', 'town/westfield']);
    expect(r.shared[0]!.cell).toMatchObject({ state: 'value', notes: ['shared_school'] });
    expect(r.shared[0]!.cell.value).toBeCloseTo(17 / 68, 10);
    expect(r.cells['town/jay']).toMatchObject({ state: 'no_school' });
    expect(r.cells['town/westfield']).toMatchObject({ state: 'no_school' });
  });

  it('chronic_absence 2025-26, group 15: Stowe is 74/698', () => {
    const stowe = cellOf(doc, 15, 'chronic_absence', 'town/stowe');
    expect(stowe.state).toBe('value');
    expect(stowe.value).toBeCloseTo(74 / 698, 10);
  });

  it('chronic_absence_earlier is 2018-19 with basis anchor; group 18 is 1348/7013; group 13 carries may_leave_out_closed_schools', () => {
    for (const g of doc.groups) {
      expect(rowOf(doc, g.number, 'chronic_absence_earlier'), `group ${g.number}`).toMatchObject({
        school_year: '2018-19',
        year: 'earlier',
        earlier_basis: 'anchor',
      });
    }
    const g18 = rowOf(doc, 18, 'chronic_absence_earlier').group;
    expect(g18.state).toBe('value');
    expect(g18.value).toBeCloseTo(1348 / 7013, 10);
    expect(rowOf(doc, 13, 'chronic_absence_earlier').group.notes).toContain('may_leave_out_closed_schools');
  });

  it('chronic_absence_union 2025-26: 43 of the 50 unions have a figure and 7 are withheld; Mt. Abraham (SU001) and North Country (SU031) are withheld', () => {
    const byUnion = new Map<string, string>();
    for (const c of committees) {
      const unions = unionsOfGroup(c, committees, registry);
      const r = rowOf(doc, c.number, 'chronic_absence_union');
      expect(r.shared, `group ${c.number}`).toHaveLength(unions.length);
      unions.forEach((u, i) => {
        const s = r.shared[i]!;
        expect(s.members).toEqual(u.members);
        expect(s.label).toBe(u.name);
        expect(s.cell.schools).toEqual([]);
        const prior = byUnion.get(u.aoe_org_id);
        // A union in two groups has the same figure in both.
        if (prior !== undefined) expect(s.cell.state, u.aoe_org_id).toBe(prior);
        byUnion.set(u.aoe_org_id, s.cell.state);
      });
      for (const m of Object.values(r.cells)) expect(m.state).toBe('shown_in_union');
    }
    expect(byUnion.size).toBe(50);
    const counts: Record<string, number> = {};
    for (const st of byUnion.values()) counts[st] = (counts[st] ?? 0) + 1;
    expect(counts).toEqual({ value: 43, withheld: 7 });
    expect(byUnion.get('SU001')).toBe('withheld');
    expect(byUnion.get('SU031')).toBe('withheld');
  });

  it('a union with members in another group says so on every union row, and the chronic union group cell is not totaled', () => {
    // Two Rivers (group 3) has members in group 7.
    for (const id of ['chronic_absence_union', 'attendance', 'graduation']) {
      const tr = rowOf(doc, 3, id).shared.filter((s) => s.cell.notes.includes('union_in_other_groups'));
      expect(tr.length, id).toBeGreaterThan(0);
      for (const s of tr) expect(s.cell.other_groups!.length).toBeGreaterThan(0);
    }
    expect(rowOf(doc, 3, 'chronic_absence_union').group).toMatchObject({ state: 'not_totaled', reason: 'union_outside_group', value: null });
  });

  it('attendance 2025-26, group 1: three single-member unions at 0.94470618, 0.946164057, 0.939795214; the group cell is not_totaled/rate_only', () => {
    const r = rowOf(doc, 1, 'attendance');
    expect(r).toMatchObject({ school_year: '2025-26', year: 'latest' });
    expect(r.shared).toHaveLength(3);
    for (const s of r.shared) {
      expect(s.members).toHaveLength(1);
      expect(s.cell.notes).toEqual(['whole_union']);
      expect(s.cell.schools.length).toBeGreaterThan(0);
    }
    expect(r.shared.map((s) => s.cell.value!).sort((a, b) => a - b)).toEqual([0.939795214, 0.94470618, 0.946164057]);
    expect(r.group).toMatchObject({ state: 'not_totaled', reason: 'rate_only', value: null });
  });

  it('attendance 2025-26, group 12: North Country spans 14 members at 0.89178631', () => {
    const nc = unionCell(12, 'attendance', 'SU031');
    expect(nc.members).toHaveLength(14);
    expect(nc.cell).toMatchObject({ state: 'value', value: 0.89178631, year: '2025-26' });
  });

  it('graduation: 2025-26 Mt. Abraham 0.8921; 2018-19 Mt. Abraham 0.859000027 (old label)', () => {
    expect(unionCell(1, 'graduation', 'SU001').cell).toMatchObject({ state: 'value', value: 0.8921, year: '2025-26' });
    expect(unionCell(1, 'graduation_earlier', 'SU001').cell).toMatchObject({ state: 'value', value: 0.859000027, year: '2018-19' });
    expect(rowOf(doc, 1, 'graduation_earlier')).toMatchObject({ school_year: '2018-19', earlier_basis: 'anchor' });
  });

  it('a union with no 2018-19 row under its own id is not_published; the old id SU041 is never matched', () => {
    // SU041 has 2018-19 rows in both files, and no union in the registry has that id now.
    expect(chronicRead.unions.has('SU041|2019')).toBe(true);
    expect([...registry.values()].some((e) => e.aoe_org_id === 'SU041')).toBe(false);
    let missing = 0;
    for (const measure of ['attendance', 'graduation'] as const) {
      for (const c of committees) {
        for (const u of unionsOfGroup(c, committees, registry)) {
          const s = unionCell(c.number, `${measure}_earlier`, u.aoe_org_id);
          const has = studentRead.unions.has(`${measure}|${u.aoe_org_id}|2019`);
          expect(s.cell.state, `${measure} ${u.aoe_org_id}`).toBe(has ? 'value' : 'not_published');
          if (!has) missing++;
        }
      }
    }
    expect(missing).toBeGreaterThan(0);
  });

  it('group 14: every group cell on the seven rows is hidden', () => {
    for (const id of STAGE_2_ROWS) expect(rowOf(doc, 14, id).group, id).toMatchObject({ state: 'hidden', reason: 'one_member' });
  });

  it('coverage.datasets has three entries; chronic: latest 2026, earlier 2019, 283 schools, 68 withheld, not_in_registry PS338, PS368, PS393', () => {
    expect(coverage.datasets.map((d) => d.dataset)).toEqual(['Chronic Absenteeism', 'Student Information', 'Assessment']);
    const c = coverage.datasets[0]!;
    expect(c).toMatchObject({ latest_file_year: 2026, earlier_file_year: 2019, schools_latest: 283, withheld_latest: 68 });
    expect(c.not_in_registry.map((s) => s.id)).toEqual(['PS338', 'PS368', 'PS393']);
    expect(coverage.datasets[1]).toMatchObject({ latest_file_year: 2026, earlier_file_year: 2019 });
  });

  // ---------------------------------------------------------------- stage 3: the six state test rows

  const STAGE_3_ROWS = ['ela_goal', 'ela_goal_union', 'ela_goal_union_earlier', 'math_goal', 'math_goal_union', 'math_goal_union_earlier'];
  /** The union cell of the union a member sits in. */
  const unionCellOf = (n: number, rowId: string, memberKey: string) => {
    const s = rowOf(doc, n, rowId).shared.find((x) => x.members.includes(memberKey));
    if (!s) throw new Error(`group ${n} ${rowId}: no union cell holds ${memberKey}`);
    return s.cell;
  };
  const rate = (c: CompareCell, n: number, d: number) => {
    expect(c.state).toBe('value');
    expect(c.value).toBeCloseTo(n / d, 12);
  };
  /** Every union's cell on a union row, once per union (a union in two groups must read the same in both). */
  const unionStates = (rowId: string): Map<string, CompareCell> => {
    const byUnion = new Map<string, CompareCell>();
    for (const c of committees) {
      const unions = unionsOfGroup(c, committees, registry);
      const r = rowOf(doc, c.number, rowId);
      expect(r.shared, `group ${c.number} ${rowId}`).toHaveLength(unions.length);
      unions.forEach((u, i) => {
        const s = r.shared[i]!;
        expect(s.members).toEqual(u.members);
        expect(s.label).toBe(u.name);
        expect(s.cell.schools).toEqual([]);
        const prior = byUnion.get(u.aoe_org_id);
        if (prior !== undefined) expect(s.cell, `${rowId} ${u.aoe_org_id}`).toEqual({ ...prior, notes: s.cell.notes, other_groups: s.cell.other_groups });
        byUnion.set(u.aoe_org_id, s.cell);
      });
      for (const m of Object.values(r.cells)) expect(m.state).toBe('shown_in_union');
    }
    return byUnion;
  };
  const tally = (cells: Iterable<CompareCell>): Record<string, number> => {
    const out: Record<string, number> = {};
    for (const c of cells) out[c.state] = (out[c.state] ?? 0) + 1;
    return out;
  };

  it('every group has the six state test rows, each with its year and its own extract as source', () => {
    for (const g of doc.groups) {
      for (const id of STAGE_3_ROWS) {
        const r = rowOf(doc, g.number, id);
        const fy = id.endsWith('_earlier') ? 2024 : 2026;
        expect(r, `group ${g.number} ${id}`).toMatchObject({
          school_year: fy === 2024 ? '2023-24' : '2025-26',
          unit: 'percent',
          dataset: 'Assessment',
          earlier_basis: fy === 2024 ? 'after_pandemic' : null,
        });
        expect(r.source!.file).toBe(`warehouse/aoe-assessment/${fy}-all-students-ela-math.csv`);
      }
    }
    const s26 = rowOf(doc, 1, 'ela_goal').source!;
    expect(s26.sha256).toBe('263406663117134162324e7007968cef6472facce3e7687589147fe6abfbd60c');
    expect(s26.extract_sha256).toBe('275dde18e17f17a0befc0534dd2e8d7dbfd87d94373e03ca6a08999509c1c9b2');
    expect(s26.label).toBe('Vermont Education Dashboard: Assessment 2025-26 (Agency of Education), https://education.vermont.gov/accountability-data/vermont-education-dashboard/ved-assessment; full file rows.csv, file fingerprint (sha256) 263406663117…');
    const s24 = rowOf(doc, 1, 'ela_goal_union_earlier').source!;
    expect(s24.sha256).toBe('57ba53f7d7b8b790aac6ebecf643841526e8e4728bd6e79033a520b71b6f82da');
    expect(s24.extract_sha256).toBe('94ee27706a6b0276c8775ad9f806299b51b1c2a8a6b7d348f03ca58a6d61338e');
    // Only the state test rows link to an extract: every other row's source has no extract hash.
    for (const g of doc.groups) {
      for (const r of g.rows) {
        if (STAGE_3_ROWS.includes(r.id)) continue;
        for (const src of [r.source, ...Object.values(r.cells).map((c) => c.source), ...r.shared.map((s) => s.cell.source), r.group.source]) {
          if (src) expect(src, `group ${g.number} ${r.id}`).not.toHaveProperty('extract_sha256');
        }
      }
    }
    expect(s24.label).toBe('Vermont Education Dashboard: Assessment 2023-24 (Agency of Education), https://education.vermont.gov/document/vermont-education-dashboard-2024-dataset-assessment; full file Assessment 2024.zip, file fingerprint (sha256) 57ba53f7d7b8…');
  });

  it('ela_goal 2025-26: 58 member cells are value, 42 withheld, 16 no_school; group cells: 2 value, 15 cannot_be_totaled, 1 hidden', () => {
    expect(tally(doc.groups.flatMap((g) => Object.values(rowOf(doc, g.number, 'ela_goal').cells)))).toEqual({ value: 58, withheld: 42, no_school: 16 });
    expect(tally(doc.groups.map((g) => rowOf(doc, g.number, 'ela_goal').group))).toEqual({ value: 2, cannot_be_totaled: 15, hidden: 1 });
  });

  it('ela_goal 2025-26: Addison Northwest 229/425; Stowe 299/376; Addison Central withheld for 3 of 8 schools; group 18 is 1907/3151; the Jay/Westfield shared cell is withheld', () => {
    rate(cellOf(doc, 1, 'ela_goal', 'ud/addison-northwest-54'), 229, 425);
    rate(cellOf(doc, 15, 'ela_goal', 'town/stowe'), 299, 376);
    const ac = cellOf(doc, 1, 'ela_goal', 'ud/addison-central-55');
    expect(ac).toMatchObject({ state: 'withheld', value: null, withheld_schools: 3 });
    expect(ac.schools).toHaveLength(8);
    expect(ac.schools.filter((s) => s.rate_state === 'withheld')).toHaveLength(3);
    rate(rowOf(doc, 18, 'ela_goal').group, 1907, 3151);
    const r12 = rowOf(doc, 12, 'ela_goal');
    expect(r12.shared).toHaveLength(1);
    expect(r12.shared[0]!.members).toEqual(['town/jay', 'town/westfield']);
    expect(r12.shared[0]!.cell).toMatchObject({ state: 'withheld', value: null, notes: ['shared_school'] });
  });

  it('math_goal 2025-26: Addison Northwest 189/427; Stowe 254/377; group 18 is 1544/3146', () => {
    rate(cellOf(doc, 1, 'math_goal', 'ud/addison-northwest-54'), 189, 427);
    rate(cellOf(doc, 15, 'math_goal', 'town/stowe'), 254, 377);
    rate(rowOf(doc, 18, 'math_goal').group, 1544, 3146);
  });

  it('ela_goal_union 2025-26: 48 of 50 unions have a figure, 2 are withheld; Addison Northwest 231/427; North Country 474/1209', () => {
    const byUnion = unionStates('ela_goal_union');
    expect(byUnion.size).toBe(50);
    expect(tally(byUnion.values())).toEqual({ value: 48, withheld: 2 });
    rate(unionCellOf(1, 'ela_goal_union', 'ud/addison-northwest-54'), 231, 427);
    rate(byUnion.get('SU031')!, 474, 1209);
  });

  it('ela_goal_union 2025-26, group 1: the group cell is 995/1809', () => {
    // 497/826 + 231/427 + 267/556
    expect(rowOf(doc, 1, 'ela_goal_union').shared).toHaveLength(3);
    rate(rowOf(doc, 1, 'ela_goal_union').group, 995, 1809);
  });

  it('math_goal_union 2025-26: Addison Northwest 189/429; North Country 401/1207', () => {
    const byUnion = unionStates('math_goal_union');
    expect(byUnion.size).toBe(50);
    rate(unionCellOf(1, 'math_goal_union', 'ud/addison-northwest-54'), 189, 429);
    rate(byUnion.get('SU031')!, 401, 1207);
  });

  it('ela_goal_union_earlier is 2023-24 with basis after_pandemic: 41 unions have a figure and 9 are withheld; Addison Northwest is the value 223/411; North Country is a range from 491/1235 to 501/1235 with note rounded_in_source', () => {
    expect(rowOf(doc, 1, 'ela_goal_union_earlier')).toMatchObject({ school_year: '2023-24', year: 'earlier', earlier_basis: 'after_pandemic' });
    const byUnion = unionStates('ela_goal_union_earlier');
    expect(byUnion.size).toBe(50);
    const t = tally(byUnion.values());
    expect((t['value'] ?? 0) + (t['range'] ?? 0)).toBe(41);
    expect(t['withheld']).toBe(9);
    rate(unionCellOf(1, 'ela_goal_union_earlier', 'ud/addison-northwest-54'), 223, 411);
    const nc = byUnion.get('SU031')!;
    expect(nc).toMatchObject({ state: 'range', value: null, year: '2023-24' });
    expect(nc.notes).toContain('rounded_in_source');
    expect(nc.low).toBeCloseTo(491 / 1235, 12);
    expect(nc.high).toBeCloseTo(501 / 1235, 12);
  });

  it('math_goal_union_earlier: 40 with a figure, 10 withheld; Addison Northwest 178/411; North Country 332/1236 to 346/1236', () => {
    const byUnion = unionStates('math_goal_union_earlier');
    expect(byUnion.size).toBe(50);
    const t = tally(byUnion.values());
    expect((t['value'] ?? 0) + (t['range'] ?? 0)).toBe(40);
    expect(t['withheld']).toBe(10);
    rate(unionCellOf(1, 'math_goal_union_earlier', 'ud/addison-northwest-54'), 178, 411);
    const nc = byUnion.get('SU031')!;
    expect(nc).toMatchObject({ state: 'range', notes: expect.arrayContaining(['rounded_in_source']) });
    expect(nc.low).toBeCloseTo(332 / 1236, 12);
    expect(nc.high).toBeCloseTo(346 / 1236, 12);
  });

  it('group 14: every group cell on the six rows is hidden', () => {
    for (const id of STAGE_3_ROWS) expect(rowOf(doc, 14, id).group, id).toMatchObject({ state: 'hidden', reason: 'one_member' });
  });

  it('every group, both district rows: a value group total is the sum of its visible parts (member cells, each shared school once, the listed schools with no district)', () => {
    let checked = 0;
    for (const g of doc.groups) {
      for (const id of ['ela_goal', 'math_goal']) {
        const r = rowOf(doc, g.number, id);
        if (r.group.state !== 'value') continue;
        const parts = [...Object.values(r.cells).flatMap((c) => c.schools), ...r.shared.flatMap((s) => s.cell.schools), ...r.group.schools];
        // No school is behind two parts.
        expect(new Set(parts.map((s) => s.id)).size, `group ${g.number} ${id}`).toBe(parts.length);
        for (const s of parts) expect(s.rate_state, `group ${g.number} ${id} ${s.id}`).toBe('value');
        const tested = parts.reduce((t, s) => t + s.count, 0);
        const met = parts.reduce((t, s) => t + Math.round(s.rate! * s.count), 0);
        expect(r.group.value, `group ${g.number} ${id}`).toBeCloseTo(met / tested, 12);
        // Each member's value is its own schools' sum too.
        for (const [key, c] of Object.entries(r.cells)) {
          if (c.state !== 'value') continue;
          const t = c.schools.reduce((n, s) => n + s.count, 0);
          const m = c.schools.reduce((n, s) => n + Math.round(s.rate! * s.count), 0);
          expect(c.value, `group ${g.number} ${id} ${key}`).toBeCloseTo(m / t, 12);
        }
        checked++;
      }
    }
    expect(checked).toBeGreaterThan(0);
  });

  it('every group, all four union rows: a value or range group total is the sum of its unions, counted from the extract', () => {
    let checked = 0;
    for (const g of doc.groups) {
      const committee = committees.find((c) => c.number === g.number)!;
      for (const id of ['ela_goal_union', 'math_goal_union', 'ela_goal_union_earlier', 'math_goal_union_earlier']) {
        const r = rowOf(doc, g.number, id);
        if (r.group.state !== 'value' && r.group.state !== 'range') continue;
        const fy = id.endsWith('_earlier') ? 2024 : 2026;
        const read = assessments.find((a) => a.read.file_year === fy)!.read;
        const subject = id.startsWith('ela') ? 'ela' : 'math';
        let low = 0;
        let high = 0;
        let tested = 0;
        for (const u of unionsOfGroup(committee, committees, registry)) {
          // The union's figure per test, from any one school whose registry union this is.
          const tests = new Map<string, { low: number; high: number; tested: number }>();
          for (const e of registry.values()) {
            if (e.type !== 'school' || e.supervisory_union !== u.slug || !e.aoe_org_id) continue;
            for (const [t, c] of read.schools.get(`${subject}|${e.aoe_org_id}`)?.union_grades ?? []) {
              tests.set(t, { low: c.low!, high: c.high!, tested: c.tested! });
            }
          }
          for (const c of tests.values()) {
            low += c.low;
            high += c.high;
            tested += c.tested;
          }
        }
        if (r.group.state === 'value') {
          expect(low, `group ${g.number} ${id}`).toBe(high);
          expect(r.group.value, `group ${g.number} ${id}`).toBeCloseTo(low / tested, 12);
        } else {
          expect(r.group.low, `group ${g.number} ${id}`).toBeCloseTo(low / tested, 12);
          expect(r.group.high, `group ${g.number} ${id}`).toBeCloseTo(high / tested, 12);
          expect(r.group.notes).toContain('rounded_in_source');
        }
        checked++;
      }
    }
    expect(checked).toBeGreaterThan(0);
  });

  it('coverage.datasets Assessment: latest 2026, earlier 2024, 276 schools; withheld = schools with any English or math grade hidden', () => {
    const a = coverage.datasets.find((d) => d.dataset === 'Assessment')!;
    expect(a).toMatchObject({ latest_file_year: 2026, earlier_file_year: 2024, schools_latest: 276, not_in_registry: [] });
    // Counted straight from the 2026 extract.
    const read = assessments.find((x) => x.read.file_year === 2026)!.read;
    const hidden = new Set<string>();
    for (const [key, s] of read.schools) for (const c of s.grades.values()) if (c.tested === null) hidden.add(key.split('|')[1]!);
    console.log('assessment schools withheld (2025-26):', hidden.size);
    expect(a.withheld_latest).toBe(hidden.size);
    expect(hidden.size).toBeGreaterThan(0);
  });
});
