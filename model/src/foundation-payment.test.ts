import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { describe, expect, it } from 'vitest';
import { parse as parseYaml } from 'yaml';

import type { DeflatorRecord } from './deflator.ts';
import { exampleDeflator, exampleFoundationParameters } from './foundation-example.ts';
import {
  buildFoundation,
  FOUNDATION_YEARS,
  type FoundationBoxValues,
  type FoundationResult,
  type FoundationYear,
} from './foundation-payment.ts';
import { createContext, input, parameterNode, quotient, walk } from './node.ts';
import { loadParameterFile } from './parameters/index.ts';
import { mergeParameterSets } from './parameters/merge.ts';
import { tag, tagOf } from './tags.ts';
import { syntheticParameters } from './testing/synthetic.ts';
import type { CalcNode, EngineContext, ParameterSet } from './types.ts';

/**
 * The plan's "Pinned values" scenario (re-derive with
 * `python3 docs/superpowers/plans/foundation-compare-pins.py`). SYNTHETIC
 * parameters and price series from foundation-example.ts:
 *
 *   base 10,000 (FY2025 $) x 110/100            = 11,000 today (rounded up)
 *   1000 + 50 x -0.5 + 200 x 1 + 20 x 0.1         = 1177 pupils
 *   11,000 x 1177                                  = 12,947,000 formula payment
 *   12,000,000 x 1.1                               = 13,200,000 FY2025 spending today
 *   13,200,000 - 12,947,000                        = 253,000 gap
 *   0.10 x 11,000 x 1000                           = 1,100,000 cap
 */

const WAREHOUSE_FILE = join(
  dirname(fileURLToPath(import.meta.url)),
  '..',
  '..',
  'warehouse',
  'bea-deflator',
  'state-local-deflator.yaml',
);
const FOUNDATION_FILE = join(dirname(fileURLToPath(import.meta.url)), '..', 'parameters', 'fy2030-foundation.yaml');

interface Scenario {
  ltm: number;
  prek: number;
  poverty: number;
  el: number;
  spending: number;
  boxes: FoundationBoxValues;
  series: DeflatorRecord | null;
  foundationSet: ParameterSet;
  /** The statewide adjustment under the divisor; the synthetic set has 1.0. */
  adjustment?: number;
}

const PINNED: Scenario = {
  ltm: 1000,
  prek: 50,
  poverty: 200,
  el: 20,
  spending: 14_000_000,
  boxes: { fy2025Spending: 12_000_000, statewideRate: 1.0, supplementalYield: 10_000 },
  series: null, // replaced by exampleDeflator() in build()
  foundationSet: exampleFoundationParameters(),
};

interface Built {
  ctx: EngineContext;
  result: FoundationResult;
  /** The nodes the test hands in (the page's existing nodes), and everything under them. */
  given: Set<string>;
  divisor: CalcNode;
  currentBilled: CalcNode;
}

function build(over: Partial<Scenario> = {}): Built {
  const s: Scenario = { ...PINNED, series: exampleDeflator(), ...over };
  const ctx = createContext(mergeParameterSets(withAdjustment(syntheticParameters(), s.adjustment), s.foundationSet));
  // The page's own nodes carry their own tags; tag these the same way so the
  // tag test can tell them from the nodes buildFoundation makes.
  const ltm = tag(ctx, input(ctx, 'Long-term membership', s.ltm, 'pupils'), { step: 'students', key: 'students.total' });
  const prek = tag(ctx, input(ctx, 'Prekindergarten membership', s.prek, 'pupils'), { step: 'students', key: 'students.prek' });
  const poverty = tag(ctx, input(ctx, 'Poverty count', s.poverty, 'pupils'), { step: 'extra_weight', key: 'weights.poverty_185.later', slot: 'poverty_185.later' });
  const el = tag(ctx, input(ctx, 'English learners', s.el, 'pupils'), { step: 'extra_weight', key: 'weights.english_learners.later', slot: 'english_learners.later' });
  const spending = tag(ctx, input(ctx, 'Education spending', s.spending, 'usd'), { step: 'spending_town', key: 'spend.spending', slot: 'spending' });
  const cla = tag(ctx, input(ctx, 'Town common level of appraisal', 0.9, 'ratio'), { step: 'spending_town', key: 'spend.cla', slot: 'cla' });
  // The synthetic set's statewide adjustment is 1.0, so the divisor is 0.9 / 1.0.
  const adjustment = parameterNode(ctx, 'tax.statewide_adjustment', 'ratio');
  const divisor = tag(ctx, quotient(ctx, 'CLA over the statewide adjustment', cla, adjustment, 'ratio'), { step: 'spending_town', key: 'spend.cla_ratio' });
  const currentEqualized = tag(ctx, input(ctx, 'Equalized homestead rate', 1.2, 'rate_per_100'), { step: 'state_figure', key: 'state.equalized' });
  const currentBilled = tag(ctx, quotient(ctx, 'Billed homestead rate', currentEqualized, divisor, 'rate_per_100'), { step: 'result', key: 'result.billed' });

  const given = new Set<string>();
  for (const n of [ltm, prek, poverty, el, spending, divisor, currentEqualized, currentBilled]) walk(n, (m) => given.add(m.id));

  const result = buildFoundation(ctx, {
    longTermMembership: ltm,
    prekindergartenMembership: prek,
    povertyCount: poverty,
    englishLearnerCount: el,
    spending,
    claDivisor: divisor,
    currentEqualizedRate: currentEqualized,
    currentBilledRate: currentBilled,
    boxes: s.boxes,
    series: s.series,
  });
  return { ctx, result, given, divisor, currentBilled };
}

