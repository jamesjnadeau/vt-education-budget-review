/**
 * The compare card's FY2025 spending box: what AOE's figure fills in, and the
 * sum a merged district would use. Pure, so it is tested without a DOM.
 *
 * The foundation formula's phase-in (FY2030 to FY2033) starts from what the
 * district spent in FY2025, so the card has its own box for it, filled from the
 * same AOE education spending table as the page's spending box.
 */

import type { PrefillSpending } from './adm-prefill.ts';

/** The fiscal year the formula's phase-in starts from. */
const FISCAL_YEAR = '2025';

/**
 * The box's text and the note under it. AOE's figure fills the box with a whole
 * number of dollars; a district with no FY2025 figure, or one stated as 0 (the
 * same above-0 rule as the sum below), leaves it blank (the card then shows a
 * dash and says what it needs).
 */
export function fy2025SpendingFill(spending: PrefillSpending | undefined): { value: string; note: string } {
  if (!spending || !Number.isFinite(spending.value) || spending.value <= 0) {
    return { value: '', note: 'not available from AOE for FY2025; field left blank' };
  }
  return { value: String(spending.value), note: 'from the AOE figure for FY2025' };
}

/**
 * A merged district's FY2025 spending: the sum of its old districts' figures
 * (the statute does not say; see the spec's "Readings of the law"). A sum is
 * offered only when EVERY old district has a figure above 0, because a sum with
 * a missing part would look whole and be too low. Null otherwise, and for an
 * empty list.
 *
 * No caller passes a list today: the registry has no predecessor links.
 */
export function sumPredecessorSpending(
  predecessors: readonly string[],
  spending: Readonly<Record<string, Readonly<Record<string, PrefillSpending>>>>,
): { value: number; note: string } | null {
  if (predecessors.length === 0) return null;
  let total = 0;
  for (const entity of predecessors) {
    const value = spending[entity]?.[FISCAL_YEAR]?.value;
    if (value === undefined || !Number.isFinite(value) || value <= 0) return null;
    total += value;
  }
  const count = predecessors.length;
  return { value: total, note: `a sum of ${count} old ${count === 1 ? 'district' : 'districts'}` };
}
