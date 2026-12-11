import { describe, expect, it } from 'vitest';

import type { Registry, RegistryEntity } from '../registry/types.ts';
import type { ChronicRead } from './chronic-read.ts';
import { chronicRow, chronicUnionRow, unionRateRow, type MeasureContext } from './measure-rows.ts';
import { committeesForCompare } from './rollup.ts';
import type { RateValue, StudentInfoRead } from './student-info-read.ts';
import type { CommitteeForCompare, CompareRow, CompareRowDef, JointDistrict, SourceRef } from './types.ts';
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
//         su/d SU004 (z) | su/e SU005 (k) | su/new SU099 (l: a current union with no 2018-19 row;
//         its schools sat in SU041 then, an id the registry no longer has).
// Group 1: X, Y, P.  Group 2: V alone.  Group 3: W, Z.  Group 4: K, L.
// sd/xy-joint is run jointly by x and y; school PS011 has no operator, its union su/a is wholly in group 1.
const world: RegistryEntity[] = [
  ent('su/a', 'su', { aoe_org_id: 'SU001', name: 'A Union' }),
  ent('su/b', 'su', { aoe_org_id: 'SU002', name: 'B Union' }),
  ent('su/c', 'su', { aoe_org_id: 'SU003', name: 'C Union' }),
  ent('su/d', 'su', { aoe_org_id: 'SU004', name: 'D Union' }),
  ent('su/e', 'su', { aoe_org_id: 'SU005', name: 'E Union' }),
  ent('su/new', 'su', { aoe_org_id: 'SU099', name: 'Old Union' }), // same name as the old id's union: never matched by it
  ent('town/x', 'town', { supervisory_union: 'su/a' }),
  ent('town/y', 'town', { supervisory_union: 'su/a' }),
  ent('ud/p', 'ud', { supervisory_union: 'su/c' }),
  ent('town/v', 'town', { supervisory_union: 'su/b' }),
  ent('town/w', 'town', { supervisory_union: 'su/c' }),
  ent('town/z', 'town', { supervisory_union: 'su/d' }),
  ent('town/k', 'town', { supervisory_union: 'su/e' }),
  ent('town/l', 'town', { supervisory_union: 'su/new' }),
  ent('sd/xy-joint', 'sd', { supervisory_union: 'su/a' }),
  ent('school/x1', 'school', { aoe_org_id: 'PS001', operated_by: 'town/x' }),
  ent('school/x2', 'school', { aoe_org_id: 'PS002', operated_by: 'town/x' }),
  ent('school/y1', 'school', { aoe_org_id: 'PS003', operated_by: 'town/y' }),
  ent('school/j', 'school', { aoe_org_id: 'PS004', operated_by: 'sd/xy-joint' }),
  ent('school/p1', 'school', { aoe_org_id: 'PS005', operated_by: 'ud/p' }),
  ent('school/v1', 'school', { aoe_org_id: 'PS006', operated_by: 'town/v' }),
  ent('school/w1', 'school', { aoe_org_id: 'PS007', operated_by: 'town/w' }),
  ent('school/z1', 'school', { aoe_org_id: 'PS008', operated_by: 'town/z' }),
  ent('school/k1', 'school', { aoe_org_id: 'PS009', operated_by: 'town/k' }),
  ent('school/l1', 'school', { aoe_org_id: 'PS010', operated_by: 'town/l' }),
  ent('school/n', 'school', { aoe_org_id: 'PS011', operated_by: null }),
];
const registry: Registry = new Map(world.map((e) => [e.slug, e]));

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

const SRC: SourceRef = { file: 'intake/x.csv', sha256: 'abc', label: 'X' };

const def = (over: Partial<CompareRowDef>): CompareRowDef => ({
  id: 'chronic_absence',
  heading: 'doing',
  label: 'Missed',
  source: 'chronic_absence',
  dataset: 'Chronic Absenteeism',
  timing: 'full_year',
  unit: 'percent',
  subject: null,
  measure: null,
  year: 'latest',
  ...over,
});
const CHRONIC = def({});
const CHRONIC_EARLIER = def({ id: 'chronic_absence_earlier', year: 'earlier' });
const CHRONIC_UNION = def({ id: 'chronic_absence_union', source: 'chronic_absence_union' });
const CHRONIC_UNION_EARLIER = def({ id: 'chronic_absence_union_earlier', source: 'chronic_absence_union', year: 'earlier' });
const ATTENDANCE = def({ id: 'attendance', source: 'union_rate', measure: 'attendance', dataset: 'Student Information' });
const ATTENDANCE_EARLIER = def({ id: 'attendance_earlier', source: 'union_rate', measure: 'attendance', year: 'earlier', dataset: 'Student Information' });

