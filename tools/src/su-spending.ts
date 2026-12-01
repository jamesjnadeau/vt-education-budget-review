/**
 * Education spending per supervisory union and fiscal year, for the chart on
 * each SU page. Reads the SU's own budget records (entity `su/<slug>`), takes
 * one spending figure per fiscal year, and says which status of the budget it
 * came from so the chart can tell an adopted budget from a warned one.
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
