import { describe, expect, it } from 'vitest';

import { buildDraftWorkbook } from './build.ts';
import { evaluate } from './evaluate.test-support.ts';
import { checkCells, formulaRules, starts } from './starts.test-support.ts';

const BOXES = ['fy2025-spending', 'foundation-rate', 'foundation-yield', 'spending', 'cla', 'econ', 'el', 'prek-2', 'density'];
const YEARS = [2030, 2031, 2032, 2033, 2034];

// State starts carry the State's own counts; the compare sheet is checked on the typed and projected starts.
const typed = starts().filter((s) => s.input.stateLoad === null && s.input.includeCompare);
// Each start runs on both pages: /model/ has a Result sheet, /model/foundation/ has none.
const withCompare = typed.flatMap((s) => [s, { ...s, name: `${s.name} (foundation page)`, input: { ...s.input, page: 'foundation_best_guess' as const } }]);

const isError = (v: unknown): boolean => typeof v === 'string' && v.startsWith('#');

describe('New formula sheet', () => {
  it('has starts with the compare card', () => {
    expect(withCompare.length).toBeGreaterThan(0);
  });

  it('is not built without the compare card', () => {
    const none = starts().find((s) => !s.input.includeCompare);
    if (none === undefined) return;
    expect(buildDraftWorkbook(none.input).sheets.some((s) => s.name.endsWith('New formula'))).toBe(false);
  });

  for (const start of withCompare) {
    describe(start.name, () => {
      const book = buildDraftWorkbook(start.input);
      const sheet = book.sheets[book.sheets.length - 1]!;

      it('is named by step and starts with the not-law line', () => {
        const expected = start.input.page === 'funding_taxes' ? '8 New formula' : '7 New formula';
        expect(sheet.name).toBe(expected);
        const first = sheet.rows[1]?.[0];
        expect(first?.style).toBe('data');
        expect(first?.value).toBe('This is not law yet.');
      });

      it('matches the site unchanged', () => {
        expect(checkCells(start, book)).toEqual([]);
      });

      it.each(BOXES)('matches the site when %s is blank, 0, x1.1 or x3', (box) => {
        const was = Number(start.input.scenario[box] ?? '') || 1;
        expect(checkCells(start, book, { [`box.${box}`]: null })).toEqual([]);
        expect(checkCells(start, book, { [`box.${box}`]: 0 })).toEqual([]);
        expect(checkCells(start, book, { [`box.${box}`]: was * 1.1 })).toEqual([]);
        expect(checkCells(start, book, { [`box.${box}`]: was * 3 })).toEqual([]);
      });

      it('matches the site when the yield is negative', () => {
        expect(checkCells(start, book, { 'box.foundation-yield': -5 })).toEqual([]);
      });

      it('gives #N/A for the gap in 2030 to 2033 when FY2025 spending is blank, and a payment in 2034', () => {
        const got = evaluate(book, { 'box.fy2025-spending': null });
        for (const y of YEARS.slice(0, 4)) expect(got(`compare.gap@${y}`)).toBe('#N/A');
        expect(typeof got('compare.payment@2034')).toBe('number');
        expect(typeof got('compare.formula_payment@2034')).toBe('number');
      });

      it('gives #N/A for the extra spending per pupil in every year when the yield is blank', () => {
        const got = evaluate(book, { 'box.foundation-yield': null });
        // The extra part of the rate needs the yield; the extra spending per pupil does not.
        for (const y of YEARS) expect(got(`compare.extra_part_equalized@${y}`)).toBe('#N/A');
        for (const y of YEARS) expect(isError(got(`compare.billed_rate@${y}`))).toBe(true);
      });

      it('changes nothing when the statewide rate is blank and the box held the base rate', () => {
        const base = evaluate(book)('law.tax.homestead_base_rate') as number;
        const held = evaluate(book, { 'box.foundation-rate': base });
        const blank = evaluate(book, { 'box.foundation-rate': null });
        for (const y of YEARS) expect(blank(`compare.billed_rate@${y}`)).toBe(held(`compare.billed_rate@${y}`));
        expect(blank('compare.rate_used')).toBe(base);
      });

      it('follows the formula rules', () => {
        expect(formulaRules(book)).toEqual([]);
      });
    });
  }
});
