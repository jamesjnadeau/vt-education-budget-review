import { describe, expect, it } from 'vitest';

import type { StepKey } from '@vt-budget/model';

import { rowId, rowNumbers } from '../small-school-rows.ts';
import { EXTRA_BOXES } from './boxes.ts';
import { FULL_STEP_SET, makeStepSet, pageIdOf, stepSetFor, type PageId } from './page-steps.ts';
import { openingStep } from './state.ts';
import { COMPARE_BOXES, MODEL_MAPS, WIZARD_STEPS, type StepDef } from './steps.ts';

const PAGES: PageId[] = ['funding_taxes', 'foundation_best_guess'];
const FOUNDATION_IDS = ['start', 'students', 'extra_weight', 'sparse_small', 'spending_town', 'state_figure', 'compare'];

describe('stepSetFor: the Funding & Taxes page', () => {
  const set = stepSetFor('funding_taxes');

  it('has every wizard step, unchanged', () => {
    expect(set.page).toBe('funding_taxes');
    expect(set.steps).toEqual(WIZARD_STEPS);
    expect(set.steps).toHaveLength(8);
    expect(set.ids).toEqual(WIZARD_STEPS.map((s) => s.id));
  });

  it('lists the form boxes in step order, and allBoxes adds the extra boxes', () => {
    expect(set.boxes).toEqual(WIZARD_STEPS.flatMap((s) => s.boxes));
    expect(set.allBoxes).toEqual([...WIZARD_STEPS.flatMap((s) => s.boxes), ...EXTRA_BOXES]);
  });

  it('is the full set', () => {
    expect(FULL_STEP_SET).toBe(stepSetFor('funding_taxes'));
  });
});

describe('stepSetFor: the Foundation Formula Best Guess page', () => {
  const set = stepSetFor('foundation_best_guess');

  it('has the seven steps: every wizard step but Result', () => {
    expect(set.page).toBe('foundation_best_guess');
    expect(set.ids).toEqual(FOUNDATION_IDS);
    expect(set.steps.map((s) => s.id)).toEqual(FOUNDATION_IDS);
    expect(set.ids).not.toContain('result');
  });

  it('keeps every step exactly as it is on Funding & Taxes (title, bar, ask, boxes, required)', () => {
    for (const step of set.steps) {
      const original = WIZARD_STEPS.find((s) => s.id === step.id);
      expect(original, step.id).toBeDefined();
      expect(step, step.id).toEqual(original);
    }
  });

  it('has the same boxes as the full page: Result has none, so nothing is hidden', () => {
    const result = WIZARD_STEPS.find((s) => s.id === 'result');
    expect(result?.boxes).toEqual([]);
    expect(set.boxes).toEqual(FULL_STEP_SET.boxes);
    expect(set.allBoxes).toEqual(FULL_STEP_SET.allBoxes);
    expect(set.boxes).toContain('small-school-name');
    expect(set.boxes).toContain('small-school-enrollment');
    expect(set.boxes).toContain('prior-year-membership');
  });

  it('lists the small-school rows 2 and 10 (name and enrollment) on the sparse step, and labels them', () => {
    const sparse = set.steps.find((s) => s.id === 'sparse_small');
    for (const base of ['small-school-name', 'small-school-enrollment']) {
      for (const n of [2, 10]) expect(sparse?.boxes, rowId(base, n)).toContain(rowId(base, n));
    }
    for (const n of rowNumbers()) {
      expect(set.boxes, String(n)).toContain(rowId('small-school-name', n));
      expect(set.allBoxes, String(n)).toContain(rowId('small-school-enrollment', n));
    }
    expect(MODEL_MAPS.boxLabel['small-school-name-2']).toBe('Small school 2 name');
    expect(MODEL_MAPS.boxLabel['small-school-enrollment-2']).toBe('Small school 2 enrollment');
  });
});

describe.each(PAGES)('stepSetFor(%s): shape rules', (page) => {
  const set = stepSetFor(page);

  it('every step id exists in WIZARD_STEPS', () => {
    const known = new Set(WIZARD_STEPS.map((s) => s.id));
    for (const id of set.ids) expect(known.has(id as StepKey | 'start'), id).toBe(true);
  });

  it('ids match steps, in order', () => {
    expect(set.ids).toEqual(set.steps.map((s) => s.id));
  });

  it('required is a subset of boxes for each step', () => {
    for (const step of set.steps) {
      for (const box of step.required) expect(step.boxes, `${step.id}: ${box}`).toContain(box);
    }
  });

  it('no box appears in two steps', () => {
    const all = set.steps.flatMap((s) => s.boxes);
    expect(new Set(all).size).toBe(all.length);
    expect(set.boxes).toEqual(all);
  });

  it('allBoxes is boxes then EXTRA_BOXES', () => {
    expect(set.allBoxes).toEqual([...set.boxes, ...EXTRA_BOXES]);
  });

  it('numberOf is the 1-based position of each step on the page', () => {
    set.ids.forEach((id, i) => {
      expect(set.numberOf(id as StepKey | 'start'), id).toBe(i + 1);
    });
  });

  it('titleOf is the step title', () => {
    for (const step of set.steps) expect(set.titleOf(step.id), step.id).toBe(step.title);
  });
});

