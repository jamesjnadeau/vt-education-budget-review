import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { describe, expect, it } from 'vitest';

import {
  STEP_KEYS,
  buildFoundation,
  createContext,
  exampleDeflator,
  exampleFoundationParameters,
  input,
  smallSchoolSlot,
  tagOf,
  walk,
  type CalcNode,
  type Slot,
} from '@vt-budget/model';

import { rowId, rowNumbers } from '../small-school-rows.ts';
import { madeRowBoxIds } from '../small-school-rows-dom.test-support.ts';
import { BOX_FOR_KEY, BOX_FOR_SLOT, BOX_LABEL, PICKED_BY_ROW, SHORT_NAME, WIZARD_STEPS } from './steps.ts';
import { modelPageText } from './model-page-text.ts';
import { treeMatrix } from './tree-matrix.ts';

/** Each small-school row's two boxes, name then enrollment, rows 1..10. */
const SCHOOL_ROW_BOXES: string[] = rowNumbers().flatMap((n) => [rowId('small-school-name', n), rowId('small-school-enrollment', n)]);
/** The same, for rows 2..10 only: the ones the page script makes. */
const EXTRA_SCHOOL_BOXES: string[] = SCHOOL_ROW_BOXES.slice(2);

const PAGE = join(dirname(fileURLToPath(import.meta.url)), '..', '..', 'components', 'ModelWizardPage.astro');

/**
 * The ids of the boxes and pickers in the what-if form, in page order: every
 * `<input>` and `<select>` with an id between `<form id="scenario-form">` and
 * `</form>`. The "use suggestion" checkboxes have no id, so they drop out.
 */
function formIds(): string[] {
  return [...formText().matchAll(/<(?:input|select)\b[^>]*?\bid="([^"]+)"/g)].map((m) => m[1] as string);
}

/** The what-if form's markup, from `<form id="scenario-form">` to `</form>`. */
function formText(): string {
  // The page with the compare card put back, so a card moved into the form would show here.
  const page = modelPageText();
  const start = page.indexOf('<form id="scenario-form">');
  const end = page.indexOf('</form>', start);
  if (start < 0 || end < 0) throw new Error('no scenario form in the model page');
  return page.slice(start, end);
}

/**
 * The boxes the page script makes inside the what-if form (small-school rows 2..10): the form's rows
 * mounted from the page's own template on a fake document, every row added.
 */
function madeFormIds(): string[] {
  return madeRowBoxIds(formText());
}

/**
 * Every element id on the model page before it became a wizard (`git show d8637e7:site/src/pages/model/index.astro`).
 * The wizard restructure moved these and added none. A later change that adds an id on purpose adds it here too.
 */
const PAGE_IDS_BEFORE_WIZARD = [
  'scenario-form', 'parameter-mode', 'adjusted-notice', 'example-warning', 'load-district-group', 'load-entity',
  'load-year', 'load-status', 'prek-1', 'k5-1', 'g68-1', 'g912-1', 'fy2025-total', 'prek-2', 'k5-2', 'g68-2',
  'g912-2', 'fy2026-total', 'prior-year-group', 'prior-year-membership', 'state-placed', 'econ', 'el',
  'econ-prior', 'el-prior', 'density', 'small-school-name', 'small-school-enrollment', 'student-summary',
  'spending', 'cla', 'cla-town', 'capital-reserve', 'bond-exclusion', 'act84-decrease', 'statewide-avg',
  'share-link', 'share-status', 'blocked-bands', 'summary', 'blockers', 'walkthrough', 'citations', 'assumptions',
  // The foundation compare card (added on purpose): the card, its slider and its three boxes, all outside the form.
  'foundation-card', 'foundation-year', 'fy2025-spending', 'foundation-rate', 'foundation-yield',
  // The small-school rows (added on purpose): where the script puts rows 2..10, its add button, cap note and row template.
  'small-school-rows', 'small-school-add', 'small-school-cap-note', 'small-school-row-template',
  // A loaded district's suggested small schools (added on purpose): the block the script draws them in.
  'small-school-suggestions',
  // The Download Excel button and status line on the Result and compare panels (added by Task 11).
  'excel-result', 'excel-result-status', 'excel-compare', 'excel-compare-status',
];

/** The compare card's slider and three boxes: on the page once each, outside the form. */
const CARD_CONTROLS = ['fy2025-spending', 'foundation-rate', 'foundation-yield', 'foundation-year'];

/**
 * The compare keys that turn up only on projected student counts. The scenario matrix has no such run (its markup is
 * pinned by hash), so they come from a build of their own.
 */
