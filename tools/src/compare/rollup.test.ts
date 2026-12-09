import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { parse as parseYaml } from 'yaml';
import { describe, expect, it } from 'vitest';

import { PATHS } from '../paths.ts';
import { readRegistry } from '../registry/store.ts';
import type { Registry, RegistryEntity } from '../registry/types.ts';
import { readFallEnrollment, type EnrollmentRead } from './enrollment-read.ts';
import {
  committeesForCompare,
  groupTotal,
  parseJointDistricts,
  readJointDistricts,
  rollupYear,
  type SchoolRef,
} from './rollup.ts';
import type { CommitteeForCompare, JointDistrict } from './types.ts';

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
const row = (year: number, su: string, id: string, k: number) =>
  `${year},${su},SU,${id},School ${id},0,${k},0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,${k},${k},DC#06_FALL_ADM_Official`;
const readOf = (...rows: string[]): EnrollmentRead => readFallEnrollment([HEADER, ...rows].join('\n'));

const line = (name: string, maps_to: string[], kind = 'district', adm: number | null = null) => ({
  name_as_written: name,
  maps_to,
  kind,
  ...(kind === 'district' ? { adm_as_published: adm } : {}),
});
const docOf = (committees: unknown[], published = true) => ({
  reassignment: { roster_published: published, committees },
});

const sum = (refs: readonly SchoolRef[] | undefined): number => (refs ?? []).reduce((t, s) => t + s.count, 0);
const ids = (refs: readonly SchoolRef[] | undefined): string[] => (refs ?? []).map((s) => s.id).sort();

// ---------------------------------------------------------------- the small world
//
// Unions: su/a (SU001) x, y | su/b (SU002) v | su/c (SU003) p, z | su/d (SU004) out
// Group 1: x, y, p (two records), tech center.  Group 2: z, v.
// Joint district sd/xy-joint is shared by x and y.

const small = regOf(
  ent('su/a', 'su', { aoe_org_id: 'SU001' }),
  ent('su/b', 'su', { aoe_org_id: 'SU002' }),
  ent('su/c', 'su', { aoe_org_id: 'SU003' }),
  ent('su/d', 'su', { aoe_org_id: 'SU004' }),
  ent('town/x', 'town', { supervisory_union: 'su/a' }),
  ent('town/y', 'town', { supervisory_union: 'su/a' }),
  ent('ud/p-a', 'ud', { supervisory_union: 'su/c' }),
  ent('ud/p-b', 'ud', { supervisory_union: 'su/c' }),
  ent('town/z', 'town', { supervisory_union: 'su/c' }),
  ent('town/v', 'town', { supervisory_union: 'su/b' }),
  ent('town/out', 'town', { supervisory_union: 'su/d' }),
  ent('sd/xy-joint', 'sd', { supervisory_union: 'su/a' }),
  ent('techcenter/tech-one', 'techcenter'),
  ent('school/s1', 'school', { aoe_org_id: 'PS001', operated_by: 'town/x', supervisory_union: 'su/a' }),
  // Closed today. It still counts in a year it had a row.
  ent('school/s2', 'school', { aoe_org_id: 'PS002', operated_by: 'town/y', effective_to: '2026-06-30' }),
  ent('school/s3', 'school', { aoe_org_id: 'PS003', operated_by: 'sd/xy-joint' }),
  ent('school/s4', 'school', { aoe_org_id: 'PS004', operated_by: null }),
  ent('school/s5', 'school', { aoe_org_id: 'PS005', operated_by: null }),
  ent('school/s7', 'school', { aoe_org_id: 'PS007', operated_by: 'town/out' }),
  ent('school/s8', 'school', { aoe_org_id: 'PS008', operated_by: 'ud/p-a' }),
  ent('school/s9', 'school', { aoe_org_id: 'PS009', operated_by: 'ud/p-b' }),
);

