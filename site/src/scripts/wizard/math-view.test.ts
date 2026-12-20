import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { describe, expect, it, vi } from 'vitest';
import { parse as parseYaml } from 'yaml';

import { exampleDeflator, FOUNDATION_YEARS, type CalcNode, type DeflatorRecord, type StepKey } from '@vt-budget/model';

import { stepRows, type FormulaRow, type Term } from './formula.ts';
import { focusView } from './math-focus.ts';
import { chipClass, citationText, foldOpenKey, gotoBoxButton, mathMarkup, renderMath } from './math-view.ts';
import { FULL_STEP_SET, makeStepSet, stepSetFor, type StepSet } from './page-steps.ts';
import { BOX_LABEL, COMPARE_BOXES, MODEL_MAPS, PICKED_BY, WIZARD_STEPS, type FormulaMaps } from './steps.ts';
import { buildScenario, memberSumTree, rebuild, treeMatrix, type MatrixScenario, type MemberFigure } from './tree-matrix.ts';

const matrix = treeMatrix();

function scenarioNamed(name: string): MatrixScenario {
  const found = matrix.find((s) => s.name === name);
  if (found === undefined) throw new Error(`no scenario named ${name}`);
  return found;
}

const NONE: ReadonlySet<string> = new Set();

/** The math box's markup for one step of a scenario. */
function markup(
  name: string,
  step: StepKey,
  opts: { blank?: ReadonlySet<string>; lit?: string | null; open?: ReadonlySet<string> } = {},
): string {
  const s = scenarioNamed(name);
  return mathMarkup(stepRows(s.ctx, s.roots, step, opts.blank ?? NONE), step, opts.lit ?? null, opts.open ?? NONE);
}

/** The markup of the one row whose node carries `key` (from its opening tag to the next row). */
function rowMarkup(html: string, key: string): string {
  const start = html.indexOf(`data-row="${key}"`);
  expect(start, `row ${key}`).toBeGreaterThanOrEqual(0);
  const next = html.indexOf('data-row="', start + 1);
  return html.slice(start, next < 0 ? undefined : next);
}

/** Every opening tag with the attribute, whole. */
function tagsWith(html: string, attr: string): string[] {
  return [...html.matchAll(new RegExp(`<[a-z]+\\b[^>]*\\b${attr}[^>]*>`, 'g'))].map((m) => m[0]);
}

const count = (html: string, needle: string): number => html.split(needle).length - 1;

const STEPS: readonly StepKey[] = WIZARD_STEPS.flatMap((s) => (s.id === 'start' ? [] : [s.id]));

/** Every number box the "every box blank" scenarios leave empty, as the page would report them. */
const EVERY_BOX_BLANK: ReadonlySet<string> = new Set(
  WIZARD_STEPS.filter((s) => s.id !== 'start')
    .flatMap((s) => s.boxes)
    .filter((id) => id !== 'cla-town'),
);

describe('chipClass', () => {
  const input = (value: number | null): Term => ({ kind: 'input', nodeId: 'n1', value, text: '1', name: 'a box', box: 'spending' });
  const law = (value: number | null): Term => ({
    kind: 'law',
    nodeId: 'n2',
    value,
    text: '1',
    name: 'a weight',
    key: null,
    citation: '16 V.S.A. § 4010',
    verified: true,
  });
  const carried = (value: number | null): Term => ({ kind: 'carried', nodeId: 'n3', value, text: '1', name: 'a sum', fromStep: 'students' });
  const local = (value: number | null): Term => ({ kind: 'local', nodeId: 'n4', value, text: '1', name: 'a product' });

  it('names each kind of term', () => {
    expect(chipClass(input(3))).toBe('c in');
    expect(chipClass(law(0.5))).toBe('c law');
    expect(chipClass(carried(315))).toBe('c carry');
    expect(chipClass(local(37.5))).toBe('c');
  });

  it('adds na to a term with no value, and only then', () => {
    expect(chipClass(input(null))).toBe('c in na');
    expect(chipClass(law(null))).toBe('c law na');
    expect(chipClass(carried(null))).toBe('c carry na');
    expect(chipClass(local(null))).toBe('c na');
    // Zero is a value.
    expect(chipClass(input(0))).toBe('c in');
  });
});

