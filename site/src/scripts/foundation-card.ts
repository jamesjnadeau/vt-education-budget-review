/**
 * The compare card's model: lines, words and a five-year strip, built from the
 * engine's `FoundationResult`. Pure, no DOM; the view (foundation-card-view.ts)
 * only draws what is here. Nothing in this module reads a box or the page.
 *
 * Read with the spec's "The card and the slider" and "\"At least\", ranges and
 * the unverified rule". Three rules shape it:
 *
 *   1. Every foundation figure carries a direction the card says out loud: the
 *      payment is "at least" (special education and the newcomer weight are
 *      left out), extra spending is "at most" below the limit and "at least" at
 *      it, the limit is "at least" (it is built from the same lower base), and
 *      the two parts of the rate are assumptions.
 *   2. While ANY node under ANY year's roots is unverified, the card shows no
 *      number at all: every line is a dash, and the strip draws every year, so
 *      the union of the five years' roots is what counts.
 *   3. A missing price series gives dashes and says so.
 *
 * Dollars and rates go through `formatValue`; nothing is hand-formatted.
 */

import {
  FOUNDATION_YEARS,
  formatRange,
  formatValue,
  walk,
  type CalcNode,
  type FoundationResult,
  type FoundationYear,
  type Unit,
} from '@vt-budget/model';

import { blankBoxesLine } from './wizard/formula.ts';

export type Direction = 'at_least' | 'at_most' | 'assumption' | 'exact';

export interface CardLine {
  id: 'payment' | 'extra_spending' | 'limit' | 'statewide_part' | 'extra_part' | 'compare';
  label: string;
  text: string;
  direction: Direction | null;
  /** Why the text is a dash, in plain words; null when it shows a number. */
  needs: string | null;
}

export interface CardModel {
  year: FoundationYear;
  yearWords: string;
  blocked: 'none' | 'unverified' | 'no_series';
  /** One line above the card when it is blocked ("These numbers are not checked yet."); null otherwise. */
  topLine: string | null;
  lines: CardLine[];
  todayText: string;
  foundationText: string;
  differenceText: string;
  strip: { year: FoundationYear; paymentText: string; rateText: string }[];
  dollarsNote: string;
  /** The one plain sentence on the early years being mostly today's rate. */
  phaseInNote: string;
  omissions: string[];
  capNote: string;
  notLawNote: string;
}

export interface CardOptions {
  /** True in example mode: the dollars note says the figures are made-up examples. */
  example?: boolean;
}

export const DASH = '—';

export const SLIDER_WORDS: Record<FoundationYear, string> = {
  2030: 'Year 1 of 4 of the move to the new formula',
  2031: 'Year 2 of 4 of the move to the new formula',
  2032: 'Year 3 of 4 of the move to the new formula',
  2033: 'Year 4 of 4 of the move to the new formula',
  2034: 'The move is done',
};

/** The words for each direction, as the card says them. */
export const DIRECTION_WORDS: Record<Direction, string> = {
  at_least: 'at least',
  at_most: 'at most',
  assumption: 'an assumption',
  exact: 'exact',
};

const TOP_LINE_UNVERIFIED = 'These numbers are not checked yet.';
const TOP_LINE_NO_SERIES = 'The price series is missing, so these numbers cannot be worked out.';

const NOT_LAW_NOTE = 'This is not law yet. It follows Act 73 as Act 170 changed it.';
const CAP_NOTE =
  'The limit on extra spending keeps falling: it is 9% in 2035 and drops to 5% from 2039.';
const YIELD_NEEDS = 'Type a yield above 0 to see this.';

/** What each omission does to the figures the card shows. */
const OMISSIONS: ReadonlyArray<readonly [string, Direction]> = [
  ['special education and newcomer counts (would raise the payment)', 'at_least'],
  ['the floor that protects a district whose students fell by a lot', 'at_least'],
  ['small and sparse school grants', 'at_least'],
  ['old building debt and building costs (outside the limit)', 'at_least'],
  ['the income-based homestead exemption', 'at_most'],
  ['tuition rules for the first four years', 'assumption'],
];

const OMISSION_TAIL: Record<Direction, string> = {
  at_least: 'so the figures here are at least this much',
  at_most: 'so the figures here are at most this much',
  assumption: 'so this is an assumption',
  exact: 'so the figures here are exact',
};

/** A node's value as text, with its band only when low and high differ (a point is not a band). */
function show(node: CalcNode, unit: Unit): string {
  if (node.value === null) return DASH;
  const text = formatValue(node.value, unit);
  const band = node.range !== null && node.range.low !== node.range.high ? formatRange(node.range, node.unit) : null;
  return band === null ? text : `${text} (range ${band})`;
}

/** The rate node's value, as plain dollars-per-$100 text. */
function rate(node: CalcNode): string {
  return show(node, 'rate_per_100');
}

/** "$0.11 less", "$0.05 more", "no change"; a dash when there is no difference. */
function differenceWords(node: CalcNode): string {
  if (node.value === null) return DASH;
  const size = formatValue(Math.abs(node.value), 'rate_per_100');
  if (size === formatValue(0, 'rate_per_100')) return 'no change';
  return node.value > 0 ? `${size} more` : `${size} less`;
}

/** True when any node under any year's roots is unverified. */
function anyUnverified(result: FoundationResult): boolean {
  let found = false;
  for (const year of FOUNDATION_YEARS) {
    for (const root of result.rootsFor(year)) {
      walk(root, (n) => {
        if (n.status === 'unverified') found = true;
      });
    }
  }
  return found;
}

