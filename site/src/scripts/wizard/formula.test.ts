import { describe, expect, it } from 'vitest';

import { STEP_KEYS, tagOf, walk, type CalcNode, type StepKey } from '@vt-budget/model';

import { stepRows, type FormulaRow, type Term } from './formula.ts';
import { WIZARD_STEPS } from './steps.ts';
import { treeMatrix, type MatrixScenario } from './tree-matrix.ts';

const matrix = treeMatrix();

function scenarioNamed(name: string): MatrixScenario {
  const found = matrix.find((s) => s.name === name);
  if (found === undefined) throw new Error(`no scenario named ${name}`);
  return found;
}

/** Every node under the scenario's roots, by id. */
function nodesById(scenario: MatrixScenario): Map<string, CalcNode> {
  const byId = new Map<string, CalcNode>();
  for (const root of scenario.roots) walk(root, (n) => void byId.set(n.id, n));
  return byId;
}

const NONE: ReadonlySet<string> = new Set();

function rows(scenario: MatrixScenario, step: StepKey, blank: ReadonlySet<string> = NONE): FormulaRow[] {
  return stepRows(scenario.ctx, scenario.roots, step, blank);
}

/** The one row of a step whose node carries `key`. */
function rowKeyed(scenario: MatrixScenario, step: StepKey, key: string, blank: ReadonlySet<string> = NONE): FormulaRow {
  const found = rows(scenario, step, blank).filter((r) => r.key === key);
  expect(found, `${scenario.name}: ${step} rows keyed ${key}`).toHaveLength(1);
  return found[0] as FormulaRow;
}

/** The value of the node a term points at. Only `input` terms carry it; the rest are read from the tree. */
function termValue(byId: ReadonlyMap<string, CalcNode>, term: Term): number | null {
  const node = byId.get(term.nodeId);
  if (node === undefined) throw new Error(`term points at ${term.nodeId}, which is not in the tree`);
  return node.value;
}

/** What the row's operator makes of its terms' values. */
function recombine(operator: FormulaRow['operator'], values: readonly number[]): number {
  switch (operator) {
    case '+':
      return values.reduce((a, b) => a + b, 0);
    case '−':
      return (values[0] as number) - (values[1] as number);
    case '×':
      return values.reduce((a, b) => a * b, 1);
    case '÷':
      return (values[0] as number) / (values[1] as number);
    case 'average':
      return values.reduce((a, b) => a + b, 0) / values.length;
    case 'larger':
      return Math.max(...values);
    case 'value':
      throw new Error('a value row has no terms to recombine');
  }
}

/**
 * The boxes the "every box blank" scenarios leave empty: every number box and
 * the small school's name. The year and source pickers and the town picker
 * always hold a choice.
 */
const EVERY_BOX_BLANK: ReadonlySet<string> = new Set(
  WIZARD_STEPS.filter((s) => s.id !== 'start')
    .flatMap((s) => s.boxes)
    .filter((id) => id !== 'cla-town'),
);

