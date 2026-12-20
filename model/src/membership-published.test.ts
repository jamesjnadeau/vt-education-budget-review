/**
 * The published weighted amounts input (plan 2026-12-19-combiner-rate-today, P2, Q42/Q44): a
 * member fed AOE's own FY2026 weighted amounts takes them as published, so its weighted
 * membership is AOE's LTWADM, with no density and no named school. A pool of such members carries
 * their small-school amounts only where the pooled density is at or under the ceiling.
 */

import { describe, expect, it } from 'vitest';

import {
  combineMembership,
  computeWeightedMembership,
  createContext,
  tagOf,
  type CalcNode,
  type LongTermBands,
  type MembershipInput,
  type PublishedWeights,
} from './index.ts';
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

  it('a pool with density blank leaves small schools blank, as today', () => {
    const ctx = createContext(syntheticParameters());
    const pool = combineMembership(ctx, parts(), { entity: 'pool', persons_per_square_mile: null, small_schools: [] });
    expect(keyed(ctx, pool.total, 'sparse.small_school.carried')).toEqual([]);
    const blank = keyed(ctx, pool.total, 'sparse.small_school.weight');
    expect(blank).toHaveLength(1);
    expect(blank[0]!.value).toBeNull();
    expect(pool.total.value).toBeNull();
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
