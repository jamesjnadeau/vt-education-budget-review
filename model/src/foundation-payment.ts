/**
 * The foundation formula (Act 73 of 2025 as Act 170 of 2026 changed it), as
 * tagged nodes, for the compare card on /model/.
 *
 * Read with docs/superpowers/specs/2026-12-16-foundation-compare-design.md,
 * "Engine". For each fiscal year 2030 to 2034:
 *
 *   price ratio        = index(latest full FY) / index(FY2025)        (BEA data)
 *   base today         = base (FY2025 $) x price ratio, rounded up
 *   weighted pupils    = long-term membership + prek x w + poverty x w + EL x w(level 5-6)
 *   formula payment    = base today x weighted pupils
 *   gap                = FY2025 spending today (rounded up) - formula payment
 *   payment            = formula payment + share x gap   (2034: formula payment)
 *   cap                = cap share x base today x long-term membership
 *   extra spending     = lesser of (greater of 0 and spending - payment) and cap
 *   equalized rate     = statewide rate + extra spending / pupils / yield
 *                        + share x (today's equalized rate - statewide rate)
 *   billed rate        = equalized rate / (CLA / statewide adjustment)
 *
 * With `studentFactor`, each year's students and weighted pupils are today's
 * times that year's factor, and the gap in every year is measured from FY2030's
 * formula payment (Act 170 Sec. 80). Without it, all five years share today's
 * counts and the tree is the one it always was.
 *
 * Everything is in TODAY'S dollars (the latest full fiscal year of the price
 * series), so the base and the cap need no forecast. The reader's budget is
 * taken to be in today's dollars already. Nothing here touches foundation.ts.
 *
 * The divisor is the page's own node (`TownRateResult.claDivisor`), shared by
 * every year, so there is one CLA box and one divisor.
 */

import { fiscalYearIndex, lastQuarter, latestFullFiscalYear, type DeflatorRecord } from './deflator.ts';
import {
  applyWeight,
  derive,
  difference,
  formatValue,
  input,
  lesserOf,
  parameterNode,
  product,
  quotient,
  relabel,
  sum,
} from './node.ts';
import { tag, type NodeTag } from './tags.ts';
import type { CalcNode, EngineContext } from './types.ts';

export const FOUNDATION_YEARS = [2030, 2031, 2032, 2033, 2034] as const;
export type FoundationYear = (typeof FOUNDATION_YEARS)[number];

/** The three card boxes. Null means the box is blank. */
export interface FoundationBoxValues {
  /** The district's education spending in FY2025, in FY2025 dollars. */
  fy2025Spending: number | null;
  /** The statewide homestead rate to assume, per $100 of equalized value. */
  statewideRate: number | null;
  /** The yield for extra spending: dollars per pupil for a $1.00 rate. */
  supplementalYield: number | null;
}

export interface FoundationInputs {
  longTermMembership: CalcNode;
  prekindergartenMembership: CalcNode;
  povertyCount: CalcNode;
  englishLearnerCount: CalcNode;
  /** The existing "Education spending" input (today's dollars, assumed). */
  spending: CalcNode;
  claDivisor: CalcNode;
  currentEqualizedRate: CalcNode;
  currentBilledRate: CalcNode;
  boxes: FoundationBoxValues;
  series: DeflatorRecord | null;
  /**
   * Projected students over today's, by year. One factor scales every student
   * count, so each group keeps its share of students. Left out: today's counts
   * in every year, and the same nodes as before.
   */
  studentFactor?: Readonly<Record<FoundationYear, number>>;
}

export interface FoundationYearResult {
  year: FoundationYear;
  /** This year's students, weighted pupils and formula payment; every year's are the same nodes unless they are projected. */
  longTermMembership: CalcNode;
  weightedMembership: CalcNode;
  formulaPayment: CalcNode;
  /** The phase-in share for the year; null in 2034. */
  share: CalcNode | null;
  payment: CalcNode;
  /**
   * This year's cap on extra spending. Each year reads its own cap share
   * (`supplemental_cap_share.fyNNNN`), so each year has its own node.
   */
  cap: CalcNode;
  supplemental: CalcNode;
  /** True when spending above the payment is more than the cap; null when not computable. */
  overCap: boolean | null;
  statewidePartBilled: CalcNode;
  /** Null while the yield is blank or not above 0. */
  extraPartBilled: CalcNode;
  equalizedRate: CalcNode;
  billedRate: CalcNode;
  /** billedRate - currentBilledRate. */
  difference: CalcNode;
  /** The nodes the compare box draws, shared nodes included. */
  roots: CalcNode[];
}