function projectedOnlyKeys(): string[] {
  const ctx = createContext(exampleFoundationParameters());
  const n = (label: string, value: number) => input(ctx, label, value, 'pupils');
  const built = buildFoundation(ctx, {
    longTermMembership: n('a', 1000),
    prekindergartenMembership: n('b', 50),
    povertyCount: n('c', 200),
    englishLearnerCount: n('d', 20),
    spending: n('e', 14_000_000),
    claDivisor: n('f', 1),
    currentEqualizedRate: n('g', 1),
    currentBilledRate: n('h', 1),
    boxes: { fy2025Spending: 12_000_000, statewideRate: 1, supplementalYield: 10_000 },
    series: exampleDeflator(),
    studentFactor: { 2030: 0.95, 2031: 0.94, 2032: 0.93, 2033: 0.92, 2034: 0.9 },
  });
  const keys = new Set<string>();
  for (const year of [2031, 2034] as const) for (const root of built.rootsFor(year)) walk(root, (x) => void keys.add(tagOf(ctx, x)?.key ?? ''));
  const matrixKeys = new Set(everyTag.map((t) => t.key));
  return [...keys].filter((k) => k !== '' && !matrixKeys.has(k)).sort();
}

/** Every `id="…"` attribute in a page's text, in order, repeats kept. */
function pageIds(page: string): string[] {
  return [...page.matchAll(/\sid="([^"]+)"/g)].map((m) => m[1] as string);
}

/** The page text of each step panel: from its `<section data-wizard-panel` to its `</section>` (panels hold no other section). */
function panelTexts(page: string): string[] {
  return page
    .split(/<section\b[^>]*\bdata-wizard-panel\b/)
    .slice(1)
    .map((rest) => rest.slice(0, rest.indexOf('</section>')));
}

const matrix = treeMatrix();
const allBoxes = WIZARD_STEPS.flatMap((s) => s.boxes);

/** Every tag a scenario records, reachable from its roots or not (the density input is not). */
const everyTag = matrix.flatMap((s) => [...s.ctx.tags.values()]);