const smallDoc = docOf([
  {
    number: 2,
    slug: 'committee-2',
    name: 'Group 2',
    roster: [line('Z District', ['town/z'], 'district', 100), line('V District', ['town/v'], 'district', 50)],
  },
  {
    number: 1,
    slug: 'committee-1',
    name: 'Group 1',
    roster: [
      line('X District', ['town/x'], 'district', 10),
      line('Tech One', ['techcenter/tech-one'], 'career_technical_center'),
      line('Y District', ['town/y']),
      line('P District', ['ud/p-a', 'ud/p-b'], 'district', 20),
    ],
  },
]);
const smallCommittees = committeesForCompare(smallDoc, small);
const smallJoint: JointDistrict[] = [
  { operator: 'sd/xy-joint', members: ['town/x', 'town/y'], note: 'x and y' },
];
const g1 = smallCommittees.find((k) => k.number === 1)!;
const g2 = smallCommittees.find((k) => k.number === 2)!;

const read26 = readOf(
  row(2026, 'SU001', 'PS001', 10),
  row(2026, 'SU001', 'PS002', 20),
  row(2026, 'SU001', 'PS003', 7),
  row(2026, 'SU003', 'PS008', 5),
  row(2026, 'SU003', 'PS009', 6),
  row(2026, 'SU002', 'PS004', 33),
  row(2026, 'SU004', 'PS007', 50),
  // Fall 2019 (file year 2020)
  row(2020, 'SU001', 'PS001', 9),
  row(2020, 'SU003', 'PS005', 40),
  row(2020, 'SU001', 'PS006', 11), // not in the registry
  row(2020, 'SU999', 'PS004', 4), // no operator, union the registry does not know
);

// ---------------------------------------------------------------- committeesForCompare

describe('committeesForCompare', () => {
  it('returns [] when the roster is not published', () => {
    expect(committeesForCompare(docOf([{ number: 1, name: 'G', roster: [] }], false), small)).toEqual([]);
    expect(committeesForCompare({}, small)).toEqual([]);
    expect(committeesForCompare(null, small)).toEqual([]);
  });

  it('sorts committees by number, keys a member by its first slug, and keeps the published ADM', () => {
    expect(smallCommittees.map((k) => k.number)).toEqual([1, 2]);
    expect(g1.name).toBe('Group 1');
    expect(g1.members.map((m) => m.key)).toEqual(['town/x', 'town/y', 'ud/p-a']);
    expect(g1.members[0]).toEqual({ key: 'town/x', name: 'X District', slugs: ['town/x'], adm_as_published: 10 });
    expect(g1.members[1]!.adm_as_published).toBeNull();
  });

  it('keeps a two-record line as one member that owns both slugs', () => {
    const p = g1.members.find((m) => m.key === 'ud/p-a')!;
    expect(p.slugs).toEqual(['ud/p-a', 'ud/p-b']);
    expect(p.name).toBe('P District');
  });

  it('puts a technical center in tech_centers by name, not in members', () => {
    expect(g1.tech_centers).toEqual(['Tech One']);
    expect(g2.tech_centers).toEqual([]);
    expect(g1.members.some((m) => m.slugs.includes('techcenter/tech-one'))).toBe(false);
  });

  const docWith = (slug: string, others: string[] = []) =>
    docOf([
      {
        number: 1,
        name: 'Group 1',
        roster: [line('Good', ['town/x']), line('Bad', [slug, ...others])],
      },
    ]);

  it('throws naming a roster slug that is not in the registry', () =>
    expect(() => committeesForCompare(docWith('ud/not-a-district'), small)).toThrow(/ud\/not-a-district/));

  it('throws naming the second slug of a two-record line when only that one is missing', () =>
    expect(() => committeesForCompare(docWith('ud/p-a', ['ud/p-gone']), small)).toThrow(/ud\/p-gone/));

  it('throws when the same district is on two rosters', () =>
    expect(() =>
      committeesForCompare(
        docOf([
          { number: 1, name: 'G1', roster: [line('X', ['town/x'])] },
          { number: 2, name: 'G2', roster: [line('X again', ['town/x'])] },
        ]),
        small,
      ),
    ).toThrow(/town\/x/));

  it('throws on a published roster with no committees, and on a line of an unknown kind', () => {
    expect(() => committeesForCompare(docOf([]), small)).toThrow(/committees/);
    expect(() =>
      committeesForCompare(docOf([{ number: 1, name: 'G', roster: [line('X', ['town/x'], 'school')] }]), small),
    ).toThrow(/kind/);
  });

  it('throws on a district line with no slug', () =>
    expect(() =>
      committeesForCompare(docOf([{ number: 1, name: 'G', roster: [line('X', [])] }]), small),
    ).toThrow(/maps_to/));
});