describe('the worked example', () => {
  const example = scenarioNamed('worked example');
  const byId = nodesById(example);

  it('opens the students step with the prekindergarten average of the two years', () => {
    // (10 + 20) / 2 = 15
    const stepRowsHere = rows(example, 'students');
    expect(stepRowsHere.length).toBeGreaterThan(0);
    const first = stepRowsHere[0] as FormulaRow;
    expect(first.key).toBe('students.band_mean.prek');
    expect(first.operator).toBe('average');
    expect(first.terms.map((t) => t.kind)).toEqual(['input', 'input']);
    expect(first.terms.map((t) => (t.kind === 'input' ? [t.value, t.box] : null))).toEqual([
      [10, 'prek-1'],
      [20, 'prek-2'],
    ]);
    expect(first.resultValue).toBe(15);
    expect(first.resultText).toBe('15.0');
    expect(first.needs).toBeNull();
  });

  it('adds the four grade groups and the State-placed students into 315 students counted', () => {
    // 15 + 150 + 75 + 75 + 0 = 315
    const total = rowKeyed(example, 'students', 'students.total');
    expect(total.operator).toBe('+');
    expect(total.terms).toHaveLength(5);
    expect(total.terms.map((t) => t.kind)).toEqual(['local', 'local', 'local', 'local', 'input']);
    expect(total.terms.map((t) => termValue(byId, t))).toEqual([15, 150, 75, 75, 0]);
    const placed = total.terms[4] as Term;
    // A typed 0 is a number, not a blank.
    expect(placed).toMatchObject({ kind: 'input', value: 0, text: '0.0', box: 'state-placed' });
    expect(total.resultValue).toBe(315);
    expect(total.name).toBe('students counted');
  });

  it('divides spending by the 483 weighted students carried from the sparse-areas step', () => {
    // 3,370,000 / 483 = 6,977.2257
    const perPupil = rowKeyed(example, 'spending_town', 'spend.per_pupil');
    expect(perPupil.operator).toBe('÷');
    const [spending, weighted] = perPupil.terms as [Term, Term];
    expect(spending).toMatchObject({ kind: 'input', value: 3_370_000, text: '$3,370,000', box: 'spending' });
    expect(weighted).toMatchObject({ kind: 'carried', fromStep: 'sparse_small', text: '483.0', name: 'weighted students' });
    expect(termValue(byId, weighted)).toBe(483);
    expect(perPupil.resultValue).toBeCloseTo(6977.2257, 4);
    expect(perPupil.resultText).toBe('$6,977');
  });

  it('ends with one row: the equalized rate over the appraisal ratio, 1 / 0.8 = 1.25', () => {
    const result = rows(example, 'result');
    expect(result).toHaveLength(1);
    const billed = result[0] as FormulaRow;
    expect(billed.key).toBe('result.billed');
    expect(billed.operator).toBe('÷');
    const [equalized, ratio] = billed.terms as [Term, Term];
    expect(equalized).toMatchObject({ kind: 'carried', fromStep: 'state_figure' });
    expect(termValue(byId, equalized)).toBe(1);
    expect(ratio).toMatchObject({ kind: 'carried', fromStep: 'spending_town' });
    expect(termValue(byId, ratio)).toBe(0.8);
    expect(billed.resultValue).toBe(1.25);
    expect(billed.resultText).toBe('$1.2500');
  });

  it('shows a weight from the law as a law chip with its citation', () => {
    // 75 grades 6-8 students x 0.5 = 37.5
    const g68 = rowKeyed(example, 'extra_weight', 'weights.grade.g68');
    expect(g68.operator).toBe('×');
    const [band, weight] = g68.terms as [Term, Term];
    expect(band).toMatchObject({ kind: 'carried', fromStep: 'students', text: '75.0' });
    const lawNode = byId.get(weight.nodeId) as CalcNode;
    const parameter = lawNode.parameters[0];
    expect(parameter).toBeDefined();
    expect(weight).toEqual({
      kind: 'law',
      nodeId: lawNode.id,
      text: '0.5',
      name: 'grades 6-8 weight',
      citation: parameter?.citation.statute,
      verified: parameter?.citation.verified,
    });
    expect(weight.kind === 'law' && weight.citation).not.toBe('');
    expect(g68.resultValue).toBe(37.5);
  });

  it('marks excess spending as never below 0', () => {
    // 6,977 - 24,000 is below 0, so excess spending is 0.
    const excess = rowKeyed(example, 'state_figure', 'state.excess');
    expect(excess.operator).toBe('−');
    expect(excess.hint).toBe('clamped_at_0');
    expect(excess.resultValue).toBe(0);
  });

  it('gives each node one row, children before parents', () => {
    for (const step of STEP_KEYS) {
      const ids = rows(example, step).map((r) => r.nodeId);
      expect(new Set(ids).size, step).toBe(ids.length);
    }
    const order = rows(example, 'state_figure').map((r) => r.key);
    expect(order).toEqual([
      'state.threshold',
      'state.excess',
      'state.plus_excess',
      'state.vs_yield',
      'state.adjustment',
      'state.equalized',
    ]);
  });
});

describe('rule checks', () => {
  const example = scenarioNamed('worked example');

  it('folds the weighted total into the row before the floor, with the floor rule as a badge', () => {
    const sparse = rows(example, 'sparse_small');
    expect(sparse.map((r) => r.key)).not.toContain('sparse.weighted_total');
    const beforeFloor = rowKeyed(example, 'sparse_small', 'sparse.before_floor');
    expect(beforeFloor.badges).toEqual(['rule checked, adds nothing (whether the hold harmless floor applies)']);
    // The folded node and the row it folds into carry the same number.
    expect(beforeFloor.resultValue).toBe(example.result.membership.total.value);
  });

  it('folds each grade band into its average, with the averaging rule as a badge', () => {
    const students = rows(example, 'students');
    expect(students.filter((r) => r.key.startsWith('students.band.'))).toEqual([]);
    for (const band of ['prek', 'k5', 'g68', 'g912']) {
      const mean = rowKeyed(example, 'students', `students.band_mean.${band}`);
      expect(mean.badges).toEqual(['rule checked, adds nothing (the averaging window)']);
    }
    // The total still points at the folded band nodes themselves.
    const total = rowKeyed(example, 'students', 'students.total');
    const keys = total.terms.slice(0, 4).map((t) => tagOf(example.ctx, nodesById(example).get(t.nodeId) as CalcNode)?.key);
    expect(keys).toEqual(['students.band.prek', 'students.band.k5', 'students.band.g68', 'students.band.g912']);
  });

  it('never shows a rule check as a term', () => {
    let terms = 0;
    for (const s of matrix) {
      const byId = nodesById(s);
      for (const step of STEP_KEYS) {
        for (const row of rows(s, step)) {
          for (const term of row.terms) {
            terms += 1;
            const node = byId.get(term.nodeId) as CalcNode;
            expect(tagOf(s.ctx, node)?.hint, `${s.name}: ${row.key}`).not.toBe('rule_check');
          }
        }
      }
    }
    expect(terms).toBeGreaterThan(matrix.length * 40);
  });
});

