/**
 * Snapshot of the engine's membership and rate chain, written from the code as it stood before
 * published parts became part-by-part. Later tasks must keep every block green except `rate chain`
 * and `excess spending live`, which Task 3 re-pins for State rounding (both run the threshold,
 * CLA over SA and the equalized rate, which now round as the State does).
 */

import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { describe, expect, it } from 'vitest';

import {
  combineMembership,
  computeWeightedMembership,
  createContext,
  perWeightedPupil,
  tagOf,
  townRate,
  type CalcNode,
  type EngineContext,
  type MembershipInput,
  type MembershipResult,
  type PublishedWeights,
} from './index.ts';
import { input } from './node.ts';
import { loadParameterFile } from './parameters/index.ts';

function spendingNode(ctx: EngineContext, value: number): CalcNode {
  return input(ctx, 'Education spending', value, 'usd', { source: 'test fixture' });
}

const FY2026_FILE = join(dirname(fileURLToPath(import.meta.url)), '..', 'parameters', 'fy2026.yaml');
const SOURCE = 'AOE FY2026 weighting file';

const newCtx = (): EngineContext => createContext(loadParameterFile(FY2026_FILE));

/** Every tagged node reachable from `root`, by key (a repeated key gets #2, #3). */
function keyedValues(ctx: EngineContext, root: CalcNode): Record<string, number | null> {
  const out: Record<string, number | null> = {};
  const seen = new Set<CalcNode>();
  const counts = new Map<string, number>();
  const go = (n: CalcNode) => {
    if (seen.has(n)) return;
    seen.add(n);
    const t = tagOf(ctx, n);
    if (t) {
      const c = (counts.get(t.key) ?? 0) + 1;
      counts.set(t.key, c);
      out[c === 1 ? t.key : `${t.key}#${c}`] = n.value;
    }
    n.inputs.forEach(go);
  };
  go(root);
  return out;
}

const PUBLISHED: PublishedWeights = {
  grade: { prekindergarten: -86.87, grades_6_through_8: 110.35, grades_9_through_12: 163.01 },
  poverty: 640.98,
  english_learner: 114.54,
  sparsity: 0,
  small_school: 0,
  ltwadm: 2417.47,
  source: SOURCE,
};

const MILTON: MembershipInput = {
  entity: 'town/milton',
  adm_years: [],
  long_term: {
    bands: { prekindergarten: 160.87, kindergarten_through_5: 590.09, grades_6_through_8: 306.52, grades_9_through_12: 417.98 },
    source: SOURCE,
    includes_state_placed: true,
  },
  state_placed_fte: null,
  poverty_185_fpl: 622.31,
  english_learners: 46,
  persons_per_square_mile: 207.9,
  small_schools: [],
  source: 'test fixture',
};

const MILTON_YEARLY: MembershipInput = {
  ...MILTON,
  adm_years: [
    { fiscal_year: 2025, prekindergarten: 165, kindergarten_through_5: 593.45, grades_6_through_8: 305.22, grades_9_through_12: 405.66 },
    { fiscal_year: 2026, prekindergarten: 157.3, kindergarten_through_5: 581.69, grades_6_through_8: 304.56, grades_9_through_12: 407.67 },
  ],
  state_placed_fte: 0,
};
const { long_term: _lt, ...MILTON_YEARLY_BASE } = MILTON_YEARLY;

const ALBURGH: MembershipInput = {
  entity: 'town/alburgh',
  adm_years: [],
  long_term: {
    bands: { prekindergarten: 22.28, kindergarten_through_5: 109.85, grades_6_through_8: 59.21, grades_9_through_12: 89.55 },
    source: SOURCE,
    includes_state_placed: true,
  },
  published_weights: {
    grade: { prekindergarten: -12.03, grades_6_through_8: 21.31, grades_9_through_12: 34.93 },
    poverty: 182.67,
    english_learner: 0,
    sparsity: 33.71,
    small_school: 11.69,
    ltwadm: 553.17,
    source: SOURCE,
  },
  state_placed_fte: null,
  poverty_185_fpl: 177.35,
  english_learners: 0,
  persons_per_square_mile: null,
  small_schools: [],
  source: 'test fixture',
};

