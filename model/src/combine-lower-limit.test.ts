import { describe, expect, it } from 'vitest';

import { collectBlockers, runCombiner } from './index.ts';
import type { CombinerMember, CombinerOptions, MembershipInput } from './index.ts';
import { OPTIONS, SCENARIOS, k5Only, member } from './combine.fixtures.ts';
import { syntheticParameters } from './testing/synthetic.ts';

type Band = 'prekindergarten' | 'kindergarten_through_5' | 'grades_6_through_8' | 'grades_9_through_12';

const LIMIT = { how: 'lower limit', lowerLimit: true } as const;

/** Sets a band's count on one fiscal year and marks it a lower limit. */
function withLimits(
  m: CombinerMember,
  limits: ReadonlyArray<readonly [fiscalYear: number, band: Band, value: number]>,
): CombinerMember {
  const adm_years = m.membership.adm_years.map((y) => {
    const mine = limits.filter(([fy]) => fy === y.fiscal_year);
    if (mine.length === 0) return y;
    const counts: Partial<Record<Band, number>> = {};
    const estimates: Partial<Record<Band, typeof LIMIT>> = {};
    for (const [, band, value] of mine) {
      counts[band] = value;
      estimates[band] = LIMIT;
    }
    return { ...y, ...counts, estimates };
  });
  return { ...m, membership: { ...m.membership, adm_years } as MembershipInput };
}

const run = (members: readonly CombinerMember[], opts: CombinerOptions = OPTIONS) =>
  runCombiner(syntheticParameters({ transition: true }), members, opts);

const two = [2025, 2026];

/** Three limits across two districts: ud/a has two on FY2026, ud/b one on FY2025. */
function limitedMembers(): CombinerMember[] {
  return [
    withLimits(member('ud/a', k5Only('ud/a', 100, two), 1_000_000, [['town/a', 1]]), [
      [2026, 'grades_6_through_8', 9],
      [2026, 'prekindergarten', 7],
    ]),
    withLimits(member('ud/b', k5Only('ud/b', 200, two), 2_400_000, [['town/b', 1]]), [[2025, 'grades_9_through_12', 4]]),
  ];
}

const HEAD = 'Some student counts are lower limits: the State hid a town’s count, so we used the towns it did publish. ';
const MIDDLE = 'The real counts are higher, so the pooled rates are probably lower than shown, or the same. ';
const CAVEAT = `${HEAD}${MIDDLE}Lower limits used: 3, in 2 districts.`;

const rationale = (start: string) =>
  `${start}, the State hid a town’s student count. We used the total of the towns it did publish, ` +
  'which is the least the real count could be. Nothing was added for the hidden part. ' +
  'The real counts are higher. More students means a lower rate, so the real rates are probably lower ' +
  'than these, or the same.';