describe('the math box markup', () => {
  it('draws one row per formula row, with the step result in a green chip', () => {
    const html = markup('worked example', 'students');
    const s = scenarioNamed('worked example');
    const rows = stepRows(s.ctx, s.roots, 'students', NONE);
    expect(count(html, 'data-row="')).toBe(rows.length);
    expect(rowMarkup(html, 'students.total')).toContain('<span class="c res">315.0</span>');
  });

  it('writes the four sums with their operator, and average and larger in words', () => {
    const students = markup('worked example', 'students');
    expect(rowMarkup(students, 'students.band_mean.prek')).toMatch(/average of <button[^>]*>10\.0<small>pre-K, older year<\/small><\/button> and <button/);
    expect(rowMarkup(students, 'students.total')).toContain('<span class="op">+</span>');
    const spending = markup('worked example', 'spending_town');
    expect(rowMarkup(spending, 'spend.per_pupil')).toContain('<span class="op">÷</span>');
    const state = markup('worked example', 'state_figure');
    expect(rowMarkup(state, 'state.threshold')).toContain('<span class="op">×</span>');
    expect(rowMarkup(state, 'state.excess')).toContain('<span class="op">−</span>');
    expect(rowMarkup(state, 'state.adjustment')).toMatch(/the larger of <span class="c">0\.6977/);
  });

  it('makes each input chip a button tied to its box, lit when that box has focus', () => {
    const plain = markup('worked example', 'students');
    expect(tagsWith(plain, 'data-chip="prek-1"')).toHaveLength(2); // the pre-K average, and the entered total
    for (const chip of tagsWith(plain, 'data-chip=')) expect(chip).not.toContain(' lit');

    const lit = markup('worked example', 'students', { lit: 'prek-1' });
    const litChips = tagsWith(lit, 'data-chip="prek-1"');
    expect(litChips).toHaveLength(2);
    for (const chip of litChips) expect(chip).toMatch(/^<button type="button" class="c in lit"/);
    for (const chip of tagsWith(lit, 'data-chip="k5-1"')) expect(chip).toMatch(/class="c in"/);
  });

  it('makes a carried chip a button that names and goes to the step it came from', () => {
    const html = markup('worked example', 'spending_town');
    const [goto] = tagsWith(rowMarkup(html, 'spend.per_pupil'), 'data-goto=');
    expect(goto).toMatch(/^<button type="button" class="c carry" data-goto="sparse_small"/);
    expect(goto).toContain('title="Worked out on step 4: Sparse areas and small schools. Click to go back to it."');
    // Not title-only: the button's name says what it is and what it does.
    expect(goto).toContain('aria-label="483.0 weighted students, from step 4: go back to step 4"');
    expect(rowMarkup(html, 'spend.per_pupil')).toContain('483.0<small>weighted students · step 4</small>');
  });

  it("names an input chip's box in its accessible name, with a space after the number", () => {
    const [chip] = tagsWith(markup('worked example', 'students'), 'data-chip="prek-1"');
    expect(chip).toContain('aria-label="10.0 pre-K, older year: go to the box “Pre-K count for the older year”"');
  });

  it('shows a law number in a dashed chip that a keyboard reaches, named with its citation', () => {
    const html = markup('FY2027 file', 'extra_weight');
    const row = rowMarkup(html, 'weights.poverty');
    const [chip] = tagsWith(row, 'data-law');
    expect(chip).toMatch(/^<button type="button" class="c law" data-law /);
    expect(chip).toContain(
      'aria-label="1.03 low-income weight, from the law: 16 V.S.A. § 4010(d)(2) (Vermont law, title 16, section 4010)"',
    );
    expect(row).toContain('1.03<small>low-income weight</small>');
    expect(row).not.toContain('not verified');
  });

  it('puts a Law line with the citation, as text, in the row for every law number', () => {
    for (const name of ['FY2027 file', 'FY2025 file', 'example set', 'FY2027 file, every box blank']) {
      const s = scenarioNamed(name);
      for (const step of STEPS) {
        const rows = stepRows(s.ctx, s.roots, step, name.includes('blank') ? EVERY_BOX_BLANK : NONE);
        const html = mathMarkup(rows, step, null, NONE);
        for (const row of rows) {
          const laws = row.terms.filter((t): t is Extract<Term, { kind: 'law' }> => t.kind === 'law');
          const markupOfRow = rowMarkup(html, row.key);
          // One law chip a keyboard reaches (a button), and one Law line, for each law number.
          expect(count(markupOfRow, 'class="wizard-law"'), `${name}: ${row.key}`).toBe(laws.length);
          expect(tagsWith(markupOfRow, 'class="c law').filter((c) => c.startsWith('<button')), `${name}: ${row.key}`).toHaveLength(laws.length);
          for (const law of laws) {
            expect(markupOfRow, `${name}: ${row.key}`).toContain(`Law: ${law.name} (${law.text}) comes from ${citationText(law.citation)}`);
          }
          if (laws.length > 0) expect(markupOfRow, `${name}: ${row.key}`).toContain('<details class="wizard-why">');
        }
      }
    }
  });

  it('explains the State adjustment in plain words on its Law line', () => {
    const row = rowMarkup(markup('FY2027 file', 'spending_town'), 'spend.cla_ratio');
    expect(row).toContain(
      'Law: State adjustment (0.7033) comes from 32 V.S.A. § 5401(17) (Vermont law, title 32, section 5401). ' +
        "The State adjustment is all towns' property values on the tax lists, divided by what the same property is worth at market value.</p>",
    );
  });

  it('glosses a Vermont statute citation in plain words', () => {
    expect(citationText('16 V.S.A. § 4010(d)(1)(B)')).toBe('16 V.S.A. § 4010(d)(1)(B) (Vermont law, title 16, section 4010)');
    expect(citationText('2024 Acts and Resolves No. 84, Sec. 3(c)')).toBe('2024 Acts and Resolves No. 84, Sec. 3(c)');
    expect(citationText('')).toBe('no citation on file');
    expect(citationText('SYNTHETIC TEST FIXTURE: not a statutory value and not Vermont law')).toBe(
      'the example, not Vermont law (a made-up number)',
    );
  });

  it('ties the sparsity weight from the law to the density box that picks it', () => {
    // The density box feeds no node of its own, so without this a filled density box would light nothing.
    const row = rowMarkup(markup('worked example', 'sparse_small', { lit: 'density' }), 'sparse.weight');
    const [chip] = tagsWith(row, 'data-chip="density"');
    expect(chip).toMatch(/^<button type="button" class="c law lit" data-chip="density"/);
    expect(chip).toContain('Picked by the number of people per square mile');
    // The students counted in the same row stay a carried chip.
    expect(tagsWith(row, 'data-goto="students"')).toHaveLength(1);
  });

  it('marks a law number that is not verified', () => {
    const row = rowMarkup(markup('FY2027 file, poverty weight unverified', 'extra_weight'), 'weights.poverty');
    expect(row).toContain('<span class="tag unverified">not verified</span>');
  });

  it('shows a dash and a plain Needs line on every row when every box is blank, never the engine wording', () => {
    for (const name of ['every box blank', 'every box blank, adjusted', 'FY2027 file, every box blank']) {
      for (const step of STEPS) {
        const s = scenarioNamed(name);
        const rows = stepRows(s.ctx, s.roots, step, EVERY_BOX_BLANK);
        const html = mathMarkup(rows, step, null, NONE);
        expect(count(html, 'class="c res na">—</span>'), `${name}: ${step}`).toBe(rows.length);
        // The Needs line's text, with its "Go to step N" links dropped.
        const needs = [...html.matchAll(/<p class="wizard-need">Needs: (.*?)<\/p>/g)].map((m) =>
          (m[1] as string).replace(/ \(<button [^>]*>Go to step \d<\/button>\)/g, ''),
        );
        expect(needs, `${name}: ${step}`).toHaveLength(rows.length);
        for (const line of needs) expect(line, `${name}: ${step}`).toMatch(/^[^<]* (is|are) blank$/);
        expect(html).not.toContain('not published');
        expect(html).not.toContain('In legal words'); // the engine's explanation of a gap says "not published"
        for (const row of rows) expect(html).not.toContain(row.explanation);
        expect(html).not.toContain('blocked:');
        expect(html).not.toContain('class="tag'); // e.g. "not computable from public data" for a blank Act 84 box
      }
    }
  });

  it('names the blank box on the row it stops', () => {
    const row = rowMarkup(markup('worked example', 'spending_town', { blank: new Set(['cla']) }), 'spend.cla_ratio');
    // A filled box stays filled: the scenario has a ratio, so no Needs line.
    expect(row).not.toContain('Needs:');
    const blank = scenarioNamed('every box blank');
    const html = mathMarkup(stepRows(blank.ctx, blank.roots, 'spending_town', new Set(['spending'])), 'spending_town', null, NONE);
    expect(rowMarkup(html, 'spend.per_pupil')).toContain('<p class="wizard-need">Needs: Education spending is blank</p>');
  });

  it('adds a "Go to step N" link after a blank box that sits on another step, and only there', () => {
    const s = scenarioNamed('FY2027 file, every box blank');
    const rows = stepRows(s.ctx, s.roots, 'spending_town', EVERY_BOX_BLANK);
    const row = rowMarkup(mathMarkup(rows, 'spending_town', null, NONE), 'spend.per_pupil');
    // Spending sits on this step: no link. The pre-K count sits on step 2.
    expect(row).toContain('Needs: Education spending, pre-K count for the older year (<button');
    const links = tagsWith(row, 'data-goto-box=');
    const shown = rows.find((r) => r.key === 'spend.per_pupil')?.blankBoxes.slice(1, 3) ?? [];
    expect(shown).toEqual(['prek-1', 'k5-1']);
    expect(links).toEqual([
      '<button type="button" class="wizard-goto" data-goto-box="prek-1" aria-label="Go to step 2, the box “Pre-K count for the older year”">',
      '<button type="button" class="wizard-goto" data-goto-box="k5-1" aria-label="Go to step 2, the box “K–5 count for the older year”">',
    ]);
    expect(row).toContain('>Go to step 2</button>), K–5 count for the older year');
    // Every link on every step names a box on another step, and the step it says.
    for (const step of STEPS) {
      const html = mathMarkup(stepRows(s.ctx, s.roots, step, EVERY_BOX_BLANK), step, null, NONE);
      for (const m of html.matchAll(/data-goto-box="([^"]+)" aria-label="[^"]*">Go to step (\d)</g)) {
        const at = WIZARD_STEPS.findIndex((w) => w.boxes.includes(m[1] as string)) + 1;
        expect(String(at), `${step}: ${m[1]}`).toBe(m[2]);
        expect(WIZARD_STEPS[at - 1]?.id, `${step}: ${m[1]}`).not.toBe(step);
      }
    }
  });

  it('says a box left blank that counts as none is none, not a typed 0', () => {
    const html = markup('worked example', 'state_figure', { blank: new Set(['capital-reserve', 'bond-exclusion']) });
    // The worked example has no capital reserve or bond figure, so no row is built on them.
    expect(html).not.toContain('capital-reserve');
    const bonds = markup('bonds only', 'state_figure', { blank: new Set(['capital-reserve']) });
    expect(bonds).toContain('none entered (counted as 0)<small>');
  });

  it('shows a range as a range, and a status the way Show the work does', () => {
    const name = 'grades 9-12 weight contingent, with a range';
    const s = scenarioNamed(name);
    const rows = stepRows(s.ctx, s.roots, 'extra_weight', NONE);
    const ranged = rows.find((r) => r.key === 'weights.grade.g912');
    expect(ranged?.rangeText).not.toBeNull();
    const row = rowMarkup(mathMarkup(rows, 'extra_weight', null, NONE), 'weights.grade.g912');
    expect(row).toContain(`<span class="wizard-range">range ${ranged?.rangeText}</span>`);
    expect(row).toContain('<span class="tag contingent">contingent on legislation</span>');
  });

  it('gives an estimate its note, from the engine', () => {
    const s = scenarioNamed('estimated inputs');
    const rows = stepRows(s.ctx, s.roots, 'students', NONE);
    const estimated = rows.find((r) => r.key === 'students.band_mean.prek');
    expect(estimated?.estimated).toBe(true);
    const row = rowMarkup(mathMarkup(rows, 'students', null, NONE), 'students.band_mean.prek');
    expect(row).toContain('<span class="tag estimated">estimate</span>');
    expect(row).toContain(`<p class="wizard-estimate">${estimated?.estimateNote}</p>`);
    expect(rowMarkup(mathMarkup(rows, 'students', null, NONE), 'students.band_mean.k5')).not.toContain('estimate');
  });

  it('says what a clamp or a rounding does', () => {
    expect(rowMarkup(markup('worked example', 'state_figure'), 'state.excess')).toContain(
      '<p class="wizard-hint">This is never below 0. If spending is under the line, nothing is added.</p>',
    );
    expect(rowMarkup(markup('FY2027 file', 'state_figure'), 'state.act84_decrease')).toContain(
      '<p class="wizard-hint">Rounded to 3 decimal places.</p>',
    );
  });

  it('shows a rule check as a badge, not as an addend', () => {
    const row = rowMarkup(markup('worked example', 'students'), 'students.band_mean.k5');
    expect(row).toContain('<span class="badge">✓ rule checked: the law averages two years of counts (adds nothing)</span>');
  });

  it('folds the engine wording away under an honest name, and keeps open the ones the reader opened', () => {
    // The engine's explanation is legal wording: no math box anywhere calls it plain.
    for (const s of matrix) for (const step of STEPS) expect(markup(s.name, step), `${s.name}: ${step}`).not.toContain('In plain words');
    const s = scenarioNamed('worked example');
    const rows = stepRows(s.ctx, s.roots, 'students', NONE);
    const total = rows.find((r) => r.key === 'students.total');
    const closed = mathMarkup(rows, 'students', null, NONE);
    expect(rowMarkup(closed, 'students.total')).toContain('<details class="wizard-why"><summary>In legal words</summary>');
    expect(closed).not.toContain('<details class="wizard-why" open>');
    const open = mathMarkup(rows, 'students', null, new Set(['students.total']));
    expect(count(open, '<details class="wizard-why" open>')).toBe(1);
    expect(rowMarkup(open, 'students.total')).toContain(`<details class="wizard-why" open><summary>In legal words</summary><p>${total?.explanation}</p>`);
  });

  it('puts the legend for yellow, dashed and green under the rows, once', () => {
    const html = markup('worked example', 'result');
    expect(count(html, 'class="wizard-legend"')).toBe(1);
    expect(html.indexOf('class="wizard-legend"')).toBeGreaterThan(html.lastIndexOf('data-row="'));
    expect(html).toContain('<span class="c in lit">yellow</span>');
    expect(html).toContain('<span class="c law">dashed</span>');
    expect(html).toContain('<span class="c carry">green</span>');
    // A row's own result is green too, so green is "worked out", not "from an earlier step".
    expect(html).toContain('<span class="c carry">green</span> a worked-out number (click one from an earlier step to go back)');
  });

  it('shows the billed rate on the Result step', () => {
    const html = markup('worked example', 'result');
    expect(count(html, 'data-row="')).toBe(1);
    expect(rowMarkup(html, 'result.billed')).toContain('<span class="c res">$1.2500</span>');
  });

  const valueRow: FormulaRow = {
    nodeId: 'n9',
    key: 'state.excess',
    name: 'excess spending <suspended>',
    operator: 'value',
    terms: [],
    resultText: '$0',
    resultValue: 0,
    status: 'ok',
    range: null,
    rangeText: null,
    estimated: false,
    estimateNote: null,
    badges: [],
    hint: null,
    needs: null,
    blankBoxes: [],
    boxes: [],
    explanation: 'Excess spending is paused this year, so "nothing" is added & the rate stands.',
  };

  it('draws a node with no formula as a labeled value with its explanation in view', () => {
    const html = mathMarkup([valueRow], 'state_figure', null, NONE);
    const row = rowMarkup(html, 'state.excess');
    expect(row).toContain('<span class="c res">$0</span>');
    expect(row).not.toContain('class="op"');
    expect(row).toContain('<p class="wizard-explain">Excess spending is paused this year, so &quot;nothing&quot; is added &amp; the rate stands.</p>');
    expect(row).not.toContain('<details');
  });

  it('escapes every engine string', () => {
    const html = mathMarkup([valueRow], 'state_figure', null, NONE);
    expect(html).toContain('Excess spending &lt;suspended&gt;');
    expect(html).not.toContain('<suspended>');
  });

  it('says so when a step has nothing to work out', () => {
    expect(mathMarkup([], 'sparse_small', null, NONE)).toContain('Nothing to work out on this step for the numbers you gave.');
  });
});

