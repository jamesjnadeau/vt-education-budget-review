import { readFileSync } from 'node:fs';

import { parse as parseYaml } from 'yaml';
import { describe, expect, it } from 'vitest';

import { PATHS } from '../paths.ts';
import { readRegistry } from '../registry/store.ts';
import type { Registry, RegistryEntity } from '../registry/types.ts';
import { committeesForCompare } from './rollup.ts';
import type { CommitteeForCompare } from './types.ts';
import { unionsOfGroup } from './unions.ts';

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
const line = (name: string, maps_to: string[]) => ({ name_as_written: name, maps_to, kind: 'district', adm_as_published: null });
const docOf = (committees: unknown[]) => ({ reassignment: { roster_published: true, committees } });

// Unions: su/a (x, y, p1+p2 in group 1; q in group 2), su/b (z in group 1), su/c (w in group 3, q2 in group 2)
const small = regOf(
  ent('su/a', 'su', { aoe_org_id: 'SU001', name: 'A Union' }),
  ent('su/b', 'su', { aoe_org_id: 'SU002', name: 'B Union' }),
  ent('su/c', 'su', { aoe_org_id: 'SU003', name: 'C Union' }),
  ent('town/z', 'town', { supervisory_union: 'su/b' }),
  ent('town/x', 'town', { supervisory_union: 'su/a' }),
  ent('town/y', 'town', { supervisory_union: 'su/a' }),
  ent('ud/p1', 'ud', { supervisory_union: 'su/a' }),
  ent('ud/p2', 'ud', { supervisory_union: 'su/a' }),
  ent('town/q', 'town', { supervisory_union: 'su/a' }),
  ent('town/w', 'town', { supervisory_union: 'su/c' }),
  ent('town/q2', 'town', { supervisory_union: 'su/c' }),
);
const smallDoc = docOf([
  { number: 1, name: 'G1', roster: [line('Z', ['town/z']), line('X', ['town/x']), line('P', ['ud/p1', 'ud/p2']), line('Y', ['town/y'])] },
  { number: 2, name: 'G2', roster: [line('Q', ['town/q']), line('Q2', ['town/q2'])] },
  { number: 3, name: 'G3', roster: [line('W', ['town/w'])] },
]);
const smallCommittees = committeesForCompare(smallDoc, small);
const g = (n: number): CommitteeForCompare => smallCommittees.find((c) => c.number === n)!;

describe('unionsOfGroup', () => {
  it('groups members by union in roster order and lists other groups', () => {
    const u = unionsOfGroup(g(1), smallCommittees, small);
    expect(u.map((x) => x.slug)).toEqual(['su/b', 'su/a']); // order of first member
    expect(u[0]).toEqual({ slug: 'su/b', aoe_org_id: 'SU002', name: 'B Union', members: ['town/z'], other_groups: [] });
    expect(u[1]).toEqual({
      slug: 'su/a',
      aoe_org_id: 'SU001',
      name: 'A Union',
      members: ['town/x', 'ud/p1', 'town/y'], // the two-record line is one member, keyed by its first slug
      other_groups: [2],
    });
    const two = unionsOfGroup(g(2), smallCommittees, small);
    expect(two.map((x) => [x.slug, x.other_groups])).toEqual([
      ['su/a', [1]],
      ['su/c', [3]],
    ]);
  });

  it('throws naming a member with no union, and one whose records sit in two unions', () => {
    const none = regOf(ent('town/n', 'town'));
    const cNone = committeesForCompare(docOf([{ number: 1, name: 'G', roster: [line('N', ['town/n'])] }]), none);
    expect(() => unionsOfGroup(cNone[0]!, cNone, none)).toThrow(/town\/n/);

    const two = regOf(
      ent('su/a', 'su', { aoe_org_id: 'SU001' }),
      ent('su/b', 'su', { aoe_org_id: 'SU002' }),
      ent('ud/m1', 'ud', { supervisory_union: 'su/a' }),
      ent('ud/m2', 'ud', { supervisory_union: 'su/b' }),
    );
    const cTwo = committeesForCompare(docOf([{ number: 1, name: 'G', roster: [line('M', ['ud/m1', 'ud/m2'])] }]), two);
    expect(() => unionsOfGroup(cTwo[0]!, cTwo, two)).toThrow(/ud\/m1/);
  });
});

describe('real data', () => {
  const registry = readRegistry();
  const committees = committeesForCompare(parseYaml(readFileSync(PATHS.groupings, 'utf8')), registry);
  const c = (n: number): CommitteeForCompare => committees.find((x) => x.number === n)!;
  const of = (n: number) => unionsOfGroup(c(n), committees, registry);

  it('group 12: North Country with 14 members, Orleans Central with 2, no other groups', () => {
    const u = of(12);
    const nc = u.find((x) => x.slug === 'su/north-country')!;
    const oc = u.find((x) => x.slug === 'su/orleans-central')!;
    expect(nc.members).toHaveLength(14);
    expect(oc.members).toHaveLength(2);
    expect(nc.other_groups).toEqual([]);
    expect(oc.other_groups).toEqual([]);
  });

  it('group 3: Two Rivers has other_groups [7]; group 10: Caledonia Central has [11, 20]', () => {
    expect(of(3).find((x) => x.slug === 'su/two-rivers')!.other_groups).toEqual([7]);
    expect(of(10).find((x) => x.slug === 'su/caledonia-central')!.other_groups).toEqual([11, 20]);
  });

  it('seven unions have members in more than one group', () => {
    const shared = new Set<string>();
    for (const k of committees) for (const u of unionsOfGroup(k, committees, registry)) if (u.other_groups.length) shared.add(u.slug.replace('su/', ''));
    expect([...shared].sort()).toEqual(
      [
        'greater-rutland-county',
        'two-rivers',
        'windham-southwest',
        'windham-central',
        'southwest-vermont',
        'caledonia-central',
        'orleans-southwest',
      ].sort(),
    );
  });

  it('every one of the 116 members has exactly one union; there are 50 unions in all', () => {
    const memberKeys: string[] = [];
    const unions = new Set<string>();
    for (const k of committees) {
      const us = unionsOfGroup(k, committees, registry);
      for (const u of us) {
        memberKeys.push(...u.members);
        unions.add(u.slug);
      }
      // within a group each member appears once
      expect(us.flatMap((u) => u.members).sort()).toEqual(k.members.map((m) => m.key).sort());
    }
    expect(memberKeys).toHaveLength(116);
    expect(new Set(memberKeys).size).toBe(116);
    expect(unions.size).toBe(50);
  });
});
