import { describe, expect, it } from 'vitest';
import { SMALL_SCHOOL_CAP } from '@vt-budget/model';

import { moveRowEstimates, rowFieldOf, shiftEstimateRows, shiftRow } from './small-school-rows.ts';

describe('shiftRow', () => {
  it('keeps rows before the removed one, drops it, and moves later rows up one', () => {
    expect(shiftRow(1, 3)).toBe(1);
    expect(shiftRow(2, 3)).toBe(2);
    expect(shiftRow(3, 3)).toBeNull();
    expect(shiftRow(4, 3)).toBe(3);
    expect(shiftRow(SMALL_SCHOOL_CAP, 2)).toBe(SMALL_SCHOOL_CAP - 1);
  });
  it('only removes rows 2..cap (row 1 has no Remove button)', () => {
    expect(() => shiftRow(1, 1)).toThrow(RangeError);
    expect(() => shiftRow(1, SMALL_SCHOOL_CAP + 1)).toThrow(RangeError);
  });
});

describe('shiftEstimateRows', () => {
  it('removing a middle row (3 of 4): row 4’s mark moves to 3, row 3’s goes, rows 1 and 2 stay', () => {
    expect(shiftEstimateRows(new Set([1, 2, 3, 4]), 3)).toEqual(new Set([1, 2, 3]));
    expect(shiftEstimateRows(new Set([1, 4]), 3)).toEqual(new Set([1, 3]));
    expect(shiftEstimateRows(new Set([3]), 3)).toEqual(new Set());
  });
  it('removing the first added row (2 of 3): row 3’s mark moves to 2, row 1’s stays', () => {
    expect(shiftEstimateRows(new Set([1, 2, 3]), 2)).toEqual(new Set([1, 2]));
    expect(shiftEstimateRows(new Set([1, 3]), 2)).toEqual(new Set([1, 2]));
    expect(shiftEstimateRows(new Set([2]), 2)).toEqual(new Set());
  });
  it('removing the last row leaves the others', () => {
    expect(shiftEstimateRows(new Set([1, 2]), 3)).toEqual(new Set([1, 2]));
  });
  it('does not change the set it is given', () => {
    const marked = new Set([2, 3]);
    shiftEstimateRows(marked, 2);
    expect(marked).toEqual(new Set([2, 3]));
  });
  it('only removes rows 2..cap', () => {
    expect(() => shiftEstimateRows(new Set([1]), 1)).toThrow(RangeError);
  });
});

describe('moveRowEstimates', () => {
  const how = (s: string) => ({ how: s });

  it('moves each later enrollment mark up one row with its note, drops the removed row’s, and leaves other boxes', () => {
    const estimates = new Map([
      ['small-school-enrollment', how('one')],
      ['small-school-enrollment-2', how('two')],
      ['small-school-enrollment-3', how('three')],
      ['small-school-enrollment-4', how('four')],
      ['density', how('d')],
      ['small-school-name-3', how('not an enrollment box')],
    ]);
    moveRowEstimates(estimates, 3);
    expect([...estimates].sort(([a], [b]) => a.localeCompare(b))).toEqual(
      [
        ['density', how('d')],
        ['small-school-enrollment', how('one')],
        ['small-school-enrollment-2', how('two')],
        ['small-school-enrollment-3', how('four')],
        ['small-school-name-3', how('not an enrollment box')],
      ].sort(([a], [b]) => (a as string).localeCompare(b as string)),
    );
  });

  it('removing the first added row (2 of 3) moves row 3’s mark to row 2', () => {
    const estimates = new Map([
      ['small-school-enrollment', how('one')],
      ['small-school-enrollment-3', how('three')],
    ]);
    moveRowEstimates(estimates, 2);
    expect(estimates).toEqual(
      new Map([
        ['small-school-enrollment', how('one')],
        ['small-school-enrollment-2', how('three')],
      ]),
    );
  });

  it('keeps a lower-limit flag with the mark', () => {
    const estimates = new Map<string, { how: string; lowerLimit?: boolean }>([['small-school-enrollment-3', { how: 'x', lowerLimit: true }]]);
    moveRowEstimates(estimates, 2);
    expect(estimates).toEqual(new Map([['small-school-enrollment-2', { how: 'x', lowerLimit: true }]]));
  });
});

describe('rowFieldOf', () => {
  it('names the row and box of a small-school id', () => {
    expect(rowFieldOf('small-school-name')).toEqual({ row: 1, field: 'name' });
    expect(rowFieldOf('small-school-enrollment')).toEqual({ row: 1, field: 'enrollment' });
    expect(rowFieldOf('small-school-name-2')).toEqual({ row: 2, field: 'name' });
    expect(rowFieldOf('small-school-enrollment-10')).toEqual({ row: 10, field: 'enrollment' });
  });
  it('gives null for any other id', () => {
    for (const id of ['density', 'small-school-name-1', 'small-school-enrollment-11', 'small-school-rows', '', 'small-school-name-02']) {
      expect(rowFieldOf(id), id).toBeNull();
    }
  });
});
