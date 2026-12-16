import { describe, expect, it } from 'vitest';

import type { StepKey } from '@vt-budget/model';

import { stepRows, type FormulaRow, type Term } from './formula.ts';
import { chipClass, citationText, mathMarkup } from './math-view.ts';
import { WIZARD_STEPS } from './steps.ts';
import { treeMatrix, type MatrixScenario } from './tree-matrix.ts';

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
