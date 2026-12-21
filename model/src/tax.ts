/**
 * Homestead property tax rate, per 32 V.S.A. chapter 135.
 *
 * Corrected against the statute text snapshotted in
 * model/statute/2026-07-29/32-vsa-5401.txt and 32-vsa-5402.txt. The chain is:
 *
 *   § 5401(13)(A)  spending adjustment = GREATER OF ONE or
 *                    (per pupil education spending + excess spending) / property yield
 *   § 5402(a)(2)   homestead rate = $1.00 x spending adjustment,
 *                    per $100 of EQUALIZED education property value
 *   § 5402(b)(1)   billed rate = that rate, divided by
 *                    (the municipality's CLA / the statewide adjustment)
 *
 * Four details here are easy to miss and each changes the answer:
 *
 * 1. THE ADJUSTMENT HAS A FLOOR OF ONE. A district spending below the yield does
 *    not get a rate below $1.00; it gets $1.00. Modelling this as a plain
 *    division would under-state the rate for every such district.
 *
 * 2. EXCESS SPENDING IS ADDED TO THE NUMERATOR, not applied as a separate
 *    surcharge afterwards. § 5401(12) defines it as per pupil spending above
 *    118 percent of the statewide average (FY2027 and earlier; from FY2028,
 *    above the excess spending threshold, a percent of the excess spending
 *    base, per 2026 Acts No. 169), and § 5401(13)(A) folds it straight into
 *    the fraction.
 *
 * 3. THE BILLED RATE DIVIDES BY CLA OVER THE STATEWIDE ADJUSTMENT, not by the
 *    CLA alone. Dividing by CLA by itself is the common shorthand and it is
 *    wrong by exactly the statewide adjustment factor.
 *
 * 4. SOME DISTRICTS GET AN ACT 84 TRANSITION DECREASE, FY2025 THROUGH FY2029.
 *    2024 Acts No. 84, Sec. 3, as amended by 2024 Acts No. 183, Secs. 16-17,
 *    lowers the equalized rate of a district whose share of long-term weighted
 *    membership fell under Act 127, by a phased-out share of its FY2025
 *    decrease divided by the statewide adjustment, floored at $1.00. Snapshots:
 *    model/statute/2026-10-22/act-2024-084-secs-3-5.txt and
 *    act-2024-183-secs-16-17-25.txt. See docs/act-127-transition.md.
 *
 * Three figures are rounded the way the State rounds them, which is practice
 * (Department of Taxes, Agency of Education), not statute: CLA over the
 * statewide adjustment and the equalized rate to 4 decimal places, and the
 * excess spending threshold to a whole dollar for FY2025-FY2027 only (no
 * FY2028 threshold is published, so from FY2028 it is not rounded). Each
 * rounded node carries a note saying so and a `state_rounded_*` hint; the CLA
 * input itself is not rounded.
 */

import {
  derive,
  difference,
  formatValue,
  greaterOf,
  input,
  notComputable,
  parameterNode,
  product,
  quotient,
  sum,
} from './node.ts';
import type { InputEstimate } from './node.ts';
import { tag, type NodeTag } from './tags.ts';
import type { CalcNode, EngineContext } from './types.ts';

/**
 * The first fiscal year under 2026 Acts No. 169's excess spending changes.
 *
 * Act 169 Sec. 16(c): Sec. 2 (16 V.S.A. § 4001(6)(B), the bond exclusion date
 * "2024" becomes "2026") takes effect July 1, 2027 and applies to fiscal year
 * 2028 and after. Sec. 16(d): Secs. 6-7 (32 V.S.A. § 5401(12), (18), (19): the
 * threshold becomes a percent of the "excess spending base", the FY2025
 * statewide average adjusted for inflation, with the Sec. 7 step-down from
 * 115.5% in FY2028) take effect the same day and apply to fiscal year 2028 and
 * after. FY2027 and earlier keep the old rule (118% of the statewide average
 * increased by inflation; bonds approved before July 1, 2024). Snapshot:
 * model/statute/2026-11-28/act-2026-169-secs-1-2-6-7-16.txt.
 *
 * This is the one place the cut-over year is written; the engine labels, the
 * combiner note and the wizard page all read it from here.
 *
 * Not handled here: Act 169 Sec. 12 repeals § 5401(18) and (19) on June 30,
 * 2029 (Sec. 16(g)); what replaces them from FY2030 is outside this snapshot,
 * so the FY2028 wording is used for every later year too (docs/follow-ups.md).
 */
