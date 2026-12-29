import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { describe, expect, it } from 'vitest';

import { SHARE_FIELDS, decodeScenario, type Scenario } from './share-link.ts';
import { CAP_NOTE, rowId, rowsInScenario } from './small-school-rows.ts';
import { MODEL_SCHOOL_ROWS, mountSchoolRows, type RowsDocument } from './small-school-rows-dom.ts';
import { FakeDocument, madeRowBoxIds, mountedPage, rowsFieldset, type FakeEl } from './small-school-rows-dom.test-support.ts';
import { clearDistrictForm, type ResetDocument } from './wizard/district-reset.ts';

const HERE = dirname(fileURLToPath(import.meta.url));
const PAGE = readFileSync(join(HERE, '..', 'components', 'ModelWizardPage.astro'), 'utf8');
const TOOL = readFileSync(join(HERE, 'model-tool.ts'), 'utf8');
const WIZARD = readFileSync(join(HERE, 'wizard', 'model-page.ts'), 'utf8');
const STYLES = join(HERE, '..', 'styles');
const style = (file: string): string => readFileSync(join(STYLES, file), 'utf8');
const COMBINER_PAGE = readFileSync(join(HERE, '..', 'components', 'CombinerWizardPage.astro'), 'utf8');

const NAME = 'small-school-name';
const ENROLLMENT = 'small-school-enrollment';

/** The page's Sparsity & small schools fieldset, mounted as the page script mounts it. */
function pageRows() {
  const fieldset = rowsFieldset(PAGE);
  expect(fieldset, 'the page has the rows’ container inside a fieldset').not.toBeNull();
  return mountedPage(fieldset ?? '');
}

const box = (doc: FakeDocument, id: string): FakeEl | null => doc.getElementById(id);
const labelFor = (doc: FakeDocument, id: string): FakeEl | undefined =>
  doc.body.querySelectorAll('label').find((l) => l.getAttribute('for') === id);
const container = (doc: FakeDocument): FakeEl => doc.getElementById(MODEL_SCHOOL_ROWS.container) as FakeEl;
const addButton = (doc: FakeDocument): FakeEl => doc.getElementById(MODEL_SCHOOL_ROWS.addButton) as FakeEl;
const capNote = (doc: FakeDocument): FakeEl => doc.getElementById(MODEL_SCHOOL_ROWS.capNote ?? '') as FakeEl;
/** The Remove button in row n's element (rows 2..). */
const removeButton = (doc: FakeDocument, n: number): FakeEl | null => container(doc).children[n - 2]?.querySelector('[data-remove-school]') ?? null;

/** Types values into rows 1..n (as a visitor would; no event, the test reads values only). */
function fill(doc: FakeDocument, values: Array<[string, string]>): void {
  values.forEach(([name, enrollment], i) => {
    (box(doc, rowId(NAME, i + 1)) as FakeEl).value = name;
    (box(doc, rowId(ENROLLMENT, i + 1)) as FakeEl).value = enrollment;
  });
}
const valuesOf = (doc: FakeDocument, count: number): Array<[string, string]> =>
  Array.from({ length: count }, (_, i) => [box(doc, rowId(NAME, i + 1))?.value ?? '?', box(doc, rowId(ENROLLMENT, i + 1))?.value ?? '?']);