function each<T>(result: FoundationResult, pick: (y: FoundationResult['years'][FoundationYear]) => T): T[] {
  return FOUNDATION_YEARS.map((y) => pick(result.years[y]));
}

/** Every node reachable from any year's roots. */
function everyNode(result: FoundationResult): CalcNode[] {
  const out = new Map<string, CalcNode>();
  for (const y of FOUNDATION_YEARS) for (const root of result.rootsFor(y)) walk(root, (n) => out.set(n.id, n));
  return [...out.values()];
}

function dependsOn(node: CalcNode, target: CalcNode): boolean {
  let found = false;
  walk(node, (n) => {
    if (n.id === target.id) found = true;
  });
  return found;
}

/** The set with `tax.statewide_adjustment` set to `value`; unchanged when `value` is undefined. */
function withAdjustment(set: ParameterSet, value: number | undefined): ParameterSet {
  if (value === undefined) return set;
  const params = new Map(set.parameters);
  const p = params.get('tax.statewide_adjustment');
  if (!p) throw new Error('no tax.statewide_adjustment in the synthetic set');
  params.set(p.key, { ...p, value });
  return { ...set, parameters: params };
}

/** The real warehouse record (a tracked file, so a missing file is a failure). */
function realSeries(): DeflatorRecord {
  return parseYaml(readFileSync(WAREHOUSE_FILE, 'utf8')) as DeflatorRecord;
}

/** A copy of the example set with one key's citation marked unverified. */
function withUnverified(key: string): ParameterSet {
  return withUnverifiedIn(exampleFoundationParameters(), key);
}

/** A copy of `set` with one key's citation unverified and unsigned; `set` itself is not touched. */
function withUnverifiedIn(set: ParameterSet, key: string): ParameterSet {
  const params = new Map(set.parameters);
  const p = params.get(key);
  if (!p) throw new Error(`no ${key} in the set`);
  params.set(key, { ...p, citation: { ...p.citation, verified: false, verified_by: null, verified_date: null } });
  return { ...set, parameters: params };
}

/** The example series with every quarter after `last` removed. */
function truncatedAfter(last: string): DeflatorRecord {
  const s = exampleDeflator();
  return { ...s, quarters: Object.fromEntries(Object.entries(s.quarters).filter(([q]) => q <= last)) };
}