export interface FoundationResult {
  baseToday: CalcNode;
  priceRatio: CalcNode;
  /** FY2034's, as `cap` is; each year's own is on `years[y]`. */
  formulaPayment: CalcNode;
  weightedMembership: CalcNode;
  /** The FY2034 cap (the year the formula stands alone); each year's own is `years[y].cap`. */
  cap: CalcNode;
  fy2025SpendingToday: CalcNode;
  gap: CalcNode;
  asOf: { latestFullFiscalYear: number | null; lastQuarter: string | null };
  years: Readonly<Record<FoundationYear, FoundationYearResult>>;
  rootsFor(year: FoundationYear): CalcNode[];
}

const KEY = 'foundation_formula';
const BOX_SOURCE = 'figures entered by you in this form';
const YIELD_LABEL = 'Yield for extra spending';
/** The credit line the real BEA record carries (tools/src/bea/record.ts). */
const BEA_CREDIT = /U\.S\. Bureau of Economic Analysis/;
const YIELD_RULE = 'Type a yield above 0 to see the extra part of the rate.';

const compare = (name: string): NodeTag => ({ step: 'compare', key: `compare.${name}` });

/**
 * Rounds up to a whole dollar, ignoring float noise. A product like
 * 12,000,000 x 1.1 comes out a hair above 13,200,000 in floating point; that
 * must stay 13,200,000. The guard scales with the amount (one part in 10^12,
 * far above float noise and far below a real cent on any school budget), and
 * `+ 0` turns -0 into 0.
 */
function roundUpDollars(x: number): number {
  return Math.ceil(x - Math.max(1e-9, Math.abs(x) * 1e-12)) + 0;
}

/** `amount x ratio`, rounded up to a whole dollar, as a product node. */
export function restatedUp(ctx: EngineContext, label: string, amount: CalcNode, ratio: CalcNode, unit: 'usd' | 'usd_per_pupil'): CalcNode {
  return derive(ctx, {
    op: 'product',
    label,
    unit,
    inputs: [amount, ratio],
    compute: ([a, r]) => roundUpDollars((a as number) * (r as number)),
    explain: (value, ops) =>
      `${label} is ${formatValue(value, unit)}: ${ops[0]?.label} (${formatValue(ops[0]?.value ?? null, unit)}) ` +
      `times the price change (${formatValue(ops[1]?.value ?? null, 'ratio')}), rounded up to a whole dollar.`,
  });
}

/** The price change from FY2025 to the latest full fiscal year, as data. */
export function priceRatioNode(ctx: EngineContext, series: DeflatorRecord | null): {
  node: CalcNode;
  asOf: FoundationResult['asOf'];
} {
  const latest = series ? latestFullFiscalYear(series) : null;
  const through = series ? lastQuarter(series) || null : null;
  const from = series ? fiscalYearIndex(series, 2025) : null;
  const to = series && latest !== null ? fiscalYearIndex(series, latest) : null;
  const value = from !== null && to !== null && from !== 0 ? to / from : null;
  const label =
    latest !== null ? `Price change from FY2025 to FY${latest}` : 'Price change from FY2025 to the latest full year';
  // Credit BEA only when the series says it is BEA's. The SYNTHETIC example
  // series credits itself ("SYNTHETIC example series. Not BEA data."), so its
  // row reads as an example, not as government data.
  const fromBea = series !== null && BEA_CREDIT.test(series.credit);
  const span = latest !== null ? `FY2025 to FY${latest} (through ${through})` : null;
  const source =
    series !== null && !fromBea
      ? `${series.credit} ${span ?? '(the series has no full year)'}`
      : span !== null
        ? `U.S. Bureau of Economic Analysis, NIPA Table 1.1.9 line 26, ${span}`
        : 'U.S. Bureau of Economic Analysis, NIPA Table 1.1.9 line 26 (the series is missing or has no full year)';
  const node = tag(ctx, input(ctx, label, value, 'ratio', { source }), { ...compare('price_ratio'), hint: 'data' });
  return { node, asOf: { latestFullFiscalYear: latest, lastQuarter: through } };
}