/** "2026Q3" as "quarter 3 of 2026"; anything else as it is. */
function quarterWords(q: string | null): string {
  const m = q === null ? null : /^(\d{4})Q([1-4])$/.exec(q);
  return m === null ? (q ?? '') : `quarter ${m[2]} of ${m[1]}`;
}

function dollarsNote(result: FoundationResult, example: boolean): string {
  const latest = result.asOf.latestFullFiscalYear;
  if (latest === null) return '';
  const budget = 'We assume your budget is in those dollars too.';
  if (example) {
    return `All dollars are FY${latest} dollars. The price and law figures here are made-up examples, not real data. ${budget}`;
  }
  const through = quarterWords(result.asOf.lastQuarter);
  const credit = `Source: U.S. Bureau of Economic Analysis${through === '' ? '' : `, through ${through}`}`;
  return `All dollars are FY${latest} dollars (${credit}). ${budget}`;
}

/** The sentence on the early years, with the shares when they are known. */
function phaseInNote(result: FoundationResult, withNumbers: boolean): string {
  const lead = 'In the first years your rate is mostly today’s rate.';
  const shares = ([2030, 2031, 2032, 2033] as const).map((y) => result.years[y].share?.value ?? null);
  if (!withNumbers || shares.some((s) => s === null)) {
    return `${lead} The law blends in the new rate a step at a time.`;
  }
  const pct = shares.map((s) => `${Math.round((s as number) * 100)}%`);
  const list = `${pct.slice(0, -1).join(', ')} and ${pct[pct.length - 1]}`;
  return `${lead} The law keeps ${list} of the part of today’s rate that is above the statewide rate, one year at a time.`;
}

export function cardModel(
  result: FoundationResult,
  year: FoundationYear,
  blank: ReadonlySet<string>,
  options: CardOptions = {},
): CardModel {
  const y = result.years[year];
  const blocked: CardModel['blocked'] = anyUnverified(result)
    ? 'unverified'
    : result.priceRatio.value === null
      ? 'no_series'
      : 'none';
  const closed = blocked !== 'none';
  const overCap = !closed && y.overCap === true;

  // Today's billed rate is the second input of the difference node (billed rate, today's billed rate).
  const today = y.difference.inputs[1];

  /** Why a node has no number: the blank boxes under it, then the node's own first blocker. */
  const needsFor = (node: CalcNode, candidates: readonly string[]): string | null => {
    if (closed || node.value !== null) return null;
    const hit = candidates.filter((id) => blank.has(id));
    if (hit.length > 0) return blankBoxesLine(hit);
    const yieldRule = node.blockers.find((b) => /yield above 0/i.test(b.detail));
    return yieldRule?.detail ?? node.blockers[0]?.detail ?? null;
  };
  const phaseInBox = year === 2034 ? [] : ['fy2025-spending'];
  const line = (
    id: CardLine['id'],
    label: string,
    node: CalcNode,
    unit: Unit,
    direction: Direction | null,
    needs: string | null,
    text?: string,
  ): CardLine => ({
    id,
    label,
    text: closed ? DASH : (text ?? show(node, unit)),
    direction,
    needs: closed ? null : node.value !== null ? null : needs,
  });

  const yieldNeeds = y.extraPartBilled.blockers.some((b) => /yield above 0/i.test(b.detail)) ? YIELD_NEEDS : null;
  const compareNeeds = needsFor(y.billedRate, [...phaseInBox, 'spending', 'foundation-rate', 'cla']);

  const lines: CardLine[] = [
    line('payment', 'The State would pay your district at least', y.payment, 'usd', 'at_least', needsFor(y.payment, phaseInBox)),
    line(
      'extra_spending',
      overCap ? 'Spending above that is capped by the limit, at least' : 'Spending above that, at most',
      y.supplemental,
      'usd',
      overCap ? 'at_least' : 'at_most',
      needsFor(y.supplemental, [...phaseInBox, 'spending']),
    ),
    line('limit', 'The law limit on that spending, at least', y.cap, 'usd', 'at_least', needsFor(y.cap, [])),
    line(
      'statewide_part',
      'The statewide part of your rate, an assumption',
      y.statewidePartBilled,
      'rate_per_100',
      'assumption',
      needsFor(y.statewidePartBilled, ['foundation-rate', 'cla']),
    ),
    line(
      'extra_part',
      'Your district’s extra part of the rate, an assumption',
      y.extraPartBilled,
      'rate_per_100',
      'assumption',
      yieldNeeds ?? needsFor(y.extraPartBilled, [...phaseInBox, 'spending', 'cla']),
    ),
    line(
      'compare',
      'Change from today’s rate, an assumption',
      y.difference,
      'rate_per_100',
      'assumption',
      compareNeeds,
      differenceWords(y.difference),
    ),
  ];

  return {
    year,
    yearWords: SLIDER_WORDS[year],
    blocked,
    topLine: blocked === 'unverified' ? TOP_LINE_UNVERIFIED : blocked === 'no_series' ? TOP_LINE_NO_SERIES : null,
    lines,
    todayText: closed || today === undefined ? DASH : rate(today),
    foundationText: closed ? DASH : rate(y.billedRate),
    differenceText: closed ? DASH : differenceWords(y.difference),
    strip: FOUNDATION_YEARS.map((fy) => ({
      year: fy,
      paymentText: closed ? DASH : show(result.years[fy].payment, 'usd'),
      rateText: closed ? DASH : rate(result.years[fy].billedRate),
    })),
    dollarsNote: closed ? '' : dollarsNote(result, options.example === true),
    phaseInNote: phaseInNote(result, !closed),
    omissions: OMISSIONS.map(([what, direction]) => `${what}: ${OMISSION_TAIL[direction]}`),
    capNote: CAP_NOTE,
    notLawNote: NOT_LAW_NOTE,
  };
}