export const ACT_169_FIRST_FISCAL_YEAR = 2028;

/** True when a fiscal year is under Act 169's excess spending rules (FY2028 and after). */
export function act169ExcessSpendingApplies(fiscalYear: number): boolean {
  return fiscalYear >= ACT_169_FIRST_FISCAL_YEAR;
}

export interface ExcessSpendingInputLabels {
  /** The date in the bond exclusion: bonds approved before this date are excluded. */
  readonly bondCutoffDate: string;
  /** The label of the bond exclusion input node. */
  readonly bondExclusion: string;
  /** The label of the statewide average (FY2028 on: excess spending base) input node. */
  readonly statewideAverage: string;
}

/**
 * The wording of the two excess spending inputs whose legal meaning Act 169
 * changes, for a fiscal year. FY2027 and earlier return the wording the engine
 * has always used, unchanged.
 */
export function excessSpendingInputLabels(fiscalYear: number): ExcessSpendingInputLabels {
  if (act169ExcessSpendingApplies(fiscalYear)) {
    return {
      bondCutoffDate: 'July 1, 2026',
      bondExclusion: 'Principal and interest on bonds approved before July 1, 2026',
      statewideAverage:
        'Excess spending base: FY2025 statewide average district per pupil education spending, adjusted for inflation',
    };
  }
  return {
    bondCutoffDate: 'July 1, 2024',
    bondExclusion: 'Principal and interest on bonds approved before July 1, 2024',
    statewideAverage: 'Statewide average district per pupil education spending, increased by inflation',
  };
}

/** Where a tax node belongs in the wizard: the step it is shown on, and the key that names it. */
const stateNode = (key: string): NodeTag => ({ step: 'state_figure', key });
const spendingNode = (key: string): NodeTag => ({ step: 'spending_town', key });

/**
 * Half-up rounding to `places` decimal places: `Math.round(x * 10^places) / 10^places`.
 *
 * Used only where the State rounds an intermediate figure as a matter of practice (its published
 * tables print and compute with the rounded figure). None of these roundings is in statute, and the
 * nodes that use them say so in a note and carry a `state_rounded_*` hint.
 */
function roundHalfUp(x: number, places: number): number {
  const factor = 10 ** places;
  return Math.round(x * factor) / factor;
}

/** An operand as the plain product and quotient explanations name it: label, then value. */
function described(node: CalcNode | undefined): string {
  if (!node) return 'an unavailable value';
  return `${node.label} (${formatValue(node.value, node.unit)})`;
}

const TAX_DEPARTMENT_ROUNDS_4 =
  'Rounded to 4 decimal places. This is the practice of the Department of Taxes, not statute: ' +
  'its homestead rate tables print this figure to 4 places and compute with the rounded figure.';

/** The threshold's rounding note (FY2025-FY2027 only; from FY2028 the threshold is not rounded). */
const AOE_ROUNDS_DOLLAR =
  'Rounded to a whole dollar. This is the practice of the Agency of Education, not statute: ' +
  'it publishes the excess spending threshold in whole dollars.';

export interface TownTaxInput {
  readonly town: string;
  /** Common level of appraisal as a ratio (0.8734), never a percentage (87.34). */
  readonly cla: number | null;
  readonly cla_source: string;
  /** Set when the CLA is a suggestion rather than the reader's own figure: how it was worked out. */
  readonly cla_estimate?: string | InputEstimate | undefined;
}

export interface TownRateResult {
  readonly town: string;
  readonly spendingAdjustment: CalcNode;
  /** The equalized rate after any Act 84 transition decrease -- the rate the district is taxed at. */
  readonly equalizedRate: CalcNode;
  /** The Act 84 decrease, per $100 of equalized value; null when the year has no transition. */
  readonly transitionDecrease: CalcNode | null;
  readonly billedRate: CalcNode;
  /** The town's CLA divided by the statewide adjustment: the divisor inside `billedRate`. */
  readonly claDivisor: CalcNode;
}

/**
 * The district's Act 84 transition figure (2024 Acts No. 84, Sec. 3).
 *
 * The FY2025 decrease is $0.01 for every relative percent decrease in the
 * district's share of long-term weighted membership (Sec. 3(b)-(c)). That
 * percentage is a one-time Agency of Education calculation against FY2024
 * membership, not a rule, so the engine takes the resulting decrease as an
 * input. Absent (undefined/null) in a year the transition applies means
 * "not supplied" and the rate is not computable; 0 means the district gets no
 * decrease (it is not on the Agency's list of eligible districts).
 */