describe('buildFoundation: the pinned scenario', () => {
  const { result } = build();

  it('restates the base, weights the pupils and works out the formula payment, gap and cap', () => {
    expect(result.priceRatio.value).toBeCloseTo(1.1, 12);
    expect(result.baseToday.value).toBe(11000);
    expect(result.weightedMembership.value).toBe(1177);
    expect(result.formulaPayment.value).toBe(12947000);
    expect(result.fy2025SpendingToday.value).toBe(13200000);
    expect(result.gap.value).toBe(253000);
    expect(result.cap.value).toBe(1100000);
    for (const y of FOUNDATION_YEARS) expect(result.years[y].cap.value, String(y)).toBe(1100000);
    expect(result.asOf).toEqual({ latestFullFiscalYear: 2026, lastQuarter: '2026Q3' });
  });

  it('pays the formula plus a share of the gap, FY2030-33', () => {
    expect(each(result, (y) => y.payment.value)).toEqual([13149400, 13098800, 13048200, 12997600, 12947000]);
    expect(result.years[2034].payment.value).toBe(result.formulaPayment.value);
    expect(each(result, (y) => y.share?.value ?? null)).toEqual([0.8, 0.6, 0.4, 0.2, null]);
    expect(result.years[2034].share).toBeNull();
  });

  it('measures extra spending above the payment', () => {
    expect(each(result, (y) => y.supplemental.value)).toEqual([850600, 901200, 951800, 1002400, 1053000]);
    expect(each(result, (y) => y.overCap)).toEqual([false, false, false, false, false]);
  });

  it('caps extra spending', () => {
    const over = build({ spending: 15_000_000 }).result.years[2034];
    expect(over.supplemental.value).toBe(1100000);
    expect(over.overCap).toBe(true);
    const none = build({ spending: 12_000_000 }).result.years[2034];
    expect(none.supplemental.value).toBe(0);
    expect(none.overCap).toBe(false);
    // The boundary: 14,047,000 - 12,947,000 = 1,100,000, exactly the 2034 cap.
    // Spending up to the limit is not over it.
    const atCap = build({ spending: 14_047_000 }).result.years[2034];
    expect(atCap.cap.value).toBe(1100000);
    expect(atCap.supplemental.value).toBe(1100000);
    expect(atCap.overCap).toBe(false);
  });

  it('builds the rate once, on equalized rates', () => {
    const { result: r, divisor, currentBilled } = build();
    expect(currentBilled.value).toBeCloseTo(1.333333, 6);
    const billed = [1.3834, 1.344578, 1.305756, 1.266933, 1.228111];
    const extra = [0.094511, 0.100133, 0.105756, 0.111378, 0.117];
    const diff = [0.050067, 0.011244, -0.027578, -0.0664, -0.105222];
    FOUNDATION_YEARS.forEach((y, i) => {
      const yr = r.years[y];
      expect(yr.billedRate.value, `billed ${y}`).toBeCloseTo(billed[i] as number, 6);
      expect(yr.extraPartBilled.value, `extra ${y}`).toBeCloseTo(extra[i] as number, 6);
      expect(yr.difference.value, `difference ${y}`).toBeCloseTo(diff[i] as number, 6);
      expect(yr.statewidePartBilled.value, `statewide ${y}`).toBeCloseTo(1.111111, 6);
      // One divisor node, shared by every year's billed rate and both billed parts.
      expect(yr.billedRate.inputs.map((n) => n.id), `divisor ${y}`).toContain(divisor.id);
      expect(yr.statewidePartBilled.inputs.map((n) => n.id), `statewide part divisor ${y}`).toContain(divisor.id);
      expect(yr.extraPartBilled.inputs.map((n) => n.id), `extra part divisor ${y}`).toContain(divisor.id);
      expect(yr.difference.inputs.map((n) => n.id)).toEqual([yr.billedRate.id, currentBilled.id]);
    });
    // Equalized, then divided once: billed x divisor gives back the equalized rate.
    expect(r.years[2034].equalizedRate.value).toBeCloseTo(1.1053, 9);
    expect(r.years[2030].equalizedRate.value).toBeCloseTo(1.24506, 9);

    const over = build({ spending: 15_000_000 }).result.years[2034];
    expect(over.extraPartBilled.value).toBeCloseTo(0.122222, 6);
    expect(over.billedRate.value).toBeCloseTo(1.233333, 6);
    expect(over.difference.value).toBeCloseTo(-0.1, 6);
    const none = build({ spending: 12_000_000 }).result.years[2034];
    expect(none.extraPartBilled.value).toBe(0);
    expect(none.billedRate.value).toBeCloseTo(1.111111, 6);
    expect(none.difference.value).toBeCloseTo(-0.222222, 6);
  });

  it('divides every part by CLA over the statewide adjustment, not the CLA alone', () => {
    // CLA 0.9 over an adjustment of 1.2: the divisor is 3/4. By hand, in exact
    // fractions: statewide part 1 / (3/4); today billed 1.2 / (3/4) = 1.6; 2034 extra
    // 0.1053 / (3/4), billed 1.1053 / (3/4); 2030 equalized 1 + 0.08506 + 0.8 x 0.2 =
    // 1.24506, billed 1.66008. The other years follow the pins script's rows the same way.
    const { result: r, divisor, currentBilled } = build({ adjustment: 1.2 });
    expect(divisor.value).toBeCloseTo(0.75, 12);
    expect(currentBilled.value).toBeCloseTo(1.6, 6);
    const billed = [1.66008, 1.613493, 1.566907, 1.52032, 1.473733];
    const extra = [0.113413, 0.12016, 0.126907, 0.133653, 0.1404];
    const diff = [0.06008, 0.013493, -0.033093, -0.07968, -0.126267];
    FOUNDATION_YEARS.forEach((y, i) => {
      const yr = r.years[y];
      expect(yr.statewidePartBilled.value, `statewide ${y}`).toBeCloseTo(1.333333, 6);
      expect(yr.extraPartBilled.value, `extra ${y}`).toBeCloseTo(extra[i] as number, 6);
      expect(yr.billedRate.value, `billed ${y}`).toBeCloseTo(billed[i] as number, 6);
      expect(yr.difference.value, `difference ${y}`).toBeCloseTo(diff[i] as number, 6);
    });
  });
});

