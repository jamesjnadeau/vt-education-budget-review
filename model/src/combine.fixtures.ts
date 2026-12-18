/**
 * Shared fixtures for the combiner's tests: the member builders `combine.test.ts`
 * uses, and the parity scenarios that pin `runCombiner`'s output
 * (`combine-parity.test.ts`).
 *
 * The parity scenarios are the baseline for the combiner wizard work. Later
 * engine changes (tags, extra result fields) may only add; every value, label,
 * status, explanation and node id these scenarios record must stay the same.
 */

import type { CombinerMember, CombinerOptions, CombinerResult } from './combine.ts';
import type { MembershipInput } from './membership.ts';
import type { CalcNode } from './types.ts';

/** The same district fixture `engine.test.ts` uses: weighted long-term membership 458.5. */
export const DISTRICT: MembershipInput = {
  entity: 'ud/test-district',
  adm_years: [
    { fiscal_year: 2025, prekindergarten: 10, kindergarten_through_5: 100, grades_6_through_8: 60, grades_9_through_12: 40 },
    { fiscal_year: 2026, prekindergarten: 20, kindergarten_through_5: 200, grades_6_through_8: 100, grades_9_through_12: 80 },
  ],
  state_placed_fte: 5,
  poverty_185_fpl: 40,
  english_learners: 8,
  persons_per_square_mile: 120,
  small_schools: [],
  source: 'test fixture',
};

/** A district with only K-5 pupils, nothing that carries a weight, and no sparsity. */
export function k5Only(entity: string, pupils: number | null, years: readonly number[] = [2026]): MembershipInput {
  return {
    entity,
    adm_years: years.map((fiscal_year) => ({
      fiscal_year,
      prekindergarten: 0,
      kindergarten_through_5: pupils,
      grades_6_through_8: 0,
      grades_9_through_12: 0,
    })),
    state_placed_fte: 0,
    poverty_185_fpl: 0,
    english_learners: 0,
    persons_per_square_mile: 120,
    small_schools: [],
    source: 'test fixture',
  };
}

export function member(
  entity: string,
  membership: MembershipInput,
  spending: number | null,
  towns: ReadonlyArray<readonly [string, number | null]>,
  act84: number | null = 0,
): CombinerMember {
  return {
    entity,
    membership: { ...membership, entity },
    education_spending: spending,
    act84_decrease: act84,
    towns: towns.map(([town, cla]) => ({ town, cla, cla_source: 'test fixture' })),
  };
}

export const OPTIONS: CombinerOptions = {
  consolidation_factor: 1,
  pooled_act84_decrease: 0,
  pooled_persons_per_square_mile: 120,
  statewide_average_per_pupil: 10_000,
  town_districts: {},
};

/** Two round-number districts, the base for the hand-checked and null cases. */
export const A = () => member('ud/a', k5Only('ud/a', 100), 1_000_000, [['town/a', 1]]);
export const B = () => member('ud/b', k5Only('ud/b', 200), 2_400_000, [['town/b', 1]]);

// ---------------------------------------------------------------------------
// Parity scenarios
// ---------------------------------------------------------------------------

export interface CombinerScenario {
  readonly members: readonly CombinerMember[];
  readonly opts: CombinerOptions;
}

const POOLED_INPUTS = { state_placed_fte: 2, poverty_185_fpl: 10, english_learners: 3 } as const;

/** Pupils in every band, so the weights, the poverty and the EL counts all carry real numbers. */
const fullDistrict = (entity: string, scale: number): MembershipInput => ({
  ...DISTRICT,
  entity,
  adm_years: DISTRICT.adm_years.map((y) => ({
    fiscal_year: y.fiscal_year,
    prekindergarten: (y.prekindergarten ?? 0) * scale,
    kindergarten_through_5: (y.kindergarten_through_5 ?? 0) * scale,
    grades_6_through_8: (y.grades_6_through_8 ?? 0) * scale,
    grades_9_through_12: (y.grades_9_through_12 ?? 0) * scale,
  })),
});

const school = (m: CombinerMember, enrollment: number, density: number): CombinerMember => ({
  ...m,
  membership: {
    ...m.membership,
    persons_per_square_mile: density,
    small_schools: [{ name: 'Hilltop School', average_two_year_enrollment: enrollment }],
  },
});

/**
 * Each scenario is run with `syntheticParameters({ transition: true })`.
 *
 * `pooled_inputs` is passed everywhere except `nullGradeCount`. It only becomes
 * live nodes where some member did not publish a count, so `unpublishedCounts`
 * has such a member; elsewhere the entry is ignored, as the engine documents.
 */