export interface TransitionInput {
  /** The district's FY2025 homestead rate decrease, in dollars per $100 (0.13 for 13 cents). */
  readonly fy2025RateDecrease?: number | null;
  readonly source?: string;
}

/**
 * Two district-level adjustments Act 183 of 2024 made to the spending figure
 * that is compared to the excess spending threshold. Both are optional: absent
 * (undefined/null) means the district has none, and the comparison is just its
 * per pupil education spending, unchanged. Supplying either requires
 * `weightedMembership`, because the adjustments are stated in total dollars and
 * the threshold is per pupil.
 */
export interface ExcessSpendingAdjustments {
  /**
   * Total dollars drawn from capital reserve funds more than 5 years old that
   * were previously excluded (24 V.S.A. § 2804(b)). The statute counts 150% of
   * this toward the compared spending.
   */
  readonly capitalReserveFivePlusYears?: number | null;
  /**
   * Total dollars of principal and interest on voter-approved bonds excluded
   * from the comparison (16 V.S.A. § 4001(6)(B)): bonds approved before July 1,
   * 2024 for FY2027 and earlier, and before July 1, 2026 for FY2028 and after
   * (2026 Acts No. 169, Sec. 2; see `ACT_169_FIRST_FISCAL_YEAR`). The engine
   * labels the input by the parameter set's fiscal year.
   *
   * The field keeps its old name, which names only the 2024 date: renaming it
   * touches every caller (wizard, combiner, shared links) and is out of scope
   * for the Act 169 label change. See docs/follow-ups.md.
   */
  readonly bondExclusionPreJuly2024?: number | null;
  /** Weighted long-term membership, to put the total-dollar adjustments per pupil. */
  readonly weightedMembership?: CalcNode;
}

/**
 * The per pupil spending figure compared to the excess spending threshold.
 *
 * Without adjustments this is just `perPupilSpending`. With them (Act 183), the
 * comparison adds 150% of old capital reserve draws and subtracts bond principal
 * and interest on bonds approved before the cut-off date (July 1, 2024 through
 * FY2027; July 1, 2026 from FY2028, Act 169 Sec. 2), all converted to a per
 * pupil basis. Only the
 * *overage* is affected: the district's base per pupil spending, used elsewhere
 * in the rate, is never reduced (32 V.S.A. § 5401(12); the exclusion "only
 * adjusts the amount over the threshold").
 */
function comparedSpending(
  ctx: EngineContext,
  perPupilSpending: CalcNode,
  adjustments: ExcessSpendingAdjustments,
): CalcNode {
  const { capitalReserveFivePlusYears: capRes, bondExclusionPreJuly2024: bond } = adjustments;
  const hasCapRes = capRes !== undefined && capRes !== null;
  const hasBond = bond !== undefined && bond !== null;
  if (!hasCapRes && !hasBond) return perPupilSpending;

  const membership =
    adjustments.weightedMembership ??
    input(ctx, 'Weighted long-term membership', null, 'pupils', {
      source: 'required to put the excess spending adjustments per pupil',
    });

  // Capital reserve add-on: 150% of >5yr draws. The multiplier parameter is read
  // only when there is a capital reserve amount, so a year without the parameter
  // (or a district with no such draw) never trips a missing-parameter error.
  const capResAmount = tag(
    ctx,
    input(ctx, 'Capital reserve fund draws more than five years old', hasCapRes ? capRes : 0, 'usd', {
      source: 'figures entered by you in this form',
    }),
    { ...stateNode('state.capital_reserve'), slot: 'capital_reserve' },
  );
  const capResAddon = hasCapRes
    ? tag(
        ctx,
        product(
          ctx,
          'Capital reserve amount counted toward excess spending (150%)',
          capResAmount,
          parameterNode(ctx, 'tax.excess_spending_capital_reserve_multiplier', 'multiplier'),
          'usd',
        ),
        stateNode('state.capital_reserve_counted'),
      )
    : capResAmount;

  const bondExclusion = tag(
    ctx,
    input(ctx, excessSpendingInputLabels(ctx.parameters.fiscal_year).bondExclusion, hasBond ? bond : 0, 'usd', {
      source: 'figures entered by you in this form',
    }),
    { ...stateNode('state.bond'), slot: 'bond_exclusion' },
  );

  const netAdjustment = tag(
    ctx,
    difference(ctx, 'Net adjustment to education spending for the excess spending test', capResAddon, bondExclusion, 'usd'),
    stateNode('state.net_adjustment'),
  );
  const perPupilAdjustment = tag(
    ctx,
    quotient(ctx, 'Per pupil adjustment for the excess spending test', netAdjustment, membership, 'usd_per_pupil'),
    stateNode('state.per_pupil_adjustment'),
  );
  return tag(
    ctx,
    sum(
      ctx,
      'Per pupil spending compared to the excess spending threshold',
      [perPupilSpending, perPupilAdjustment],
      'usd_per_pupil',
    ),
    stateNode('state.compared'),
  );
}