/**
 * The yield box. A blank box, or a yield of 0 or below, gives a node with no
 * value and a blocker that says to type a yield above 0, so the extra part of
 * the rate and everything built on it shows a dash, never a negative or
 * infinite rate. A blank box also keeps the usual blank-box blocker, so the
 * page still counts it as an empty box.
 */
function yieldBox(ctx: EngineContext, typed: number | null): CalcNode {
  const t: NodeTag = { ...compare('supplemental_yield'), slot: 'supplemental_yield' };
  if (typed !== null && typed > 0 && Number.isFinite(typed)) {
    return tag(ctx, input(ctx, YIELD_LABEL, typed, 'usd_per_pupil', { source: BOX_SOURCE }), t);
  }
  const blank = input(ctx, YIELD_LABEL, null, 'usd_per_pupil', { source: BOX_SOURCE });
  // A leaf, built by `input()` and given one more blocker; a leaf has no inputs
  // for status to propagate from, so nothing `make()` guarantees is lost.
  const rule = { kind: 'missing_input' as const, ref: `${YIELD_LABEL} above 0`, detail: YIELD_RULE };
  const node: CalcNode =
    typed === null
      ? { ...blank, blockers: [rule, ...blank.blockers] }
      : {
          ...blank,
          explanation: `${YIELD_LABEL} is ${formatValue(typed, 'usd_per_pupil')}, which is not above 0. ${YIELD_RULE}`,
          blockers: [rule],
        };
  return tag(ctx, node, t);
}

/** How the projected counts are labelled wherever the math shows them. */
const PROJECTED = { source: 'this site’s projection of town students', estimate: 'our projection, not the State’s' };

interface YearStudents {
  longTermMembership: CalcNode;
  weightedMembership: CalcNode;
  formulaPayment: CalcNode;
  gap: CalcNode;
}

/** Each year's students, weighted pupils, formula payment and gap, on projected counts. */
function projectedStudents(
  ctx: EngineContext,
  factor: Readonly<Record<FoundationYear, number>>,
  today: { students: CalcNode; weighted: CalcNode; base: CalcNode; fy2025: CalcNode },
): Record<FoundationYear, YearStudents> {
  const weightedAndPayment = (year: FoundationYear, named: '' | '_2030'): { ratio: CalcNode; weighted: CalcNode; payment: CalcNode } => {
    const when = named === '' ? '' : ' in 2030';
    const ratio = tag(
      ctx,
      input(ctx, `Projected students${when}, as a share of today’s`, factor[year], 'ratio', PROJECTED),
      { ...compare(`student_factor${named}`), hint: 'data' },
    );
    const weighted = tag(ctx, product(ctx, `Projected weighted pupils${when}`, today.weighted, ratio, 'pupils'), compare(`projected_weighted${named}`));
    const payment = tag(ctx, product(ctx, `Formula payment${when}`, today.base, weighted, 'usd'), compare(`formula_payment${named}`));
    return { ratio, weighted, payment };
  };
  const gapFrom = (payment: CalcNode): CalcNode =>
    tag(ctx, difference(ctx, 'Gap between FY2025 spending and the formula payment', today.fy2025, payment, 'usd'), compare('gap'));

  // FY2030's payment has its own names here, so a later year's math never shows two "formula payments".
  const laterGap = gapFrom(weightedAndPayment(2030, '_2030').payment);
  const out = {} as Record<FoundationYear, YearStudents>;
  for (const year of FOUNDATION_YEARS) {
    const { ratio, weighted, payment } = weightedAndPayment(year, '');
    out[year] = {
      longTermMembership: tag(ctx, product(ctx, 'Projected students', today.students, ratio, 'pupils'), compare('projected_students')),
      weightedMembership: weighted,
      formulaPayment: payment,
      gap: year === 2030 ? gapFrom(payment) : laterGap,
    };
  }
  return out;
}

