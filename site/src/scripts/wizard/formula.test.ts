import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { describe, expect, it } from 'vitest';
import { parse as parseYaml } from 'yaml';

import {
  computeWeightedMembership,
  createContext,
  exampleDeflator,
  exampleFoundationParameters,
  FOUNDATION_YEARS,
  isUnfilledInput,
  mergeParameterSets,
  STEP_KEYS,
  tagOf,
  walk,
  type CalcNode,
  type DeflatorRecord,
  type ParameterSet,
  type StepKey,
} from '@vt-budget/model';
import { listParameterFiles, loadParameterFile } from '@vt-budget/model/parameters';

import { exampleParameters } from '../model-tool.ts';
import { blankBoxesLine, blockerTarget, stepRows, type FormulaRow, type Term } from './formula.ts';
import { mathMarkup } from './math-view.ts';
import { FULL_STEP_SET, makeStepSet, stepSetFor, type StepSet } from './page-steps.ts';
import {
  BOX_FOR_KEY,
  BOX_FOR_SLOT,
  BOX_LABEL,
  COMPARE_BOXES,
  LAW_GLOSS,
  LAW_NAME,
  LAW_NAME_FALLBACK,
  MODEL_MAPS,
  RULE_NAME,
  RULE_NAME_FALLBACK,
  SHORT_NAME,
  WIZARD_STEPS,
  type FormulaMaps,
} from './steps.ts';
import {
  buildScenario,
  fillBox,
  memberSumTree,
  rebuild,
  treeMatrix,
  type Boxes,
  type MatrixScenario,
  type MemberFigure,
} from './tree-matrix.ts';

const PARAMETERS_DIR = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..', '..', 'model', 'parameters');
const REPO_ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..', '..');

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

/** The value of the node a term points at, read from the tree rather than from the term itself. */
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
    case 'smaller':
      return Math.min(...values);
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
      value: 0.5,
      text: '0.5',
      name: 'grades 6–8 weight',
      key: 'weights.grade.6_through_8',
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
    expect(beforeFloor.badges).toEqual(['rule checked: the floor on a big drop in students is off this year (adds nothing)']);
    // The folded node and the row it folds into carry the same number.
    expect(beforeFloor.resultValue).toBe(example.result.membership.total.value);
  });

  it('folds each grade band into its average, with the averaging rule as a badge', () => {
    const students = rows(example, 'students');
    expect(students.filter((r) => r.key.startsWith('students.band.'))).toEqual([]);
    for (const band of ['prek', 'k5', 'g68', 'g912']) {
      const mean = rowKeyed(example, 'students', `students.band_mean.${band}`);
      expect(mean.badges).toEqual(['rule checked: the law averages two years of counts (adds nothing)']);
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
        } else if (row.hint === 'rounded_up') {
          // Up to a whole dollar, ignoring float noise (12,000,000 x 1.1 is a hair over 13,200,000).
          expect(Math.abs(Math.ceil(raw - Math.max(1e-9, Math.abs(raw) * 1e-12)) - row.resultValue), row.key).toBeLessThanOrEqual(1e-9);
          expect(row.resultValue, row.key).toBe(Math.floor(row.resultValue));
        } else if (row.hint === 'state_rounded_4') {
          expect(Math.abs(Math.round(raw * 1e4) / 1e4 - row.resultValue), row.key).toBeLessThanOrEqual(1e-9);
        } else if (row.hint === 'state_rounded_dollar') {
          expect(Math.abs(Math.round(raw) - row.resultValue), row.key).toBeLessThanOrEqual(1e-9);
        } else {
          expect(Math.abs(raw - row.resultValue), `${row.key}: ${raw} vs ${row.resultValue}`).toBeLessThanOrEqual(1e-9);
        }
      }
    }
    // The worked example draws 26 rows; a blank density box turns the sparsity row into a placeholder input (25).
    // The State's-figures scenario draws 23 (FY2026 file: 30): AOE's published amounts for pre-K, grades
    // 6-8 and 9-12, poverty, English learners and sparsity are inputs, not products, so they draw no rows,
    // and with AOE's long-term counts there is no entered-headcount row.
    expect(rowCount).toBeGreaterThanOrEqual(scenario.name.includes("State's figures") ? 23 : 25);
  });
});

