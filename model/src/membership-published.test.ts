/**
 * The published weighted amounts input (plan 2026-12-19-combiner-rate-today, P2, Q42/Q44): a
 * member fed AOE's own FY2026 weighted amounts takes them as published, so its weighted
 * membership is AOE's LTWADM, with no density and no named school. A pool of such members carries
 * their small-school amounts only where the pooled density is at or under the ceiling.
 */

import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { describe, expect, it } from 'vitest';

import {
  combineMembership,
  computeWeightedMembership,
  createContext,
  fullyPublished,
  tagOf,
  type CalcNode,
  type EngineContext,
  type LongTermBands,
  type MembershipInput,
  type PublishedWeights,
} from './index.ts';
import { loadParameterFile } from './parameters/index.ts';
import { syntheticParameters } from './testing/synthetic.ts';

const SOURCE = 'AOE FY2026 weighting file';

function published(
  entity: string,
  bands: LongTermBands,
  amounts: readonly [number, number, number, number, number, number, number],
  ltwadm: number,
  counts: { poverty: number | null; el: number | null } = { poverty: 10, el: 0 },
): MembershipInput {
  const [prek, g68, g912, poverty, english_learner, sparsity, small_school] = amounts;
  const weights: PublishedWeights = {
    grade: { prekindergarten: prek, grades_6_through_8: g68, grades_9_through_12: g912 },
    poverty,
    english_learner,
    sparsity,
    small_school,
    ltwadm,
    source: SOURCE,
  };
  return {
    entity,
    adm_years: [],
    long_term: { bands, source: SOURCE, includes_state_placed: true },
    published_weights: weights,
    state_placed_fte: null,
    poverty_185_fpl: counts.poverty,
    english_learners: counts.el,
    persons_per_square_mile: null,
    small_schools: [],
    source: 'test fixture',
  };
}

// AOE's FY2026 figures for three districts (warehouse/aoe-weighting/fy2026.yaml): long-term bands
// as `districtLongTermCounts` sums them, then grade 6-8, 9-12 and prek amounts, poverty, EL,
// sparsity and small school, and the published LTWADM.
const ALBURGH = published(
  'town/alburgh',
  { prekindergarten: 22.28, kindergarten_through_5: 109.85, grades_6_through_8: 59.21, grades_9_through_12: 89.55 },
  [-12.03, 21.31, 34.93, 182.67, 0, 33.71, 11.69],
  553.17,
  { poverty: 177.35, el: 0 },
);
const CHAMPLAIN_ISLANDS = published(
  'ud/champlain-islands-66',
  { prekindergarten: 40.75, kindergarten_through_5: 152.3, grades_6_through_8: 84.79, grades_9_through_12: 134.27 },
  [-22, 30.53, 52.4, 160.22, 0, 49.45, 16.98],
  699.69,
);
const ADDISON_NORTHWEST = published(
  'ud/addison-northwest-54',
  { prekindergarten: 88.96, kindergarten_through_5: 380.91, grades_6_through_8: 193.04, grades_9_through_12: 245.71 },
  [-48.04, 69.49, 95.89, 322.69, 32.37, 109.04, 35.52],
  1525.58,
);

/** Every node under `root` (root included), depth first. */
function walk(root: CalcNode): CalcNode[] {
  const out: CalcNode[] = [];
  const go = (n: CalcNode) => {
    out.push(n);
    n.inputs.forEach(go);
  };
  go(root);
  return out;
}

const round2 = (n: number | null) => (n === null ? null : Math.round(n * 100) / 100);

function keyed(ctx: ReturnType<typeof createContext>, root: CalcNode, key: string): CalcNode[] {
  return walk(root).filter((n) => tagOf(ctx, n)?.key === key);
}

