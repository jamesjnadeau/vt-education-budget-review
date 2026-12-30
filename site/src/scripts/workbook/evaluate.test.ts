import { describe, expect, it } from 'vitest';

import { evaluate } from './evaluate.test-support.ts';
import type { Cell, Workbook } from './types.ts';

const entry = (id: string, value: string | number | null): Cell => ({ style: 'entry', id, value });
const calc = (id: string, formula: string): Cell => ({ style: 'result', id, formula });

/** Two sheets: inputs on "In", formulas on "Out" (a formula reads only its own sheet's cells, so some are carried). */
function book(ins: Cell[], outs: Cell[]): Workbook {
  return { sheets: [{ name: 'In', widths: [10], rows: ins.map((c) => [c]) }, { name: 'Out', widths: [10], rows: outs.map((c) => [c]) }] };
}

describe('evaluate', () => {
  it('a blank entry reads as blank: IF(ISBLANK(a),NA(),a*2) is #N/A', () => {
    const b = book([entry('a', null)], [calc('r', 'IF(ISBLANK({a}),NA(),{a}*2)')]);
    expect(evaluate(b)('r')).toBe('#N/A');
    expect(evaluate(b, { a: 4 })('r')).toBe(8);
  });

  it('SUM over a range holding #N/A is #N/A', () => {
    const b = book([entry('p', 1)], [calc('x', 'NA()'), calc('y', '{p}+1'), calc('s', 'SUM({x}:{y})')]);
    expect(evaluate(b)('s')).toBe('#N/A');
  });

  it('IF does not read the branch it does not take', () => {
    const b = book(
      [entry('flag', 'no'), entry('good', 7)],
      [calc('bad', 'NA()'), calc('r', 'IF({flag}="yes",{bad},{good})')],
    );
    expect(evaluate(b)('r')).toBe(7);
    expect(evaluate(b, { flag: 'yes' })('r')).toBe('#N/A');
  });

  it('ROUNDUP(ROUND(x,6),0) rounds up to a dollar as the site does', () => {
    const b = book([], [calc('r', 'ROUNDUP(ROUND(12000000*1.1,6),0)')]);
    expect(evaluate(b)('r')).toBe(13200000);
  });

  it('ROUNDUP goes away from zero (Math.round would not)', () => {
    const b = book([], [calc('a', 'ROUNDUP(1.1,0)'), calc('b', 'ROUNDUP(-1.1,0)'), calc('c', 'ROUNDUP(1.5,0)'), calc('d', 'ROUNDUP(1.234,2)')]);
    const v = evaluate(b);
    expect([v('a'), v('b'), v('c'), v('d')]).toEqual([2, -2, 2, 1.24]);
  });

  it('blank against zero differ; equal numbers and two blanks do not', () => {
    const f = 'IF(AND(ISBLANK({a})=ISBLANK({b}),{a}={b}),"no","yes")';
    const run = (a: number | null, bb: number | null): unknown => evaluate(book([entry('a', a), entry('b', bb)], [calc('r', f)]))('r');
    expect(run(null, null)).toBe('no');
    expect(run(null, 0)).toBe('yes');
    expect(run(0, null)).toBe('yes');
    expect(run(5, 5)).toBe('no');
  });

  it('changes replace an entry; null makes it blank', () => {
    const b = book([entry('a', 3)], [calc('r', 'IF(ISBLANK({a}),"blank",{a})')]);
    expect(evaluate(b)('r')).toBe(3);
    expect(evaluate(b, { a: null })('r')).toBe('blank');
  });

  it('TRIM, COUNT, COUNTA, MAX, MIN and AVERAGE follow the spreadsheet rules', () => {
    const b = book(
      [entry('a', 2), entry('b', null), entry('c', ' hi ')],
      [
        calc('t', 'TRIM({c})'),
        calc('tb', 'TRIM({b})'),
        calc('n', 'COUNT({a}:{c})'),
        calc('na', 'COUNTA({a}:{c})'),
        calc('mx', 'MAX({a},5)'),
        calc('mn', 'MIN({a},5)'),
        calc('av', 'AVERAGE({a},{b},4)'),
      ],
    );
    const v = evaluate(b);
    expect([v('t'), v('tb'), v('n'), v('na'), v('mx'), v('mn'), v('av')]).toEqual(['hi', '', 1, 2, 5, 2, 3]);
  });
});