// ---------------------------------------------------------------- joint districts file

describe('joint districts file', () => {
  const good = {
    schema_version: '1.0',
    joint_districts: [{ operator: 'sd/a', members: ['town/a', 'town/b'], note: 'n' }],
  };

  it('parses a good document', () =>
    expect(parseJointDistricts(good)).toEqual([{ operator: 'sd/a', members: ['town/a', 'town/b'], note: 'n' }]));

  it('reads the real file: Jay/Westfield', () => {
    expect(readJointDistricts(PATHS.jointDistricts)).toEqual([
      {
        operator: 'sd/jay-westfield-joint-elementary',
        members: ['town/jay', 'town/westfield'],
        note: expect.stringContaining('committee 12'),
      },
    ]);
  });

  it('reads a file from disk and rejects bad YAML text', () => {
    const dir = mkdtempSync(join(tmpdir(), 'joint-'));
    const p = join(dir, 'j.yaml');
    writeFileSync(p, 'schema_version: "1.0"\njoint_districts:\n  - operator: sd/a\n    members: [town/a, town/b]\n    note: hi\n');
    expect(readJointDistricts(p)).toHaveLength(1);
    writeFileSync(p, 'schema_version: "1.0"\njoint_districts: [');
    expect(() => readJointDistricts(p)).toThrow();
  });

  const bad = (over: Record<string, unknown>) => ({
    ...good,
    joint_districts: [{ ...good.joint_districts[0], ...over }],
  });

  it.each([
    ['not an object', 'text', /joint-districts/],
    ['wrong schema_version', { ...good, schema_version: '2.0' }, /schema_version/],
    ['no schema_version', { joint_districts: good.joint_districts }, /schema_version/],
    ['joint_districts not an array', { ...good, joint_districts: {} }, /joint_districts/],
    ['an unknown top-level key', { ...good, extra: 1 }, /extra/],
    ['an entry that is not an object', { ...good, joint_districts: ['x'] }, /joint_districts\[0\]/],
    ['operator missing', bad({ operator: undefined }), /operator/],
    ['operator empty', bad({ operator: ' ' }), /operator/],
    ['operator not a string', bad({ operator: 5 }), /operator/],
    ['members empty', bad({ members: [] }), /members/],
    ['members not an array', bad({ members: 'town/a' }), /members/],
    ['a member that is not a string', bad({ members: ['town/a', 3] }), /members/],
    ['a member that is empty', bad({ members: ['town/a', ''] }), /members/],
    ['note missing', bad({ note: undefined }), /note/],
    ['note not a string', bad({ note: 4 }), /note/],
    ['an unknown key on an entry', bad({ colour: 'red' }), /colour/],
  ])('throws on %s', (_what, doc, re) => {
    expect(() => parseJointDistricts(doc)).toThrow(re);
  });

  it('throws on a repeated operator', () => {
    const e = good.joint_districts[0]!;
    expect(() => parseJointDistricts({ ...good, joint_districts: [e, e] })).toThrow(/sd\/a/);
  });
});

// ---------------------------------------------------------------- rollupYear, small world