/**
 * § 5401(12): per pupil education spending above the excess spending threshold.
 *
 * FY2027 and earlier: the threshold is 118 percent of the statewide average
 * district per pupil education spending, increased by inflation. FY2028 and
 * after (2026 Acts No. 169, Secs. 6-7; see `ACT_169_FIRST_FISCAL_YEAR`): it is
 * a percent of the "excess spending base" (§ 5401(18)), the FY2025 statewide
 * average adjusted for inflation by the NIPA state and local government price
 * deflator -- 115.5% in FY2028, stepping down to 112.5% in FY2032. Either way
 * the engine multiplies one figure by `tax.excess_spending_threshold_ratio`;
 * only the input's label changes with the year.
 *
 * That figure is determined by the Secretary of Education each November, so
 * it is an input rather than a parameter -- it is a published figure for a
 * given year, not a rule.
 *
 * Act 183 of 2024 also adjusts the *spending* side of the comparison (see
 * `comparedSpending`): 150% of old capital reserve draws is added and bond
 * principal and interest is excluded (bonds approved before July 1, 2024;
 * before July 1, 2026 from FY2028).
 */
export function excessSpending(
  ctx: EngineContext,
  perPupilSpending: CalcNode,
  statewideAveragePerPupil: number | null,
  adjustments: ExcessSpendingAdjustments = {},
): CalcNode {
  // 2022 Acts No. 127, Sec. 8(a) suspended the penalty for FY2024-FY2029, and
  // 2024 Acts No. 183, Sec. 19 repealed that suspension from July 1, 2025. In a
  // suspended year the parameter file says so, and nothing is added: no
  // threshold, no statewide average and no Act 183 adjustment is consulted. A
  // year without the parameter is not suspended.
  const suspension = ctx.parameters.parameters.get('tax.excess_spending_suspended');
  if (suspension?.value === true) {
    const cite = suspension.citation.session_law
      ? `${suspension.citation.session_law}`
      : suspension.citation.statute;
    return tag(
      ctx,
      derive(ctx, {
        op: 'passthrough',
        label: 'Excess spending',
        unit: 'usd_per_pupil',
        inputs: [],
        parameters: [suspension],
        compute: () => 0,
        explain: () =>
          `The excess spending penalty is suspended this fiscal year (${cite}), so nothing is ` +
          `added, however much the district spends per pupil.`,
      }),
      stateNode('state.excess'),
    );
  }

  const threshold = parameterNode(ctx, 'tax.excess_spending_threshold_ratio', 'ratio');
  const average = tag(
    ctx,
    input(
      ctx,
      excessSpendingInputLabels(ctx.parameters.fiscal_year).statewideAverage,
      statewideAveragePerPupil,
      'usd_per_pupil',
      { source: 'Secretary of Education, determined on or before November 15' },
    ),
    { ...stateNode('state.average'), slot: 'statewide_average' },
  );

  // The threshold is rounded to a whole dollar only for FY2025-FY2027, where the Agency of Education
  // publishes it in whole dollars. From FY2028 (Act 169) no threshold is published, so there is no
  // source for rounding it: it stays the plain product, with no rounding note and no hint (owner
  // decision 2026-12-20).
  const thresholdAmount = act169ExcessSpendingApplies(ctx.parameters.fiscal_year)
    ? tag(ctx, product(ctx, 'Excess spending threshold', average, threshold, 'usd_per_pupil'), stateNode('state.threshold'))
    : tag(
        ctx,
        derive(ctx, {
          op: 'product',
          label: 'Excess spending threshold',
          unit: 'usd_per_pupil',
          inputs: [average, threshold],
          compute: ([a, r]) => roundHalfUp((a as number) * (r as number), 0),
          explain: (value, ops) =>
            `Excess spending threshold is ${formatValue(value, 'usd_per_pupil')}: ${described(ops[0])} ` +
            `multiplied by ${described(ops[1])}, rounded to a whole dollar (Agency of Education practice, not statute).`,
          notes: [AOE_ROUNDS_DOLLAR],
        }),
        { ...stateNode('state.threshold'), hint: 'state_rounded_dollar' },
      );

  const compared = comparedSpending(ctx, perPupilSpending, adjustments);

  // Build the result through the node machinery rather than by hand, so that a
  // blocker on either side -- a missing statewide average, or the unverified
  // capital-reserve multiplier -- propagates and the walkthrough says which one,
  // instead of a bare em dash with no reason.
  return tag(
    ctx,
    derive(ctx, {
      op: 'difference',
      label: 'Excess spending',
      unit: 'usd_per_pupil',
      inputs: [compared, thresholdAmount],
      compute: (ops) => Math.max(0, (ops[0] as number) - (ops[1] as number)),
      explain: (value) =>
        value === 0
          ? 'This district is at or below the excess spending threshold, so nothing is added.'
          : `Excess spending is ${formatValue(value, 'usd_per_pupil')} -- the amount by which the ` +
            `compared per pupil spending exceeds the threshold. It is added to the numerator of the ` +
            `spending adjustment, which is what makes crossing the threshold a cliff edge.`,
    }),
    { ...stateNode('state.excess'), hint: 'clamped_at_0' },
  );
}