describe('the published weights input', () => {
  it('Alburgh: AOE amounts give 553.17, its LTWADM', () => {
    const m = computeWeightedMembership(createContext(syntheticParameters()), ALBURGH);
    expect(round2(m.longTermMembership.value)).toBe(280.89);
    expect(round2(m.total.value)).toBe(553.17);
    expect(m.fromPublishedWeights).toBe(true);
    expect(m.fromLongTermCounts).toBe(true);
  });

  it('Champlain Islands gives 699.69 and Addison Northwest 1525.58 from AOE’s amounts, with no density input', () => {
    for (const [input, ltwadm] of [
      [CHAMPLAIN_ISLANDS, 699.69],
      [ADDISON_NORTHWEST, 1525.58],
    ] as const) {
      const ctx = createContext(syntheticParameters());
      const m = computeWeightedMembership(ctx, input);
      expect(round2(m.total.value), input.entity).toBe(ltwadm);
      expect(keyed(ctx, m.total, 'sparse.density'), input.entity).toEqual([]);
      expect(m.total.blockers.filter((b) => b.kind === 'missing_input'), input.entity).toEqual([]);
    }
  });

  it('builds no density node and reads no named school', () => {
    const ctx = createContext(syntheticParameters());
    const withSchool: MembershipInput = {
      ...ALBURGH,
      persons_per_square_mile: 20,
      small_schools: [{ name: 'Hilltop School', average_two_year_enrollment: 50 }],
    };
    const m = computeWeightedMembership(ctx, withSchool);
    const nodes = walk(m.total);
    expect(nodes.filter((n) => tagOf(ctx, n)?.key === 'sparse.density')).toEqual([]);
    expect(nodes.filter((n) => /Hilltop/.test(n.label))).toEqual([]);
    expect(nodes.filter((n) => tagOf(ctx, n)?.key === 'sparse.small_school.weight')).toEqual([]);
    expect(round2(m.total.value)).toBe(553.17);
  });

  it('throws when published_weights comes without long_term', () => {
    const { long_term: _drop, ...rest } = ALBURGH;
    const yearly: MembershipInput = {
      ...rest,
      adm_years: [{ fiscal_year: 2026, prekindergarten: 1, kindergarten_through_5: 1, grades_6_through_8: 1, grades_9_through_12: 1 }],
    };
    expect(() => computeWeightedMembership(createContext(syntheticParameters()), yearly)).toThrow(
      'published_weights needs long_term counts',
    );
  });

  it('tags each published amount with its .published key and the AOE source', () => {
    const ctx = createContext(syntheticParameters());
    const m = computeWeightedMembership(ctx, ALBURGH);
    const expected: Array<[string, string, number]> = [
      ['weights.grade.prek.published', 'extra_weight', -12.03],
      ['weights.grade.g68.published', 'extra_weight', 21.31],
      ['weights.grade.g912.published', 'extra_weight', 34.93],
      ['weights.poverty.published', 'extra_weight', 182.67],
      ['weights.english.published', 'extra_weight', 0],
      ['sparse.weight.published', 'sparse_small', 33.71],
      ['sparse.small_school.published', 'sparse_small', 11.69],
    ];
    for (const [key, step, value] of expected) {
      const nodes = keyed(ctx, m.total, key);
      expect(nodes, key).toHaveLength(1);
      const node = nodes[0] as CalcNode;
      expect(node.op, key).toBe('input');
      expect(node.value, key).toBe(value);
      expect(node.explanation, key).toContain(`Source: ${SOURCE}.`);
      expect(tagOf(ctx, node), key).toEqual({ step, key, slot: null });
    }
    // K-5 stays computed (its weight is 0), and the poverty and EL counts are still shown.
    expect(keyed(ctx, m.total, 'weights.grade.k5')).toHaveLength(1);
    expect(m.povertyCount.value).toBe(177.35);
    expect(m.englishLearnerCount.value).toBe(0);
    // The computed grade, poverty, EL and sparsity amounts are not in the total.
    for (const key of ['weights.grade.prek', 'weights.grade.g68', 'weights.grade.g912', 'weights.poverty', 'weights.english', 'sparse.weight']) {
      expect(keyed(ctx, m.total, key), key).toEqual([]);
    }
  });

  it('a blank count does not block a member whose amounts are published', () => {
    const ctx = createContext(syntheticParameters());
    const m = computeWeightedMembership(ctx, { ...ALBURGH, poverty_185_fpl: null, english_learners: null });
    expect(round2(m.total.value)).toBe(553.17);
  });
});