describe('rollupYear (small world)', () => {
  const y26 = rollupYear(2026, read26, small, smallCommittees, smallJoint);
  const y20 = rollupYear(2020, read26, small, smallCommittees, smallJoint);

  it('a school counts for its operator in that year even if it is closed today', () => {
    expect(ids(y26.byMember.get('town/y'))).toEqual(['PS002']);
    expect(sum(y26.byMember.get('town/y'))).toBe(20);
    expect(small.get('school/s2')!.effective_to).toBe('2026-06-30');
  });

  it('a member with no row that year has no schools; a member with a row has them', () => {
    expect(ids(y26.byMember.get('town/x'))).toEqual(['PS001']);
    expect(y26.byMember.get('town/z') ?? []).toEqual([]);
    expect(y26.byMember.get('town/v') ?? []).toEqual([]);
    // Same registry, other year: y has no 2020 row, x does.
    expect(y20.byMember.get('town/y') ?? []).toEqual([]);
    expect(sum(y20.byMember.get('town/x'))).toBe(9);
  });

  it('a member that owns two records gets the schools of both', () => {
    expect(ids(y26.byMember.get('ud/p-a'))).toEqual(['PS008', 'PS009']);
    expect(sum(y26.byMember.get('ud/p-a'))).toBe(11);
    expect(y26.byMember.has('ud/p-b')).toBe(false);
  });

  it('a school ref carries id, the name from the file, and the count for that year', () => {
    expect(y26.byMember.get('town/x')).toEqual([{ id: 'PS001', name: 'School PS001', count: 10 }]);
    expect(y20.byMember.get('town/x')).toEqual([{ id: 'PS001', name: 'School PS001', count: 9 }]);
  });

  it('a joint school is shared by its members, is in neither member list, and counts once in the group total', () => {
    expect(y26.shared).toEqual([
      { group: 1, members: ['town/x', 'town/y'], school: { id: 'PS003', name: 'School PS003', count: 7 } },
    ]);
    expect(ids(y26.byMember.get('town/x'))).not.toContain('PS003');
    expect(ids(y26.byMember.get('town/y'))).not.toContain('PS003');
    // x 10 + y 20 + shared 7 (once) + p 5 + 6
    expect(groupTotal(y26, 1, g1)).toBe(48);
    expect(y26.outside.map((o) => o.school.id)).not.toContain('PS003');
  });

  it('a joint school is not shared in a year it has no row', () => {
    expect(y20.shared).toEqual([]);
  });

  it('a school with no operator whose union members are all in one group counts in that group only, and marks those members', () => {
    expect(y26.groupOnly).toEqual([
      { group: 2, school: { id: 'PS004', name: 'School PS004', count: 33 }, su: 'su/b' },
    ]);
    expect(groupTotal(y26, 2, g2)).toBe(33);
    expect(groupTotal(y26, 1, g1)).toBe(48); // not in group 1
    expect([...y26.marked]).toEqual(['town/v']);
    expect(ids(y26.byMember.get('town/v'))).toEqual([]);
    expect(y26.unplaced).toEqual([]);
    expect([...y26.markedGroups]).toEqual([]);
  });

  it("a school with no operator whose union spans two groups is unplaced, and marks both groups and the union's members", () => {
    expect(y20.unplaced.filter((u) => u.school.id === 'PS005')).toEqual([
      { school: { id: 'PS005', name: 'School PS005', count: 40 }, su: 'su/c', why: 'no_operator' },
    ]);
    expect([...y20.markedGroups].sort()).toEqual([1, 2]);
    expect(y20.marked.has('ud/p-a')).toBe(true);
    expect(y20.marked.has('town/z')).toBe(true);
    // Left out of both totals.
    expect(groupTotal(y20, 1, g1)).toBe(9);
    expect(groupTotal(y20, 2, g2)).toBe(0);
  });

  it('a school with no operator and a union the registry does not know is unplaced with no union and marks nothing', () => {
    const u = y20.unplaced.find((x) => x.school.id === 'PS004')!;
    expect(u).toEqual({ school: { id: 'PS004', name: 'School PS004', count: 4 }, su: null, why: 'no_operator' });
    expect(y20.groupOnly).toEqual([]);
  });

  it('a school id not in the registry is unplaced as not_in_registry and marks the members of the union on its row', () => {
    expect(y20.unplaced.find((x) => x.school.id === 'PS006')).toEqual({
      school: { id: 'PS006', name: 'School PS006', count: 11 },
      su: 'su/a',
      why: 'not_in_registry',
    });
    expect(y20.marked.has('town/x')).toBe(true);
    expect(y20.marked.has('town/y')).toBe(true);
    // The group total leaves it out, so the group is marked too.
    expect(y20.markedGroups.has(1)).toBe(true);
    expect(ids(y20.byMember.get('town/x'))).toEqual(['PS001']);
  });

  it('a school id not in the registry does not stop the build when its union is unknown too', () => {
    const r = readOf(row(2026, '', 'PS777', 3), row(2026, 'SU001', 'PS001', 10));
    const y = rollupYear(2026, r, small, smallCommittees, smallJoint);
    expect(y.unplaced).toEqual([
      { school: { id: 'PS777', name: 'School PS777', count: 3 }, su: null, why: 'not_in_registry' },
    ]);
    expect([...y.marked]).toEqual([]);
  });

  it('a school whose operator is on no committee is outside and on no page', () => {
    expect(y26.outside).toEqual([
      { school: { id: 'PS007', name: 'School PS007', count: 50 }, operator: 'town/out' },
    ]);
    for (const k of [g1, g2]) expect(groupTotal(y26, k.number, k)).toBe(k.number === 1 ? 48 : 33);
    for (const refs of y26.byMember.values()) expect(ids(refs)).not.toContain('PS007');
    expect(y26.unplaced).toEqual([]);
  });

  it('a year with no rows gives an empty roll-up', () => {
    const y = rollupYear(1999, read26, small, smallCommittees, smallJoint);
    expect(y.file_year).toBe(1999);
    expect(y.shared).toEqual([]);
    expect(y.groupOnly).toEqual([]);
    expect(y.unplaced).toEqual([]);
    expect(y.outside).toEqual([]);
    expect(y.marked.size).toBe(0);
    expect(groupTotal(y, 1, g1)).toBe(0);
  });

  it('groupTotal refuses a committee that is not the group asked for', () =>
    expect(() => groupTotal(y26, 2, g1)).toThrow(/group/));

  it('a school with a zero count that year still attaches to its operator', () => {
    const y = rollupYear(2026, readOf(row(2026, 'SU001', 'PS001', 0)), small, smallCommittees, smallJoint);
    expect(y.byMember.get('town/x')).toEqual([{ id: 'PS001', name: 'School PS001', count: 0 }]);
  });
});