/**
 * § 5401(13)(A): the education property tax spending adjustment.
 */
export function spendingAdjustment(
  ctx: EngineContext,
  perPupilSpending: CalcNode,
  excess: CalcNode,
): CalcNode {
  const numerator = tag(
    ctx,
    sum(ctx, 'Per pupil education spending plus excess spending', [perPupilSpending, excess], 'usd_per_pupil'),
    stateNode('state.plus_excess'),
  );
  const propertyYield = parameterNode(ctx, 'yield.property_dollar_equivalent', 'usd_per_pupil');
  const ratio = tag(
    ctx,
    quotient(ctx, 'Spending relative to the property dollar equivalent yield', numerator, propertyYield, 'ratio'),
    stateNode('state.vs_yield'),
  );
  const floor = parameterNode(ctx, 'tax.spending_adjustment_floor', 'ratio');

  return tag(
    ctx,
    greaterOf(ctx, 'Education property tax spending adjustment', ratio, floor, 'ratio'),
    stateNode('state.adjustment'),
  );
}

/**
 * § 5402(a)(2): the homestead rate per $100 of equalized education property value.
 */
export function equalizedHomesteadRate(ctx: EngineContext, adjustment: CalcNode): CalcNode {
  const base = parameterNode(ctx, 'tax.homestead_base_rate', 'rate_per_100');
  const label = 'Equalized homestead education tax rate';
  return tag(
    ctx,
    derive(ctx, {
      op: 'product',
      label,
      unit: 'rate_per_100',
      inputs: [base, adjustment],
      compute: ([b, a]) => roundHalfUp((b as number) * (a as number), 4),
      explain: (value, ops) =>
        `${label} is ${formatValue(value, 'rate_per_100')}: ${described(ops[0])} multiplied by ` +
        `${described(ops[1])}, rounded to 4 decimal places (Department of Taxes practice, not statute).`,
      notes: [TAX_DEPARTMENT_ROUNDS_4],
    }),
    { ...stateNode('state.equalized'), hint: 'state_rounded_4' },
  );
}

/**
 * § 5402(b)(1): converts the equalized rate into the rate a town actually bills.
 *
 * The divisor is the municipality's CLA divided by the statewide adjustment --
 * not the CLA on its own. This is the step most residents have never had
 * explained to them, and it is frequently the largest single reason a bill moved
 * when district spending did not, so it gets its own nodes in the walkthrough.
 */
export function billedHomesteadRate(
  ctx: EngineContext,
  equalizedRate: CalcNode,
  town: TownTaxInput,
): CalcNode {
  return billedHomesteadRateParts(ctx, equalizedRate, town).billed;
}

