/**
 * The long-term count input (plan 2026-12-19-combinable-districts, Q33): a member fed AOE's
 * already-averaged long-term counts by band, in place of yearly counts. The bands are used as
 * published; no yearly count is made up from them.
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
} from './index.ts';
import { syntheticParameters } from './testing/synthetic.ts';

const BANDS: LongTermBands = { prekindergarten: 10, kindergarten_through_5: 100, grades_6_through_8: 60, grades_9_through_12: 40 };
const SOURCE = 'AOE FY2026 weighting file';

function longTerm(entity: string, bands = BANDS, includes = true): MembershipInput {
  return {
    entity,
    adm_years: [],
    long_term: { bands, source: SOURCE, includes_state_placed: includes },
    state_placed_fte: null,
    poverty_185_fpl: 40,
    english_learners: 8,
    persons_per_square_mile: 120,
    small_schools: [],
    source: 'test fixture',
  };
}

function yearly(entity: string, bands = BANDS, statePlaced: number | null = 0): MembershipInput {
  return {
    entity,
    adm_years: [2025, 2026].map((fiscal_year) => ({ fiscal_year, ...bands })),
    state_placed_fte: statePlaced,
    poverty_185_fpl: 40,
    english_learners: 8,
    persons_per_square_mile: 120,
    small_schools: [],
    source: 'test fixture',
  };
}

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

function byKey(ctx: ReturnType<typeof createContext>, root: CalcNode, key: string): CalcNode[] {
  return walk(root).filter((n) => tagOf(ctx, n)?.key === key);
}

describe('the long-term count input', () => {
  it('a member with long_term bands gives the same weighted membership as one whose two window years both equal those bands and has 0 State-placed', () => {
    const params = syntheticParameters();
    const a = computeWeightedMembership(createContext(params), longTerm('ud/a'));
    const b = computeWeightedMembership(createContext(params), yearly('ud/b'));
    expect(a.total.value).not.toBeNull();
    expect(a.total.value).toBe(b.total.value);
    expect(a.longTermMembership.value).toBe(b.longTermMembership.value);
    expect(a.gradeWeightTotal.value).toBe(b.gradeWeightTotal.value);
  });

  it('reads no adm_years when long_term is given, and names long_term.source on each band node', () => {
    const ctx = createContext(syntheticParameters());
    const withYears: MembershipInput = {
      ...longTerm('ud/a'),
      adm_years: [{ fiscal_year: 2026, prekindergarten: 999, kindergarten_through_5: 999, grades_6_through_8: 999, grades_9_through_12: 999 }],
    };
    const r = computeWeightedMembership(ctx, withYears);
    expect(r.longTermMembership.value).toBe(210);
    for (const short of ['prek', 'k5', 'g68', 'g912']) {
      const band = byKey(ctx, r.longTermMembership, `students.band.${short}`);
      expect(band, short).toHaveLength(1);
      const leaves = byKey(ctx, band[0]!, `students.band_mean.${short}`);
      expect(leaves, short).toHaveLength(1);
      expect(leaves[0]!.op).toBe('input');
      expect(leaves[0]!.explanation).toContain(`Source: ${SOURCE}.`);
      // The averaging rule's verification status still flows in.
      expect(byKey(ctx, band[0]!, 'students.rule_window')).toHaveLength(1);
    }
    expect(walk(r.longTermMembership).some((n) => n.label.startsWith('FY2026 average daily membership'))).toBe(false);
  });

  it('adds 0 State-placed students, with a note, when includes_state_placed is true', () => {
    const ctx = createContext(syntheticParameters());
    const r = computeWeightedMembership(ctx, { ...longTerm('ud/a'), state_placed_fte: 7 });
    const sp = byKey(ctx, r.longTermMembership, 'students.state_placed');
    expect(sp).toHaveLength(1);
    expect(sp[0]!.value).toBe(0);
    expect(sp[0]!.notes).toContain(
      'State-placed students are already in the Agency of Education’s long-term count for this district, so none are added here.',
    );
    expect(r.longTermMembership.value).toBe(210);

    // Without the flag, the State-placed count is added as before.
    const ctx2 = createContext(syntheticParameters());
    const r2 = computeWeightedMembership(ctx2, { ...longTerm('ud/a', BANDS, false), state_placed_fte: 7 });
    expect(r2.longTermMembership.value).toBe(217);
  });

  it('marks enteredHeadcountBothYears blank with a note, and sets fromLongTermCounts', () => {
    const ctx = createContext(syntheticParameters());
    const r = computeWeightedMembership(ctx, longTerm('ud/a'));
    expect(r.fromLongTermCounts).toBe(true);
    expect(r.enteredHeadcountBothYears.value).toBeNull();
    expect(r.enteredHeadcountBothYears.op).toBe('input');
    expect(r.enteredHeadcountBothYears.notes).toContain('AOE published this district’s two-year average, not each year’s count.');
    expect(tagOf(ctx, r.enteredHeadcountBothYears)?.key).toBe('students.entered');
    // No total reads it.
    expect(r.total.value).not.toBeNull();

    const plain = computeWeightedMembership(createContext(syntheticParameters()), yearly('ud/b'));
    expect(plain.fromLongTermCounts).toBeUndefined();
  });

  it('pools long-term members by summing their bands', () => {
    const params = syntheticParameters();
    const other = { prekindergarten: 1, kindergarten_through_5: 2, grades_6_through_8: 3, grades_9_through_12: 4 };
    const combined = { entity: 'pool', persons_per_square_mile: 120, small_schools: [] };
    const pooled = combineMembership(createContext(params), [longTerm('ud/a'), longTerm('ud/b', other)], combined);
    const summed = computeWeightedMembership(createContext(params), {
      ...longTerm('pool', { prekindergarten: 11, kindergarten_through_5: 102, grades_6_through_8: 63, grades_9_through_12: 44 }),
      // The parts' poverty and English learner counts are summed too.
      poverty_185_fpl: 80,
      english_learners: 16,
    });
    expect(pooled.fromLongTermCounts).toBe(true);
    expect(pooled.longTermMembership.value).toBe(220);
    expect(pooled.total.value).toBe(summed.total.value);
  });

  it('blanks a pool that mixes long-term and yearly members, and says why', () => {
    const ctx = createContext(syntheticParameters());
    const combined = { entity: 'pool', persons_per_square_mile: 120, small_schools: [] };
    const pooled = combineMembership(ctx, [longTerm('ud/a'), yearly('ud/b')], combined);
    expect(pooled.longTermMembership.value).toBeNull();
    expect(pooled.total.value).toBeNull();
    const why =
      'Some of these districts have the State’s long-term counts and some have yearly counts. This page does not add the two kinds together.';
    expect(walk(pooled.longTermMembership).some((n) => n.notes.includes(why))).toBe(true);
  });

  it('North Country UHS on AOE counts: K-5 membership 0, grades 9-12 679.02', () => {
    const ctx = createContext(syntheticParameters());
    const ncuhs = longTerm('ud/north-country-union-high', {
      prekindergarten: 0,
      kindergarten_through_5: 0,
      grades_6_through_8: 0,
      grades_9_through_12: 679.02,
    });
    const r = computeWeightedMembership(ctx, ncuhs);
    expect(byKey(ctx, r.longTermMembership, 'students.band.k5')[0]!.value).toBe(0);
    expect(byKey(ctx, r.longTermMembership, 'students.band.g912')[0]!.value).toBe(679.02);
    expect(r.longTermMembership.value).toBe(679.02);
  });
});