describe('the wizard steps', () => {
  it('has eight steps: start, then the seven tagged steps in order, the compare step last, after Result', () => {
    expect(WIZARD_STEPS.map((s) => s.id)).toEqual(['start', ...STEP_KEYS]);
    expect(WIZARD_STEPS.map((s) => s.id).slice(-2)).toEqual(['result', 'compare']);
    for (const s of WIZARD_STEPS) {
      expect(s.title, s.id).not.toBe('');
      expect(s.bar, s.id).not.toBe('');
      expect(s.ask, s.id).not.toBe('');
    }
  });

  it('reads the 27 form ids from the page', () => {
    const ids = formIds();
    expect(ids).toHaveLength(27);
    expect(new Set(ids).size).toBe(27);
  });

  it('keeps the compare card and its controls out of the form, each on the page once', () => {
    const ids = formIds();
    for (const id of ['foundation-card', ...CARD_CONTROLS]) expect(ids, id).not.toContain(id);
    const page = pageIds(modelPageText());
    for (const id of ['foundation-card', ...CARD_CONTROLS]) expect(page.filter((x) => x === id), id).toHaveLength(1);
  });

  it('puts every form box in exactly one step', () => {
    expect(new Set(allBoxes).size).toBe(allBoxes.length);
    // Rows 2..10 of the small schools are made by the page script from the form's template.
    expect(madeFormIds()).toEqual(EXTRA_SCHOOL_BOXES);
    expect([...allBoxes].sort()).toEqual([...formIds(), ...madeFormIds()].sort());
  });

  it('places the boxes as the spec table does', () => {
    const boxesOf = Object.fromEntries(WIZARD_STEPS.map((s) => [s.id, s.boxes]));
    expect(boxesOf).toEqual({
      start: ['parameter-mode', 'load-entity', 'load-year'],
      students: ['prek-1', 'k5-1', 'g68-1', 'g912-1', 'prek-2', 'k5-2', 'g68-2', 'g912-2', 'state-placed'],
      extra_weight: ['econ', 'el', 'econ-prior', 'el-prior'],
      sparse_small: ['density', ...SCHOOL_ROW_BOXES, 'prior-year-membership'],
      spending_town: ['spending', 'cla', 'cla-town'],
      state_figure: ['statewide-avg', 'capital-reserve', 'bond-exclusion', 'act84-decrease'],
      result: [],
      compare: [],
    });
  });

  it('marks as needed only boxes of the same step whose blank stops the rate, and never an optional box', () => {
    for (const s of WIZARD_STEPS) {
      for (const id of s.required) expect(s.boxes, `${s.id} requires ${id}`).toContain(id);
    }
    const required = Object.fromEntries(WIZARD_STEPS.map((s) => [s.id, s.required]));
    expect(required).toEqual({
      start: [],
      students: ['prek-1', 'k5-1', 'g68-1', 'g912-1', 'prek-2', 'k5-2', 'g68-2', 'g912-2', 'state-placed'],
      extra_weight: ['econ', 'el', 'econ-prior', 'el-prior'],
      sparse_small: ['density', 'prior-year-membership'],
      spending_town: ['spending', 'cla'],
      state_figure: ['statewide-avg', 'act84-decrease'],
      result: [],
      compare: [],
    });
  });

  // Each of these boxes is needed only on some pages (State-placed always shows; the others show in some years).
  // Left blank where it shows, it alone leaves the billed rate blank.
  it.each([
    ['state-placed', 'State-placed students blank'],
    ['econ-prior', 'adjusted, older-year poverty count blank'],
    ['el-prior', 'adjusted, older-year English learner count blank'],
    ['prior-year-membership', 'floor on, prior year blank'],
    ['act84-decrease', 'FY2026 file, Act 84 decrease blank'],
    ['act84-decrease', 'FY2027 file, Act 84 decrease blank'],
  ])('%s blank (%s) leaves the billed rate blank', (box, name) => {
    const scenario = matrix.find((s) => s.name === name);
    expect(scenario, name).toBeDefined();
    expect(scenario?.result.rate.billedRate.value).toBeNull();
    expect(allBoxes).toContain(box);
    expect(WIZARD_STEPS.flatMap((s) => s.required)).toContain(box);
  });

  it('maps every slot the engine records to one box on the page, and no other slot', () => {
    // The form's boxes, and the compare card's three boxes, which sit on the page outside the form.
    // Small-school rows 2..10 are on the page once the page script has made them from the template.
    const ids = new Set([...pageIds(modelPageText()), ...madeRowBoxIds(modelPageText())]);
    const slotsSeen = new Set(everyTag.flatMap((t) => (t.slot ? [t.slot] : [])));
    // The matrix builds one school, so the engine never records rows 2..10's slots there.
    const numbered: Slot[] = rowNumbers().slice(1).map((n) => smallSchoolSlot(n));
    for (const slot of numbered) expect(slotsSeen.has(slot), slot).toBe(false);
    expect(Object.keys(BOX_FOR_SLOT).sort()).toEqual([...slotsSeen, ...numbered].sort());
    for (const [slot, box] of Object.entries(BOX_FOR_SLOT)) expect(ids.has(box), `${slot} -> ${box}`).toBe(true);
    // The whole map, by hand: `-1` boxes are the older year, `-2` the newer; `econ`/`el` are the newer year.
    expect(BOX_FOR_SLOT).toEqual({
      'adm.prek.earlier': 'prek-1',
      'adm.k5.earlier': 'k5-1',
      'adm.g68.earlier': 'g68-1',
      'adm.g912.earlier': 'g912-1',
      'adm.prek.later': 'prek-2',
      'adm.k5.later': 'k5-2',
      'adm.g68.later': 'g68-2',
      'adm.g912.later': 'g912-2',
      state_placed: 'state-placed',
      'poverty_185.earlier': 'econ-prior',
      'poverty_185.later': 'econ',
      'english_learners.earlier': 'el-prior',
      'english_learners.later': 'el',
      density: 'density',
      small_school_enrollment: 'small-school-enrollment',
      small_school_enrollment_2: 'small-school-enrollment-2',
      small_school_enrollment_3: 'small-school-enrollment-3',
      small_school_enrollment_4: 'small-school-enrollment-4',
      small_school_enrollment_5: 'small-school-enrollment-5',
      small_school_enrollment_6: 'small-school-enrollment-6',
      small_school_enrollment_7: 'small-school-enrollment-7',
      small_school_enrollment_8: 'small-school-enrollment-8',
      small_school_enrollment_9: 'small-school-enrollment-9',
      small_school_enrollment_10: 'small-school-enrollment-10',
      prior_year_membership: 'prior-year-membership',
      spending: 'spending',
      cla: 'cla',
      statewide_average: 'statewide-avg',
      capital_reserve: 'capital-reserve',
      bond_exclusion: 'bond-exclusion',
      act84_decrease: 'act84-decrease',
      fy2025_spending: 'fy2025-spending',
      statewide_rate: 'foundation-rate',
      supplemental_yield: 'foundation-yield',
    });
  });

  it('names the box that picks the law number in a row', () => {
    expect(PICKED_BY_ROW).toEqual({ 'sparse.weight': 'density' });
  });

  it('maps the two box-less placeholders to the box they stand in for', () => {
    expect(BOX_FOR_KEY).toEqual({ 'sparse.weight': 'density', 'sparse.small_school.weight': 'density' });
    // Each key is, in some scenario, an input node with no slot: the placeholder the density box decides.
    for (const key of Object.keys(BOX_FOR_KEY)) {
      const placeholders = matrix.flatMap((s) => {
        const found: CalcNode[] = [];
        for (const root of s.roots) {
          walk(root, (n) => {
            const t = s.ctx.tags.get(n.id);
            if (n.op === 'input' && t?.key === key && (t.slot ?? null) === null) found.push(n);
          });
        }
        return found;
      });
      expect(placeholders.length, key).toBeGreaterThan(0);
    }
  });

  it('has a plain label for every form box, and for the three compare-card boxes outside the form', () => {
    const cardBoxes = ['fy2025-spending', 'foundation-rate', 'foundation-yield'];
    // Rows 2..10 of the small schools are made by the page script from the form's template.
    expect(Object.keys(BOX_LABEL).sort()).toEqual([...formIds(), ...cardBoxes, ...madeFormIds()].sort());
    expect(BOX_LABEL['spending']).toBe('Education spending');
    expect(BOX_LABEL['prior-year-membership']).toBe("Last year's membership");
    expect(BOX_LABEL['fy2025-spending']).toBe("Your district's education spending in FY2025");
    expect(BOX_LABEL['foundation-rate']).toBe('Statewide tax rate to assume');
    expect(BOX_LABEL['foundation-yield']).toBe('Yield for extra spending');
    // The card boxes sit outside the form, on no step, but each slot's box has a label.
    for (const box of cardBoxes) expect(allBoxes, box).not.toContain(box);
    for (const box of Object.values(BOX_FOR_SLOT)) expect(BOX_LABEL[box], box).toBeDefined();
    for (const [id, label] of Object.entries(BOX_LABEL)) expect(label, id).toMatch(/^\S.*\S$/);
  });

  it('names every compare key the engine records in plain words, and none of them is a sentence from the engine', () => {
    const compareKeys = [...new Set(everyTag.filter((t) => t.step === 'compare').map((t) => t.key))];
    expect(compareKeys.length).toBe(27);
    for (const key of compareKeys) {
      const name = SHORT_NAME[key];
      expect(name, key).toBeDefined();
      expect(name, key).toMatch(/^\S.*\S$/);
      expect(name, key).not.toMatch(/compare\.|_/);
      expect(name?.length, key).toBeLessThanOrEqual(60);
    }
    // Keys with a different meaning have a different name, so two chips on one row never read the same.
    const names = compareKeys.map((k) => SHORT_NAME[k]);
    expect(new Set(names).size).toBe(names.length);
  });

  it('has a short name for every tag key the engine records, and for no other key', () => {
    const keys = new Set(everyTag.map((t) => t.key));
    expect(Object.keys(SHORT_NAME).sort()).toEqual([...keys, ...projectedOnlyKeys()].sort());
    expect(SHORT_NAME['students.total']).toBe('students counted');
    expect(SHORT_NAME['students.adm_average.k5.later']).toBe(SHORT_NAME['students.adm.k5.later']);
    expect(SHORT_NAME['result.billed']).toBe('your tax rate as billed');
  });

  it('names the keys of projected student counts, each its own way', () => {
    const keys = projectedOnlyKeys();
    expect(keys).toEqual([
      'compare.formula_payment_2030',
      'compare.projected_students',
      'compare.projected_weighted',
      'compare.projected_weighted_2030',
      'compare.student_factor',
      'compare.student_factor_2030',
    ]);
    const compareNames = Object.entries(SHORT_NAME).filter(([k]) => k.startsWith('compare.')).map(([, name]) => name);
    expect(new Set(compareNames).size).toBe(compareNames.length);
  });

  // Real year files give pre-K a weight below 0 (it counts as less than one), so no grade name may say "extra".
  it('names the grade weights without saying they add', () => {
    expect(SHORT_NAME['weights.grade.prek']).toBe('change for pre-K');
    expect(SHORT_NAME['weights.grade.g912']).toBe('change for grades 9–12');
    expect(SHORT_NAME['weights.grade_total']).toBe('change from grade weights');
    expect(SHORT_NAME['weights.all_total']).toBe('change from all weights');
    for (const key of ['prek', 'k5', 'g68', 'g912'].map((b) => `weights.grade.${b}`)) {
      expect(SHORT_NAME[key], key).not.toMatch(/extra|more/);
    }
  });

  it('asks each question without claiming more than the law says', () => {
    const ask = Object.fromEntries(WIZARD_STEPS.map((s) => [s.id, s.ask]));
    // Pre-K counts as less than one in the real years.
    expect(ask['extra_weight']).not.toMatch(/more than one/);
    expect(ask['extra_weight']).toMatch(/takes away/);
    // Pre-K loses more than half a student, so not "a little"; the two groups are named.
    expect(ask['extra_weight']).not.toMatch(/a little/);
    expect(ask['extra_weight']).toMatch(/low-income homes/);
    expect(ask['extra_weight']).toMatch(/learning English/);
    expect(ask['extra_weight']).not.toMatch(/need more support/);
    // The weight goes by the district's density, and only some small schools get one; no threshold is named.
    expect(ask['sparse_small']).toMatch(/district/);
    expect(ask['sparse_small']).not.toMatch(/[Tt]own|\d/);
    expect(ask['sparse_small']).toMatch(/few people per square mile/);
    expect(ask['sparse_small']).not.toMatch(/crowded/);
    // Spending is split over the weighted students, not the students.
    expect(ask['spending_town']).toMatch(/per weighted student/);
    expect(ask['state_figure']).toMatch(/per weighted student/);
    expect(ask['state_figure']).not.toMatch(/per student/);
    // Excess spending was paused in FY2025.
    expect(ask['state_figure']).toMatch(/some years/i);
    expect(ask['state_figure']).toMatch(/paused/);
    expect(ask['state_figure']).toMatch(/excess spending/);
  });

  it('names the compare step for what it is: the foundation formula, and that it is not law yet', () => {
    const compare = WIZARD_STEPS.find((s) => s.id === 'compare');
    expect(compare).toBeDefined();
    expect(compare?.title).toBe('How the foundation formula would work');
    expect(compare?.bar).toBe('New formula');
    // Two sentences: the first says the formula is not law yet, the second says which law it follows.
    const ask = compare?.ask ?? '';
    expect(ask).toBe('This is not law yet. It follows Act 73 as Act 170 changed it.');
    // Like Result, it holds no form box and needs none.
    expect(compare?.boxes).toEqual([]);
    expect(compare?.required).toEqual([]);
  });
});

