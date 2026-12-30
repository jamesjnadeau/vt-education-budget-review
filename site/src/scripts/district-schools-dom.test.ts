import { existsSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { describe, expect, it } from 'vitest';
import type { InputEstimate } from '@vt-budget/model';

import { schoolYearsJson, schoolYearsOf, suggestionNote, type SchoolYears, type SuggestedSchool } from './district-schools.ts';
import { MODEL_SCHOOL_SUGGESTIONS, mountSuggestions, type SchoolSuggestions } from './district-schools-dom.ts';
import { rowId } from './small-school-rows.ts';
import { MODEL_SCHOOL_ROWS, mountSchoolRows, type RowsDocument } from './small-school-rows-dom.ts';
import { FakeDocument, parseHtml, rowsFieldset, type FakeEl } from './small-school-rows-dom.test-support.ts';
import { editedBoxes, membershipParts, type StateParts } from './state-parts.ts';

const HERE = dirname(fileURLToPath(import.meta.url));
const read = (...parts: string[]): string => readFileSync(join(HERE, ...parts), 'utf8');
const PAGE = read('..', 'components', 'ModelWizardPage.astro');
const TOOL = read('model-tool.ts');
/** The built site, when there is one (`cd site && npm run build`); the built-page test skips without it. */
const DIST = join(HERE, '..', '..', 'dist');
const BUILT_MODEL = join(DIST, 'model', 'index.html');

const NAME = 'small-school-name';
const ENROLLMENT = 'small-school-enrollment';
const YEARS: SchoolYears = [2025, 2026];

const BINGHAM: SuggestedSchool = { name: 'Bingham Memorial School', enrollment: 86.5 };
const BRIDPORT: SuggestedSchool = { name: 'Bridport Central School', enrollment: 45 };
const SALISBURY: SuggestedSchool = { name: 'Salisbury Community School', enrollment: 76 };
const NO_FIGURE: SuggestedSchool = { name: 'Bellows Free Academy Middle School (Fairfax)', enrollment: null };
/** The district the block is drawn for (show's first argument), and another one. */
const D = 'ud/addison-central-55';
const OTHER = 'town/fairfax';

/**
 * The page's Sparsity & small schools fieldset on a fake document, inside the scenario form, with the
 * rows and the suggestions mounted and wired as model-tool.ts wires them: Remove tells the suggestions
 * which row went, and the form's `input` listener hands every event's target to boxTyped (a checkbox
 * click bubbles an `input` to the form before its own `change`, as in the browser).
 * `refreshOnInput` adds a second form listener that redraws the block on any input.
 */
function page(opts: { density?: number | null; ceiling?: number | null; refreshOnInput?: boolean } = {}) {
  const fieldset = rowsFieldset(PAGE);
  expect(fieldset, 'the page has the rows’ fieldset').not.toBeNull();
  const doc = new FakeDocument();
  doc.body.append(...parseHtml(doc, `<form id="scenario-form">${fieldset ?? ''}</form>`));
  const form = doc.getElementById('scenario-form') as FakeEl;
  const estimates = new Map<string, InputEstimate>();
  const fieldSets: string[] = [];
  const state = { changes: 0, density: opts.density ?? null };
  let suggestions: SchoolSuggestions | null = null;
  const rows = mountSchoolRows(doc as unknown as RowsDocument, {
    ...MODEL_SCHOOL_ROWS,
    onRemove: (row) => suggestions?.rowRemoved(row),
    onChange: () => state.changes++,
  });
  suggestions = mountSuggestions(doc as unknown as RowsDocument, {
    ...MODEL_SCHOOL_SUGGESTIONS,
    rows,
    estimates,
    density: () => state.density,
    ceiling: () => (opts.ceiling === undefined ? 55 : opts.ceiling),
    onChange: () => state.changes++,
    onFieldSet: (id) => fieldSets.push(id),
  });
  // As model-tool.ts: `schoolSuggestions.boxTyped(event.target)` on the form's input event.
  form.addEventListener('input', (event) => suggestions?.boxTyped(event.target as unknown as EventTarget));
  if (opts.refreshOnInput) form.addEventListener('input', () => suggestions?.refresh());
  const block = doc.getElementById(MODEL_SCHOOL_SUGGESTIONS.container) as FakeEl;
  const checks = (): FakeEl[] => block.querySelectorAll('input');
  const check = (i: number): FakeEl => checks()[i] as FakeEl;
  const box = (base: string, row: number): FakeEl | null => doc.getElementById(rowId(base, row));
  const values = (): Array<[string, string]> =>
    Array.from({ length: rows.rowCount() }, (_, i) => [box(NAME, i + 1)?.value ?? '?', box(ENROLLMENT, i + 1)?.value ?? '?']);
  /** Types into a box as a visitor does: the value changes, then an `input` event bubbles to the form. */
  const type = (base: string, row: number, value: string): void => {
    const el = box(base, row) as FakeEl;
    el.value = value;
    el.dispatch('input');
  };
  const removeRow = (row: number): void => {
    const button = (doc.getElementById(MODEL_SCHOOL_ROWS.container) as FakeEl).children[row - 2]?.querySelector('[data-remove-school]');
    expect(button, `row ${row} has a Remove button`).toBeTruthy();
    button?.click();
  };
  const capNote = (): FakeEl => block.querySelector('[data-suggestions-cap]') as FakeEl;
  return { doc, rows, estimates, fieldSets, state, suggestions, block, checks, check, box, values, type, removeRow, capNote };
}
type Page = ReturnType<typeof page>;

const texts = (p: Page, selector: string): string[] => p.block.querySelectorAll(selector).map((el) => el.textContent.trim());
const ticked = (p: Page): boolean[] => p.checks().map((c) => c.checked);
const marked = (p: Page): string[] => [...p.estimates.keys()].sort();

describe('the suggestions block in the markup', () => {
  it('is an empty, hidden block under the add button, inside the rows’ fieldset, before the row template', () => {
    const fieldset = rowsFieldset(PAGE) ?? '';
    expect(fieldset).toMatch(/<div id="small-school-suggestions"[^>]*\shidden[^>]*><\/div>/);
    const at = (s: string): number => fieldset.indexOf(s);
    expect(at('id="small-school-add"')).toBeGreaterThan(-1);
    expect(at('id="small-school-suggestions"')).toBeGreaterThan(at('id="small-school-cap-note"'));
    expect(at('id="small-school-suggestions"')).toBeLessThan(at('id="small-school-row-template"'));
    expect(PAGE.split('id="small-school-suggestions"')).toHaveLength(2);
  });
});

describe('mountSuggestions: showing a district’s schools', () => {
  it('stays hidden and empty before any district loads', () => {
    const p = page();
    expect(p.block.hidden).toBe(true);
    expect(p.block.children).toHaveLength(0);
  });

  it('a district with no suggested schools: the block stays hidden and empty', () => {
    const p = page();
    p.suggestions?.show(D, [], YEARS);
    expect(p.block.hidden).toBe(true);
    expect(p.block.children).toHaveLength(0);
    expect(p.block.textContent).toBe('');
  });

  it('shows the heading, the count, the help and one unticked checkbox per school', () => {
    const p = page();
    p.suggestions?.show(D, [BINGHAM, NO_FIGURE], YEARS);
    expect(p.block.hidden).toBe(false);
    expect(texts(p, '[data-suggestions-heading]')).toEqual(['Schools we found for this district']);
    // An h3 under Step 4's h2 (the panel's heading) and its fieldset legend.
    expect(p.block.querySelector('[data-suggestions-heading]')?.tag).toBe('h3');
    expect(texts(p, '[data-suggestions-count]')).toEqual(['We found 2 small schools.']);
    expect(texts(p, '[data-suggestions-help]')).toEqual([
      'These are small public schools the State lists for this district. Tick a school to add it. Then check the number and change it if you know better.',
    ]);
    expect(texts(p, 'li')).toEqual([
      'Bingham Memorial School: about 87 students (average of the 2025 and 2026 school years)',
      'Bellows Free Academy Middle School (Fairfax): we do not have a student count',
    ]);
    expect(p.checks().map((c) => c.getAttribute('type'))).toEqual(['checkbox', 'checkbox']);
    expect(ticked(p)).toEqual([false, false]);
    expect(p.checks().map((c) => c.disabled)).toEqual([false, false]);
    // The hidden cap note has no words, and no checkbox points at it, so a screen reader reads it for none.
    expect(p.capNote().hidden).toBe(true);
    expect(p.capNote().textContent).toBe('');
    expect(p.capNote().getAttribute('role')).toBe('status');
    expect(p.checks().map((c) => c.getAttribute('aria-describedby'))).toEqual([null, null]);
    // Showing fills nothing in.
    expect(p.values()).toEqual([['', '']]);
    expect(marked(p)).toEqual([]);
    expect(p.state.changes).toBe(0);
  });

  it('says 1 small school for one', () => {
    const p = page();
    p.suggestions?.show(D, [BINGHAM], YEARS);
    expect(texts(p, '[data-suggestions-count]')).toEqual(['We found 1 small school.']);
    expect(p.checks()).toHaveLength(1);
  });

  it('names the State’s latest two counts when the years are unknown', () => {
    const p = page();
    p.suggestions?.show(D, [BINGHAM], null);
    expect(texts(p, 'li')).toEqual(['Bingham Memorial School: about 87 students (average of the State’s latest two October 1 counts)']);
  });

  it('adds the density line while the density box is above the ceiling, and drops it on refresh when it is not', () => {
    const p = page({ density: 60 });
    p.suggestions?.show(D, [BINGHAM], YEARS);
    expect(texts(p, '[data-suggestions-help]')[0]).toMatch(/ These schools only count where 55 or fewer people live in each square mile\.$/);
    p.state.density = 55;
    p.suggestions?.refresh();
    expect(texts(p, '[data-suggestions-help]')[0]).not.toContain('square mile');
    p.state.density = null;
    p.suggestions?.refresh();
    expect(texts(p, '[data-suggestions-help]')[0]).not.toContain('square mile');
  });

  it('takes the ceiling it is given (the example’s 50), never a fixed 55', () => {
    const p = page({ density: 52, ceiling: 50 });
    p.suggestions?.show(D, [BINGHAM], YEARS);
    expect(texts(p, '[data-suggestions-help]')[0]).toContain('These schools only count where 50 or fewer people live in each square mile.');
  });

  it('a reset (show(null, []), a Start card) hides and empties the block, and clears the row its tick filled', () => {
    const p = page();
    p.suggestions?.show(D, [BINGHAM], YEARS);
    p.check(0).click();
    p.suggestions?.show(null, [], YEARS);
    expect(p.block.hidden).toBe(true);
    expect(p.block.children).toHaveLength(0);
    expect(p.values()).toEqual([['', '']]);
    expect(marked(p)).toEqual([]);
  });
});

describe('mountSuggestions: a click in the browser (input bubbles to the form before change)', () => {
  it('a tick survives the form’s input listener: the row fills and the box stays ticked', () => {
    const p = page();
    p.suggestions?.show(D, [BINGHAM], YEARS);
    p.check(0).click();
    expect(ticked(p)).toEqual([true]);
    expect(p.values()).toEqual([['Bingham Memorial School', '86.5']]);
    expect(marked(p)).toEqual([ENROLLMENT]);
  });

  it('boxTyped ignores an event that starts inside the block (no redraw: the help keeps its old words)', () => {
    const p = page({ density: null });
    p.suggestions?.show(D, [BINGHAM], YEARS);
    p.state.density = 80;
    p.check(0).dispatch('input');
    expect(texts(p, '[data-suggestions-help]')[0]).not.toContain('square mile');
    // An event from a box outside the block does redraw.
    p.doc.getElementById('density')?.dispatch('input');
    expect(texts(p, '[data-suggestions-help]')[0]).toContain('square mile');
  });

  it('a redraw during the click (another form listener) leaves the clicked box as the visitor set it', () => {
    const p = page({ refreshOnInput: true });
    p.suggestions?.show(D, [BINGHAM, BRIDPORT], YEARS);
    p.check(1).click();
    expect(ticked(p)).toEqual([false, true]);
    expect(p.values()).toEqual([['Bridport Central School', '45']]);
    p.check(1).click();
    expect(ticked(p)).toEqual([false, false]);
    expect(p.values()).toEqual([['', '']]);
  });
});

describe('mountSuggestions: ticking a school', () => {
  it('fills the first free row (row 1), marks the enrollment box an estimate with the note and recomputes', () => {
    const p = page();
    p.suggestions?.show(D, [BINGHAM, BRIDPORT], YEARS);
    p.check(0).click();
    expect(ticked(p)).toEqual([true, false]);
    expect(p.rows.rowCount()).toBe(1);
    expect(p.values()).toEqual([['Bingham Memorial School', '86.5']]);
    expect(marked(p)).toEqual([ENROLLMENT]);
    expect(p.estimates.get(ENROLLMENT)).toEqual({ how: suggestionNote(YEARS) });
    expect(p.state.changes).toBe(1);
    expect(p.fieldSets).toEqual([NAME, ENROLLMENT]);
  });

  it('makes a row when row 1 is taken, and fills it', () => {
    const p = page();
    p.box(NAME, 1)!.value = 'My school';
    p.suggestions?.show(D, [BINGHAM, BRIDPORT], YEARS);
    p.check(1).click();
    expect(p.rows.rowCount()).toBe(2);
    expect(p.values()).toEqual([
      ['My school', ''],
      ['Bridport Central School', '45'],
    ]);
    expect(marked(p)).toEqual([rowId(ENROLLMENT, 2)]);
    p.check(0).click();
    expect(p.values()[2]).toEqual(['Bingham Memorial School', '86.5']);
    expect(marked(p)).toEqual([rowId(ENROLLMENT, 2), rowId(ENROLLMENT, 3)]);
  });

  it('a row with only an enrollment typed is not free: the tick takes the next row and the typed number stays', () => {
    const p = page();
    p.box(ENROLLMENT, 1)!.value = '40';
    p.suggestions?.show(D, [BINGHAM], YEARS);
    p.check(0).click();
    expect(p.values()).toEqual([
      ['', '40'],
      ['Bingham Memorial School', '86.5'],
    ]);
    expect(marked(p)).toEqual([rowId(ENROLLMENT, 2)]);
  });

  it('takes a blank middle row before making a new one', () => {
    const p = page();
    p.rows.ensureRows(3);
    p.box(NAME, 1)!.value = 'A';
    p.box(NAME, 3)!.value = 'C';
    p.suggestions?.show(D, [BINGHAM], YEARS);
    p.check(0).click();
    expect(p.rows.rowCount()).toBe(3);
    expect(p.values()).toEqual([
      ['A', ''],
      ['Bingham Memorial School', '86.5'],
      ['C', ''],
    ]);
  });

  it('a school with no figure: fills the name, leaves the enrollment box blank and adds no estimate mark', () => {
    const p = page();
    p.suggestions?.show(D, [NO_FIGURE], YEARS);
    p.check(0).click();
    expect(ticked(p)).toEqual([true]);
    expect(p.values()).toEqual([['Bellows Free Academy Middle School (Fairfax)', '']]);
    expect(marked(p)).toEqual([]);
    expect(p.fieldSets).toEqual([NAME]);
  });

  it('a school already typed (other case, extra spaces): drawn ticked as a match, adding no row, no value, no mark', () => {
    const p = page();
    p.box(NAME, 1)!.value = '  bingham   MEMORIAL school ';
    p.box(ENROLLMENT, 1)!.value = '80';
    p.suggestions?.show(D, [BINGHAM], YEARS);
    // Ruling R2: a school already in a row when the block is drawn shows ticked.
    expect(ticked(p)).toEqual([true]);
    expect(p.rows.rowCount()).toBe(1);
    expect(p.values()).toEqual([['  bingham   MEMORIAL school ', '80']]);
    expect(marked(p)).toEqual([]);
    expect(p.state.changes).toBe(0);
    // Ruling R4: unticking a match changes nothing in the rows.
    p.check(0).click();
    expect(ticked(p)).toEqual([false]);
    expect(p.values()).toEqual([['  bingham   MEMORIAL school ', '80']]);
    expect(marked(p)).toEqual([]);
    expect(p.state.changes).toBe(0);
    // Ticking again finds the same row: still one row, nothing written.
    p.check(0).click();
    expect(ticked(p)).toEqual([true]);
    expect(p.rows.rowCount()).toBe(1);
    expect(p.values()).toEqual([['  bingham   MEMORIAL school ', '80']]);
    expect(p.state.changes).toBe(0);
  });

  it('a school a shared link restored: ticked as a match; unticking leaves the row, its number and its mark (R4)', () => {
    const p = page();
    p.rows.ensureRows(2);
    p.box(NAME, 2)!.value = ' bridport CENTRAL school';
    p.box(ENROLLMENT, 2)!.value = '50';
    p.estimates.set(rowId(ENROLLMENT, 2), { how: 'a suggestion carried in the shared link' });
    p.suggestions?.show(D, [BRIDPORT], YEARS);
    expect(ticked(p)).toEqual([true]);
    p.check(0).click(); // untick
    p.check(0).click(); // tick: matches row 2 again
    expect(ticked(p)).toEqual([true]);
    expect(p.rows.rowCount()).toBe(2);
    p.check(0).click(); // untick
    expect(ticked(p)).toEqual([false]);
    expect(p.rows.rowCount()).toBe(2);
    expect(p.values()[1]).toEqual([' bridport CENTRAL school', '50']);
    expect(p.estimates.get(rowId(ENROLLMENT, 2))).toEqual({ how: 'a suggestion carried in the shared link' });
    expect(p.state.changes).toBe(0);
  });

  it('a match is drawn against the rows as they are when the block is drawn, not before', () => {
    const p = page();
    p.suggestions?.show(D, [BINGHAM], YEARS);
    expect(ticked(p)).toEqual([false]);
    // Typing the name later does not tick it; the visitor ticks it, and that is a match.
    p.type(NAME, 1, 'Bingham Memorial School');
    expect(ticked(p)).toEqual([false]);
  });

  it('two suggestions with the same name go to one row (never a duplicate); the second is only a match', () => {
    const p = page();
    p.suggestions?.show(D, [BINGHAM, { ...BINGHAM }], YEARS);
    p.check(0).click();
    p.check(1).click();
    expect(ticked(p)).toEqual([true, true]);
    expect(p.rows.rowCount()).toBe(1);
    expect(p.values()).toEqual([['Bingham Memorial School', '86.5']]);
    // Unticking the match leaves the row and the first tick.
    const before = p.state.changes;
    p.check(1).click();
    expect(ticked(p)).toEqual([true, false]);
    expect(p.values()).toEqual([['Bingham Memorial School', '86.5']]);
    expect(p.state.changes).toBe(before);
    // Unticking the tick that filled the row blanks it, and no tick is left on it.
    p.check(1).click();
    p.check(0).click();
    expect(ticked(p)).toEqual([false, false]);
    expect(p.values()).toEqual([['', '']]);
  });
});

describe('mountSuggestions: unticking a school', () => {
  /** Three ticked schools in rows 1..3. */
  function threeTicked(): Page {
    const p = page();
    p.suggestions?.show(D, [BINGHAM, BRIDPORT, SALISBURY], YEARS);
    for (const i of [0, 1, 2]) p.check(i).click();
    expect(p.values()).toEqual([
      ['Bingham Memorial School', '86.5'],
      ['Bridport Central School', '45'],
      ['Salisbury Community School', '76'],
    ]);
    return p;
  }

  it('the last row: blanks it, removes it and drops its mark', () => {
    const p = threeTicked();
    const before = p.state.changes;
    p.check(2).click();
    expect(ticked(p)).toEqual([true, true, false]);
    expect(p.rows.rowCount()).toBe(2);
    expect(p.box(NAME, 3)).toBeNull();
    expect(marked(p)).toEqual([ENROLLMENT, rowId(ENROLLMENT, 2)]);
    expect(p.state.changes).toBe(before + 1);
  });

  it('a middle row: blanks its two boxes and leaves the row, so no id goes missing', () => {
    const p = threeTicked();
    p.check(1).click();
    expect(ticked(p)).toEqual([true, false, true]);
    expect(p.rows.rowCount()).toBe(3);
    expect(p.values()).toEqual([
      ['Bingham Memorial School', '86.5'],
      ['', ''],
      ['Salisbury Community School', '76'],
    ]);
    expect(marked(p)).toEqual([ENROLLMENT, rowId(ENROLLMENT, 3)]);
    // The blank row is the first free one: the next tick fills it.
    p.check(1).click();
    expect(p.values()[1]).toEqual(['Bridport Central School', '45']);
  });

  it('row 1: blanks it and keeps it (row 1 is the page’s own)', () => {
    const p = page();
    p.suggestions?.show(D, [BINGHAM], YEARS);
    p.check(0).click();
    p.check(0).click();
    expect(p.rows.rowCount()).toBe(1);
    expect(p.values()).toEqual([['', '']]);
    expect(marked(p)).toEqual([]);
  });
});

describe('mountSuggestions: every row in use', () => {
  function fullPage(): Page {
    const p = page();
    p.suggestions?.show(D, [BINGHAM, BRIDPORT, { name: 'School 4', enrollment: 4 }], YEARS);
    p.check(0).click(); // Bingham in row 1
    p.rows.ensureRows(10);
    for (let row = 2; row <= 10; row++) p.type(NAME, row, `School ${row}`);
    return p;
  }

  it('disables an unticked school whose name is in no row, and shows the note', () => {
    const p = fullPage();
    expect(p.check(1).disabled).toBe(true);
    expect(p.capNote().hidden).toBe(false);
    expect(p.capNote().textContent).toBe('All 10 school boxes are in use.');
    // Only the blocked box points a screen reader at the note.
    const noteId = p.capNote().id;
    expect(noteId).not.toBe('');
    expect(p.checks().map((c) => c.getAttribute('aria-describedby'))).toEqual([null, noteId, null]);
    // A click on a disabled box does nothing.
    p.check(1).click();
    expect(ticked(p)[1]).toBe(false);
    expect(p.rows.rowCount()).toBe(10);
  });

  it('keeps a ticked school, and one whose name is already in a row, enabled', () => {
    const p = fullPage();
    expect(p.check(0).disabled).toBe(false);
    expect(p.check(2).disabled).toBe(false);
    p.check(2).click();
    expect(ticked(p)).toEqual([true, false, true]);
    expect(p.values()[3]).toEqual(['School 4', '']);
  });

  it('frees the box again once a row is blanked: the note hides, loses its words and its link', () => {
    const p = fullPage();
    p.type(NAME, 5, '');
    expect(p.check(1).disabled).toBe(false);
    expect(p.capNote().hidden).toBe(true);
    expect(p.capNote().textContent).toBe('');
    expect(p.checks().map((c) => c.getAttribute('aria-describedby'))).toEqual([null, null, null]);
    p.check(1).click();
    expect(p.values()[4]).toEqual(['Bridport Central School', '45']);
  });
});

describe('mountSuggestions: typing in a row', () => {
  it('typing in a ticked school’s enrollment box drops its mark and unticks it, and keeps the typed number', () => {
    const p = page();
    p.suggestions?.show(D, [BINGHAM, BRIDPORT], YEARS);
    p.check(0).click();
    p.check(1).click();
    p.type(ENROLLMENT, 2, '50');
    expect(ticked(p)).toEqual([true, false]);
    expect(marked(p)).toEqual([ENROLLMENT]);
    expect(p.values()).toEqual([
      ['Bingham Memorial School', '86.5'],
      ['Bridport Central School', '50'],
    ]);
    // Unticked: a later tick does not blank the visitor's row; it finds it by name.
    p.check(1).click();
    expect(p.values()[1]).toEqual(['Bridport Central School', '50']);
    expect(marked(p)).toEqual([ENROLLMENT]);
  });

  it('typing in any enrollment box drops a mark a shared link put there', () => {
    const p = page();
    p.rows.ensureRows(2);
    p.estimates.set(rowId(ENROLLMENT, 2), { how: 'a suggestion carried in the shared link' });
    p.type(ENROLLMENT, 2, '12');
    expect(marked(p)).toEqual([]);
  });

  it('typing in a ticked school’s name box unticks it and keeps its enrollment mark', () => {
    const p = page();
    p.suggestions?.show(D, [BINGHAM], YEARS);
    p.check(0).click();
    p.type(NAME, 1, 'Bingham');
    expect(ticked(p)).toEqual([false]);
    expect(marked(p)).toEqual([ENROLLMENT]);
  });

  it('typing elsewhere changes no mark and no tick', () => {
    const p = page();
    p.suggestions?.show(D, [BINGHAM], YEARS);
    p.check(0).click();
    p.estimates.set('density', { how: 'x' });
    p.doc.getElementById('density')?.dispatch('input');
    expect(ticked(p)).toEqual([true]);
    expect(marked(p)).toEqual(['density', ENROLLMENT]);
  });
});

describe('mountSuggestions: Remove moves the estimate marks and ticks with the values', () => {
  it('removing a middle row (3 of 4): row 4’s mark and tick move to row 3; row 3’s school is unticked', () => {
    const p = page();
    const d: SuggestedSchool = { name: 'Fourth', enrollment: 20 };
    p.suggestions?.show(D, [BINGHAM, BRIDPORT, SALISBURY, d], YEARS);
    for (const i of [0, 1, 2, 3]) p.check(i).click();
    p.removeRow(3);
    expect(p.values()).toEqual([
      ['Bingham Memorial School', '86.5'],
      ['Bridport Central School', '45'],
      ['Fourth', '20'],
    ]);
    expect(marked(p)).toEqual([ENROLLMENT, rowId(ENROLLMENT, 2), rowId(ENROLLMENT, 3)]);
    expect(p.estimates.get(rowId(ENROLLMENT, 3))).toEqual({ how: suggestionNote(YEARS) });
    expect(ticked(p)).toEqual([true, true, false, true]);
    // The tick follows the row: unticking "Fourth" now blanks row 3 (the last) and removes it.
    p.check(3).click();
    expect(p.rows.rowCount()).toBe(2);
    expect(p.values()).toEqual([
      ['Bingham Memorial School', '86.5'],
      ['Bridport Central School', '45'],
    ]);
  });

  it('removing the first added row (2 of 3): row 3’s mark moves to row 2, row 1’s stays', () => {
    const p = page();
    p.suggestions?.show(D, [BINGHAM, BRIDPORT, SALISBURY], YEARS);
    for (const i of [0, 1, 2]) p.check(i).click();
    p.removeRow(2);
    expect(p.values()).toEqual([
      ['Bingham Memorial School', '86.5'],
      ['Salisbury Community School', '76'],
    ]);
    expect(marked(p)).toEqual([ENROLLMENT, rowId(ENROLLMENT, 2)]);
    expect(ticked(p)).toEqual([true, false, true]);
  });

  it('moves a mark a shared link put on a row, with no suggestions shown', () => {
    const p = page();
    p.rows.ensureRows(3);
    p.box(NAME, 3)!.value = 'Linked';
    p.box(ENROLLMENT, 3)!.value = '30';
    p.estimates.set(rowId(ENROLLMENT, 3), { how: 'a suggestion carried in the shared link' });
    p.removeRow(2);
    expect(marked(p)).toEqual([rowId(ENROLLMENT, 2)]);
    expect(p.values()[1]).toEqual(['Linked', '30']);
  });

  it('a match moves with its row and stays a match: unticking it after the move changes nothing', () => {
    const p = page();
    p.rows.ensureRows(3);
    p.box(NAME, 2)!.value = 'Gone';
    p.box(NAME, 3)!.value = 'Bridport Central School';
    p.box(ENROLLMENT, 3)!.value = '44';
    p.suggestions?.show(D, [BRIDPORT], YEARS);
    expect(ticked(p)).toEqual([true]);
    p.removeRow(2);
    expect(ticked(p)).toEqual([true]);
    const before = p.state.changes;
    p.check(0).click();
    expect(ticked(p)).toEqual([false]);
    expect(p.rows.rowCount()).toBe(2);
    expect(p.values()[1]).toEqual(['Bridport Central School', '44']);
    expect(p.state.changes).toBe(before);
  });

  it('a tick that filled a row moves with it and still owns it: unticking blanks the moved row', () => {
    const p = page();
    p.box(NAME, 1)!.value = 'Mine';
    p.rows.ensureRows(2);
    p.box(NAME, 2)!.value = 'Gone';
    p.suggestions?.show(D, [BRIDPORT], YEARS);
    p.check(0).click();
    expect(p.values()[2]).toEqual(['Bridport Central School', '45']);
    p.removeRow(2);
    p.check(0).click();
    // Row 2 (was row 3) was the last row: blanked and removed.
    expect(p.rows.rowCount()).toBe(1);
    expect(p.values()).toEqual([['Mine', '']]);
    expect(marked(p)).toEqual([]);
  });
});

describe('mountSuggestions: loading another district, or a Start card (owner’s ruling: the rows a tick filled are cleared)', () => {
  it('two ticked schools in district A, then district B: both rows blank (the last one removed), marks gone, one onChange, B drawn', () => {
    const p = page();
    p.suggestions?.show(D, [BINGHAM, BRIDPORT], YEARS);
    p.check(0).click();
    p.check(1).click();
    expect(p.values()).toEqual([
      ['Bingham Memorial School', '86.5'],
      ['Bridport Central School', '45'],
    ]);
    const before = p.state.changes;
    p.suggestions?.show(OTHER, [SALISBURY], YEARS);
    expect(p.rows.rowCount()).toBe(1);
    expect(p.values()).toEqual([['', '']]);
    expect(marked(p)).toEqual([]);
    expect(p.state.changes).toBe(before + 1);
    expect(texts(p, 'li')).toEqual(['Salisbury Community School: about 76 students (average of the 2025 and 2026 school years)']);
    expect(ticked(p)).toEqual([false]);
  });

  it('a typed row stays; of the tick-filled rows, the last is removed and a middle one is blanked', () => {
    const p = page();
    p.box(NAME, 1)!.value = 'Mine';
    p.box(ENROLLMENT, 1)!.value = '12';
    p.suggestions?.show(D, [BINGHAM, BRIDPORT], YEARS);
    p.check(0).click(); // row 2
    p.check(1).click(); // row 3
    p.suggestions?.show(OTHER, [SALISBURY], YEARS);
    expect(p.rows.rowCount()).toBe(2);
    expect(p.values()).toEqual([
      ['Mine', '12'],
      ['', ''],
    ]);
    expect(marked(p)).toEqual([]);
  });

  it('a matched row stays with its number and mark, and shows ticked only where the new district has that school', () => {
    const p = page();
    p.box(NAME, 1)!.value = 'Bingham Memorial School';
    p.box(ENROLLMENT, 1)!.value = '80';
    p.estimates.set(ENROLLMENT, { how: 'a suggestion carried in the shared link' });
    p.suggestions?.show(D, [BINGHAM, BRIDPORT], YEARS);
    expect(ticked(p)).toEqual([true, false]);
    p.check(1).click(); // Bridport fills row 2 (owned)
    p.suggestions?.show(OTHER, [SALISBURY, BINGHAM], YEARS);
    expect(p.values()).toEqual([['Bingham Memorial School', '80']]);
    expect(marked(p)).toEqual([ENROLLMENT]);
    expect(ticked(p)).toEqual([false, true]);
    p.suggestions?.show('town/alburgh', [SALISBURY], YEARS);
    expect(p.values()).toEqual([['Bingham Memorial School', '80']]);
    expect(ticked(p)).toEqual([false]);
  });

  it('a Start card (the reset path) clears the tick-filled rows with one onChange, and keeps typed ones', () => {
    const p = page();
    p.box(NAME, 1)!.value = 'Mine';
    p.suggestions?.show(D, [BINGHAM, BRIDPORT], YEARS);
    p.check(0).click(); // row 2
    p.check(1).click(); // row 3
    const before = p.state.changes;
    p.suggestions?.show(null, [], YEARS);
    expect(p.state.changes).toBe(before + 1);
    expect(p.values()).toEqual([
      ['Mine', ''],
      ['', ''],
    ]);
    expect(marked(p)).toEqual([]);
    expect(p.block.hidden).toBe(true);
  });

  it('a tick in the middle row of three: clearing blanks it and keeps rows 1..3 (no gap in ids)', () => {
    const p = page();
    p.rows.ensureRows(3);
    p.box(NAME, 1)!.value = 'A';
    p.box(NAME, 3)!.value = 'C';
    p.suggestions?.show(D, [BINGHAM], YEARS);
    p.check(0).click();
    expect(p.values()[1]).toEqual(['Bingham Memorial School', '86.5']);
    p.suggestions?.show(OTHER, [], YEARS);
    expect(p.rows.rowCount()).toBe(3);
    for (const n of [1, 2, 3]) expect(p.box(NAME, n), `row ${n}`).not.toBeNull();
    expect(p.values()).toEqual([
      ['A', ''],
      ['', ''],
      ['C', ''],
    ]);
  });

  it('with no tick-filled rows, a new district changes no row and calls no onChange', () => {
    const p = page();
    p.box(NAME, 1)!.value = 'Bingham Memorial School';
    p.suggestions?.show(D, [BINGHAM], YEARS);
    const before = p.state.changes;
    p.suggestions?.show(OTHER, [SALISBURY], YEARS);
    p.suggestions?.show(null, [], YEARS);
    expect(p.state.changes).toBe(before);
    expect(p.values()).toEqual([['Bingham Memorial School', '']]);
  });

  it('a row the visitor retyped after a tick is theirs: a new district leaves it', () => {
    const p = page();
    p.suggestions?.show(D, [BINGHAM], YEARS);
    p.check(0).click();
    p.type(ENROLLMENT, 1, '90');
    p.suggestions?.show(OTHER, [], YEARS);
    expect(p.values()).toEqual([['Bingham Memorial School', '90']]);
  });

  it('the same district again (a load-year change) keeps every tick and row, and calls no onChange', () => {
    const p = page();
    p.suggestions?.show(D, [BINGHAM, BRIDPORT], YEARS);
    p.check(0).click();
    p.check(1).click();
    const before = p.state.changes;
    p.suggestions?.show(D, [BINGHAM, BRIDPORT], YEARS);
    expect(p.state.changes).toBe(before);
    expect(ticked(p)).toEqual([true, true]);
    expect(p.values()).toEqual([
      ['Bingham Memorial School', '86.5'],
      ['Bridport Central School', '45'],
    ]);
    expect(marked(p)).toEqual([ENROLLMENT, rowId(ENROLLMENT, 2)]);
  });

  it('the same district again (a load-year change) keeps every tick as it was, owned and matched (R1)', () => {
    const p = page();
    p.box(NAME, 1)!.value = 'Salisbury Community School';
    p.suggestions?.show(D, [BINGHAM, BRIDPORT, SALISBURY], YEARS);
    expect(ticked(p)).toEqual([false, false, true]);
    p.check(1).click(); // Bridport fills row 2
    p.check(0).click(); // Bingham fills row 3
    p.suggestions?.show(D, [BINGHAM, BRIDPORT, SALISBURY], YEARS);
    expect(ticked(p)).toEqual([true, true, true]);
    // Bingham's tick still owns row 3: unticking blanks and removes it.
    p.check(0).click();
    expect(p.rows.rowCount()).toBe(2);
    // Salisbury is still only a match: unticking leaves row 1.
    p.check(2).click();
    expect(p.values()[0]).toEqual(['Salisbury Community School', '']);
  });

  it('the same district again still redraws the density line (the load may have changed the box)', () => {
    const p = page({ density: null });
    p.suggestions?.show(D, [BINGHAM], YEARS);
    p.state.density = 80;
    p.suggestions?.show(D, [BINGHAM], YEARS);
    expect(texts(p, '[data-suggestions-help]')[0]).toContain('square mile');
  });

  it('after a reset, the same district is drawn afresh: the rows its ticks filled were cleared, so nothing is ticked', () => {
    const p = page();
    p.suggestions?.show(D, [BINGHAM, BRIDPORT], YEARS);
    p.check(1).click();
    p.check(0).click();
    p.suggestions?.show(null, [], YEARS);
    p.suggestions?.show(D, [BINGHAM, BRIDPORT], YEARS);
    expect(p.block.hidden).toBe(false);
    expect(ticked(p)).toEqual([false, false]);
    expect(p.rows.rowCount()).toBe(1);
    expect(p.values()).toEqual([['', '']]);
  });

  it('another district with no suggested schools hides the block and clears the tick-filled row', () => {
    const p = page();
    p.suggestions?.show(D, [BINGHAM], YEARS);
    p.check(0).click();
    p.suggestions?.show(OTHER, [], YEARS);
    expect(p.block.hidden).toBe(true);
    expect(p.block.children).toHaveLength(0);
    expect(p.values()).toEqual([['', '']]);
  });

  it('the reset and a new district clear through the same function (source)', () => {
    const DOM = read('district-schools-dom.ts');
    // Defined once and called once: in `show`, on the path every changed entity takes (null for a reset).
    expect(DOM.match(/clearOwnedRows\(\)/g)).toHaveLength(1);
    expect(DOM).toContain('const clearOwnedRows = (): void => {');
    const show = DOM.slice(DOM.indexOf('const show = ('));
    const sameDistrict = show.indexOf('if (entity !== null && entity === shownEntity) {');
    const clear = show.indexOf('clearOwnedRows();');
    expect(sameDistrict).toBeGreaterThan(-1);
    expect(clear).toBeGreaterThan(sameDistrict);
    expect(clear).toBeLessThan(show.indexOf('shownEntity = entity;'));
    // Both model-tool paths reach `show` through showSchoolSuggestions.
    expect(bodyOf(TOOL, 'resetDistrict')).toContain('showSchoolSuggestions(null)');
    expect(bodyOf(TOOL, 'applyAdmPrefill')).toContain("showSchoolSuggestions(plan.kind === 'fill' ? entity : null)");
  });
});

describe('the rows API used by the suggestions', () => {
  it('removeLastRow removes the last added row only, never row 1, and does not call onChange', () => {
    const p = page();
    p.rows.ensureRows(3);
    p.box(NAME, 1)!.value = 'kept';
    p.rows.removeLastRow();
    expect(p.rows.rowCount()).toBe(2);
    expect(p.box(NAME, 3)).toBeNull();
    p.rows.removeLastRow();
    p.rows.removeLastRow();
    expect(p.rows.rowCount()).toBe(1);
    expect(p.box(NAME, 1)?.value).toBe('kept');
    expect(p.state.changes).toBe(0);
  });

  it('removeLastRow turns the add button back on after the cap', () => {
    const p = page();
    p.rows.ensureRows(10);
    const add = p.doc.getElementById(MODEL_SCHOOL_ROWS.addButton) as FakeEl;
    expect(add.disabled).toBe(true);
    p.rows.removeLastRow();
    expect(add.disabled).toBe(false);
  });

  it('Remove calls onRemove with the row, after the values moved and before onChange', () => {
    const doc = new FakeDocument();
    doc.body.append(...parseHtml(doc, rowsFieldset(PAGE) ?? ''));
    const calls: string[] = [];
    const rows = mountSchoolRows(doc as unknown as RowsDocument, {
      ...MODEL_SCHOOL_ROWS,
      onRemove: (row) => calls.push(`remove ${row}: row 2 holds ${doc.getElementById(rowId(NAME, 2))?.value}`),
      onChange: () => calls.push('change'),
    });
    rows.ensureRows(3);
    (doc.getElementById(rowId(NAME, 2)) as FakeEl).value = 'B';
    (doc.getElementById(rowId(NAME, 3)) as FakeEl).value = 'C';
    (doc.getElementById(MODEL_SCHOOL_ROWS.container) as FakeEl).children[0]?.querySelector('[data-remove-school]')?.click();
    expect(calls).toEqual(['remove 2: row 2 holds C', 'change']);
  });
});

describe('a page without the block', () => {
  it('does nothing, and still moves estimate marks on Remove and drops them on typing', () => {
    const doc = new FakeDocument();
    const estimates = new Map<string, InputEstimate>([[rowId(ENROLLMENT, 3), { how: 'x' }]]);
    const s = mountSuggestions(doc as unknown as RowsDocument, {
      ...MODEL_SCHOOL_SUGGESTIONS,
      rows: { ensureRows: () => undefined, rowCount: () => 1, removeLastRow: () => undefined },
      estimates,
      density: () => null,
      ceiling: () => null,
      onChange: () => undefined,
    });
    s.show(D, [BINGHAM], YEARS);
    s.refresh();
    s.rowRemoved(2);
    expect([...estimates.keys()]).toEqual([rowId(ENROLLMENT, 2)]);
    const typedBox = doc.createElement('input');
    typedBox.setAttribute('id', rowId(ENROLLMENT, 2));
    s.boxTyped(typedBox as unknown as EventTarget);
    expect(estimates.size).toBe(0);
    s.boxTyped(null);
  });
});

/** The body of the arrow function `const name = (...) => {` in `src`, up to the matching close brace. */
function bodyOf(src: string, name: string): string {
  const start = src.indexOf(`const ${name} = (`);
  expect(start, name).toBeGreaterThan(-1);
  const open = src.indexOf('{', src.indexOf('=>', start));
  let depth = 0;
  for (let i = open; i < src.length; i++) {
    if (src[i] === '{') depth++;
    if (src[i] === '}' && --depth === 0) return src.slice(open, i + 1);
  }
  throw new Error(`no end to ${name}`);
}

/** The `mountSuggestions(document, { ... })` call in model-tool.ts, up to its closing `});`. */
function mountCall(): string {
  const start = TOOL.indexOf('mountSuggestions(document, {');
  expect(start).toBeGreaterThan(-1);
  return TOOL.slice(start, TOOL.indexOf('\n  });', start));
}

describe('model-tool.ts wiring', () => {
  it('a district load and the district reset both call showSchoolSuggestions', () => {
    expect(bodyOf(TOOL, 'applyAdmPrefill')).toMatch(/showSchoolSuggestions\(plan\.kind === 'fill' \? entity : null\)/);
    expect(bodyOf(TOOL, 'resetDistrict')).toContain('showSchoolSuggestions(null)');
  });

  it('showSchoolSuggestions passes the entity, its suggested schools (none for null: the block hides) and the page’s years', () => {
    expect(bodyOf(TOOL, 'showSchoolSuggestions')).toContain(
      'schoolSuggestions.show(entity, entity === null ? [] : suggestSchools(entity, combinerData), schoolYears);',
    );
    // The years are initModelTool's last parameter, which the page fills from small-sparse.json.
    expect(TOOL).toMatch(/\n {2}schoolYears: SchoolYears = null,\n\): ModelTool \{/);
  });

  it('a load refreshes the suggestions after the district inputs wrote the density box', () => {
    const body = bodyOf(TOOL, 'applyAdmPrefill');
    const fill = body.indexOf('applyDistrictInputs(entity);');
    expect(fill).toBeGreaterThan(-1);
    expect(body.indexOf('schoolSuggestions.refresh();', fill)).toBeGreaterThan(fill);
  });

  it('ticking or unticking the density box’s suggestion redraws the density line', () => {
    const loop = TOOL.indexOf("for (const id of [...admFieldIds, 'spending', ...DISTRICT_INPUT_IDS]) {");
    const handler = TOOL.slice(loop, TOOL.indexOf("field.addEventListener('input'", loop));
    expect(handler).toContain("if (id === 'density') schoolSuggestions.refresh();");
    expect(handler.indexOf("if (id === 'density') schoolSuggestions.refresh();")).toBeGreaterThan(handler.indexOf('field.value = '));
  });

  it('never removes the visitor’s rows on a load or a reset', () => {
    expect(TOOL).not.toContain('removeExtraRows');
    expect(bodyOf(TOOL, 'showSchoolSuggestions')).not.toContain('removeLastRow');
  });

  it('mounts the suggestions on the rows, the page’s estimates, the density box and the loaded year’s ceiling parameter', () => {
    const call = mountCall();
    expect(call).toContain('rows: schoolRows,');
    expect(call).toContain('estimates,');
    expect(call).toContain("density: () => numberField('density'),");
    expect(call).toContain('ceiling: () => densityCeilingOf(parametersFor(parseMode(modeSelect?.value), liveParameters)),');
    expect(call.split('ceiling:')).toHaveLength(2);
    expect(call).not.toMatch(/\b55\b/);
    expect(TOOL).toMatch(/onRemove: \(row\) => schoolSuggestions\.rowRemoved\(row\)/);
  });

  it('hands the form’s input event target to boxTyped, before the form’s recompute listener runs', () => {
    expect(TOOL).toContain(
      "document.getElementById('scenario-form')?.addEventListener('input', (event) => schoolSuggestions.boxTyped(event.target));",
    );
    const typed = TOOL.indexOf('schoolSuggestions.boxTyped(event.target)');
    const recomputeListener = TOOL.indexOf("document.getElementById('scenario-form')?.addEventListener('input', recompute);");
    expect(typed).toBeGreaterThan(-1);
    expect(recomputeListener).toBeGreaterThan(typed);
  });

  it('refreshes the suggestions on a mode change (the ceiling follows the year)', () => {
    const at = TOOL.indexOf("modeSelect?.addEventListener('change'");
    expect(TOOL.slice(at, TOOL.indexOf('recompute();', at))).toContain('schoolSuggestions.refresh();');
  });

  it('reads the enrollment years from small-sparse.json in the page and hands them to the tool', () => {
    expect(PAGE).toContain("import smallSparse from '../generated/small-sparse.json';");
    expect(PAGE).toContain("import { schoolYearsJson } from '../scripts/district-schools.ts';");
    expect(PAGE).toContain('const schoolYearsData = schoolYearsJson(smallSparse);');
    expect(PAGE).toMatch(/<script define:vars=\{\{[^}]*\bschoolYearsData\b[^}]*\}\}>/);
    expect(PAGE).toMatch(/window\.__VT_SCHOOL_YEARS__ = JSON\.parse\(schoolYearsData\);/);
    // The last argument of the page's initModelTool call.
    const call = PAGE.slice(PAGE.indexOf('const tool = initModelTool('));
    expect(call.slice(0, call.indexOf('\n  );') + 5)).toMatch(/schoolYearsOf\(window\.__VT_SCHOOL_YEARS__\),\n {2}\);$/);
  });
});