// ---------------------------------------------------------------------------
// The compare box: the foundation formula's rows for one year.
// ---------------------------------------------------------------------------

type CompareYear = 2030 | 2031 | 2032 | 2033 | 2034;
const CARD_BOXES: ReadonlySet<string> = new Set(['fy2025-spending', 'foundation-rate', 'foundation-yield']);
const COMPARE_YEARS: readonly CompareYear[] = [2030, 2031, 2032, 2033, 2034];

/** The compare box's markup for one year of a foundation scenario (the page draws `compare.rootsFor(year)`). */
function compareMarkup(s: MatrixScenario, year: CompareYear, blank: ReadonlySet<string> = NONE, lit: string | null = null): string {
  if (s.compare === null) throw new Error(`${s.name} has no compare tree`);
  return mathMarkup(stepRows(s.ctx, s.compare.rootsFor(year), 'compare', blank), 'compare', lit, NONE);
}

function realSeries(): DeflatorRecord {
  const file = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..', '..', 'warehouse', 'bea-deflator', 'state-local-deflator.yaml');
  return parseYaml(readFileSync(file, 'utf8')) as DeflatorRecord;
}

/** The filled foundation scenario, built again with another price series. */
function withSeries(series: DeflatorRecord | null): MatrixScenario {
  const filled = scenarioNamed('foundation card, filled');
  return buildScenario('filled, other series', filled.parameters, filled.boxes, {
    boxes: (filled.foundation as NonNullable<MatrixScenario['foundation']>).boxes,
    series,
  });
}