const withPublished = (m: MembershipInput): MembershipInput => ({ ...m, published_weights: PUBLISHED });

function snap(ctx: EngineContext, m: MembershipResult) {
  return {
    total: m.total.value,
    keyed: keyedValues(ctx, m.total),
    fromLongTermCounts: m.fromLongTermCounts ?? null,
    fromPublishedWeights: m.fromPublishedWeights ?? null,
  };
}

function run(input: MembershipInput) {
  const ctx = newCtx();
  return snap(ctx, computeWeightedMembership(ctx, input));
}

describe('state parts snapshot: membership', () => {
  it('yearly counts', () => {
    expect(run(MILTON_YEARLY_BASE as MembershipInput)).toMatchInlineSnapshot(`
      {
        "fromLongTermCounts": null,
        "fromPublishedWeights": null,
        "keyed": {
          "sparse.before_floor": 2397.13305,
          "sparse.rule_floor": 0,
          "sparse.weight": 0,
          "sparse.weighted_total": 2397.13305,
          "students.adm_average.g68.earlier": 305.22,
          "students.adm_average.g68.later": 304.56,
          "students.adm_average.g912.earlier": 405.66,
          "students.adm_average.g912.later": 407.67,
          "students.adm_average.k5.earlier": 593.45,
          "students.adm_average.k5.later": 581.69,
          "students.adm_average.prek.earlier": 165,
          "students.adm_average.prek.later": 157.3,
          "students.band.g68": 304.89,
          "students.band.g912": 406.665,
          "students.band.k5": 587.57,
          "students.band.prek": 161.15,
          "students.band_mean.g68": 304.89,
          "students.band_mean.g912": 406.665,
          "students.band_mean.k5": 587.57,
          "students.band_mean.prek": 161.15,
          "students.rule_window": 0,
          "students.rule_window#2": 0,
          "students.rule_window#3": 0,
          "students.rule_window#4": 0,
          "students.state_placed": 0,
          "students.total": 1460.275,
          "weights.english": 114.54,
          "weights.english_learners.later": 46,
          "weights.grade.g68": 109.76039999999999,
          "weights.grade.g912": 158.59935000000002,
          "weights.grade.k5": 0,
          "weights.grade.prek": -87.02100000000002,
          "weights.poverty": 640.9793,
          "weights.poverty_185.later": 622.31,
        },
        "total": 2397.13305,
      }
    `);
  });

  it('long-term counts, nothing published', () => {
    expect(run(MILTON)).toMatchInlineSnapshot(`
      {
        "fromLongTermCounts": true,
        "fromPublishedWeights": null,
        "keyed": {
          "sparse.before_floor": 2417.4689,
          "sparse.rule_floor": 0,
          "sparse.weight": 0,
          "sparse.weighted_total": 2417.4689,
          "students.band.g68": 306.52,
          "students.band.g912": 417.98,
          "students.band.k5": 590.09,
          "students.band.prek": 160.87,
          "students.band_mean.g68": 306.52,
          "students.band_mean.g912": 417.98,
          "students.band_mean.k5": 590.09,
          "students.band_mean.prek": 160.87,
          "students.rule_window": 0,
          "students.rule_window#2": 0,
          "students.rule_window#3": 0,
          "students.rule_window#4": 0,
          "students.state_placed": 0,
          "students.total": 1475.46,
          "weights.english": 114.54,
          "weights.english_learners.later": 46,
          "weights.grade.g68": 110.34719999999999,
          "weights.grade.g912": 163.0122,
          "weights.grade.k5": 0,
          "weights.grade.prek": -86.86980000000001,
          "weights.poverty": 640.9793,
          "weights.poverty_185.later": 622.31,
        },
        "total": 2417.4689,
      }
    `);
  });

  it('long-term counts, every part published', () => {
    expect(run(withPublished(MILTON))).toMatchInlineSnapshot(`
      {
        "fromLongTermCounts": true,
        "fromPublishedWeights": true,
        "keyed": {
          "sparse.before_floor": 2417.4700000000003,
          "sparse.rule_floor": 0,
          "sparse.small_school.published": 0,
          "sparse.weight.published": 0,
          "sparse.weighted_total": 2417.4700000000003,
          "students.band.g68": 306.52,
          "students.band.g912": 417.98,
          "students.band.k5": 590.09,
          "students.band.prek": 160.87,
          "students.band_mean.g68": 306.52,
          "students.band_mean.g912": 417.98,
          "students.band_mean.k5": 590.09,
          "students.band_mean.prek": 160.87,
          "students.rule_window": 0,
          "students.rule_window#2": 0,
          "students.rule_window#3": 0,
          "students.rule_window#4": 0,
          "students.state_placed": 0,
          "students.total": 1475.46,
          "weights.english.published": 114.54,
          "weights.grade.g68.published": 110.35,
          "weights.grade.g912.published": 163.01,
          "weights.grade.k5": 0,
          "weights.grade.prek.published": -86.87,
          "weights.poverty.published": 640.98,
        },
        "total": 2417.4700000000003,
      }
    `);
  });

  it('adjusted per-year counts with long-term counts', () => {
    const adjusted: MembershipInput = {
      ...MILTON,
      adm_years: [
        { fiscal_year: 2025, prekindergarten: null, kindergarten_through_5: null, grades_6_through_8: null, grades_9_through_12: null, poverty_185_fpl: 548.25, english_learners: 41.95 },
        { fiscal_year: 2026, prekindergarten: null, kindergarten_through_5: null, grades_6_through_8: null, grades_9_through_12: null, poverty_185_fpl: 622.31, english_learners: 46 },
      ],
      poverty_185_fpl: null,
      english_learners: null,
    };
    expect(run(adjusted)).toMatchInlineSnapshot(`
      {
        "fromLongTermCounts": true,
        "fromPublishedWeights": null,
        "keyed": {
          "sparse.before_floor": 2374.28575,
          "sparse.rule_floor": 0,
          "sparse.weight": 0,
          "sparse.weighted_total": 2374.28575,
          "students.band.g68": 306.52,
          "students.band.g912": 417.98,
          "students.band.k5": 590.09,
          "students.band.prek": 160.87,
          "students.band_mean.g68": 306.52,
          "students.band_mean.g912": 417.98,
          "students.band_mean.k5": 590.09,
          "students.band_mean.prek": 160.87,
          "students.rule_window": 0,
          "students.rule_window#2": 0,
          "students.rule_window#3": 0,
          "students.rule_window#4": 0,
          "students.state_placed": 0,
          "students.total": 1475.46,
          "weights.english": 109.49775000000001,
          "weights.english_count": 43.975,
          "weights.english_learners.earlier": 41.95,
          "weights.english_learners.later": 46,
          "weights.grade.g68": 110.34719999999999,
          "weights.grade.g912": 163.0122,
          "weights.grade.k5": 0,
          "weights.grade.prek": -86.86980000000001,
          "weights.poverty": 602.8384,
          "weights.poverty_185.earlier": 548.25,
          "weights.poverty_185.later": 622.31,
          "weights.poverty_count": 585.28,
        },
        "total": 2374.28575,
      }
    `);
  });

  it('density 40 with Hill School at 80, long-term counts', () => {
    expect(
      run({
        ...MILTON,
        persons_per_square_mile: 40,
        small_schools: [{ name: 'Hill School', average_two_year_enrollment: 80 }],
      }),
    ).toMatchInlineSnapshot(`
      {
        "fromLongTermCounts": true,
        "fromPublishedWeights": null,
        "keyed": {
          "sparse.before_floor": 2611.3241,
          "sparse.rule_floor": 0,
          "sparse.small_school.enrollment": 80,
          "sparse.small_school.weight": 16.8,
          "sparse.weight": 177.05519999999999,
          "sparse.weighted_total": 2611.3241,
          "students.band.g68": 306.52,
          "students.band.g912": 417.98,
          "students.band.k5": 590.09,
          "students.band.prek": 160.87,
          "students.band_mean.g68": 306.52,
          "students.band_mean.g912": 417.98,
          "students.band_mean.k5": 590.09,
          "students.band_mean.prek": 160.87,
          "students.rule_window": 0,
          "students.rule_window#2": 0,
          "students.rule_window#3": 0,
          "students.rule_window#4": 0,
          "students.state_placed": 0,
          "students.total": 1475.46,
          "weights.english": 114.54,
          "weights.english_learners.later": 46,
          "weights.grade.g68": 110.34719999999999,
          "weights.grade.g912": 163.0122,
          "weights.grade.k5": 0,
          "weights.grade.prek": -86.86980000000001,
          "weights.poverty": 640.9793,
          "weights.poverty_185.later": 622.31,
        },
        "total": 2611.3241,
      }
    `);
  });

  it('a pool of two fully published members', () => {
    const ctx = newCtx();
    const pool = combineMembership(ctx, [withPublished(MILTON), ALBURGH], {
      entity: 'pool',
      persons_per_square_mile: 40,
      small_schools: [],
    });
    expect(snap(ctx, pool)).toMatchInlineSnapshot(`
      {
        "fromLongTermCounts": true,
        "fromPublishedWeights": null,
        "keyed": {
          "sparse.before_floor": 3147.6903,
          "sparse.rule_floor": 0,
          "sparse.small_school.carried": 11.69,
          "sparse.weight": 210.762,
          "sparse.weighted_total": 3147.6903,
          "students.band.g68": 365.73,
          "students.band.g912": 507.53,
          "students.band.k5": 699.94,
          "students.band.prek": 183.15,
          "students.band_mean.g68": 365.73,
          "students.band_mean.g912": 507.53,
          "students.band_mean.k5": 699.94,
          "students.band_mean.prek": 183.15,
          "students.rule_window": 0,
          "students.rule_window#2": 0,
          "students.rule_window#3": 0,
          "students.rule_window#4": 0,
          "students.state_placed": 0,
          "students.total": 1756.3500000000001,
          "weights.english": 114.54,
          "weights.english_learners.later": 46,
          "weights.grade.g68": 131.6628,
          "weights.grade.g912": 197.9367,
          "weights.grade.k5": 0,
          "weights.grade.prek": -98.90100000000001,
          "weights.poverty": 823.6498,
          "weights.poverty_185.later": 799.66,
        },
        "total": 3147.6903,
      }
    `);
  });
});