describe('runCombiner lists the lower limits it used', () => {
  it('lists the counts, in order', () => {
    const result = run(limitedMembers());
    expect(result.lowerLimits).toEqual([
      { entity: 'ud/a', fiscal_year: 2026, band: 'prekindergarten', value: 7 },
      { entity: 'ud/a', fiscal_year: 2026, band: 'grades_6_through_8', value: 9 },
      { entity: 'ud/b', fiscal_year: 2025, band: 'grades_9_through_12', value: 4 },
    ]);
  });

  it('leaves a year outside the window out', () => {
    const three = [2024, 2025, 2026];
    const result = run([
      withLimits(member('ud/a', k5Only('ud/a', 100, three), 1_000_000, [['town/a', 1]]), [
        [2024, 'kindergarten_through_5', 90],
      ]),
      member('ud/b', k5Only('ud/b', 200, three), 2_400_000, [['town/b', 1]]),
    ]);
    expect(result.lowerLimits).toEqual([]);
    expect(result.assumptions.some((a) => a.key === 'adm.lower_limits')).toBe(false);
    expect(collectBlockers(result.pooled.membership.total).map((b) => b.kind)).not.toContain('lower_limit_input');
  });

  it('says so in the assumptions and caveats', () => {
    const result = run(limitedMembers());
    const assumption = result.assumptions.find((a) => a.key === 'adm.lower_limits');
    expect(assumption).toBeDefined();
    expect(assumption?.value).toBe(3);
    expect(assumption?.unit).toBe('count');
    expect(assumption?.label).toBe('Student counts at their lower limit');
    expect(assumption?.userAdjustable).toBe(false);
    expect(assumption?.rationale).toBe(rationale('For 3 counts'));
    // After the existing assumptions.
    expect(result.assumptions[result.assumptions.length - 1]?.key).toBe('adm.lower_limits');
    expect(result.caveats[result.caveats.length - 1]).toBe(CAVEAT);
  });

  it('still says so when the pool is blocked for another reason', () => {
    const result = run(limitedMembers(), { ...OPTIONS, pooled_persons_per_square_mile: null });
    expect(result.towns.length).toBeGreaterThan(0);
    for (const town of result.towns) expect(town.pooled).toBeNull();
    expect(result.lowerLimits).toHaveLength(3);
    expect(result.caveats).toContain(CAVEAT);
    expect(result.assumptions.some((a) => a.key === 'adm.lower_limits')).toBe(true);
  });

  it('adds nothing without a limit', () => {
    for (const name of ['twoDistrictPool', 'unpublishedCounts']) {
      const scenario = SCENARIOS[name]!;
      const result = run(scenario.members, scenario.opts);
      expect(result.lowerLimits).toEqual([]);
      expect(result.assumptions.some((a) => a.key === 'adm.lower_limits')).toBe(false);
      expect(result.caveats.some((c) => c.includes('lower limits'))).toBe(false);
    }
  });

  it('carries the label to the town rate', () => {
    const result = run(limitedMembers());
    const computed = result.towns.filter((t) => t.pooled !== null);
    expect(computed.length).toBeGreaterThan(0);
    for (const town of computed) {
      expect(town.pooled?.billedRate.status).toBe('estimated');
      expect(collectBlockers(town.pooled!.billedRate).map((b) => b.kind)).toContain('lower_limit_input');
    }
  });
});

describe('what counts as a lower limit', () => {
  const plain = (entity: string) => member(entity, k5Only(entity, 100, two), 1_000_000, [[`town/${entity}`, 1]]);
  const withEstimate = (estimate: unknown): CombinerMember => {
    const m = plain('ud/a');
    const adm_years = m.membership.adm_years.map((y) =>
      y.fiscal_year === 2026 ? { ...y, estimates: { kindergarten_through_5: estimate } } : y,
    );
    return { ...m, membership: { ...m.membership, adm_years } as MembershipInput };
  };
  const quiet = (members: CombinerMember[]) => {
    const result = run(members);
    expect(result.lowerLimits).toEqual([]);
    expect(result.assumptions.some((a) => a.key === 'adm.lower_limits')).toBe(false);
    expect(result.caveats.some((c) => c.includes('lower limits'))).toBe(false);
  };

  it('does not list a string estimate', () => {
    quiet([withEstimate('a guess'), plain('ud/b')]);
  });

  it('does not list an estimate whose lowerLimit is false', () => {
    quiet([withEstimate({ how: 'x', lowerLimit: false }), plain('ud/b')]);
  });

  it('does not list a limit on a band with no count', () => {
    const m = plain('ud/a');
    const adm_years = m.membership.adm_years.map((y) =>
      y.fiscal_year === 2026
        ? { ...y, prekindergarten: 7, grades_6_through_8: null, estimates: { prekindergarten: LIMIT, grades_6_through_8: LIMIT } }
        : y,
    );
    const result = run([{ ...m, membership: { ...m.membership, adm_years } as MembershipInput }, plain('ud/b')]);
    expect(result.lowerLimits).toEqual([{ entity: 'ud/a', fiscal_year: 2026, band: 'prekindergarten', value: 7 }]);
    expect(result.assumptions.find((a) => a.key === 'adm.lower_limits')?.value).toBe(1);
  });

  it('lists the years in ascending order, whatever the band', () => {
    const result = run([
      withLimits(plain('ud/a'), [
        [2026, 'prekindergarten', 7],
        [2025, 'grades_9_through_12', 4],
      ]),
      plain('ud/b'),
    ]);
    expect(result.lowerLimits).toEqual([
      { entity: 'ud/a', fiscal_year: 2025, band: 'grades_9_through_12', value: 4 },
      { entity: 'ud/a', fiscal_year: 2026, band: 'prekindergarten', value: 7 },
    ]);
  });
});