// ---------------------------------------------------------------- reads

type Counts = readonly [number | null, number | null];
type SchoolRow = readonly [id: string, fy: number, counts: Counts, su: string];
type UnionRow = readonly [su: string, fy: number, counts: Counts];

const chronicOf = (schools: readonly SchoolRow[], unions: readonly UnionRow[]): ChronicRead => {
  const years = new Set<number>();
  for (const [, fy] of schools) years.add(fy);
  for (const [, fy] of unions) years.add(fy);
  return {
    schools: new Map(
      schools.map(([id, fy, [absent, not_absent], su]) => [`${id}|${fy}`, { absent, not_absent, su, name: `School ${id}` }]),
    ),
    unions: new Map(unions.map(([su, fy, [absent, not_absent]]) => [`${su}|${fy}`, { absent, not_absent }])),
    years: [...years].sort((a, b) => a - b),
    one_sided_rows: 0,
  };
};

const W: Counts = [null, null]; // withheld

const baseSchools: SchoolRow[] = [
  // 2025-26 (file year 2026)
  ['PS001', 2026, [100, 0], 'SU001'], // x: 100 of 100
  ['PS002', 2026, [0, 900], 'SU001'], // x: 0 of 900
  ['PS003', 2026, W, 'SU001'], // y: withheld
  ['PS004', 2026, [20, 80], 'SU001'], // joint x+y
  ['PS005', 2026, [30, 70], 'SU003'], // p
  ['PS011', 2026, [12, 88], 'SU001'], // no operator; su/a wholly in group 1
  ['PS006', 2026, [15, 85], 'SU002'], // v
  ['PS007', 2026, [25, 75], 'SU003'], // w
  ['PS008', 2026, [40, 60], 'SU004'], // z
  ['PS009', 2026, [12, 88], 'SU005'], // k
  ['PS010', 2026, [24, 76], 'SU099'], // l
  // 2018-19 (file year 2019)
  ['PS001', 2019, [50, 150], 'SU001'],
  ['PS003', 2019, [20, 80], 'SU001'],
  ['PS007', 2019, [30, 70], 'SU003'],
  ['PS008', 2019, [0, 100], 'SU004'],
  ['PS009', 2019, [12, 188], 'SU005'],
  ['PS010', 2019, [36, 64], 'SU041'], // l's school, under the old union id
  // 2017-18 (file year 2018): an older year, never picked over the anchor
  ['PS001', 2018, [13, 87], 'SU001'],
];
const baseUnions: UnionRow[] = [
  ['SU001', 2026, [150, 850]],
  ['SU002', 2026, [15, 85]],
  ['SU003', 2026, [55, 245]],
  ['SU004', 2026, [40, 60]],
  ['SU005', 2026, [12, 88]],
  ['SU099', 2026, [24, 76]],
  ['SU001', 2019, [70, 230]],
  ['SU003', 2019, [30, 70]],
  ['SU004', 2019, [0, 100]],
  ['SU005', 2019, [12, 188]],
  ['SU041', 2019, [36, 64]], // the old id: SU099 has no 2018-19 row
];
const chronic = chronicOf(baseSchools, baseUnions);

