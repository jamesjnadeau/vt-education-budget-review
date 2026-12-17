/**
 * The data the step-9 card needs on /combiner/, cut down to what it reads, so
 * the page does not inline the whole price series or every year of spending.
 * Pure; the page's frontmatter calls these on the generated JSON.
 */

import { fiscalYearQuarters, type DeflatorRecord } from '@vt-budget/model';

import type { PrefillSpending } from './adm-prefill.ts';

/** The fiscal year the foundation formula's phase-in starts from. */
const FY2025 = '2025';

const QUARTER_KEY = /^\d{4}Q[1-4]$/;

/**
 * The series with only the quarters from the first quarter of `fromFiscalYear`
 * on (from 2025: 2024Q3 on). The card's price change reads the FY2025 index, the
 * latest full fiscal year and the last quarter, all of which are kept; every
 * other field is kept as it is.
 */
export function trimDeflator(series: DeflatorRecord, fromFiscalYear: number): DeflatorRecord {
  const first = fiscalYearQuarters(fromFiscalYear)[0];
  const quarters = Object.fromEntries(Object.entries(series.quarters).filter(([key]) => QUARTER_KEY.test(key) && key >= first));
  return { ...series, quarters };
}

/**
 * The FY2025 spending of the listed districts, and nothing else. A district with
 * no FY2025 figure is left out (the card then leaves the box blank and says why).
 */
export function fy2025Slice(
  resolvedAdmSpending: Record<string, Record<string, PrefillSpending>>,
  slugs: readonly string[],
): Record<string, Record<string, PrefillSpending>> {
  const out: Record<string, Record<string, PrefillSpending>> = {};
  for (const slug of slugs) {
    const figure = resolvedAdmSpending[slug]?.[FY2025];
    if (figure !== undefined) out[slug] = { [FY2025]: figure };
  }
  return out;
}
