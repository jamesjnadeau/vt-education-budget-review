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
 *      the two parts of the rate are assumptions. Except in 2031 to 2033: the
 *      floor (16 V.S.A. § 4010(e)) is left out too, and Act 170 Sec. 80 measures
 *      the move from the 2030 payment, so a floor that raises the 2030 payment
 *      LOWERS the 2031 to 2033 payments. There the payment and the spending
 *      under the limit carry no direction, only a note (owner decision F3(a),
 *      docs/foundation-transition-review-worksheet.md §3). 2030 can only go up,
 *      and 2034 has no move left and the same counts as 2033, so both keep theirs.
 *   2. While ANY node under ANY year's roots is unverified, the card shows no
 *      number at all: every line is a dash, and the strip draws every year, so
 *      the union of the five years' roots is what counts.
 *   3. A missing price series gives dashes and says so.
 *
 * On projected student counts (`CardOptions.projection`) rule 1's directions come off the
 * dollar lines: a projection can miss either way, so "at least" would not hold.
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

import type { StudentsLine } from './student-projection.ts';
import { blankBoxesLine } from './wizard/formula.ts';
import type { FormulaMaps } from './wizard/steps.ts';

export type Direction = 'at_least' | 'at_most' | 'assumption' | 'exact';

export interface CardLine {
  id: 'payment' | 'extra_spending' | 'limit' | 'statewide_part' | 'extra_part' | 'compare';
  label: string;
  text: string;
  direction: Direction | null;
  /** Why the text is a dash, in plain words; null when it shows a number. */
  needs: string | null;
  /** An extra sentence under the line (the over-the-limit words); null when there is none. */
  note: string | null;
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
  /** What the rate lines' numbers are in; the view prints it under the rates. Empty while blocked. */
  rateUnitNote: string;
  /** How the limit keeps falling after 2034; empty while blocked (it holds law figures). */
  capNote: string;
  /**
   * The one plain line shown in place of the compare math box while the card
   * is blocked (the box would show figures the card must not); null when the
   * math box shows.
   */
  mathNote: string | null;
  notLawNote: string;
  /** Projected students for the year; null on today's counts. */
  students: StudentsLine | null;
  /** The words beside `todayText` (on /model/ the markup holds the same words). */
  todayLabel: string;
  /** The words beside `foundationText` (on /model/ the markup holds the same words). */
  foundationLabel: string;
}

/**
 * Every word on the card that says "today", "your" or names a step, so a page
 * whose rates are not "your rate today" (the combiner's are "if combined") can
 * say its own. `MODEL_CARD_LABELS` holds /model/'s words.
 */
export interface CardLabels {
  /** Beside `todayText`. */
  todayRate: string;
  /** Beside `foundationText`. */
  foundationRate: string;
  /** The compare line, before ", an assumption". */
  changeFromToday: string;
  /** The payment line (its direction words included). */
  payment: string;
  /** The payment line in 2031 to 2033 (`FLOOR_LOWERS_YEARS`): no direction words, since the floor could make it lower. */
  paymentFloorYears: string;
  /** The statewide part line (its direction words included). */
  statewidePart: string;
  /** The extra part line (its direction words included). */
  extraPart: string;
  /** The "needs" line when long-term membership is blank. */
  studentsNeeds: string;
  /** The phase-in note's first sentence. */
  phaseInLead: string;
  /** The phase-in note's second sentence when the shares are not shown. */
  phaseInBlend: string;
  /** The phase-in note's second sentence when the shares are shown. */
  phaseInGap: string;
  /** The words before the 2030 share ("In 2030 your rate keeps" 80% of that gap). */
  phaseInKeeps: string;
  capNote: string;
  /** The dollars note's last sentence. */
  budgetNote: string;
  /** `budgetNote` on projected student counts; left out, /model/'s. */
  budgetNoteProjected?: string;
  rateUnitNote: string;
}