describe('buildFoundation: edges', () => {
  it('reads a negative gap', () => {
    const { result } = build({ boxes: { ...PINNED.boxes, fy2025Spending: 10_000_000 } });
    expect(result.fy2025SpendingToday.value).toBe(11000000);
    expect(result.gap.value).toBe(-1947000);
    expect(each(result, (y) => y.payment.value)).toEqual([11389400, 11778800, 12168200, 12557600, 12947000]);
  });

  it('gives dashes, not NaN, for a district with no students', () => {
    // Ruling (task 5 brief): all four counts are 0.
    const { result } = build({ ltm: 0, prek: 0, poverty: 0, el: 0 });
    expect(result.weightedMembership.value).toBe(0);
    expect(result.years[2034].payment.value).toBe(0);
    expect(result.cap.value).toBe(0);
    expect(result.years[2034].cap.value).toBe(0);
    expect(result.years[2034].supplemental.value).toBe(0);
    for (const y of FOUNDATION_YEARS) {
      expect(result.years[y].extraPartBilled.value, String(y)).toBeNull();
      expect(result.years[y].billedRate.value, String(y)).toBeNull();
      expect(result.years[y].difference.value, String(y)).toBeNull();
    }
    for (const n of everyNode(result)) {
      if (n.value !== null) expect(Number.isFinite(n.value), n.label).toBe(true);
      if (n.range !== null) expect(Number.isFinite(n.range.low) && Number.isFinite(n.range.high), n.label).toBe(true);
    }
  });

  it('needs a yield above 0', () => {
    for (const supplementalYield of [null, 0, -5]) {
      const { result } = build({ boxes: { ...PINNED.boxes, supplementalYield } });
      for (const y of FOUNDATION_YEARS) {
        const yr = result.years[y];
        const what = `yield ${supplementalYield}, ${y}`;
        expect(yr.extraPartBilled.value, what).toBeNull();
        expect(yr.billedRate.value, what).toBeNull();
        expect(yr.difference.value, what).toBeNull();
        expect(yr.extraPartBilled.blockers.some((b) => /type a yield above 0/i.test(b.detail)), what).toBe(true);
        expect(yr.billedRate.blockers.some((b) => /type a yield above 0/i.test(b.detail)), what).toBe(true);
        expect(yr.payment.value, what).not.toBeNull();
        expect(yr.supplemental.value, what).not.toBeNull();
        expect(yr.statewidePartBilled.value, what).toBeCloseTo(1.111111, 6);
      }
      for (const n of everyNode(result)) {
        if (n.value !== null) expect(Number.isFinite(n.value), n.label).toBe(true);
        if (n.unit === 'rate_per_100' && n.value !== null) expect(n.value, n.label).toBeGreaterThanOrEqual(0);
      }
    }
  });

  it('needs the FY2025 box only for FY2030-33', () => {
    const { result } = build({ boxes: { ...PINNED.boxes, fy2025Spending: null } });
    expect(result.fy2025SpendingToday.value).toBeNull();
    expect(result.gap.value).toBeNull();
    expect(each(result, (y) => y.payment.value)).toEqual([null, null, null, null, 12947000]);
    expect(result.years[2034].supplemental.value).toBe(1053000);
    expect(result.years[2034].billedRate.value).toBeCloseTo(1.228111, 6);
  });

  it('has no number while a parameter is unverified', () => {
    const allYears = [...FOUNDATION_YEARS];
    const reads: Array<[string, readonly FoundationYear[]]> = [
      ['foundation_formula.base_amount', allYears],
      ['foundation_formula.weights.prekindergarten', allYears],
      ['foundation_formula.weights.poverty_185_fpl', allYears],
      ['foundation_formula.weights.english_learner.level_5_6', allYears],
      ...([2030, 2031, 2032, 2033] as const).map((y): [string, readonly FoundationYear[]] => [`foundation_formula.phase_in.share.fy${y}`, [y]]),
    ];
    for (const [key, years] of reads) {
      const { result } = build({ foundationSet: withUnverified(key) });
      for (const y of FOUNDATION_YEARS) {
        const yr = result.years[y];
        if (years.includes(y)) {
          expect(yr.payment.value, `${key} -> ${y}`).toBeNull();
          expect(yr.payment.status, `${key} -> ${y}`).toBe('unverified');
          expect(yr.billedRate.value, `${key} -> ${y} rate`).toBeNull();
        } else {
          expect(yr.payment.value, `${key} leaves ${y}`).not.toBeNull();
        }
      }
    }
    // The cap share is not under the payment (payment = formula + share x gap), so an
    // unverified cap share blanks that year's capped extra spending and every rate built
    // on it, and leaves the payment standing.
    for (const capYear of FOUNDATION_YEARS) {
      const key = `foundation_formula.supplemental_cap_share.fy${capYear}`;
      const { result } = build({ foundationSet: withUnverified(key) });
      for (const y of FOUNDATION_YEARS) {
        const yr = result.years[y];
        if (y === capYear) {
          expect(yr.cap.value, `${key} -> ${y}`).toBeNull();
          expect(yr.supplemental.value, `${key} -> ${y}`).toBeNull();
          expect(yr.supplemental.status, `${key} -> ${y}`).toBe('unverified');
          expect(yr.billedRate.value, `${key} -> ${y}`).toBeNull();
          expect(yr.payment.value, `${key} -> ${y} payment`).not.toBeNull();
        } else {
          expect(yr.supplemental.value, `${key} leaves ${y}`).not.toBeNull();
        }
      }
    }

    // The real file, signed in full: a number in every year. Then flip ONE parameter on a
    // copy (never the loaded set) and the years that read it go blank.
    const signed = loadParameterFile(FOUNDATION_FILE);
    const full = build({ foundationSet: signed }).result;
    for (const y of FOUNDATION_YEARS) {
      expect(full.years[y].payment.value, `signed ${y}`).not.toBeNull();
      expect(full.years[y].payment.status, `signed ${y}`).not.toBe('unverified');
    }
    const realReads: Array<[string, readonly FoundationYear[]]> = [
      ['foundation_formula.base_amount', allYears],
      ['foundation_formula.weights.prekindergarten', allYears],
      ['foundation_formula.weights.english_learner.level_5_6', allYears],
      ['foundation_formula.phase_in.share.fy2031', [2031]],
      ['foundation_formula.phase_in.share.fy2033', [2033]],
    ];
    for (const [key, years] of realReads) {
      const { result: r } = build({ foundationSet: withUnverifiedIn(signed, key) });
      for (const y of FOUNDATION_YEARS) {
        const yr = r.years[y];
        if (years.includes(y)) {
          expect(yr.payment.value, `real ${key} -> ${y}`).toBeNull();
          expect(yr.payment.status, `real ${key} -> ${y}`).toBe('unverified');
          expect(yr.billedRate.value, `real ${key} -> ${y} rate`).toBeNull();
        } else {
          expect(yr.payment.value, `real ${key} leaves ${y}`).not.toBeNull();
        }
      }
    }
    // One cap share for one year, on the real file: that year's capped extra spending blanks.
    for (const capYear of FOUNDATION_YEARS) {
      const key = `foundation_formula.supplemental_cap_share.fy${capYear}`;
      const { result: r } = build({ foundationSet: withUnverifiedIn(signed, key) });
      for (const y of FOUNDATION_YEARS) {
        const yr = r.years[y];
        if (y === capYear) {
          expect(yr.supplemental.value, `real ${key} -> ${y}`).toBeNull();
          expect(yr.supplemental.status, `real ${key} -> ${y}`).toBe('unverified');
          expect(yr.payment.value, `real ${key} -> ${y} payment`).not.toBeNull();
        } else {
          expect(yr.supplemental.value, `real ${key} leaves ${y}`).not.toBeNull();
        }
      }
    }
    // The flips worked on copies: the loaded set is still signed.
    for (const p of signed.parameters.values()) expect(p.citation.verified, p.key).toBe(true);
  });

  it('restates to the latest full year', () => {
    const early = build({ series: truncatedAfter('2025Q2') }).result;
    expect(early.priceRatio.value).toBe(1);
    expect(early.baseToday.value).toBe(10000);
    expect(early.asOf).toEqual({ latestFullFiscalYear: 2025, lastQuarter: '2025Q2' });

    const { result } = build({ series: null });
    expect(result.asOf).toEqual({ latestFullFiscalYear: null, lastQuarter: null });
    expect(result.priceRatio.value).toBeNull();
    let below = 0;
    for (const n of everyNode(result)) {
      if (!dependsOn(n, result.priceRatio)) continue;
      below++;
      expect(n.value, n.label).toBeNull();
    }
    // The base, formula payment, gap, payments, caps, extra spending and the rates all rest on it.
    expect(below).toBeGreaterThan(20);
    // The statewide part does not rest on the price series.
    expect(result.years[2034].statewidePartBilled.value).toBeCloseTo(1.111111, 6);

    // FY2025 not yet complete: no ratio either.
    const none = build({ series: truncatedAfter('2025Q1') }).result;
    expect(none.priceRatio.value).toBeNull();
    expect(none.baseToday.value).toBeNull();
  });

  it('rounds the restated figures up to a whole dollar', () => {
    // FY2025 $12,000,001 x 1.1 = 13,200,001.1, rounded up to 13,200,002.
    const { result } = build({ boxes: { ...PINNED.boxes, fy2025Spending: 12_000_001 } });
    expect(result.fy2025SpendingToday.value).toBe(13200002);
    // 100,000,000 x 1.1 is a whole number, but floating point puts it one step (1.5e-8)
    // above 110,000,000. A fixed 1e-9 guard would round that up to 110,000,001.
    const large = build({ boxes: { ...PINNED.boxes, fy2025Spending: 100_000_000 } }).result;
    expect(large.fy2025SpendingToday.value).toBe(110000000);
  });
});

