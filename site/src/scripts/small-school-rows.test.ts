import { describe, expect, it } from 'vitest';
import { SMALL_SCHOOL_CAP } from '@vt-budget/model';
import { decodeScenario } from './share-link.ts';
import {
  CAP_NOTE,
  canAddRow,
  nextRowLabel,
  ownNameBoxFor,
  readSchoolRows,
  removeRowValues,
  rowCountFor,
  rowId,
  rowNumbers,
  rowParam,
  rowsInScenario,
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

describe('removeRowValues', () => {
  const three = [
    { name: 'Alder', enrollment: '10' },
    { name: 'Birch', enrollment: '20' },
    { name: 'Cedar', enrollment: '30' },
  ];

  it('removes row 2 of 3: row 3 moves up into row 2 and the list is one shorter', () => {
    expect(removeRowValues(three, 2)).toEqual([
      { name: 'Alder', enrollment: '10' },
      { name: 'Cedar', enrollment: '30' },
    ]);
  });
  it('removes the last row: nothing moves, the list is one shorter', () => {
    expect(removeRowValues(three, 3)).toEqual([
      { name: 'Alder', enrollment: '10' },
      { name: 'Birch', enrollment: '20' },
    ]);
  });
  it('removes row 2 of 10: rows 3..10 each move up one', () => {
    const ten = rowNumbers().map((n) => ({ name: `S${n}`, enrollment: String(n * 10) }));
    const out = removeRowValues(ten, 2);
    expect(out).toHaveLength(9);
    expect(out.map((r) => r.name)).toEqual(['S1', 'S3', 'S4', 'S5', 'S6', 'S7', 'S8', 'S9', 'S10']);
    expect(out[1]).toEqual({ name: 'S3', enrollment: '30' });
  });
  it('keeps blank rows as they are (a blank row is a row)', () => {
    const rows = [
      { name: 'Alder', enrollment: '10' },
      { name: '', enrollment: '' },
      { name: 'Cedar', enrollment: '' },
      { name: 'Dogwood', enrollment: '40' },
    ];
    expect(removeRowValues(rows, 3)).toEqual([rows[0], rows[1], rows[3]]);
  });
  it('does not change the list it was given', () => {
    const copy = three.map((r) => ({ ...r }));
    removeRowValues(three, 2);
    expect(three).toEqual(copy);
  });
  it('throws for row 1 (it has no Remove button), even when it is the only row', () => {
    expect(() => removeRowValues(three, 1)).toThrow(RangeError);
    expect(() => removeRowValues([{ name: 'Alder', enrollment: '10' }], 1)).toThrow(RangeError);
  });
  it('throws for a row that is not there', () => {
    expect(() => removeRowValues([{ name: 'Alder', enrollment: '10' }], 2)).toThrow(RangeError);
    expect(() => removeRowValues(three, 4)).toThrow(RangeError);
    expect(() => removeRowValues(three, 0)).toThrow(RangeError);
    expect(() => removeRowValues(three, 2.5)).toThrow(RangeError);
  });
});

describe('nextRowLabel', () => {
  it('names row n in both labels', () => {
    expect(nextRowLabel(2)).toEqual({ name: 'Small school 2 name (optional)', enrollment: 'Small school 2: average two-year enrollment' });
    expect(nextRowLabel(10)).toEqual({ name: 'Small school 10 name (optional)', enrollment: 'Small school 10: average two-year enrollment' });
  });
  it('throws for row 1 (its labels are in the page) and past the cap', () => {
    expect(() => nextRowLabel(1)).toThrow(RangeError);
    expect(() => nextRowLabel(11)).toThrow(RangeError);
    expect(() => nextRowLabel(0)).toThrow(RangeError);
  });
});

describe('canAddRow', () => {
  it('is true below the cap and false at or past it', () => {
    for (let n = 1; n < SMALL_SCHOOL_CAP; n++) expect(canAddRow(n), String(n)).toBe(true);
    expect(canAddRow(10)).toBe(false);
    expect(canAddRow(11)).toBe(false);
  });
});

describe('CAP_NOTE', () => {
  it('says the cap in plain words, from SMALL_SCHOOL_CAP', () => {
    expect(CAP_NOTE).toBe('You can add up to 10 small schools.');
    expect(CAP_NOTE).toContain(String(SMALL_SCHOOL_CAP));
  });
});

describe('rowsInScenario', () => {
  it('is the highest row a shared link names, by its name or its enrollment', () => {
    expect(rowsInScenario(decodeScenario('?school_3=Pine'))).toBe(3);
    expect(rowsInScenario(decodeScenario('?enrollment_4=12'))).toBe(4);
    expect(rowsInScenario(decodeScenario('?school=Alder&school_2=Birch&enrollment_7=5'))).toBe(7);
    expect(rowsInScenario(decodeScenario('?enrollment_10=5'))).toBe(10);
  });
  it('is 1 or 0 for a link with only row 1 or no school', () => {
    expect(rowsInScenario(decodeScenario('?school=Alder&enrollment=40'))).toBe(1);
    expect(rowsInScenario(decodeScenario('?density=20'))).toBe(0);
    expect(rowsInScenario({})).toBe(0);
  });
  it('ignores a row past the cap (the link reader drops it)', () => {
    expect(rowsInScenario(decodeScenario('?school_11=Late'))).toBe(0);
  });
});