describe('the markup for the small-school rows', () => {
  it('keeps row 1 as it was, then the container, the add button, the cap note and the template', () => {
    const fieldset = rowsFieldset(PAGE) ?? '';
    expect(fieldset).toContain('<legend>Sparsity &amp; small schools</legend>');
    expect(fieldset).toContain('<label for="small-school-name">Small school name (optional)</label>');
    expect(fieldset).toContain('<input id="small-school-name" type="text" value="" />');
    expect(fieldset).toContain('<label for="small-school-enrollment">That school\'s average two-year enrollment</label>');
    expect(fieldset).toContain('<input id="small-school-enrollment" type="number" min="0" step="0.01" value="" />');
    const order = ['id="small-school-enrollment"', 'id="small-school-rows"', 'id="small-school-add"', 'id="small-school-cap-note"', 'id="small-school-row-template"'].map(
      (s) => fieldset.indexOf(s),
    );
    for (const at of order) expect(at).toBeGreaterThan(-1);
    expect([...order].sort((a, b) => a - b)).toEqual(order);
    expect(fieldset).toMatch(/<button type="button" id="small-school-add"[^>]*>Add another small school<\/button>/);
  });

  it('holds a name box, an enrollment box and a Remove button in the template, with no ids (the script gives them)', () => {
    const template = /<template id="small-school-row-template">([\s\S]*?)<\/template>/.exec(PAGE)?.[1] ?? '';
    expect(template).toContain('data-row-field="name"');
    expect(template).toContain('data-row-field="enrollment"');
    expect(template).toMatch(/<button type="button"[^>]*data-remove-school[^>]*>Remove this school<\/button>/);
    expect(template).not.toMatch(/\sid="/);
    expect(template).not.toMatch(/\sfor="/);
  });

  it('writes no cap number in the markup: the note’s words come from SMALL_SCHOOL_CAP', () => {
    expect(PAGE).not.toContain(CAP_NOTE);
    expect(rowsFieldset(PAGE) ?? '').toMatch(/<p id="small-school-cap-note"[^>]*hidden[^>]*><\/p>/);
  });

  it('makes the cap note a status, and leaves the add button undescribed in the markup (the script ties them only at the cap)', () => {
    const fieldset = rowsFieldset(PAGE) ?? '';
    // Fix round 2 (Minor 5): the button no longer carries aria-describedby in the markup; the script
    // sets it while the note shows (see the mountSchoolRows test of the cap note).
    expect(fieldset).toMatch(/<button type="button" id="small-school-add"[^>]*>/);
    expect(fieldset).not.toMatch(/<button type="button" id="small-school-add"[^>]*aria-describedby/);
    expect(fieldset).toMatch(/<p id="small-school-cap-note"[^>]*\srole="status"[^>]*>/);
  });
});

describe('the small-school rows’ styles stay on /model', () => {
  it('keeps them in their own stylesheet, imported by the model page only', () => {
    expect(style('model-small-schools.css')).toMatch(/\.small-school-row\b/);
    expect(style('model-small-schools.css')).toMatch(/\.small-school-add\b/);
    expect(PAGE).toContain("import '../styles/model-small-schools.css';");
  });

  it('leaves wizard.css (which /combiner pulls in) without a small-school rule', () => {
    expect(style('wizard.css')).not.toMatch(/small-school/);
    expect(style('combiner.css')).toContain("@import './wizard.css';");
  });

  it('gives /combiner no way to the rows’ stylesheet', () => {
    expect(COMBINER_PAGE).not.toContain('model-small-schools');
    for (const file of ['combiner.css', 'wizard.css', 'foundation-card.css']) expect(style(file), file).not.toContain('model-small-schools');
  });
});

describe('mountSchoolRows', () => {
  it('starts with row 1 only, the add button on and the cap note hidden', () => {
    const { doc, rows } = pageRows();
    expect(rows.rowCount()).toBe(1);
    expect(container(doc).children).toHaveLength(0);
    expect(addButton(doc).disabled).toBe(false);
    expect(capNote(doc).hidden).toBe(true);
  });

  it('ensureRows(3) makes rows 2 and 3 with their ids, label for attributes and labels', () => {
    const { doc, rows, changes } = pageRows();
    rows.ensureRows(3);
    expect(rows.rowCount()).toBe(3);
    expect(container(doc).children).toHaveLength(2);
    for (const n of [2, 3]) {
      const name = box(doc, `small-school-name-${n}`);
      const enrollment = box(doc, `small-school-enrollment-${n}`);
      expect(name?.tag, `row ${n}`).toBe('input');
      expect(name?.getAttribute('type')).toBe('text');
      expect(enrollment?.tag).toBe('input');
      expect(enrollment?.getAttribute('type')).toBe('number');
      expect(labelFor(doc, `small-school-name-${n}`)?.textContent).toBe(`Small school ${n} name (optional)`);
      expect(labelFor(doc, `small-school-enrollment-${n}`)?.textContent).toBe(`Small school ${n}: average two-year enrollment`);
    }
    expect(box(doc, 'small-school-name-4')).toBeNull();
    // Row 1 is the page's own, unchanged.
    expect(labelFor(doc, NAME)?.textContent).toBe('Small school name (optional)');
    expect(labelFor(doc, ENROLLMENT)?.textContent).toBe('That school\'s average two-year enrollment');
    // A page write: the caller recomputes after it sets the values.
    expect(changes()).toBe(0);
  });

  it('adds no row when called again for the same or a smaller count', () => {
    const { doc, rows } = pageRows();
    rows.ensureRows(3);
    rows.ensureRows(3);
    rows.ensureRows(2);
    rows.ensureRows(0);
    expect(rows.rowCount()).toBe(3);
    expect(container(doc).children).toHaveLength(2);
    expect(doc.body.querySelectorAll('input').filter((el) => el.id === 'small-school-name-3')).toHaveLength(1);
  });

  it('ensureRows(11) stops at 10', () => {
    const { doc, rows } = pageRows();
    rows.ensureRows(11);
    expect(rows.rowCount()).toBe(10);
    expect(box(doc, 'small-school-name-10')).not.toBeNull();
    expect(box(doc, 'small-school-enrollment-10')).not.toBeNull();
    expect(doc.body.querySelectorAll('input').some((el) => el.id.endsWith('-11'))).toBe(false);
  });

  it('makes exactly rows 2..10 when every row is added, in order', () => {
    const ids = madeRowBoxIds(PAGE);
    const expected = [2, 3, 4, 5, 6, 7, 8, 9, 10].flatMap((n) => [`small-school-name-${n}`, `small-school-enrollment-${n}`]);
    expect(ids).toEqual(expected);
  });

  it('disables the add button at 10 and shows the note; below 10 the button works and the note hides', () => {
    const { doc, rows } = pageRows();
    rows.ensureRows(9);
    expect(addButton(doc).disabled).toBe(false);
    expect(capNote(doc).hidden).toBe(true);
    rows.ensureRows(10);
    expect(addButton(doc).disabled).toBe(true);
    expect(capNote(doc).hidden).toBe(false);
    expect(capNote(doc).textContent).toBe('You can add up to 10 small schools.');
    // Remove one: the button works again and the note hides.
    removeButton(doc, 10)?.click();
    expect(rows.rowCount()).toBe(9);
    expect(addButton(doc).disabled).toBe(false);
    expect(capNote(doc).hidden).toBe(true);
  });

  it('the cap note has no words while hidden, and only then is the add button described by it', () => {
    const { doc, rows } = pageRows();
    const NOTE_ID = MODEL_SCHOOL_ROWS.capNote ?? '';
    expect(capNote(doc).getAttribute('role')).toBe('status');
    expect(capNote(doc).textContent).toBe('');
    expect(addButton(doc).getAttribute('aria-describedby')).toBeNull();
    rows.ensureRows(9);
    expect(capNote(doc).textContent).toBe('');
    expect(addButton(doc).getAttribute('aria-describedby')).toBeNull();
    rows.ensureRows(10);
    expect(capNote(doc).textContent).toBe(CAP_NOTE);
    expect(addButton(doc).getAttribute('aria-describedby')).toBe(NOTE_ID);
    removeButton(doc, 10)?.click();
    expect(capNote(doc).hidden).toBe(true);
    expect(capNote(doc).textContent).toBe('');
    expect(addButton(doc).getAttribute('aria-describedby')).toBeNull();
    // The same through the rows API.
    rows.ensureRows(10);
    rows.removeLastRow();
    expect(capNote(doc).textContent).toBe('');
    expect(addButton(doc).getAttribute('aria-describedby')).toBeNull();
  });

  it('the add button makes the next row, moves focus to its name box and calls onChange once', () => {
    const { doc, rows, changes } = pageRows();
    addButton(doc).click();
    expect(rows.rowCount()).toBe(2);
    expect(changes()).toBe(1);
    expect(doc.activeElement).toBe(box(doc, 'small-school-name-2'));
    addButton(doc).click();
    expect(rows.rowCount()).toBe(3);
    expect(changes()).toBe(2);
    expect(doc.activeElement).toBe(box(doc, 'small-school-name-3'));
  });

  it('the add button makes nothing at the cap', () => {
    const { doc, rows, changes } = pageRows();
    rows.ensureRows(10);
    addButton(doc).click();
    expect(rows.rowCount()).toBe(10);
    expect(changes()).toBe(0);
  });

  it('Remove on row 2 of 3 moves row 3 into row 2, drops the last row, calls onChange once and focuses Add', () => {
    const { doc, rows, changes } = pageRows();
    rows.ensureRows(3);
    fill(doc, [
      ['Alder', '40'],
      ['Birch', '55'],
      ['Cedar', '90'],
    ]);
    removeButton(doc, 2)?.click();
    expect(rows.rowCount()).toBe(2);
    expect(valuesOf(doc, 2)).toEqual([
      ['Alder', '40'],
      ['Cedar', '90'],
    ]);
    // The ids stay 1..2: no gap, so the share link has none.
    expect(box(doc, 'small-school-name-3')).toBeNull();
    expect(box(doc, 'small-school-enrollment-3')).toBeNull();
    expect(changes()).toBe(1);
    expect(doc.activeElement).toBe(addButton(doc));
  });

  it('Remove on the last row drops it and leaves the others as they were', () => {
    const { doc, rows, changes } = pageRows();
    rows.ensureRows(3);
    fill(doc, [
      ['Alder', '40'],
      ['Birch', '55'],
      ['Cedar', '90'],
    ]);
    removeButton(doc, 3)?.click();
    expect(rows.rowCount()).toBe(2);
    expect(valuesOf(doc, 2)).toEqual([
      ['Alder', '40'],
      ['Birch', '55'],
    ]);
    expect(box(doc, 'small-school-name-3')).toBeNull();
    expect(changes()).toBe(1);
    expect(doc.activeElement).toBe(addButton(doc));
  });

  it('a row moved up keeps working: its Remove button removes the row it is now on', () => {
    const { doc, rows } = pageRows();
    rows.ensureRows(3);
    fill(doc, [
      ['Alder', '40'],
      ['Birch', '55'],
      ['Cedar', '90'],
    ]);
    removeButton(doc, 2)?.click();
    removeButton(doc, 2)?.click();
    expect(rows.rowCount()).toBe(1);
    expect(valuesOf(doc, 1)).toEqual([['Alder', '40']]);
  });

  it('makes each added row a group named for its row, so each Remove button says which school it removes', () => {
    const { doc, rows } = pageRows();
    rows.ensureRows(4);
    container(doc).children.forEach((row, i) => {
      expect(row.getAttribute('role'), `row ${i + 2}`).toBe('group');
      expect(row.getAttribute('aria-label')).toBe(`Small school ${i + 2}`);
      // The button's own words do not change.
      expect(row.querySelector('[data-remove-school]')?.textContent).toBe('Remove this school');
    });
    // After a Remove, element n is still row n, so the names still match the rows.
    removeButton(doc, 2)?.click();
    expect(container(doc).children.map((row) => row.getAttribute('aria-label'))).toEqual(['Small school 2', 'Small school 3']);
  });

  it('after Remove at the cap (10 rows), focus is on the add button, which is on again', () => {
    const { doc, rows } = pageRows();
    rows.ensureRows(10);
    expect(addButton(doc).disabled).toBe(true);
    removeButton(doc, 4)?.click();
    expect(addButton(doc).disabled).toBe(false);
    expect(doc.activeElement).toBe(addButton(doc));
  });

  it('gives row 1 no Remove button, and every made row exactly one', () => {
    const { doc, rows } = pageRows();
    // Only row 1: there is no Remove button to press at all.
    expect(doc.body.querySelectorAll('[data-remove-school]')).toHaveLength(0);
    rows.ensureRows(4);
    expect(doc.body.querySelectorAll('[data-remove-school]')).toHaveLength(3);
    for (const row of container(doc).children) {
      const buttons = row.querySelectorAll('[data-remove-school]');
      expect(buttons).toHaveLength(1);
      expect(buttons[0]?.tag).toBe('button');
      expect(buttons[0]?.getAttribute('type')).toBe('button');
      expect(buttons[0]?.textContent).toBe('Remove this school');
    }
    // Row 1's boxes are outside the container.
    expect(container(doc).contains(box(doc, NAME) as FakeEl)).toBe(false);
  });

  it('removeExtraRows leaves row 1 only, with its values, and calls onChange no times', () => {
    const { doc, rows, changes } = pageRows();
    rows.ensureRows(4);
    fill(doc, [
      ['Alder', '40'],
      ['Birch', '55'],
    ]);
    rows.removeExtraRows();
    expect(rows.rowCount()).toBe(1);
    expect(container(doc).children).toHaveLength(0);
    expect(valuesOf(doc, 1)).toEqual([['Alder', '40']]);
    expect(box(doc, 'small-school-name-2')).toBeNull();
    expect(addButton(doc).disabled).toBe(false);
    expect(changes()).toBe(0);
    rows.removeExtraRows();
    expect(rows.rowCount()).toBe(1);
  });

  it('does nothing on a page without the rows (a wizard page with no small-school step)', () => {
    const doc = new FakeDocument();
    const rows = mountSchoolRows(doc as unknown as RowsDocument, { ...MODEL_SCHOOL_ROWS, onChange: () => undefined });
    expect(rows.rowCount()).toBe(1);
    rows.ensureRows(5);
    rows.removeExtraRows();
    expect(rows.rowCount()).toBe(1);
  });
});

describe('a shared link with school rows', () => {
  /** The page tool's applyScenario loop: every SHARE_FIELDS id the scenario carries, skipping ids with no element. */
  function apply(doc: FakeDocument, scenario: Scenario): void {
    for (const { id } of SHARE_FIELDS) {
      const value = scenario[id];
      if (value === undefined) continue;
      const element = doc.getElementById(id);
      if (element) element.value = value;
    }
  }
  /** The page tool's readScenario loop. */
  function read(doc: FakeDocument): Scenario {
    const scenario: Scenario = {};
    for (const { id } of SHARE_FIELDS) {
      const element = doc.getElementById(id);
      if (element && element.value.trim() !== '') scenario[id] = element.value;
    }
    return scenario;
  }

  it('with school_3 only makes rows 1..3; row 2 stays blank and row 3 gets the school', () => {
    const { doc, rows } = pageRows();
    const scenario = decodeScenario('?school_3=Pine&enrollment_3=48');
    rows.ensureRows(rowsInScenario(scenario));
    apply(doc, scenario);
    expect(rows.rowCount()).toBe(3);
    expect(valuesOf(doc, 3)).toEqual([
      ['', ''],
      ['', ''],
      ['Pine', '48'],
    ]);
    expect(box(doc, 'small-school-name-4')).toBeNull();
    // Read back, the link carries the same school on the same row.
    expect(read(doc)).toEqual({ 'small-school-name-3': 'Pine', 'small-school-enrollment-3': '48' });
  });

  it('with row 1 only makes no row', () => {
    const { doc, rows } = pageRows();
    const scenario = decodeScenario('?school=Alder&enrollment=40');
    rows.ensureRows(rowsInScenario(scenario));
    apply(doc, scenario);
    expect(rows.rowCount()).toBe(1);
    expect(valuesOf(doc, 1)).toEqual([['Alder', '40']]);
  });

  it('skips a row with no element when applying or reading (no row made, nothing thrown)', () => {
    const { doc } = pageRows();
    const scenario = decodeScenario('?school=Alder&school_5=Elm');
    expect(() => apply(doc, scenario)).not.toThrow();
    expect(read(doc)).toEqual({ 'small-school-name': 'Alder' });
  });
});

describe('model-tool.ts wiring', () => {
  const body = (name: string): string => {
    const start = TOOL.indexOf(`function ${name}(`);
    expect(start, name).toBeGreaterThan(-1);
    return TOOL.slice(start, TOOL.indexOf('\n}\n', start));
  };

  it('mounts the rows with the page ids and recomputes on add and remove', () => {
    // Task 7: the call spans lines and also tells the suggestions which row a Remove took (onRemove).
    expect(TOOL).toMatch(
      /mountSchoolRows\(document, \{\s*\.\.\.MODEL_SCHOOL_ROWS,\s*onRemove: \(row\) => schoolSuggestions\.rowRemoved\(row\),\s*onChange: \(\) => recompute\(\),\s*\}\)/,
    );
  });

  it('makes the rows a shared link needs before applying the link', () => {
    const ensure = TOOL.indexOf('schoolRows.ensureRows(rowsInScenario(linkedScenario));');
    const apply = TOOL.indexOf('applyScenario(withoutDistrict(linkedScenario));');
    expect(ensure).toBeGreaterThan(-1);
    expect(apply).toBeGreaterThan(ensure);
    expect(TOOL.indexOf('const linkedScenario = decodeScenario(')).toBeLessThan(ensure);
  });

  it('reads and writes rows with the SHARE_FIELDS loops, skipping ids with no element', () => {
    const read = body('readScenario');
    expect(read).toContain('for (const { id } of SHARE_FIELDS)');
    expect(read).toContain("if (element && element.value.trim() !== '') scenario[id] = element.value;");
    const apply = body('applyScenario');
    expect(apply).toContain('for (const { id } of SHARE_FIELDS)');
    expect(apply).toContain('if (element) element.value = value;');
  });

  it('leaves the rows alone on a Start card (district reset and the wizard page do not remove them)', () => {
    const reset = TOOL.slice(TOOL.indexOf('const resetDistrict = ('), TOOL.indexOf('\n  };\n', TOOL.indexOf('const resetDistrict = (')));
    expect(reset).toContain('clearDistrictForm(document)');
    expect(reset).not.toContain('removeExtraRows');
    expect(reset).not.toContain('small-school');
    expect(WIZARD).not.toContain('removeExtraRows');
  });
});

describe('clearing a district leaves the school rows alone', () => {
  it('keeps every row’s name and enrollment, row 1 and the made rows', () => {
    const { doc, rows } = pageRows();
    rows.ensureRows(3);
    fill(doc, [
      ['Alder', '40'],
      ['Birch', '55'],
      ['Cedar', '90'],
    ]);
    // The reset's parts of the page, with a district loaded.
    const entity = doc.createElement('select');
    entity.setAttribute('id', 'load-entity');
    entity.value = 'burlington';
    doc.body.append(entity);
    const resetDoc = {
      getElementById: (id: string) => doc.getElementById(id),
      querySelectorAll: () => [],
    } as unknown as ResetDocument;
    expect(clearDistrictForm(resetDoc)).toBe(true);
    expect(entity.value).toBe('');
    expect(rows.rowCount()).toBe(3);
    expect(valuesOf(doc, 3)).toEqual([
      ['Alder', '40'],
      ['Birch', '55'],
      ['Cedar', '90'],
    ]);
  });
});
