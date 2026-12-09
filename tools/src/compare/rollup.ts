/**
 * Attach each school's fall count to a roster member, one school year at a time.
 * Design: docs/superpowers/specs/2026-12-08-group-comparison-page-design.md, "Roll-up rule".
 *
 * A school's row belongs to a member through the school's registry record
 * (`operated_by`), open or closed today. Four cases need more than that:
 *
 *  - a joint school: its operator is on no roster but is shared by two or more members of
 *    one group (the reviewed map in `registry/joint-districts.yaml`). Shown once, counted once.
 *  - no operator: counted in a group's total only when every member of the school's union
 *    (the union on that year's own row) is in that one group. Otherwise unplaced and left
 *    out of the totals. Either way the members it could affect are marked.
 *  - a school id the registry does not know: unplaced, and marks the members of the union
 *    on its row. The build still finishes.
 *  - an operator on no committee: outside. It is on no page.
 */
import { readFileSync } from 'node:fs';

import { parse as parseYaml } from 'yaml';

import type { Registry } from '../registry/types.ts';
import type { EnrollmentRead } from './enrollment-read.ts';
import type { CommitteeForCompare, JointDistrict } from './types.ts';

// ------------------------------------------------------------ small readers

function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

function nonEmptyString(v: unknown): v is string {
  return typeof v === 'string' && v.trim() !== '';
}

// ------------------------------------------------------------ joint districts

const JOINT_TOP_KEYS = new Set(['schema_version', 'joint_districts']);
const JOINT_KEYS = new Set(['operator', 'members', 'note']);

/** Strict check of the parsed `joint-districts.yaml`. Throws on anything unexpected. */
export function parseJointDistricts(doc: unknown): JointDistrict[] {
  if (!isRecord(doc)) throw new Error('joint-districts: the file must be a mapping');
  for (const k of Object.keys(doc)) {
    if (!JOINT_TOP_KEYS.has(k)) throw new Error(`joint-districts: unknown key "${k}"`);
  }
  if (doc.schema_version !== '1.0') {
    throw new Error(`joint-districts: schema_version must be "1.0", not ${JSON.stringify(doc.schema_version)}`);
  }
  const list = doc.joint_districts;
  if (!Array.isArray(list)) throw new Error('joint-districts: joint_districts must be an array');

  const out: JointDistrict[] = [];
  const seen = new Set<string>();
  list.forEach((e: unknown, i: number) => {
    const at = `joint_districts[${i}]`;
    if (!isRecord(e)) throw new Error(`joint-districts: ${at} must be a mapping`);
    for (const k of Object.keys(e)) {
      if (e[k] !== undefined && !JOINT_KEYS.has(k)) throw new Error(`joint-districts: unknown key "${k}" on ${at}`);
    }
    if (!nonEmptyString(e.operator)) throw new Error(`joint-districts: ${at}.operator must be a non-empty string`);
    if (!Array.isArray(e.members) || e.members.length === 0 || !e.members.every(nonEmptyString)) {
      throw new Error(`joint-districts: ${at}.members must be a non-empty array of non-empty strings`);
    }
    if (typeof e.note !== 'string') throw new Error(`joint-districts: ${at}.note must be a string`);
    if (seen.has(e.operator)) throw new Error(`joint-districts: operator "${e.operator}" is listed twice`);
    seen.add(e.operator);
    out.push({ operator: e.operator, members: [...(e.members as string[])], note: e.note });
  });
  return out;
}

export function readJointDistricts(path: string): JointDistrict[] {
  return parseJointDistricts(parseYaml(readFileSync(path, 'utf8')));
}

// ------------------------------------------------------------ committees

type Member = CommitteeForCompare['members'][number];

/**
 * The committees as the compare page needs them, from `registry/groupings.yaml`
 * (`reassignment.committees[].roster[]`). `[]` when the roster is not published.
 * One district line is one member, keyed by its first slug; a line that maps to two
 * registry records owns both. Technical-center lines go to `tech_centers`.
 * Throws naming a district slug the registry does not hold, and a district on two rosters.
 */
