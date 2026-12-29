import { describe, expect, it } from 'vitest';
import { addressOf, resolveRefs } from './refs.js';
import type { Cell, Row, Workbook } from './types.js';

const blank = (): Row => [{ style: 'label', value: 'x' }];
const withId = (id: string, extra: Partial<Cell> = {}): Cell => ({ style: 'data', id, ...extra });

/** Sheet "One" with ids a (B4), b (B9); sheet "4 Sparse areas" with id far (B14). */
function book(): Workbook {
  const one: Row[] = [blank(), blank(), blank(), [null, withId('a', { value: 1 })]];
  while (one.length < 8) one.push(blank());
  one.push([null, withId('b', { value: 2 })]);
  const sparse: Row[] = [];
  while (sparse.length < 13) sparse.push(blank());
  sparse.push([null, withId('far', { value: 3 })]);
  return {
    sheets: [
      { name: 'One', widths: [10, 10], rows: one },
      { name: '4 Sparse areas', widths: [10, 10], rows: sparse },
    ],
  };
}

function withFormula(formula: string, sheet = 0): Workbook {
  const b = book();
  const sheets = b.sheets.map((s, i) =>
    i === sheet ? { ...s, rows: [...s.rows, [{ style: 'result', formula } as Cell]] } : s,
  );
  return { sheets };
}

const lastFormula = (b: Workbook, sheet: number): string | undefined => {
  const rows = b.sheets[sheet]!.rows;
  return rows[rows.length - 1]![0]!.formula;
};

describe('addressOf', () => {
  it('gives 1-based row and col and the sheet name', () => {
    expect(addressOf(book(), 'a')).toEqual({ sheet: 'One', row: 4, col: 2 });
    expect(addressOf(book(), 'far')).toEqual({ sheet: '4 Sparse areas', row: 14, col: 2 });
  });
  it('throws on an unknown id, naming it', () => {
    expect(() => addressOf(book(), 'nope')).toThrow(/nope/);
  });
});

describe('resolveRefs', () => {
  it('turns a same-sheet {a} into B4', () => {
    expect(lastFormula(resolveRefs(withFormula('{a}*2')), 0)).toBe('B4*2');
  });
  it("turns another sheet's id into a quoted sheet address", () => {
    expect(lastFormula(resolveRefs(withFormula('{far}+1')), 0)).toBe("'4 Sparse areas'!B14+1");
  });
  it('turns SUM({a}:{b}) into SUM(B4:B9)', () => {
    expect(lastFormula(resolveRefs(withFormula('SUM({a}:{b})')), 0)).toBe('SUM(B4:B9)');
  });
  it('leaves cells without formulas alone and does not mutate the input', () => {
    const d = withFormula('{a}');
    const out = resolveRefs(d);
    expect(lastFormula(d, 0)).toBe('{a}');
    expect(out.sheets[0]!.rows[3]![1]).toEqual(withId('a', { value: 1 }));
  });
  it('throws on an unknown id, naming it', () => {
    expect(() => resolveRefs(withFormula('{ghost}+1'))).toThrow(/ghost/);
  });
  it('throws on a repeated id, naming it', () => {
    const b = book();
    const dup: Workbook = {
      sheets: [b.sheets[0]!, { ...b.sheets[1]!, rows: [...b.sheets[1]!.rows, [withId('a')]] }],
    };
    expect(() => resolveRefs(dup)).toThrow(/"?a"?.*(repeat|duplicate|twice|more than once)|(repeat|duplicate|twice|more than once).*\ba\b/i);
  });
  it('throws on a range across two sheets, naming both ids', () => {
    expect(() => resolveRefs(withFormula('SUM({a}:{far})'))).toThrow(/a.*far/);
  });
  it('throws on a sheet name over 31 characters, naming it', () => {
    const long = 'x'.repeat(32);
    expect(() => resolveRefs({ sheets: [{ name: long, widths: [], rows: [] }] })).toThrow(long);
  });
});
