/**
 * Education spending per supervisory union and fiscal year, for the chart on
 * each SU page, from two sources.
 *
 * 1. The SU's own budget records (entity `su/<slug>`): one figure per fiscal
 *    year, with the status of the budget it came from, so the chart can tell an
 *    adopted budget from a warned one.
 * 2. AOE's EdSpend records (`warehouse/aoe-edspend`): every district's
 *    education spending, summed per SU and year, status `aoe`. A year is left
 *    out when the sum cannot be trusted (a member row stated as $0 or without a
 *    resolved district, or a different set of districts than the SU's latest
 *    AOE year).
 *
 * `mergeSuSpending` puts them together; AOE wins when both have a year.
 */

export interface SuSpendingInput {
  readonly entity: string;
  readonly fiscal_year: number;
  readonly status: string;
  readonly education_spending?: number | null;
}

export interface SuSpendingPoint {
  readonly fiscal_year: number;
  readonly education_spending: number;
  /** proposed | warned | approved | actual: where the budget was in its life. */
  readonly status: string;
}

/** The year's budget in its most settled state wins; an empty record never does. */
const STATUS_RANK: Record<string, number> = { approved: 4, actual: 3, warned: 2, proposed: 1 };

/** Slug without the `su/` prefix -> points, oldest year first. SUs with no spending figure are absent. */
export function buildSuSpending(budgets: readonly SuSpendingInput[]): Record<string, SuSpendingPoint[]> {
  const best = new Map<string, Map<number, SuSpendingPoint>>();
  for (const b of budgets) {
    if (!b.entity.startsWith('su/')) continue;
    if (b.education_spending === null || b.education_spending === undefined) continue;
    const slug = b.entity.slice('su/'.length);
    const years = best.get(slug) ?? new Map<number, SuSpendingPoint>();
    const held = years.get(b.fiscal_year);
    if (!held || (STATUS_RANK[b.status] ?? 0) > (STATUS_RANK[held.status] ?? 0)) {
      years.set(b.fiscal_year, {
        fiscal_year: b.fiscal_year,
        education_spending: b.education_spending,
        status: b.status,
      });
    }
    best.set(slug, years);
  }
  const out: Record<string, SuSpendingPoint[]> = {};
  for (const slug of [...best.keys()].sort()) {
    out[slug] = [...best.get(slug)!.values()].sort((a, b) => a.fiscal_year - b.fiscal_year);
  }
  return out;
}

export interface AoeDistrictRow {
  readonly entity: string | null;
  readonly su?: string | null | undefined;
  readonly education_spending?: number | null | undefined;
}

export interface AoeSuRecord {
  readonly fiscal_year: number;
  readonly districts: ReadonlyArray<AoeDistrictRow>;
}

/** Slug without `su/` -> one `aoe` point per year the district rows can be trusted, oldest first. */
export function aoeSuSpending(records: ReadonlyArray<AoeSuRecord>): Record<string, SuSpendingPoint[]> {
  const rowsBySu = new Map<string, Map<number, AoeDistrictRow[]>>();
  for (const record of records) {
    for (const d of record.districts) {
      if (!d.su) continue;
      const years = rowsBySu.get(d.su) ?? new Map<number, AoeDistrictRow[]>();
      years.set(record.fiscal_year, [...(years.get(record.fiscal_year) ?? []), d]);
      rowsBySu.set(d.su, years);
    }
  }
  const out: Record<string, SuSpendingPoint[]> = {};
  for (const su of [...rowsBySu.keys()].sort()) {
    const years = rowsBySu.get(su)!;
    const latest = Math.max(...years.keys());
    const latestSet = new Set(years.get(latest)!.map((d) => d.entity));
    const points: SuSpendingPoint[] = [];
    for (const [fiscal_year, rows] of [...years].sort((a, b) => a[0] - b[0])) {
      if (rows.some((d) => !d.entity || !((d.education_spending ?? 0) > 0))) continue;
      const set = new Set(rows.map((d) => d.entity));
      if (set.size !== latestSet.size || [...set].some((e) => !latestSet.has(e))) continue;
      points.push({
        fiscal_year,
        education_spending: rows.reduce((sum, d) => sum + d.education_spending!, 0),
        status: 'aoe',
      });
    }
    if (points.length > 0) out[su.replace(/^su\//, '')] = points;
  }
  return out;
}

export interface SuSpendingDifference {
  readonly slug: string;
  readonly fiscal_year: number;
  readonly own: number;
  readonly own_status: string;
  readonly aoe: number;
}

/** AOE replaces an own figure for the same year; years only one side has are kept. */
export function mergeSuSpending(
  own: Record<string, SuSpendingPoint[]>,
  aoe: Record<string, SuSpendingPoint[]>,
): { series: Record<string, SuSpendingPoint[]>; differences: SuSpendingDifference[] } {
  const series: Record<string, SuSpendingPoint[]> = {};
  const differences: SuSpendingDifference[] = [];
  for (const slug of [...new Set([...Object.keys(own), ...Object.keys(aoe)])].sort()) {
    const byYear = new Map<number, SuSpendingPoint>((own[slug] ?? []).map((p) => [p.fiscal_year, p]));
    for (const p of aoe[slug] ?? []) {
      const held = byYear.get(p.fiscal_year);
      if (held && held.education_spending !== p.education_spending) {
        differences.push({
          slug,
          fiscal_year: p.fiscal_year,
          own: held.education_spending,
          own_status: held.status,
          aoe: p.education_spending,
        });
      }
      byYear.set(p.fiscal_year, p);
    }
    series[slug] = [...byYear.values()].sort((a, b) => a.fiscal_year - b.fiscal_year);
  }
  differences.sort((a, b) => a.slug.localeCompare(b.slug) || a.fiscal_year - b.fiscal_year);
  return { series, differences };
}