describe('the compare box: the smaller-of operator', () => {
  const filled = scenarioNamed('foundation card, filled');

  it('reads "the smaller of A and B =" for the cap row, in words and not as a symbol', () => {
    const row = rowMarkup(compareMarkup(filled, 2030), 'compare.supplemental');
    expect(row).toMatch(/the smaller of <span class="c">[^<]*<small>spending above the payment<\/small><\/span> and <span class="c">[^<]*<small>limit on extra spending<\/small><\/span><span class="op">=<\/span>/);
    expect(count(row, 'smaller of')).toBe(1);
    expect(row).not.toContain('<span class="op">smaller</span>');
    // The larger-of row keeps its own words.
    expect(row).not.toContain('the larger of');
  });

  it('draws the sums and products of the rest of the box with their symbols', () => {
    const html = compareMarkup(filled, 2030);
    expect(rowMarkup(html, 'compare.payment')).toContain('<span class="op">+</span>');
    expect(rowMarkup(html, 'compare.formula_payment')).toContain('<span class="op">×</span>');
    expect(rowMarkup(html, 'compare.gap')).toContain('<span class="op">−</span>');
    expect(rowMarkup(html, 'compare.billed_rate')).toContain('<span class="op">÷</span>');
  });
});

describe('the compare box: the data chip', () => {
  /** The one data chip of the base row, whole. */
  function dataChip(html: string): string {
    const chips = [...rowMarkup(html, 'compare.base_today').matchAll(/<[a-z]+ class="c data[^"]*"[^>]*>/g)].map((m) => m[0]);
    expect(chips).toHaveLength(1);
    return chips[0] as string;
  }

  it('is a span with its source in its title, not a button, and not tied to a box or a step', () => {
    const chip = dataChip(compareMarkup(withSeries(realSeries()), 2030));
    expect(chip).toMatch(/^<span class="c data" title="From a public source: U\.S\. Bureau of Economic Analysis, NIPA Table 1\.1\.9 line 26, FY2025 to FY2026 \(through 2026Q3\)"/);
    for (const attr of ['data-chip', 'data-goto', 'data-law', 'aria-label', 'tabindex']) expect(chip, attr).not.toContain(attr);
    const html = compareMarkup(withSeries(realSeries()), 2030);
    expect(rowMarkup(html, 'compare.base_today')).toContain('1.0334<small>price change since FY2025</small></span>');
    // Not a button anywhere in the row for the price change.
    expect(rowMarkup(html, 'compare.base_today')).not.toMatch(/<button[^>]*>1\.0334/);
  });

  it('prints the source as a line in the row, so it reads without a mouse', () => {
    const html = compareMarkup(withSeries(realSeries()), 2030);
    const line = '<p class="wizard-data">Source: U.S. Bureau of Economic Analysis, NIPA Table 1.1.9 line 26, FY2025 to FY2026 (through 2026Q3).</p>';
    expect(rowMarkup(html, 'compare.base_today')).toContain(line);
    expect(rowMarkup(html, 'compare.fy2025_spending_today')).toContain(line);
    // A row with no price change has no source line.
    expect(rowMarkup(html, 'compare.formula_payment')).not.toContain('wizard-data');
  });

  it('shows the example series as SYNTHETIC, never as BEA data', () => {
    const html = compareMarkup(scenarioNamed('foundation card, filled'), 2030);
    expect(dataChip(html)).toContain('title="From a public source: SYNTHETIC example series. Not BEA data.');
    expect(html).not.toContain('Bureau of Economic Analysis');
  });

  it('is dimmed with no value and says the series is not there, when the series is missing', () => {
    const html = compareMarkup(scenarioNamed('foundation card, price series missing'), 2030);
    const chip = dataChip(html);
    expect(chip).toMatch(/^<span class="c data na" title="From a public source\. The numbers are not there right now\."/);
    expect(rowMarkup(html, 'compare.base_today')).not.toContain('wizard-data');
  });

  it('escapes the source', () => {
    const hostile = { ...exampleDeflator(), credit: 'SYNTHETIC <b>"x"</b> & more.' };
    const html = compareMarkup(withSeries(hostile), 2030);
    expect(html).not.toContain('<b>');
    expect(dataChip(html)).toContain('SYNTHETIC &lt;b&gt;&quot;x&quot;&lt;/b&gt; &amp; more.');
  });

  it('has its own chip class, and na when it has no value', () => {
    const data = (value: number | null): Term => ({ kind: 'data', nodeId: 'n5', value, text: '1.1000', name: 'price change', source: 'a table' });
    expect(chipClass(data(1.1))).toBe('c data');
    expect(chipClass(data(null))).toBe('c data na');
  });
});

describe('the compare box: hints and words', () => {
  const filled = scenarioNamed('foundation card, filled');

  it('says what rounding up does, on the two rows that round up and nowhere else', () => {
    const html = compareMarkup(filled, 2030);
    const words = '<p class="wizard-hint">Rounded up to a whole dollar, as the law says.</p>';
    expect(rowMarkup(html, 'compare.base_today')).toContain(words);
    expect(rowMarkup(html, 'compare.fy2025_spending_today')).toContain(words);
    expect(count(html, 'Rounded up to a whole dollar')).toBe(2);
    expect(rowMarkup(html, 'compare.excess')).toContain('This is never below 0.');
  });

  it('shows a plain Needs line on a row that rests on a blank card box, with no "Go to step" link', () => {
    const html = compareMarkup(scenarioNamed('foundation card, card boxes blank'), 2030, CARD_BOXES);
    const row = rowMarkup(html, 'compare.payment');
    expect(row).toContain("Needs: Your district's education spending in FY2025 is blank</p>");
    expect(html).not.toContain('Go to step');
    expect(html).not.toContain('data-goto-box');
    expect(rowMarkup(compareMarkup(scenarioNamed('foundation card, card boxes blank'), 2034, CARD_BOXES), 'compare.payment')).not.toContain('Needs:');
  });

  // The card's boxes are on the compare step (step 8): a row drawn on another step that named one would link there.
  it('links a blank card box to step 8, the compare step, from any other step', () => {
    const s = scenarioNamed('foundation card, card boxes blank');
    if (s.compare === null) throw new Error('no compare tree');
    const rows = stepRows(s.ctx, s.compare.rootsFor(2030), 'compare', CARD_BOXES);
    const elsewhere = rowMarkup(mathMarkup(rows, 'result', null, NONE), 'compare.payment');
    expect(elsewhere).toContain(
      `<button type="button" class="wizard-goto" data-goto-box="fy2025-spending" aria-label="Go to step 8, the box “Your district's education spending in FY2025”">Go to step 8</button>`,
    );
    expect(WIZARD_STEPS[7]?.id).toBe('compare');
  });

  it('lights the chip of the card box that has focus', () => {
    const lit = compareMarkup(filled, 2030, NONE, 'fy2025-spending');
    const chips = [...lit.matchAll(/<button[^>]*data-chip="fy2025-spending"[^>]*>/g)].map((m) => m[0]);
    expect(chips.length).toBeGreaterThan(0);
    for (const chip of chips) expect(chip).toContain('class="c in lit"');
    expect(chips[0]).toContain("Your district's education spending in FY2025");
  });
});

describe('the compare box: "step N" links for numbers carried in from the wizard steps', () => {
  const filled = scenarioNamed('foundation card, filled');
  const adjusted = rebuild(filled, { ...filled.boxes, povertyEarlier: 25, englishEarlier: 4 });
  const stepN = (id: StepKey): number => WIZARD_STEPS.findIndex((s) => s.id === id) + 1;

  it.each([
    [filled, 2034, 'compare.weighted_membership', 'students', 'students counted'],
    [filled, 2034, 'compare.cap', 'students', 'students counted'],
    [adjusted, 2034, 'compare.poverty_weighted', 'extra_weight', 'students in low-income homes, two-year average'],
    [adjusted, 2034, 'compare.english_weighted', 'extra_weight', 'students learning English, two-year average'],
    [filled, 2034, 'compare.statewide_part_billed', 'spending_town', 'appraisal ratio ÷ State adjustment'],
    [filled, 2030, 'compare.rate_gap', 'state_figure', "equalized rate (before your town's appraisal ratio)"],
    [filled, 2030, 'compare.difference', 'result', 'your tax rate as billed'],
  ] as const)('case %# draws a chip that goes back to the step the number came from', (scenario, year, key, from, name) => {
    const n = stepN(from);
    expect(n).toBeGreaterThan(1);
    const row = rowMarkup(compareMarkup(scenario, year), key);
    const [chip] = tagsWith(row, `data-goto="${from}"`);
    expect(chip, `${key} has a chip going to ${from}`).toBeDefined();
    expect(chip).toContain(`title="Worked out on step ${n}: ${WIZARD_STEPS[n - 1]?.title}. Click to go back to it."`);
    expect(chip).toContain(`go back to step ${n}"`);
    expect(row).toContain(`<small>${name} · step ${n}</small>`);
  });

  it('never writes step 0, an undefined step or a link to the compare step, in any foundation scenario and year', () => {
    for (const s of matrix.filter((m) => m.compare !== null)) {
      for (const year of COMPARE_YEARS) {
        const html = compareMarkup(s, year, CARD_BOXES);
        expect(html, `${s.name} ${year}`).not.toMatch(/step 0\b|step NaN|undefined|data-goto="compare"|data-goto="start"/);
        for (const m of html.matchAll(/data-goto="([^"]+)"/g)) {
          expect(WIZARD_STEPS.map((w) => w.id), `${s.name} ${year}: ${m[1]}`).toContain(m[1]);
        }
        for (const m of html.matchAll(/ · step (\d+)</g)) expect(Number(m[1])).toBeGreaterThan(1);
      }
    }
  });
});