describe.each(matrix.map((s) => [s.name, s] as const))('every row recombines: %s', (_name, scenario) => {
  const byId = nodesById(scenario);

  it('reproduces each row from its terms, or carries the hint that explains the difference', () => {
    let rowCount = 0;
    for (const step of STEP_KEYS) {
      for (const row of rows(scenario, step)) {
        rowCount += 1;
        const node = byId.get(row.nodeId) as CalcNode;
        expect(row.resultValue, row.key).toBe(node.value);
        if (row.operator === 'value') {
          expect(row.terms, row.key).toEqual([]);
          continue;
        }
        if (row.resultValue === null) continue;
        const values = row.terms.map((t) => termValue(byId, t));
        expect(values, row.key).not.toContain(null);
        const raw = recombine(row.operator, values as number[]);
        if (row.hint === 'clamped_at_0') {
          expect(Math.abs(Math.max(0, raw) - row.resultValue), row.key).toBeLessThanOrEqual(1e-9);
        } else if (row.hint === 'rounded') {
          expect(Math.abs(Math.round(raw * 1000) / 1000 - row.resultValue), row.key).toBeLessThanOrEqual(1e-9);
        } else {
          expect(Math.abs(raw - row.resultValue), `${row.key}: ${raw} vs ${row.resultValue}`).toBeLessThanOrEqual(1e-9);
        }
      }
    }
    // The worked example draws 26 rows; a blank density box turns the sparsity row into a placeholder input (25).
    expect(rowCount).toBeGreaterThanOrEqual(25);
  });
});

describe('blank boxes', () => {
  const blankScenarios = matrix.filter((s) => s.name.includes('every box blank'));

  it('covers the blank scenarios of every year', () => {
    expect(blankScenarios.map((s) => s.name)).toEqual([
      'FY2025 file, every box blank',
      'FY2026 file, every box blank',
      'FY2027 file, every box blank',
      'every box blank',
      'every box blank, adjusted',
    ]);
  });

  it.each(blankScenarios.map((s) => [s.name, s] as const))('%s: says which boxes are blank, never "published"', (_name, s) => {
    let blankRows = 0;
    for (const step of STEP_KEYS) {
      const stepped = rows(s, step, EVERY_BOX_BLANK);
      for (const row of stepped) {
        for (const term of row.terms) if (term.kind === 'input' && term.value === null) expect(term.text).toBe('—');
        if (row.resultValue !== null) continue;
        blankRows += 1;
        expect(row.resultText, row.key).toBe('—');
        expect(row.needs, row.key).not.toBeNull();
        expect(row.needs, row.key).toMatch(/ (is|are) blank$/);
        expect(row.needs, row.key).not.toMatch(/published/);
      }
    }
    expect(blankRows).toBeGreaterThan(10);
  });

  it('names the two boxes behind a grade average, and leads with this step\'s own box', () => {
    const s = scenarioNamed('every box blank');
    expect(rowKeyed(s, 'students', 'students.band_mean.prek', EVERY_BOX_BLANK).needs).toBe(
      'Pre-K count for the older year and Pre-K count for the newer year are blank',
    );
    // Per pupil spending rests on 14 blank boxes (spending, the 8 grade boxes, State-placed, the two count
    // boxes, density and the small school's enrollment), so it names three, its own step's first, and counts the rest.
    expect(rowKeyed(s, 'spending_town', 'spend.per_pupil', EVERY_BOX_BLANK).needs).toBe(
      'Education spending, Pre-K count for the older year, K–5 count for the older year and 11 more are blank',
    );
    expect(rowKeyed(s, 'spending_town', 'spend.cla_ratio', EVERY_BOX_BLANK).needs).toBe('Common level of appraisal is blank');
  });

  it('falls back to the engine\'s reason when no blank box explains a missing number', () => {
    const s = scenarioNamed('every box blank');
    const row = rowKeyed(s, 'spending_town', 'spend.cla_ratio');
    expect(row.needs).toBe('your town common level of appraisal was not published in the source document.');
  });

  it('shows a box the engine counts as 0 as "none entered", not as a typed 0', () => {
    const s = scenarioNamed('bonds only');
    const net = rowKeyed(s, 'state_figure', 'state.net_adjustment', new Set(['capital-reserve']));
    const capital = net.terms.find((t) => t.kind === 'input' && t.box === 'capital-reserve');
    expect(capital).toMatchObject({ kind: 'input', value: 0, text: 'none entered (counted as 0)' });
    // The same 0, typed into the box, is just 0.
    const typed = rowKeyed(s, 'state_figure', 'state.net_adjustment').terms.find(
      (t) => t.kind === 'input' && t.box === 'capital-reserve',
    );
    expect(typed).toMatchObject({ value: 0, text: '$0' });
  });

  it('traces a blank density box through the sparsity placeholder', () => {
    const s = scenarioNamed('sparsity none, density blank');
    const before = rowKeyed(s, 'sparse_small', 'sparse.before_floor', new Set(['density', 'small-school-enrollment']));
    expect(before.resultValue).toBeNull();
    expect(before.needs).toBe('People per square mile and Small school enrollment are blank');
    const sparsity = before.terms.find((t) => t.kind === 'input' && t.box === 'density');
    expect(sparsity).toMatchObject({ kind: 'input', value: null, text: '—', name: 'extra for sparse areas' });
  });
});

