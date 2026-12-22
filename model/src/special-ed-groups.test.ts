import { describe, expect, it } from 'vitest';

import {
  AIR_EXHIBIT_13_SHARES,
  AIR_GROUPS,
  DISABILITY_TYPES,
  TYPE_GROUPS,
  airLowerBounds,
  groupRanges,
  groupShares,
  groupTotals,
  type DisabilityType,
  type IdeaCell,
  type IdeaCounts,
} from './special-ed-groups.ts';

function counts(total: IdeaCell, over: Partial<Record<DisabilityType, IdeaCell>> = {}): IdeaCounts {
  const by_type = Object.fromEntries(DISABILITY_TYPES.map((t) => [t, 0])) as Record<DisabilityType, IdeaCell>;
  return { school_age_total: total, by_type: { ...by_type, ...over } };
}

describe('the type-to-group table', () => {
  it('covers all 13 IDEA types once, with the group sizes Exhibit 12 shows', () => {
    expect(DISABILITY_TYPES).toHaveLength(13);
    const size = (g: string) => DISABILITY_TYPES.filter((t) => TYPE_GROUPS[t].air === g).length;
    expect(AIR_GROUPS.map(size)).toEqual([3, 3, 5, 2]);
  });
  it('keeps Act 73 and AIR apart where Exhibit 12 does', () => {
    expect(TYPE_GROUPS.visual_impairment).toEqual({ air: 'medium', act73: 'C' });
    expect(TYPE_GROUPS.emotional_disturbance).toEqual({ air: 'high', act73: 'B' });
    expect(TYPE_GROUPS.other_health_impairment).toEqual({ air: 'low', act73: 'B' });
  });
});

describe('groupRanges', () => {
  it('is exact when every cell is a count', () => {
    const r = groupRanges(counts(14, { specific_learning_disability: 6, autism: 5, multiple_disabilities: 1, developmental_delay: 2 }));
    expect(r.consistent).toBe(true);
    expect(r.groups.low).toEqual({ min: 6, max: 6, exact: true });
    expect(r.groups.medium).toEqual({ min: 2, max: 2, exact: true });
    expect(r.groups.high).toEqual({ min: 5, max: 5, exact: true });
    expect(r.groups.very_high).toEqual({ min: 1, max: 1, exact: true });
  });

  it('turns a hidden cell into at least 1 and at most what the total leaves over', () => {
    // 20 students; shown: SLD 8 (low), autism 5 (high). Hidden: multiple disabilities (very high).
    const r = groupRanges(counts(20, { specific_learning_disability: 8, autism: 5, multiple_disabilities: 'suppressed' }));
    expect(r.groups.very_high).toEqual({ min: 1, max: 7, exact: false });
    // The other groups have no hidden cell, so they stay exact.
    expect(r.groups.low.exact).toBe(true);
    expect(r.groups.high.exact).toBe(true);
  });

  it('leaves room for the other hidden cells to be at least 1 each', () => {
    // 10 students, 3 shown (SLD). Two hidden: autism (high) and deaf-blindness (very high); 7 left over for both.
    const r = groupRanges(counts(10, { specific_learning_disability: 3, autism: 'suppressed', deaf_blindness: 'suppressed' }));
    expect(r.groups.high).toEqual({ min: 1, max: 6, exact: false });
    expect(r.groups.very_high).toEqual({ min: 1, max: 6, exact: false });
  });

  it('gives no upper end when the district total is itself hidden', () => {
    const r = groupRanges(counts('suppressed', { autism: 'suppressed' }));
    expect(r.groups.high).toEqual({ min: 1, max: null, exact: false });
  });

  it('counts a flagged or not-reported cell as at least 0, not 1', () => {
    const r = groupRanges(counts(5, { autism: 'flagged', specific_learning_disability: 5 }));
    expect(r.groups.high).toEqual({ min: 0, max: 0, exact: false });
    const n = groupRanges(counts('not_reported', { autism: 'not_reported' }));
    expect(n.groups.high).toEqual({ min: 0, max: null, exact: false });
  });

  it('reports a file that disagrees with itself instead of inventing an upper end', () => {
    // 10 students, 10 shown, yet two cells are hidden (each at least 1).
    const r = groupRanges(counts(10, { specific_learning_disability: 10, autism: 'suppressed', deaf_blindness: 'suppressed' }));
    expect(r.consistent).toBe(false);
    expect(r.groups.high).toEqual({ min: 1, max: null, exact: false });
  });
});

describe('airLowerBounds', () => {
  it('returns the four minimums in the formula order', () => {
    expect(airLowerBounds(counts(30, { specific_learning_disability: 9, developmental_delay: 'suppressed', autism: 4, deaf_blindness: 'suppressed' }))).toEqual([9, 1, 4, 1]);
  });
});

describe('statewide shares', () => {
  it('rounds the way Exhibit 13 prints', () => {
    const byType = Object.fromEntries(DISABILITY_TYPES.map((t) => [t, 0])) as Record<DisabilityType, number>;
    byType.specific_learning_disability = 579;
    byType.developmental_delay = 120;
    byType.autism = 289;
    byType.multiple_disabilities = 12;
    const shares = groupShares(groupTotals(byType));
    expect(shares).toEqual(AIR_EXHIBIT_13_SHARES);
  });
});
