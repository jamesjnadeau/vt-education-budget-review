import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { describe, expect, it } from 'vitest';
import { parse as parseYaml } from 'yaml';

import {
  collectBlockers,
  input,
  parseParameterSet,
  runCombiner,
  SHARED_TOWN_TODAY_NOTE,
  tag,
  tagOf,
  walk,
  type CombinerMember,
  type CombinerResult,
  type MembershipInput,
  type PublishedWeights,
} from './index.ts';
import { A, B, DISTRICT, k5Only, member, OPTIONS, SCENARIOS } from './combine.fixtures.ts';
import { syntheticParameters } from './testing/synthetic.ts';

const here = dirname(fileURLToPath(import.meta.url));

function row(result: CombinerResult, town: string) {
  const found = result.towns.find((r) => r.town === town);
  if (!found) throw new Error(`no row for ${town}`);
  return found;
}

describe('the combiner', () => {
  it('identity: pooling one district reproduces its own rate in every town', () => {
    const params = syntheticParameters({ transition: true });
    const only = member('ud/solo', DISTRICT, 5_000_000, [['town/x', 0.8], ['town/y', 1.1]], 0.05);
    const result = runCombiner(params, [only], { ...OPTIONS, pooled_act84_decrease: 0.05 });

    expect(result.pooled.perPupil.value).toBe(result.members[0]?.perPupil.value);
    expect(result.towns).toHaveLength(2);
    for (const r of result.towns) {
      expect(r.today?.billedRate.value).not.toBeNull();
      expect(r.pooled?.billedRate.value).toBe(r.today?.billedRate.value);
      expect(r.delta).toBe(0);
      expect(r.direction).toBe('none');
      expect(r.notComputable).toBeNull();
    }
  });

  it('hand-checkable: pools membership and spending, then reprices every town', () => {
    // Synthetic parameters: K-5 weight 0, yield 10,000, floor 1, threshold
    // ratio 1.18, statewide adjustment 1, no Act 84 transition.
    //
    //   ud/a: 100 K-5 pupils, one year (FY2026). Long-term membership is the
    //         mean of the one year supplied = 100. No poverty, EL or
    //         State-placed pupils, 120 persons/sq mi (no sparsity), so
    //         weighted = 100.
    //   ud/b: 200 K-5 pupils the same way, weighted = 200.
    //   pool: 100 + 200 = 300 K-5 pupils; weights run on the pooled counts,
    //         all zero here, so weighted = 300.
    //
    //   spending   1,000,000 + 2,400,000 = 3,400,000, x factor 1 = 3,400,000
    //   per pupil  ud/a 1,000,000 / 100 = 10,000
    //              ud/b 2,400,000 / 200 = 12,000
    //              pool 3,400,000 / 300 = 11,333.33...
    //
    //   excess threshold 1.18 x 10,000 = 11,800: ud/b is 200 over, the
    //   others are not.
    //
    //   spending adjustment = max(1, (per pupil + excess) / 10,000)
    //              ud/a today  max(1, 10,000 / 10,000)          = 1.00
    //              ud/b today  max(1, (12,000 + 200) / 10,000)  = 1.22
    //              pooled      max(1, 11,333.33 / 10,000)       = 1.1333...
    //
    //   billed = $1.00 x adjustment / (CLA 1 / statewide adjustment 1)
    //              town/a  1.00 -> 1.1333, change +0.1333, up
    //              town/b  1.22 -> 1.1333, change -0.0867, down
    const result = runCombiner(syntheticParameters(), [A(), B()], OPTIONS);

    expect(result.pooled.membership.longTermMembership.value).toBe(300);
    expect(result.pooled.membership.total.value).toBe(300);
    expect(result.pooled.spending.value).toBe(3_400_000);
    expect(result.pooled.perPupil.value).toBeCloseTo(11_333.333333, 5);
    expect(result.members.map((m) => [m.entity, m.perPupil.value])).toEqual([
      ['ud/a', 10_000],
      ['ud/b', 12_000],
    ]);

    // The State rounds the equalized rate to 4 places: 1.133333... becomes 1.1333.
    const a = row(result, 'town/a');
    expect(a.district).toBe('ud/a');
    expect(a.today?.billedRate.value).toBeCloseTo(1, 10);
    expect(a.pooled?.billedRate.value).toBeCloseTo(1.1333, 10);
    expect(a.delta).toBeCloseTo(0.1333, 10);
    expect(a.direction).toBe('up');

    const b = row(result, 'town/b');
    expect(b.today?.billedRate.value).toBeCloseTo(1.22, 10);
    expect(b.pooled?.billedRate.value).toBeCloseTo(1.1333, 10);
    expect(b.delta).toBeCloseTo(-0.0867, 10);
    expect(b.direction).toBe('down');
  });

  it('equal districts: per pupil is unchanged and no town moves', () => {
    const params = syntheticParameters({ transition: true });
    const result = runCombiner(
      params,
      [
        member('ud/a', DISTRICT, 5_000_000, [['town/a', 0.8]], 0.03),
        member('ud/b', DISTRICT, 5_000_000, [['town/b', 1.1]], 0.03),
      ],
      { ...OPTIONS, pooled_act84_decrease: 0.03 },
    );

    // 2 x 458.5 = 917 weighted pupils, 2 x 5,000,000 spending.
    expect(result.pooled.membership.total.value).toBe(917);
    for (const m of result.members) expect(result.pooled.perPupil.value).toBe(m.perPupil.value);
    for (const r of result.towns) {
      expect(r.delta).toBe(0);
      expect(r.direction).toBe('none');
    }
  });

  it('floor: districts below the yield stay at $1.00, so the change is 0, never negative', () => {
    // Per pupil: ud/a 500,000 / 100 = 5,000; ud/b 1,600,000 / 200 = 8,000;
    // pool 2,100,000 / 300 = 7,000. All below the 10,000 yield, so every
    // spending adjustment is the floor of 1. ud/a also has an Act 84 decrease
    // of 0.20 today (0.20 x 0.8 = 0.16 off), which the $1.00 transition floor
    // cancels, so losing it in the pool moves nothing either.
    const params = syntheticParameters({ transition: true });
    const result = runCombiner(
      params,
      [
        member('ud/a', k5Only('ud/a', 100), 500_000, [['town/a', 0.9]], 0.2),
        member('ud/b', k5Only('ud/b', 200), 1_600_000, [['town/b', 1.05]], 0),
      ],
      OPTIONS,
    );

    expect(result.pooled.perPupil.value).toBeCloseTo(7_000, 6);
    for (const r of result.towns) {
      expect(r.today?.equalizedRate.value).toBe(1);
      expect(r.pooled?.equalizedRate.value).toBe(1);
      expect(r.delta).toBe(0);
      expect(r.direction).toBe('none');
    }
  });

  describe('null propagation names the member', () => {
    const expectPooledBlockedNaming = (result: CombinerResult, entity: string) => {
      expect(result.pooled.perPupil.value).toBeNull();
      for (const r of result.towns) {
        expect(r.pooled).toBeNull();
        expect(r.delta).toBeNull();
        expect(r.direction).toBeNull();
        expect(r.notComputable).toContain(entity);
      }
    };

    it('a withheld grade band', () => {
      const withheld = B();
      const b = member(
        'ud/b',
        { ...withheld.membership, adm_years: [{ ...withheld.membership.adm_years[0]!, kindergarten_through_5: null }] },
        2_400_000,
        [['town/b', 1]],
      );
      const result = runCombiner(syntheticParameters(), [A(), b], OPTIONS);

      expectPooledBlockedNaming(result, 'ud/b');
      expect(row(result, 'town/b').notComputable).toMatch(/kindergarten through grade five/);
      // ud/a's own rate today is unaffected; only ud/b's is blocked.
      expect(row(result, 'town/a').today?.billedRate.value).toBeCloseTo(1, 10);
      expect(row(result, 'town/b').today).toBeNull();
    });

    it('a missing education spending figure', () => {
      const result = runCombiner(
        syntheticParameters(),
        [A(), member('ud/b', k5Only('ud/b', 200), null, [['town/b', 1]])],
        OPTIONS,
      );

      expect(result.pooled.spending.value).toBeNull();
      expectPooledBlockedNaming(result, 'ud/b');
      expect(row(result, 'town/a').notComputable).toMatch(/education spending/);
    });

    it('a missing poverty count', () => {
      const result = runCombiner(
        syntheticParameters(),
        [A(), member('ud/b', { ...k5Only('ud/b', 200), poverty_185_fpl: null }, 2_400_000, [['town/b', 1]])],
        OPTIONS,
      );

      expect(result.pooled.membership.total.value).toBeNull();
      expectPooledBlockedNaming(result, 'ud/b');
      expect(row(result, 'town/a').notComputable).toMatch(/poverty/);
    });

    it('a year of membership one member does not have', () => {
      // ud/a reports FY2025 and FY2026; ud/b only FY2026. Summing FY2025 would
      // silently count ud/a alone, so the pool is blocked instead.
      const result = runCombiner(
        syntheticParameters(),
        [member('ud/a', k5Only('ud/a', 100, [2025, 2026]), 1_000_000, [['town/a', 1]]), B()],
        OPTIONS,
      );

      expectPooledBlockedNaming(result, 'ud/b');
      expect(row(result, 'town/a').notComputable).toMatch(/FY2025/);
    });

    it('a missing Act 84 decrease blocks that member’s rate today', () => {
      const result = runCombiner(
        syntheticParameters({ transition: true }),
        [A(), member('ud/b', k5Only('ud/b', 200), 2_400_000, [['town/b', 1]], null)],
        OPTIONS,
      );

      const b = row(result, 'town/b');
      expect(b.today).toBeNull();
      expect(b.pooled?.billedRate.value).not.toBeNull();
      expect(b.notComputable).toContain('ud/b');
      expect(b.notComputable).toMatch(/Act 84/);
      expect(row(result, 'town/a').notComputable).toBeNull();
    });
  });

  describe('pooled demographic inputs entered by the visitor', () => {
    it('fill a figure no member published, labelled as an assumption', () => {
      // Pool: 300 K-5 pupils + 30 poverty pupils x weight 1 = 330.
      const result = runCombiner(
        syntheticParameters(),
        [A(), member('ud/b', { ...k5Only('ud/b', 200), poverty_185_fpl: null }, 2_400_000, [['town/b', 1]])],
        { ...OPTIONS, pooled_inputs: { state_placed_fte: null, poverty_185_fpl: 30, english_learners: null } },
      );

      expect(result.pooled.membership.total.value).toBe(330);
      const assumption = result.assumptions.find((a) => a.key === 'pooled_inputs.poverty_185_fpl');
      expect(assumption?.value).toBe(30);
      expect(assumption?.rationale).toContain('ud/b');
      // A shared link can fill this figure, so the label does not say who entered it.
      expect(assumption?.label).toMatch(/entered on this page, not published/);
      expect(assumption?.label).not.toMatch(/by you/);
      // ud/b's own rate today still needs its own published count.
      const b = row(result, 'town/b');
      expect(b.today).toBeNull();
      expect(b.pooled).not.toBeNull();
      expect(b.notComputable).toContain('ud/b');
      expect(b.notComputable).toMatch(/poverty/);
    });

    it('runCombiner does not ask for State-placed students when every member has AOE counts that include them', () => {
      const aoe = (entity: string, k5: number) => ({
        ...k5Only(entity, null),
        adm_years: [],
        long_term: {
          bands: { prekindergarten: 0, kindergarten_through_5: k5, grades_6_through_8: 0, grades_9_through_12: 0 },
          source: 'AOE FY2026 weighting file',
          includes_state_placed: true,
        },
        state_placed_fte: null,
        poverty_185_fpl: null,
        english_learners: null,
      });
      const members = [
        member('ud/a', aoe('ud/a', 100), 1_000_000, [['town/a', 1]]),
        member('ud/b', aoe('ud/b', 200), 2_400_000, [['town/b', 1]]),
      ];
      const result = runCombiner(syntheticParameters(), members, {
        ...OPTIONS,
        pooled_inputs: { state_placed_fte: null, poverty_185_fpl: 0, english_learners: 0 },
      });
      expect(result.pooled.reasons.filter((r) => /State-placed/.test(r))).toEqual([]);
      expect(result.pooled.reasons.filter((r) => /average daily membership/.test(r))).toEqual([]);
      expect(result.assumptions.some((a) => a.key === 'pooled_inputs.state_placed_fte')).toBe(false);
      expect(result.pooled.membership.total.value).toBe(300);
      expect(result.pooled.perPupil.value).toBeCloseTo(11_333.333333, 5);
      for (const m of result.members) expect(m.reasons.filter((r) => /State-placed|average daily membership/.test(r))).toEqual([]);

      // A pool that mixes AOE counts and yearly counts is blank and says why.
      const mixed = runCombiner(syntheticParameters(), [members[0]!, B()], {
        ...OPTIONS,
        pooled_inputs: { state_placed_fte: null, poverty_185_fpl: 0, english_learners: 0 },
      });
      expect(mixed.pooled.perPupil.value).toBeNull();
      expect(mixed.pooled.reasons).toContain(
        'Some of these districts have the State’s long-term counts and some have yearly counts. This page does not add the two kinds together.',
      );
      expect(mixed.pooled.reasons.filter((r) => /has no average daily membership for FY/.test(r))).toEqual([]);
    });

    it('say estimated, not entered, when the page flags the count as an estimate', () => {
      const members = [A(), member('ud/b', { ...k5Only('ud/b', 200), poverty_185_fpl: null }, 2_400_000, [['town/b', 1]])];
      const flagged = runCombiner(syntheticParameters(), members, {
        ...OPTIONS,
        pooled_inputs: { state_placed_fte: null, poverty_185_fpl: 30, english_learners: null },
        pooled_inputs_estimated: { poverty_185_fpl: true },
      });
      const a = flagged.assumptions.find((x) => x.key === 'pooled_inputs.poverty_185_fpl');
      expect(a?.label).toMatch(/estimated from AOE town-level counts/);
      expect(a?.label).not.toMatch(/entered on this page/);
      expect(a?.rationale).toMatch(/lower limit/);
      expect(flagged.caveats.join(' ')).toMatch(/estimated from AOE town-level counts/);
      // Unflagged stays as before.
      const plain = runCombiner(syntheticParameters(), members, {
        ...OPTIONS,
        pooled_inputs: { state_placed_fte: null, poverty_185_fpl: 30, english_learners: null },
      });
      expect(plain.assumptions.find((x) => x.key === 'pooled_inputs.poverty_185_fpl')?.label).toMatch(
        /entered on this page, not published/,
      );
    });

    it('ignore the estimate flag when every member published', () => {
      const result = runCombiner(
        syntheticParameters(),
        [
          member('ud/a', { ...k5Only('ud/a', 100), poverty_185_fpl: 10 }, 1_000_000, [['town/a', 1]]),
          member('ud/b', { ...k5Only('ud/b', 200), poverty_185_fpl: 20 }, 2_400_000, [['town/b', 1]]),
        ],
        { ...OPTIONS, pooled_inputs: { state_placed_fte: null, poverty_185_fpl: 999, english_learners: null }, pooled_inputs_estimated: { poverty_185_fpl: true } },
      );
      expect(result.assumptions.some((a) => a.key.startsWith('pooled_inputs.'))).toBe(false);
    });

    it('give way to the members’ published figures when every member has one', () => {
      // 10 + 20 = 30 published poverty pupils; the entered 999 is not used.
      const result = runCombiner(
        syntheticParameters(),
        [
          member('ud/a', { ...k5Only('ud/a', 100), poverty_185_fpl: 10 }, 1_000_000, [['town/a', 1]]),
          member('ud/b', { ...k5Only('ud/b', 200), poverty_185_fpl: 20 }, 2_400_000, [['town/b', 1]]),
        ],
        { ...OPTIONS, pooled_inputs: { state_placed_fte: 999, poverty_185_fpl: 999, english_learners: 999 } },
      );

      expect(result.pooled.membership.total.value).toBe(330);
      expect(result.assumptions.some((a) => a.key.startsWith('pooled_inputs.'))).toBe(false);
    });

    it('still block when left blank, naming the missing input', () => {
      const result = runCombiner(
        syntheticParameters(),
        [A(), member('ud/b', { ...k5Only('ud/b', 200), english_learners: null }, 2_400_000, [['town/b', 1]])],
        { ...OPTIONS, pooled_inputs: { state_placed_fte: null, poverty_185_fpl: null, english_learners: null } },
      );

      expect(result.pooled.membership.total.value).toBeNull();
      const refs = collectBlockers(result.pooled.membership.total).map((b) => b.ref);
      expect(refs).toContain('English learner pupils');
      expect(row(result, 'town/a').notComputable).toMatch(/ud\/b.*English learner/);
    });
  });

  it('hold harmless: the pooled prior year is the sum of the members’, else blocked', () => {
    // Floor = 0.965 x (110 + 220) = 318.45, above the computed 300, so it binds.
    const params = syntheticParameters({ overrides: { 'membership.hold_harmless_applies': true } });
    const withPrior = (m: CombinerMember, prior: number | null): CombinerMember => ({
      ...m,
      membership: { ...m.membership, prior_year_weighted_membership: prior },
    });

    const known = runCombiner(params, [withPrior(A(), 110), withPrior(B(), 220)], OPTIONS);
    expect(known.pooled.membership.total.value).toBeCloseTo(318.45, 10);

    const unknown = runCombiner(params, [withPrior(A(), 110), withPrior(B(), null)], OPTIONS);
    expect(unknown.pooled.membership.total.value).toBeNull();
    expect(row(unknown, 'town/a').notComputable).toContain('ud/b');
  });

  it('multi-district town: a rate that blends districts is not computed', () => {
    const a = member('ud/a', k5Only('ud/a', 100), 1_000_000, [['town/a', 1], ['town/shared', 0.9]]);
    const result = runCombiner(syntheticParameters(), [a, B()], {
      ...OPTIONS,
      town_districts: { 'town/shared': ['ud/a', 'ud/other-union'], 'town/a': ['ud/a'] },
    });

    const shared = row(result, 'town/shared');
    expect(shared.notComputable).toContain('blends more than one district');
    expect(shared.today).toBeNull();
    expect(shared.pooled).toBeNull();
    expect(shared.delta).toBeNull();
    expect(shared.direction).toBeNull();
    expect(row(result, 'town/a').notComputable).toBeNull();
  });

  it('a town every serving district joins gets a pooled rate, no rate today, and a note', () => {
    // town_districts says nothing about town/shared, but ud/a and ud/b both list it, and both are
    // in the pool (Q30): the combined district would be its only school district.
    const a = member('ud/a', k5Only('ud/a', 100), 1_000_000, [['town/a', 1], ['town/shared', 0.9]]);
    const b = member('ud/b', k5Only('ud/b', 200), 2_400_000, [['town/b', 1], ['town/shared', 0.9]]);
    const result = runCombiner(syntheticParameters(), [a, b], OPTIONS);

    expect(result.towns.map((r) => r.town)).toEqual(['town/a', 'town/shared', 'town/b']);
    const shared = row(result, 'town/shared');
    expect(shared.pooled).not.toBeNull();
    // The pooled district's rate, through town/shared's own CLA (0.9): town/a's (CLA 1) over 0.9.
    expect(shared.pooled?.billedRate.value).toBeCloseTo((row(result, 'town/a').pooled?.billedRate.value ?? NaN) / 0.9, 12);
    expect(shared.today).toBeNull();
    expect(shared.delta).toBeNull();
    expect(shared.direction).toBeNull();
    expect(shared.notComputable).toBeNull();
    expect(shared.todayNote).toBe(SHARED_TOWN_TODAY_NOTE);
    expect(shared.district).toBe('ud/a');
    expect(row(result, 'town/a').notComputable).toBeNull();
    expect(row(result, 'town/b').notComputable).toBeNull();
    expect(row(result, 'town/a').todayNote).toBeUndefined();
    // It is not "not computable", so the blend caveat does not name it.
    expect(result.caveats.join(' ')).not.toContain('town/shared');
  });

  it('a fully pooled shared town has a pooled tree in townTrees with today null', () => {
    const a = member('ud/a', k5Only('ud/a', 100), 1_000_000, [['town/a', 1], ['town/shared', 0.9]]);
    const b = member('ud/b', k5Only('ud/b', 200), 2_400_000, [['town/b', 1]]);
    // Only town_districts says ud/b serves town/shared; ud/b is in the pool, so it counts as joined.
    const result = runCombiner(syntheticParameters(), [a, b], {
      ...OPTIONS,
      town_districts: { 'town/shared': ['ud/a', 'ud/b'] },
    });

    expect(result.townTrees.map((t) => t.town)).toEqual(['town/a', 'town/shared', 'town/b']);
    const tree = result.townTrees.find((t) => t.town === 'town/shared');
    const shared = row(result, 'town/shared');
    expect(tree?.today).toBeNull();
    expect(tree?.pooled).toBe(shared.pooled);
    expect(tree?.pooled.billedRate.value).not.toBeNull();
    expect(shared.todayNote).toBe(SHARED_TOWN_TODAY_NOTE);
  });

  it('a fully pooled shared town whose pooled rate is blank says why, and keeps its note and tree', () => {
    const a = member('ud/a', k5Only('ud/a', 100), 1_000_000, [['town/a', 1], ['town/shared', 0.9]]);
    const b = member('ud/b', k5Only('ud/b', 200), null, [['town/b', 1], ['town/shared', 0.9]]);
    const result = runCombiner(syntheticParameters(), [a, b], OPTIONS);

    const shared = row(result, 'town/shared');
    expect(shared.pooled).toBeNull();
    expect(shared.today).toBeNull();
    expect(shared.todayNote).toBe(SHARED_TOWN_TODAY_NOTE);
    expect(shared.notComputable).toMatch(/^The pooled rate cannot be worked out: .*ud\/b: education spending was not published\./);
    expect(shared.notComputable).not.toContain('blends more than one district');
    expect(result.townTrees.find((t) => t.town === 'town/shared')?.pooled.billedRate.value).toBeNull();
  });

  it('a shared town with a serving district outside the pool still refuses, though two members list it', () => {
    const a = member('ud/a', k5Only('ud/a', 100), 1_000_000, [['town/a', 1], ['town/shared', 0.9]]);
    const b = member('ud/b', k5Only('ud/b', 200), 2_400_000, [['town/b', 1], ['town/shared', 0.9]]);
    const result = runCombiner(syntheticParameters(), [a, b], {
      ...OPTIONS,
      town_districts: { 'town/shared': ['ud/a', 'ud/b', 'ud/c'] },
    });

    const shared = row(result, 'town/shared');
    expect(shared.notComputable).toBe('not computable yet: rate blends more than one district (ud/a, ud/b, ud/c)');
    expect(shared.pooled).toBeNull();
    expect(shared.today).toBeNull();
    expect(shared.todayNote).toBeUndefined();
    expect(result.townTrees.map((t) => t.town)).toEqual(['town/a', 'town/b']);
    expect(result.caveats.join(' ')).toContain('rates: town/shared.');
  });

  describe('small schools', () => {
    // The synthetic small-school density ceiling is 55 persons per square mile,
    // and the weight for a school under 100 pupils is 0.2.
    const withSchool = (m: CombinerMember, enrollment: number | null, density: number, name = 'Hilltop School') =>
      ({
        ...m,
        membership: {
          ...m.membership,
          persons_per_square_mile: density,
          small_schools: [{ name, average_two_year_enrollment: enrollment }],
        },
      }) satisfies CombinerMember;

    it('a named school with a blank enrollment blocks the pool and names the school', () => {
      const b = withSchool(B(), null, 40);
      const result = runCombiner(syntheticParameters(), [A(), b], {
        ...OPTIONS,
        pooled_persons_per_square_mile: 40,
      });

      expect(result.pooled.membership.total.value).toBeNull();
      expect(result.pooled.perPupil.value).toBeNull();
      const refs = collectBlockers(result.pooled.membership.total).map((b) => b.ref);
      expect(refs).toContain('Hilltop School average two-year enrollment');
      expect(result.pooled.reasons.join(' ')).toMatch(/ud\/b.*Hilltop School/);
      for (const r of result.towns) {
        expect(r.pooled).toBeNull();
        expect(r.delta).toBeNull();
        expect(r.notComputable).toMatch(/The pooled rate cannot be worked out: .*ud\/b.*Hilltop School/);
      }
      // ud/b alone is also under the ceiling, so its own rate today is blocked
      // the same way. ud/a has no school and still computes today.
      expect(row(result, 'town/b').today).toBeNull();
      expect(row(result, 'town/b').notComputable).toMatch(/Today’s rate cannot be worked out: .*Hilltop School/);
      expect(row(result, 'town/a').today).not.toBeNull();
    });

    it('a school with its enrollment still computes, and a blank only matters under the ceiling', () => {
      // 80 pupils is under 100, so the school adds 80 × 0.2 = 16 weighted pupils.
      const plain = runCombiner(syntheticParameters(), [A(), B()], { ...OPTIONS, pooled_persons_per_square_mile: 40 });
      const result = runCombiner(syntheticParameters(), [A(), withSchool(B(), 80, 40)], {
        ...OPTIONS,
        pooled_persons_per_square_mile: 40,
      });
      expect(plain.pooled.membership.total.value).not.toBeNull();
      expect(result.pooled.membership.total.value).toBeCloseTo((plain.pooled.membership.total.value as number) + 16, 9);
      expect(result.towns.every((r) => r.notComputable === null)).toBe(true);

      // Above the ceiling no small school weight applies, so a blank enrollment changes nothing.
      const over = runCombiner(syntheticParameters(), [A(), withSchool(B(), null, 120)], OPTIONS);
      const baseline = runCombiner(syntheticParameters(), [A(), B()], OPTIONS);
      expect(over.pooled.membership.total.value).toBe(baseline.pooled.membership.total.value);
      expect(over.towns.every((r) => r.notComputable === null)).toBe(true);

      // A school with no name is no school, as on /model: it is dropped, not a blocker.
      const unnamed = runCombiner(syntheticParameters(), [A(), withSchool(B(), null, 40, ' ')], {
        ...OPTIONS,
        pooled_persons_per_square_mile: 40,
      });
      expect(unnamed.pooled.membership.total.value).toBe(plain.pooled.membership.total.value);
    });
  });

  it('blank sparsity: a blank pooled density blocks the pool and is named', () => {
    const result = runCombiner(syntheticParameters(), [A(), B()], {
      ...OPTIONS,
      pooled_persons_per_square_mile: null,
    });

    expect(result.pooled.membership.total.value).toBeNull();
    expect(result.pooled.perPupil.value).toBeNull();
    const refs = collectBlockers(result.pooled.perPupil).map((b) => b.ref);
    expect(refs).toContain('Additional weighting for low population density');
    for (const r of result.towns) {
      expect(r.pooled).toBeNull();
      expect(r.delta).toBeNull();
      expect(r.notComputable).toMatch(/population density/);
      // Each member's own density was supplied, so today still computes.
      expect(r.today).not.toBeNull();
    }
  });

  it('the pooled Act 84 decrease names Act 84 Sec. 3(g)(1) as its source, in words the snapshot holds, not an assumption', () => {
    const snapshot = readFileSync(
      join(dirname(fileURLToPath(import.meta.url)), '..', 'statute', '2026-10-22', 'act-2024-183-secs-16-17-25.txt'),
      'utf8',
    ).replace(/\s+/g, ' ');
    const result = runCombiner(syntheticParameters({ transition: true }), [A(), B()], { ...OPTIONS, pooled_act84_decrease: 0.02 });
    const nodes: string[] = [];
    for (const t of result.townTrees) {
      walk(t.pooled.billedRate, (n) => {
        if (n.label === 'Fiscal year 2025 Act 84 homestead rate decrease') nodes.push(n.explanation);
      });
    }
    expect(nodes.length).toBeGreaterThan(0);
    for (const text of nodes) {
      expect(text).toContain('2024 Acts No. 84, Sec. 3(g)(1), added by 2024 Acts No. 183, Sec. 17');
      expect(text).not.toMatch(/an assumption/);
      const quoted = /“([^”]+)”/.exec(text)?.[1] ?? '';
      expect(quoted).toContain('the combined district shall receive the greatest decrease');
      expect(snapshot).toContain(quoted);
    }
  });

  it('no savings: nothing in the result is keyed as a saving', () => {
    const result = runCombiner(syntheticParameters(), [A(), B()], { ...OPTIONS, consolidation_factor: 0.95 });
    const keys: string[] = [];
    JSON.stringify(result, (key, value) => {
      keys.push(key);
      return value;
    });
    expect(keys.filter((k) => /saving/i.test(k))).toEqual([]);
  });

  it('labels its assumptions and says the engine can differ from published rates', () => {
    const result = runCombiner(syntheticParameters({ transition: true }), [A(), B()], {
      ...OPTIONS,
      consolidation_factor: 0.9,
      pooled_act84_decrease: 0.02,
    });

    const byKey = new Map(result.assumptions.map((a) => [a.key, a]));
    expect(byKey.get('consolidation_factor')?.value).toBe(0.9);
    expect(byKey.get('pooled_act84_decrease')?.value).toBe(0.02);
    // The start follows 2024 Acts No. 84, Sec. 3(g)(1), added by 2024 Acts No. 183, Sec. 17 (owner decision on PR #172,
    // 2026-12-20); the old rationale said the snapshotted text did not say what a newly formed district would get.
    const act84 = byKey.get('pooled_act84_decrease')?.rationale ?? '';
    expect(act84).toContain('2024 Acts No. 84, Sec. 3(g)(1), added by 2024 Acts No. 183, Sec. 17');
    expect(act84).toContain('the greatest decrease under the section available to any of the merged districts');
    expect(act84).toContain('starts at the largest FY2025 decrease of the members');
    expect(act84).not.toMatch(/does not say what a newly formed district/);
    // The page's caveat says the same in plain words (was "...which starts at 0 because no published figure exists
    // for a district that has not been formed").
    const transition = result.caveats.find((c) => c.startsWith('This year the Act 84 transition')) ?? '';
    expect(transition).toBe(
      'This year the Act 84 transition lowers some districts’ rates. Each member keeps its own decrease today. ' +
        'The pooled district uses the decrease set on this page. It starts at the largest decrease of the districts ' +
        'combined, because the law gives a combined district that decrease.',
    );
    for (const a of result.assumptions) expect(a.rationale.length).toBeGreaterThan(40);
    expect(result.caveats.some((c) => /differ/.test(c) && /published/.test(c))).toBe(true);
    // 3,400,000 x 0.9 = 3,060,000.
    expect(result.pooled.spending.value).toBeCloseTo(3_060_000, 6);
    // Every row here has a rate today, so the caveat explains the change.
    expect(result.towns.every((r) => r.today !== null)).toBe(true);
    expect(result.caveats[0]).toMatch(/the change shown comes from pooling/);
  });

  it('does not claim a change comes from pooling when no row has a rate today', () => {
    // Members without their own density cannot be weighted, so no rate today
    // is worked out (as in the real build). The pooled side still computes.
    const noDensity = (entity: string, pupils: number, spending: number, town: string) =>
      member(entity, { ...k5Only(entity, pupils), persons_per_square_mile: null }, spending, [[town, 1]]);
    const result = runCombiner(syntheticParameters(), [noDensity('ud/a', 100, 1_000_000, 'town/a'), noDensity('ud/b', 200, 2_400_000, 'town/b')], OPTIONS);

    expect(result.towns.every((r) => r.today === null)).toBe(true);
    expect(result.towns.every((r) => r.pooled !== null)).toBe(true);
    const joined = result.caveats.join(' ');
    expect(joined).not.toMatch(/comes from pooling/);
    expect(joined).not.toMatch(/Both sides/);
    expect(result.caveats[0]).toMatch(/No rate today was worked out/);
    expect(result.caveats[0]).toMatch(/cannot be compared with the published rates/);
  });

  it('says a missing common level of appraisal is not on file', () => {
    const noCla = member('ud/a', k5Only('ud/a', 100), 1_000_000, [['town/a', null]]);
    const result = runCombiner(syntheticParameters(), [noCla, B()], OPTIONS);
    const why = row(result, 'town/a').notComputable ?? '';
    expect(why).toMatch(/common level of appraisal is not on file/);
    expect(why).not.toMatch(/appraisal was not published/);
  });

  it('golden: two artificial Slate Valley members pool to the published FY2026 rates', () => {
    // What overlaps with model/goldens/ud-slate-valley-62-fy2026.yaml, read
    // from the fixture itself: total education spending (27,080,580), the
    // published weighted long-term membership (2,341.66), the statewide
    // average (13,497), the Act 84 decrease (0), every town's CLA, and the
    // expected per pupil spending, equalized rate and six billed rates.
    //
    // What does NOT overlap, and is made up here: the fixture has no grade
    // bands and Slate Valley has no member districts in the build data. So
    // the 2,341.66 weighted pupils are split into two members as K-5 pupils
    // (weight 0, no poverty, EL or State-placed pupils, 120 persons/sq mi so
    // no sparsity or small-school weight), the same in FY2025 and FY2026,
    // with spending split unevenly. The pool then has exactly Slate Valley's
    // weighted membership and spending, and must reproduce its rates.
    const golden = parseYaml(
      readFileSync(join(here, '..', 'goldens', 'ud-slate-valley-62-fy2026.yaml'), 'utf8'),
    ) as {
      inputs: {
        weighted_membership_published: number;
        education_spending: number;
        statewide_average_per_pupil: number;
        act84_transition: { fy2025_rate_decrease: number };
        towns: Array<{ town: string; cla: number }>;
      };
      expected: {
        per_weighted_pupil: number;
        equalized_homestead_rate: number;
        town_rates: Array<{ town: string; billed_rate: number }>;
      };
      tolerance: { rates: number };
    };
    const params = parseParameterSet(
      parseYaml(readFileSync(join(here, '..', 'parameters', 'fy2026.yaml'), 'utf8')),
    );

    const totalPupils = golden.inputs.weighted_membership_published;
    const aPupils = 1_000;
    const aSpending = 10_000_000;
    const decrease = golden.inputs.act84_transition.fy2025_rate_decrease;
    const towns = golden.inputs.towns.map((t) => [t.town, t.cla] as const);
    const members = [
      member('ud/slate-valley-part-a', k5Only('a', aPupils, [2025, 2026]), aSpending, towns.slice(0, 3), decrease),
      member(
        'ud/slate-valley-part-b',
        k5Only('b', totalPupils - aPupils, [2025, 2026]),
        golden.inputs.education_spending - aSpending,
        towns.slice(3),
        decrease,
      ),
    ];

    const result = runCombiner(params, members, {
      consolidation_factor: 1,
      pooled_act84_decrease: decrease,
      pooled_persons_per_square_mile: 120,
      statewide_average_per_pupil: golden.inputs.statewide_average_per_pupil,
      town_districts: {},
    });

    expect(result.pooled.membership.total.value).toBeCloseTo(totalPupils, 6);
    expect(Math.abs((result.pooled.perPupil.value as number) - golden.expected.per_weighted_pupil)).toBeLessThanOrEqual(0.005);
    expect(result.towns).toHaveLength(6);
    for (const expected of golden.expected.town_rates) {
      const r = row(result, expected.town);
      expect(
        Math.abs((r.pooled?.equalizedRate.value as number) - golden.expected.equalized_homestead_rate),
      ).toBeLessThanOrEqual(golden.tolerance.rates + 1e-12);
      expect(
        Math.abs((r.pooled?.billedRate.value as number) - expected.billed_rate),
        `${expected.town} pooled billed rate`,
      ).toBeLessThanOrEqual(golden.tolerance.rates + 1e-12);
    }
  });

  describe('the engine context and per-town rate trees on the result', () => {
    const run = (name: string) => {
      const scenario = SCENARIOS[name];
      if (!scenario) throw new Error(`no scenario ${name}`);
      return runCombiner(syntheticParameters({ transition: true }), scenario.members, scenario.opts);
    };
    const SHARED = 'rate blends more than one district';

    it('returns the context the nodes were built in, so tags can be read and written against it', () => {
      const result = run('twoDistrictPool');
      expect(result.ctx).toBeDefined();
      expect(result.ctx.tags).toBeInstanceOf(Map);
      expect(tagOf(result.ctx, result.pooled.perPupil)).toEqual({ step: 'spending_town', key: 'spend.per_pupil' });
      const t = { step: 'result', key: 'result.per_pupil' } as const;
      const fresh = input(result.ctx, 'A node built after the run', 1, 'count');
      expect(tagOf(result.ctx, fresh)).toBeUndefined();
      expect(tag(result.ctx, fresh, t)).toBe(fresh);
      expect(tagOf(result.ctx, fresh)).toEqual(t);
    });

    it('keeps a tree for every computed town, the same objects its row holds', () => {
      const result = run('twoDistrictPool');
      expect(result.townTrees.map((t) => t.town)).toEqual(result.towns.map((r) => r.town));
      expect(result.townTrees).toHaveLength(2);
      for (const tree of result.townTrees) {
        const r = row(result, tree.town);
        expect(r.today).toBe(tree.today);
        expect(r.pooled).toBe(tree.pooled);
        expect(tree.today?.billedRate.value).not.toBeNull();
        expect(tree.pooled.billedRate.value).not.toBeNull();
      }
    });

    it('keeps the tree of a blank rate, though its row drops it', () => {
      const result = run('nullGradeCount');
      const b = row(result, 'town/b');
      expect(b.pooled).toBeNull();
      expect(b.today).toBeNull();
      expect(b.notComputable).not.toBeNull();
      const tree = result.townTrees.find((t) => t.town === 'town/b');
      expect(tree).toBeDefined();
      expect(tree?.pooled.billedRate.value).toBeNull();
      expect(tree?.today?.billedRate.value).toBeNull();
      // Town A's own district is whole, so its today side computes while the pool does not.
      const a = result.townTrees.find((t) => t.town === 'town/a');
      expect(a?.today?.billedRate.value).not.toBeNull();
      expect(a?.pooled.billedRate.value).toBeNull();
      expect(row(result, 'town/a').pooled).toBeNull();
      expect(result.townTrees.map((t) => t.town)).toEqual(['town/a', 'town/b']);
    });

    it('has no tree for a town two districts serve when one of them is not in the pool, only a row that says why', () => {
      // Q30: the sharedTown scenario's pool now holds both districts that serve town/shared, so it
      // gets a pooled tree. With a third serving district outside the pool, it still has none.
      const scenario = SCENARIOS['sharedTown']!;
      const result = runCombiner(syntheticParameters({ transition: true }), scenario.members, {
        ...scenario.opts,
        town_districts: { 'town/shared': ['ud/a', 'ud/b', 'ud/c'] },
      });
      const shared = row(result, 'town/shared');
      expect(shared.notComputable).toContain(SHARED);
      expect(shared.today).toBeNull();
      expect(shared.pooled).toBeNull();
      expect(result.townTrees.map((t) => t.town)).toEqual(['town/a', 'town/b']);
    });

    it('has a pooled tree and no today tree for a town every serving district joins', () => {
      const result = run('sharedTown');
      expect(result.townTrees.map((t) => t.town)).toEqual(['town/a', 'town/shared', 'town/b']);
      const tree = result.townTrees.find((t) => t.town === 'town/shared');
      expect(tree?.today).toBeNull();
      expect(tree?.pooled).toBe(row(result, 'town/shared').pooled);
    });

    it('has one tree per town that is not shared, in every scenario', () => {
      for (const name of Object.keys(SCENARIOS)) {
        const result = run(name);
        const reached = result.towns.filter((r) => !(r.notComputable ?? '').includes(SHARED));
        expect(result.townTrees.map((t) => t.town), name).toEqual(reached.map((r) => r.town));
      }
    });
  });
});