describe('the years, along the path the page ships (frontmatter JSON -> window -> schoolYearsOf -> the block)', () => {
  /** What the browser ends up with for small-sparse data `raw`: the page's JSON, parsed and checked. */
  const shipped = (raw: unknown): SchoolYears => schoolYearsOf(JSON.parse(schoolYearsJson(raw)));

  it('real years give the year words; missing years give the State’s latest two counts', () => {
    const withYears = page();
    withYears.suggestions?.show(D, [BINGHAM], shipped({ enrollment_school_years: [2025, 2026] }));
    expect(texts(withYears, 'li')).toEqual(['Bingham Memorial School: about 87 students (average of the 2025 and 2026 school years)']);
    withYears.check(0).click();
    expect(withYears.estimates.get(ENROLLMENT)?.how).toContain('for the 2025 and 2026 school years');

    const without = page();
    without.suggestions?.show(D, [BINGHAM], shipped({}));
    expect(texts(without, 'li')).toEqual(['Bingham Memorial School: about 87 students (average of the State’s latest two October 1 counts)']);
    without.check(0).click();
    expect(without.estimates.get(ENROLLMENT)?.how).toBe(suggestionNote(null));
  });

  it('the generated small-sparse.json carries two years, and the page passes exactly them', () => {
    const generated = JSON.parse(read('..', 'generated', 'small-sparse.json')) as { enrollment_school_years?: unknown };
    expect(shipped(generated)).toEqual(generated.enrollment_school_years);
    expect(shipped(generated)).not.toBeNull();
  });

  it.skipIf(!existsSync(BUILT_MODEL))('the built /model/ page carries those years, and so does /combiner/ (Phase 2)', () => {
    const generated = JSON.parse(read('..', 'generated', 'small-sparse.json')) as { enrollment_school_years?: unknown };
    const html = readFileSync(BUILT_MODEL, 'utf8');
    const carried = `schoolYearsData = ${JSON.stringify(JSON.stringify(generated.enrollment_school_years))}`;
    expect(html).toContain(carried);
    expect(readFileSync(join(DIST, 'combiner', 'index.html'), 'utf8')).toContain(carried);
  });
});