const rateOf = (s: RateValue['state'], value: number | null = null): RateValue => ({ state: s, value });
const studentOf = (
  schools: readonly [measure: string, id: string, fy: number, v: RateValue, su: string][],
  unions: readonly [measure: string, su: string, fy: number, v: RateValue][],
): StudentInfoRead => {
  const years = { attendance: new Set<number>(), graduation: new Set<number>() };
  for (const [m, , fy] of unions) years[m as 'attendance' | 'graduation'].add(fy);
  const sorted = (s: Set<number>) => [...s].sort((a, b) => a - b);
  return {
    schools: new Map(schools.map(([m, id, fy, v, su]) => [`${m}|${id}|${fy}`, { ...v, su, name: `School ${id}` }])),
    unions: new Map(unions.map(([m, su, fy, v]) => [`${m}|${su}|${fy}`, v])),
    years: { attendance: sorted(years.attendance), graduation: sorted(years.graduation) },
  };
};
const student = studentOf(
  [
    ['attendance', 'PS001', 2026, rateOf('value', 0.95), 'SU001'],
    ['attendance', 'PS002', 2026, rateOf('withheld'), 'SU001'],
    ['attendance', 'PS003', 2026, rateOf('not_published'), 'SU001'],
    ['attendance', 'PS004', 2026, rateOf('value', 0.9), 'SU001'],
    ['attendance', 'PS011', 2026, rateOf('value', 0.8), 'SU001'],
    ['attendance', 'PS005', 2026, rateOf('value', 0.93), 'SU003'],
    ['attendance', 'PS006', 2026, rateOf('value', 0.91), 'SU002'],
    ['attendance', 'PS009', 2026, rateOf('value', 0.92), 'SU005'],
    ['attendance', 'PS010', 2026, rateOf('value', 0.94), 'SU099'],
    ['attendance', 'PS010', 2019, rateOf('value', 0.96), 'SU041'],
    ['attendance', 'PS009', 2019, rateOf('value', 0.97), 'SU005'],
  ],
  [
    ['attendance', 'SU001', 2026, rateOf('value', 0.94470618)],
    ['attendance', 'SU003', 2026, rateOf('value', 0.93)],
    ['attendance', 'SU002', 2026, rateOf('value', 0.91)],
    ['attendance', 'SU005', 2026, rateOf('value', 0.92)],
    ['attendance', 'SU099', 2026, rateOf('value', 0.94)],
    ['attendance', 'SU005', 2019, rateOf('value', 0.97)],
    ['attendance', 'SU041', 2019, rateOf('value', 0.96)],
  ],
);

const sharedOf = (r: CompareRow, slugOrKey: string) => {
  const s = r.shared.find((x) => x.members.includes(slugOrKey));
  if (!s) throw new Error(`no shared cell with ${slugOrKey}`);
  return s;
};

// ---------------------------------------------------------------- year

describe('the year of a row', () => {
  it('latest is the last year the file has: school_year 2025-26, year latest, no basis', () => {
    for (const r of [
      chronicRow(CHRONIC, ctxOf(1), chronic, SRC),
      chronicUnionRow(CHRONIC_UNION, ctxOf(1), chronic, SRC),
      unionRateRow(ATTENDANCE, ctxOf(1), student, SRC),
    ]) {
      expect(r, r.id).toMatchObject({ school_year: '2025-26', year: 'latest', earlier_basis: null, fall_year: null, source: SRC });
      expect(r.unit).toBe('percent');
      expect(r.dataset).not.toBeNull();
    }
    expect(chronicRow(CHRONIC, ctxOf(1), chronic, SRC).cells['town/x']!.year).toBe('2025-26');
  });

  it('earlier is pickEarlierYear over the file years: 2018-19, basis anchor, never the older 2017-18', () => {
    const r = chronicRow(CHRONIC_EARLIER, ctxOf(1), chronic, SRC);
    expect(r).toMatchObject({ school_year: '2018-19', year: 'earlier', earlier_basis: 'anchor' });
    expect(r.cells['town/x']).toMatchObject({ state: 'value', year: '2018-19' });
    expect(r.cells['town/x']!.value).toBeCloseTo(50 / 200, 12);
    const a = unionRateRow(ATTENDANCE_EARLIER, ctxOf(4), student, SRC);
    expect(a).toMatchObject({ school_year: '2018-19', year: 'earlier', earlier_basis: 'anchor' });
  });

  it('with no earlier year, every cell is not_published', () => {
    const onlyLatest = chronicOf(baseSchools.filter((s) => s[1] === 2026), baseUnions.filter((u) => u[1] === 2026));
    const studentLatest = studentOf([['attendance', 'PS001', 2026, rateOf('value', 0.9), 'SU001']], [['attendance', 'SU001', 2026, rateOf('value', 0.9)]]);
    for (const r of [
      chronicRow(CHRONIC_EARLIER, ctxOf(1), onlyLatest, SRC),
      chronicUnionRow(CHRONIC_UNION_EARLIER, ctxOf(1), onlyLatest, SRC),
      unionRateRow(ATTENDANCE_EARLIER, ctxOf(1), studentLatest, SRC),
    ]) {
      expect(r.school_year, r.id).toBeNull();
      expect(r.earlier_basis, r.id).toBeNull();
      for (const c of [...Object.values(r.cells), ...r.shared.map((s) => s.cell), r.group]) expect(c.state, r.id).toBe('not_published');
      expect(Object.keys(r.cells)).toEqual(['town/x', 'town/y', 'ud/p']);
    }
    // A one-member group still hides its group cell.
    expect(chronicRow(CHRONIC_EARLIER, ctxOf(2), onlyLatest, SRC).group).toMatchObject({ state: 'hidden', reason: 'one_member' });
  });
});