describe('state parts snapshot: published parts that move the total', () => {
  // Milton's published amounts, with sparsity and small school non-zero.
  const SPARSE: PublishedWeights = { ...PUBLISHED, sparsity: 30, small_school: 12 };
  const PARTS_SUM = -86.87 + 110.35 + 163.01 + 640.98 + 114.54;

  it('published sparsity and small school flow into the total at density 40', () => {
    const r = run({ ...MILTON, published_weights: SPARSE, persons_per_square_mile: 40 });
    expect(r.fromPublishedWeights).toBe(true);
    // long-term membership 1475.46 + grade/poverty/EL amounts + 30 + 12, by hand
    expect(r.total).toBeCloseTo(1475.46 + PARTS_SUM + 30 + 12, 6);
    expect(r).toMatchInlineSnapshot(`
      {
        "fromLongTermCounts": true,
        "fromPublishedWeights": true,
        "keyed": {
          "sparse.before_floor": 2459.4700000000003,
          "sparse.rule_floor": 0,
          "sparse.small_school.published": 12,
          "sparse.weight.published": 30,
          "sparse.weighted_total": 2459.4700000000003,
          "students.band.g68": 306.52,
          "students.band.g912": 417.98,
          "students.band.k5": 590.09,
          "students.band.prek": 160.87,
          "students.band_mean.g68": 306.52,
          "students.band_mean.g912": 417.98,
          "students.band_mean.k5": 590.09,
          "students.band_mean.prek": 160.87,
          "students.rule_window": 0,
          "students.rule_window#2": 0,
          "students.rule_window#3": 0,
          "students.rule_window#4": 0,
          "students.state_placed": 0,
          "students.total": 1475.46,
          "weights.english.published": 114.54,
          "weights.grade.g68.published": 110.35,
          "weights.grade.g912.published": 163.01,
          "weights.grade.k5": 0,
          "weights.grade.prek.published": -86.87,
          "weights.poverty.published": 640.98,
        },
        "total": 2459.4700000000003,
      }
    `);
  });

  it('published sparsity and small school flow into the total at density 80, with a named school ignored', () => {
    const r = run({
      ...MILTON,
      published_weights: SPARSE,
      persons_per_square_mile: 80,
      small_schools: [{ name: 'Hill School', average_two_year_enrollment: 80 }],
    });
    expect(r.fromPublishedWeights).toBe(true);
    expect(r.total).toBeCloseTo(1475.46 + PARTS_SUM + 30 + 12, 6);
    expect(r).toMatchInlineSnapshot(`
      {
        "fromLongTermCounts": true,
        "fromPublishedWeights": true,
        "keyed": {
          "sparse.before_floor": 2459.4700000000003,
          "sparse.rule_floor": 0,
          "sparse.small_school.published": 12,
          "sparse.weight.published": 30,
          "sparse.weighted_total": 2459.4700000000003,
          "students.band.g68": 306.52,
          "students.band.g912": 417.98,
          "students.band.k5": 590.09,
          "students.band.prek": 160.87,
          "students.band_mean.g68": 306.52,
          "students.band_mean.g912": 417.98,
          "students.band_mean.k5": 590.09,
          "students.band_mean.prek": 160.87,
          "students.rule_window": 0,
          "students.rule_window#2": 0,
          "students.rule_window#3": 0,
          "students.rule_window#4": 0,
          "students.state_placed": 0,
          "students.total": 1475.46,
          "weights.english.published": 114.54,
          "weights.grade.g68.published": 110.35,
          "weights.grade.g912.published": 163.01,
          "weights.grade.k5": 0,
          "weights.grade.prek.published": -86.87,
          "weights.poverty.published": 640.98,
        },
        "total": 2459.4700000000003,
      }
    `);
  });

  it('a published ltwadm 5 above the sum of the parts is reference only', () => {
    const r = run({ ...MILTON, published_weights: { ...SPARSE, ltwadm: 2417.47 + 5 } });
    expect(r.total).toBeCloseTo(1475.46 + PARTS_SUM + 30 + 12, 6);
    expect(r).toMatchInlineSnapshot(`
      {
        "fromLongTermCounts": true,
        "fromPublishedWeights": true,
        "keyed": {
          "sparse.before_floor": 2459.4700000000003,
          "sparse.rule_floor": 0,
          "sparse.small_school.published": 12,
          "sparse.weight.published": 30,
          "sparse.weighted_total": 2459.4700000000003,
          "students.band.g68": 306.52,
          "students.band.g912": 417.98,
          "students.band.k5": 590.09,
          "students.band.prek": 160.87,
          "students.band_mean.g68": 306.52,
          "students.band_mean.g912": 417.98,
          "students.band_mean.k5": 590.09,
          "students.band_mean.prek": 160.87,
          "students.rule_window": 0,
          "students.rule_window#2": 0,
          "students.rule_window#3": 0,
          "students.rule_window#4": 0,
          "students.state_placed": 0,
          "students.total": 1475.46,
          "weights.english.published": 114.54,
          "weights.grade.g68.published": 110.35,
          "weights.grade.g912.published": 163.01,
          "weights.grade.k5": 0,
          "weights.grade.prek.published": -86.87,
          "weights.poverty.published": 640.98,
        },
        "total": 2459.4700000000003,
      }
    `);
  });
});

