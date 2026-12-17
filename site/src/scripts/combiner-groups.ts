/**
 * The first three wizard steps' pure view logic (Start, Your districts, Check
 * your group): which study groups can run and in what order, the supervisory
 * unions and districts the pickers list, and the summary of a picked group.
 * No DOM. Readiness, names, reasons and student counts come from
 * combiner-view.ts; nothing here recomputes them.
 */

import { admScale, blockedReason, leftOutOf, nameOf, readyPicks } from './combiner-view.ts';
import type { CombinerData, LeftOutDistrict } from './combiner-view.ts';

/** A study group can run when two or more of its districts can be combined. */
const MIN_READY = 2;

/** How many member names a group row spells out before "and N more". */
const NAMES_SHOWN = 3;

const NO_SU = 'Not in a supervisory union';

export interface GroupRow {
  number: number;
  name: string;
  total: number;
  ready: number;
  canRun: boolean;
  /** The first three member names, then " and N more". */
  names: string;
  memberSlugs: string[];
}

export interface SuRow {
  slug: string;
  name: string;
  districts: string[];
  total: number;
  ready: number;
}

export interface DistrictRow {
  slug: string;
  name: string;
  suName: string;
  towns: number;
  ready: boolean;
  /** Why it cannot be combined; null when it can. */
  reason: string | null;
}

export interface CheckSummary {
  ready: string[];
  leftOut: LeftOutDistrict[];
  /** Distinct towns of the ready districts. */
  towns: number;
  /** Each ready district's published student count, for the page's year. */
  students: { slug: string; name: string; count: number | null }[];
  pooledStudents: number | null;
}

/** The districts that can be combined come first (member order), then the rest, so the card names districts a visitor can use. */
function namesLine(members: readonly string[], data: CombinerData): string {
  const usable = new Set(readyPicks(members, data));
  const slugs = [...members.filter((s) => usable.has(s)), ...members.filter((s) => !usable.has(s))];
  const shown = slugs.slice(0, NAMES_SHOWN).map((s) => nameOf(s, data)).join(', ');
  const more = slugs.length - NAMES_SHOWN;
  return more > 0 ? `${shown} and ${more} more` : shown;
}

/**
 * The study groups, in the order the Start step lists them: groups that can run
 * first, then by the share of members that are ready (high to low), then by the
 * State's number. Shares are compared by cross-multiplying, so ties are exact.
 */
export function groupRows(data: CombinerData): GroupRow[] {
  const rows = data.groupings.map((g): GroupRow => {
    const ready = readyPicks(g.members, data).length;
    return {
      number: g.number,
      name: g.name,
      total: g.members.length,
      ready,
      canRun: ready >= MIN_READY,
      names: namesLine(g.members, data),
      memberSlugs: [...g.members],
    };
  });
  return rows.sort(
    (a, b) =>
      Number(b.canRun) - Number(a.canRun) ||
      b.ready * a.total - a.ready * b.total ||
      a.number - b.number,
  );
}

/** Why a study group can't run, in one sentence; null when it can. */
export function cantRunText(row: GroupRow): string | null {
  if (row.canRun) return null;
  const has = row.ready === 0 ? 'none' : row.ready === 1 ? 'one' : String(row.ready);
  return `Needs two or more districts that can be combined. This group has ${has}.`;
}

function matches(query: string, ...texts: string[]): boolean {
  const q = query.trim().toLowerCase();
  return q === '' || texts.some((t) => t.toLowerCase().includes(q));
}

/** The supervisory unions whose name contains the query, by name. */
export function suRows(data: CombinerData, query: string): SuRow[] {
  return Object.entries(data.sus)
    .filter(([, su]) => matches(query, su.label))
    .map(([slug, su]) => ({
      slug,
      name: su.label,
      districts: [...su.districts],
      total: su.districts.length,
      ready: readyPicks(su.districts, data).length,
    }))
    .sort((a, b) => a.name.localeCompare(b.name));
}

/**
 * The districts the picker lists, by name. The query matches a district's name
 * or its supervisory union's. Districts that cannot be combined appear only
 * when `showBlocked` is on, each with its reason.
 */
export function districtRows(data: CombinerData, opts: { query: string; showBlocked: boolean }): DistrictRow[] {
  return Object.entries(data.districts)
    .map(([slug, d]): DistrictRow & { search: string } => {
      const su = d.su ? data.sus[d.su]?.label : undefined;
      const name = nameOf(slug, data);
      return {
        slug,
        name,
        suName: su ?? NO_SU,
        towns: d.towns.length,
        ready: d.blockers.length === 0,
        reason: d.blockers.length === 0 ? null : blockedReason(d),
        search: `${name} ${su ?? ''}`,
      };
    })
    .filter((r) => (r.ready || opts.showBlocked) && matches(opts.query, r.search))
    .sort((a, b) => a.name.localeCompare(b.name))
    .map(({ search: _search, ...row }) => row);
}

/** What the Check step shows for the picks: who runs, who is left out and why, towns, student counts. */
export function checkSummary(pickedSlugs: string[], data: CombinerData): CheckSummary {
  // A repeated slug counts once (first occurrence wins), so it cannot double the pool or the towns.
  const picked = [...new Set(pickedSlugs)];
  const ready = readyPicks(picked, data);
  const towns = new Set(ready.flatMap((slug) => data.districts[slug]?.towns ?? []));
  return {
    ready,
    leftOut: leftOutOf(picked, data),
    towns: towns.size,
    students: ready.map((slug) => ({
      slug,
      name: nameOf(slug, data),
      count: admScale([slug], data)?.students ?? null,
    })),
    pooledStudents: admScale(ready, data)?.students ?? null,
  };
}