// ---------------------------------------------------------------- chronic absence by district

describe('chronicRow (by district)', () => {
  const r = chronicRow(CHRONIC, ctxOf(1), chronic, SRC);

  it('a member rate is the quotient of summed counts, not the mean of its schools\' rates', () => {
    // School PS001: 100 of 100 absent (rate 1); PS002: 0 of 900 (rate 0). 100/1000 = 0.1, not 0.5.
    const x = r.cells['town/x']!;
    expect(x.state).toBe('value');
    expect(x.value).toBeCloseTo(0.1, 12);
    expect(x.value).not.toBeCloseTo(0.5, 3);
  });

  it('each school carries count = absent + not_absent, its rate and rate_state; a withheld school has count 0', () => {
    expect(r.cells['town/x']!.schools).toEqual([
      { id: 'PS001', name: 'School PS001', count: 100, rate: 1, rate_state: 'value' },
      { id: 'PS002', name: 'School PS002', count: 900, rate: 0, rate_state: 'value' },
    ]);
    expect(r.cells['town/y']!.schools).toEqual([{ id: 'PS003', name: 'School PS003', count: 0, rate: null, rate_state: 'withheld' }]);
  });

  it('a member with no school is no_school', () => {
    const noP = chronicOf(baseSchools.filter((s) => s[0] !== 'PS005'), baseUnions);
    expect(chronicRow(CHRONIC, ctxOf(1), noP, SRC).cells['ud/p']).toMatchObject({ state: 'no_school', value: null, year: '2025-26' });
  });

  it('a member with any school withheld is withheld, with withheld_schools and its schools; never worked out from the union', () => {
    expect(r.cells['town/y']).toMatchObject({ state: 'withheld', value: null, withheld_schools: 1, year: '2025-26' });
    // Two schools, one withheld: still withheld, never the other school's rate alone.
    const two = chronicOf(
      baseSchools.map((s): SchoolRow => (s[0] === 'PS002' && s[1] === 2026 ? ['PS002', 2026, W, 'SU001'] : s)),
      baseUnions,
    );
    const x = chronicRow(CHRONIC, ctxOf(1), two, SRC).cells['town/x']!;
    expect(x).toMatchObject({ state: 'withheld', value: null, withheld_schools: 1 });
    expect(x.schools.map((s) => s.id)).toEqual(['PS001', 'PS002']);
  });

  it('a school with one hidden count counts as withheld, never as a rate from the other count', () => {
    // PS001 publishes its absent count but hides the rest; PS002 the other way round. Either alone
    // would add up to a wrong rate (JS adds null as 0), so each must make its member withheld.
    for (const oneSided of [[12, null], [null, 88]] as const) {
      const read = chronicOf(
        baseSchools.map((s): SchoolRow => (s[0] === 'PS001' && s[1] === 2026 ? ['PS001', 2026, oneSided, 'SU001'] : s)),
        baseUnions,
      );
      const r = chronicRow(CHRONIC, ctxOf(1), read, SRC);
      const x = r.cells['town/x']!;
      expect(x, String(oneSided)).toMatchObject({ state: 'withheld', value: null, withheld_schools: 1 });
      expect(x.schools[0]).toEqual({ id: 'PS001', name: 'School PS001', count: 0, rate: null, rate_state: 'withheld' });
      // And the group: PS003 (y) is withheld too, so two hidden schools.
      expect(r.group).toMatchObject({ state: 'cannot_be_totaled', reason: 'part_withheld', value: null, withheld_schools: 2 });
    }
    // The same for a union row of the chronic union row.
    const union = chronicOf(baseSchools, baseUnions.map((u): UnionRow => (u[0] === 'SU005' && u[1] === 2026 ? ['SU005', 2026, [12, null]] : u)));
    const ur = chronicUnionRow(CHRONIC_UNION, ctxOf(4), union, SRC);
    expect(sharedOf(ur, 'town/k').cell).toMatchObject({ state: 'withheld', value: null });
    expect(ur.group).toMatchObject({ state: 'cannot_be_totaled', reason: 'part_withheld', value: null });
  });

  it('a school with no counts at all (0 of 0) has no rate; its district and group are not built from the other schools', () => {
    // x has PS001 (100 of 100), PS002 (0 of 900) and PS012 (0 of 0). y's school is published here,
    // so nothing in the group is withheld: only the 0/0 school stands in the way.
    const reg = new Map(registry);
    reg.set('school/x3', ent('school/x3', 'school', { aoe_org_id: 'PS012', operated_by: 'town/x' }));
    const read = chronicOf(
      [
        ...baseSchools.map((s): SchoolRow => (s[0] === 'PS003' && s[1] === 2026 ? ['PS003', 2026, [12, 88], 'SU001'] : s)),
        ['PS012', 2026, [0, 0], 'SU001'],
      ],
      baseUnions,
    );
    const r = chronicRow(CHRONIC, ctxOf(1, reg), read, SRC);
    const x = r.cells['town/x']!;
    // The district is not published: a figure from PS001 and PS002 alone (0.1) would leave PS012 out unsaid.
    expect(x).toMatchObject({ state: 'not_published', value: null, year: '2025-26' });
    expect(x.schools.map((s) => [s.id, s.rate_state])).toEqual([
      ['PS001', 'value'],
      ['PS002', 'value'],
      ['PS012', 'not_published'],
    ]);
    expect(x.schools[2]).toMatchObject({ count: 0, rate: null });
    // The other members keep their figures.
    expect(r.cells['town/y']!.state).toBe('value');
    // The group is not totaled, for a part with no figure, and lists every school so the reader sees which.
    expect(r.group).toMatchObject({ state: 'not_totaled', reason: 'part_missing', value: null, year: '2025-26' });
    expect(r.group.schools.map((s) => s.id)).toEqual(['PS001', 'PS002', 'PS003', 'PS004', 'PS005', 'PS011', 'PS012']);
    // A hidden count elsewhere still wins: the group cannot be totaled for that.
    const hid = chronicOf([...baseSchools, ['PS012', 2026, [0, 0], 'SU001']], baseUnions);
    expect(chronicRow(CHRONIC, ctxOf(1, reg), hid, SRC).group).toMatchObject({ state: 'cannot_be_totaled', reason: 'part_withheld' });
    // A 0/0 school with no district: no member shows it, and still the group is not totaled.
    const lone = chronicOf(
      baseSchools.map((s): SchoolRow =>
        s[0] === 'PS003' && s[1] === 2026 ? ['PS003', 2026, [12, 88], 'SU001'] : s[0] === 'PS011' ? ['PS011', 2026, [0, 0], 'SU001'] : s,
      ),
      baseUnions,
    );
    const lr = chronicRow(CHRONIC, ctxOf(1), lone, SRC);
    expect(Object.values(lr.cells).every((c) => c.state === 'value')).toBe(true);
    expect(lr.group).toMatchObject({ state: 'not_totaled', reason: 'part_missing', value: null });
    // A 0/0 union row: its cell is not published and the group's union total is not built without it.
    const zeroUnion = chronicOf(baseSchools, baseUnions.map((u): UnionRow => (u[0] === 'SU005' && u[1] === 2026 ? ['SU005', 2026, [0, 0]] : u)));
    const ur = chronicUnionRow(CHRONIC_UNION, ctxOf(4), zeroUnion, SRC);
    expect(sharedOf(ur, 'town/k').cell).toMatchObject({ state: 'not_published', value: null });
    expect(ur.group).toMatchObject({ state: 'cannot_be_totaled', reason: 'part_withheld', value: null });
  });

  it('a joint school is a shared cell with note shared_school, counted once', () => {
    expect(r.shared).toHaveLength(1);
    const s = r.shared[0]!;
    expect(s.members).toEqual(['town/x', 'town/y']);
    expect(s.cell).toMatchObject({ state: 'value', notes: ['shared_school'], year: '2025-26' });
    expect(s.cell.value).toBeCloseTo(0.2, 12);
    expect(s.cell.schools).toEqual([{ id: 'PS004', name: 'School PS004', count: 100, rate: 0.2, rate_state: 'value' }]);
    // A withheld joint school is a withheld shared cell.
    const hid = chronicOf(baseSchools.map((x): SchoolRow => (x[0] === 'PS004' ? ['PS004', 2026, W, 'SU001'] : x)), baseUnions);
    expect(chronicRow(CHRONIC, ctxOf(1), hid, SRC).shared[0]!.cell).toMatchObject({ state: 'withheld', withheld_schools: 1, value: null });
  });

  it('marks from the roll-up carry over as may_leave_out_closed_schools', () => {
    // PS777 is not in the registry; its row's union su/c has members P (group 1) and W (group 3).
    const marked = chronicOf([...baseSchools, ['PS777', 2026, [12, 12], 'SU003']], baseUnions);
    const one = chronicRow(CHRONIC, ctxOf(1), marked, SRC);
    expect(chronicRow(CHRONIC, ctxOf(1), chronic, SRC).cells['ud/p']!.notes).toEqual([]);
    expect(chronicRow(CHRONIC, ctxOf(1), chronic, SRC).group.notes).not.toContain('may_leave_out_closed_schools');
    expect(one.cells['ud/p']!.notes).toContain('may_leave_out_closed_schools');
    // X and Y are marked in any case: PS011, with no district, is in their union (stage 1's rule).
    expect(one.cells['town/x']!.notes).toContain('may_leave_out_closed_schools');
    expect(one.group.notes).toContain('may_leave_out_closed_schools');
    const three = chronicRow(CHRONIC, ctxOf(3), marked, SRC);
    expect(three.cells['town/w']!.notes).toContain('may_leave_out_closed_schools');
    expect(three.group.notes).toContain('may_leave_out_closed_schools');
    expect(chronicRow(CHRONIC, ctxOf(4), marked, SRC).group.notes).toEqual([]);
  });

  it('group cell: hidden for one member', () => {
    expect(chronicRow(CHRONIC, ctxOf(2), chronic, SRC).group).toMatchObject({ state: 'hidden', reason: 'one_member' });
    expect(chronicRow(CHRONIC, ctxOf(2), chronic, SRC).cells['town/v']!.value).toBeCloseTo(0.15, 12);
  });

  it('group cell: no_school when the group has no school that year', () => {
    const none = chronicOf(baseSchools.filter((s) => !['PS007', 'PS008'].includes(s[0])), baseUnions);
    expect(chronicRow(CHRONIC, ctxOf(3), none, SRC).group).toMatchObject({ state: 'no_school', value: null, year: '2025-26' });
  });

  it('group cell: cannot_be_totaled / part_withheld, with withheld_schools and every school of the group (members, shared, group-only), if any is withheld', () => {
    expect(r.group).toMatchObject({ state: 'cannot_be_totaled', reason: 'part_withheld', value: null, withheld_schools: 1, year: '2025-26' });
    expect(r.group.schools.map((s) => s.id).sort()).toEqual(['PS001', 'PS002', 'PS003', 'PS004', 'PS005', 'PS011']);
    // A withheld school with no district (group-only) is enough.
    const g = chronicOf(
      baseSchools.map((s): SchoolRow => (s[0] === 'PS003' && s[1] === 2026 ? ['PS003', 2026, [12, 88], 'SU001'] : s[0] === 'PS011' ? ['PS011', 2026, W, 'SU001'] : s)),
      baseUnions,
    );
    const gr = chronicRow(CHRONIC, ctxOf(1), g, SRC);
    expect(Object.values(gr.cells).every((c) => c.state === 'value')).toBe(true);
    expect(gr.group).toMatchObject({ state: 'cannot_be_totaled', reason: 'part_withheld', withheld_schools: 1 });
    expect(gr.group.schools).toHaveLength(6);
  });

  it('group cell: otherwise the quotient over the group\'s distinct schools, the shared school once and the group-only school in', () => {
    const open = chronicOf(
      baseSchools.map((s): SchoolRow => (s[0] === 'PS003' && s[1] === 2026 ? ['PS003', 2026, [12, 88], 'SU001'] : s)),
      baseUnions,
    );
    const g = chronicRow(CHRONIC, ctxOf(1), open, SRC).group;
    // 100 + 0 + 12 + 20 + 30 + 12 absent, of 100 + 900 + 100 + 100 + 100 + 100.
    expect(g.state).toBe('value');
    expect(g.value).toBeCloseTo(174 / 1400, 12);
    expect(g.notes).toEqual(['includes_school_without_district']);
    expect(g.schools.map((s) => s.id)).toEqual(['PS011']);
    // Group 3: (25 + 40) / 200, and the source is the row's.
    const three = chronicRow(CHRONIC, ctxOf(3), chronic, SRC);
    expect(three.group.value).toBeCloseTo(65 / 200, 12);
    expect(three.group).toMatchObject({ state: 'value', notes: [], schools: [] });
  });
});