describe('state parts snapshot: excess spending live', () => {
  it('spending above the threshold adds excess to the rate', () => {
    const ctx = newCtx();
    const m = computeWeightedMembership(ctx, withPublished(MILTON));
    const perPupil = perWeightedPupil(ctx, spendingNode(ctx, 40_000_000), m.total);
    const rate = townRate(
      ctx,
      perPupil,
      { town: 'town/milton', cla: 0.8848, cla_source: 'test fixture' },
      13_497,
      {},
      { fy2025RateDecrease: 0.07, source: 'test fixture' },
    );
    const k = keyedValues(ctx, rate.billedRate);
    // by hand: per pupil 40,000,000 / 2417.47 less the 15926 threshold (13,497 x 1.18 = 15,926.46,
    // rounded to a whole dollar as the State does)
    expect(k['state.excess']).toBeCloseTo(40_000_000 / 2417.47 - 15926, 6);
    expect(k['state.excess']).toBeGreaterThan(0);
    expect(k).toMatchInlineSnapshot(`
      {
        "result.billed": 1.5701668302257115,
        "sparse.before_floor": 2417.4700000000003,
        "sparse.rule_floor": 0,
        "sparse.small_school.published": 0,
        "sparse.weight.published": 0,
        "sparse.weighted_total": 2417.4700000000003,
        "spend.cla": 0.8848,
        "spend.cla_ratio": 1.2228,
        "spend.per_pupil": 16546.22394486798,
        "state.act84_after": 1.9200000000000002,
        "state.act84_decrease": 0.077,
        "state.act84_floor": 1.9200000000000002,
        "state.act84_input": 0.07,
        "state.act84_phased": 0.05600000000000001,
        "state.adjustment": 1.997027441802694,
        "state.average": 13497,
        "state.equalized": 1.997,
        "state.excess": 620.2239448679793,
        "state.plus_excess": 17166.44788973596,
        "state.threshold": 15926,
        "state.vs_yield": 1.997027441802694,
        "students.band.g68": 306.52,
        "students.band.g912": 417.98,
        "students.band.k5": 590.09,
        "students.band.prek": 160.87,
        "students.band_mean.g68": 306.52,
        "students.band_mean.g912": 417.98,
        "students.band_mean.k5": 590.09,
        "students.band_mean.prek": 160.87,
        "students.rule_window": 0,
        "students.rule_window#2": 0,
        "students.rule_window#3": 0,
        "students.rule_window#4": 0,
        "students.state_placed": 0,
        "students.total": 1475.46,
        "weights.english.published": 114.54,
        "weights.grade.g68.published": 110.35,
        "weights.grade.g912.published": 163.01,
        "weights.grade.k5": 0,
        "weights.grade.prek.published": -86.87,
        "weights.poverty.published": 640.98,
      }
    `);
  });
});