/** `billedHomesteadRate` plus the CLA divisor it divides by, so a caller can show or reuse that node. */
function billedHomesteadRateParts(
  ctx: EngineContext,
  equalizedRate: CalcNode,
  town: TownTaxInput,
): { billed: CalcNode; divisor: CalcNode } {
  const cla = tag(
    ctx,
    input(ctx, `${town.town} common level of appraisal`, town.cla, 'ratio', {
      source: town.cla_source,
      estimate: town.cla_estimate,
      notes: [
        'The CLA restates a town’s locally assessed values against fair market value. ' +
          'A town whose assessments have fallen behind the market has a CLA below 1.0, ' +
          'which raises its billed rate even when district spending is unchanged.',
      ],
    }),
    { ...spendingNode('spend.cla'), slot: 'cla' },
  );
  const statewide = parameterNode(ctx, 'tax.statewide_adjustment', 'ratio');
  const divisorLabel = `${town.town} common level of appraisal over the statewide adjustment`;
  const divisor = tag(
    ctx,
    derive(ctx, {
      op: 'quotient',
      label: divisorLabel,
      unit: 'ratio',
      inputs: [cla, statewide],
      compute: ([c, s]) => ((s as number) === 0 ? Number.NaN : roundHalfUp((c as number) / (s as number), 4)),
      explain: (value, ops) =>
        `${divisorLabel} is ${formatValue(value, 'ratio')}: ${described(ops[0])} divided by ` +
        `${described(ops[1])}, rounded to 4 decimal places (Department of Taxes practice, not statute).`,
      notes: [TAX_DEPARTMENT_ROUNDS_4],
    }),
    { ...spendingNode('spend.cla_ratio'), hint: 'state_rounded_4' },
  );
  return {
    billed: tag(
      ctx,
      quotient(ctx, `${town.town} homestead education tax rate as billed`, equalizedRate, divisor, 'rate_per_100'),
      { step: 'result', key: 'result.billed' },
    ),
    divisor,
  };
}

/**
 * 2024 Acts No. 84, Sec. 3(c)-(d), as amended by 2024 Acts No. 183, Sec. 16:
 * the transition decrease, and the equalized rate after it.
 *
 * Applied to the equalized rate -- after excess spending and after the floor of
 * one on the spending adjustment -- because Sec. 3(c) decreases the district's
 * "homestead property tax rate", which § 5402(a)(2) defines as $1.00 times the
 * spending adjustment. The $1.00 floor is Sec. 3(d).
 *
 * Returns null when the parameter set has no transition (FY2030 onward, or a
 * synthetic set without it), so those years run the chain unchanged.
 */
export function transitionRate(
  ctx: EngineContext,
  equalizedRate: CalcNode,
  transition: TransitionInput,
): { decrease: CalcNode; rate: CalcNode } | null {
  if (!ctx.parameters.parameters.has('tax.transition.phase_out_share')) return null;

  const supplied = transition.fy2025RateDecrease;
  // Blank or typed, this is the one form box, so both shapes carry its slot.
  const act84Box: NodeTag = { ...stateNode('state.act84_input'), slot: 'act84_decrease' };
  const fy2025 =
    supplied === undefined || supplied === null
      ? tag(
          ctx,
          notComputable(
            ctx,
            'Fiscal year 2025 Act 84 homestead rate decrease',
            'rate_per_100',
            'requires_certification',
            'The district’s fiscal year 2025 Act 84 decrease was not supplied. It comes from the ' +
              'Agency of Education’s Act 84 tax rate discount worksheet; a district not listed there ' +
              'receives none, which is entered as 0.',
          ),
          act84Box,
        )
      : tag(
          ctx,
          input(ctx, 'Fiscal year 2025 Act 84 homestead rate decrease', supplied, 'rate_per_100', {
            source: transition.source ?? 'figures entered by you in this form',
          }),
          act84Box,
        );

  const phased = tag(
    ctx,
    product(
      ctx,
      'Act 84 decrease phased in for this year',
      fy2025,
      parameterNode(ctx, 'tax.transition.phase_out_share', 'ratio'),
      'rate_per_100',
    ),
    stateNode('state.act84_phased'),
  );
  const statewide = parameterNode(ctx, 'tax.statewide_adjustment', 'ratio');
  const roundedDecrease = derive(ctx, {
    op: 'quotient',
    label: 'Act 84 transition decrease to the equalized homestead rate',
    unit: 'rate_per_100',
    inputs: [phased, statewide],
    // Rounded to three decimal places. This is NOT in the statute: it is the
    // convention the Department of Taxes' FY2026 rate table follows, observed by
    // reproducing that table. Sec. 3(c) rounds only the FY2025 decrease.
    compute: ([a, b]) => Math.round(((a as number) / (b as number)) * 1000) / 1000,
    explain: (value) =>
      value === 0
        ? 'This district receives no Act 84 transition decrease.'
        : `The phased-in decrease divided by the statewide adjustment is ` +
          `${formatValue(value, 'rate_per_100')}, which is subtracted from the equalized rate.`,
    notes: [
      'Sec. 3(c) as amended by Act 183 divides the decrease by the statewide adjustment from ' +
        'fiscal year 2026 on. The result is rounded to three decimal places, matching the ' +
        'Department of Taxes’ published rates; that rounding is an observed convention, not statute.',
    ],
  });
  const decrease = tag(ctx, roundedDecrease, { ...stateNode('state.act84_decrease'), hint: 'rounded' });
  const reduced = tag(
    ctx,
    difference(ctx, 'Equalized homestead rate less the Act 84 decrease', equalizedRate, decrease, 'rate_per_100'),
    stateNode('state.act84_after'),
  );
  const rate = tag(
    ctx,
    greaterOf(
      ctx,
      'Equalized homestead education tax rate after the Act 84 transition',
      reduced,
      parameterNode(ctx, 'tax.transition.rate_floor', 'rate_per_100'),
      'rate_per_100',
    ),
    stateNode('state.act84_floor'),
  );
  return { decrease, rate };
}

