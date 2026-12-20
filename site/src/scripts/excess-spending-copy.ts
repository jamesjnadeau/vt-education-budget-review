/**
 * Year-aware wording for the wizard's excess spending boxes.
 *
 * 2026 Acts No. 169 changes what two of the boxes on the State figure step mean
 * from fiscal year 2028 (the cut-over lives in `ACT_169_FIRST_FISCAL_YEAR` in
 * model/src/tax.ts, citing Sec. 16(c),(d)):
 *
 *   - the bond box covers bonds approved before July 1, 2026, not 2024 (Sec. 2);
 *   - the statewide average box becomes the "excess spending base": the FY2025
 *     statewide average, raised for inflation, and the threshold is a percent
 *     of it that steps down from 115.5% (Secs. 6-7).
 *
 * The page is built with the FY2027-and-earlier wording, and that markup is
 * never edited for those years. For an Act 169 year the island swaps in the
 * new wording; switching back puts the built markup back exactly as it was.
 *
 * Pure apart from the `innerHTML` of the three targets it is handed, so it can
 * be tested without a browser.
 */

import { act169ExcessSpendingApplies, excessSpendingInputLabels, type ParameterSet } from '@vt-budget/model';

const THRESHOLD_KEY = 'tax.excess_spending_threshold_ratio';

/** The new wording for an Act 169 year. Each field is HTML for one element. */
export interface ExcessSpendingCopy {
  /** `<label for="statewide-avg">` */
  readonly averageLabel: string;
  /** The help paragraph under the statewide average box. */
  readonly averageHelp: string;
  /** `<label for="bond-exclusion">` */
  readonly bondLabel: string;
}

/**
 * The threshold as a percent ("115.5%"), read from the year's parameter, or
 * null when the parameter is missing, not a number, or not verified: the page
 * then words the help without a number rather than quoting an unchecked one.
 */
export function thresholdPercent(set: Pick<ParameterSet, 'parameters'>): string | null {
  const param = set.parameters.get(THRESHOLD_KEY);
  if (!param || typeof param.value !== 'number' || param.citation.verified !== true) return null;
  return `${Number((param.value * 100).toFixed(2))}%`;
}

/**
 * The wording for a parameter set's year, or null for FY2027 and earlier (and
 * the example), meaning "show the page as it was built".
 */
export function excessSpendingCopy(set: Pick<ParameterSet, 'fiscal_year' | 'parameters'>): ExcessSpendingCopy | null {
  if (!act169ExcessSpendingApplies(set.fiscal_year)) return null;
  const percent = thresholdPercent(set);
  const over =
    percent === null
      ? 'above the <em>excess spending threshold</em> (a set percent of this base) counts as <em>excess spending</em>'
      : `above ${percent} of this base counts as <em>excess spending</em>`;
  return {
    averageLabel: 'Excess spending base per student (set by the Secretary of Education)',
    averageHelp:
      `Under <strong>32 V.S.A. § 5401(12)</strong>, as changed by <strong>Act 169 of 2026</strong>, a district's ` +
      `per-pupil spending ${over}. Excess spending raises the homestead tax rate. ` +
      `The base is the statewide average district per-pupil education spending for fiscal year 2025, ` +
      `raised each year to keep up with prices (inflation). The Secretary of Education sets it on or before ` +
      `November 15 each year. The Vermont Agency of Education publishes it. Enter that published number here. ` +
      `When a fiscal year's figure has been recorded in the tool's parameters, selecting that year fills this ` +
      `in for you, and you can still override it.`,
    bondLabel: `Principal &amp; interest on bonds approved before ${excessSpendingInputLabels(set.fiscal_year).bondCutoffDate} ($)`,
  };
}

/** Anything with an `innerHTML`: a DOM element on the page, a plain object in a test. */
export interface CopyTarget {
  innerHTML: string;
}

export interface ExcessSpendingTargets {
  readonly averageLabel: CopyTarget | null;
  readonly averageHelp: CopyTarget | null;
  readonly bondLabel: CopyTarget | null;
}

/**
 * Remember the built markup of the three targets, and return a function that
 * shows a year's wording (or, given null, the built markup again). A target
 * already showing the wanted text is not written, so a FY2027 page that never
 * visits FY2028 is never touched.
 */
export function excessSpendingLabeller(targets: ExcessSpendingTargets): (copy: ExcessSpendingCopy | null) => void {
  const keys = ['averageLabel', 'averageHelp', 'bondLabel'] as const;
  const built = new Map<(typeof keys)[number], string>();
  for (const key of keys) {
    const target = targets[key];
    if (target) built.set(key, target.innerHTML);
  }
  return (copy) => {
    for (const key of keys) {
      const target = targets[key];
      const want = copy === null ? built.get(key) : copy[key];
      if (target && want !== undefined && target.innerHTML !== want) target.innerHTML = want;
    }
  };
}