describe('the step set argument', () => {
  const NEW = stepSetFor('foundation_best_guess');
  const filled = scenarioNamed('foundation card, filled');
  const blank = scenarioNamed('foundation card, card boxes blank');
  const RESULT_NAME = 'your tax rate as billed';

  /** The compare box's markup for one year, drawn with `set` (rows and chips both read it). */
  function compareWith(s: MatrixScenario, year: CompareYear, boxes: ReadonlySet<string>, set?: StepSet): string {
    if (s.compare === null) throw new Error(`${s.name} has no compare tree`);
    return mathMarkup(stepRows(s.ctx, s.compare.rootsFor(year), 'compare', boxes, set), 'compare', null, NONE, set);
  }

  /** The chip (button or span) whose small text starts with `name`, whole. */
  function chipNamed(html: string, name: string): string {
    const found = [...html.matchAll(/<(button|span)\b[^>]*>[^<]*<small>([^<]*)<\/small><\/\1>/g)].filter((m) => (m[2] as string).startsWith(name));
    expect(found, `chip ${name}`).toHaveLength(1);
    return (found[0] as RegExpMatchArray)[0];
  }

  it('keeps the green chip and its link for a number from Result on the full page', () => {
    for (const set of [undefined, FULL_STEP_SET]) {
      const row = rowMarkup(compareWith(filled, 2030, NONE, set), 'compare.difference');
      const chip = chipNamed(row, RESULT_NAME);
      expect(chip).toContain('data-goto="result"');
      expect(chip).toContain('title="Worked out on step 7: Result. Click to go back to it."');
      expect(chip).toContain('go back to step 7"');
      expect(chip).toContain(`<small>${RESULT_NAME} · step 7</small>`);
    }
  });

  it('draws that chip plain on the new page: no link, no step 0', () => {
    const html = compareWith(filled, 2030, NONE, NEW);
    const chip = chipNamed(rowMarkup(html, 'compare.difference'), RESULT_NAME);
    expect(chip.startsWith('<span class="c carry"')).toBe(true);
    expect(chip).not.toContain('data-goto');
    expect(chip).not.toContain('title=');
    expect(chip).not.toMatch(/step \d/);
    expect(chip).toContain(`<small>${RESULT_NAME}</small>`);
    // The number and its name are still there.
    expect(chip).toMatch(/^<span class="c carry">[^<]+<small>/);
    expect(html).not.toMatch(/step 0\b|step NaN|undefined|data-goto="result"/);
  });

  it('draws no chip on the new page that points at a step it lacks, in any scenario and step', () => {
    let carried = 0;
    for (const s of matrix) {
      const pages: [string, string][] = NEW.ids.filter((id) => id !== 'start').map((id) => [id, mathMarkup(stepRows(s.ctx, s.roots, id as StepKey, EVERY_BOX_BLANK, NEW), id as StepKey, null, NONE, NEW)]);
      if (s.compare !== null) for (const year of COMPARE_YEARS) pages.push([`compare ${year}`, compareWith(s, year, CARD_BOXES, NEW)]);
      for (const [where, html] of pages) {
        expect(html, `${s.name} ${where}`).not.toMatch(/step 0\b|step NaN|undefined|data-goto="result"|data-goto="start"/);
        for (const m of html.matchAll(/data-goto="([^"]+)"/g)) {
          carried++;
          expect(NEW.ids, `${s.name} ${where}: ${m[1]}`).toContain(m[1]);
        }
        for (const m of html.matchAll(/ · step (\d+)</g)) expect(Number(m[1]), `${s.name} ${where}`).toBeLessThanOrEqual(NEW.ids.length);
      }
    }
    expect(carried).toBeGreaterThan(50);
  });

  it('numbers "Go to step N" from the page: the compare box is step 7 on the new page, 8 on the full one', () => {
    if (blank.compare === null) throw new Error('no compare tree');
    // Rows of the compare box drawn on another step, as the existing test does, so the card box is on another step.
    const elsewhere = (set?: StepSet): string =>
      rowMarkup(
        mathMarkup(stepRows(blank.ctx, blank.compare?.rootsFor(2030) ?? [], 'compare', CARD_BOXES, set), 'spending_town', null, NONE, set),
        'compare.payment',
      );
    const goto = (n: number): string =>
      `<button type="button" class="wizard-goto" data-goto-box="fy2025-spending" aria-label="Go to step ${n}, the box “Your district's education spending in FY2025”">Go to step ${n}</button>`;
    expect(elsewhere(NEW)).toContain(goto(7));
    expect(elsewhere(NEW)).not.toContain('Go to step 8');
    expect(elsewhere(FULL_STEP_SET)).toContain(goto(8));
    expect(elsewhere()).toContain(goto(8));
  });

  it('numbers the other boxes from the page too, and drops the link for a step the page lacks', () => {
    const s = scenarioNamed('FY2027 file, every box blank');
    const rowsOf = (set: StepSet) => stepRows(s.ctx, s.roots, 'spending_town', EVERY_BOX_BLANK, set);
    const links = (set: StepSet): string[] =>
      [...mathMarkup(rowsOf(set), 'spending_town', null, NONE, set).matchAll(/data-goto-box="([^"]+)" aria-label="[^"]*">Go to step (\d+)</g)].map((m) => `${m[1]}:${m[2]}`);
    expect(links(NEW)).toEqual(links(FULL_STEP_SET));
    expect(links(NEW)).toContain('prek-1:2');
    // A set without the students step has no step to send "prek-1" to: plain name, no link.
    const steps = FULL_STEP_SET.steps.filter((st) => st.id !== 'students');
    const noStudents: StepSet = { ...FULL_STEP_SET, steps, numberOf: (id) => steps.findIndex((st) => st.id === id) + 1 };
    const without = mathMarkup(rowsOf(noStudents), 'spending_town', null, NONE, noStudents);
    expect(without).not.toContain('data-goto-box="prek-1"');
    expect(without).not.toMatch(/step 0\b/);
  });

  it('renderMath draws with the set it is given', () => {
    // vitest runs in node: the container is a small fake with what renderMath touches.
    class FakeHTMLElement {}
    vi.stubGlobal('HTMLElement', FakeHTMLElement);
    vi.stubGlobal('document', { activeElement: null });
    try {
      const draw = (set?: StepSet): string => {
        const container = { dataset: { math: 'compare' }, innerHTML: '', onclick: null, querySelectorAll: () => [] } as unknown as HTMLElement;
        const rows = stepRows(filled.ctx, (filled.compare as NonNullable<MatrixScenario['compare']>).rootsFor(2030), 'compare', NONE, set);
        renderMath(container, rows, () => {}, () => {}, set);
        return container.innerHTML;
      };
      expect(chipNamed(rowMarkup(draw(), 'compare.difference'), RESULT_NAME)).toContain('data-goto="result"');
      expect(chipNamed(rowMarkup(draw(FULL_STEP_SET), 'compare.difference'), RESULT_NAME)).toContain('data-goto="result"');
      expect(chipNamed(rowMarkup(draw(NEW), 'compare.difference'), RESULT_NAME)).not.toContain('data-goto');
    } finally {
      vi.unstubAllGlobals();
    }
  });
});