// ---------------------------------------------------------------- by supervisory union

describe('chronicUnionRow and unionRateRow (by supervisory union)', () => {
  it('one shared entry per union of the group: its members here, its registry name, note whole_union', () => {
    const r = chronicUnionRow(CHRONIC_UNION, ctxOf(1), chronic, SRC);
    expect(r.shared.map((s) => [s.members, s.label])).toEqual([
      [['town/x', 'town/y'], 'A Union'],
      [['ud/p'], 'C Union'],
    ]);
    expect(sharedOf(r, 'town/x').cell.notes).toEqual(['whole_union']);
    expect(sharedOf(r, 'town/x').cell.other_groups).toBeUndefined();
    const a = unionRateRow(ATTENDANCE, ctxOf(1), student, SRC);
    expect(a.shared.map((s) => [s.members, s.label])).toEqual(r.shared.map((s) => [s.members, s.label]));
  });

  it('a union with members in another group says so and the group cell is not totaled', () => {
    // su/c has P in group 1 and W in group 3. Every union in group 3 has a published figure.
    const r = chronicUnionRow(CHRONIC_UNION, ctxOf(3), chronic, SRC);
    const c = sharedOf(r, 'town/w').cell;
    expect(c.notes).toEqual(['whole_union', 'union_in_other_groups']);
    expect(c.other_groups).toEqual([1]);
    expect(c.state).toBe('value');
    expect(c.value).toBeCloseTo(55 / 300, 12);
    expect(sharedOf(r, 'town/z').cell.state).toBe('value');
    expect(r.group).toMatchObject({ state: 'not_totaled', reason: 'union_outside_group', value: null });
    // Not even part of it: no value on the group cell.
    expect(r.group.value).toBeNull();
    const one = chronicUnionRow(CHRONIC_UNION, ctxOf(1), chronic, SRC);
    expect(sharedOf(one, 'ud/p').cell.other_groups).toEqual([3]);
    expect(one.group).toMatchObject({ state: 'not_totaled', reason: 'union_outside_group' });
    // The rate rows say it too.
    const a = unionRateRow(ATTENDANCE, ctxOf(3), student, SRC);
    expect(sharedOf(a, 'town/w').cell).toMatchObject({ notes: ['whole_union', 'union_in_other_groups'], other_groups: [1] });
  });

  it('a union with no row for the earlier year is not_published; an old union id is never matched by name', () => {
    // su/new (SU099) has no 2018-19 row. Its schools sat in SU041 then, and SU041 has a row: not used.
    const r = chronicUnionRow(CHRONIC_UNION_EARLIER, ctxOf(4), chronic, SRC);
    const l = sharedOf(r, 'town/l');
    expect(l.label).toBe('Old Union');
    expect(l.cell).toMatchObject({ state: 'not_published', value: null, year: '2018-19' });
    expect(sharedOf(r, 'town/k').cell.value).toBeCloseTo(12 / 200, 12);
    expect(r.group).toMatchObject({ state: 'cannot_be_totaled', reason: 'part_withheld', value: null });
    const a = unionRateRow(ATTENDANCE_EARLIER, ctxOf(4), student, SRC);
    expect(sharedOf(a, 'town/l').cell).toMatchObject({ state: 'not_published', value: null });
    expect(sharedOf(a, 'town/k').cell).toMatchObject({ state: 'value', value: 0.97 });
    // Matched by aoe_org_id only: give su/new the old id and the old row is found.
    const oldId = new Map(registry);
    oldId.set('su/new', { ...registry.get('su/new')!, aoe_org_id: 'SU041' });
    const byId = chronicUnionRow(CHRONIC_UNION_EARLIER, ctxOf(4, oldId), chronic, SRC);
    expect(sharedOf(byId, 'town/l').cell.value).toBeCloseTo(36 / 100, 12);
    // In 2025-26 su/new has its own row.
    expect(sharedOf(chronicUnionRow(CHRONIC_UNION, ctxOf(4), chronic, SRC), 'town/l').cell.value).toBeCloseTo(0.24, 12);
  });

  it('the union cell is value (chronic: absent / (absent + not_absent) of the union row; rates: the union percent), or withheld', () => {
    const r = chronicUnionRow(CHRONIC_UNION, ctxOf(1), chronic, SRC);
    expect(sharedOf(r, 'town/x').cell).toMatchObject({ state: 'value', year: '2025-26' });
    expect(sharedOf(r, 'town/x').cell.value).toBeCloseTo(150 / 1000, 12);
    const hid = chronicOf(baseSchools, baseUnions.map((u): UnionRow => (u[0] === 'SU001' && u[1] === 2026 ? ['SU001', 2026, W] : u)));
    expect(sharedOf(chronicUnionRow(CHRONIC_UNION, ctxOf(1), hid, SRC), 'town/x').cell).toMatchObject({ state: 'withheld', value: null });
    const a = unionRateRow(ATTENDANCE, ctxOf(1), student, SRC);
    expect(sharedOf(a, 'town/x').cell).toMatchObject({ state: 'value', value: 0.94470618, year: '2025-26' });
    const wh = studentOf([], [['attendance', 'SU001', 2026, rateOf('withheld')], ['attendance', 'SU003', 2026, rateOf('value', 0.5)]]);
    expect(sharedOf(unionRateRow(ATTENDANCE, ctxOf(1), wh, SRC), 'town/x').cell).toMatchObject({ state: 'withheld', value: null });
  });

  it('every member\'s own cell is shown_in_union', () => {
    for (const r of [
      chronicUnionRow(CHRONIC_UNION, ctxOf(1), chronic, SRC),
      unionRateRow(ATTENDANCE, ctxOf(1), student, SRC),
      chronicUnionRow(CHRONIC_UNION, ctxOf(2), chronic, SRC),
    ]) {
      for (const c of Object.values(r.cells)) expect(c, r.id).toMatchObject({ state: 'shown_in_union', value: null });
    }
    // Every member sits under exactly one shared cell.
    const r = unionRateRow(ATTENDANCE, ctxOf(1), student, SRC);
    for (const k of Object.keys(r.cells)) expect(r.shared.filter((s) => s.members.includes(k))).toHaveLength(1);
  });

  it('unionRateRow: the shared cell lists the group\'s schools in that union with each school\'s rate and rate_state; chronicUnionRow lists none', () => {
    const a = unionRateRow(ATTENDANCE, ctxOf(1), student, SRC);
    expect(sharedOf(a, 'town/x').cell.schools).toEqual([
      { id: 'PS001', name: 'School PS001', count: 0, rate: 0.95, rate_state: 'value' },
      { id: 'PS002', name: 'School PS002', count: 0, rate: null, rate_state: 'withheld' },
      { id: 'PS003', name: 'School PS003', count: 0, rate: null, rate_state: 'not_published' },
      { id: 'PS004', name: 'School PS004', count: 0, rate: 0.9, rate_state: 'value' },
      { id: 'PS011', name: 'School PS011', count: 0, rate: 0.8, rate_state: 'value' },
    ]);
    expect(sharedOf(a, 'ud/p').cell.schools.map((s) => s.id)).toEqual(['PS005']);
    // The 2018-19 school of L sat under the old id, and is still listed under L's union by its district.
    const e = unionRateRow(ATTENDANCE_EARLIER, ctxOf(4), student, SRC);
    expect(sharedOf(e, 'town/l').cell.schools).toEqual([{ id: 'PS010', name: 'School PS010', count: 0, rate: 0.96, rate_state: 'value' }]);
    for (const s of chronicUnionRow(CHRONIC_UNION, ctxOf(1), chronic, SRC).shared) expect(s.cell.schools).toEqual([]);
  });

  it('group cell: hidden for one member', () => {
    expect(chronicUnionRow(CHRONIC_UNION, ctxOf(2), chronic, SRC).group).toMatchObject({ state: 'hidden', reason: 'one_member' });
    expect(unionRateRow(ATTENDANCE, ctxOf(2), student, SRC).group).toMatchObject({ state: 'hidden', reason: 'one_member' });
  });

  it('unionRateRow group cell: not_totaled / rate_only', () => {
    expect(unionRateRow(ATTENDANCE, ctxOf(4), student, SRC).group).toMatchObject({ state: 'not_totaled', reason: 'rate_only', value: null });
    expect(unionRateRow(ATTENDANCE, ctxOf(1), student, SRC).group).toMatchObject({ state: 'not_totaled', reason: 'rate_only' });
  });

  it('chronicUnionRow group cell: cannot_be_totaled / part_withheld if any union is withheld or has no row', () => {
    const hid = chronicOf(baseSchools, baseUnions.map((u): UnionRow => (u[0] === 'SU005' && u[1] === 2026 ? ['SU005', 2026, W] : u)));
    expect(chronicUnionRow(CHRONIC_UNION, ctxOf(4), hid, SRC).group).toMatchObject({ state: 'cannot_be_totaled', reason: 'part_withheld', value: null });
    const gone = chronicOf(baseSchools, baseUnions.filter((u) => u[0] !== 'SU099'));
    expect(chronicUnionRow(CHRONIC_UNION, ctxOf(4), gone, SRC).group).toMatchObject({ state: 'cannot_be_totaled', reason: 'part_withheld' });
  });

  it('chronicUnionRow group cell: else the quotient over the group\'s unions', () => {
    const g = chronicUnionRow(CHRONIC_UNION, ctxOf(4), chronic, SRC).group;
    expect(g).toMatchObject({ state: 'value', year: '2025-26', notes: [], schools: [] });
    expect(g.value).toBeCloseTo(36 / 200, 12);
  });
});
