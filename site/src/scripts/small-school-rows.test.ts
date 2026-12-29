import { describe, expect, it } from 'vitest';
import { SMALL_SCHOOL_CAP } from '@vt-budget/model';
import {
  ownNameBoxFor,
  readSchoolRows,
  rowCountFor,
  rowId,
  rowNumbers,
  rowParam,
  slotBoxes,
} from './small-school-rows.ts';

describe('rowId', () => {
  it('keeps the bare id for row 1', () => {
    expect(rowId('small-school-name', 1)).toBe('small-school-name');
  });
  it('suffixes rows 2 to the cap', () => {
    expect(rowId('small-school-name', 2)).toBe('small-school-name-2');
    expect(rowId('small-school-enrollment', 10)).toBe('small-school-enrollment-10');
  });
  it('throws outside 1..cap', () => {
    expect(() => rowId('x', 0)).toThrow(RangeError);
    expect(() => rowId('x', 11)).toThrow(RangeError);
    expect(() => rowId('x', 1.5)).toThrow(RangeError);
  });
});

describe('rowParam', () => {
  it('keeps the bare param for row 1', () => {
    expect(rowParam('school', 1)).toBe('school');
    expect(rowParam('enrollment', 1)).toBe('enrollment');
  });
  it('uses an underscore suffix for later rows', () => {
    expect(rowParam('school', 3)).toBe('school_3');
    expect(rowParam('enrollment', 10)).toBe('enrollment_10');
  });
  it('throws outside 1..cap', () => {
    expect(() => rowParam('school', 0)).toThrow(RangeError);
    expect(() => rowParam('school', 11)).toThrow(RangeError);
  });
});

describe('rowNumbers', () => {
  it('is 1..cap', () => {
    expect(rowNumbers()).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
    expect(rowNumbers()).toHaveLength(SMALL_SCHOOL_CAP);
  });
});

describe('slotBoxes', () => {
  it('maps every slot to its box id', () => {
    const boxes = slotBoxes('x');
    expect(Object.keys(boxes)).toHaveLength(10);
    expect(boxes.small_school_enrollment).toBe('x');
    expect(boxes.small_school_enrollment_2).toBe('x-2');
    expect(boxes.small_school_enrollment_10).toBe('x-10');
  });
  it('uses the given base', () => {
    expect(slotBoxes('combiner-enrollment').small_school_enrollment_3).toBe('combiner-enrollment-3');
  });
});

describe('readSchoolRows', () => {
  const read = (names: Record<number, string | null>, enr: Record<number, number | null> = {}) =>
    readSchoolRows({ name: (r) => names[r] ?? null, enrollment: (r) => enr[r] ?? null });

  it('returns nothing when no row is named', () => {
    expect(read({})).toEqual([]);
  });
  it('skips a blank-named row 2 and keeps row 3 with row: 3', () => {
    expect(read({ 1: 'A', 2: '', 3: 'C' }, { 1: 10, 2: 20, 3: 30 })).toEqual([
      { row: 1, name: 'A', enrollment: 10 },
      { row: 3, name: 'C', enrollment: 30 },
    ]);
  });
  it('skips a name of only spaces', () => {
    expect(read({ 1: '   ', 2: 'B' }, { 1: 5, 2: 6 })).toEqual([{ row: 2, name: 'B', enrollment: 6 }]);
  });
  it('keeps a named row with null enrollment', () => {
    expect(read({ 1: 'A' })).toEqual([{ row: 1, name: 'A', enrollment: null }]);
  });
  it('trims the name', () => {
    expect(read({ 1: '  Mill School ' })[0]!.name).toBe('Mill School');
  });
  it('ignores rows past the cap', () => {
    const rows = readSchoolRows({ name: () => 'S', enrollment: () => 1 });
    expect(rows).toHaveLength(10);
    expect(rows.map((r) => r.row)).toEqual(rowNumbers());
  });
});

describe('rowCountFor', () => {
  it('is 0 when none', () => {
    expect(rowCountFor(() => false)).toBe(0);
  });
  it('is the highest true row, across a gap', () => {
    expect(rowCountFor((r) => r === 1 || r === 3)).toBe(3);
  });
  it('is the cap when all are true', () => {
    expect(rowCountFor(() => true)).toBe(10);
  });
});

describe('ownNameBoxFor', () => {
  it('maps each enrollment box to its own row’s name box', () => {
    expect(ownNameBoxFor('small-school-enrollment')).toBe('small-school-name');
    for (let n = 2; n <= 10; n++) expect(ownNameBoxFor(`small-school-enrollment-${n}`)).toBe(`small-school-name-${n}`);
  });
  it('is null for anything else', () => {
    for (const id of ['small-school-enrollment-1', 'small-school-enrollment-0', 'small-school-enrollment-11', 'small-school-enrollment-02', 'small-school-enrollment-', 'small-school-name', 'small-school-name-2', 'density', '']) {
      expect(ownNameBoxFor(id), id).toBeNull();
    }
  });
});
