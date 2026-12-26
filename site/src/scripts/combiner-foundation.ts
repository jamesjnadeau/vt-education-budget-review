/**
 * Step 9 of /combiner/: the foundation compare card (Act 73 as Act 170 changed
 * it, FY2030 to FY2034) for the pooled district, with one rate row per town.
 * Pure, no DOM; the page draws the card with `cardModel` and these options.
 *
 * Both rates on a town's row are "if combined": the pooled district's rate
 * under today's rules (the rate Result shows) beside its rate under the new
 * formula. The page cannot work out a town's own rate today under the new
 * formula, so it never says "today's rate".
 *
 * The foundation builder reads `foundation_formula.*` through the pooled
 * result's own context, so the parameters `runCombiner` got must already hold
 * the foundation set (merged as `foundationFor` merges it). Without it there is
 * no card: `foundationForTowns` gives nothing and does not throw.
 */

import {
  buildFoundation,
  exampleFoundationParameters,
  formatValue,
  input,
  type CombinerResult,
  type DeflatorRecord,
  type FoundationBoxValues,
  type FoundationResult,
  type FoundationYear,
} from '@vt-budget/model';

import type { PrefillSpending } from './adm-prefill.ts';
import { COMBINER_MAPS, COMBINER_STEPS, COMBINER_STEP_SET } from './combiner-steps.ts';
import { cardModel, type CardLabels, type CardOptions } from './foundation-card.ts';
import { sumPredecessorSpending } from './foundation-prefill.ts';
import { studentsLine, type ProjectionInUse, type ProjectionOffer } from './student-projection.ts';

/** The card's words on /combiner/: every rate is "if combined", and nothing is "your" rate. */
export const COMBINER_CARD_LABELS: Readonly<CardLabels> = {
  todayRate: 'Rate if combined, under today’s rules',
  foundationRate: 'Rate if combined, under the new formula, an assumption',
  changeFromToday: 'Change from the rate under today’s rules',
  payment: 'The State would pay the combined district at least',
  paymentFloorYears: 'The State would pay the combined district',
  statewidePart: 'The statewide part of the rate, an assumption',
  extraPart: 'The combined district’s extra part of the rate, an assumption',
  studentsNeeds: `We need the student counts of the whole group. Fill in the box on the “${COMBINER_STEP_SET.titleOf('students')}” step.`,
  phaseInLead: 'In the first years the rate is mostly the rate under today’s rules.',
  phaseInBlend: 'The new formula’s rate is blended in a step at a time.',
  phaseInGap: 'The gap between the rate under today’s rules and the new formula’s rate closes a step at a time.',
  phaseInKeeps: 'In 2030 the rate keeps',
  capNote:
    'The limit keeps falling: it is 9% of the base amount times the district’s students in 2035, and 5% from 2039 on.',
  budgetNote: 'We assume the combined district’s budget is in those dollars too.',
  budgetNoteProjected: 'We assume the combined district’s budget stays the same in those dollars, even as the number of students changes.',
  rateUnitNote: 'Rates are in dollars for each $100 of a home’s value.',
};

/**
 * The combiner's box for each /model/ box the card can name. The grade counts
 * and the CLA come from the State's files, not a box, so they have no entry and
 * are never named; the yield has its own "type a yield" line.
 */
export const COMBINER_CARD_BOXES: Readonly<Record<string, string>> = {
  'fy2025-spending': 'combiner-fy2025',
  'foundation-rate': 'combiner-frate',
  econ: 'combiner-poverty',
  'econ-prior': 'combiner-poverty',
  el: 'combiner-el',
  'el-prior': 'combiner-el',
  spending: 'combiner-factor',
  'state-placed': 'combiner-state-placed',
};

/**
 * The title of the step that holds each of the combiner's boxes, so a "needs"
 * line says where to fill a blank box in. The card's own three boxes (step 9)
 * are on no earlier step and have no entry.
 */
export const COMBINER_CARD_STEPS: Readonly<Record<string, string>> = Object.fromEntries(
  COMBINER_STEPS.flatMap((s) => s.boxes.map((box) => [box, s.title] as const)),
);

/** What the combiner passes `cardModel` (add `example` in example mode). */
export const COMBINER_CARD_OPTIONS: CardOptions = {
  labels: COMBINER_CARD_LABELS,
  boxNames: COMBINER_CARD_BOXES,
  maps: COMBINER_MAPS,
  stepNames: COMBINER_CARD_STEPS,
};

/**
 * The FY2025 spending box's figure: the members' AOE figures added up, only
 * when every member has one above 0 (`sumPredecessorSpending`). Null otherwise:
 * a sum with a hole would look whole and be too low, so the box stays blank and
 * the card says what it needs.
 */