describe('the step panels on the model page', () => {
  const page = modelPageText();

  it('has one panel per step, eight in all, each marked with its step id in step order', () => {
    expect(panelTexts(page)).toHaveLength(8);
    expect(WIZARD_STEPS).toHaveLength(8);
    const order = [...page.matchAll(/<section\b[^>]*\bdata-wizard-panel\b[^>]*\bdata-step="([^"]+)"/g)].map((m) => m[1]);
    expect(order).toEqual(WIZARD_STEPS.map((s) => s.id));
  });

  it("puts every box inside its own step's panel, with that step's math box", () => {
    const panels = panelTexts(page);
    WIZARD_STEPS.forEach((step, i) => {
      const panel = panels[i] ?? '';
      expect(panel, step.id).toContain(`data-math="${step.id}"`);
      // Rows 2..10 of the small schools: made by the page script from the template in this panel.
      const made = madeRowBoxIds(panel);
      expect(made, step.id).toEqual(step.id === 'sparse_small' ? EXTRA_SCHOOL_BOXES : []);
      for (const box of step.boxes) {
        if (made.includes(box)) continue;
        expect(panel, `${step.id} holds ${box}`).toMatch(new RegExp(`\\sid="${box}"`));
      }
    });
  });

  it('keeps every id the page had before the wizard, each one once, and adds none', () => {
    // The Result holder (for a page without Result) repeats three Result-panel ids; a page renders
    // only one of the two, so each of those appears twice in the source and once on a built page.
    const holderIds = ['summary', 'blockers', 'walkthrough'];
    const ids = pageIds(page);
    const rest = ids.filter((id) => !holderIds.includes(id));
    expect(new Set(rest).size).toBe(rest.length);
    for (const id of holderIds) expect(ids.filter((x) => x === id), id).toHaveLength(2);
    expect([...new Set(ids)].sort()).toEqual([...PAGE_IDS_BEFORE_WIZARD].sort());
  });

  /** Where a piece of markup starts in the page; fails the test if it is missing. */
  function at(needle: string): number {
    const i = page.indexOf(needle);
    expect(i, needle).toBeGreaterThanOrEqual(0);
    return i;
  }

  it('pins the three notices above the step bar, so they show on every step', () => {
    const bar = at('data-wizard-bar');
    for (const id of ['adjusted-notice', 'example-warning', 'blocked-bands']) {
      expect(at(`id="${id}"`), id).toBeLessThan(bar);
    }
  });

  it('puts the result, its blockers, the share button and the worked steps in the Result panel', () => {
    const result = panelTexts(page)[WIZARD_STEPS.findIndex((s) => s.id === 'result')] ?? '';
    for (const id of ['summary', 'blockers', 'share-link', 'walkthrough']) {
      expect(result, id).toMatch(new RegExp(`\\sid="${id}"`));
    }
  });

  it('puts the compare card on its own last step, after the Result panel, outside the form', () => {
    const panels = panelTexts(page);
    const compare = panels[WIZARD_STEPS.findIndex((s) => s.id === 'compare')] ?? '';
    const card = compare.indexOf('id="foundation-card"');
    expect(card).toBeGreaterThanOrEqual(0);
    for (const id of CARD_CONTROLS) expect(compare, id).toMatch(new RegExp(`\\sid="${id}"`));
    expect(compare.indexOf('data-math="compare"')).toBeGreaterThan(card);
    // The Result and compare panels come after the form closes, so none of their controls belong to the form.
    expect(at('data-step="result"')).toBeGreaterThan(at('</form>'));
    expect(at('data-step="compare"')).toBeGreaterThan(at('data-step="result"'));
    expect(page.lastIndexOf('data-wizard-panel')).toBe(page.indexOf('data-wizard-panel data-step="compare"'));
    expect(page.indexOf('<form id="scenario-form">')).toBeLessThan(at('data-step="start"'));
  });

  it('keeps the Result panel free of the card: no card part, only one plain line pointing to the next step, at its end', () => {
    const result = panelTexts(page)[WIZARD_STEPS.findIndex((s) => s.id === 'result')] ?? '';
    for (const part of ['foundation-card', 'data-math="compare"', 'data-card-', 'data-fy2025-source', ...CARD_CONTROLS]) {
      expect(result, part).not.toContain(part);
    }
    const pointer = 'Want to look ahead? The next step shows what the new formula might do.';
    expect(result.split(pointer)).toHaveLength(2);
    // It closes the panel: after the summary, the blockers and "Show the work".
    expect(result.indexOf(pointer)).toBeGreaterThan(result.indexOf('id="walkthrough"'));
  });

  it("keeps the compare math box static and full height on its own step, as it was in the Result panel", () => {
    const css = readFileSync(join(dirname(PAGE), '..', 'styles', 'wizard.css'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
    const rule = [...css.matchAll(/([^{}]+)\{([^}]*)\}/g)].find((m) =>
      (m[1] as string).split(',').map((x) => x.trim()).includes(".wizard-panel[data-step='compare'] .wizard-math"),
    );
    expect(rule).toBeDefined();
    expect(rule?.[2]).toMatch(/position:\s*static/);
    expect(rule?.[2]).toMatch(/max-height:\s*none/);
  });

  it('reads the tax rate first on the Result step: its math box comes before every non-Excel control in the panel', () => {
    const result = panelTexts(page)[WIZARD_STEPS.findIndex((s) => s.id === 'result')] ?? '';
    const math = result.indexOf('data-math="result"');
    expect(math).toBeGreaterThanOrEqual(0);
    // The Download Excel button at the top of the heading comes before the math box by design; skip it.
    const firstControl = result.search(/<(input|select|textarea)\b|<button\b(?![^>]*excel-button)/);
    expect(firstControl).toBeGreaterThanOrEqual(0);
    expect(math).toBeLessThan(firstControl);
    expect(math).toBeLessThan(result.indexOf('id="summary"'));
    expect(math).toBeLessThan(result.indexOf('id="walkthrough"'));
    // Source order is the reading order: no CSS reorders it.
    const css = readFileSync(join(dirname(PAGE), '..', 'styles', 'wizard.css'), 'utf8');
    expect(css).not.toMatch(/\border\s*:/);
  });

  it('keeps the sources, the assumptions and the limits below the wizard', () => {
    const wizardEnd = at('data-wizard-next');
    expect(page.lastIndexOf('data-wizard-panel')).toBeLessThan(wizardEnd);
    for (const heading of ['<h2>Laws and sources used</h2>', '<h2>What we assumed</h2>', '<h2>What this tool will not do</h2>']) {
      expect(at(heading), heading).toBeGreaterThan(wizardEnd);
    }
  });
});

describe('the text above and below the wizard folds away', () => {
  const page = readFileSync(PAGE, 'utf8');

  /** Every `<details class="notice-more">` in the page (they never nest): its opening tag, its text, and where it sits. */
  const folds = [...page.matchAll(/<details\b([^>]*)>([\s\S]*?)<\/details>/g)].map((m) => ({
    attrs: m[1] ?? '',
    body: m[2] ?? '',
    start: m.index ?? -1,
    end: (m.index ?? -1) + m[0].length,
  }));
  /** The fold that holds `needle`; fails the test if none does. */
  function foldWith(needle: string) {
    const found = folds.filter((f) => f.body.includes(needle));
    expect(found, needle).toHaveLength(1);
    return found[0]!;
  }
  const wizardEnd = page.indexOf('data-wizard-next');

  it('has six folds: the lede, the two notices, and the three sections below the wizard', () => {
    expect(folds).toHaveLength(6);
  });

  it('closes every fold by default, on every screen size', () => {
    for (const f of folds) {
      expect(f.attrs).toMatch(/\bclass="notice-more"/);
      expect(f.attrs).not.toMatch(/\bopen\b/);
    }
  });

  it('puts the lede inside a fold named "About this tool"', () => {
    const f = foldWith('class="lede"');
    expect(f.body).toMatch(/<summary>About this tool<\/summary>/);
    expect(f.body).toContain('Combine districts');
    expect(f.end).toBeLessThan(page.indexOf('data-wizard-bar'));
  });

  it("keeps each notice's headline outside its fold, ahead of it, with the paragraph inside", () => {
    for (const [id, headline] of [
      ['adjusted-notice', 'This is not the rate the State set'],
      ['example-warning', "These are not Vermont's real pupil weights"],
    ] as const) {
      const notice = page.indexOf(`id="${id}"`);
      const head = page.indexOf(`<strong>${headline}</strong>`, notice);
      expect(head, id).toBeGreaterThan(notice);
      const f = folds.find((x) => x.start > notice);
      expect(f, id).toBeDefined();
      expect(head, `${id} headline sits before its fold`).toBeLessThan(f!.start);
      expect(f!.body, id).toMatch(/<summary>show more information<\/summary>\s*<p>/);
      expect(f!.body, id).not.toContain('<strong>');
      // Nothing else sits between the headline and the fold.
      expect(page.slice(head + `<strong>${headline}</strong>`.length, f!.start).trim(), id).toBe('');
    }
  });

  it('keeps the blocked-bands notice as it was, outside any fold', () => {
    const at = page.indexOf('id="blocked-bands"');
    expect(at).toBeGreaterThanOrEqual(0);
    expect(folds.some((f) => f.start < at && at < f.end)).toBe(false);
  });

  it('holds the JS-filled sources and assumptions lists inside closed folds below the wizard', () => {
    for (const id of ['citations', 'assumptions']) {
      const f = foldWith(`id="${id}"`);
      expect(f.attrs, id).not.toMatch(/\bopen\b/);
      expect(f.start, id).toBeGreaterThan(wizardEnd);
    }
    expect(foldWith('id="assumptions"').body).toContain('The guesses this what-if starts with');
  });

  it('keeps the three headings after the wizard, outside every fold, each followed by its own fold', () => {
    const sections = [
      ['Laws and sources used', 'id="citations"'],
      ['What we assumed', 'id="assumptions"'],
      ['What this tool will not do', 'It does not rank what-ifs'],
    ] as const;
    for (const [heading, inside] of sections) {
      const h = page.indexOf(`<h2>${heading}</h2>`);
      expect(h, heading).toBeGreaterThan(wizardEnd);
      expect(folds.some((f) => f.start < h && h < f.end), `${heading} is not folded`).toBe(false);
      const f = foldWith(inside);
      expect(f.start, heading).toBeGreaterThan(h);
      expect(page.slice(h + `<h2>${heading}</h2>`.length, f.start).trim(), `${heading} leads straight into its fold`).toBe('');
      expect(f.body, heading).toMatch(/<summary>[^<]+<\/summary>/);
    }
    // Both paragraphs of "will not do" sit in the one fold.
    expect(foldWith('It does not rank what-ifs').body).toContain('Some things are left out on purpose');
  });

  it('opens every fold for print and puts each back after, in one handler', () => {
    expect(page).toMatch(/addEventListener\('beforeprint'/);
    expect(page).toMatch(/addEventListener\('afterprint'/);
    expect(page).toContain('main details.notice-more');
  });

  it('sizes the fold summaries for a thumb, in wizard.css and only under the page wrapper', () => {
    const css = readFileSync(join(dirname(PAGE), '..', 'styles', 'wizard.css'), 'utf8');
    expect(css).toMatch(/\.model-page \.notice-more > summary \{[^}]*min-height: 44px/);
    const global = readFileSync(join(dirname(PAGE), '..', 'styles', 'global.css'), 'utf8');
    expect(global).not.toContain('model-page');
  });
});

describe('the wizard box size', () => {
  const css = readFileSync(join(dirname(PAGE), '..', 'styles', 'wizard.css'), 'utf8');

  /** The declarations of the first rule whose selector is exactly `selector`. */
  function rule(selector: string): string[] {
    const start = css.indexOf(`\n${selector} {`);
    expect(start, selector).toBeGreaterThanOrEqual(0);
    const body = css.slice(css.indexOf('{', start) + 1, css.indexOf('}', start));
    return body
      .replace(/\/\*[\s\S]*?\*\//g, '')
      .split(';')
      .map((d) => d.trim())
      .filter((d) => d !== '');
  }

  // The owner liked the wizard without a fixed height: it grows with the step and the page
  // scrolls. (It used to be 80vh tall, with each panel scrolling inside it.)
  it('has no fixed, minimum or maximum height: the wizard grows with its step', () => {
    for (const selector of ['.wizard', '.wizard-stage', '.wizard-panel', '.wizard-math']) {
      const heights = rule(selector).filter((d) => /^(min-|max-)?height\s*:/.test(d));
      expect(heights, selector).toEqual([]);
    }
  });

  it('lets the page scroll, not the panel: nothing inside the wizard scrolls on its own', () => {
    expect(rule('.wizard')).toContain('overflow: clip');
    expect(rule('.wizard-panel').filter((d) => /^overflow-y\s*:/.test(d))).toEqual([]);
    expect(rule('.wizard-math').filter((d) => /^overflow/.test(d))).toEqual([]);
  });

  it('lays the leaving panel over the arriving one, so the arriving panel sets the height', () => {
    expect(rule('.wizard-panel')).toContain('position: static');
    const leaving = rule('.wizard-panel.wizard-out-fwd,\n.wizard-panel.wizard-out-back');
    expect(leaving).toContain('position: absolute');
  });

  /** The declarations of each rule inside `@media print`, by selector list. */
  function printRules(): Map<string, string[]> {
    const start = css.indexOf('@media print {');
    expect(start, '@media print').toBeGreaterThanOrEqual(0);
    // The block ends at the first line that is a lone closing brace.
    const end = css.indexOf('\n}', start);
    const block = css.slice(css.indexOf('{', start) + 1, end).replace(/\/\*[\s\S]*?\*\//g, '');
    const rules = new Map<string, string[]>();
    for (const m of block.matchAll(/([^{}]+)\{([^}]*)\}/g)) {
      const decls = (m[2] as string).split(';').map((d) => d.replace(/\s+/g, ' ').trim()).filter((d) => d !== '');
      for (const selector of (m[1] as string).split(',').map((s) => s.trim())) rules.set(selector, [...(rules.get(selector) ?? []), ...decls]);
    }
    return rules;
  }

  it('prints every step one after another: no fixed height, no slide, no step bar or Back / Next', () => {
    const print = printRules();
    expect(print.get('.wizard')).toEqual(expect.arrayContaining(['display: block', 'height: auto', 'overflow: visible']));
    // The form sits inside the stage (the Result panel, with the compare card, sits outside it).
    expect(print.get('.wizard-stage > form')).toEqual(expect.arrayContaining(['display: block']));
    expect(print.get('.wizard-stage')).toEqual(expect.arrayContaining(['overflow: visible', 'container-type: normal']));
    // Every panel shows, in place, whole, whatever step the reader was on.
    expect(print.get('.wizard-panel')).toEqual(
      expect.arrayContaining(['position: static', 'display: block', 'overflow: visible', 'animation: none']),
    );
    for (const nav of ['.wizard-bar', '.wizard-foot', '.wizard-cards']) expect(print.get(nav), nav).toContain('display: none');
    // The math box goes under its boxes, whole.
    expect(print.get('.wizard-cols')).toContain('display: block');
    expect(print.get('.wizard-math')).toEqual(expect.arrayContaining(['position: static', 'max-height: none', 'overflow: visible']));
  });
});

describe('the step map for several small schools', () => {
  const sparse = WIZARD_STEPS.find((s) => s.id === 'sparse_small');

  it('resolves smallSchoolSlot(n), n = 1..10, to a box that is on the sparse_small step', () => {
    for (const n of rowNumbers()) {
      const box = BOX_FOR_SLOT[smallSchoolSlot(n)];
      expect(box, `row ${n}`).toBe(rowId('small-school-enrollment', n));
      expect(sparse?.boxes, `row ${n}`).toContain(box);
    }
  });

  it('keeps row 1 on its old ids and slot', () => {
    expect(BOX_FOR_SLOT[smallSchoolSlot(1)]).toBe('small-school-enrollment');
    expect(BOX_FOR_SLOT['small_school_enrollment']).toBe('small-school-enrollment');
  });

  it('lists the 20 row boxes once each, after density and before last year’s membership', () => {
    expect(sparse?.boxes.slice(0, 1)).toEqual(['density']);
    expect(sparse?.boxes.slice(1, 21)).toEqual(SCHOOL_ROW_BOXES);
    expect(sparse?.boxes.at(-1)).toBe('prior-year-membership');
    expect(sparse?.boxes).toHaveLength(22);
    expect(new Set(sparse?.boxes).size).toBe(22);
  });

  it('labels row 1 as before and row n as “Small school n name” / “Small school n enrollment”', () => {
    expect(BOX_LABEL['small-school-name']).toBe('Small school name');
    expect(BOX_LABEL['small-school-enrollment']).toBe('Small school enrollment');
    for (const n of rowNumbers().slice(1)) {
      expect(BOX_LABEL[rowId('small-school-name', n)]).toBe(`Small school ${n} name`);
      expect(BOX_LABEL[rowId('small-school-enrollment', n)]).toBe(`Small school ${n} enrollment`);
    }
    expect(BOX_LABEL['small-school-name-2']).toBe('Small school 2 name');
    expect(BOX_LABEL['small-school-enrollment-10']).toBe('Small school 10 enrollment');
  });

  it('keeps no row box out of the required list (a blank row is not a blocker box)', () => {
    const required = WIZARD_STEPS.flatMap((s) => s.required);
    for (const id of SCHOOL_ROW_BOXES) expect(required, id).not.toContain(id);
  });
});