describe('buildFoundation: tags', () => {
  it('tags every computed node as compare', () => {
    const { ctx, result, given } = build();
    for (const y of FOUNDATION_YEARS) expect(result.rootsFor(y), String(y)).toBe(result.years[y].roots);
    // Every year's roots, not only 2034's: the slider draws each year's box.
    for (const y of FOUNDATION_YEARS) {
      const seen = new Map<string, CalcNode>();
      for (const root of result.rootsFor(y)) walk(root, (n) => seen.set(n.id, n));
      for (const n of seen.values()) {
        if (n.op === 'parameter') continue;
        const t = tagOf(ctx, n);
        expect(t, `${y} untagged: ${n.label}`).toBeDefined();
        if (!given.has(n.id)) {
          expect(t?.step, `${y} ${n.label}`).toBe('compare');
          expect(t?.key.startsWith('compare.'), `${y} ${n.label}`).toBe(true);
        }
      }
    }

    // The ratio is data, with the series' source in its explanation.
    expect(tagOf(ctx, result.priceRatio)).toEqual({ step: 'compare', key: 'compare.price_ratio', hint: 'data' });
    expect(result.priceRatio.op).toBe('input');
    expect(tagOf(ctx, result.baseToday)?.hint).toBe('rounded_up');
    expect(tagOf(ctx, result.fy2025SpendingToday)?.hint).toBe('rounded_up');
    expect(result.baseToday.op).toBe('product');
    expect(result.cap.op).toBe('product');
    expect(result.years[2034].supplemental.op).toBe('min');

    // The clamp at 0 under extra spending, as excessSpending does it.
    const clamp = result.years[2034].supplemental.inputs[0] as CalcNode;
    expect(tagOf(ctx, clamp)?.hint).toBe('clamped_at_0');

    // The three card boxes carry their slots.
    const slots = new Map<string, string>();
    for (const n of everyNode(result)) {
      const s = tagOf(ctx, n)?.slot;
      if (s && n.op === 'input' && tagOf(ctx, n)?.step === 'compare') slots.set(s, n.label);
    }
    expect([...slots.keys()].sort()).toEqual(['fy2025_spending', 'statewide_rate', 'supplemental_yield']);

    // The same key names the same quantity in every year.
    for (const y of FOUNDATION_YEARS) {
      const yr = result.years[y];
      expect(tagOf(ctx, yr.payment)?.key, String(y)).toBe('compare.payment');
      expect(tagOf(ctx, yr.supplemental)?.key).toBe('compare.supplemental');
      expect(tagOf(ctx, yr.cap)?.key).toBe('compare.cap');
      expect(tagOf(ctx, yr.equalizedRate)?.key).toBe('compare.equalized_rate');
      expect(tagOf(ctx, yr.billedRate)?.key).toBe('compare.billed_rate');
      expect(tagOf(ctx, yr.difference)?.key).toBe('compare.difference');
      expect(tagOf(ctx, yr.extraPartBilled)?.key).toBe('compare.extra_part_billed');
      expect(tagOf(ctx, yr.statewidePartBilled)?.key).toBe('compare.statewide_part_billed');
    }
    // A key never names two nodes within one year's roots.
    const keysByYear = new Map<FoundationYear, Map<string, string>>();
    for (const y of FOUNDATION_YEARS) {
      const byKey = new Map<string, string>();
      const labelOf = new Map<string, string>();
      for (const root of result.rootsFor(y)) {
        walk(root, (n) => {
          const k = tagOf(ctx, n)?.key;
          if (!k?.startsWith('compare.')) return;
          expect(byKey.get(k) ?? n.id, `${y} ${k}`).toBe(n.id);
          byKey.set(k, n.id);
          labelOf.set(k, n.label);
        });
      }
      keysByYear.set(y, labelOf);
    }

    // The same key names the same quantity in every year: a key seen in more than
    // one year carries one label, and a label carries one key.
    const labelForKey = new Map<string, string>();
    const keyForLabel = new Map<string, string>();
    for (const [y, labelOf] of keysByYear) {
      for (const [k, label] of labelOf) {
        expect(labelForKey.get(k) ?? label, `${y}: key ${k}`).toBe(label);
        expect(keyForLabel.get(label) ?? k, `${y}: label ${label}`).toBe(k);
        labelForKey.set(k, label);
        keyForLabel.set(label, k);
      }
    }

    // The keys each year's box draws, by hand. 2030-33 add the gap and the phase-in
    // terms; 2034 is the formula alone.
    const formulaAlone = [
      'base_today', 'billed_rate', 'cap', 'cap_per_pupil', 'difference', 'english_weighted', 'equalized_rate', 'excess',
      'extra_part_billed', 'extra_part_equalized', 'formula_payment', 'payment', 'poverty_weighted', 'prek_weighted',
      'price_ratio', 'statewide_part_billed', 'statewide_rate', 'supplemental', 'supplemental_per_pupil',
      'supplemental_yield', 'weighted_membership',
    ];
    const phaseIn = ['fy2025_spending', 'fy2025_spending_today', 'gap', 'phase_in_amount', 'rate_gap', 'rate_phase_in'];
    const expected = (names: string[]): string[] => names.map((n) => `compare.${n}`).sort();
    for (const y of [2030, 2031, 2032, 2033] as const) {
      expect([...(keysByYear.get(y)?.keys() ?? [])].sort(), String(y)).toEqual(expected([...formulaAlone, ...phaseIn]));
    }
    expect([...(keysByYear.get(2034)?.keys() ?? [])].sort(), '2034').toEqual(expected(formulaAlone));
  });

  it('credits the price series it was given', () => {
    // The SYNTHETIC example series reads as an example, never as BEA data.
    const example = build().result.priceRatio;
    expect(example.explanation).toContain('SYNTHETIC example series. Not BEA data. FY2025 to FY2026 (through 2026Q3)');
    expect(example.explanation).not.toContain('Bureau of Economic Analysis');
    // The real warehouse record credits BEA.
    const real = build({ series: realSeries() }).result.priceRatio;
    expect(real.explanation).toContain(
      'U.S. Bureau of Economic Analysis, NIPA Table 1.1.9 line 26, FY2025 to FY2026 (through 2026Q3)',
    );
    expect(real.explanation).not.toContain('SYNTHETIC');
  });
});