describe('a shared link that opens a district', () => {
  it('draws that district’s suggestions, inside the shared-district block, after its rows are filled (source)', () => {
    const block = TOOL.slice(TOOL.indexOf('if (sharedDistrict !== null && loadEntity) {'));
    expect(block.length).toBeLessThan(TOOL.length);
    const call = block.indexOf('showSchoolSuggestions(sharedDistrict.entity);');
    expect(call).toBeGreaterThan(-1);
    // Inside the block: before the block's closing line (the projection link comes right after it).
    expect(call).toBeLessThan(block.indexOf('const linkedProjection'));
    // The link's rows are made and filled before the block, so its schools are drawn as matches.
    expect(TOOL.indexOf('applyScenario(withoutDistrict(linkedScenario));')).toBeLessThan(TOOL.indexOf('if (sharedDistrict !== null && loadEntity) {'));
  });
});

describe('a ticked suggestion and the State’s parts (values-based, as computeModel reads them)', () => {
  /** AOE parts with every weight published, so only an edit switches a part to the page’s arithmetic. */
  const PARTS: StateParts = {
    entity: 'ud/addison-central-55',
    fiscal_year: 2026,
    long_term: {
      bands: { prekindergarten: 100, kindergarten_through_5: 500, grades_6_through_8: 250, grades_9_through_12: 300 },
      source: 'test',
      includes_state_placed: true,
    },
    weights: {
      grade: { prekindergarten: -50, grades_6_through_8: 90, grades_9_through_12: 120 },
      poverty: 400,
      english_learner: 20,
      sparsity: 10,
      small_school: 30,
      ltwadm: 1500,
      source: 'test',
    },
  };
  /** What a load wrote: the load never writes a small-school box, so the map has none. */
  const LOADED = new Map<string, string>();
  const readFrom = (p: Page) => (id: string): string | null => p.doc.getElementById(id)?.value ?? null;

  it('ticking a school into row 2 makes its two boxes edited, so the small-school part is worked out; unticking makes it AOE’s again', () => {
    const p = page();
    p.suggestions?.show(D, [BINGHAM, BRIDPORT], YEARS);
    expect(editedBoxes(readFrom(p), LOADED)).toEqual(new Set());
    expect(membershipParts(PARTS, editedBoxes(readFrom(p), LOADED), false).computed.has('small_school')).toBe(false);

    p.check(0).click(); // row 1
    p.check(1).click(); // row 2
    const edited = editedBoxes(readFrom(p), LOADED);
    expect(edited).toEqual(new Set([NAME, ENROLLMENT, rowId(NAME, 2), rowId(ENROLLMENT, 2)]));
    const choice = membershipParts(PARTS, edited, false);
    expect(choice.computed.has('small_school')).toBe(true);
    expect(choice.published_weights?.small_school).toBeNull();
    // Only the school part switches.
    expect(choice.computed.has('poverty')).toBe(false);
    expect(choice.long_term).toEqual(PARTS.long_term);

    // Untick both (they own their rows): the boxes are blank again, so nothing is edited.
    p.check(1).click();
    p.check(0).click();
    expect(editedBoxes(readFrom(p), LOADED)).toEqual(new Set());
  });

  it('a tick into a later row alone (row 1 typed before the load) still switches the part', () => {
    const p = page();
    p.rows.ensureRows(3);
    p.box(NAME, 1)!.value = 'A';
    p.box(NAME, 2)!.value = 'B';
    p.suggestions?.show(D, [BRIDPORT], YEARS);
    p.check(0).click(); // row 3
    const edited = editedBoxes(readFrom(p), new Map([[NAME, 'A'], [rowId(NAME, 2), 'B']]));
    expect(edited).toEqual(new Set([rowId(NAME, 3), rowId(ENROLLMENT, 3)]));
    expect(membershipParts(PARTS, edited, false).computed.has('small_school')).toBe(true);
  });
});

describe('scope: shared with /combiner by its own ids', () => {
  const SCRIPTS = HERE;
  it('the new modules import nothing from the combiner', () => {
    for (const file of ['district-schools.ts', 'district-schools-dom.ts']) {
      const src = read(file);
      expect(src, file).not.toMatch(/from\s+['"][^'"]*combiner[^'"]*['"]/);
      expect(src, file).not.toMatch(/import\(\s*['"][^'"]*combiner/);
    }
  });

  it('the combiner page and script use them only with the combiner’s ids; the combiner’s plan and step map do not use them', () => {
    const combinerPage = read('..', 'components', 'CombinerWizardPage.astro');
    expect(combinerPage).toContain('id="combiner-school-suggestions"');
    expect(combinerPage).not.toContain('id="small-school-suggestions"');
    const combinerTool = read('combiner-tool.ts');
    expect(combinerTool).toContain('...COMBINER_SCHOOL_SUGGESTIONS,');
    expect(combinerTool).not.toContain('MODEL_SCHOOL_SUGGESTIONS');
    for (const file of ['combiner-view.ts', 'combiner-steps.ts']) {
      expect(readFileSync(join(SCRIPTS, file), 'utf8'), file).not.toContain('district-schools');
    }
  });
});
