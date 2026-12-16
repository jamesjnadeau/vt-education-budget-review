import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { describe, expect, it } from 'vitest';

import { STEP_KEYS, walk, type CalcNode } from '@vt-budget/model';

import { BOX_FOR_KEY, BOX_FOR_SLOT, BOX_LABEL, SHORT_NAME, WIZARD_STEPS } from './steps.ts';
import { treeMatrix } from './tree-matrix.ts';

const PAGE = join(dirname(fileURLToPath(import.meta.url)), '..', '..', 'pages', 'model', 'index.astro');

/**
 * The ids of the boxes and pickers in the what-if form, in page order: every
 * `<input>` and `<select>` with an id between `<form id="scenario-form">` and
 * `</form>`. The "use suggestion" checkboxes have no id, so they drop out.
 */
function formIds(): string[] {
  const page = readFileSync(PAGE, 'utf8');
  const start = page.indexOf('<form id="scenario-form">');
  const end = page.indexOf('</form>', start);
  if (start < 0 || end < 0) throw new Error('no scenario form in the model page');
  const form = page.slice(start, end);
  return [...form.matchAll(/<(?:input|select)\b[^>]*?\bid="([^"]+)"/g)].map((m) => m[1] as string);
}

const matrix = treeMatrix();
const allBoxes = WIZARD_STEPS.flatMap((s) => s.boxes);

/** Every tag a scenario records, reachable from its roots or not (the density input is not). */
const everyTag = matrix.flatMap((s) => [...s.ctx.tags.values()]);

describe('the wizard steps', () => {
  it('has seven steps: start, then the six tagged steps in order', () => {
    expect(WIZARD_STEPS.map((s) => s.id)).toEqual(['start', ...STEP_KEYS]);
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

  it('puts every form box in exactly one step', () => {
    expect(new Set(allBoxes).size).toBe(allBoxes.length);
    expect([...allBoxes].sort()).toEqual([...formIds()].sort());
  });

  it('places the boxes as the spec table does', () => {
    const boxesOf = Object.fromEntries(WIZARD_STEPS.map((s) => [s.id, s.boxes]));
    expect(boxesOf).toEqual({
      start: ['parameter-mode', 'load-entity', 'load-year'],
      students: ['prek-1', 'k5-1', 'g68-1', 'g912-1', 'prek-2', 'k5-2', 'g68-2', 'g912-2', 'state-placed'],
      extra_weight: ['econ', 'el', 'econ-prior', 'el-prior'],
      sparse_small: ['density', 'small-school-name', 'small-school-enrollment', 'prior-year-membership'],
      spending_town: ['spending', 'cla', 'cla-town'],
      state_figure: ['statewide-avg', 'capital-reserve', 'bond-exclusion', 'act84-decrease'],
      result: [],
    });
  });

  it('marks only boxes of the same step as required, and never an optional or sometimes-hidden box', () => {
    for (const s of WIZARD_STEPS) {
      for (const id of s.required) expect(s.boxes, `${s.id} requires ${id}`).toContain(id);
    }
    const required = Object.fromEntries(WIZARD_STEPS.map((s) => [s.id, s.required]));
    expect(required).toEqual({
      start: [],
      students: ['prek-1', 'k5-1', 'g68-1', 'g912-1', 'prek-2', 'k5-2', 'g68-2', 'g912-2'],
      extra_weight: ['econ', 'el'],
      sparse_small: ['density'],
      spending_town: ['spending', 'cla'],
      state_figure: ['statewide-avg'],
      result: [],
    });
  });

  it('maps every slot the engine records to one form box, and no other slot', () => {
    const ids = new Set(formIds());
    const slotsSeen = new Set(everyTag.flatMap((t) => (t.slot ? [t.slot] : [])));
    expect(Object.keys(BOX_FOR_SLOT).sort()).toEqual([...slotsSeen].sort());
    for (const [slot, box] of Object.entries(BOX_FOR_SLOT)) expect(ids.has(box), `${slot} -> ${box}`).toBe(true);
    // A few by hand, so the map cannot be shuffled without a failure here.
    expect(BOX_FOR_SLOT['adm.prek.earlier']).toBe('prek-1');
    expect(BOX_FOR_SLOT['adm.k5.later']).toBe('k5-2');
    expect(BOX_FOR_SLOT['poverty_185.later']).toBe('econ');
    expect(BOX_FOR_SLOT['poverty_185.earlier']).toBe('econ-prior');
    expect(BOX_FOR_SLOT['english_learners.earlier']).toBe('el-prior');
    expect(BOX_FOR_SLOT['statewide_average']).toBe('statewide-avg');
    expect(BOX_FOR_SLOT['prior_year_membership']).toBe('prior-year-membership');
  });

  it('maps the two box-less placeholders to the box they stand in for', () => {
    expect(BOX_FOR_KEY).toEqual({ 'sparse.weight': 'density', 'sparse.small_school.weight': 'small-school-enrollment' });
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

  it('has a plain label for every form box', () => {
    expect(Object.keys(BOX_LABEL).sort()).toEqual([...formIds()].sort());
    expect(BOX_LABEL['spending']).toBe('Education spending');
    expect(BOX_LABEL['prior-year-membership']).toBe("Last year's membership");
    for (const [id, label] of Object.entries(BOX_LABEL)) expect(label, id).toMatch(/^\S.*\S$/);
  });

  it('has a short name for every tag key the engine records, and for no other key', () => {
    const keys = new Set(everyTag.map((t) => t.key));
    expect(Object.keys(SHORT_NAME).sort()).toEqual([...keys].sort());
    expect(SHORT_NAME['students.total']).toBe('students counted');
    expect(SHORT_NAME['students.adm_average.k5.later']).toBe(SHORT_NAME['students.adm.k5.later']);
    expect(SHORT_NAME['weights.grade.g912']).toBe('extra for grades 9–12');
    expect(SHORT_NAME['result.billed']).toBe('your tax rate as billed');
  });
});