// ---------------------------------------------------------------------------
// Formula maps: a page's own boxes, labels and folds (the combiner passes its own; /model/ passes MODEL_MAPS).
// ---------------------------------------------------------------------------

/** What renderMath reads from a container that holds open `<details>`: one per entry, `fold` for a fold. */
interface OpenDetails {
  row: string;
  fold: boolean;
}

/** renderMath into a small fake container (vitest runs in node), returning what it drew. */
function drawInto(
  step: string,
  rows: FormulaRow[],
  opts: { openDetails?: readonly OpenDetails[]; set?: StepSet; maps?: FormulaMaps } = {},
): string {
  class FakeHTMLElement {}
  vi.stubGlobal('HTMLElement', FakeHTMLElement);
  vi.stubGlobal('document', { activeElement: null });
  try {
    const details = (opts.openDetails ?? []).map((d) => ({
      classList: { contains: (c: string) => (c === 'wizard-fold') === d.fold && (c === 'wizard-fold' || c === 'wizard-why') },
      closest: () => ({ dataset: { row: d.row } }),
    }));
    const container = {
      dataset: { math: step },
      innerHTML: '',
      onclick: null,
      querySelectorAll: (selector: string) => (selector === 'details[open]' ? details : []),
    } as unknown as HTMLElement;
    if (opts.maps !== undefined) renderMath(container, rows, () => {}, () => {}, opts.set, opts.maps);
    else if (opts.set !== undefined) renderMath(container, rows, () => {}, () => {}, opts.set);
    else renderMath(container, rows, () => {}, () => {});
    return container.innerHTML;
  } finally {
    vi.unstubAllGlobals();
  }
}

describe('formula maps in the math box: no maps argument is /model/\'s maps', () => {
  /** Each step's roots as the page draws them: the scenario's roots, one year's roots for the compare box. */
  function drawnSteps(s: MatrixScenario): { step: StepKey; roots: readonly CalcNode[] }[] {
    const years =
      s.compare === null ? [] : FOUNDATION_YEARS.map((y) => ({ step: 'compare' as StepKey, roots: (s.compare as NonNullable<MatrixScenario['compare']>).rootsFor(y) }));
    return [...STEPS.map((step) => ({ step, roots: s.roots })), ...years];
  }

  it('draws the same markup for every scenario in the matrix, through mathMarkup and renderMath', () => {
    let drawn = 0;
    for (const s of matrix) {
      for (const { step, roots } of drawnSteps(s)) {
        for (const blank of [NONE, EVERY_BOX_BLANK]) {
          const rows = stepRows(s.ctx, roots, step, blank);
          const keys = new Set(rows.map((r) => r.key));
          for (const lit of [null, 'spending', 'density']) {
            for (const open of [NONE, keys]) {
              const plain = mathMarkup(rows, step, lit, open);
              expect(mathMarkup(rows, step, lit, open, FULL_STEP_SET, MODEL_MAPS), `${s.name}: ${step}`).toBe(plain);
            }
          }
          const openDetails = rows.map((r) => ({ row: r.key, fold: false }));
          const rendered = drawInto(step, rows, { openDetails });
          expect(drawInto(step, rows, { openDetails, set: FULL_STEP_SET, maps: MODEL_MAPS }), `${s.name}: ${step}`).toBe(rendered);
          // renderMath draws what mathMarkup draws for the open rows it found.
          expect(rendered).toBe(mathMarkup(rows, step, null, keys));
          drawn += 1;
        }
      }
    }
    expect(drawn).toBeGreaterThan(400);
  });

  it('gives the same "Go to step N" button for every box', () => {
    for (const box of [...FULL_STEP_SET.boxOrder, 'not-a-box']) expect(gotoBoxButton(box, 3, MODEL_MAPS)).toBe(gotoBoxButton(box, 3));
  });

  it("reads /model/'s picked-by table", () => {
    expect(MODEL_MAPS.pickedBy).toBe(PICKED_BY);
    expect(PICKED_BY).toEqual({ 'sparse.weight': 'density' });
  });
});

