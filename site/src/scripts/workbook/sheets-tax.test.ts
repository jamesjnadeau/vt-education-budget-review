import { describe, expect, it } from 'vitest';

import { buildDraftWorkbook } from './build.ts';
import { evaluate } from './evaluate.test-support.ts';
import { checkCells, formulaRules, starts } from './starts.test-support.ts';
import { finalRateId } from './sheets-tax.ts';

const BOXES = ['spending', 'cla', 'statewide-avg', 'capital-reserve', 'bond-exclusion', 'act84-decrease'];
// Old money is not in the typed starts, so these boxes need a number to scale.
const FALLBACK: Record<string, number> = { 'capital-reserve': 100000, 'bond-exclusion': 80000 };

// Example, FY2025 to FY2028 with the adjusted FY2026, and five projected: none carries State figures.
const plain = starts().filter((s) => s.input.stateLoad === null);

describe('Spending, State figure and Result sheets', () => {
  it('has starts without State figures', () => {
    expect(plain.length).toBe(11);
  });

  it('puts at least one start above the excess line when spending is tripled', () => {
    const above = plain.filter((start) => {
      const book = buildDraftWorkbook(start.input);
      const spending = Number(start.input.scenario['spending']);
      const excess = evaluate(book, { 'box.spending': spending * 3 })('state.excess');
      return typeof excess === 'number' && excess > 0;
    });
    expect(above.length).toBeGreaterThan(0);
  });

  it('makes the paused FY2025 excess spending a plain data cell of 0 with the paused note', () => {
    const start = plain.find((s) => s.input.mode.kind === 'live' && s.input.mode.year === 2025 && !s.input.mode.adjusted);
    expect(start).toBeDefined();
    const book = buildDraftWorkbook(start!.input);
    expect(checkCells(start!, book)).toEqual([]);
    const found = book.sheets.flatMap((s) => s.rows.flatMap((r) => r.map((c, i) => ({ c, note: r[i + 1] })))).filter((x) => x.c?.id === 'state.excess');
    expect(found.length).toBe(1);
    const cell = found[0]!.c!;
    expect(cell.value).toBe(0);
    expect('formula' in cell).toBe(false);
    expect(cell.nodes).toContain('state.excess');
    expect(String(found[0]!.note?.value)).toBe('This rule is paused this year, so nothing is added.');
  });

  for (const start of plain) {
    describe(start.name, () => {
      const book = buildDraftWorkbook(start.input);

      it('names the sheets by step', () => {
        expect(book.sheets.slice(3, 6).map((s) => s.name)).toEqual(['5 Spending', '6 State figure', '7 Result']);
      });

      it('matches the site unchanged', () => {
        expect(checkCells(start, book)).toEqual([]);
      });

      it.each(BOXES)('matches the site when %s is blank, 0, x1.1 or x3', (box) => {
        const was = Number(start.input.scenario[box] ?? '') || FALLBACK[box] || 1;
        expect(checkCells(start, book, { [`box.${box}`]: null })).toEqual([]);
        expect(checkCells(start, book, { [`box.${box}`]: 0 })).toEqual([]);
        expect(checkCells(start, book, { [`box.${box}`]: was * 1.1 })).toEqual([]);
        expect(checkCells(start, book, { [`box.${box}`]: was * 3 })).toEqual([]);
      });

      it('matches the site with old money only in one box or in both', () => {
        const cap = 'box.capital-reserve';
        const bond = 'box.bond-exclusion';
        expect(checkCells(start, book, { [cap]: 100000, [bond]: null })).toEqual([]);
        expect(checkCells(start, book, { [cap]: null, [bond]: 80000 })).toEqual([]);
        expect(checkCells(start, book, { [cap]: 100000, [bond]: 80000 })).toEqual([]);
        expect(checkCells(start, book, { [cap]: 100000, [bond]: 80000, 'box.spending': 36000000 })).toEqual([]);
      });

      it('gives an error where the site has no billed rate when the appraisal ratio is 0', () => {
        const billed = evaluate(book, { 'box.cla': 0 })('result.billed');
        expect(typeof billed === 'string' && billed.startsWith('#')).toBe(true);
      });

      it('gives #N/A all the way down when the density is blank', () => {
        expect(checkCells(start, book, { 'box.density': null })).toEqual([]);
        const got = evaluate(book, { 'box.density': null });
        expect(got('5 Spending:sparse.weighted_total')).toBe('#N/A');
        expect(got('spend.per_pupil')).toBe('#N/A');
        expect(got('result.billed')).toBe('#N/A');
      });

      it('has the Act 84 rows only when the year has the transition', () => {
        const ids = book.sheets[4]!.rows.flatMap((r) => r.map((c) => c?.id));
        const has = ids.includes('state.act84_floor');
        expect(has).toBe(finalRateId(start.input) === 'state.act84_floor');
        expect(has).toBe(start.input.computed.parameters.parameters.has('tax.transition.phase_out_share'));
        expect(ids.includes('state.equalized')).toBe(true);
      });

      it('follows the formula rules', () => {
        expect(formulaRules(book)).toEqual([]);
      });
    });
  }
});
