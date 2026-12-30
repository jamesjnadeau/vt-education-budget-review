/**
 * The /model/ pages' math as one pure function: `computeModel`.
 *
 * Lifted out of `recompute()` in model-tool.ts with no change to what it
 * builds: the parameter set for the mode, the context (joined to the
 * foundation set when the card can show), weighted membership, spending, the
 * town rate and the foundation card's tree. The island calls it with a reader
 * over the page's boxes and draws the result; the foundation report page calls
 * it with a reader over a decoded link. It reads no DOM.
 *
 * `site/src/scripts/wizard/tree-matrix.ts` mirrors the same block for tests;
 * model-compute.test.ts checks this function builds what the matrix builds,
 * scenario by scenario.
 */
import {
  buildFoundation,
  computeWeightedMembership,
  createContext,
  input,
  perWeightedPupil,
  tag,
  townRate,
  type AdmYear,
  type CalcNode,
  type InputEstimate,
  type MembershipResult,
  type ParameterSet,
} from '@vt-budget/model';

import type { Mode } from './adjusted-mode.ts';
import { districtInputEstimates } from './district-inputs.ts';
import { rowId, readSchoolRows } from './small-school-rows.ts';
import { foundationOrNull, toParameterSet, type RawParameterSet } from './foundation-params.ts';
import {
  SPENDING_INPUT_TAG,
  exampleParameters,
  foundationBoxValues,
  homesteadBaseRate,
  shouldClearCard,
  type FoundationData,
  type ModelResult,
} from './model-tool.ts';
import type { ProjectionOffer } from './student-projection.ts';
import { editedBoxes, membershipParts, stateLoadInEffect, type StateLoad, type StatePart } from './state-parts.ts';

/** A box's text by its DOM id, or null when the box is not on the page. */
export type BoxReader = (id: string) => string | null;

/** A box's text as a number: null when the box is missing, blank, or not a finite number (the island's `numberField`). */
export function boxNumber(text: string | null): number | null {
  if (text === null || text.trim() === '') return null;
  const value = Number(text);
  return Number.isFinite(value) ? value : null;
}

/** A box's text, trimmed; null when the box is missing (the island's `textField`). */
export function boxText(text: string | null): string | null {
  return text === null ? null : text.trim();
}

/** The parameter set a mode computes with: the example set, or the live year's file (an empty set when there is none). */
export function parametersFor(mode: Mode, sets: readonly RawParameterSet[]): ParameterSet {
  if (mode.kind === 'example') return exampleParameters();
  const selectedYear = mode.year;
  return toParameterSet(
    sets.find((p) => p.fiscal_year === selectedYear) ?? {
      fiscal_year: selectedYear,
      status: 'draft',
      note: null,
      parameters: [],
    },
  );
}

/** Everything one run of the page's math worked out. */
export interface ModelComputed {
  parameters: ParameterSet;
  adjusted: boolean;
  useExample: boolean;
  floorApplies: boolean;
  membership: MembershipResult;
  perPupil: CalcNode;
  rate: ReturnType<typeof townRate>;
  result: ModelResult;
  /**
   * AOE's published parts for a loaded FY2026 district, as this run used them; null when no State
   * load applies. `computed` names the parts the page worked out (an edited box, or a part AOE left
   * blank), `fully` is true when none was, and `edited` lists the count's boxes the reader changed
   * since the load.
   */
  state: { readonly computed: ReadonlySet<StatePart>; readonly fully: boolean; readonly edited: ReadonlySet<string> } | null;
}

const BAND_FIELD: Record<string, string> = {
  prekindergarten: 'prek',
  kindergarten_through_5: 'k5',
  grades_6_through_8: 'g68',
  grades_9_through_12: 'g912',
};