describe("formula maps in the math box: a page's own boxes", () => {
  const OWN_SET = makeStepSet({
    page: 'own boxes',
    steps: WIZARD_STEPS.map((s) => (s.id === 'spending_town' ? { ...s, boxes: s.boxes.map((b) => (b === 'spending' ? 'own-spending' : b)) } : s)),
    compareBoxes: COMPARE_BOXES,
    extraBoxes: [],
  });
  const OWN_MAPS: FormulaMaps = {
    ...MODEL_MAPS,
    boxForSlot: { ...MODEL_MAPS.boxForSlot, spending: 'own-spending' },
    boxLabel: { ...BOX_LABEL, 'own-spending': 'Spending of the whole group' },
    pickedBy: { 'sparse.weight': 'own-density' },
  };

  it("titles a chip with the page's own box label", () => {
    const s = scenarioNamed('worked example');
    const rows = stepRows(s.ctx, s.roots, 'spending_town', NONE, OWN_SET, OWN_MAPS);
    const [chip] = tagsWith(rowMarkup(mathMarkup(rows, 'spending_town', null, NONE, OWN_SET, OWN_MAPS), 'spend.per_pupil'), 'data-chip="own-spending"');
    expect(chip).toContain('title="Your number in “Spending of the whole group”. Click to go to the box."');
    expect(chip).toContain('go to the box “Spending of the whole group”');
    // /model/'s labels do not know the box: the id shows.
    const [plain] = tagsWith(rowMarkup(mathMarkup(rows, 'spending_town', null, NONE, OWN_SET), 'spend.per_pupil'), 'data-chip="own-spending"');
    expect(plain).toContain('“own-spending”');
  });

  it("ties a law chip to the box the page's picked-by table names", () => {
    const s = scenarioNamed('sparsity under 36');
    const rows = stepRows(s.ctx, s.roots, 'sparse_small', NONE);
    expect(tagsWith(rowMarkup(mathMarkup(rows, 'sparse_small', null, NONE), 'sparse.weight'), 'data-chip=')).toEqual([
      expect.stringContaining('data-chip="density"'),
    ]);
    const own = rowMarkup(mathMarkup(rows, 'sparse_small', null, NONE, OWN_SET, OWN_MAPS), 'sparse.weight');
    expect(tagsWith(own, 'data-chip=')).toEqual([expect.stringContaining('data-chip="own-density"')]);
    // With no picked-by table the law chip opens its law line, as any other law chip does.
    const none = rowMarkup(mathMarkup(rows, 'sparse_small', null, NONE, OWN_SET, { ...OWN_MAPS, pickedBy: {} }), 'sparse.weight');
    expect(tagsWith(none, 'data-chip=')).toEqual([]);
    expect(tagsWith(none, 'data-law')).toHaveLength(1);
  });

  it("names a blank box of the page's own on the Needs line, with a link labelled from the page's maps", () => {
    const s = scenarioNamed('every box blank');
    const blank = new Set(['own-spending']);
    const rows = stepRows(s.ctx, s.roots, 'state_figure', blank, OWN_SET, OWN_MAPS);
    const html = mathMarkup(rows, 'state_figure', null, NONE, OWN_SET, OWN_MAPS);
    const step = OWN_SET.numberOf('spending_town');
    expect(html).toContain(`Spending of the whole group (<button type="button" class="wizard-goto" data-goto-box="own-spending" aria-label="Go to step ${step}, the box “Spending of the whole group”">Go to step ${step}</button>)`);
    expect(gotoBoxButton('own-spending', step, OWN_MAPS)).toContain('aria-label="Go to step 5, the box “Spending of the whole group”"');
  });
});

describe('fold rows: a sum over members', () => {
  const NAMES: Record<string, string> = { 'ud/a': 'Alpha', 'ud/b': 'Beta', 'ud/c': 'Gamma', 'ud/d': 'Delta' };
  const NAMED: FormulaMaps = {
    ...MODEL_MAPS,
    nameOfKey: (key) => (key.startsWith('spend.member.') ? NAMES[key.slice('spend.member.'.length)] : undefined),
  };
  const FOLDED: FormulaMaps = { ...NAMED, foldNoun: { 'spend.pooled_base': 'districts' } };
  const MEMBERS: readonly MemberFigure[] = [
    ['ud/a', 1_000_000],
    ['ud/b', 2_400_000],
    ['ud/c', 600_000],
    ['ud/d', 500_000],
  ];

  function poolRows(count: number, maps: FormulaMaps): FormulaRow[] {
    const { ctx, roots } = memberSumTree(MEMBERS.slice(0, count));
    return stepRows(ctx, roots, 'spending_town', NONE, FULL_STEP_SET, maps);
  }
  const draw = (count: number, maps: FormulaMaps, open: ReadonlySet<string> = NONE): string =>
    mathMarkup(poolRows(count, maps), 'spending_town', null, open, FULL_STEP_SET, maps);

  /** The fold's markup, from its opening tag to its close. */
  function foldOf(html: string): string {
    const start = html.indexOf('<details class="wizard-fold"');
    expect(start, 'a fold').toBeGreaterThanOrEqual(0);
    return html.slice(start, html.indexOf('</details>', start) + '</details>'.length);
  }

  it('draws "sum of 3 districts" in a fold that opens to all three terms', () => {
    const html = draw(3, FOLDED);
    const fold = foldOf(html);
    expect(fold.startsWith('<details class="wizard-fold"><summary>sum of 3 districts</summary>')).toBe(true);
    for (const name of ['Alpha', 'Beta', 'Gamma']) expect(fold).toContain(`<small>${name}</small>`);
    expect(count(fold, '<small>')).toBe(3);
    expect(count(fold, '<span class="op">+</span>')).toBe(2);
    // The result sits after the fold, on the row's line, not inside it.
    expect(html).toContain('</details><span class="op">=</span><span class="c res">$4,000,000</span>');
    expect(count(html, '<summary>sum of 3 districts</summary>')).toBe(1);
  });

  it('counts the terms it holds, with the noun from the map', () => {
    expect(foldOf(draw(4, FOLDED))).toContain('<summary>sum of 4 districts</summary>');
    expect(count(foldOf(draw(4, FOLDED)), '<small>')).toBe(4);
    const schools: FormulaMaps = { ...NAMED, foldNoun: { 'spend.pooled_base': 'school districts' } };
    expect(foldOf(draw(3, schools))).toContain('<summary>sum of 3 school districts</summary>');
  });

  it('puts a fold row on a block line, since a <details> cannot sit inside a <p>', () => {
    const html = draw(3, FOLDED);
    expect(html).toContain('<div class="wizard-eq"><details class="wizard-fold">');
    expect(html).not.toContain('<p class="wizard-eq">');
    expect(html).not.toMatch(/<p\b[^>]*>(?:(?!<\/p>).)*<details class="wizard-fold"/s);
  });

  it('draws one or two terms with no fold, as the row reads today', () => {
    for (const n of [1, 2]) {
      const html = draw(n, FOLDED);
      expect(html, `${n} terms`).not.toContain('wizard-fold');
      expect(html, `${n} terms`).not.toContain('<summary>sum of');
      expect(html, `${n} terms`).toContain('<small>Alpha</small>');
      expect(count(html, '<small>'), `${n} terms`).toBe(n);
      // The same markup as a page with no fold map at all.
      expect(html, `${n} terms`).toBe(draw(n, NAMED));
    }
  });

  it('draws a row with no fold noun as it reads today', () => {
    const html = draw(3, NAMED);
    expect(html).not.toContain('wizard-fold');
    expect(html).toContain('<p class="wizard-eq">');
    expect(count(html, '<span class="op">+</span>')).toBe(2);
  });

  it('keeps the fold and the legal words open or shut on their own', () => {
    const shut = draw(3, FOLDED);
    expect(shut).toContain('<details class="wizard-fold"><summary>');
    expect(shut).toContain('<details class="wizard-why"><summary>');
    const foldOpen = draw(3, FOLDED, new Set([foldOpenKey('spend.pooled_base')]));
    expect(foldOpen).toContain('<details class="wizard-fold" open><summary>');
    expect(foldOpen).toContain('<details class="wizard-why"><summary>');
    const whyOpen = draw(3, FOLDED, new Set(['spend.pooled_base']));
    expect(whyOpen).toContain('<details class="wizard-fold"><summary>');
    expect(whyOpen).toContain('<details class="wizard-why" open><summary>');
  });

  it('renderMath keeps an open fold open on a redraw, and does not open the legal words for it', () => {
    const rows = poolRows(3, FOLDED);
    const html = drawInto('spending_town', rows, { openDetails: [{ row: 'spend.pooled_base', fold: true }], maps: FOLDED });
    expect(html).toContain('<details class="wizard-fold" open>');
    expect(html).toContain('<details class="wizard-why"><summary>');
    const why = drawInto('spending_town', rows, { openDetails: [{ row: 'spend.pooled_base', fold: false }], maps: FOLDED });
    expect(why).toContain('<details class="wizard-fold"><summary>');
    expect(why).toContain('<details class="wizard-why" open>');
  });
});