describe('numberOf and titleOf: Result and compare', () => {
  const full = stepSetFor('funding_taxes');
  const foundation = stepSetFor('foundation_best_guess');

  it('numberOf(result): 7 on Funding & Taxes (the brief says 8; #step-7 is Result there), 0 on the new page', () => {
    expect(full.numberOf('result')).toBe(7);
    expect(WIZARD_STEPS[6]?.id).toBe('result');
    expect(foundation.numberOf('result')).toBe(0);
  });

  it('numberOf(compare): last on both pages', () => {
    expect(full.numberOf('compare')).toBe(8);
    expect(foundation.numberOf('compare')).toBe(7);
  });

  it('titleOf(result) is "Result" on Funding & Taxes and empty on the new page', () => {
    expect(full.titleOf('result')).toBe('Result');
    expect(foundation.titleOf('result')).toBe('');
  });

  it('titleOf(compare) is the compare step title on both pages', () => {
    const title = WIZARD_STEPS.find((s) => s.id === 'compare')?.title;
    expect(title).toBeTruthy();
    expect(full.titleOf('compare')).toBe(title);
    expect(foundation.titleOf('compare')).toBe(title);
  });
});

describe('boxOrder and stepOfBox match what formula.ts and math-view.ts build from the globals', () => {
  // The expected values are built here as formula.ts (BOX_ORDER, STEP_OF_BOX) and
  // math-view.ts (STEP_OF_BOX) build them today.
  const expectedOrder = [...WIZARD_STEPS.flatMap((s) => s.boxes), ...COMPARE_BOXES];
  const expectedStepOf = new Map<string, StepKey | 'start'>([
    ...WIZARD_STEPS.flatMap((s) => s.boxes.map((box) => [box, s.id] as const)),
    ...COMPARE_BOXES.map((box) => [box, 'compare'] as const),
  ]);

  it('for the full set', () => {
    const set = stepSetFor('funding_taxes');
    expect(set.boxOrder).toEqual(expectedOrder);
    expect([...set.stepOfBox]).toEqual([...expectedStepOf]);
    expect(set.stepOfBox.size).toBe(expectedStepOf.size);
  });

  it('compare boxes map to compare, on both pages', () => {
    for (const page of PAGES) {
      const set = stepSetFor(page);
      for (const box of COMPARE_BOXES) expect(set.stepOfBox.get(box), `${page}: ${box}`).toBe('compare');
    }
  });

  it('for the new page: the same, since only Result (no boxes) is left out', () => {
    const set = stepSetFor('foundation_best_guess');
    expect(set.boxOrder).toEqual(expectedOrder);
    expect([...set.stepOfBox]).toEqual([...expectedStepOf]);
  });

  it('an unknown box has no step', () => {
    expect(stepSetFor('funding_taxes').stepOfBox.get('no-such-box')).toBeUndefined();
  });
});

describe('pageIdOf', () => {
  it('falls back to funding_taxes for a missing or unknown value', () => {
    expect(pageIdOf(undefined)).toBe('funding_taxes');
    expect(pageIdOf(null)).toBe('funding_taxes');
    expect(pageIdOf('')).toBe('funding_taxes');
    expect(pageIdOf('nope')).toBe('funding_taxes');
  });

  it('knows both page ids', () => {
    expect(pageIdOf('funding_taxes')).toBe('funding_taxes');
    expect(pageIdOf('foundation_best_guess')).toBe('foundation_best_guess');
  });

  it('does not read inherited object keys as pages', () => {
    expect(pageIdOf('constructor')).toBe('funding_taxes');
    expect(pageIdOf('__proto__')).toBe('funding_taxes');
    expect(pageIdOf('toString')).toBe('funding_taxes');
  });

  it('gives a set for every id it returns', () => {
    for (const value of [undefined, '', 'nope', 'funding_taxes', 'foundation_best_guess']) {
      expect(stepSetFor(pageIdOf(value)).steps.length).toBeGreaterThan(0);
    }
  });
});