export interface CardOptions {
  /** Set when the result was built on projected students: the student lines for a year. */
  projection?: (year: FoundationYear) => StudentsLine;
  /** True in example mode: the dollars note says the figures are made-up examples. */
  example?: boolean;
  /** The page's own words; a label left out keeps /model/'s (`MODEL_CARD_LABELS`). */
  labels?: Partial<CardLabels>;
  /**
   * The page's box for each /model/ box the card can name (`fy2025-spending`,
   * `econ`, ...). Left out, the card names /model/'s boxes. Given, a /model/
   * box with no entry is not on the page and is never named.
   */
  boxNames?: Readonly<Record<string, string>>;
  /** The page's maps, for the boxes' plain names in a "needs" line. Left out: /model/'s. */
  maps?: FormulaMaps;
  /**
   * The title of the step that holds each of the page's boxes. Given, a "needs"
   * line that names blank boxes also says which step to fill them in on. Left
   * out (/model/), the line only names the boxes.
   */
  stepNames?: Readonly<Record<string, string>>;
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

export const NOT_LAW_NOTE = 'This is not law yet. It follows Act 73 as Act 170 changed it.';
/** The plain words for the rate lines' unit; the view prints it under the rates. */
export const RATE_UNIT_NOTE = 'Rates are in dollars for each $100 of your home’s value.';
const YIELD_NEEDS =
  'Type a yield above 0 (the dollars a $1.00 tax rate raises for each student) to see this.';

/** /model/'s words: the card says these unless a page passes its own. */
export const MODEL_CARD_LABELS: Readonly<CardLabels> = {
  todayRate: 'Your rate as billed today',
  foundationRate: 'Your rate under the new formula, an assumption',
  changeFromToday: 'Change from today’s rate',
  payment: 'The State would pay your district at least',
  paymentFloorYears: 'The State would pay your district',
  statewidePart: 'The statewide part of your rate, an assumption',
  extraPart: 'Your district’s extra part of the rate, an assumption',
  studentsNeeds: 'We need your student counts. Fill in the boxes on the Students step.',
  phaseInLead: 'In the first years your rate is mostly today’s rate.',
  phaseInBlend: 'The new formula’s rate is blended in a step at a time.',
  phaseInGap: 'The gap between today’s rate and the new formula’s rate closes a step at a time.',
  phaseInKeeps: 'In 2030 your rate keeps',
  capNote: 'The limit keeps falling: it is 9% of the base amount times your students in 2035, and 5% from 2039 on.',
  budgetNote: 'We assume your budget is in those dollars too.',
  budgetNoteProjected: 'We assume your budget stays the same in those dollars, even as the number of students changes.',
  rateUnitNote: RATE_UNIT_NOTE,
};

/**
 * The years whose payment the left-out floor could make LOWER. The floor (96.5% of last
 * year's actual weighted membership, 16 V.S.A. § 4010(e)) could raise the 2030 payment; Act
 * 170 Sec. 80 measures the move from the 2030 payment, so that lowers each later year of the
 * move. 2034 has no move left. Owner decision F3(a), docs/foundation-transition-review-worksheet.md §3.
 */
export const FLOOR_LOWERS_YEARS: ReadonlySet<FoundationYear> = new Set<FoundationYear>([2031, 2032, 2033]);
/** Under the payment in `FLOOR_LOWERS_YEARS`, while it shows a number. */
export const FLOOR_PAYMENT_NOTE = 'This could be lower if the floor for a district whose students fell by a lot applies in 2030.';
/** Under the spending above the payment (under the limit) in `FLOOR_LOWERS_YEARS`, while it shows a number. */
export const FLOOR_EXTRA_NOTE = 'This could be higher if the floor for a district whose students fell by a lot applies in 2030.';

/** The payment line's words for a year: "at least" in 2030 and 2034, no direction in `FLOOR_LOWERS_YEARS`. */
export function paymentWords(year: FoundationYear, words: Pick<CardLabels, 'payment' | 'paymentFloorYears'>): {
  label: string;
  direction: Direction | null;
  note: string | null;
} {
  return FLOOR_LOWERS_YEARS.has(year)
    ? { label: words.paymentFloorYears, direction: null, note: FLOOR_PAYMENT_NOTE }
    : { label: words.payment, direction: 'at_least', note: null };
}

/**
 * The spending-above-the-payment line's words. Over the limit it is the limit, which does not
 * rest on the payment, so "at least" every year. Under it, "at most" mirrors the payment's
 * "at least", so in `FLOOR_LOWERS_YEARS` it has no direction either.
 */
export function extraSpendingWords(year: FoundationYear, overCap: boolean): {
  label: string;
  direction: Direction | null;
  note: string | null;
} {
  if (overCap) return { label: 'Spending above that, capped at the new formula’s limit, at least', direction: 'at_least', note: OVER_CAP_NOTE };
  return FLOOR_LOWERS_YEARS.has(year)
    ? { label: 'Spending above that', direction: null, note: FLOOR_EXTRA_NOTE }
    : { label: 'Spending above that, at most', direction: 'at_most', note: null };
}

/** On projected students: under the payment, which every other new-formula dollar figure rests on. */
export const PROJECTION_NOTE = 'This uses the middle of our projection, so the real number could be higher or lower.';
const MATH_NOTE_FEW_STUDENTS =
  'We do not show the math here. It would need one number of students, and this group is too small for that.';

const ONE_STUDENT_NEEDS = 'This needs at least one student.';
/** The card's need line for a node with no number and no blank box under it (exported so a page can tell it apart). */
export const EARLIER_STEP_NEEDS = 'We need a number from an earlier step. Fill in the blank boxes there.';
const OVER_CAP_NOTE =
  'This is more than the new formula would let voters approve. Construction costs and old building debt are not counted in the limit.';
/** In place of the math box while the card is blocked: the box would show figures the card must not. */
const MATH_NOTE_UNVERIFIED = 'The math shows up here once these numbers are checked.';
const MATH_NOTE_NO_SERIES = 'The math shows up here once the price series is back.';

/**
 * The student-count boxes the formula payment rests on: pre-K (both years),
 * then the low-income and English learner counts (newer year, then older).
 * A blank one is named in plain words under every line built on the payment.
 */
const STUDENT_COUNT_BOXES: readonly string[] = ['prek-1', 'prek-2', 'econ', 'econ-prior', 'el', 'el-prior'];
/** The grade-count boxes that make up long-term membership, under the limit line. */
const MEMBERSHIP_BOXES: readonly string[] = ['prek-1', 'k5-1', 'g68-1', 'g912-1', 'prek-2', 'k5-2', 'g68-2', 'g912-2'];
/**
 * The State-placed box, also part of long-term membership. Checked only when a
 * page maps its own boxes (`boxNames`): /model/ has never named it, and its
 * lines stay as they are.
 */
const STATE_PLACED_BOX = 'state-placed';

/** "Fill it in on the “A” step." / "Fill them in on the “A” and “B” steps.": the steps that hold the blank boxes, each once. */
function stepsSentence(steps: readonly string[], count: number): string {
  const quoted = steps.map((s) => `“${s}”`);
  const list = quoted.length === 1 ? quoted[0] : `${quoted.slice(0, -1).join(', ')} and ${quoted[quoted.length - 1]}`;
  return `Fill ${count === 1 ? 'it' : 'them'} in on the ${list} ${steps.length === 1 ? 'step' : 'steps'}.`;
}

/**
 * Plain words for the engine's own "why there is no number" texts. The engine's
 * text stays as it is; the card maps the ones it can meet, and never shows the
 * engine's "… was not published in the source document." sentence.
 */
function plainNeed(detail: string, studentsNeeds: string): string {
  if (/yield above 0/i.test(detail)) return YIELD_NEEDS;
  if (/^Long-term membership was not published/i.test(detail)) return studentsNeeds;
  if (/non-finite result|division by zero/i.test(detail)) return ONE_STUDENT_NEEDS;
  if (/was not published/i.test(detail)) return EARLIER_STEP_NEEDS;
  // Any other engine sentence (a contingency, a rule number) is not for a reader: ask for the blank boxes instead.
  return EARLIER_STEP_NEEDS;
}

/** What the card leaves out, and which way each leaves the figures. The tail names the figure it moves. */
export const OMISSION_FACTS: ReadonlyArray<{ readonly text: string; readonly direction: Direction }> = [
  { text: 'special education and newcomer counts: the State payment would be higher', direction: 'at_least' },
  {
    text: 'the floor that protects a district whose students fell by a lot: the 2030 payment could be higher, and the 2031 to 2033 payments lower, because the move to the new formula is measured from the 2030 payment',
    direction: 'assumption',
  },
  { text: 'small and sparse school grants: the payment would be higher', direction: 'at_least' },
  {
    text: 'old building debt and building costs (they are outside the limit): extra spending above the payment could be higher',
    direction: 'at_least',
  },
  { text: 'the income-based homestead exemption: some households’ bills would be lower', direction: 'at_most' },
  { text: 'tuition rules for the first four years: the payment could be higher or lower', direction: 'assumption' },
];

/**
 * What the card leaves out, for the counts in use. On today's counts the § 4010(e) floor can only apply in
 * 2030. When counts fall from year to year it can also apply later, and raise that year's payment.
 */
export function omissionFacts(projected: boolean): typeof OMISSION_FACTS {
  if (!projected) return OMISSION_FACTS;
  return OMISSION_FACTS.map((o) =>
    o.text.startsWith('the floor')
      ? { ...o, text: 'the floor that protects a district whose students fall by a lot: the payment could be higher in 2030 and 2034, and higher or lower from 2031 to 2033' }
      : o,
  );
}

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

function dollarsNote(result: FoundationResult, example: boolean, budget: string): string {
  const latest = result.asOf.latestFullFiscalYear;
  if (latest === null) return '';
  if (example) {
    return `All dollars are FY${latest} dollars. The figures here are made-up examples, not a forecast. They are built from a stand-in price series and stand-in numbers. ${budget}`;
  }
  const through = quarterWords(result.asOf.lastQuarter);
  const credit = `Source: U.S. Bureau of Economic Analysis${through === '' ? '' : `, through ${through}`}`;
  return `All dollars are FY${latest} dollars (${credit}). ${budget}`;
}

/** The sentence on the early years, with the shares when they are known. */
function phaseInNote(result: FoundationResult, withNumbers: boolean, words: CardLabels): string {
  const shares = ([2030, 2031, 2032, 2033] as const).map((y) => result.years[y].share?.value ?? null);
  if (!withNumbers || shares.some((s) => s === null)) {
    return `${words.phaseInLead} ${words.phaseInBlend}`;
  }
  const pct = shares.map((s) => `${Math.round((s as number) * 100)}%`);
  return `${words.phaseInLead} ${words.phaseInGap} ${words.phaseInKeeps} ${pct[0]} of that gap. Then ${pct[1]}, ${pct[2]} and ${pct[3]}.`;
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
  const words: CardLabels = { ...MODEL_CARD_LABELS, ...options.labels };
  /** The page's boxes for a list of /model/ boxes: mapped, the ones the page lacks dropped, each once. */
  const boxes = (ids: readonly string[]): string[] => {
    const { boxNames } = options;
    if (boxNames === undefined) return [...ids];
    const mapped = ids.map((id) => boxNames[id]).filter((id): id is string => id !== undefined);
    return [...new Set(mapped)];
  };

  // Today's billed rate is the second input of the difference node (billed rate, today's billed rate).
  // This depends on the engine's input order; the pinned "$1.3333" test in foundation-card.test.ts catches a change.
  const today = y.difference.inputs[1];

  /** Why a node has no number: the blank boxes under it, then the node's own first blocker, in plain words. */
  const needsFor = (node: CalcNode, candidates: readonly string[]): string | null => {
    if (closed || node.value !== null) return null;
    const hit = boxes(candidates).filter((id) => blank.has(id));
    if (hit.length > 0) {
      const named = blankBoxesLine(hit, undefined, options.maps);
      const { stepNames } = options;
      if (stepNames === undefined) return named;
      const steps = [...new Set(hit.map((id) => stepNames[id]).filter((s): s is string => s !== undefined))];
      return steps.length === 0 ? named : `${named}. ${stepsSentence(steps, hit.length)}`;
    }
    const yieldRule = node.blockers.find((b) => /yield above 0/i.test(b.detail));
    const detail = yieldRule?.detail ?? node.blockers[0]?.detail;
    return detail === undefined ? null : plainNeed(detail, words.studentsNeeds);
  };
  const phaseInBox = year === 2034 ? [] : ['fy2025-spending'];
  /** The State-placed box, on a page that maps its boxes only (see `STATE_PLACED_BOX`). */
  const statePlacedBox = options.boxNames === undefined ? [] : [STATE_PLACED_BOX];
  /** The boxes under the formula payment: the FY2025 box in the years of the move, then the student counts. */
  const paymentBoxes = [...phaseInBox, ...STUDENT_COUNT_BOXES, ...statePlacedBox];
  /** The boxes under long-term membership, which the limit rests on. */
  const membershipBoxes = [...MEMBERSHIP_BOXES, ...statePlacedBox];
  const line = (
    id: CardLine['id'],
    label: string,
    node: CalcNode,
    unit: Unit,
    direction: Direction | null,
    needs: string | null,
    text?: string,
    note: string | null = null,
  ): CardLine => ({
    id,
    label,
    text: closed ? DASH : (text ?? show(node, unit)),
    direction,
    needs: closed ? null : node.value !== null ? null : needs,
    note: closed || node.value === null ? null : note,
  });

  const yieldNeeds = y.extraPartBilled.blockers.some((b) => /yield above 0/i.test(b.detail)) ? YIELD_NEEDS : null;
  const compareNeeds = needsFor(y.billedRate, [...paymentBoxes, 'spending', 'foundation-rate', 'cla']);
  const projection = options.projection?.(year) ?? null;
  const projected = projection !== null;
  const pay = projected ? { label: words.paymentFloorYears, direction: null, note: PROJECTION_NOTE } : paymentWords(year, words);
  const extra = !projected
    ? extraSpendingWords(year, overCap)
    : overCap
      ? { label: 'Spending above that, capped at the new formula’s limit', direction: null, note: OVER_CAP_NOTE }
      : { label: 'Spending above that', direction: null, note: null };
  const limit: { label: string; direction: Direction | null } = projected
    ? { label: 'The new formula’s limit on that spending', direction: null }
    : { label: 'The new formula’s limit on that spending, at least', direction: 'at_least' };

  const lines: CardLine[] = [
    line('payment', pay.label, y.payment, 'usd', pay.direction, needsFor(y.payment, paymentBoxes), undefined, pay.note),
    line(
      'extra_spending',
      extra.label,
      y.supplemental,
      'usd',
      extra.direction,
      needsFor(y.supplemental, [...paymentBoxes, 'spending']),
      undefined,
      extra.note,
    ),
    line('limit', limit.label, y.cap, 'usd', limit.direction, needsFor(y.cap, membershipBoxes)),
    line(
      'statewide_part',
      words.statewidePart,
      y.statewidePartBilled,
      'rate_per_100',
      'assumption',
      needsFor(y.statewidePartBilled, ['foundation-rate', 'cla']),
    ),
    line(
      'extra_part',
      words.extraPart,
      y.extraPartBilled,
      'rate_per_100',
      'assumption',
      yieldNeeds ?? needsFor(y.extraPartBilled, [...paymentBoxes, 'spending', 'cla']),
    ),
    line(
      'compare',
      `${words.changeFromToday}, an assumption`,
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
    dollarsNote: closed ? '' : dollarsNote(result, options.example === true, projected ? (words.budgetNoteProjected as string) : words.budgetNote),
    phaseInNote: phaseInNote(result, !closed, words),
    omissions: omissionFacts(options.projection !== undefined).map((o) => o.text),
    // A blocked card shows no figure: no unit line for rates it does not show, no cap percentages or years.
    rateUnitNote: closed ? '' : words.rateUnitNote,
    capNote: closed ? '' : words.capNote,
    mathNote: blocked === 'unverified' ? MATH_NOTE_UNVERIFIED : blocked === 'no_series' ? MATH_NOTE_NO_SERIES : projection?.rangeOnly === true ? MATH_NOTE_FEW_STUDENTS : null,
    notLawNote: NOT_LAW_NOTE,
    students: projection,
    todayLabel: words.todayRate,
    foundationLabel: words.foundationRate,
  };
}