describe('the math box with a box selected', () => {
  /** The markup of one step with `selected` chosen, drawn the way the page draws it. */
  function focused(name: string, step: StepKey, selected: string | null, showAll = false): string {
    const s = scenarioNamed(name);
    const rows = stepRows(s.ctx, s.roots, step, NONE);
    const view = focusView(rows, { selected, showAll });
    return mathMarkup(rows, step, selected, NONE, FULL_STEP_SET, selected === null ? undefined : { view, selected, showAll });
  }
  const plain = (name: string, step: StepKey): string => markup(name, step, {});

  it('draws only the rows the box feeds, a line that names the box, and the link with its count', () => {
    const html = focused('example set', 'students', 'k5-2');
    expect(count(html, 'data-row="')).toBe(3);
    expect(html).toContain('<p class="wizard-math-for">Math that uses “K–5 count for the newer year”</p>');
    expect(count(html, 'data-show-all')).toBe(1);
    expect(html).toContain('>Show me all the math steps (3 more)</button>');
    expect(count(html, 'wizard-row rel')).toBe(3);
    expect(count(html, 'wizard-legend')).toBe(1);
    // The title stays first, the line follows it, the link sits between the rows and the legend.
    expect(html.indexOf('wizard-math-title')).toBeLessThan(html.indexOf('wizard-math-for'));
    expect(html.indexOf('wizard-math-for')).toBeLessThan(html.indexOf('data-row="'));
    expect(html.indexOf('data-show-all')).toBeLessThan(html.indexOf('wizard-legend'));
  });

  it('draws every row when asked, dims the rows the box does not feed, and offers the way back', () => {
    const html = focused('example set', 'students', 'k5-2', true);
    expect(count(html, 'data-row="')).toBe(6);
    expect(count(html, 'wizard-row rel')).toBe(3);
    expect(count(html, 'wizard-row dim')).toBe(3);
    expect(html).toContain('>Show only the math for this box</button>');
    expect(html).not.toContain('more)');
  });

  it('is the same markup as with no selection when the box has nothing to narrow', () => {
    // A blank capital reserve feeds no row; the statewide average feeds all 6 rows of the example set.
    for (const box of ['capital-reserve', 'statewide-avg']) {
      const html = focused('example set', 'state_figure', box);
      expect(html, box).toBe(markup('example set', 'state_figure', { lit: box }));
      expect(html, box).not.toContain('data-show-all');
      expect(html, box).not.toContain('wizard-math-for');
    }
  });

  it('draws no focus markup when nothing is selected', () => {
    const html = focused('example set', 'students', null);
    expect(html).toBe(plain('example set', 'students'));
  });

  it('keeps the chips and the lit chip of the rows it shows', () => {
    const html = focused('example set', 'students', 'k5-2');
    expect(tagsWith(html, 'data-chip="k5-2"').every((t) => t.includes('lit'))).toBe(true);
    expect(tagsWith(html, 'data-goto="students"')).toHaveLength(0);
  });

  it('answers a click on the link before any other click, in renderMath', () => {
    const source = readFileSync(join(dirname(fileURLToPath(import.meta.url)), 'math-view.ts'), 'utf8');
    const toggle = source.indexOf('[data-show-all]');
    const goto = source.indexOf('[data-goto]');
    expect(toggle).toBeGreaterThan(0);
    expect(goto).toBeGreaterThan(0);
    expect(toggle).toBeLessThan(goto);
  });
});

describe('the State-rounded rows: hints and words', () => {
  const ROUNDED_KEYS = ['spend.cla_ratio', 'state.equalized', 'state.threshold'];

  it('says the State rounds the CLA ratio to 4 decimal places', () => {
    const html = markup('FY2026 file', 'spending_town');
    expect(rowMarkup(html, 'spend.cla_ratio')).toContain('<p class="wizard-hint">The State rounds this to 4 decimal places.</p>');
  });

  it('says the State rounds the equalized rate and the threshold', () => {
    const html = markup('FY2026 file', 'state_figure');
    expect(rowMarkup(html, 'state.equalized')).toContain('<p class="wizard-hint">The State rounds this to 4 decimal places.</p>');
    expect(rowMarkup(html, 'state.threshold')).toContain('<p class="wizard-hint">The State rounds this to a whole dollar.</p>');
  });

  it('never calls the State rounding the law', () => {
    let seen = 0;
    for (const s of matrix) {
      for (const step of STEPS) {
        const html = markup(s.name, step);
        for (const key of ROUNDED_KEYS) {
          if (!html.includes(`data-row="${key}"`)) continue;
          seen += 1;
          expect(rowMarkup(html, key), `${s.name}: ${step} ${key}`).not.toContain('as the law says');
        }
      }
    }
    expect(seen).toBeGreaterThan(matrix.length);
  });
});
