/**
 * How many districts the combiner can pool, read from the built combiner data.
 * `npm run combiner:coverage` prints it; a test pins the real FY2026 numbers so a
 * change to them is always on purpose.
 */

import type { CombinerData } from './combiner-data.ts';

export type BlockerKind = 'no_spending' | 'no_counts' | 'withheld' | 'unavailable' | 'no_towns' | 'other';

/** Sorts one blocker sentence that `combiner-data.ts` writes into its kind. */
export function blockerKind(sentence: string): BlockerKind {
  if (sentence === 'No published education spending.') return 'no_spending';
  if (sentence === 'No average daily membership (students counted) is available.') return 'no_counts';
  if (sentence === 'No member towns are listed for it.') return 'no_towns';
  if (sentence.endsWith(' is withheld by the state.')) return 'withheld';
  if (sentence.endsWith(' is not available.')) return 'unavailable';
  return 'other';
}

export interface CombinerCoverage {
  districts: number;
  listed: number;
  ready: number;
  blocked: number;
  lower_limit_ok: number;
  /** Blocked districts by their blocker kinds: the sorted distinct kinds joined by `+`. */
  by_kinds: Record<string, number>;
  blocked_slugs: string[];
  /** Towns served by more than one district. */
  shared_towns: number;
  /** Shared towns whose serving districts are all members of one study group. */
  shared_towns_one_group: number;
  /** Listed districts pooled on AOE's FY2026 long-term counts. */
  long_term: number;
}

/** The sorted distinct blocker kinds of one district, joined by `+`. */
export function kindsKey(blockers: readonly string[]): string {
  return [...new Set(blockers.map(blockerKind))].sort().join('+');
}

export function combinerCoverage(data: CombinerData): CombinerCoverage {
  const all = Object.values(data.districts);
  const listed = all;
  const blockedList = listed.filter((d) => d.blockers.length > 0);
  const by_kinds: Record<string, number> = {};
  for (const d of blockedList) {
    const key = kindsKey(d.blockers);
    by_kinds[key] = (by_kinds[key] ?? 0) + 1;
  }
  const shared = Object.values(data.towns).filter((t) => t.districts.length > 1);
  const groups = data.groupings.map((g) => new Set(g.members));
  return {
    districts: all.length,
    listed: listed.length,
    ready: listed.length - blockedList.length,
    blocked: blockedList.length,
    lower_limit_ok: listed.filter((d) => d.lower_limit_ok).length,
    by_kinds: Object.fromEntries(Object.entries(by_kinds).sort(([a], [b]) => a.localeCompare(b))),
    blocked_slugs: blockedList.map((d) => d.entity).sort(),
    shared_towns: shared.length,
    shared_towns_one_group: shared.filter((t) => groups.some((g) => t.districts.every((s) => g.has(s)))).length,
    long_term: listed.filter((d) => d.adm_long_term).length,
  };
}

/** One CSV row per blocked district: `slug,label,su,kinds,blockers` (blockers joined by ` | `). */
export function blockedCsv(data: CombinerData): string {
  const cell = (v: string): string => (/[",\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v);
  const rows = Object.values(data.districts)
    .filter((d) => d.blockers.length > 0)
    .sort((a, b) => a.entity.localeCompare(b.entity))
    .map((d) => [d.entity, d.label, d.su ?? '', kindsKey(d.blockers), d.blockers.join(' | ')].map(cell).join(','));
  return ['slug,label,su,kinds,blockers', ...rows].join('\n') + '\n';
}
