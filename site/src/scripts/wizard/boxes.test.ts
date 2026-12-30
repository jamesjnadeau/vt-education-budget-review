import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { describe, expect, it } from 'vitest';

import type { ParameterSet } from '@vt-budget/model';
import { listParameterFiles, loadParameterFile } from '@vt-budget/model/parameters';

import { parseMode } from '../adjusted-mode.ts';
import { exampleParameters } from '../model-tool.ts';
import { rowId } from '../small-school-rows.ts';
import { blankBoxes, boxApplies, COUNT_BOXES, EXTRA_BOXES, schoolNamedFor, startValues } from './boxes.ts';
import { stepHasBlanks } from './state.ts';
import { COMPARE_BOXES, WIZARD_STEPS } from './steps.ts';
import { treeMatrix } from './tree-matrix.ts';

const HERE = dirname(fileURLToPath(import.meta.url));
const PARAMETERS_DIR = join(HERE, '..', '..', '..', '..', 'model', 'parameters');
const PAGE = join(HERE, '..', '..', 'components', 'ModelWizardPage.astro');

function yearSet(year: number): ParameterSet {
  const file = listParameterFiles(PARAMETERS_DIR).find((f) => f.fiscalYear === year);
  if (file === undefined) throw new Error(`no FY${year} parameter file`);
  return loadParameterFile(file.path);
}

/** A real year's set with the hold harmless floor switched on (no year file has it on today). */
function withFloorOn(set: ParameterSet): ParameterSet {
  const applies = set.parameters.get('membership.hold_harmless_applies');
  if (applies === undefined) throw new Error('no hold harmless switch');
  const parameters = new Map(set.parameters);
  parameters.set('membership.hold_harmless_applies', { ...applies, value: true });
  return { ...set, parameters };
}