describe('the words follow the numbers', () => {
  const plain = (entity: string) => member(entity, k5Only(entity, 100, two), 1_000_000, [[`town/${entity}`, 1]]);

  it('one count in one district reads in the singular', () => {
    const result = run([withLimits(plain('ud/a'), [[2026, 'prekindergarten', 7]]), plain('ud/b')]);
    const assumption = result.assumptions.find((a) => a.key === 'adm.lower_limits');
    expect(result.lowerLimits).toHaveLength(1);
    expect(assumption?.value).toBe(1);
    expect(assumption?.rationale).toBe(rationale('For 1 count'));
    expect(result.caveats[result.caveats.length - 1]).toBe(`${HEAD}${MIDDLE}Lower limits used: 1, in 1 district.`);
  });

  it('two counts in one district read as plural counts, one district', () => {
    const result = run([
      withLimits(plain('ud/a'), [
        [2025, 'prekindergarten', 7],
        [2026, 'prekindergarten', 8],
      ]),
      plain('ud/b'),
    ]);
    const assumption = result.assumptions.find((a) => a.key === 'adm.lower_limits');
    expect(assumption?.value).toBe(2);
    expect(assumption?.rationale).toBe(rationale('For 2 counts'));
    expect(result.caveats[result.caveats.length - 1]).toBe(`${HEAD}${MIDDLE}Lower limits used: 2, in 1 district.`);
  });

  it('two counts in two districts read in the plural', () => {
    const result = run([
      withLimits(plain('ud/a'), [[2026, 'prekindergarten', 7]]),
      withLimits(plain('ud/b'), [[2026, 'prekindergarten', 8]]),
    ]);
    const assumption = result.assumptions.find((a) => a.key === 'adm.lower_limits');
    expect(result.lowerLimits).toHaveLength(2);
    expect(assumption?.value).toBe(2);
    expect(assumption?.rationale).toBe(rationale('For 2 counts'));
    expect(result.caveats[result.caveats.length - 1]).toBe(`${HEAD}${MIDDLE}Lower limits used: 2, in 2 districts.`);
  });

  it('three counts in two districts keep the plural, and the value matches the list', () => {
    const result = run(limitedMembers());
    expect(result.assumptions.find((a) => a.key === 'adm.lower_limits')?.value).toBe(result.lowerLimits.length);
    expect(result.caveats[result.caveats.length - 1]).toBe(CAVEAT);
  });
});

describe('a bigger count never raises the pooled rate', () => {
  const zeroPooled = { ...OPTIONS, pooled_inputs: { state_placed_fte: 0, poverty_185_fpl: 0, english_learners: 0 } };

  /** `ud/b`'s K-5 count is a lower limit of `count` in both years of the window. */
  function rateWith(partnerSpending: number, count: number) {
    const result = run(
      [
        member('ud/a', k5Only('ud/a', 1000, two), partnerSpending, [['town/a', 1]]),
        withLimits(member('ud/b', k5Only('ud/b', 500, two), 5_000_000, [['town/b', 1]]), [
          [2025, 'kindergarten_through_5', count],
          [2026, 'kindergarten_through_5', count],
        ]),
      ],
      zeroPooled,
    );
    const first = result.towns[0]!;
    return { rate: first.pooled?.billedRate.value, perPupil: result.pooled.perPupil.value };
  }

  it('direction, above the floor', () => {
    const at500 = rateWith(12_000_000, 500);
    const at505 = rateWith(12_000_000, 505);
    expect(at500.perPupil).toBeCloseTo(11_333.33, 2);
    // The equalized rate is rounded to 4 places as the State does (1.1333333 and 1.1295681 before).
    expect(at500.rate).toBeCloseTo(1.1333, 10);
    expect(at505.rate).toBeCloseTo(1.1296, 10);
    expect(at505.rate!).toBeLessThan(at500.rate!);
  });

  it('direction, at the floor', () => {
    const at500 = rateWith(8_000_000, 500);
    const at505 = rateWith(8_000_000, 505);
    expect(at500.perPupil).toBeCloseTo(8_666.67, 2);
    expect(at505.perPupil).toBeCloseTo(8_637.87, 2);
    expect(at500.rate).toBe(1);
    expect(at505.rate).toBe(1);
  });
});
