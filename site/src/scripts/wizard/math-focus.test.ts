import { describe, expect, it } from 'vitest';

import type { StepKey } from '@vt-budget/model';

import { stepRows, type FormulaRow } from './formula.ts';
import { focusView, LINE_MAX_ROWS, rowUsesBox } from './math-focus.ts';
import { WIZARD_STEPS } from './steps.ts';
import { treeMatrix, type MatrixScenario } from './tree-matrix.ts';

const matrix = treeMatrix();

function scenarioNamed(name: string): MatrixScenario {
  const found = matrix.find((s) => s.name === name);
  if (found === undefined) throw new Error(`no scenario named ${name}`);
  return found;
}

const NONE: ReadonlySet<string> = new Set();
const rows = (s: MatrixScenario, step: StepKey): FormulaRow[] => stepRows(s.ctx, s.roots, step, NONE);
const names = (list: readonly FormulaRow[]): string[] => list.map((r) => r.name);

const example = scenarioNamed('example set');
const fy2027 = scenarioNamed('FY2027 file');

describe('focusView', () => {
  it('shows every row, with no link and no line, when no box is selected', () => {
    const students = rows(example, 'students');
    const view = focusView(students, { selected: null, showAll: false });
    expect(view.narrowed).toBe(false);
    expect(view.shown).toEqual(students);
    expect(view.hiddenCount).toBe(0);
    expect(view.line).toBe(false);
    expect(view.related.size).toBe(0);
  });

  it('narrows the Students step to the rows a year box feeds', () => {
    const students = rows(example, 'students');
    const view = focusView(students, { selected: 'k5-2', showAll: false });
    expect(view.narrowed).toBe(true);
    expect(names(view.shown)).toEqual(['K–5 average', 'students counted', 'students entered, both years']);
    expect(view.hiddenCount).toBe(3);
    expect(view.related.size).toBe(3);
    expect(view.line).toBe(true);
  });

  it('keeps every row, and the same related rows and line, when the reader asks for all of the math', () => {
    const students = rows(example, 'students');
    const view = focusView(students, { selected: 'k5-2', showAll: true });
    expect(view.narrowed).toBe(true);
    expect(view.shown).toEqual(students);
    expect(view.hiddenCount).toBe(0);
    expect(view.related.size).toBe(3);
    expect(view.line).toBe(true);
  });

  it('narrows to one row for the State-placed box', () => {
    const view = focusView(rows(example, 'students'), { selected: 'state-placed', showAll: false });
    expect(names(view.shown)).toEqual(['students counted']);
    expect(view.line).toBe(true);
  });

  it('leaves the panel alone for a box that feeds no row (blank capital reserve)', () => {
    const state = rows(example, 'state_figure');
    const view = focusView(state, { selected: 'capital-reserve', showAll: false });
    expect(view.narrowed).toBe(false);
    expect(view.shown).toEqual(state);
    expect(view.hiddenCount).toBe(0);
    expect(view.line).toBe(false);
  });

  it('leaves the panel alone for a box on no row of the step', () => {
    const view = focusView(rows(example, 'extra_weight'), { selected: 'econ-prior', showAll: false });
    expect(view.narrowed).toBe(false);
    expect(view.hiddenCount).toBe(0);
  });

  it('hides nothing when the box feeds every row of the step (statewide average, example set: 6 of 6)', () => {
    const state = rows(example, 'state_figure');
    expect(state).toHaveLength(6);
    const view = focusView(state, { selected: 'statewide-avg', showAll: false });
    expect(view.narrowed).toBe(false);
    expect(view.shown).toEqual(state);
    expect(view.line).toBe(false);
  });

  it('narrows 8 of 10 State figure rows for the statewide average, but draws no line for more than 4 rows', () => {
    const state = rows(fy2027, 'state_figure');
    const view = focusView(state, { selected: 'statewide-avg', showAll: false });
    expect(view.narrowed).toBe(true);
    expect(view.shown).toHaveLength(8);
    expect(view.hiddenCount).toBe(2);
    expect(view.line).toBe(false);
  });

  it('draws the line for exactly 4 rows (the Act 84 box) and not for 5', () => {
    expect(LINE_MAX_ROWS).toBe(4);
    const state = rows(fy2027, 'state_figure');
    const act84 = focusView(state, { selected: 'act84-decrease', showAll: false });
    expect(act84.related.size).toBe(4);
    expect(act84.line).toBe(true);
    const five = state.filter((r) => r.boxes.includes('statewide-avg')).slice(0, 5);
    // Five rows that all use the box, among six rows in all: narrowed, and one row too many for a line.
    const sixRows = [...five, ...state.filter((r) => !r.boxes.includes('statewide-avg'))];
    const view = focusView(sixRows, { selected: 'statewide-avg', showAll: false });
    expect(view.related.size).toBe(5);
    expect(view.narrowed).toBe(true);
    expect(view.line).toBe(false);
  });

  it('selects the sparsity row for the density box even where no node rests on it', () => {
    const sparse = rows(example, 'sparse_small');
    expect(sparse.every((r) => !r.boxes.includes('density'))).toBe(true);
    const view = focusView(sparse, { selected: 'density', showAll: false });
    expect(view.narrowed).toBe(true);
    expect(view.shown.map((r) => r.key)).toEqual(['sparse.weight']);
  });

  it('does not narrow when the density box feeds all 3 rows of the blank-density step', () => {
    const blank = scenarioNamed('FY2027 file, every box blank');
    const sparse = rows(blank, 'sparse_small');
    expect(sparse).toHaveLength(3);
    expect(focusView(sparse, { selected: 'density', showAll: false }).narrowed).toBe(false);
  });

  it('adds up, for every scenario, step and box: shown + hidden is every row; narrowing means some row is used and some is not', () => {
    for (const s of matrix) {
      for (const step of WIZARD_STEPS) {
        if (step.id === 'start') continue;
        const all = rows(s, step.id as StepKey);
        for (const box of step.boxes) {
          for (const showAll of [false, true]) {
            const view = focusView(all, { selected: box, showAll });
            const where = `${s.name}: ${step.id}/${box}/${showAll}`;
            expect(view.shown.length + view.hiddenCount, where).toBe(all.length);
            const used = all.filter((r) => rowUsesBox(r, box));
            expect(view.narrowed, where).toBe(used.length >= 1 && used.length < all.length);
            expect(view.related.size, where).toBe(view.narrowed ? used.length : 0);
            if (!view.narrowed) expect(view.hiddenCount, where).toBe(0);
            if (view.narrowed && !showAll) expect(view.shown, where).toEqual(used);
          }
        }
      }
    }
  });
});