describe('blank boxes', () => {
  const blankScenarios = matrix.filter((s) => s.name.includes('every box blank'));

  it('covers the blank scenarios of every year', () => {
    expect(blankScenarios.map((s) => s.name)).toEqual([
      'FY2025 file, every box blank',
      'FY2026 file, every box blank',
      'FY2027 file, every box blank',
      'FY2028 file, every box blank',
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
      'Pre-K count for the older year and pre-K count for the newer year are blank',
    );
    // Per pupil spending rests on 13 blank boxes (spending, the 8 grade boxes, State-placed, the two count
    // boxes and density), so it names three, its own step's first, and counts the rest.
    expect(rowKeyed(s, 'spending_town', 'spend.per_pupil', EVERY_BOX_BLANK).needs).toBe(
      'Education spending, pre-K count for the older year, K–5 count for the older year and 10 more are blank',
    );
    expect(rowKeyed(s, 'spending_town', 'spend.cla_ratio', EVERY_BOX_BLANK).needs).toBe('Common level of appraisal is blank');
  });

  it('lower-cases every label but the first, unless it starts with a short form or a name', () => {
    expect(blankBoxesLine(['cla', 'statewide-avg'])).toBe(
      'Common level of appraisal and statewide average spending per student are blank',
    );
    expect(blankBoxesLine(['statewide-avg', 'state-placed', 'k5-2'])).toBe(
      'Statewide average spending per student, State-placed students and K–5 count for the newer year are blank',
    );
    expect(blankBoxesLine(['spending', 'act84-decrease', 'prek-1', 'econ', 'el'])).toBe(
      'Education spending, Act 84 rate decrease, pre-K count for the older year and 2 more are blank',
    );
    expect(blankBoxesLine(['density'])).toBe('People per square mile is blank');
  });

  it('never names a blank box the engine counted as 0', () => {
    // Capital reserve blank (counted as 0 beside the bond payments) and the statewide average blank:
    // only the statewide average stops the numbers.
    const s = scenarioNamed('bonds only, statewide average blank');
    const blank = new Set(['capital-reserve', 'statewide-avg']);
    for (const key of ['state.excess', 'state.plus_excess', 'state.equalized']) {
      const row = rowKeyed(s, 'state_figure', key, blank);
      expect(row.resultValue, key).toBeNull();
      expect(row.needs, key).toBe('Statewide average spending per student is blank');
    }
    const net = rowKeyed(s, 'state_figure', 'state.net_adjustment', blank);
    expect(net.terms.find((t) => t.kind === 'input' && t.box === 'capital-reserve')).toMatchObject({
      value: 0,
      text: 'none entered (counted as 0)',
    });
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

  it('traces a blank density box through the sparsity and small-school placeholders', () => {
    const s = scenarioNamed('sparsity none, density blank');
    const before = rowKeyed(s, 'sparse_small', 'sparse.before_floor', new Set(['density', 'small-school-enrollment']));
    expect(before.resultValue).toBeNull();
    // The small-school placeholder stands for the unknown density too, not for the enrollment box.
    expect(before.needs).toBe('People per square mile is blank');
    expect(before.blankBoxes).toEqual(['density']);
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

  it('marks the three State-rounded rows with their hints', () => {
    const s = scenarioNamed('FY2026 file');
    expect(rowKeyed(s, 'spending_town', 'spend.cla_ratio').hint).toBe('state_rounded_4');
    expect(rowKeyed(s, 'state_figure', 'state.equalized').hint).toBe('state_rounded_4');
    expect(rowKeyed(s, 'state_figure', 'state.threshold').hint).toBe('state_rounded_dollar');
  });

  // Owner decision 2026-12-20: no FY2028 threshold is published, so FY2028 on is not rounded.
  it('the FY2027 threshold row says it is rounded to a whole dollar; the FY2028 row does not', () => {
    const fy2027 = scenarioNamed('FY2027 file');
    const fy2028 = scenarioNamed('FY2028 file');
    const hintLine = 'The State rounds this to a whole dollar.';
    expect(rowKeyed(fy2027, 'state_figure', 'state.threshold').hint).toBe('state_rounded_dollar');
    expect(mathMarkup(rows(fy2027, 'state_figure'), 'state_figure', null, NONE)).toContain(hintLine);
    const row = rowKeyed(fy2028, 'state_figure', 'state.threshold');
    expect(row.hint).toBeNull();
    expect(row.explanation).not.toMatch(/whole dollar|unconfirmed|published yet/);
    const markup = mathMarkup(rows(fy2028, 'state_figure'), 'state_figure', null, NONE);
    expect(markup).not.toContain(hintLine);
    expect(markup).not.toMatch(/unconfirmed|published yet/);
    // The other two State roundings stay in FY2028.
    expect(rowKeyed(fy2028, 'spending_town', 'spend.cla_ratio').hint).toBe('state_rounded_4');
    expect(rowKeyed(fy2028, 'state_figure', 'state.equalized').hint).toBe('state_rounded_4');
  });
});

describe('the State’s figures draw as data chips (MODEL_MAPS.stateFigureKeys)', () => {
  const STATE = "FY2026 file, the State's figures for a district";
  const SUFFIX = '(the State’s figure)';
  const PUBLISHED_KEYS = [
    'weights.grade.prek.published',
    'weights.grade.g68.published',
    'weights.grade.g912.published',
    'weights.poverty.published',
    'weights.english.published',
    'sparse.weight.published',
    'sparse.small_school.published',
  ];
  const BAND_MEAN_KEYS = ['prek', 'k5', 'g68', 'g912'].map((b) => `students.band_mean.${b}`);

  /** The one node under the scenario's roots tagged `key`. */
  function keyedNode(s: MatrixScenario, key: string): CalcNode {
    const found = [...nodesById(s).values()].filter((n) => tagOf(s.ctx, n)?.key === key);
    expect(found, `${s.name}: nodes keyed ${key}`).toHaveLength(1);
    return found[0] as CalcNode;
  }

  it('lists the 7 published amounts and the four long-term band counts', () => {
    expect([...(MODEL_MAPS.stateFigureKeys ?? [])].sort()).toEqual([...PUBLISHED_KEYS, ...BAND_MEAN_KEYS].sort());
  });

  it('AOE’s grade 6–8 amount on the grade-weights row is a data chip with the weighting file as its source', () => {
    const s = scenarioNamed(STATE);
    const g68 = keyedNode(s, 'weights.grade.g68.published');
    const term = rowKeyed(s, 'extra_weight', 'weights.grade_total').terms.find((t) => t.nodeId === g68.id);
    expect(term).toMatchObject({ kind: 'data', source: 'AOE FY2026 weighting file', name: 'change for grades 6–8 (the State’s figure)' });
    expect(term?.name.endsWith(SUFFIX)).toBe(true);
  });

  it('AOE’s K–5 long-term count on its band row is a data chip too', () => {
    const s = scenarioNamed(STATE);
    const row = rowKeyed(s, 'students', 'students.band.k5');
    expect(row.terms).toHaveLength(1);
    expect(row.terms[0]).toMatchObject({ kind: 'data', nodeId: keyedNode(s, 'students.band_mean.k5').id, name: 'K–5 average (the State’s figure)' });
  });

  it('every State’s-figure term in that scenario is a data chip, named with the label once', () => {
    const s = scenarioNamed(STATE);
    const keys = MODEL_MAPS.stateFigureKeys ?? new Set<string>();
    const seen = new Set<string>();
    for (const step of STEP_KEYS) {
      for (const row of rows(s, step)) {
        for (const term of row.terms) {
          const key = tagOf(s.ctx, nodesById(s).get(term.nodeId) as CalcNode)?.key;
          if (key === undefined || !keys.has(key)) continue;
          seen.add(key);
          expect(term.kind, key).toBe('data');
          expect(term.name.endsWith(SUFFIX), term.name).toBe(true);
          expect(term.name.indexOf(SUFFIX), term.name).toBe(term.name.length - SUFFIX.length);
        }
      }
    }
    // All 11 are drawn somewhere: Milton's load uses every published part.
    expect([...seen].sort()).toEqual([...keys].sort());
  });

  it('the FY2026 file scenario (no district loaded) has no data term', () => {
    const s = scenarioNamed('FY2026 file');
    for (const step of STEP_KEYS) {
      for (const row of rows(s, step)) expect(row.terms.filter((t) => t.kind === 'data'), `${step} ${row.key}`).toEqual([]);
    }
  });

  it('maps without stateFigureKeys (as /combiner/) keep the published amounts as plain input chips', () => {
    const s = scenarioNamed(STATE);
    const { stateFigureKeys, ...without } = MODEL_MAPS;
    expect(stateFigureKeys).toBeDefined();
    const g68 = keyedNode(s, 'weights.grade.g68.published');
    const row = stepRows(s.ctx, s.roots, 'extra_weight', NONE, FULL_STEP_SET, without).find((r) => r.key === 'weights.grade_total');
    expect(row?.terms.find((t) => t.nodeId === g68.id)).toMatchObject({ kind: 'input', name: 'change for grades 6–8 (the State’s figure)' });
  });
});

describe('carried numbers', () => {
  it('only ever carry a number back from an earlier step', () => {
    let carried = 0;
    for (const s of matrix) {
      for (const step of STEP_KEYS) {
        for (const row of rows(s, step)) {
          for (const term of row.terms) {
            if (term.kind !== 'carried') continue;
            carried += 1;
            expect(STEP_KEYS.indexOf(term.fromStep), `${s.name}: ${step} ${row.key} carries ${term.name}`).toBeLessThan(
              STEP_KEYS.indexOf(step),
            );
          }
        }
      }
    }
    expect(carried).toBeGreaterThan(matrix.length * 5);
  });

  it('keeps the weight totals that include the sparsity weight on the sparse-areas step', () => {
    // 20 poverty + 4 English learners + 31.5 sparsity = 55.5; with the grade weights' 112.5, 168.
    const example = scenarioNamed('worked example');
    expect(rows(example, 'extra_weight').map((r) => r.key)).not.toContain('weights.demographic_total');
    const demographic = rowKeyed(example, 'sparse_small', 'weights.demographic_total');
    expect(demographic.terms.map((t) => [t.kind, t.text])).toEqual([
      ['carried', '20.0'],
      ['carried', '4.0'],
      ['local', '31.5'],
    ]);
    expect(demographic.resultValue).toBe(55.5);
    expect(rowKeyed(example, 'sparse_small', 'weights.all_total').resultValue).toBe(168);
  });
});

describe('row status, ranges and estimates', () => {
  it('marks every row of the worked example settled', () => {
    const example = scenarioNamed('worked example');
    for (const step of STEP_KEYS) {
      for (const row of rows(example, step)) {
        expect(row, row.key).toMatchObject({ status: 'ok', range: null, rangeText: null, estimated: false, estimateNote: null });
      }
    }
  });

  it('shows an unverified weight as unverified, with its law chip unchecked', () => {
    const s = scenarioNamed('FY2027 file, poverty weight unverified');
    const poverty = rowKeyed(s, 'extra_weight', 'weights.poverty');
    expect(poverty.status).toBe('unverified');
    expect(poverty.resultValue).toBeNull();
    expect(poverty.resultText).toBe('—');
    const law = poverty.terms[1] as Term;
    expect(law).toMatchObject({ kind: 'law', verified: false, citation: '16 V.S.A. § 4010(d)(2)' });
    // No blank box is to blame, so the engine's own reason shows.
    expect(poverty.needs).toBe(
      'additional weight for pupils whose family is at or below 185 percent of the Federal Poverty Level ' +
        '(16 V.S.A. § 4010(d)(2)) has not been verified against current statute text.',
    );
    expect(rowKeyed(s, 'result', 'result.billed').status).toBe('unverified');
    // A checked weight in the same tree stays checked.
    const english = rowKeyed(s, 'extra_weight', 'weights.english');
    expect(english.status).toBe('ok');
    expect(english.terms[1]).toMatchObject({ kind: 'law', verified: true });
  });

  it('labels rows built on a suggested box as estimates, and says how', () => {
    const s = scenarioNamed('estimated inputs');
    // (10 + 20) / 2 = 15, both boxes from a suggestion
    const prek = rowKeyed(s, 'students', 'students.band_mean.prek');
    expect(prek).toMatchObject({
      status: 'estimated',
      estimated: true,
      estimateNote: 'FY2026 average daily membership, prekindergarten is an estimate: the middle of the published range.',
      resultValue: 15,
      range: null,
    });
    expect(rowKeyed(s, 'students', 'students.band_mean.k5')).toMatchObject({ status: 'ok', estimated: false, estimateNote: null });
    // 40 x 0.5 = 20
    expect(rowKeyed(s, 'extra_weight', 'weights.poverty')).toMatchObject({
      estimated: true,
      estimateNote: 'Pupils whose family is at or below 185 percent of FPL is an estimate: the share of last year applied to this year.',
      resultValue: 20,
    });
    // Spending is the first input of the per-pupil row, so its lower-limit note comes first.
    const perPupil = rowKeyed(s, 'spending_town', 'spend.per_pupil');
    expect(perPupil.estimated).toBe(true);
    expect(perPupil.estimateNote).toBe(
      'Education spending is a lower limit, so the real number may be higher: the published spending floor.',
    );
    expect(perPupil.resultValue).toBeCloseTo(6977.2257, 4);
  });

  it('labels a weight taken from a range as an estimate, with the range carried up', () => {
    const s = scenarioNamed('English learner weight estimated from a range');
    // 8 x 0.5 = 4, from 8 x 0.4 = 3.2 to 8 x 0.6 = 4.8
    const english = rowKeyed(s, 'extra_weight', 'weights.english');
    expect(english.status).toBe('estimated');
    expect(english.estimated).toBe(true);
    expect(english.estimateNote).toMatch(/^the English learner weight \(.+\) is carried as an estimate from a stated range;/);
    expect(english.resultValue).toBe(4);
    expect(english.range?.low).toBeCloseTo(3.2, 9);
    expect(english.range?.high).toBeCloseTo(4.8, 9);
    expect(english.rangeText).toBe('3.2–4.8');
    // 483 weighted students, 0.8 either side.
    const weighted = rowKeyed(s, 'sparse_small', 'sparse.before_floor');
    expect(weighted.range?.low).toBeCloseTo(482.2, 9);
    expect(weighted.range?.high).toBeCloseTo(483.8, 9);
  });

  it('shows a weight that rests on a bill not yet passed as contingent, with a range', () => {
    const s = scenarioNamed('grades 9-12 weight contingent, with a range');
    // 75 x 1 = 75, from 75 x 0.9 = 67.5 to 75 x 1.1 = 82.5
    const g912 = rowKeyed(s, 'extra_weight', 'weights.grade.g912');
    expect(g912).toMatchObject({ status: 'contingent', estimated: false, estimateNote: null, resultValue: 75 });
    expect(g912.range?.low).toBeCloseTo(67.5, 9);
    expect(g912.range?.high).toBeCloseTo(82.5, 9);
    expect(g912.rangeText).toBe('67.5–82.5');
    // 483 weighted students, 7.5 either side.
    const weighted = rowKeyed(s, 'sparse_small', 'sparse.before_floor');
    expect(weighted.status).toBe('contingent');
    expect(weighted.range?.low).toBeCloseTo(475.5, 9);
    expect(weighted.range?.high).toBeCloseTo(490.5, 9);
    // The billed rate does not move across the band (spending is under the excess line, so the equalized
    // rate is the base rate either way): the band is a point, and a point is no range.
    const billed = rowKeyed(s, 'result', 'result.billed');
    const billedNode = nodesById(s).get(billed.nodeId) as CalcNode;
    expect(billedNode.range).not.toBeNull();
    expect(billedNode.range?.low).toBe(billedNode.range?.high);
    expect(billed).toMatchObject({ range: null, rangeText: null });
    // A row the contingent weight does not reach has no range.
    expect(rowKeyed(s, 'extra_weight', 'weights.grade.g68')).toMatchObject({ status: 'ok', range: null });
  });
});

describe('blocker targets ("Go to step N")', () => {
  const stepIndexOf = (id: StepKey): number => WIZARD_STEPS.findIndex((s) => s.id === id);

  /** The boxes a scenario leaves blank, by form id (a box a scenario leaves out, like an older-year count outside the adjusted mode, is not blank). */
  function blankOf(b: Boxes): Set<string> {
    const boxes: [string, number | null | undefined][] = [
      ['prek-1', b.earlier.prek], ['k5-1', b.earlier.k5], ['g68-1', b.earlier.g68], ['g912-1', b.earlier.g912],
      ['prek-2', b.later.prek], ['k5-2', b.later.k5], ['g68-2', b.later.g68], ['g912-2', b.later.g912],
      ['state-placed', b.statePlaced], ['econ', b.poverty], ['el', b.english],
      ['econ-prior', b.povertyEarlier], ['el-prior', b.englishEarlier], ['density', b.density],
      ['small-school-enrollment', b.smallSchoolName === '' ? undefined : b.smallSchoolEnrollment],
      ['prior-year-membership', b.priorYear], ['spending', b.spending], ['cla', b.cla],
      ['statewide-avg', b.statewideAverage], ['capital-reserve', b.capitalReserve],
      ['bond-exclusion', b.bondExclusion], ['act84-decrease', b.act84Decrease],
    ];
    return new Set(boxes.filter(([, v]) => v === null).map(([id]) => id));
  }

  /** The label of the one input node fed by `slot`. */
  function labelOfSlot(scenario: MatrixScenario, slot: string): string {
    const found = [...nodesById(scenario).values()].filter((n) => n.op === 'input' && tagOf(scenario.ctx, n)?.slot === slot);
    expect(found.length, slot).toBeGreaterThan(0);
    return (found[0] as CalcNode).label;
  }

  it('sends every blocker that names a box to that box and its step, and nothing else anywhere', () => {
    for (const name of ['every box blank', 'every box blank, adjusted', 'FY2027 file, every box blank', 'FY2025 file, every box blank']) {
      const s = scenarioNamed(name);
      const billed = s.result.rate.billedRate;
      const unfilled = billed.blockers.filter(isUnfilledInput);
      expect(unfilled.length, name).toBeGreaterThan(5);
      for (const b of billed.blockers) {
        const target = blockerTarget(s.ctx, s.roots, b.ref);
        // A blank Act 84 box is a "cannot be had" input, not a missing one, but it still names its box.
        const act84 = b.kind === 'not_computable' && b.ref.startsWith('Fiscal year 2025 Act 84 homestead rate decrease');
        if (!isUnfilledInput(b) && !act84) {
          expect(target, `${name}: ${b.kind} ${b.ref}`).toBeNull();
          continue;
        }
        expect(target, `${name}: ${b.ref}`).not.toBeNull();
        if (act84) expect(target).toEqual({ stepIndex: stepIndexOf('state_figure'), box: 'act84-decrease' });
        const step = WIZARD_STEPS[target?.stepIndex ?? -1];
        expect(step?.boxes, `${name}: ${b.ref}`).toContain(target?.box);
        expect(EVERY_BOX_BLANK.has(target?.box as string), `${name}: ${b.ref} -> ${target?.box}`).toBe(true);
      }
      // The real years have the Act 84 transition, so the blank Act 84 box is on the list.
      if (name.startsWith('FY')) expect(billed.blockers.some((b) => b.kind === 'not_computable'), name).toBe(true);
    }
  });

  it('goes to the step that holds the box', () => {
    const s = scenarioNamed('FY2027 file, every box blank');
    expect(blockerTarget(s.ctx, s.roots, labelOfSlot(s, 'spending'))).toEqual({ stepIndex: stepIndexOf('spending_town'), box: 'spending' });
    expect(blockerTarget(s.ctx, s.roots, labelOfSlot(s, 'adm.k5.earlier'))).toEqual({ stepIndex: stepIndexOf('students'), box: 'k5-1' });
    expect(blockerTarget(s.ctx, s.roots, labelOfSlot(s, 'poverty_185.later'))).toEqual({ stepIndex: stepIndexOf('extra_weight'), box: 'econ' });
    expect(blockerTarget(s.ctx, s.roots, labelOfSlot(s, 'act84_decrease'))).toEqual({ stepIndex: stepIndexOf('state_figure'), box: 'act84-decrease' });
  });

  it('links every blocker to a box that clears it: filling that box makes the blocker go away', () => {
    const checked = new Map<string, number>();
    for (const s of matrix) {
      for (const b of s.result.rate.billedRate.blockers) {
        const target = blockerTarget(s.ctx, s.roots, b.ref);
        if (target === null) continue;
        const after = rebuild(s, fillBox(s.boxes, target.box));
        const still = after.result.rate.billedRate.blockers.filter((x) => x.ref === b.ref);
        expect(still, `${s.name}: "${b.ref}" -> ${target.box}`).toEqual([]);
        checked.set(target.box, (checked.get(target.box) ?? 0) + 1);
      }
    }
    // Every number box a blocker can name was checked, the density placeholders included.
    expect([...checked.keys()].sort()).toEqual(
      [
        'prek-1', 'k5-1', 'g68-1', 'g912-1', 'prek-2', 'k5-2', 'g68-2', 'g912-2', 'state-placed',
        'econ', 'el', 'econ-prior', 'el-prior', 'density', 'prior-year-membership',
        'spending', 'cla', 'statewide-avg', 'act84-decrease',
      ].sort(),
    );
    // The small-school weight's blocker exists only while density is unknown: it is linked to density.
    const s = scenarioNamed('small school, density blank');
    const small = s.result.rate.billedRate.blockers.find((b) => b.ref === 'Additional weighting for small schools');
    expect(blockerTarget(s.ctx, s.roots, small?.ref ?? '')).toEqual({ stepIndex: stepIndexOf('sparse_small'), box: 'density' });
  });

  /** The page's membership for three small schools (density 20, row 3's enrollment blank), as `computeModel` tags it. */
  function threeSchools(rows: readonly { row: number; name: string; enrollment: number | null }[]) {
    const base = scenarioNamed('small school present');
    const { boxes, parameters } = base;
    const ctx = createContext(parameters);
    const later = parameters.fiscal_year;
    const yearOf = (fiscal_year: number, b: Boxes['earlier']) => ({
      fiscal_year,
      prekindergarten: b.prek,
      kindergarten_through_5: b.k5,
      grades_6_through_8: b.g68,
      grades_9_through_12: b.g912,
    });
    const membership = computeWeightedMembership(ctx, {
      entity: 'ud/illustrative',
      adm_years: [yearOf(later - 1, boxes.earlier), yearOf(later, boxes.later)],
      state_placed_fte: boxes.statePlaced,
      poverty_185_fpl: boxes.poverty,
      english_learners: boxes.english,
      demographic_count_method: 'two_year',
      persons_per_square_mile: 20,
      prior_year_weighted_membership: null,
      small_schools: rows.map((r) => ({ name: r.name, average_two_year_enrollment: r.enrollment, row: r.row })),
      source: 'figures entered by you in this form',
    });
    return { ctx, roots: [membership.total] as const };
  }

  // The engine builds an enrollment input only for a school with a number (a blank one adds no node and no
  // blocker: smallSchoolTier(null) is null), so a blocker that names a row-3 enrollment is looked up by the
  // node's label, as `blockerTarget` does for every input. What it must do is name box 3, by the node's slot.
  const enrollmentNode = (ctx: ReturnType<typeof createContext>, roots: readonly CalcNode[], slot: string): CalcNode | undefined =>
    nodesFor(ctx, roots).find((n) => n.op === 'input' && tagOf(ctx, n)?.slot === slot);

  it('sends a blocker on school 3’s enrollment to box small-school-enrollment-3, not row 1’s and not density', () => {
    const { ctx, roots } = threeSchools([
      { row: 1, name: 'A School', enrollment: 80 },
      { row: 2, name: 'B School', enrollment: 120 },
      { row: 3, name: 'C School', enrollment: 90 },
    ]);
    const node = enrollmentNode(ctx, roots, 'small_school_enrollment_3') as CalcNode;
    expect(node.label).toBe('C School average two-year enrollment');
    const got = blockerTarget(ctx, roots, node.label);
    expect(got).toEqual({ stepIndex: stepIndexOf('sparse_small'), box: 'small-school-enrollment-3' });
    expect(got?.box).not.toBe('small-school-enrollment');
    expect(got?.box).not.toBe('density');
    // Rows 1 and 2 keep their own boxes.
    expect(blockerTarget(ctx, roots, 'A School average two-year enrollment')?.box).toBe('small-school-enrollment');
    expect(blockerTarget(ctx, roots, 'B School average two-year enrollment')?.box).toBe('small-school-enrollment-2');
  });

  it('a blank row-3 enrollment adds no node, so it blocks nothing and the other rows still count', () => {
    const { ctx, roots } = threeSchools([
      { row: 1, name: 'A School', enrollment: 80 },
      { row: 2, name: 'B School', enrollment: 120 },
      { row: 3, name: 'C School', enrollment: null },
    ]);
    expect(enrollmentNode(ctx, roots, 'small_school_enrollment_3')).toBeUndefined();
    expect(enrollmentNode(ctx, roots, 'small_school_enrollment_2')).toBeDefined();
    expect(blockerTarget(ctx, roots, 'C School average two-year enrollment')).toBeNull();
  });

  it('a skipped blank row 2 leaves school 3 on box 3 (row position, not list position)', () => {
    const { ctx, roots } = threeSchools([
      { row: 1, name: 'A School', enrollment: 80 },
      { row: 3, name: 'C School', enrollment: 90 },
    ]);
    const node = enrollmentNode(ctx, roots, 'small_school_enrollment_3') as CalcNode;
    expect(node).toBeDefined();
    expect(blockerTarget(ctx, roots, node.label)?.box).toBe('small-school-enrollment-3');
    expect(enrollmentNode(ctx, roots, 'small_school_enrollment_2')).toBeUndefined();
  });

  function nodesFor(_ctx: unknown, roots: readonly CalcNode[]): CalcNode[] {
    const out: CalcNode[] = [];
    for (const root of roots) walk(root, (n) => void out.push(n));
    return out;
  }

  it('names on each Needs line only boxes the row in fact needs: filling one clears the blockers it caused', () => {
    for (const s of matrix) {
      const blank = blankOf(s.boxes);
      if (blank.size === 0) continue;
      const byId = nodesById(s);
      for (const step of STEP_KEYS) {
        for (const row of rows(s, step, blank)) {
          const blockers = byId.get(row.nodeId)?.blockers ?? [];
          for (const box of row.blankBoxes) {
            // The row's blockers this box causes: there must be one, and filling the box must clear them all.
            const caused = blockers.filter((b) => blockerTarget(s.ctx, s.roots, b.ref)?.box === box).map((b) => b.ref);
            expect(caused.length, `${s.name}: ${row.key} names ${box}`).toBeGreaterThan(0);
            const after = rebuild(s, fillBox(s.boxes, box));
            const less = new Set([...blank].filter((b) => b !== box));
            const again = rows(after, step, less).find((r) => r.key === row.key);
            const left = again === undefined ? [] : (nodesById(after).get(again.nodeId)?.blockers ?? []).map((b) => b.ref);
            expect(left.filter((ref) => caused.includes(ref)), `${s.name}: ${row.key} names ${box}`).toEqual([]);
          }
        }
      }
    }
  });

  it('gives no target for a ref that is not an input, or not in the tree', () => {
    const s = scenarioNamed('FY2027 file');
    const parameter = [...nodesById(s).values()].find((n) => n.op === 'parameter') as CalcNode;
    expect(blockerTarget(s.ctx, s.roots, parameter.label)).toBeNull();
    expect(blockerTarget(s.ctx, s.roots, parameter.parameters[0]?.key ?? '')).toBeNull();
    expect(blockerTarget(s.ctx, s.roots, 'no such input')).toBeNull();
  });
});

describe('rule badges and step 6 names', () => {
  it('give every rule badge in every scenario its plain name, never the engine description', () => {
    let seen = 0;
    for (const s of matrix) {
      for (const step of STEP_KEYS) {
        for (const row of rows(s, step)) {
          for (const badge of row.badges) {
            seen += 1;
            const where = `${s.name}: ${row.key}`;
            expect(Object.values(RULE_NAME).map((name) => `rule checked: ${name} (adds nothing)`), where).toContain(badge);
            for (const bad of ['§', 'whether the', 'membership.', '_', 'hold harmless', 'window']) expect(badge, where).not.toContain(bad);
          }
        }
      }
    }
    expect(seen).toBeGreaterThan(100);
  });

  it('show a generic rule name, never the engine description, for a key with no plain name', () => {
    const key = 'membership.long_term_membership_years';
    const saved = RULE_NAME[key] as string;
    delete RULE_NAME[key];
    try {
      expect(rowKeyed(scenarioNamed('FY2027 file'), 'students', 'students.band_mean.k5').badges).toEqual([
        `rule checked: ${RULE_NAME_FALLBACK} (adds nothing)`,
      ]);
    } finally {
      RULE_NAME[key] = saved;
    }
  });

  it('gloss the State figure step\'s harder names in a word or two', () => {
    const s = scenarioNamed('FY2027 file');
    const names = Object.fromEntries(rows(s, 'state_figure').map((r) => [r.key, r.name]));
    expect(names['state.threshold']).toBe('excess spending line (spending above it is "excess")');
    expect(names['state.vs_yield']).toBe('spending as a share of the yield');
    expect(names['state.equalized']).toBe("equalized rate (before your town's appraisal ratio)");
  });
});

describe('law chip names', () => {
  /** Every law term on every step of every scenario, with the parameter key behind it. */
  function lawTerms(): { scenario: string; key: string | undefined; term: Extract<Term, { kind: 'law' }> }[] {
    const out: { scenario: string; key: string | undefined; term: Extract<Term, { kind: 'law' }> }[] = [];
    for (const s of matrix) {
      const byId = nodesById(s);
      for (const step of STEP_KEYS) {
        for (const row of rows(s, step)) {
          for (const term of row.terms) {
            if (term.kind !== 'law') continue;
            out.push({ scenario: s.name, key: byId.get(term.nodeId)?.parameters[0]?.key, term });
          }
        }
      }
    }
    return out;
  }

  it('give every law term in every scenario its plain name, never the engine description', () => {
    const terms = lawTerms();
    // The real years and the example both put weights and tax figures on the page.
    expect(terms.filter((t) => t.scenario.startsWith('FY2027')).length).toBeGreaterThan(10);
    expect(terms.filter((t) => t.scenario === 'example set').length).toBeGreaterThan(10);
    for (const { scenario, key, term } of terms) {
      const where = `${scenario}: ${key}`;
      expect(key, where).toBeDefined();
      expect(LAW_NAME[key as string], where).toBeDefined();
      expect(term.name, where).toBe(LAW_NAME[key as string]);
      expect(term.name, where).not.toBe(LAW_NAME_FALLBACK);
    }
  });

  it('show a generic name, never the engine description, for a key with no plain name', () => {
    const key = 'weights.poverty_185_fpl';
    const saved = LAW_NAME[key] as string;
    delete LAW_NAME[key];
    try {
      const law = rowKeyed(scenarioNamed('FY2027 file'), 'extra_weight', 'weights.poverty').terms.find((t) => t.kind === 'law');
      expect(law?.name).toBe(LAW_NAME_FALLBACK);
      expect(LAW_NAME_FALLBACK).toBe('a number from the law');
    } finally {
      LAW_NAME[key] = saved;
    }
  });

  it('keep every plain law name short and free of file paths, code names and statute marks', () => {
    for (const [key, name] of Object.entries(LAW_NAME)) {
      for (const bad of ['membership.', '.ts', '§', ' -- ', 'V.S.A.']) expect(name, key).not.toContain(bad);
      expect(name.length, key).toBeLessThanOrEqual(45);
      // Sentence case like every other chip name: no capital after the first word but names (K, English, State, Act).
      for (const word of name.split(' ').slice(1)) expect(word, `${key}: ${name}`).toMatch(/^([a-z0-9$(]|K–|English|State|Act)/);
    }
  });

  it('name every parameter a year file or the example set can put in the math', () => {
    // Parameters that are never a law term: the State average is a box; the averaging window and the
    // floor switch are rule checks (badges); the density ceiling only gates the small-school weight;
    // the FY2025 switch that pauses excess spending is read directly (the row is then a labeled value);
    // the rest feed other tools (nonhomestead and income rates, the foundation formula).
    const NEVER_A_TERM = new Set([
      'statewide_average_per_pupil',
      'membership.long_term_membership_years',
      'membership.hold_harmless_applies',
      'weights.small_school.density_ceiling',
      'tax.excess_spending_suspended',
      'tax.nonhomestead_base_rate',
      'tax.income_percentage_target',
      'yield.income_dollar_equivalent',
      'foundation.base_amount',
      'foundation.statewide_homestead_rate',
      // The foundation formula's keys (fy2030-foundation.yaml). Only the ones the card puts in the math
      // carry a name in LAW_NAME; the rest are listed so the file is complete.
      'foundation_formula.categorical_base_amount',
      'foundation_formula.weights.english_learner.level_1',
      'foundation_formula.weights.english_learner.level_2_3',
      'foundation_formula.weights.english_learner.level_4',
      'foundation_formula.weights.english_learner.newcomer_slife',
      'foundation_formula.weights.special_education.category_a',
      'foundation_formula.weights.special_education.category_b',
      'foundation_formula.weights.special_education.category_c',
    ]);
    const sets = [
      exampleParameters(),
      exampleFoundationParameters(),
      ...listParameterFiles(PARAMETERS_DIR).map((f) => loadParameterFile(f.path)),
    ];
    const keys = new Set(sets.flatMap((set) => [...set.parameters.keys()]).filter((k) => !NEVER_A_TERM.has(k)));
    expect([...keys].sort()).toEqual(Object.keys(LAW_NAME).sort());
    for (const key of Object.keys(LAW_GLOSS)) expect(Object.keys(LAW_NAME), key).toContain(key);
  });
});

// ---------------------------------------------------------------------------
// The compare step: the foundation formula's card, drawn one year at a time.
// ---------------------------------------------------------------------------

type CompareYear = 2030 | 2031 | 2032 | 2033 | 2034;

/** The rows of the compare box for one year of a foundation scenario, as the page draws them. */
function compareRows(s: MatrixScenario, year: CompareYear, blank: ReadonlySet<string> = NONE): FormulaRow[] {
  if (s.compare === null) throw new Error(`${s.name} has no compare tree`);
  return stepRows(s.ctx, s.compare.rootsFor(year), 'compare', blank);
}

function compareRow(s: MatrixScenario, year: CompareYear, key: string, blank: ReadonlySet<string> = NONE): FormulaRow {
  const found = compareRows(s, year, blank).filter((r) => r.key === key);
  expect(found, `${s.name} ${year}: compare rows keyed ${key}`).toHaveLength(1);
  return found[0] as FormulaRow;
}

const CARD_BOXES = ['fy2025-spending', 'foundation-rate', 'foundation-yield'] as const;
const ALL_CARD_BOXES: ReadonlySet<string> = new Set(CARD_BOXES);

/** The real BEA record, as the warehouse stores it (a tracked file, so a missing file is a failure). */
function realSeries(): DeflatorRecord {
  return parseYaml(readFileSync(join(REPO_ROOT, 'warehouse', 'bea-deflator', 'state-local-deflator.yaml'), 'utf8')) as DeflatorRecord;
}

/** The compare card of the filled scenario, built again with another price series. */
function filledWithSeries(series: DeflatorRecord | null): MatrixScenario {
  const filled = scenarioNamed('foundation card, filled');
  return buildScenario('filled, other series', filled.parameters, filled.boxes, {
    boxes: (filled.foundation as NonNullable<MatrixScenario['foundation']>).boxes,
    series,
  });
}

describe('the compare step rows', () => {
  const filled = scenarioNamed('foundation card, filled');

  it('draws one row per computed compare node, FY2030 to FY2033, with the operator the node was built with', () => {
    const rows = compareRows(filled, 2030);
    expect(rows.map((r) => [r.key, r.operator]).sort()).toEqual(
      [
        ['compare.base_today', '×'],
        ['compare.prek_weighted', '×'],
        ['compare.poverty_weighted', '×'],
        ['compare.english_weighted', '×'],
        ['compare.weighted_membership', '+'],
        ['compare.formula_payment', '×'],
        ['compare.fy2025_spending_today', '×'],
        ['compare.gap', '−'],
        ['compare.phase_in_amount', '×'],
        ['compare.payment', '+'],
        ['compare.cap_per_pupil', '×'],
        ['compare.cap', '×'],
        ['compare.excess', '−'],
        ['compare.supplemental', 'smaller'],
        ['compare.supplemental_per_pupil', '÷'],
        ['compare.extra_part_equalized', '÷'],
        ['compare.extra_part_billed', '÷'],
        ['compare.statewide_part_billed', '÷'],
        ['compare.rate_gap', '−'],
        ['compare.rate_phase_in', '×'],
        ['compare.equalized_rate', '+'],
        ['compare.billed_rate', '÷'],
        ['compare.difference', '−'],
      ].sort(),
    );
    // One row per node, and one node per row: no row twice.
    expect(new Set(rows.map((r) => r.nodeId)).size).toBe(rows.length);
    expect(rows.every((r) => tagOf(filled.ctx, nodesById(filled).get(r.nodeId) as CalcNode)?.step === 'compare')).toBe(true);
  });

  it('draws FY2034 without the phase-in rows, and its payment is a labeled value', () => {
    const rows = compareRows(filled, 2034);
    const keys = rows.map((r) => r.key);
    for (const gone of ['fy2025_spending_today', 'gap', 'phase_in_amount', 'rate_gap', 'rate_phase_in']) {
      expect(keys, gone).not.toContain(`compare.${gone}`);
    }
    expect(keys).toHaveLength(18);
    // The formula payment stands alone: the payment is the same node under a new name, so it has no sum to show.
    const payment = compareRow(filled, 2034, 'compare.payment');
    expect(payment.operator).toBe('value');
    expect(payment.terms).toEqual([]);
    expect(payment.resultValue).toBe(compareRow(filled, 2034, 'compare.formula_payment').resultValue);
    expect(compareRow(filled, 2034, 'compare.equalized_rate').terms.map((t) => t.name)).toEqual([
      'statewide tax rate you assumed',
      'extra part of the rate',
    ]);
  });

  it('makes the cap row "smaller": the lesser of the spending above the payment and the limit', () => {
    for (const year of [2030, 2034] as const) {
      const row = compareRow(filled, year, 'compare.supplemental');
      expect(row.operator).toBe('smaller');
      expect(row.terms.map((t) => [t.kind, t.name])).toEqual([
        ['local', 'spending above the payment'],
        ['local', 'limit on extra spending'],
      ]);
      const values = row.terms.map((t) => t.value as number);
      expect(row.resultValue).toBe(Math.min(...values));
    }
    // Over the cap in FY2030 (the limit wins) and under it in FY2034 (the spending above the payment wins).
    const early = compareRow(filled, 2030, 'compare.supplemental');
    expect(early.resultValue).toBe(early.terms[1]?.value);
    const late = compareRow(filled, 2034, 'compare.supplemental');
    expect(late.resultValue).toBe(late.terms[0]?.value);
    expect(early.resultValue).not.toBe(early.terms[0]?.value);
  });

  it('carries the hints: rounded up on the base and FY2025 spending, clamped at 0 on the spending above the payment', () => {
    expect(compareRow(filled, 2030, 'compare.base_today').hint).toBe('rounded_up');
    expect(compareRow(filled, 2030, 'compare.fy2025_spending_today').hint).toBe('rounded_up');
    expect(compareRow(filled, 2030, 'compare.excess').hint).toBe('clamped_at_0');
    for (const r of compareRows(filled, 2030)) {
      if (!['compare.base_today', 'compare.fy2025_spending_today', 'compare.excess'].includes(r.key)) expect(r.hint, r.key).toBeNull();
    }
    // The base is the base amount from the law times the price change, up to a whole dollar: 10,000 x 1.1.
    const base = compareRow(filled, 2030, 'compare.base_today');
    expect(base.terms.map((t) => [t.kind, t.name])).toEqual([
      ['law', 'foundation base amount'],
      ['data', 'price change since FY2025'],
    ]);
    expect(base.resultValue).toBe(11_000);
  });

  it('draws a term worked out on an earlier step as carried, with the step it came from', () => {
    const from = (row: FormulaRow): Record<string, StepKey> =>
      Object.fromEntries(row.terms.flatMap((t) => (t.kind === 'carried' ? [[t.name, t.fromStep] as const] : [])));
    // The weighted pupils carry the students counted (step: students) and the weighted pre-K pupils start from the pre-K band.
    expect(from(compareRow(filled, 2034, 'compare.weighted_membership'))).toEqual({ 'students counted': 'students' });
    expect(from(compareRow(filled, 2034, 'compare.prek_weighted'))).toEqual({ 'pre-K students': 'students' });
    expect(compareRow(filled, 2034, 'compare.cap').terms.map((t) => [t.kind, t.name])).toEqual([
      ['local', 'limit on extra spending per pupil'],
      ['carried', 'students counted'],
    ]);
    // The appraisal ratio divisor comes from the spending step, today's rate from the State's figure, the billed rate from the result.
    expect(from(compareRow(filled, 2034, 'compare.statewide_part_billed'))).toEqual({ 'appraisal ratio ÷ State adjustment': 'spending_town' });
    expect(from(compareRow(filled, 2030, 'compare.rate_gap'))).toEqual({ "equalized rate (before your town's appraisal ratio)": 'state_figure' });
    expect(from(compareRow(filled, 2030, 'compare.difference'))).toEqual({ 'your tax rate as billed': 'result' });
    // Counts of students in poverty and English learners: typed boxes with one year's count, carried averages with two.
    expect(compareRow(filled, 2034, 'compare.poverty_weighted').terms.map((t) => [t.kind, t.kind === 'input' ? t.box : null])).toEqual([
      ['input', 'econ'],
      ['law', null],
    ]);
    const adjusted = rebuild(filled, { ...filled.boxes, povertyEarlier: 25, englishEarlier: 4 });
    expect(from(compareRow(adjusted, 2034, 'compare.poverty_weighted'))).toEqual({ 'students in low-income homes, two-year average': 'extra_weight' });
    expect(from(compareRow(adjusted, 2034, 'compare.english_weighted'))).toEqual({ 'students learning English, two-year average': 'extra_weight' });
  });

  it('never draws a carried term from the compare step itself, or from a later step', () => {
    for (const s of matrix.filter((m) => m.compare !== null)) {
      for (const year of [2030, 2031, 2032, 2033, 2034] as const) {
        for (const row of compareRows(s, year)) {
          for (const term of row.terms) {
            if (term.kind === 'carried') expect(term.fromStep, `${s.name} ${year} ${row.key}`).not.toBe('compare');
          }
        }
      }
    }
  });

  it('draws the three card boxes as inputs tied to their boxes, with the typed values', () => {
    const inputOf = (row: FormulaRow, box: string): Extract<Term, { kind: 'input' }> | undefined =>
      row.terms.find((t): t is Extract<Term, { kind: 'input' }> => t.kind === 'input' && t.box === box);
    expect(inputOf(compareRow(filled, 2030, 'compare.fy2025_spending_today'), 'fy2025-spending')).toMatchObject({
      value: 3_000_000,
      name: 'your FY2025 spending',
    });
    expect(inputOf(compareRow(filled, 2030, 'compare.rate_gap'), 'foundation-rate')).toMatchObject({ value: 1, name: 'statewide tax rate you assumed' });
    expect(inputOf(compareRow(filled, 2030, 'compare.extra_part_equalized'), 'foundation-yield')).toMatchObject({
      value: 10_000,
      name: 'yield for extra spending',
    });
  });
});

describe('the data term (the price change)', () => {
  const dataOf = (s: MatrixScenario): Extract<Term, { kind: 'data' }> => {
    const term = compareRow(s, 2030, 'compare.base_today').terms.find((t) => t.kind === 'data');
    if (term?.kind !== 'data') throw new Error('no data term on the base row');
    return term;
  };

  it('takes the real BEA series source word for word, and credits BEA', () => {
    const term = dataOf(filledWithSeries(realSeries()));
    expect(term.source).toBe('U.S. Bureau of Economic Analysis, NIPA Table 1.1.9 line 26, FY2025 to FY2026 (through 2026Q3)');
    expect(term.source).toContain('Bureau of Economic Analysis');
    expect(term.source).not.toContain('SYNTHETIC');
    // 136.416 / 132.00075
    expect(term.value).toBeCloseTo(136.416 / 132.00075, 6);
    expect(term.text).toBe('1.0334');
    expect(term.name).toBe('price change since FY2025');
  });

  it('shows the example series as an example, never as BEA data', () => {
    const term = dataOf(filledWithSeries(exampleDeflator()));
    expect(term.source).toBe('SYNTHETIC example series. Not BEA data. FY2025 to FY2026 (through 2026Q3)');
    expect(term.source).not.toContain('Bureau of Economic Analysis');
    expect(term.value).toBeCloseTo(1.1, 12);
  });

  it('has no value and no source when the series is missing', () => {
    const missing = scenarioNamed('foundation card, price series missing');
    const term = dataOf(missing);
    expect(term.value).toBeNull();
    expect(term.text).toBe('—');
    // An input with no value drops its source (input() keeps it only beside a number).
    expect(term.source).toBe('');
    expect(compareRow(missing, 2030, 'compare.base_today').resultValue).toBeNull();
  });

  it('is the only data term in the compare box, and draws as a data term in every row that uses the price change', () => {
    const filled = scenarioNamed('foundation card, filled');
    const kinds = compareRows(filled, 2030).flatMap((r) => r.terms.filter((t) => t.kind === 'data').map(() => r.key));
    expect(kinds.sort()).toEqual(['compare.base_today', 'compare.fy2025_spending_today']);
  });
});

describe('the compare step needs', () => {
  const blank = scenarioNamed('foundation card, card boxes blank');
  const filled = scenarioNamed('foundation card, filled');

  it('names the FY2025 spending box on the FY2030 payment row, and nothing on FY2034', () => {
    const row = compareRow(blank, 2030, 'compare.payment', ALL_CARD_BOXES);
    expect(row.resultValue).toBeNull();
    expect(row.blankBoxes).toEqual(['fy2025-spending']);
    expect(row.needs).toBe("Your district's education spending in FY2025 is blank");
    const last = compareRow(blank, 2034, 'compare.payment', ALL_CARD_BOXES);
    expect(last.resultValue).toBe(compareRow(blank, 2034, 'compare.formula_payment', ALL_CARD_BOXES).resultValue);
    expect(last.resultValue).not.toBeNull();
    expect(last.needs).toBeNull();
    expect(last.blankBoxes).toEqual([]);
    // Typed, the box needs nothing.
    expect(compareRow(filled, 2030, 'compare.payment', NONE).needs).toBeNull();
  });

  it('lists the card boxes in the card order, and only the ones the row rests on', () => {
    // The FY2030 billed rate rests on all three boxes; the FY2034 one does not need the FY2025 spending.
    const early = compareRow(blank, 2030, 'compare.billed_rate', ALL_CARD_BOXES);
    expect(early.blankBoxes).toEqual([...CARD_BOXES]);
    expect(early.needs).toBe(
      "Your district's education spending in FY2025, statewide tax rate to assume and yield for extra spending are blank",
    );
    const late = compareRow(blank, 2034, 'compare.billed_rate', ALL_CARD_BOXES);
    expect(late.blankBoxes).toEqual(['foundation-rate', 'foundation-yield']);
    expect(late.needs).toBe('Statewide tax rate to assume and yield for extra spending are blank');
    // A box that is not blank is not named.
    const rateOnly = compareRow(blank, 2034, 'compare.statewide_part_billed', new Set(['foundation-rate']));
    expect(rateOnly.blankBoxes).toEqual(['foundation-rate']);
  });

  it('puts the compare card boxes ahead of every wizard box on a compare row', () => {
    // The rank sorts the box of the row's own step first; a card box is on the compare step, not on a numbered one.
    const everything = new Set([...ALL_CARD_BOXES, 'spending', 'cla']);
    const row = compareRow(blank, 2030, 'compare.billed_rate', everything);
    expect(row.blankBoxes.slice(0, 3)).toEqual([...CARD_BOXES]);
  });

  it('explains why a row has no value when the price series is missing and no box is blank', () => {
    const missing = scenarioNamed('foundation card, price series missing');
    const row = compareRow(missing, 2030, 'compare.base_today', NONE);
    expect(row.resultValue).toBeNull();
    expect(row.blankBoxes).toEqual([]);
    expect(row.needs).not.toBeNull();
  });
});

describe('a degenerate range on the compare step is no range', () => {
  /** The example foundation set with `keys` carrying a one-point range, as fy2030-foundation.yaml gives every figure. */
  function withPointRanges(): ParameterSet {
    const set = exampleFoundationParameters();
    const parameters = new Map(set.parameters);
    for (const [key, p] of parameters) {
      const value = p.value as number;
      parameters.set(key, {
        ...p,
        range: { low: value, high: value, central: value, basis: 'The law fixes this figure, so the range is one point.' },
      });
    }
    return { ...set, parameters };
  }

  it('shows range null and rangeText null on a row built from a one-point range', () => {
    const filled = scenarioNamed('foundation card, filled');
    const s = buildScenario('point ranges', mergeParameterSets(exampleParameters(), withPointRanges()), filled.boxes, filled.foundation ?? undefined);
    const byId = nodesById(s);
    let withRange = 0;
    for (const year of [2030, 2034] as const) {
      for (const row of compareRows(s, year)) {
        const node = byId.get(row.nodeId) as CalcNode;
        if (node.range !== null) {
          // The engine's node still carries the band; it is a point, so the row says no range.
          withRange += 1;
          expect(node.range.low, row.key).toBe(node.range.high);
        }
        expect(row.range, `${year} ${row.key}`).toBeNull();
        expect(row.rangeText, `${year} ${row.key}`).toBeNull();
      }
    }
    // The test is not vacuous: the base row rests on a one-point parameter, so its node does carry a (degenerate) band.
    expect(withRange).toBeGreaterThan(10);
    expect((byId.get(compareRow(s, 2030, 'compare.base_today').nodeId) as CalcNode).range).not.toBeNull();
  });

  it('keeps a real range: a row under a ranged weight still shows it', () => {
    const s = scenarioNamed('grades 9-12 weight contingent, with a range');
    const ranged = STEP_KEYS.flatMap((step) => rows(s, step)).filter((r) => r.range !== null);
    expect(ranged.length).toBeGreaterThan(0);
    for (const row of ranged) {
      expect(row.range?.low, row.key).toBeLessThan(row.range?.high as number);
      expect(row.rangeText, row.key).not.toBeNull();
    }
  });
});

describe('the step set argument', () => {
  const NEW = stepSetFor('foundation_best_guess');
  /** A page whose first step is gone: every later step's index drops by one. */
  const WITHOUT_START: StepSet = { ...FULL_STEP_SET, steps: FULL_STEP_SET.steps.filter((s) => s.id !== 'start') };
  const SCENARIOS = ['every box blank', 'every box blank, adjusted', 'FY2027 file, every box blank', 'FY2025 file, every box blank'];

  /** Every (ref, box) pair the full set can send to a box: one per input node that names one. */
  function targetsOf(name: string): { ref: string; full: NonNullable<ReturnType<typeof blockerTarget>> }[] {
    const s = scenarioNamed(name);
    const found: { ref: string; full: NonNullable<ReturnType<typeof blockerTarget>> }[] = [];
    for (const n of nodesById(s).values()) {
      if (n.op !== 'input') continue;
      const full = blockerTarget(s.ctx, s.roots, n.label);
      if (full !== null) found.push({ ref: n.label, full });
    }
    return found;
  }

  it('sends every box on the new page to the same box and step index as the full page', () => {
    const reached = new Set<string>();
    for (const name of SCENARIOS) {
      const s = scenarioNamed(name);
      for (const { ref, full } of targetsOf(name)) {
        const forNew = blockerTarget(s.ctx, s.roots, ref, NEW);
        expect(forNew, `${name}: ${ref}`).toEqual(full);
        expect(NEW.ids[forNew?.stepIndex ?? -1], `${name}: ${ref}`).toBe(FULL_STEP_SET.ids[full.stepIndex]);
        expect(NEW.steps[forNew?.stepIndex ?? -1]?.boxes, `${name}: ${ref}`).toContain(forNew?.box);
        reached.add(full.box);
      }
    }
    // Not vacuous: the scenarios reach most of the page's boxes (every box that a blocker can name).
    expect(reached.size).toBeGreaterThan(15);
    for (const box of reached) expect(NEW.boxes, box).toContain(box);
  });

  it('gives the same answers with no set argument as with the full set', () => {
    for (const name of SCENARIOS) {
      const s = scenarioNamed(name);
      for (const { ref, full } of targetsOf(name)) {
        expect(blockerTarget(s.ctx, s.roots, ref, FULL_STEP_SET), `${name}: ${ref}`).toEqual(full);
      }
      for (const step of STEP_KEYS) {
        expect(stepRows(s.ctx, s.roots, step, EVERY_BOX_BLANK, FULL_STEP_SET), `${name}: ${step}`).toEqual(
          stepRows(s.ctx, s.roots, step, EVERY_BOX_BLANK),
        );
      }
    }
  });

  it('reads the step index from the set it is given', () => {
    // The new page only loses its last step, so it cannot tell a set from the full list; a page without
    // its first step can: every index is one less.
    const s = scenarioNamed('FY2027 file, every box blank');
    const ref = labelOfInputSlot(s, 'spending');
    expect(blockerTarget(s.ctx, s.roots, ref)).toEqual({ stepIndex: FULL_STEP_SET.ids.indexOf('spending_town'), box: 'spending' });
    expect(blockerTarget(s.ctx, s.roots, ref, WITHOUT_START)).toEqual({
      stepIndex: FULL_STEP_SET.ids.indexOf('spending_town') - 1,
      box: 'spending',
    });
    expect(blockerTarget(s.ctx, s.roots, ref, NEW)).toEqual({ stepIndex: NEW.ids.indexOf('spending_town'), box: 'spending' });
  });

  it('returns no target for a box the set has no step for', () => {
    const s = scenarioNamed('FY2027 file, every box blank');
    const noSpending: StepSet = { ...FULL_STEP_SET, steps: FULL_STEP_SET.steps.filter((st) => st.id !== 'spending_town') };
    expect(blockerTarget(s.ctx, s.roots, labelOfInputSlot(s, 'spending'), noSpending)).toBeNull();
  });

  it('ranks blank boxes by the set: this step first, then the page order, with the same lists on the full and new page', () => {
    const s = scenarioNamed('every box blank');
    for (const step of STEP_KEYS) {
      for (const set of [FULL_STEP_SET, NEW]) {
        const forSet = stepRows(s.ctx, s.roots, step, EVERY_BOX_BLANK, set);
        const full = stepRows(s.ctx, s.roots, step, EVERY_BOX_BLANK);
        expect(forSet.map((r) => r.blankBoxes), `${set.page}: ${step}`).toEqual(full.map((r) => r.blankBoxes));
      }
    }
  });

  /** The blank boxes of the spending row, as one step's set lists them. */
  function perPupilBlank(set?: StepSet): string[] {
    const s = scenarioNamed('FY2027 file, every box blank');
    const row = stepRows(s.ctx, s.roots, 'spending_town', EVERY_BOX_BLANK, set).find((r) => r.key === 'spend.per_pupil');
    return (row as FormulaRow).blankBoxes;
  }

  it("puts a row's own step's blank boxes first, by the set's step of a box", () => {
    expect(perPupilBlank().slice(0, 3)).toEqual(['spending', 'prek-1', 'k5-1']);
    // Move the pre-K box onto this step: it ranks with `spending`, in page order (it comes first there).
    const moved: StepSet = { ...FULL_STEP_SET, stepOfBox: new Map([...FULL_STEP_SET.stepOfBox, ['prek-1', 'spending_town' as StepKey]]) };
    expect(perPupilBlank(moved).slice(0, 3)).toEqual(['prek-1', 'spending', 'k5-1']);
  });

  it("lists the other blank boxes in the set's own page order", () => {
    // The step's own box leads; the rest follow the set's order, so a reversed order reverses them.
    const reversed: StepSet = { ...FULL_STEP_SET, boxOrder: [...FULL_STEP_SET.boxOrder].reverse() };
    const rest = perPupilBlank().slice(1);
    expect(rest.length).toBeGreaterThan(2);
    expect(perPupilBlank(reversed)[0]).toBe('spending');
    expect(perPupilBlank(reversed).slice(1)).toEqual([...rest].reverse());
  });
});

/** The label of the one input node fed by `slot`. */
function labelOfInputSlot(scenario: MatrixScenario, slot: string): string {
  const found = [...nodesById(scenario).values()].filter((n) => n.op === 'input' && tagOf(scenario.ctx, n)?.slot === slot);
  expect(found.length, slot).toBeGreaterThan(0);
  return (found[0] as CalcNode).label;
}

// ---------------------------------------------------------------------------
// Formula maps: a page's own boxes and names (the combiner passes its own; /model/ passes MODEL_MAPS).
// ---------------------------------------------------------------------------

/** Every input label and blocker ref under the scenario's roots: each string the Result list can hand to `blockerTarget`. */
function refsOf(s: MatrixScenario): string[] {
  const refs = new Set<string>();
  for (const n of nodesById(s).values()) {
    if (n.op === 'input') refs.add(n.label);
    for (const b of n.blockers) refs.add(b.ref);
  }
  return [...refs];
}

/** Each step's roots, as the page draws them: the scenario's roots for the steps, one year's roots for the compare box. */
function drawnSteps(s: MatrixScenario): { step: StepKey; roots: readonly CalcNode[] }[] {
  const steps = STEP_KEYS.map((step) => ({ step, roots: s.roots }));
  const years = s.compare === null ? [] : FOUNDATION_YEARS.map((y) => ({ step: 'compare' as StepKey, roots: (s.compare as NonNullable<MatrixScenario['compare']>).rootsFor(y) }));
  return [...steps, ...years];
}

describe('formula maps: no maps argument is /model/\'s maps', () => {
  const decorate = (label: string, box: string): string => `[${label}|${box}]`;

  it('gives the same rows, blank-box lines and blocker targets for every scenario in the matrix', () => {
    let rowCount = 0;
    let lineCount = 0;
    let targetCount = 0;
    for (const s of matrix) {
      for (const { step, roots } of drawnSteps(s)) {
        for (const blank of [NONE, EVERY_BOX_BLANK]) {
          const plain = stepRows(s.ctx, roots, step, blank);
          expect(stepRows(s.ctx, roots, step, blank, FULL_STEP_SET, MODEL_MAPS), `${s.name}: ${step}`).toStrictEqual(plain);
          rowCount += plain.length;
          for (const row of plain) {
            if (row.blankBoxes.length === 0) continue;
            lineCount += 1;
            expect(blankBoxesLine(row.blankBoxes, decorate, MODEL_MAPS), `${s.name}: ${row.key}`).toBe(blankBoxesLine(row.blankBoxes, decorate));
            expect(blankBoxesLine(row.blankBoxes, undefined, MODEL_MAPS)).toBe(blankBoxesLine(row.blankBoxes));
          }
        }
      }
      for (const ref of refsOf(s)) {
        const plain = blockerTarget(s.ctx, s.roots, ref);
        expect(blockerTarget(s.ctx, s.roots, ref, FULL_STEP_SET, MODEL_MAPS), `${s.name}: ${ref}`).toStrictEqual(plain);
        if (plain !== null) targetCount += 1;
      }
    }
    // Not vacuous: the matrix draws many rows, names blank boxes, and links blockers to boxes.
    expect(matrix.length).toBeGreaterThan(40);
    expect(rowCount).toBeGreaterThan(1000);
    expect(lineCount).toBeGreaterThan(100);
    expect(targetCount).toBeGreaterThan(100);
  });

  it('adds no fold and no input source to any /model/ row (the objects keep today\'s keys)', () => {
    for (const s of matrix) {
      for (const { step, roots } of drawnSteps(s)) {
        for (const row of stepRows(s.ctx, roots, step, EVERY_BOX_BLANK)) {
          expect(Object.keys(row), `${s.name}: ${row.key}`).not.toContain('foldNoun');
          for (const t of row.terms) if (t.kind === 'input') expect(Object.keys(t), `${s.name}: ${row.key}`).not.toContain('source');
        }
      }
    }
  });

  it('is built from the tables /model/ reads, not copies of them', () => {
    expect(MODEL_MAPS.boxForSlot).toBe(BOX_FOR_SLOT);
    expect(MODEL_MAPS.boxForKey).toBe(BOX_FOR_KEY);
    expect(MODEL_MAPS.shortName).toBe(SHORT_NAME);
    expect(MODEL_MAPS.boxLabel).toBe(BOX_LABEL);
    expect(MODEL_MAPS.nameOfKey).toBeUndefined();
    expect(MODEL_MAPS.foldNoun).toBeUndefined();
    expect(MODEL_MAPS.withInputSource).toBeUndefined();
  });
});

describe("formula maps: a page's own boxes", () => {
  /** /model/'s steps with the spending box renamed, as a page with its own box ids lists them. */
  const OWN_SET = makeStepSet({
    page: 'own boxes',
    steps: WIZARD_STEPS.map((s) => (s.id === 'spending_town' ? { ...s, boxes: s.boxes.map((b) => (b === 'spending' ? 'own-spending' : b)) } : s)),
    compareBoxes: COMPARE_BOXES,
    extraBoxes: [],
  });
  const OWN_MAPS: FormulaMaps = {
    ...MODEL_MAPS,
    boxForSlot: { ...BOX_FOR_SLOT, spending: 'own-spending' },
    boxForKey: { 'sparse.weight': 'own-density', 'sparse.small_school.weight': 'own-density' },
    boxLabel: { ...BOX_LABEL, 'own-spending': 'Spending of the whole group' },
  };

  /** The input terms of a row, by node id: the box each one leads to. */
  const boxesOf = (row: FormulaRow): Map<string, string | null> =>
    new Map(row.terms.flatMap((t) => (t.kind === 'input' ? [[t.nodeId, t.box] as const] : [])));

  it("sends a chip to the box the page's slot map names", () => {
    const s = scenarioNamed('worked example');
    const plain = boxesOf(rowKeyed(s, 'spending_town', 'spend.per_pupil'));
    const own = stepRows(s.ctx, s.roots, 'spending_town', NONE, OWN_SET, OWN_MAPS).find((r) => r.key === 'spend.per_pupil') as FormulaRow;
    const spendingNode = [...plain].find(([, box]) => box === 'spending')?.[0];
    expect(spendingNode).toBeDefined();
    expect(boxesOf(own).get(spendingNode as string)).toBe('own-spending');
    // Only the renamed box moves.
    for (const [id, box] of plain) if (id !== spendingNode) expect(boxesOf(own).get(id)).toBe(box);
  });

  it("sends a placeholder's chip to the box the page's key map names", () => {
    const s = scenarioNamed('sparsity none, density blank');
    let moved = 0;
    for (const step of STEP_KEYS) {
      const plain = stepRows(s.ctx, s.roots, step, NONE);
      const own = stepRows(s.ctx, s.roots, step, NONE, OWN_SET, OWN_MAPS);
      plain.forEach((row, i) => {
        for (const [id, box] of boxesOf(row)) {
          if (box !== 'density') continue;
          expect(boxesOf(own[i] as FormulaRow).get(id), `${step}: ${row.key}`).toBe('own-density');
          moved += 1;
        }
      });
    }
    expect(moved).toBeGreaterThan(0);
  });

  it("names a blank box of the page's own, with the page's label", () => {
    const s = scenarioNamed('FY2027 file, every box blank');
    const blank = new Set([...EVERY_BOX_BLANK].map((b) => (b === 'spending' ? 'own-spending' : b)));
    const own = stepRows(s.ctx, s.roots, 'spending_town', blank, OWN_SET, OWN_MAPS).find((r) => r.key === 'spend.per_pupil') as FormulaRow;
    expect(own.blankBoxes[0]).toBe('own-spending');
    expect(own.needs).toMatch(/^Spending of the whole group, /);
    // With /model/'s maps the same blank set names no spending box (its box is `spending`, not blank here).
    const plain = stepRows(s.ctx, s.roots, 'spending_town', blank).find((r) => r.key === 'spend.per_pupil') as FormulaRow;
    expect(plain.blankBoxes).not.toContain('own-spending');
    expect(plain.blankBoxes).not.toContain('spending');
  });

  it("labels a blank-box line from the page's own labels", () => {
    expect(blankBoxesLine(['own-spending'], undefined, OWN_MAPS)).toBe('Spending of the whole group is blank');
    expect(blankBoxesLine(['cla', 'own-spending'], undefined, OWN_MAPS)).toBe('Common level of appraisal and spending of the whole group are blank');
    expect(blankBoxesLine(['own-spending'])).toBe('own-spending is blank');
  });

  it("links a blocker to the page's own box and step", () => {
    const s = scenarioNamed('FY2027 file, every box blank');
    const ref = labelOfInputSlot(s, 'spending');
    expect(blockerTarget(s.ctx, s.roots, ref, OWN_SET, OWN_MAPS)).toEqual({ stepIndex: OWN_SET.ids.indexOf('spending_town'), box: 'own-spending' });
    // /model/'s maps name `spending`, which this page has no step for.
    expect(blockerTarget(s.ctx, s.roots, ref, OWN_SET)).toBeNull();
  });
});

describe("formula maps: a page's own names, input sources and folds", () => {
  const NAMES: Record<string, string> = { 'ud/a': 'Alpha', 'ud/b': 'Beta', 'ud/c': 'Gamma', 'ud/d': 'Delta' };
  const MEMBER = 'spend.member.';
  const POOL_NAMES: FormulaMaps = {
    ...MODEL_MAPS,
    nameOfKey: (key) => (key.startsWith(MEMBER) ? NAMES[key.slice(MEMBER.length)] : key === 'spend.pooled_base' ? 'spending of the districts' : undefined),
    withInputSource: true,
  };
  const POOL_MAPS: FormulaMaps = { ...POOL_NAMES, foldNoun: { 'spend.pooled_base': 'districts' } };
  const THREE: readonly MemberFigure[] = [
    ['ud/a', 1_000_000],
    ['ud/b', 2_400_000],
    ['ud/c', 600_000],
  ];

  /** The one row of a member tree (its sum), with the maps given. */
  function poolRow(members: readonly MemberFigure[], maps: FormulaMaps = POOL_MAPS, op: 'sum' | 'mean' = 'sum'): FormulaRow {
    const { ctx, roots } = memberSumTree(members, op);
    const found = stepRows(ctx, roots, 'spending_town', NONE, FULL_STEP_SET, maps);
    expect(found).toHaveLength(1);
    return found[0] as FormulaRow;
  }

  it("names terms and rows by the page's nameOfKey", () => {
    const row = poolRow(THREE);
    expect(row.name).toBe('spending of the districts');
    expect(row.terms.map((t) => t.name)).toEqual(['Alpha', 'Beta', 'Gamma']);
    // With no nameOfKey, the engine's label (no short name has these keys).
    expect(poolRow(THREE, MODEL_MAPS).terms.map((t) => t.name)).toEqual(['ud/a education spending', 'ud/b education spending', 'ud/c education spending']);
  });

  it('asks nameOfKey before the short names, and falls back to them when it has no name', () => {
    const maps: FormulaMaps = {
      ...POOL_MAPS,
      shortName: { ...SHORT_NAME, 'spend.member.ud/a': 'short A', 'spend.member.ud/z': 'short Z' },
    };
    const row = poolRow([...THREE, ['ud/z', 5]], maps);
    expect(row.terms.map((t) => t.name)).toEqual(['Alpha', 'Beta', 'Gamma', 'short Z']);
    // A shortName of the page's own is read too.
    expect(poolRow(THREE, { ...MODEL_MAPS, shortName: { 'spend.member.ud/b': 'short B' } }).terms[1]?.name).toBe('short B');
  });

  it("gives an input term the node's own source only when the page asks for it", () => {
    const row = poolRow([...THREE, ['ud/d', null]]);
    expect(row.terms.map((t) => (t.kind === 'input' ? t.source : 'not an input'))).toEqual([
      "ud/a's published budget",
      "ud/b's published budget",
      "ud/c's published budget",
      // A node with no value dropped its source: nothing is made up.
      '',
    ]);
    for (const t of poolRow(THREE, { ...POOL_MAPS, withInputSource: false }).terms) expect(Object.keys(t)).not.toContain('source');
  });

  it('folds a sum of three or more mapped terms, with the noun from the map', () => {
    expect(poolRow(THREE).foldNoun).toBe('districts');
    expect(poolRow([...THREE, ['ud/d', 1]]).foldNoun).toBe('districts');
    expect(poolRow(THREE, { ...POOL_MAPS, foldNoun: { 'spend.pooled_base': 'school districts' } }).foldNoun).toBe('school districts');
  });

  it('does not fold a sum of one or two terms', () => {
    for (const members of [THREE.slice(0, 1), THREE.slice(0, 2)]) {
      const row = poolRow(members);
      expect(row.terms).toHaveLength(members.length);
      expect(Object.keys(row), `${members.length} terms`).not.toContain('foldNoun');
    }
  });

  it('does not fold a row the map does not name, or a row that is no sum', () => {
    expect(Object.keys(poolRow(THREE, { ...POOL_MAPS, foldNoun: { 'spend.other': 'districts' } }))).not.toContain('foldNoun');
    expect(Object.keys(poolRow(THREE, POOL_NAMES))).not.toContain('foldNoun');
    const average = poolRow(THREE, POOL_MAPS, 'mean');
    expect(average.operator).toBe('average');
    expect(Object.keys(average)).not.toContain('foldNoun');
  });
});

describe('the form boxes each row rests on', () => {
  const example = scenarioNamed('example set');
  const boxesOf = (s: MatrixScenario, step: StepKey, name: string): string[] => {
    const found = rows(s, step).filter((r) => r.name === name);
    expect(found, `${s.name}: ${step} row ${name}`).toHaveLength(1);
    return [...(found[0] as FormulaRow).boxes].sort();
  };
  const YEAR_BOXES = ['prek-1', 'k5-1', 'g68-1', 'g912-1', 'prek-2', 'k5-2', 'g68-2', 'g912-2'];

  it('names the two year boxes under a grade average', () => {
    expect(boxesOf(example, 'students', 'pre-K average')).toEqual(['prek-1', 'prek-2']);
    expect(boxesOf(example, 'students', 'grades 9–12 average')).toEqual(['g912-1', 'g912-2']);
  });

  it('names every box under a sum, through the averages it adds', () => {
    expect(boxesOf(example, 'students', 'students counted')).toEqual([...YEAR_BOXES, 'state-placed'].sort());
    expect(boxesOf(example, 'students', 'students entered, both years')).toEqual([...YEAR_BOXES].sort());
  });

  it('keeps the low-income and English learner weights apart', () => {
    expect(boxesOf(example, 'extra_weight', 'extra for low-income homes')).toContain('econ');
    expect(boxesOf(example, 'extra_weight', 'extra for low-income homes')).not.toContain('el');
    expect(boxesOf(example, 'extra_weight', 'extra for English learners')).toContain('el');
    expect(boxesOf(example, 'extra_weight', 'extra for English learners')).not.toContain('econ');
  });

  it('counts how many State figure rows rest on the statewide average and the Act 84 box', () => {
    const withBox = (s: MatrixScenario, box: string): number => rows(s, 'state_figure').filter((r) => r.boxes.includes(box)).length;
    expect(rows(example, 'state_figure')).toHaveLength(6);
    expect(withBox(example, 'statewide-avg')).toBe(6);
    const fy2027 = scenarioNamed('FY2027 file');
    expect(rows(fy2027, 'state_figure')).toHaveLength(10);
    expect(withBox(fy2027, 'statewide-avg')).toBe(8);
    expect(withBox(fy2027, 'act84-decrease')).toBe(4);
  });

  it('lists the density box under every sparse-area row when the box is blank', () => {
    const blank = scenarioNamed('FY2027 file, every box blank');
    const sparse = rows(blank, 'sparse_small');
    expect(sparse).toHaveLength(3);
    for (const r of sparse) expect(r.boxes, r.name).toContain('density');
  });

  it('gives a row with no box of its own a list, with no repeats', () => {
    const [billed] = rows(example, 'result');
    expect((billed as FormulaRow).name).toBe('your tax rate as billed');
    expect(Array.isArray((billed as FormulaRow).boxes)).toBe(true);
    for (const step of ['students', 'extra_weight', 'sparse_small', 'spending_town', 'state_figure', 'result'] as const) {
      for (const r of rows(example, step)) expect(new Set(r.boxes).size, `${step}: ${r.name}`).toBe(r.boxes.length);
    }
  });
});