describe('a pool of members with published weights', () => {
  const parts = (): MembershipInput[] => [ALBURGH, CHAMPLAIN_ISLANDS];
  const carried = 11.69 + 16.98;

  it('a pool of members with published weights carries their small-school amounts at density 40, and 0 with the note at 60', () => {
    const ctx40 = createContext(syntheticParameters());
    const at40 = combineMembership(ctx40, parts(), { entity: 'pool', persons_per_square_mile: 40, small_schools: [] });
    const node40 = keyed(ctx40, at40.total, 'sparse.small_school.carried');
    expect(node40).toHaveLength(1);
    expect(round2(node40[0]!.value)).toBe(round2(carried));
    expect(node40[0]!.explanation).toContain(`Source: ${SOURCE}.`);
    expect(keyed(ctx40, at40.total, 'sparse.small_school.weight')).toEqual([]);

    const ctx60 = createContext(syntheticParameters());
    const at60 = combineMembership(ctx60, parts(), { entity: 'pool', persons_per_square_mile: 60, small_schools: [] });
    const node60 = keyed(ctx60, at60.total, 'sparse.small_school.carried');
    expect(node60).toHaveLength(1);
    expect(node60[0]!.value).toBe(0);
    expect(node60[0]!.notes.join(' ')).toContain(
      'The combined district has more than 55 people per square mile, so its small schools get no extra weight. The law gives that weight only where a district has 55 or fewer.',
    );
    // The pool's other weights are worked out from its summed counts, not carried.
    expect(at40.total.value! - at60.total.value!).toBeCloseTo(carried + (at40.longTermMembership.value ?? 0) * (0.05 - 0.02), 6);
    expect(at40.fromPublishedWeights).toBeUndefined();
  });

  it('the note on a pool above the ceiling gives the ceiling the parameter holds, not 55', () => {
    const base = syntheticParameters();
    const ceiling = base.parameters.get('weights.small_school.density_ceiling')!;
    const parameters = new Map(base.parameters).set('weights.small_school.density_ceiling', { ...ceiling, value: 60 });
    const ctx = createContext({ ...base, parameters });
    const pool = combineMembership(ctx, parts(), { entity: 'pool', persons_per_square_mile: 65, small_schools: [] });
    const node = keyed(ctx, pool.total, 'sparse.small_school.carried')[0]!;
    expect(node.value).toBe(0);
    const note = node.notes.join(' ');
    expect(note).toContain('The combined district has more than 60 people per square mile, so its small schools get no extra weight.');
    expect(note).toContain('only where a district has 60 or fewer.');
    expect(note).not.toContain('55');
  });

  it('a pool with density blank leaves small schools blank, as today', () => {
    const ctx = createContext(syntheticParameters());
    const pool = combineMembership(ctx, parts(), { entity: 'pool', persons_per_square_mile: null, small_schools: [] });
    expect(keyed(ctx, pool.total, 'sparse.small_school.carried')).toEqual([]);
    const blank = keyed(ctx, pool.total, 'sparse.small_school.weight');
    expect(blank).toHaveLength(1);
    expect(blank[0]!.value).toBeNull();
    expect(pool.total.value).toBeNull();
  });

  it('the note on a pool with density blank gives the ceiling the parameter holds', () => {
    const base = syntheticParameters();
    const ceiling = base.parameters.get('weights.small_school.density_ceiling')!;
    const ctx = createContext({ ...base, parameters: new Map(base.parameters).set('weights.small_school.density_ceiling', { ...ceiling, value: 60 }) });
    const pool = combineMembership(ctx, parts(), { entity: 'pool', persons_per_square_mile: null, small_schools: [] });
    const note = keyed(ctx, pool.total, 'sparse.small_school.weight')[0]!.notes.join(' ');
    expect(note).toContain('only where the district has 60 or fewer persons per square mile');
    expect(note).not.toContain('55');
  });

  it('a pool where one member lacks published weights carries nothing', () => {
    const { published_weights: _drop, ...plain } = CHAMPLAIN_ISLANDS;
    const ctx = createContext(syntheticParameters());
    const pool = combineMembership(ctx, [ALBURGH, { ...plain, small_schools: [] }], {
      entity: 'pool',
      persons_per_square_mile: 40,
      small_schools: [{ name: 'Hilltop School', average_two_year_enrollment: 50 }],
    });
    expect(keyed(ctx, pool.total, 'sparse.small_school.carried')).toEqual([]);
    // The named school is weighted, as before.
    expect(walk(pool.total).filter((n) => n.label === 'Additional weighting for the small school Hilltop School')).toHaveLength(1);
  });

  it('the pool sums the members’ poverty and EL counts', () => {
    const ctx = createContext(syntheticParameters());
    const pool = combineMembership(ctx, parts(), { entity: 'pool', persons_per_square_mile: 40, small_schools: [] });
    expect(round2(pool.povertyCount.value)).toBe(187.35);
    expect(pool.englishLearnerCount.value).toBe(0);
  });
});