/** The value="…" each count box starts with on the page (blank when it has none). */
function pageDefaults(): Record<string, string> {
  const page = readFileSync(PAGE, 'utf8');
  const out: Record<string, string> = {};
  for (const [tag, id] of page.matchAll(/<input id="([^"]+)"[^>]*>/g)) out[id as string] = /\svalue="([^"]*)"/.exec(tag)?.[1] ?? '';
  return out;
}

const YEAR_ONLY = ['act84-decrease', 'prior-year-membership', 'econ-prior', 'el-prior'];

/** Which of the year-only boxes apply, for a parameter set and a picker value. */
function applying(set: ParameterSet, mode: string): string[] {
  const m = parseMode(mode);
  return YEAR_ONLY.filter((id) => boxApplies(id, set, m.kind === 'live' && m.adjusted));
}

describe('the compare card boxes', () => {
  it('are outside the form: not count boxes and in no step\'s boxes list (they show on the compare step)', () => {
    expect(EXTRA_BOXES).toEqual(['fy2025-spending', 'foundation-rate', 'foundation-yield']);
    const onSteps = WIZARD_STEPS.flatMap((s) => s.boxes);
    for (const id of EXTRA_BOXES) {
      expect(COUNT_BOXES, id).not.toContain(id);
      expect(onSteps, id).not.toContain(id);
    }
  });

  it('are the boxes the compare rows name', () => {
    expect(EXTRA_BOXES).toEqual([...COMPARE_BOXES]);
  });
});

describe('the count boxes', () => {
  it('are the eight grade boxes, State-placed, the two group counts, density, spending and the appraisal ratio', () => {
    expect(COUNT_BOXES).toEqual([
      'prek-1', 'k5-1', 'g68-1', 'g912-1', 'prek-2', 'k5-2', 'g68-2', 'g912-2',
      'state-placed', 'econ', 'el', 'density', 'spending', 'cla',
    ]);
    const boxes = WIZARD_STEPS.flatMap((s) => s.boxes);
    for (const id of COUNT_BOXES) expect(boxes, id).toContain(id);
  });

  it('"Type my own" clears every count box and nothing else', () => {
    const own = startValues('own', pageDefaults());
    expect(Object.keys(own)).toEqual([...COUNT_BOXES]);
    for (const id of COUNT_BOXES) expect(own[id], id).toBe('');
    // The State's figure is not a count: it keeps what the year filled in.
    expect(own).not.toHaveProperty('statewide-avg');
  });

  it('"Use the example" puts back the made-up counts the page starts with', () => {
    const example = startValues('example', pageDefaults());
    expect(example).toMatchObject({
      'prek-1': '10', 'k5-1': '100', 'g68-1': '50', 'g912-1': '50',
      'prek-2': '20', 'k5-2': '200', 'g68-2': '100', 'g912-2': '100',
      'state-placed': '0', spending: '3370000',
    });
    // Boxes the page starts blank stay blank.
    expect(example).toMatchObject({ econ: '', el: '', density: '', cla: '' });
    expect(Object.keys(example)).toEqual([...COUNT_BOXES]);
    // The same after a district was loaded: the made-up counts, not the district's.
    expect(startValues('example', pageDefaults(), true)).toEqual(example);
  });

  it('"Type my own" after a district clears every count box too', () => {
    expect(startValues('own', pageDefaults(), true)).toEqual(startValues('own', pageDefaults()));
  });

  it('"Load a district" leaves the boxes for the load, unless a district was loaded before', () => {
    expect(startValues('district', pageDefaults())).toEqual({});
    const after = startValues('district', pageDefaults(), true);
    expect(Object.keys(after)).toEqual([...COUNT_BOXES]);
    for (const id of COUNT_BOXES) expect(after[id], id).toBe('');
  });
});

describe('which boxes apply to a parameter set', () => {
  it('in the example: none of the year-only boxes', () => {
    expect(applying(exampleParameters(), 'example')).toEqual([]);
  });

  it('in FY2027: the Act 84 box only', () => {
    expect(applying(yearSet(2027), '2027')).toEqual(['act84-decrease']);
  });

  it('in FY2026 adjusted: the Act 84 box and the two older-year counts', () => {
    expect(applying(yearSet(2026), '2026')).toEqual(['act84-decrease']);
    expect(applying(yearSet(2026), '2026-adjusted')).toEqual(['act84-decrease', 'econ-prior', 'el-prior']);
  });

  it("in a year with the hold harmless floor on: last year's membership", () => {
    expect(applying(yearSet(2025), '2025')).toEqual(['act84-decrease']);
    expect(applying(withFloorOn(yearSet(2025)), '2025')).toEqual(['act84-decrease', 'prior-year-membership']);
  });

  it('always: every other box', () => {
    const others = WIZARD_STEPS.flatMap((s) => s.boxes).filter((id) => !YEAR_ONLY.includes(id));
    for (const id of others) expect(boxApplies(id, exampleParameters(), false), id).toBe(true);
  });

  it("the small school's enrollment only when a small school is named", () => {
    expect(boxApplies('small-school-enrollment', exampleParameters(), false, true)).toBe(true);
    expect(boxApplies('small-school-enrollment', exampleParameters(), false, false)).toBe(false);
    expect(boxApplies('density', exampleParameters(), false, false)).toBe(true);
  });
});

describe('which boxes are blank', () => {
  const stateFigure = WIZARD_STEPS.find((s) => s.id === 'state_figure');
  const required = stateFigure?.required ?? [];

  it('in the example, an empty Act 84 box does not mark the State figure step', () => {
    const set = exampleParameters();
    const values: Record<string, string> = { 'statewide-avg': '20000', 'act84-decrease': '' };
    const blank = blankBoxes(required, (id) => values[id] ?? null, (id) => boxApplies(id, set, false));
    expect([...blank]).toEqual([]);
    expect(stepHasBlanks(required, (id) => blank.has(id))).toBe(false);
  });

  it('in FY2027, the same empty Act 84 box does', () => {
    const set = yearSet(2027);
    const values: Record<string, string> = { 'statewide-avg': '20000', 'act84-decrease': '' };
    const blank = blankBoxes(required, (id) => values[id] ?? null, (id) => boxApplies(id, set, false));
    expect([...blank]).toEqual(['act84-decrease']);
    expect(stepHasBlanks(required, (id) => blank.has(id))).toBe(true);
  });

  it('counts an empty or all-space box, not a 0, and never a hidden box', () => {
    const values: Record<string, string | null> = { spending: '', cla: '   ', 'state-placed': '0', density: null };
    const blank = blankBoxes(Object.keys(values), (id) => values[id] ?? null, () => true);
    expect([...blank]).toEqual(['spending', 'cla']);
  });

  it("in FY2025, when excess spending is paused, an empty State's figure does not mark the step", () => {
    const set = yearSet(2025);
    expect(set.parameters.get('tax.excess_spending_suspended')?.value).toBe(true);
    const values: Record<string, string> = { 'statewide-avg': '', 'act84-decrease': '0.05' };
    const blank = blankBoxes(required, (id) => values[id] ?? null, (id) => boxApplies(id, set, false));
    expect([...blank]).toEqual([]);
    expect(stepHasBlanks(required, (id) => blank.has(id))).toBe(false);
  });

  it("in FY2026 and FY2027 an empty State's figure marks the step", () => {
    for (const year of [2026, 2027]) {
      const set = yearSet(year);
      const values: Record<string, string> = { 'statewide-avg': '', 'act84-decrease': '0.05' };
      const blank = blankBoxes(required, (id) => values[id] ?? null, (id) => boxApplies(id, set, false));
      expect([...blank], String(year)).toEqual(['statewide-avg']);
    }
  });

  it("counts the State's figure as needed exactly when leaving it blank leaves the tax rate blank", () => {
    // The engine's own answer: the tree matrix builds each year with the box blank and everything else filled.
    const matrix = treeMatrix();
    for (const year of [2025, 2026, 2027]) {
      const scenario = matrix.find((s) => s.name === `FY${year} file, statewide average blank`);
      expect(scenario, String(year)).toBeDefined();
      const rateBlank = scenario?.result.rate.billedRate.value === null;
      expect(boxApplies('statewide-avg', yearSet(year), false), String(year)).toBe(rateBlank);
    }
    // FY2025 still has a rate with the box blank.
    expect(matrix.find((s) => s.name === 'FY2025 file, statewide average blank')?.result.rate.billedRate.value).not.toBeNull();
  });

  it('a row-1 name does not make a blank-named row 3 count as named (reads its own row)', () => {
    const values: Record<string, string> = { 'small-school-name': 'Hill School', 'small-school-name-2': 'Oak School', 'small-school-name-3': '' };
    const valueOf = (id: string): string | null => values[id] ?? null;
    expect(schoolNamedFor('small-school-enrollment', valueOf)).toBe(true);
    expect(schoolNamedFor('small-school-enrollment-2', valueOf)).toBe(true);
    expect(schoolNamedFor('small-school-enrollment-3', valueOf)).toBe(false);
    // A name of spaces is not a name; a name box missing from the page is not named.
    expect(schoolNamedFor('small-school-enrollment-3', (id) => (id === 'small-school-name-3' ? '   ' : 'Hill School'))).toBe(false);
    expect(schoolNamedFor('small-school-enrollment-4', valueOf)).toBe(false);
    // Another box is unaffected by any name.
    expect(schoolNamedFor('density', valueOf)).toBe(true);
    expect(schoolNamedFor('small-school-name-3', valueOf)).toBe(true);
    expect(schoolNamedFor('small-school-enrollment-11', () => null)).toBe(true);
  });

  it('applies a small-school row’s enrollment only when its own row has a name', () => {
    const set = yearSet(2026);
    expect(boxApplies('small-school-enrollment', set, false, true)).toBe(true);
    expect(boxApplies('small-school-enrollment', set, false, false)).toBe(false);
    for (const n of [2, 3, 10]) {
      const id = rowId('small-school-enrollment', n);
      expect(boxApplies(id, set, false, true), `${id} named`).toBe(true);
      expect(boxApplies(id, set, false, false), `${id} unnamed`).toBe(false);
    }
    // A name box always applies, named or not.
    expect(boxApplies('small-school-name-3', set, false, false)).toBe(true);
    // Another box is not touched by the school flag.
    expect(boxApplies('density', set, false, false)).toBe(true);
  });

  it('a blank row-3 enrollment is blank only when row 3 is named', () => {
    const set = yearSet(2026);
    const ids = ['small-school-enrollment-3'];
    const read = () => '';
    expect([...blankBoxes(ids, read, (id) => boxApplies(id, set, false, true))]).toEqual(['small-school-enrollment-3']);
    expect([...blankBoxes(ids, read, (id) => boxApplies(id, set, false, false))]).toEqual([]);
  });
});