describe('rollupYear (joint district checks)', () => {
  const r = readOf(row(2026, 'SU001', 'PS003', 7));
  const run = (joint: JointDistrict[]) => rollupYear(2026, r, small, smallCommittees, joint);

  it('throws when a joint district names a district that is on no committee', () =>
    expect(() => run([{ operator: 'sd/xy-joint', members: ['town/x', 'town/out'], note: 'n' }])).toThrow(/town\/out/));

  it('throws when its members are in two different groups', () =>
    expect(() => run([{ operator: 'sd/xy-joint', members: ['town/x', 'town/z'], note: 'n' }])).toThrow(/sd\/xy-joint/));

  it('throws when it names fewer than two distinct members', () =>
    expect(() => run([{ operator: 'sd/xy-joint', members: ['town/x', 'town/x'], note: 'n' }])).toThrow(/two/));

  it('names a member by any of its slugs and shares under the member key', () => {
    const y = run([{ operator: 'sd/xy-joint', members: ['town/x', 'ud/p-b'], note: 'n' }]);
    expect(y.shared[0]!.members).toEqual(['town/x', 'ud/p-a']);
  });

  it('without the joint entry the school is outside, not lost', () => {
    const y = run([]);
    expect(y.shared).toEqual([]);
    expect(y.outside.map((o) => [o.school.id, o.operator])).toEqual([['PS003', 'sd/xy-joint']]);
  });
});

// ---------------------------------------------------------------- real data