export function committeesForCompare(groupingsDoc: unknown, registry: Registry): CommitteeForCompare[] {
  if (!isRecord(groupingsDoc)) return [];
  const r = groupingsDoc.reassignment;
  if (!isRecord(r) || r.roster_published !== true) return [];
  if (!Array.isArray(r.committees) || r.committees.length === 0) {
    throw new Error('groupings: roster_published is true but reassignment.committees is empty');
  }

  const owner = new Map<string, number>(); // slug -> committee number
  const out: CommitteeForCompare[] = [];
  for (const c of r.committees as unknown[]) {
    if (!isRecord(c) || !Number.isInteger(c.number) || !nonEmptyString(c.name) || !Array.isArray(c.roster)) {
      throw new Error('groupings: a committee needs an integer number, a name and a roster');
    }
    const number = c.number as number;
    const members: Member[] = [];
    const techCenters: string[] = [];
    for (const l of c.roster as unknown[]) {
      const at = `committee ${number}`;
      if (!isRecord(l) || !nonEmptyString(l.name_as_written)) {
        throw new Error(`groupings: ${at} has a roster line with no name_as_written`);
      }
      const name = l.name_as_written;
      if (l.kind === 'career_technical_center') {
        techCenters.push(name);
        continue;
      }
      if (l.kind !== 'district') {
        throw new Error(`groupings: ${at} line "${name}" has kind ${JSON.stringify(l.kind)}, expected district or career_technical_center`);
      }
      if (!Array.isArray(l.maps_to) || l.maps_to.length === 0 || !l.maps_to.every(nonEmptyString)) {
        throw new Error(`groupings: ${at} line "${name}" needs maps_to: a non-empty list of slugs`);
      }
      const slugs = [...(l.maps_to as string[])];
      for (const s of slugs) {
        if (!registry.has(s)) {
          throw new Error(`groupings: ${at} line "${name}" names "${s}", which is not in the registry`);
        }
        const prior = owner.get(s);
        if (prior !== undefined) {
          throw new Error(`groupings: "${s}" is on the rosters of committee ${prior} and committee ${number}`);
        }
        owner.set(s, number);
      }
      const adm = l.adm_as_published;
      if (adm !== undefined && adm !== null && typeof adm !== 'number') {
        throw new Error(`groupings: ${at} line "${name}" has an adm_as_published that is not a number`);
      }
      members.push({ key: slugs[0]!, name, slugs, adm_as_published: adm ?? null });
    }
    out.push({ number, name: c.name, members, tech_centers: techCenters });
  }
  return out.sort((a, b) => a.number - b.number);
}

// ------------------------------------------------------------ the roll-up

export interface SchoolRef {
  readonly id: string;
  readonly name: string;
  readonly count: number;
  /** The school's own figure, 0..1; null when it has none. */
  readonly rate?: number | null;
  readonly rate_state?: 'value' | 'withheld' | 'not_published';
}

export interface YearRollup {
  readonly file_year: number;
  /** Member key -> its schools that year. A member with no school that year has no entry. */
  readonly byMember: ReadonlyMap<string, readonly SchoolRef[]>;
  readonly shared: readonly {
    readonly group: number;
    readonly members: readonly string[];
    readonly school: SchoolRef;
  }[];
  /** No operator, and the whole union is in one group. */
  readonly groupOnly: readonly { readonly group: number; readonly school: SchoolRef; readonly su: string }[];
  readonly unplaced: readonly {
    readonly school: SchoolRef;
    readonly su: string | null;
    readonly why: 'no_operator' | 'not_in_registry';
  }[];
  /** Operator is on no committee. */
  readonly outside: readonly { readonly school: SchoolRef; readonly operator: string }[];
  /** Member keys to mark "may leave out closed schools". */
  readonly marked: ReadonlySet<string>;
  /** Groups whose total leaves a school out. */
  readonly markedGroups: ReadonlySet<number>;
}

const byId = (a: { school: SchoolRef }, b: { school: SchoolRef }): number =>
  a.school.id < b.school.id ? -1 : a.school.id > b.school.id ? 1 : 0;

interface JointPlace {
  readonly group: number;
  readonly members: readonly string[]; // member keys, in the file's order
}