export function townRate(
  ctx: EngineContext,
  perPupilSpending: CalcNode,
  town: TownTaxInput,
  statewideAveragePerPupil: number | null,
  adjustments: ExcessSpendingAdjustments = {},
  transition: TransitionInput = {},
): TownRateResult {
  const excess = excessSpending(ctx, perPupilSpending, statewideAveragePerPupil, adjustments);
  const adjustment = spendingAdjustment(ctx, perPupilSpending, excess);
  const beforeTransition = equalizedHomesteadRate(ctx, adjustment);
  const transitioned = transitionRate(ctx, beforeTransition, transition);
  const equalizedRate = transitioned?.rate ?? beforeTransition;
  const { billed, divisor } = billedHomesteadRateParts(ctx, equalizedRate, town);
  return {
    town: town.town,
    spendingAdjustment: adjustment,
    equalizedRate,
    transitionDecrease: transitioned?.decrease ?? null,
    billedRate: billed,
    claDivisor: divisor,
  };
}

/**
 * § 5402(a)(1): the nonhomestead rate, $1.59 divided by the statewide adjustment.
 *
 * Included because a merger changes a town's homestead rate without changing
 * this one, and showing only the homestead side invites the assumption that the
 * whole bill moves together.
 */
export function nonhomesteadRate(ctx: EngineContext): CalcNode {
  const base = parameterNode(ctx, 'tax.nonhomestead_base_rate', 'rate_per_100');
  const statewide = parameterNode(ctx, 'tax.statewide_adjustment', 'ratio');
  return quotient(ctx, 'Nonhomestead education tax rate', base, statewide, 'rate_per_100');
}

/**
 * Income-based rate for households claiming an income adjustment.
 *
 * For a large share of Vermont homesteads the income calculation, not the
 * property rate, determines the bill. A tool showing only the property rate
 * would mislead exactly the households most anxious about the answer.
 */
export function incomeBasedRate(ctx: EngineContext, perPupilSpending: CalcNode): CalcNode {
  const incomeYield = parameterNode(ctx, 'yield.income_dollar_equivalent', 'usd_per_pupil');
  const target = parameterNode(ctx, 'tax.income_percentage_target', 'ratio');
  const ratio = quotient(
    ctx,
    'Spending relative to the income dollar equivalent yield',
    perPupilSpending,
    incomeYield,
    'ratio',
  );
  return product(ctx, 'Income-based homestead tax rate', ratio, target, 'ratio');
}

/** Expresses a billed rate as a dollar amount on a given parcel value. */
export function billOnParcel(
  ctx: EngineContext,
  billedRate: CalcNode,
  parcelValue: number | null,
): CalcNode {
  const hundreds = input(
    ctx,
    'Assessed value in hundreds of dollars',
    parcelValue === null ? null : parcelValue / 100,
    'count',
    { source: 'user-supplied parcel value' },
  );
  return product(ctx, 'Homestead education tax on this parcel', billedRate, hundreds, 'usd');
}