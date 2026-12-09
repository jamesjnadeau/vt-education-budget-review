/**
 * A group's supervisory unions: which union each roster member sits in, and which other
 * groups have a member in the same union. Design: stage 2 spec, "Stage 2 findings and decisions".
 * A member's union is the `supervisory_union` of its registry records; nothing is matched by name.
 */
import type { Registry } from '../registry/types.ts';
import type { CommitteeForCompare } from './types.ts';

export interface GroupUnion {
  readonly slug: string;
  readonly aoe_org_id: string;
  readonly name: string;
  /** Member keys in this group, roster order. */
  readonly members: readonly string[];
  /** Other committees with a member in this union, ascending. */
  readonly other_groups: readonly number[];
}

type Member = CommitteeForCompare['members'][number];

function unionOf(m: Member, registry: Registry): string {
  const found = new Set<string>();
  for (const s of m.slugs) {
    const su = registry.get(s)?.supervisory_union;
    if (su) found.add(su);
  }
  if (found.size === 0) throw new Error(`unions: member "${m.key}" has no supervisory union on its registry records`);
  if (found.size > 1) {
    throw new Error(`unions: member "${m.key}" has records in two unions (${[...found].sort().join(', ')})`);
  }
  return [...found][0]!;
}

/** The unions of one group, in the order of each union's first member. */
export function unionsOfGroup(
  committee: CommitteeForCompare,
  committees: readonly CommitteeForCompare[],
  registry: Registry,
): GroupUnion[] {
  const bySlug = new Map<string, { members: string[] }>();
  for (const m of committee.members) {
    const su = unionOf(m, registry);
    let u = bySlug.get(su);
    if (!u) bySlug.set(su, (u = { members: [] }));
    u.members.push(m.key);
  }

  const out: GroupUnion[] = [];
  for (const [slug, u] of bySlug) {
    const e = registry.get(slug);
    if (!e || e.type !== 'su' || !e.aoe_org_id) {
      throw new Error(`unions: "${slug}" is not a supervisory union with an AOE id in the registry`);
    }
    const others = new Set<number>();
    for (const c of committees) {
      if (c.number === committee.number) continue;
      for (const m of c.members) if (unionOf(m, registry) === slug) others.add(c.number);
    }
    out.push({
      slug,
      aoe_org_id: e.aoe_org_id,
      name: e.name,
      members: u.members,
      other_groups: [...others].sort((a, b) => a - b),
    });
  }
  return out;
}