export function rollupYear(
  fileYear: number,
  read: Pick<EnrollmentRead, 'counts' | 'su' | 'names'>,
  registry: Registry,
  committees: readonly CommitteeForCompare[],
  joint: readonly JointDistrict[],
): YearRollup {
  // Index the roster: which member (and group) owns each registry slug.
  const memberOf = new Map<string, { member: Member; group: number }>();
  for (const c of committees)
    for (const m of c.members) for (const s of m.slugs) memberOf.set(s, { member: m, group: c.number });

  // Joint districts: check each against the roster before using any.
  const jointPlace = new Map<string, JointPlace>();
  for (const j of joint) {
    const keys: string[] = [];
    const groups = new Set<number>();
    for (const slug of j.members) {
      const owner = memberOf.get(slug);
      if (!owner) throw new Error(`joint district ${j.operator}: member "${slug}" is on no committee roster`);
      if (!keys.includes(owner.member.key)) keys.push(owner.member.key);
      groups.add(owner.group);
    }
    if (keys.length < 2) throw new Error(`joint district ${j.operator} must name at least two distinct roster members`);
    if (groups.size > 1) {
      throw new Error(`joint district ${j.operator}: its members are in different groups (${[...groups].sort((a, b) => a - b).join(', ')})`);
    }
    jointPlace.set(j.operator, { group: [...groups][0]!, members: keys });
  }

  // Registry lookups by the AOE id the enrollment file uses.
  const schoolByOrgId = new Map<string, string>(); // aoe id -> school slug
  const suByOrgId = new Map<string, string>(); // aoe id -> su slug
  for (const e of registry.values()) {
    if (!e.aoe_org_id) continue;
    if (e.type === 'school') schoolByOrgId.set(e.aoe_org_id, e.slug);
    else if (e.type === 'su') suByOrgId.set(e.aoe_org_id, e.slug);
  }

  // The members of each union, and the groups they sit in.
  const unionMembers = new Map<string, { members: Member[]; groups: Set<number> }>();
  for (const c of committees) {
    for (const m of c.members) {
      for (const s of m.slugs) {
        const su = registry.get(s)?.supervisory_union;
        if (!su) continue;
        let u = unionMembers.get(su);
        if (!u) unionMembers.set(su, (u = { members: [], groups: new Set() }));
        if (!u.members.includes(m)) u.members.push(m);
        u.groups.add(c.number);
      }
    }
  }

  const byMember = new Map<string, SchoolRef[]>();
  const shared: { group: number; members: string[]; school: SchoolRef }[] = [];
  const groupOnly: { group: number; school: SchoolRef; su: string }[] = [];
  const unplaced: { school: SchoolRef; su: string | null; why: 'no_operator' | 'not_in_registry' }[] = [];
  const outside: { school: SchoolRef; operator: string }[] = [];
  const marked = new Set<string>();
  const markedGroups = new Set<number>();

  const markUnion = (su: string | null, markGroups: boolean): void => {
    const u = su ? unionMembers.get(su) : undefined;
    if (!u) return;
    for (const m of u.members) marked.add(m.key);
    if (markGroups) for (const g of u.groups) markedGroups.add(g);
  };

  for (const [id, years] of read.counts) {
    const count = years.get(fileYear);
    if (count === undefined) continue;
    const entity = registry.get(schoolByOrgId.get(id) ?? '');
    const school: SchoolRef = { id, name: read.names.get(id) ?? entity?.name ?? id, count };
    const rowSu = read.su.get(`${id}|${fileYear}`);
    const su = (rowSu ? suByOrgId.get(rowSu) : undefined) ?? null;

    if (!entity) {
      unplaced.push({ school, su, why: 'not_in_registry' });
      markUnion(su, true);
      continue;
    }

    const op = entity.operated_by;
    if (!op) {
      const u = su ? unionMembers.get(su) : undefined;
      if (!su || !u) {
        unplaced.push({ school, su, why: 'no_operator' });
      } else if (u.groups.size === 1) {
        groupOnly.push({ group: [...u.groups][0]!, school, su });
        markUnion(su, false);
      } else {
        unplaced.push({ school, su, why: 'no_operator' });
        markUnion(su, true);
      }
      continue;
    }

    const owner = memberOf.get(op);
    if (owner) {
      const list = byMember.get(owner.member.key) ?? [];
      list.push(school);
      byMember.set(owner.member.key, list);
      continue;
    }
    const place = jointPlace.get(op);
    if (place) {
      shared.push({ group: place.group, members: [...place.members], school });
      continue;
    }
    outside.push({ school, operator: op });
  }

  for (const list of byMember.values()) list.sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
  shared.sort((a, b) => a.group - b.group || byId(a, b));
  groupOnly.sort((a, b) => a.group - b.group || byId(a, b));
  unplaced.sort(byId);
  outside.sort(byId);

  return { file_year: fileYear, byMember, shared, groupOnly, unplaced, outside, marked, markedGroups };
}

/**
 * Pupils in a group that year: distinct schools behind its columns. Members' own schools,
 * schools shared by its members (once), and schools of no operator whose union is wholly in it.
 */
export function groupTotal(r: YearRollup, group: number, committee: CommitteeForCompare): number {
  if (committee.number !== group) {
    throw new Error(`groupTotal: asked for group ${group} but was given committee ${committee.number}`);
  }
  const counted = new Map<string, number>();
  for (const m of committee.members) for (const s of r.byMember.get(m.key) ?? []) counted.set(s.id, s.count);
  for (const s of r.shared) if (s.group === group) counted.set(s.school.id, s.school.count);
  for (const g of r.groupOnly) if (g.group === group) counted.set(g.school.id, g.school.count);
  let total = 0;
  for (const n of counted.values()) total += n;
  return total;
}