/** The grade-band boxes filled from a suggestion, for one of the two years, by band. */
export function bandEstimates(estimates: ReadonlyMap<string, InputEstimate>, slot: '1' | '2'): NonNullable<AdmYear['estimates']> {
  const out: Record<string, InputEstimate> = {};
  for (const [band, prefix] of Object.entries(BAND_FIELD)) {
    const estimate = estimates.get(`${prefix}-${slot}`);
    if (estimate !== undefined) out[band] = estimate;
  }
  return out;
}

/**
 * The page's math on the boxes `read` gives. Null when there is no parameter
 * file to compute with (the page then clears its result and the card).
 */
export function computeModel(
  read: BoxReader,
  options: {
    mode: Mode;
    parameters: ParameterSet;
    foundation: FoundationData;
    estimates: ReadonlyMap<string, InputEstimate>;
    /** A loaded FY2026 district's published parts; used only in its own year (`stateLoadInEffect`). */
    stateLoad?: StateLoad | null;
    /** The projection the compare card runs on; null or absent for today's counts. Nothing else reads it. */
    projection?: Extract<ProjectionOffer, { ok: true }> | null;
  },
): ModelComputed | null {
  const { mode, parameters, foundation, estimates } = options;
  const num = (id: string): number | null => boxNumber(read(id));
  const useExample = mode.kind === 'example';
  const adjusted = mode.kind === 'live' && mode.adjusted;
  const laterYear = parameters.fiscal_year;
  const earlierYear = laterYear - 1;
  const floorApplies = parameters.parameters.get('membership.hold_harmless_applies')?.value === true;
  if (shouldClearCard(parameters)) return null;

  // AOE's own parts for a loaded district: an edited box switches only the part it feeds
  // (state-parts.ts). In adjusted mode poverty and EL are always the page's, so the engine never
  // gets a published amount beside the per-year counts.
  const stateLoad = stateLoadInEffect(options.stateLoad, mode, parameters);
  const edited = stateLoad === null ? null : editedBoxes(read, stateLoad.loaded);
  const choice = stateLoad === null || edited === null ? null : membershipParts(stateLoad.parts, edited, adjusted);

  // With a foundation set, the context reads both sets (the page's keys are
  // unchanged; the foundation keys are added beside them), so the card's
  // nodes and the page's nodes share one context.
  const withFoundation = foundationOrNull(parameters, foundation.set, useExample, foundation.series);
  const ctx = createContext(withFoundation?.parameters ?? parameters);

  const schoolRows = readSchoolRows({
    name: (row) => boxText(read(rowId('small-school-name', row))),
    enrollment: (row) => num(rowId('small-school-enrollment', row)),
  });

  const districtEstimates = districtInputEstimates(estimates);
  const membership = computeWeightedMembership(ctx, {
    entity: 'ud/illustrative',
    adm_years: [
      {
        fiscal_year: earlierYear,
        prekindergarten: num('prek-1'),
        kindergarten_through_5: num('k5-1'),
        grades_6_through_8: num('g68-1'),
        grades_9_through_12: num('g912-1'),
        estimates: bandEstimates(estimates, '1'),
        // FY2026 (adjusted): each year carries its own counts, and the engine
        // averages them (demographic_count_method 'two_year').
        ...(adjusted ? { poverty_185_fpl: num('econ-prior'), english_learners: num('el-prior') } : {}),
      },
      {
        fiscal_year: laterYear,
        prekindergarten: num('prek-2'),
        kindergarten_through_5: num('k5-2'),
        grades_6_through_8: num('g68-2'),
        grades_9_through_12: num('g912-2'),
        estimates: bandEstimates(estimates, '2'),
        ...(adjusted ? { poverty_185_fpl: num('econ'), english_learners: num('el') } : {}),
      },
    ],
    state_placed_fte: num('state-placed'),
    poverty_185_fpl: num('econ'),
    english_learners: num('el'),
    demographic_count_method: 'two_year',
    persons_per_square_mile: num('density'),
    estimates: districtEstimates.membership,
    // Only consult last year's figure where the floor is in force; in other
    // years it plays no part and the field is hidden, so we do not read it.
    prior_year_weighted_membership: floorApplies ? num('prior-year-membership') : null,
    // A school with no name is no school (readSchoolRows skips it). An unnamed row would
    // otherwise become a weight applied to an anonymous entity in the walkthrough. `row` is
    // the box's position, so a skipped blank row never shifts a later school onto another box.
    small_schools: schoolRows.map((r) => ({ name: r.name, average_two_year_enrollment: r.enrollment, row: r.row })),
    source: 'figures entered by you in this form',
    ...(choice === null ? {} : { long_term: choice.long_term, published_weights: choice.published_weights }),
  });

  const spendingEstimate = estimates.get('spending');
  const spending = tag(
    ctx,
    input(ctx, 'Education spending', num('spending'), 'usd', {
      source: 'figures entered by you in this form',
      ...(spendingEstimate !== undefined ? { estimate: spendingEstimate } : {}),
    }),
    SPENDING_INPUT_TAG,
  );
  const perPupil = perWeightedPupil(ctx, spending, membership.total);
  const rate = townRate(
    ctx,
    perPupil,
    {
      town: 'your town',
      cla: num('cla'),
      cla_source: 'figure entered by you in this form',
      cla_estimate: districtEstimates.cla,
    },
    // The Secretary of Education's statewide average determination, not a
    // figure the user is supposing about their own district. When the selected
    // year has it on file the field is pre-filled from that published input
    // (see applyStatewidePrefill); otherwise it is blank, which is null, which
    // surfaces as a missing_input blocker in excessSpending rather than a
    // fabricated statewide number.
    num('statewide-avg'),
    // Act 183 adjustments to the excess spending comparison. Blank means the
    // district has none, so the comparison is just its per pupil spending.
    {
      capitalReserveFivePlusYears: num('capital-reserve'),
      bondExclusionPreJuly2024: num('bond-exclusion'),
      weightedMembership: membership.total,
    },
    // The Act 84 transition decrease. Read only in years whose parameter file
    // carries the transition; blank there is "not supplied", which makes the
    // rate not computable rather than silently assuming no decrease.
    { fy2025RateDecrease: num('act84-decrease'), source: 'figure entered by you in this form' },
  );

  // The compare card: the foundation formula on the page's own nodes and the card's three boxes.
  // Nothing above reads it, so no current-law number changes with it.
  const today = membership.longTermMembership.value;
  const projection = options.projection && today !== null && withFoundation !== null ? { offer: options.projection, today } : null;
  const compare =
    withFoundation === null
      ? null
      : buildFoundation(ctx, {
          longTermMembership: membership.longTermMembership,
          prekindergartenMembership: membership.prekindergartenMembership,
          povertyCount: membership.povertyCount,
          englishLearnerCount: membership.englishLearnerCount,
          spending,
          claDivisor: rate.claDivisor,
          currentEqualizedRate: rate.equalizedRate,
          currentBilledRate: rate.billedRate,
          boxes: foundationBoxValues((id) => boxText(read(id)), homesteadBaseRate(parameters)),
          series: withFoundation.series,
          ...(projection === null ? {} : { studentFactor: projection.offer.factor }),
        });

  return {
    parameters,
    adjusted,
    useExample,
    floorApplies,
    membership,
    perPupil,
    rate,
    state:
      choice === null || edited === null
        ? null
        : { computed: choice.computed, fully: choice.computed.size === 0, edited },
    result: {
      ctx,
      roots: [
        membership.total,
        membership.enteredHeadcountBothYears,
        membership.gradeWeightTotal,
        membership.demographicWeightTotal,
        membership.allWeightsTotal,
        rate.billedRate,
      ],
      billed: rate.billedRate,
      compare,
      projection,
      stateCounts: choice !== null && choice.long_term !== null,
    },
  };
}