describe('real data', () => {
  const read = readFallEnrollment(
    readFileSync(
      join(PATHS.intake, 'aoe-enrollment/2026-dashboard/Vermont-Education-Dashboard-Enrollment-2004-2026.csv'),
      'utf8',
    ),
  );
  const registry = readRegistry();
  const committees: CommitteeForCompare[] = committeesForCompare(parseYaml(readFileSync(PATHS.groupings, 'utf8')), registry);
  const joint = readJointDistricts(PATHS.jointDistricts);
  const c = (n: number): CommitteeForCompare => {
    const k = committees.find((x) => x.number === n);
    if (!k) throw new Error(`no committee ${n}`);
    return k;
  };

  it('has 18 committees and 116 member columns', () => {
    expect(committees).toHaveLength(18);
    const keys = committees.flatMap((k) => k.members.map((m) => m.key));
    expect(keys).toHaveLength(116);
    expect(new Set(keys).size).toBe(116);
  });

  it('keeps the two-record lines as one member each, and technical centers out of the members', () => {
    const west = c(5).members.filter((m) => m.slugs.length > 1);
    expect(west.map((m) => m.key)).toEqual(['ud/west-river-valley-union-education-district-a-72']);
    expect(west[0]!.slugs).toHaveLength(2);
    expect(c(15).members.filter((m) => m.slugs.length > 1)).toHaveLength(1);
    expect(committees.reduce((t, k) => t + k.tech_centers.length, 0)).toBe(5);
    expect(committees.flatMap((k) => k.members).every((m) => !m.slugs.some((s) => s.startsWith('techcenter/')))).toBe(true);
  });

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
    expect(y26.shared).toEqual([
      { group: 12, members: ['town/jay', 'town/westfield'], school: { id: 'PS374', name: expect.any(String), count: 67 } },
    ]));

  it('2025-26: Jay and Westfield have no school of their own, and PS374 is in neither list', () => {
    expect(ids(y26.byMember.get('town/jay'))).not.toContain('PS374');
    expect(ids(y26.byMember.get('town/westfield'))).not.toContain('PS374');
  });

  it('2025-26: four schools are outside every committee (633 pupils), none unplaced', () => {
    expect(y26.outside).toHaveLength(4);
    expect(y26.outside.reduce((t, o) => t + o.school.count, 0)).toBe(633);
    expect(new Set(y26.outside.map((o) => o.operator))).toEqual(new Set(['town/norwich', 'ud/rivendell-interstate']));
    expect(y26.unplaced).toEqual([]);
    expect(y26.groupOnly).toEqual([]);
    expect(y26.marked.size).toBe(0);
    expect(y26.markedGroups.size).toBe(0);
  });

  const y20 = rollupYear(2020, read, registry, committees, joint);

  // Task 8: two of the three schools got a district from a cited document (registry/corrections.yaml):
  // PS035 Black River -> ud/ludlow-mt-holly-83 and PS002 Addison Central -> ud/addison-northwest-54.
  // PS287 Stowe Middle/High stays without an operator, so it still counts in its group only.
  it('fall 2019: two closed schools count in their group only (Stowe and Isle La Motte)', () => {
    expect(y20.groupOnly.map((g) => [g.school.id, g.group, g.school.count]).sort()).toEqual([
      ['PS148', 19, 20],
      ['PS287', 15, 427],
    ]);
    expect(groupTotal(y20, 15, c(15))).toBe(4142);
    expect(sum(y20.byMember.get('town/stowe'))).toBe(336);
    expect(y20.marked.has('town/stowe')).toBe(true);
  });

  it('fall 2019: Addison Central and Black River sit inside their districts, so nothing is unplaced and no group is marked', () => {
    expect(ids(y20.byMember.get('ud/addison-northwest-54'))).toContain('PS002');
    expect(sum(y20.byMember.get('ud/addison-northwest-54'))).toBe(861); // 800 + 61
    expect(ids(y20.byMember.get('ud/ludlow-mt-holly-83'))).toContain('PS035');
    expect(sum(y20.byMember.get('ud/ludlow-mt-holly-83'))).toBe(283); // 178 + 105
    expect(y20.unplaced).toEqual([]);
    expect([...y20.markedGroups]).toEqual([]);
    expect(y20.marked.has('ud/ludlow-mt-holly-83')).toBe(false);
    expect(groupTotal(y20, 1, c(1))).toBe(3700);
    expect(groupTotal(y20, 3, c(3))).toBe(1753); // 1648 + 105
    expect(groupTotal(y20, 7, c(7))).toBe(2784); // unchanged
  });
});