describe('openingStep on the new page (a link that names a step the page lacks)', () => {
  const ids = stepSetFor('foundation_best_guess').ids;

  it('#step-8 opens at step 1: there are seven steps', () => {
    expect(openingStep('', '#step-8', ids)).toBe(0);
  });

  it('#step-7 is the last step, the card', () => {
    expect(openingStep('', '#step-7', ids)).toBe(6);
    expect(ids[6]).toBe('compare');
  });

  it('a query with form fields and no Result step opens at the last step', () => {
    expect(openingStep('?spending=1000', '', ids)).toBe(6);
  });

  it('a query with only card boxes opens at the card', () => {
    expect(openingStep('?fy2025_spending=12000000', '', ids)).toBe(6);
    expect(openingStep('?mode=example&foundation_yield=10000&foundation_rate=1.1', '', ids)).toBe(6);
  });

  it('a query with only the mode opens at Start', () => {
    expect(openingStep('?mode=example', '', ids)).toBe(0);
  });

  it('on Funding & Taxes, #step-7 is Result and #step-8 is the card', () => {
    const full = stepSetFor('funding_taxes').ids;
    expect(openingStep('', '#step-7', full)).toBe(full.indexOf('result'));
    expect(openingStep('', '#step-8', full)).toBe(full.indexOf('compare'));
  });
});

describe('makeStepSet: a page with its own step list', () => {
  const step = (id: string, boxes: string[] = [], required: string[] = []): StepDef => ({
    id,
    title: `Title ${id}`,
    bar: `Bar ${id}`,
    ask: `Ask ${id}`,
    boxes,
    required,
  });
  const steps = [step('start', ['mode']), step('districts', ['pick-a', 'pick-b'], ['pick-a']), step('compare')];
  const set = makeStepSet({ page: 'combiner', steps, compareBoxes: ['cmp-1', 'cmp-2'], extraBoxes: ['extra-1'] });

  it('carries the page name and the step list as given', () => {
    expect(set.page).toBe('combiner');
    expect(set.steps).toBe(steps);
  });

  it('takes ids that are not engine step keys, in order', () => {
    expect(set.ids).toEqual(['start', 'districts', 'compare']);
  });

  it('numberOf is 1-based, and 0 for a step the page lacks', () => {
    expect(set.numberOf('start')).toBe(1);
    expect(set.numberOf('districts')).toBe(2);
    expect(set.numberOf('compare')).toBe(3);
    expect(set.numberOf('nope')).toBe(0);
    expect(set.numberOf('result')).toBe(0);
  });

  it('titleOf is the step title, and empty for a step the page lacks', () => {
    expect(set.titleOf('districts')).toBe('Title districts');
    expect(set.titleOf('nope')).toBe('');
  });

  it("boxes are the steps' boxes in order; allBoxes adds the extra boxes; boxOrder adds the compare boxes", () => {
    expect(set.boxes).toEqual(['mode', 'pick-a', 'pick-b']);
    expect(set.allBoxes).toEqual(['mode', 'pick-a', 'pick-b', 'extra-1']);
    expect(set.boxOrder).toEqual(['mode', 'pick-a', 'pick-b', 'cmp-1', 'cmp-2']);
  });

  it("stepOfBox maps each step's boxes to its id, and the compare boxes to compare", () => {
    expect([...set.stepOfBox]).toEqual([
      ['mode', 'start'],
      ['pick-a', 'districts'],
      ['pick-b', 'districts'],
      ['cmp-1', 'compare'],
      ['cmp-2', 'compare'],
    ]);
    expect(set.stepOfBox.get('extra-1')).toBeUndefined();
  });

  it('with no compare boxes, boxOrder is boxes and no box maps to compare', () => {
    const plain = makeStepSet({ page: 'p', steps: [step('start'), step('districts', ['pick-a'])], compareBoxes: [], extraBoxes: [] });
    expect(plain.ids).toEqual(['start', 'districts']);
    expect(plain.boxOrder).toEqual(['pick-a']);
    expect(plain.allBoxes).toEqual(['pick-a']);
    expect([...plain.stepOfBox]).toEqual([['pick-a', 'districts']]);
  });

  it('refuses compare boxes when the page has no compare step', () => {
    expect(() => makeStepSet({ page: 'p', steps: [step('start')], compareBoxes: ['cmp-1'], extraBoxes: [] })).toThrow(/compare/);
  });

  it('rebuilding the Funding & Taxes page by hand gives the same set as stepSetFor', () => {
    const rebuilt = makeStepSet({ page: 'funding_taxes', steps: WIZARD_STEPS, compareBoxes: COMPARE_BOXES, extraBoxes: EXTRA_BOXES });
    const built = stepSetFor('funding_taxes');
    expect(rebuilt.ids).toEqual(built.ids);
    expect(rebuilt.boxes).toEqual(built.boxes);
    expect(rebuilt.allBoxes).toEqual(built.allBoxes);
    expect(rebuilt.boxOrder).toEqual(built.boxOrder);
    expect([...rebuilt.stepOfBox]).toEqual([...built.stepOfBox]);
  });
});