// Each published part may be null and is then worked out from the counts. FY2026 parameters and
// the Milton fixture of `state-parts-snapshot.test.ts` (AOE's FY2026 figures for Milton).
const FY2026_FILE = join(dirname(fileURLToPath(import.meta.url)), '..', 'parameters', 'fy2026.yaml');
const fy2026 = (): EngineContext => createContext(loadParameterFile(FY2026_FILE));

const MILTON_WEIGHTS: PublishedWeights = {
  grade: { prekindergarten: -86.87, grades_6_through_8: 110.35, grades_9_through_12: 163.01 },
  poverty: 640.98,
  english_learner: 114.54,
  sparsity: 0,
  small_school: 0,
  ltwadm: 2417.47,
  source: SOURCE,
};

const NOTHING_PUBLISHED: PublishedWeights = {
  grade: { prekindergarten: null, grades_6_through_8: null, grades_9_through_12: null },
  poverty: null,
  english_learner: null,
  sparsity: null,
  small_school: null,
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

/** Milton with each year's counts and no long-term counts (the yearly boxes). */
const { long_term: _milton_lt, ...MILTON_YEARLY_REST } = MILTON;
const MILTON_YEARLY: MembershipInput = {
  ...MILTON_YEARLY_REST,
  adm_years: [
    { fiscal_year: 2025, prekindergarten: 165, kindergarten_through_5: 593.45, grades_6_through_8: 305.22, grades_9_through_12: 405.66 },
    { fiscal_year: 2026, prekindergarten: 157.3, kindergarten_through_5: 581.69, grades_6_through_8: 304.56, grades_9_through_12: 407.67 },
  ],
  state_placed_fte: 0,
};

/** Milton's long-term counts with adjusted poverty and EL counts for each year. */
const MILTON_ADJUSTED: MembershipInput = {
  ...MILTON,
  adm_years: [
    { fiscal_year: 2025, prekindergarten: null, kindergarten_through_5: null, grades_6_through_8: null, grades_9_through_12: null, poverty_185_fpl: 548.25, english_learners: 41.95 },
    { fiscal_year: 2026, prekindergarten: null, kindergarten_through_5: null, grades_6_through_8: null, grades_9_through_12: null, poverty_185_fpl: 622.31, english_learners: 46 },
  ],
  poverty_185_fpl: null,
  english_learners: null,
};

const withWeights = (m: MembershipInput, w: PublishedWeights): MembershipInput => ({ ...m, published_weights: w });

describe('published parts, each optional', () => {
  it('a null poverty part is worked out from the count; the rest stay published', () => {
    const ctx = fy2026();
    const m = computeWeightedMembership(ctx, withWeights(MILTON, { ...MILTON_WEIGHTS, poverty: null }));
    expect(m.total.value).toBeCloseTo(2417.4693, 6);
    const poverty = keyed(ctx, m.total, 'weights.poverty');
    expect(poverty).toHaveLength(1);
    expect(poverty[0]!.value).toBeCloseTo(640.9793, 6);
    expect(keyed(ctx, m.total, 'weights.poverty.published')).toEqual([]);
    expect(keyed(ctx, m.total, 'weights.english.published')).toHaveLength(1);
    expect(m.fromPublishedWeights).toBeUndefined();
  });

  it('a null English learner part with a count of 40', () => {
    const ctx = fy2026();
    const m = computeWeightedMembership(ctx, withWeights({ ...MILTON, english_learners: 40 }, { ...MILTON_WEIGHTS, english_learner: null }));
    expect(m.total.value).toBeCloseTo(2402.53, 6);
    expect(keyed(ctx, m.total, 'weights.english')).toHaveLength(1);
    expect(keyed(ctx, m.total, 'weights.english.published')).toEqual([]);
  });

  it('grade and sparsity null with yearly counts and no long_term; poverty, EL and small school published', () => {
    const ctx = fy2026();
    const weights: PublishedWeights = {
      ...MILTON_WEIGHTS,
      grade: { prekindergarten: null, grades_6_through_8: null, grades_9_through_12: null },
      sparsity: null,
    };
    const m = computeWeightedMembership(ctx, withWeights(MILTON_YEARLY, weights));
    expect(m.total.value).toBeCloseTo(2397.13375, 6);
    expect(m.fromLongTermCounts).toBeUndefined();
    expect(m.fromPublishedWeights).toBeUndefined();
    expect(keyed(ctx, m.total, 'weights.poverty.published')).toHaveLength(1);
    expect(keyed(ctx, m.total, 'weights.english.published')).toHaveLength(1);
    expect(keyed(ctx, m.total, 'sparse.small_school.published')).toHaveLength(1);
    expect(keyed(ctx, m.total, 'sparse.weight')).toHaveLength(1);
  });

  it('sparsity published and small school null: Hill School at 80, density 40', () => {
    const ctx = fy2026();
    const m = computeWeightedMembership(
      ctx,
      withWeights(
        { ...MILTON, persons_per_square_mile: 40, small_schools: [{ name: 'Hill School', average_two_year_enrollment: 80 }] },
        { ...MILTON_WEIGHTS, small_school: null },
      ),
    );
    expect(m.total.value).toBeCloseTo(2434.27, 6);
    // The small-school weight reads the density, so its box is built even with sparsity published.
    const density = [...ctx.tags.values()].filter((t) => t.key === 'sparse.density');
    expect(density).toEqual([{ step: 'sparse_small', key: 'sparse.density', slot: 'density' }]);
    expect(keyed(ctx, m.total, 'sparse.weight.published')).toHaveLength(1);
    const school = keyed(ctx, m.total, 'sparse.small_school.weight');
    expect(school).toHaveLength(1);
    expect(school[0]!.value).toBeCloseTo(16.8, 6);
  });

  it('adjusted counts with poverty and EL null, the rest published', () => {
    const ctx = fy2026();
    const m = computeWeightedMembership(
      ctx,
      withWeights(MILTON_ADJUSTED, { ...MILTON_WEIGHTS, poverty: null, english_learner: null }),
    );
    expect(m.total.value).toBeCloseTo(2374.28615, 6);
  });

  it('every part null gives the long-term computed total', () => {
    const ctx = fy2026();
    const m = computeWeightedMembership(ctx, withWeights(MILTON, NOTHING_PUBLISHED));
    expect(m.total.value).toBeCloseTo(2417.4689, 6);
    expect(m.fromPublishedWeights).toBeUndefined();
    expect(walk(m.total).filter((n) => /\.published$/.test(tagOf(ctx, n)?.key ?? ''))).toEqual([]);
  });

  it('throws on a published grade amount without long_term', () => {
    const weights: PublishedWeights = {
      ...NOTHING_PUBLISHED,
      grade: { prekindergarten: -86.87, grades_6_through_8: null, grades_9_through_12: null },
    };
    expect(() => computeWeightedMembership(fy2026(), withWeights(MILTON_YEARLY, weights))).toThrow(
      'published_weights needs long_term counts',
    );
  });

  it('throws on a published sparsity amount without long_term', () => {
    expect(() =>
      computeWeightedMembership(fy2026(), withWeights(MILTON_YEARLY, { ...NOTHING_PUBLISHED, sparsity: 0 })),
    ).toThrow('published_weights needs long_term counts');
  });

  it('throws on per-year counts with a published poverty amount', () => {
    expect(() =>
      computeWeightedMembership(fy2026(), withWeights(MILTON_ADJUSTED, { ...NOTHING_PUBLISHED, poverty: 640.98 })),
    ).toThrow('published poverty and English learner amounts cannot be used with per-year counts');
  });

  it('throws on per-year counts with a published English learner amount', () => {
    expect(() =>
      computeWeightedMembership(fy2026(), withWeights(MILTON_ADJUSTED, { ...NOTHING_PUBLISHED, english_learner: 114.54 })),
    ).toThrow('published poverty and English learner amounts cannot be used with per-year counts');
  });

  it('fullyPublished', () => {
    expect(fullyPublished(MILTON_WEIGHTS)).toBe(true);
    expect(fullyPublished({ ...MILTON_WEIGHTS, poverty: null })).toBe(false);
    expect(fullyPublished(null)).toBe(false);
    expect(fullyPublished(undefined)).toBe(false);
  });

  const ONE_PART_NULL: ReadonlyArray<readonly [string, PublishedWeights]> = [
    ['grade.prekindergarten', { ...MILTON_WEIGHTS, grade: { ...MILTON_WEIGHTS.grade, prekindergarten: null } }],
    ['grade.grades_6_through_8', { ...MILTON_WEIGHTS, grade: { ...MILTON_WEIGHTS.grade, grades_6_through_8: null } }],
    ['grade.grades_9_through_12', { ...MILTON_WEIGHTS, grade: { ...MILTON_WEIGHTS.grade, grades_9_through_12: null } }],
    ['poverty', { ...MILTON_WEIGHTS, poverty: null }],
    ['english_learner', { ...MILTON_WEIGHTS, english_learner: null }],
    ['sparsity', { ...MILTON_WEIGHTS, sparsity: null }],
    ['small_school', { ...MILTON_WEIGHTS, small_school: null }],
  ];
  it.each(ONE_PART_NULL)('fullyPublished is false with only %s null', (_part, weights) => {
    expect(fullyPublished(weights)).toBe(false);
  });

  // One part null, the rest published (Milton, FY2026, long-term counts). The published parts sum
  // to 1475.46 - 86.87 + 110.35 + 163.01 + 640.98 + 114.54 + 0 + 0 = 2417.47; the null part is
  // replaced by its computed amount, not by 0.
  it('a null sparsity part alone is worked out from the density (40: 0.12 of long-term membership)', () => {
    const ctx = fy2026();
    const m = computeWeightedMembership(ctx, withWeights({ ...MILTON, persons_per_square_mile: 40 }, { ...MILTON_WEIGHTS, sparsity: null }));
    // 1475.46 x 0.12 = 177.0552; 2417.47 + 177.0552
    expect(m.total.value).toBeCloseTo(2594.5252, 6);
    const sparse = keyed(ctx, m.total, 'sparse.weight');
    expect(sparse).toHaveLength(1);
    expect(sparse[0]!.value).toBeCloseTo(177.0552, 6);
    expect(keyed(ctx, m.total, 'sparse.weight.published')).toEqual([]);
    expect(m.fromPublishedWeights).toBeUndefined();
  });

  // Each band's computed amount: 160.87 x -0.54 = -86.8698, 306.52 x 0.36 = 110.3472,
  // 417.98 x 0.39 = 163.0122 (published -86.87, 110.35, 163.01), so the totals are 2417.47
  // +0.0002, -0.0028 and +0.0022.
  const ONE_GRADE_NULL: ReadonlyArray<readonly [keyof PublishedWeights['grade'], string, number, number]> = [
    ['prekindergarten', 'prek', -86.8698, 2417.4702],
    ['grades_6_through_8', 'g68', 110.3472, 2417.4672],
    ['grades_9_through_12', 'g912', 163.0122, 2417.4722],
  ];
  it.each(ONE_GRADE_NULL)('a null %s amount alone is worked out from its band', (part, short, amount, total) => {
    const ctx = fy2026();
    const m = computeWeightedMembership(ctx, withWeights(MILTON, { ...MILTON_WEIGHTS, grade: { ...MILTON_WEIGHTS.grade, [part]: null } }));
    expect(m.total.value).toBeCloseTo(total, 6);
    const computed = keyed(ctx, m.total, `weights.grade.${short}`);
    expect(computed).toHaveLength(1);
    expect(computed[0]!.value).toBeCloseTo(amount, 6);
    expect(keyed(ctx, m.total, `weights.grade.${short}.published`)).toEqual([]);
  });
});

describe('a pool with a partly published member', () => {
  it('carries no small-school amount and weights the named school (combineMembership)', () => {
    const ctx = createContext(syntheticParameters());
    const partly: MembershipInput = {
      ...CHAMPLAIN_ISLANDS,
      published_weights: { ...CHAMPLAIN_ISLANDS.published_weights!, small_school: null },
    };
    const pool = combineMembership(ctx, [ALBURGH, partly], {
      entity: 'pool',
      persons_per_square_mile: 40,
      small_schools: [{ name: 'Hilltop School', average_two_year_enrollment: 50 }],
    });
    expect(keyed(ctx, pool.total, 'sparse.small_school.carried')).toEqual([]);
    const school = walk(pool.total).filter((n) => n.label === 'Additional weighting for the small school Hilltop School');
    expect(school).toHaveLength(1);
    // 50 x 0.2 (synthetic weight under 100)
    expect(school[0]!.value).toBeCloseTo(10, 6);
  });
});