describe('state parts snapshot: rate chain', () => {
  it('rate chain', () => {
    const ctx = newCtx();
    const m = computeWeightedMembership(ctx, withPublished(MILTON));
    const perPupil = perWeightedPupil(ctx, spendingNode(ctx, 33_266_933), m.total);
    const rate = townRate(
      ctx,
      perPupil,
      { town: 'town/milton', cla: 0.8848, cla_source: 'test fixture' },
      13_497,
      {},
      { fy2025RateDecrease: 0.07, source: 'test fixture' },
    );
    expect(keyedValues(ctx, rate.billedRate)).toMatchInlineSnapshot(`
      {
        "result.billed": 1.2462381419692508,
        "sparse.before_floor": 2417.4700000000003,
        "sparse.rule_floor": 0,
        "sparse.small_school.published": 0,
        "sparse.weight.published": 0,
        "sparse.weighted_total": 2417.4700000000003,
        "spend.cla": 0.8848,
        "spend.cla_ratio": 1.2228,
        "spend.per_pupil": 13761.053084422969,
        "state.act84_after": 1.5239,
        "state.act84_decrease": 0.077,
        "state.act84_floor": 1.5239,
        "state.act84_input": 0.07,
        "state.act84_phased": 0.05600000000000001,
        "state.adjustment": 1.600867040998484,
        "state.average": 13497,
        "state.equalized": 1.6009,
        "state.excess": 0,
        "state.plus_excess": 13761.053084422969,
        "state.threshold": 15926,
        "state.vs_yield": 1.600867040998484,
        "students.band.g68": 306.52,
        "students.band.g912": 417.98,
        "students.band.k5": 590.09,
        "students.band.prek": 160.87,
        "students.band_mean.g68": 306.52,
        "students.band_mean.g912": 417.98,
        "students.band_mean.k5": 590.09,
        "students.band_mean.prek": 160.87,
        "students.rule_window": 0,
        "students.rule_window#2": 0,
        "students.rule_window#3": 0,
        "students.rule_window#4": 0,
        "students.state_placed": 0,
        "students.total": 1475.46,
        "weights.english.published": 114.54,
        "weights.grade.g68.published": 110.35,
        "weights.grade.g912.published": 163.01,
        "weights.grade.k5": 0,
        "weights.grade.prek.published": -86.87,
        "weights.poverty.published": 640.98,
      }
    `);
  });
});
