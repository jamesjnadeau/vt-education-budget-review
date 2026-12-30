import { describe, expect, it } from 'vitest';

import { buildDraftWorkbook } from './build.ts';
import { checkCells, formulaRules, starts } from './starts.test-support.ts';

const BOXES = ['prek-1', 'k5-1', 'g68-1', 'g912-1', 'prek-2', 'k5-2', 'g68-2', 'g912-2', 'state-placed', 'econ', 'el'];
const ADJUSTED_BOXES = ['econ-prior', 'el-prior'];

// The first 11 starts carry no State figures (example, 5 years, 5 projected).
const all = starts();
const plain = all.filter((s) => s.input.stateLoad === null);

describe('Students and Weights sheets', () => {
  it('has starts without State figures', () => {
    expect(plain.length).toBe(11);
  });

  for (const start of plain) {
    describe(start.name, () => {
      const book = buildDraftWorkbook(start.input);

      it('names the sheets by step', () => {
        expect(book.sheets.slice(1, 3).map((s) => s.name)).toEqual(['2 Students', '3 Weights']);
      });

      it('matches the site unchanged', () => {
        expect(checkCells(start, book)).toEqual([]);
      });

      const adjusted = start.input.mode.kind === 'live' && start.input.mode.adjusted;
      const boxes = adjusted ? [...BOXES, ...ADJUSTED_BOXES] : BOXES;
      it.each(boxes)('matches the site when %s is blank, 0 or +7', (box) => {
        const was = Number(start.input.scenario[box] ?? '0');
        expect(checkCells(start, book, { [`box.${box}`]: null })).toEqual([]);
        expect(checkCells(start, book, { [`box.${box}`]: 0 })).toEqual([]);
        expect(checkCells(start, book, { [`box.${box}`]: was + 7 })).toEqual([]);
      });

      it('follows the formula rules', () => {
        expect(formulaRules(book)).toEqual([]);
      });
    });
  }
});
