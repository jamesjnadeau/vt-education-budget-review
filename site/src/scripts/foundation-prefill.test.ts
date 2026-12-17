import { describe, expect, it } from 'vitest';

import type { PrefillSpending } from './adm-prefill.ts';
import { fy2025SpendingFill, sumPredecessorSpending } from './foundation-prefill.ts';

const spend = (value: number): PrefillSpending => ({ value, pupils: 100, pupil_measure: 'long_term_weighted_adm' });

describe('fy2025SpendingFill', () => {
  it('fills the box with the whole-dollar figure and says where it is from', () => {
    expect(fy2025SpendingFill(spend(12_000_000))).toEqual({ value: '12000000', note: 'from the AOE figure for FY2025' });
  });

  it('says FY2025 and gives no pupil count', () => {
    const { note } = fy2025SpendingFill({ value: 12_000_000, pupils: 1234.5, pupil_measure: 'equalized_pupils' });
    expect(note).toMatch(/FY2025/);
    expect(note).not.toMatch(/1,?234|pupil/i);
  });

  it('treats a stated 0 (or a negative or non-finite figure) like no figure', () => {
    const blank = { value: '', note: 'not available from AOE for FY2025; field left blank' };
    expect(fy2025SpendingFill(spend(0))).toEqual(blank);
    expect(fy2025SpendingFill(spend(-5))).toEqual(blank);
    expect(fy2025SpendingFill(spend(Number.NaN))).toEqual(blank);
  });

  it('leaves the box blank, and says so, when AOE has no FY2025 figure', () => {
    expect(fy2025SpendingFill(undefined)).toEqual({
      value: '',
      note: 'not available from AOE for FY2025; field left blank',
    });
  });
});

describe('sumPredecessorSpending', () => {
  const spending = {
    'town/a': { '2025': spend(1_000_000), '2024': spend(900_000) },
    'town/b': { '2025': spend(2_500_000) },
    'town/c': { '2024': spend(800_000) },
    'town/d': { '2025': spend(0) },
  };

  it('sums the old districts’ FY2025 figures when every one has one above 0', () => {
    expect(sumPredecessorSpending(['town/a', 'town/b'], spending)).toEqual({
      value: 3_500_000,
      note: 'a sum of 2 old districts',
    });
  });

  it('counts one old district as one', () => {
    expect(sumPredecessorSpending(['town/a'], spending)?.note).toBe('a sum of 1 old district');
  });

  it('gives no sum when one old district has no FY2025 figure', () => {
    expect(sumPredecessorSpending(['town/a', 'town/c'], spending)).toBeNull();
    expect(sumPredecessorSpending(['town/a', 'town/missing'], spending)).toBeNull();
  });

  it('gives no sum when one figure is 0', () => {
    expect(sumPredecessorSpending(['town/a', 'town/d'], spending)).toBeNull();
  });

  it('gives no sum for an empty list', () => {
    expect(sumPredecessorSpending([], spending)).toBeNull();
  });
});