export function combinerFy2025(
  members: readonly string[],
  spendingByEntity: Readonly<Record<string, Readonly<Record<string, PrefillSpending>>>>,
): { value: number; note: string } | null {
  const sum = sumPredecessorSpending(members, spendingByEntity);
  if (sum === null) return null;
  const n = members.length;
  return { value: sum.value, note: `from the AOE figures for FY2025, added up for ${n} ${n === 1 ? 'district' : 'districts'}` };
}

export interface CombinerFoundation {
  /** The district-wide lines (payment, limit, gap): the first town's build, or one on a blank divisor. Null with no foundation set. */
  district: FoundationResult | null;
  /**
   * One build per town the combiner computed, in its order. A town served by more than one district has
   * none, unless every one of them is in the pool (Q30): then it has one, on its pooled tree.
   */
  towns: Array<{ town: string; foundation: FoundationResult }>;
  /** Set when the builds run on projected students. */
  projection?: ProjectionInUse;
}

/** The card's options for these builds: `COMBINER_CARD_OPTIONS`, with the student lines when they run on a projection. */
export function combinerCardOptions(foundation: Pick<CombinerFoundation, 'projection'>): CardOptions {
  const { projection } = foundation;
  if (projection === undefined) return COMBINER_CARD_OPTIONS;
  return { ...COMBINER_CARD_OPTIONS, projection: (year) => studentsLine(projection.offer, year, projection.today) };
}

/** True when the context holds every key of the foundation set. */
function hasFoundationSet(result: CombinerResult): boolean {
  const own = result.ctx.parameters.parameters;
  return [...exampleFoundationParameters().parameters.keys()].every((key) => own.has(key));
}

/**
 * The foundation builder run once per town in `townTrees`, on the pooled
 * district's membership and spending (the nodes Result shows) and that town's
 * pooled CLA divisor, equalized rate and billed rate. The payment, limit and
 * gap do not depend on the town, so the district lines are the first town's.
 * With no town to build on, the district lines are built once on a blank
 * divisor and blank rates, so the rate lines show dashes and say what they need.
 */
export function foundationForTowns(
  result: CombinerResult,
  inputs: { boxes: FoundationBoxValues; series: DeflatorRecord | null; projection?: Extract<ProjectionOffer, { ok: true }> | null },
): CombinerFoundation {
  if (!hasFoundationSet(result)) return { district: null, towns: [] };
  const { ctx } = result;
  const m = result.pooled.membership;
  // With no count of students there is nothing to project, and every line is a dash.
  const today = m.longTermMembership.value;
  const use = inputs.projection && today !== null ? { projection: { offer: inputs.projection, today } } : {};
  const pooled = {
    longTermMembership: m.longTermMembership,
    prekindergartenMembership: m.prekindergartenMembership,
    povertyCount: m.povertyCount,
    englishLearnerCount: m.englishLearnerCount,
    spending: result.pooled.spending,
    boxes: inputs.boxes,
    series: inputs.series,
    ...(use.projection === undefined ? {} : { studentFactor: use.projection.offer.factor }),
  };
  const towns = result.townTrees.map((tree) => ({
    town: tree.town,
    foundation: buildFoundation(ctx, {
      ...pooled,
      claDivisor: tree.pooled.claDivisor,
      currentEqualizedRate: tree.pooled.equalizedRate,
      currentBilledRate: tree.pooled.billedRate,
    }),
  }));
  const first = towns[0];
  if (first !== undefined) return { district: first.foundation, towns, ...use };
  const district = buildFoundation(ctx, {
    ...pooled,
    claDivisor: input(ctx, 'Common level of appraisal over the statewide adjustment', null, 'ratio'),
    currentEqualizedRate: input(ctx, 'Equalized homestead education tax rate', null, 'rate_per_100'),
    currentBilledRate: input(ctx, 'Homestead education tax rate as billed', null, 'rate_per_100'),
  });
  return { district, towns: [], ...use };
}

export interface FoundationTownRow {
  town: string;
  /** The town's common level of appraisal; a dash when none is on file. */
  cla: string;
  /** The pooled district's rate for the town under today's rules. */
  combinedTodayText: string;
  /** The pooled district's rate for the town under the new formula, in the year shown. */
  combinedFoundationText: string;
  /** "$0.05 more", "$0.11 less", "no change", or a dash. */
  differenceText: string;
}

/**
 * Step 9's per-town table for one year. Each row's texts come from the card
 * model of that town's build, so a row follows the card's rules: a dash while
 * any number is not checked or the price series is missing.
 */
export function foundationTownRows(
  result: CombinerResult,
  foundation: CombinerFoundation,
  year: FoundationYear,
): FoundationTownRow[] {
  return foundation.towns.map(({ town, foundation: built }) => {
    const card = cardModel(built, year, new Set(), combinerCardOptions(foundation));
    const cla = result.towns.find((row) => row.town === town)?.cla ?? null;
    return {
      town,
      cla: formatValue(cla, 'ratio'),
      combinedTodayText: card.todayText,
      combinedFoundationText: card.foundationText,
      differenceText: card.differenceText,
    };
  });
}
