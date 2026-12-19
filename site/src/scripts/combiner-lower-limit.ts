/**
 * The words and the small sums for the combiner's lower-limit switch.
 *
 * With the switch on, a grade-band count the State hid takes the lowest the
 * State's published numbers allow (see `admYearsFor` in combiner-view.ts). A
 * lower limit is a bound, never a centre, so every line here says "lowest" or
 * "hid", and none says what the real count is. Pure functions, no DOM; the
 * island (combiner-tool.ts) only places the strings.
 */

import type { CombinerResult, LowerLimitCount } from '@vt-budget/model';

import { admYearsFor, isUsable, nameOf, type CombinerData, type CombinerDistrict } from './combiner-view.ts';

// Whether the switch is offered, and the mode the page then runs in (Q34). They live in
// combiner-view.ts, because planCombiner reads them and this file already imports from there.
export { effectiveMode, lowerLimitAvailable } from './combiner-view.ts';

/** The § 4010(d)(1) grade groups in the engine's order, with the engine's words for them. */
const BANDS = [
  ['prekindergarten', 'prekindergarten'],
  ['kindergarten_through_5', 'kindergarten through grade five'],
  ['grades_6_through_8', 'grades six through eight'],
  ['grades_9_through_12', 'grades nine through 12'],
] as const;

/** The averaging window: each pick's two latest years up to the page's fiscal year. */
const WINDOW_YEARS = 2;

/** True for an AdmYear estimate that is a lower limit (the engine's own test; a plain string estimate is not). */
function isLimit(estimate: unknown): boolean {
  return typeof estimate === 'object' && estimate !== null && (estimate as { lowerLimit?: unknown }).lowerLimit === true;
}

export const COPY = {
  switchLabel: 'Use the lowest student counts the State’s numbers allow',
  switchHelp:
    'The State hides a town’s student count when it covers 10 students or fewer. It still publishes the other towns. ' +
    'We add up the counts that are published. The real count is at least that much, and may be more.',
  statusLine: 'Using the lowest possible student counts. You can change this on step 1.',
  tag: 'Lowest counts',
  pickerHint: 'You can use its lowest counts: turn that on at step 1.',
  meaningMore:
    'With the switch on, we use the lowest count the State’s published numbers allow. The real count is higher.',
  startCount: (row: { ready: number; total: number; lower: number }): string =>
    `${row.ready} of ${row.total} can run, ${row.lower} with lowest counts`,
  linkNote: 'Student counts: the lowest the State’s numbers allow, because the sharer turned that on.',
  glossary:
    '**Lower limit.** The least a number could be. When the State hides a small count to protect students’ privacy, ' +
    'we add up the counts it did publish. The real count is at least that much, and may be more.',
};

/** What part of the students counted sit in a grade group the State hid. */
export interface LowerLimitShare {
  /** 0 to 1: the hidden counts' limits over the whole (a hidden count taken at its limit). */
  share: number;
  /** How many counts are limits. */
  hidden: number;
  /** Every band-year counted: four grade groups in each of the two latest years, for each pick. */
  counts: number;
}

/**
 * The share of students counted that sit in a hidden count, for the usable picks
 * with the switch on. For each usable pick's two latest years up to
 * `data.fiscal_year`: `share = (sum of the limits of hidden bands) / (sum of every
 * band's value, a hidden band at its limit)`. `hidden` counts the hidden bands and
 * `counts` every band-year (four grade groups per year, so 8 per pick with two
 * years). Null when no pick is usable.
 */
export function lowerLimitShare(slugs: readonly string[], data: CombinerData): LowerLimitShare | null {
  let hiddenSum = 0;
  let whole = 0;
  let hidden = 0;
  let counts = 0;
  let usable = 0;
  for (const slug of slugs) {
    const d = data.districts[slug];
    if (d === undefined || !isUsable(d, 'lower_limits')) continue;
    usable += 1;
    for (const y of admYearsFor(d, data.fiscal_year, 'lower_limits').slice(-WINDOW_YEARS)) {
      for (const [key] of BANDS) {
        counts += 1;
        const value = y[key];
        if (typeof value !== 'number') continue;
        whole += value;
        if (isLimit(y.estimates?.[key])) {
          hiddenSum += value;
          hidden += 1;
        }
      }
    }
  }
  if (usable === 0) return null;
  return { share: whole > 0 ? hiddenSum / whole : 0, hidden, counts };
}

/** "About 13 of every 100 students …", or "Fewer than 1 of every 100 …" for a share under a half percent; null when nothing is hidden. */
export function shareLine(s: LowerLimitShare): string | null {
  if (s.hidden === 0) return null;
  const n = Math.round(s.share * 100);
  const rest = 'of every 100 students counted here are in a grade group where the State hid a town’s count.';
  return n === 0 ? `Fewer than 1 ${rest}` : `About ${n} ${rest}`;
}

/** The notice on Result: how many counts and districts used a lowest count. Null when none did. */
export function resultNotice(lowerLimits: ReadonlyArray<LowerLimitCount>): string | null {
  if (lowerLimits.length === 0) return null;
  const n = lowerLimits.length;
  const m = new Set(lowerLimits.map((l) => l.entity)).size;
  return (
    `These rates use the lowest possible student counts for ${n} ${n === 1 ? 'count' : 'counts'} ` +
    `in ${m} ${m === 1 ? 'district' : 'districts'}. The real counts are higher. More students means a lower rate and less spending for each weighted student. ` +
    'So the real rates are probably lower than these, or the same, if every other box is right.'
  );
}

function listOf(parts: readonly string[]): string {
  if (parts.length <= 1) return parts.join('');
  return `${parts.slice(0, -1).join(', ')} and ${parts[parts.length - 1]}`;
}

/** The Check line for a district run on lowest counts; null for one with nothing hidden or one the switch cannot use. */
export function checkLine(d: CombinerDistrict, data: CombinerData): string | null {
  if (d.blockers.length === 0 || !isUsable(d, 'lower_limits')) return null;
  const years = admYearsFor(d, data.fiscal_year, 'lower_limits').slice(-WINDOW_YEARS);
  let k = 0;
  const bands = new Set<string>();
  for (const y of years) {
    for (const [key, label] of BANDS) {
      if (isLimit(y.estimates?.[key])) {
        k += 1;
        bands.add(label);
      }
    }
  }
  if (k === 0) return null;
  const labels = BANDS.map(([, label]) => label).filter((label) => bands.has(label));
  const fy = listOf(years.map((y) => `FY${y.fiscal_year}`));
  return `${nameOf(d.entity, data)}: the State hid ${k} of its student counts (${listOf(labels)}; ${fy}). We used the lowest they could be.`;
}

/**
 * Both lines for Result and step 9: the notice, and the share line (null when the
 * picks have nothing hidden). Null when the engine used no lower limit.
 */
export function lowerNotice(
  outcome: Pick<CombinerResult, 'lowerLimits'>,
  picks: readonly string[],
  data: CombinerData,
): { text: string; share: string | null } | null {
  const text = resultNotice(outcome.lowerLimits);
  if (text === null) return null;
  const s = lowerLimitShare(picks, data);
  return { text, share: s === null ? null : shareLine(s) };
}