describe('members with AOE’s published weighted amounts (plan 2026-12-19-combiner-rate-today, P2)', () => {
  const LONG_TERM_SOURCE = 'AOE FY2026 weighting file';
  /** A member as the page builds it from AOE's figures: long-term bands, published amounts and counts, no density. */
  const aoeMember = (entity: string, town: string, k5: number, smallSchool: number): CombinerMember => ({
    ...member(entity, k5Only(entity, null), 1_000_000 * (k5 / 100), [[town, 1]]),
    membership: {
      entity,
      adm_years: [],
      long_term: {
        bands: { prekindergarten: 0, kindergarten_through_5: k5, grades_6_through_8: 0, grades_9_through_12: 0 },
        source: LONG_TERM_SOURCE,
        includes_state_placed: true,
      },
      published_weights: {
        grade: { prekindergarten: 0, grades_6_through_8: 0, grades_9_through_12: 0 },
        poverty: 0,
        english_learner: 0,
        sparsity: k5 * 0.1,
        small_school: smallSchool,
        ltwadm: k5 * 1.1 + smallSchool,
        source: LONG_TERM_SOURCE,
      },
      state_placed_fte: null,
      poverty_185_fpl: 0,
      english_learners: 0,
      persons_per_square_mile: null,
      small_schools: [],
      source: 'test fixture',
    },
  });

  it('a member with published weights and counts has a rate today, and no density or count reason', () => {
    const result = runCombiner(syntheticParameters(), [aoeMember('ud/a', 'town/a', 100, 5), aoeMember('ud/b', 'town/b', 200, 0)], {
      ...OPTIONS,
      pooled_persons_per_square_mile: 40,
    });
    for (const m of result.members) {
      expect(m.reasons, m.entity).toEqual([]);
      expect(m.perPupil.value, m.entity).not.toBeNull();
    }
    expect(result.members[0]?.membership.total.value).toBeCloseTo(115, 10);
    for (const r of result.towns) {
      expect(r.today, r.town).not.toBeNull();
      expect(r.delta, r.town).not.toBeNull();
      expect(r.notComputable ?? '', r.town).not.toMatch(/density|poverty|English learner/);
    }
    // The pool carries the members' small-school amounts at 40 people per square mile.
    const carried = collectNodes(result.pooled.membership.total).filter((n) => tagOf(result.ctx, n)?.key === 'sparse.small_school.carried');
    expect(carried.map((n) => n.value)).toEqual([5]);
  });

  it('a member without them keeps today’s density and count reasons', () => {
    const plain = (entity: string, town: string) =>
      member(entity, { ...k5Only(entity, 100), persons_per_square_mile: null, poverty_185_fpl: null, english_learners: null }, 1_000_000, [[town, 1]]);
    const result = runCombiner(syntheticParameters(), [aoeMember('ud/a', 'town/a', 100, 5), plain('ud/b', 'town/b')], {
      ...OPTIONS,
      pooled_persons_per_square_mile: 40,
      pooled_inputs: { state_placed_fte: null, poverty_185_fpl: 10, english_learners: 0 },
    });
    const b = result.members.find((m) => m.entity === 'ud/b');
    expect(b?.reasons.join(' ')).toMatch(/population density \(persons per square mile\) is blank/);
    expect(b?.reasons.join(' ')).toMatch(/pupils at or below 185 percent of the federal poverty level was not published/);
    expect(b?.reasons.join(' ')).toMatch(/English learner pupils was not published/);
    expect(row(result, 'town/b').today).toBeNull();
    expect(row(result, 'town/a').today).not.toBeNull();
    // One member lacks published weights: the pool carries no small-school amount.
    expect(collectNodes(result.pooled.membership.total).filter((n) => tagOf(result.ctx, n)?.key === 'sparse.small_school.carried')).toEqual([]);
  });

  // A member with only some parts published counts as not published: it needs the density, the
  // counts and its schools for the parts that are worked out. Synthetic weights: sparsity 0.05 at
  // 36-55 per square mile, small school 0.2 under 100 enrolled, ceiling 55.
  const NO_PARTS = {
    grade: { prekindergarten: null, grades_6_through_8: null, grades_9_through_12: null },
    poverty: null,
    english_learner: null,
    sparsity: null,
    small_school: null,
  } as const;
  const partlyPublished = (
    entity: string,
    town: string,
    k5: number,
    parts: Partial<Omit<PublishedWeights, 'ltwadm' | 'source'>>,
    rest: Partial<MembershipInput> = {},
  ): CombinerMember => {
    const base = aoeMember(entity, town, k5, 0);
    return {
      ...base,
      membership: {
        ...base.membership,
        published_weights: { ...NO_PARTS, ...parts, ltwadm: k5, source: LONG_TERM_SOURCE },
        ...rest,
      },
    };
  };

  it('a member with only poverty published keeps the density and English learner reasons', () => {
    const q = partlyPublished('ud/q', 'town/q', 100, { poverty: 7 }, { persons_per_square_mile: null, english_learners: null });
    const result = runCombiner(syntheticParameters(), [aoeMember('ud/a', 'town/a', 100, 5), q], {
      ...OPTIONS,
      pooled_persons_per_square_mile: 40,
    });
    const member = result.members.find((m) => m.entity === 'ud/q');
    expect(member?.perPupil.value).toBeNull();
    expect(member?.reasons).toContain(
      'ud/q: population density (persons per square mile) is blank, so the sparsity and small school weights cannot be worked out.',
    );
    expect(member?.reasons).toContain('ud/q: the count of English learner pupils was not published.');
  });

  it('a member with small school not published names its school with no enrollment', () => {
    const p = partlyPublished(
      'ud/p',
      'town/p',
      100,
      { grade: { prekindergarten: 0, grades_6_through_8: 0, grades_9_through_12: 0 }, poverty: 0, english_learner: 0, sparsity: 10 },
      { persons_per_square_mile: 40, small_schools: [{ name: 'Hill School', average_two_year_enrollment: null }] },
    );
    const result = runCombiner(syntheticParameters(), [aoeMember('ud/a', 'town/a', 100, 5), p], {
      ...OPTIONS,
      pooled_persons_per_square_mile: 40,
    });
    const member = result.members.find((m) => m.entity === 'ud/p');
    // Without the blank school it would silently be 100 + 10 = 110.
    expect(member?.membership.total.value).toBeNull();
    expect(member?.reasons).toContain(
      'ud/p: the small school Hill School has no average two-year enrollment, so its small school weight cannot be worked out.',
    );
  });

  it('a pool with a member whose small school is not published carries nothing and weights the member’s school', () => {
    const r = partlyPublished(
      'ud/r',
      'town/r',
      200,
      { grade: { prekindergarten: 0, grades_6_through_8: 0, grades_9_through_12: 0 }, poverty: 0, english_learner: 0, sparsity: 20 },
      { persons_per_square_mile: 40, small_schools: [{ name: 'Hill School', average_two_year_enrollment: 80 }] },
    );
    const result = runCombiner(syntheticParameters(), [aoeMember('ud/a', 'town/a', 100, 5), r], {
      ...OPTIONS,
      pooled_persons_per_square_mile: 40,
    });
    // The member alone: 200 + published sparsity 20 + Hill School 80 x 0.2 = 16.
    expect(result.members.find((m) => m.entity === 'ud/r')?.membership.total.value).toBeCloseTo(236, 10);
    // The pool: 300 pupils + sparsity 300 x 0.05 = 15 + Hill School 16. Carrying ud/a's 5 instead
    // would give 320; dropping the school would give 315.
    const pooled = collectNodes(result.pooled.membership.total);
    expect(result.pooled.membership.total.value).toBeCloseTo(331, 10);
    expect(pooled.filter((n) => tagOf(result.ctx, n)?.key === 'sparse.small_school.carried')).toEqual([]);
    const school = pooled.filter((n) => n.label === 'Additional weighting for the small school Hill School');
    expect(school.map((n) => n.value)).toEqual([16]);
  });
});

/** Every node under `root` (root included), each once. */
function collectNodes(root: CombinerResult['pooled']['membership']['total']): Array<typeof root> {
  const seen = new Map<string, typeof root>();
  const go = (n: typeof root) => {
    if (seen.has(n.id)) return;
    seen.set(n.id, n);
    n.inputs.forEach(go);
  };
  go(root);
  return [...seen.values()];
}