describe('the tree shapes the review asks about', () => {
  it('draws the older-year poverty and English-learner averages in the adjusted year', () => {
    const s = scenarioNamed('adjusted two-year counts');
    // (25 + 30) / 2 = 27.5 and (4 + 5) / 2 = 4.5
    const poverty = rowKeyed(s, 'extra_weight', 'weights.poverty_count');
    expect(poverty.operator).toBe('average');
    expect(poverty.terms.map((t) => (t.kind === 'input' ? [t.box, t.value] : null))).toEqual([
      ['econ-prior', 25],
      ['econ', 30],
    ]);
    expect(poverty.resultValue).toBe(27.5);
    const english = rowKeyed(s, 'extra_weight', 'weights.english_count');
    expect(english.terms.map((t) => (t.kind === 'input' ? [t.box, t.value] : null))).toEqual([
      ['el-prior', 4],
      ['el', 5],
    ]);
    expect(english.resultValue).toBe(4.5);
    // The weight multiplies the average, carried within the step.
    expect(rowKeyed(s, 'extra_weight', 'weights.poverty').terms[0]).toMatchObject({ kind: 'local', nodeId: poverty.nodeId });
  });

  it.each(['floor on, prior year blank', 'FY2025 file, floor on, prior year blank'])(
    '%s: the floor row says last year\'s membership is blank',
    (name) => {
      const s = scenarioNamed(name);
      const blank = new Set(['prior-year-membership']);
      const floor = rowKeyed(s, 'sparse_small', 'sparse.floor', blank);
      expect(floor.operator).toBe('×');
      expect(floor.resultValue).toBeNull();
      expect(floor.needs).toBe("Last year's membership is blank");
      expect(floor.terms[0]).toMatchObject({ kind: 'input', value: null, text: '—', box: 'prior-year-membership' });
      // With the floor in force the weighted total is a real "larger of", not folded.
      const total = rowKeyed(s, 'sparse_small', 'sparse.weighted_total', blank);
      expect(total.operator).toBe('larger');
      expect(total.needs).toBe("Last year's membership is blank");
    },
  );

  it('shows suspended excess spending as a labeled value, not a formula', () => {
    const s = scenarioNamed('FY2025 file');
    const excess = rowKeyed(s, 'state_figure', 'state.excess');
    expect(excess.operator).toBe('value');
    expect(excess.terms).toEqual([]);
    expect(excess.hint).toBeNull();
    expect(excess.resultValue).toBe(0);
    expect(excess.resultText).toBe('$0');
    expect(excess.explanation).not.toBe('');
  });

  it('marks the Act 84 decrease as rounded', () => {
    // 0.05 x 0.8 = 0.04, over 0.7236 = 0.05528..., rounded to 0.055
    const s = scenarioNamed('FY2026 file');
    const decrease = rowKeyed(s, 'state_figure', 'state.act84_decrease');
    expect(decrease.operator).toBe('÷');
    expect(decrease.hint).toBe('rounded');
    expect(decrease.resultValue).toBe(0.055);
  });
});