export const SCENARIOS: Record<string, CombinerScenario> = {
  twoDistrictPool: {
    members: [A(), B()],
    opts: { ...OPTIONS, consolidation_factor: 0.95, pooled_inputs: POOLED_INPUTS },
  },
  nullGradeCount: {
    members: [
      A(),
      member(
        'ud/b',
        { ...k5Only('ud/b', 200), adm_years: [{ ...k5Only('ud/b', 200).adm_years[0]!, kindergarten_through_5: null }] },
        2_400_000,
        [['town/b', 1]],
      ),
    ],
    opts: OPTIONS,
  },
  sharedTown: {
    members: [
      member('ud/a', k5Only('ud/a', 100), 1_000_000, [['town/a', 1], ['town/shared', 0.9]]),
      member('ud/b', k5Only('ud/b', 200), 2_400_000, [['town/b', 1], ['town/shared', 0.9]]),
    ],
    opts: { ...OPTIONS, pooled_inputs: POOLED_INPUTS },
  },
  smallSchool: {
    members: [A(), school(B(), 80, 40)],
    opts: { ...OPTIONS, pooled_persons_per_square_mile: 40, pooled_inputs: POOLED_INPUTS },
  },
  act84Decrease: {
    members: [
      member('ud/a', fullDistrict('ud/a', 1), 5_000_000, [['town/a', 0.8], ['town/a2', 1.05]], 0.03),
      member('ud/b', fullDistrict('ud/b', 2), 11_000_000, [['town/b', 1.1]], 0.05),
    ],
    opts: { ...OPTIONS, pooled_act84_decrease: 0.04, pooled_inputs: POOLED_INPUTS },
  },
  unpublishedCounts: {
    members: [
      member('ud/a', fullDistrict('ud/a', 1), 5_000_000, [['town/a', 0.8]], 0.03),
      member(
        'ud/b',
        { ...fullDistrict('ud/b', 2), state_placed_fte: null, poverty_185_fpl: null, english_learners: null },
        11_000_000,
        [['town/b', 1.1]],
        0.05,
      ),
    ],
    opts: { ...OPTIONS, pooled_act84_decrease: 0.04, pooled_inputs: POOLED_INPUTS },
  },
};

// ---------------------------------------------------------------------------
// Snapshot
// ---------------------------------------------------------------------------

const brief = (n: CalcNode | undefined | null) =>
  n ? { value: n.value, status: n.status, label: n.label } : null;

/** The headline of a result: what a visitor reads, without walking the tree. */
export function snapshotOf(result: CombinerResult): unknown {
  return {
    pooledPerPupil: brief(result.pooled.perPupil),
    towns: result.towns.map((t) => ({
      town: t.town,
      cla: t.cla,
      today: brief(t.today?.billedRate),
      pooled: brief(t.pooled?.billedRate),
      delta: t.delta,
      direction: t.direction,
      notComputable: t.notComputable,
    })),
    caveats: result.caveats,
    assumptions: result.assumptions,
  };
}

/** The nodes `snapshotOf`'s tree starts from. */
function treeRoots(result: CombinerResult): CalcNode[] {
  const roots: CalcNode[] = [result.pooled.perPupil, result.pooled.membership.total, result.pooled.spending];
  for (const t of result.towns) {
    if (t.today) roots.push(t.today.billedRate);
    if (t.pooled) roots.push(t.pooled.billedRate);
  }
  return roots;
}

/**
 * Every node reachable from the roots, once each, one line per node sorted by
 * id: `id | op | label | value | status | explanation | input ids`. Label and
 * explanation are JSON strings so a line never wraps. A tag or a new result
 * field must leave every line as it is.
 */
export function treeLinesOf(result: CombinerResult): string[] {
  const nodes = new Map<string, CalcNode>();
  const stack = treeRoots(result);
  while (stack.length > 0) {
    const n = stack.pop() as CalcNode;
    if (nodes.has(n.id)) continue;
    nodes.set(n.id, n);
    stack.push(...n.inputs);
  }
  const idNumber = (id: string) => Number(id.replace(/^\D+/, ''));
  return [...nodes.values()]
    .sort((a, b) => idNumber(a.id) - idNumber(b.id) || a.id.localeCompare(b.id))
    .map((n) =>
      [
        n.id,
        n.op,
        JSON.stringify(n.label),
        String(n.value),
        n.status,
        JSON.stringify(n.explanation),
        n.inputs.map((i) => i.id).join(','),
      ].join(' | '),
    );
}