export function buildFoundation(ctx: EngineContext, inputs: FoundationInputs): FoundationResult {
  const ltm = inputs.longTermMembership;
  const divisor = inputs.claDivisor;

  // --- The price series and today's base -----------------------------------
  const { node: priceRatio, asOf } = priceRatioNode(ctx, inputs.series);
  const base = parameterNode(ctx, `${KEY}.base_amount`, 'usd_per_pupil');
  const baseToday = tag(
    ctx,
    restatedUp(ctx, 'Base amount per pupil, in today’s dollars', base, priceRatio, 'usd_per_pupil'),
    { ...compare('base_today'), hint: 'rounded_up' },
  );

  // --- Weighted pupils and the formula payment -----------------------------
  const prekWeighted = tag(
    ctx,
    applyWeight(ctx, 'Prekindergarten pupils, weighted', inputs.prekindergartenMembership, `${KEY}.weights.prekindergarten`, 'pupils'),
    compare('prek_weighted'),
  );
  const povertyWeighted = tag(
    ctx,
    applyWeight(ctx, 'Pupils from low-income families, weighted', inputs.povertyCount, `${KEY}.weights.poverty_185_fpl`, 'pupils'),
    compare('poverty_weighted'),
  );
  const englishWeighted = tag(
    ctx,
    applyWeight(
      ctx,
      'English learners, weighted at the lowest level',
      inputs.englishLearnerCount,
      `${KEY}.weights.english_learner.level_5_6`,
      'pupils',
    ),
    compare('english_weighted'),
  );
  const weightedToday = tag(
    ctx,
    sum(ctx, 'Weighted pupils under the new formula', [ltm, prekWeighted, povertyWeighted, englishWeighted], 'pupils'),
    compare('weighted_membership'),
  );
  const { studentFactor } = inputs;
  const paymentToday =
    studentFactor === undefined
      ? tag(ctx, product(ctx, 'Formula payment', baseToday, weightedToday, 'usd'), compare('formula_payment'))
      : null;

  // --- The phase-in gap (FY2030-33 only) ------------------------------------
  const fy2025Box = tag(
    ctx,
    input(ctx, 'Your district’s education spending in FY2025', inputs.boxes.fy2025Spending, 'usd', { source: BOX_SOURCE }),
    { ...compare('fy2025_spending'), slot: 'fy2025_spending' },
  );
  const fy2025SpendingToday = tag(
    ctx,
    restatedUp(ctx, 'FY2025 education spending, in today’s dollars', fy2025Box, priceRatio, 'usd'),
    { ...compare('fy2025_spending_today'), hint: 'rounded_up' },
  );
  const students = ((): Record<FoundationYear, YearStudents> => {
    if (paymentToday === null) {
      return projectedStudents(ctx, studentFactor as Readonly<Record<FoundationYear, number>>, {
        students: ltm,
        weighted: weightedToday,
        base: baseToday,
        fy2025: fy2025SpendingToday,
      });
    }
    const shared: YearStudents = {
      longTermMembership: ltm,
      weightedMembership: weightedToday,
      formulaPayment: paymentToday,
      gap: tag(
        ctx,
        difference(ctx, 'Gap between FY2025 spending and the formula payment', fy2025SpendingToday, paymentToday, 'usd'),
        compare('gap'),
      ),
    };
    return { 2030: shared, 2031: shared, 2032: shared, 2033: shared, 2034: shared };
  })();

  // --- The parts of the rate every year shares -------------------------------
  const statewideRate = tag(
    ctx,
    input(ctx, 'Statewide tax rate to assume', inputs.boxes.statewideRate, 'rate_per_100', {
      source: 'a figure you can change; it starts at today’s base homestead rate (an assumption)',
    }),
    { ...compare('statewide_rate'), slot: 'statewide_rate' },
  );
  const supplementalYield = yieldBox(ctx, inputs.boxes.supplementalYield);
  const statewidePartBilled = tag(
    ctx,
    quotient(ctx, 'Statewide part of the rate, as billed', statewideRate, divisor, 'rate_per_100'),
    compare('statewide_part_billed'),
  );
  const rateGap = tag(
    ctx,
    difference(ctx, 'Today’s rate above the statewide rate', inputs.currentEqualizedRate, statewideRate, 'rate_per_100'),
    compare('rate_gap'),
  );

  // --- Year by year -----------------------------------------------------------
  const years = {} as Record<FoundationYear, FoundationYearResult>;
  for (const year of FOUNDATION_YEARS) {
    const { longTermMembership, weightedMembership, formulaPayment, gap } = students[year];
    const share = year === 2034 ? null : parameterNode(ctx, `${KEY}.phase_in.share.fy${year}`, 'ratio');

    const phaseInAmount =
      share === null
        ? null
        : tag(ctx, product(ctx, 'Share of the gap added this year', share, gap, 'usd'), compare('phase_in_amount'));
    const payment = tag(
      ctx,
      phaseInAmount === null
        ? relabel(ctx, 'Payment from the State', formulaPayment, 'usd')
        : sum(ctx, 'Payment from the State', [formulaPayment, phaseInAmount], 'usd'),
      compare('payment'),
    );

    const capShare = parameterNode(ctx, `${KEY}.supplemental_cap_share.fy${year}`, 'ratio');
    const capPerPupil = tag(
      ctx,
      product(ctx, 'Limit on extra spending per pupil', capShare, baseToday, 'usd_per_pupil'),
      compare('cap_per_pupil'),
    );
    const cap = tag(ctx, product(ctx, 'Limit on extra spending', capPerPupil, longTermMembership, 'usd'), compare('cap'));

    const abovePayment = 'Spending above the payment';
    const excess = tag(
      ctx,
      derive(ctx, {
        op: 'difference',
        label: abovePayment,
        unit: 'usd',
        inputs: [inputs.spending, payment],
        compute: ([s, p]) => Math.max(0, (s as number) - (p as number)) + 0,
        explain: (value) =>
          value === 0
            ? 'The district plans to spend no more than the payment, so there is no extra spending.'
            : `${abovePayment} is ${formatValue(value, 'usd')}: education spending less the payment from the State.`,
      }),
      { ...compare('excess'), hint: 'clamped_at_0' },
    );
    const supplemental = tag(
      ctx,
      lesserOf(ctx, 'Extra spending voters approve', excess, cap, 'usd'),
      compare('supplemental'),
    );
    const overCap = excess.value !== null && cap.value !== null ? excess.value > cap.value : null;

    const perPupilExtra = tag(
      ctx,
      quotient(ctx, 'Extra spending per pupil', supplemental, longTermMembership, 'usd_per_pupil'),
      compare('supplemental_per_pupil'),
    );
    const extraPartEqualized = tag(
      ctx,
      quotient(ctx, 'Extra part of the rate', perPupilExtra, supplementalYield, 'rate_per_100'),
      compare('extra_part_equalized'),
    );
    const extraPartBilled = tag(
      ctx,
      quotient(ctx, 'Extra part of the rate, as billed', extraPartEqualized, divisor, 'rate_per_100'),
      compare('extra_part_billed'),
    );

    const ratePhaseIn =
      share === null
        ? null
        : tag(ctx, product(ctx, 'Share of the gap kept this year', share, rateGap, 'rate_per_100'), compare('rate_phase_in'));
    const equalizedRate = tag(
      ctx,
      sum(
        ctx,
        'Rate under the new formula, before your town’s appraisal ratio',
        ratePhaseIn === null ? [statewideRate, extraPartEqualized] : [statewideRate, extraPartEqualized, ratePhaseIn],
        'rate_per_100',
      ),
      compare('equalized_rate'),
    );
    const billedRate = tag(
      ctx,
      quotient(ctx, 'Rate under the new formula, as billed', equalizedRate, divisor, 'rate_per_100'),
      compare('billed_rate'),
    );
    const diff = tag(
      ctx,
      difference(ctx, 'Change from today’s rate', billedRate, inputs.currentBilledRate, 'rate_per_100'),
      compare('difference'),
    );

    const roots: CalcNode[] = [
      baseToday,
      weightedMembership,
      formulaPayment,
      ...(share === null ? [] : [fy2025SpendingToday, gap]),
      payment,
      cap,
      supplemental,
      statewidePartBilled,
      extraPartBilled,
      equalizedRate,
      billedRate,
      diff,
    ];

    years[year] = {
      year,
      longTermMembership,
      weightedMembership,
      formulaPayment,
      share,
      payment,
      cap,
      supplemental,
      overCap,
      statewidePartBilled,
      extraPartBilled,
      equalizedRate,
      billedRate,
      difference: diff,
      roots,
    };
  }

  return {
    baseToday,
    priceRatio,
    formulaPayment: years[2034].formulaPayment,
    weightedMembership: years[2034].weightedMembership,
    cap: years[2034].cap,
    fy2025SpendingToday,
    gap: students[2030].gap,
    asOf,
    years,
    rootsFor: (year) => years[year].roots,
  };
}
