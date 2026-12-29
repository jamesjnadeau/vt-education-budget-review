import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { describe, expect, it } from 'vitest';

import { decodeCombiner, encodeCombiner, type CombinerShareState } from './combiner-share.ts';
import {
  NO_DISTRICT_LABEL,
  combinerRowCount,
  fillAllSchoolIn,
  fillSchoolIn,
  keptSchoolIn,
  readExtraSchools,
  type SchoolInChoice,
} from './combiner-school-rows.ts';
import { COMBINER_SCHOOL_ROW_BOXES } from './combiner-steps.ts';
import { planCombiner, type CombinerData } from './combiner-view.ts';
import {
  COMBINER_ROW_BOXES,
  MODEL_ROW_BOXES,
  combinerRowLabel,
  moveRowEstimates,
  ownNameBoxFor,
  rowFieldOf,
  rowId,
  rowNumbers,
  rowsInScenario,
} from './small-school-rows.ts';
import { COMBINER_SCHOOL_ROWS, MODEL_SCHOOL_ROWS, mountSchoolRows, type RowsDocument } from './small-school-rows-dom.ts';
import { FakeDocument, madeRowBoxIds, parseHtml, rowsFieldset, type FakeEl } from './small-school-rows-dom.test-support.ts';

/**
 * The combiner's small-school rows (Phase 2, Task 5): the shared helpers given the combiner's ids, the
 * rows mounted on a fake document from the combiner page's own fieldset, the district list each row
 * has, and the page script's wiring (read as source text, as the other combiner page tests do).
 */
const HERE = dirname(fileURLToPath(import.meta.url));
const read = (...parts: string[]): string => readFileSync(join(HERE, ...parts), 'utf8');
const PAGE = read('..', 'components', 'CombinerWizardPage.astro');
const MODEL_PAGE = read('..', 'components', 'ModelWizardPage.astro');
const TOOL = read('combiner-tool.ts');

const NAME = 'combiner-school';
const ENROLLMENT = 'combiner-enrollment';
const DISTRICT = 'combiner-school-in';

/** The body of `function name(` in combiner-tool.ts, to the next line that closes a function at its indent. */
function body(name: string): string {
  const start = TOOL.indexOf(`function ${name}(`);
  expect(start, name).toBeGreaterThan(-1);
  const end = TOOL.indexOf('\n  }\n', start);
  return TOOL.slice(start, end);
}

describe('the shared row helpers, given the combiner’s boxes', () => {
  it('names the combiner’s row ids: row 1 bare, row n with -n', () => {
    expect(COMBINER_ROW_BOXES).toEqual({ name: NAME, enrollment: ENROLLMENT, district: DISTRICT });
    expect(MODEL_ROW_BOXES).toEqual({ name: 'small-school-name', enrollment: 'small-school-enrollment' });
  });

  it('ownNameBoxFor: the combiner’s enrollment box n reads name box n; /model’s ids are not the combiner’s', () => {
    expect(ownNameBoxFor('combiner-enrollment-3', COMBINER_ROW_BOXES)).toBe('combiner-school-3');
    expect(ownNameBoxFor('combiner-enrollment', COMBINER_ROW_BOXES)).toBe('combiner-school');
    expect(ownNameBoxFor('small-school-enrollment-3', COMBINER_ROW_BOXES)).toBeNull();
    expect(ownNameBoxFor('combiner-school-in-3', COMBINER_ROW_BOXES)).toBeNull();
    // /model's call, unchanged.
    expect(ownNameBoxFor('small-school-enrollment-3')).toBe('small-school-name-3');
    expect(ownNameBoxFor('combiner-enrollment-3')).toBeNull();
  });

  it('rowsInScenario: counts the combiner’s rows by any of their three boxes', () => {
    expect(rowsInScenario({ 'combiner-enrollment-3': '40' }, COMBINER_ROW_BOXES)).toBe(3);
    expect(rowsInScenario({ 'combiner-school-in-5': 'ud/x' }, COMBINER_ROW_BOXES)).toBe(5);
    expect(rowsInScenario({ 'small-school-name-4': 'Oak' }, COMBINER_ROW_BOXES)).toBe(0);
    // /model's call, unchanged.
    expect(rowsInScenario({ 'small-school-name-4': 'Oak' })).toBe(4);
    expect(rowsInScenario({ 'combiner-school-4': 'Oak' })).toBe(0);
  });

  it('moveRowEstimates: moves the marks on the combiner’s enrollment boxes, and nothing else', () => {
    const marks = new Map<string, string>([
      ['combiner-enrollment-2', 'two'],
      ['combiner-enrollment-3', 'three'],
      ['combiner-enrollment-4', 'four'],
      ['small-school-enrollment-4', 'model'],
      ['combiner-density', 'density'],
    ]);
    moveRowEstimates(marks, 3, COMBINER_ROW_BOXES);
    expect(Object.fromEntries(marks)).toEqual({
      'combiner-enrollment-2': 'two',
      'combiner-enrollment-3': 'four',
      'small-school-enrollment-4': 'model',
      'combiner-density': 'density',
    });
  });

  it('rowFieldOf: knows the combiner’s three boxes, and /model’s call knows only its two', () => {
    expect(rowFieldOf('combiner-school', COMBINER_ROW_BOXES)).toEqual({ row: 1, field: 'name' });
    expect(rowFieldOf('combiner-enrollment-4', COMBINER_ROW_BOXES)).toEqual({ row: 4, field: 'enrollment' });
    expect(rowFieldOf('combiner-school-in-2', COMBINER_ROW_BOXES)).toEqual({ row: 2, field: 'district' });
    expect(rowFieldOf('combiner-school-in', COMBINER_ROW_BOXES)).toEqual({ row: 1, field: 'district' });
    expect(rowFieldOf('small-school-name', COMBINER_ROW_BOXES)).toBeNull();
    expect(rowFieldOf('combiner-school-in-2')).toBeNull();
    expect(rowFieldOf('small-school-enrollment-2')).toEqual({ row: 2, field: 'enrollment' });
  });

  it('combinerRowLabel: three plain labels for rows 2..10; row 1 and row 11 throw', () => {
    expect(combinerRowLabel(2)).toEqual({
      name: 'Small school 2: name',
      enrollment: 'Small school 2: average enrollment over two years',
      district: 'Small school 2: in which district',
    });
    expect(combinerRowLabel(10).district).toBe('Small school 10: in which district');
    expect(() => combinerRowLabel(1)).toThrow(RangeError);
    expect(() => combinerRowLabel(11)).toThrow(RangeError);
  });
});

describe('the combiner page’s small-school fieldset (source)', () => {
  const fieldset = rowsFieldset(PAGE, COMBINER_SCHOOL_ROWS) ?? '';

  it('holds the rows’ container, the add button, the cap note and the row template once each, inside the school group', () => {
    expect(fieldset).toContain('id="combiner-school-group"');
    for (const id of ['combiner-school-rows', 'combiner-school-add', 'combiner-school-cap-note', 'combiner-school-row-template']) {
      expect(PAGE.split(`id="${id}"`), id).toHaveLength(2);
      expect(fieldset, id).toContain(`id="${id}"`);
    }
    expect(fieldset).toMatch(/<div id="combiner-school-rows" class="small-school-rows"><\/div>/);
    expect(fieldset).toMatch(/<button type="button" id="combiner-school-add" class="small-school-add">Add another small school<\/button>/);
    // A status, silent while hidden; the add button points at it only at the cap (the script sets that).
    expect(fieldset).toMatch(/<p id="combiner-school-cap-note" class="field-help" role="status" hidden><\/p>/);
    expect(fieldset).not.toMatch(/<button[^>]*id="combiner-school-add"[^>]*aria-describedby/);
  });

  it('has a row template with a name box, an enrollment box, a district list and a Remove button, and no ids', () => {
    const template = /<template id="combiner-school-row-template">([\s\S]*?)<\/template>/.exec(fieldset)?.[1] ?? '';
    expect(template).toMatch(/<label data-row-label="name"><\/label>\s*<input data-row-field="name" type="text" \/>/);
    expect(template).toMatch(/<label data-row-label="enrollment"><\/label>\s*<input data-row-field="enrollment" type="number" min="0" step="any" \/>/);
    expect(template).toMatch(/<label data-row-label="district"><\/label>\s*<select data-row-field="district"><\/select>/);
    expect(template).toMatch(/<button type="button" class="small-school-remove" data-remove-school>Remove this school<\/button>/);
    expect(template).not.toMatch(/\sid=/);
    expect(template).not.toMatch(/\sfor=/);
  });

  it('keeps row 1 as it was, under the new heading and help', () => {
    expect(fieldset).toContain('<legend>Small schools (optional)</legend>');
    expect(fieldset).toContain('<label for="combiner-school">School name</label>');
    expect(fieldset).toContain('<input id="combiner-school" type="text" />');
    expect(fieldset).toContain('<label for="combiner-enrollment">Average enrollment over two years, a number of students</label>');
    expect(fieldset).toContain('<select id="combiner-school-in"></select>');
    const help = /<legend>Small schools \(optional\)<\/legend>\s*<p class="field-help">([\s\S]*?)<\/p>/.exec(fieldset)?.[1]?.replace(/\s+/g, ' ').trim();
    expect(help).toBe(
      'A very small school can add to the student count. Leave these blank if no school is small. Add each very small school. For each one, say which district it is in.',
    );
  });

  it('makes exactly rows 2..10’s three boxes from the template (the step boxes the markup leaves out)', () => {
    const made = madeRowBoxIds(PAGE, COMBINER_SCHOOL_ROWS);
    expect(made).toEqual(rowNumbers().slice(1).flatMap((n) => [rowId(NAME, n), rowId(ENROLLMENT, n), rowId(DISTRICT, n)]));
    expect(made).toEqual(COMBINER_SCHOOL_ROW_BOXES.slice(3));
    for (const id of made) expect(PAGE, id).not.toContain(`id="${id}"`);
  });
});

/** The combiner's fieldset on a fake document, inside the form, with the rows mounted as the page script mounts them. */
function combinerRows(onRowMade?: (row: number) => void) {
  const doc = new FakeDocument();
  doc.body.append(...parseHtml(doc, `<form id="combiner-form">${rowsFieldset(PAGE, COMBINER_SCHOOL_ROWS) ?? ''}</form>`));
  const events: string[] = [];
  const rows = mountSchoolRows(doc as unknown as RowsDocument, {
    ...COMBINER_SCHOOL_ROWS,
    onRowMade: (row) => {
      events.push(`made ${row}`);
      onRowMade?.(row);
    },
    onRemove: (row) => events.push(`removed ${row}`),
    onChange: () => events.push('change'),
  });
  const box = (base: string, row: number): FakeEl | null => doc.getElementById(rowId(base, row));
  const values = (): string[][] =>
    Array.from({ length: rows.rowCount() }, (_, i) => [NAME, ENROLLMENT, DISTRICT].map((base) => box(base, i + 1)?.value ?? '?'));
  return { doc, rows, events, box, values };
}

describe('mountSchoolRows with the combiner’s ids', () => {
  it('makes rows with three boxes each: ids, label for and words, as a named group', () => {
    const { doc, rows } = combinerRows();
    rows.ensureRows(3);
    expect(rows.rowCount()).toBe(3);
    for (const n of [2, 3]) {
      const row = (doc.getElementById('combiner-school-rows') as FakeEl).children[n - 2] as FakeEl;
      expect(row.getAttribute('aria-label')).toBe(`Small school ${n}`);
      expect(row.getAttribute('role')).toBe('group');
      const labels = combinerRowLabel(n);
      for (const [field, base] of [['name', NAME], ['enrollment', ENROLLMENT], ['district', DISTRICT]] as const) {
        expect(row.querySelector(`[data-row-field="${field}"]`)?.id, `${field} ${n}`).toBe(rowId(base, n));
        const label = row.querySelector(`[data-row-label="${field}"]`);
        expect(label?.getAttribute('for'), `${field} ${n}`).toBe(rowId(base, n));
        expect(label?.textContent, `${field} ${n}`).toBe(labels[field]);
      }
      expect(row.querySelector('select')?.id).toBe(rowId(DISTRICT, n));
    }
  });

  it('tells the page each row it makes, by ensureRows and by Add, before the change', () => {
    const made: number[] = [];
    const page = combinerRows((row) => made.push(row));
    page.rows.ensureRows(3);
    expect(made).toEqual([2, 3]);
    (page.doc.getElementById('combiner-school-add') as FakeEl).click();
    expect(made).toEqual([2, 3, 4]);
    expect(page.events.slice(-2)).toEqual(['made 4', 'change']);
  });

  it('Remove on row 2 of 3 moves row 3’s name, enrollment and district up, and drops the last row', () => {
    const page = combinerRows();
    page.rows.ensureRows(3);
    const set = (row: number, v: [string, string, string]): void => {
      [NAME, ENROLLMENT, DISTRICT].forEach((base, i) => ((page.box(base, row) as FakeEl).value = v[i] as string));
    };
    set(1, ['Hill', '40', 'ud/a']);
    set(2, ['Oak', '30', 'ud/b']);
    set(3, ['Pine', '20', 'ud/a']);
    const remove = (page.doc.getElementById('combiner-school-rows') as FakeEl).children[0]?.querySelector('[data-remove-school]');
    remove?.click();
    expect(page.values()).toEqual([
      ['Hill', '40', 'ud/a'],
      ['Pine', '20', 'ud/a'],
    ]);
    expect(page.box(DISTRICT, 3)).toBeNull();
    expect(page.events.slice(-2)).toEqual(['removed 2', 'change']);
  });

  it('leaves /model’s rows as they were: two boxes, /model’s labels, no district list', () => {
    const doc = new FakeDocument();
    doc.body.append(...parseHtml(doc, rowsFieldset(MODEL_PAGE) ?? ''));
    const rows = mountSchoolRows(doc as unknown as RowsDocument, { ...MODEL_SCHOOL_ROWS, onChange: () => undefined });
    rows.ensureRows(2);
    const row = (doc.getElementById('small-school-rows') as FakeEl).children[0] as FakeEl;
    expect(row.querySelectorAll('input').map((el) => el.id)).toEqual(['small-school-name-2', 'small-school-enrollment-2']);
    expect(row.querySelector('select')).toBeNull();
    expect(row.querySelector('[data-row-label="name"]')?.textContent).toBe('Small school 2 name (optional)');
  });
});

describe('each row’s district list', () => {
  const A: SchoolInChoice = { value: 'ud/a', label: 'Alpha' };
  const B: SchoolInChoice = { value: 'ud/b', label: 'Beta' };
  const C: SchoolInChoice = { value: 'ud/c', label: 'Gamma' };

  it('keptSchoolIn keeps a value still among the choices, and drops any other', () => {
    expect(keptSchoolIn('ud/b', [A, B])).toBe('ud/b');
    expect(keptSchoolIn('ud/b', [A, C])).toBe('');
    expect(keptSchoolIn('', [A, B])).toBe('');
  });

  it('fillSchoolIn: "Pick a district", then each choice, by name', () => {
    const { doc, box } = combinerRows();
    const select = box(DISTRICT, 1) as FakeEl;
    fillSchoolIn(doc as unknown as RowsDocument, select as unknown as HTMLSelectElement, [A, B]);
    expect(select.children.map((o) => [o.getAttribute('value'), o.textContent])).toEqual([
      ['', NO_DISTRICT_LABEL],
      ['ud/a', 'Alpha'],
      ['ud/b', 'Beta'],
    ]);
    expect(NO_DISTRICT_LABEL).toBe('Pick a district');
    // Filling again does not add a second set.
    fillSchoolIn(doc as unknown as RowsDocument, select as unknown as HTMLSelectElement, [A, B]);
    expect(select.children).toHaveLength(3);
    // A missing list is no error.
    expect(() => fillSchoolIn(doc as unknown as RowsDocument, null, [A])).not.toThrow();
  });

  it('fillAllSchoolIn fills every row’s list, keeps each picked district, and clears a row whose district is no longer picked (Review Focus 2)', () => {
    const { doc, rows, box } = combinerRows();
    rows.ensureRows(3);
    fillAllSchoolIn(doc as unknown as RowsDocument, rows.rowCount(), [A, B]);
    (box(DISTRICT, 1) as FakeEl).value = 'ud/a';
    (box(DISTRICT, 2) as FakeEl).value = 'ud/b';
    (box(NAME, 2) as FakeEl).value = 'Oak';
    // Beta is taken out of the picks; Gamma is added.
    fillAllSchoolIn(doc as unknown as RowsDocument, rows.rowCount(), [A, C]);
    for (const n of [1, 2, 3]) {
      expect((box(DISTRICT, n) as FakeEl).children.map((o) => o.getAttribute('value')), `row ${n}`).toEqual(['', 'ud/a', 'ud/c']);
    }
    expect([1, 2, 3].map((n) => (box(DISTRICT, n) as FakeEl).value)).toEqual(['ud/a', '', '']);
    // The plan then asks row 2 for its district, at its list.
    const extra = readExtraSchools((id) => doc.getElementById(id)?.value ?? '', rows.rowCount());
    expect(extra).toEqual([{ row: 2, school: 'Oak', enrollment: '', schoolIn: '' }]);
    const plan = planCombiner(state({ districts: ['ud/a', 'ud/c'], extraSchools: extra }), PLAN_DATA);
    expect(plan).toEqual({ kind: 'input', message: 'Fix these boxes first:', items: [{ box: 'combiner-school-in-2', text: 'Pick which district small school 2 is in.' }] });
  });
});

/** Just enough combiner data for planCombiner to reach the school rows: three districts the State publishes enough for, none with AOE's weights. */
const PLAN_DATA = {
  fiscal_year: 2026,
  districts: Object.fromEntries(
    ['ud/a', 'ud/b', 'ud/c'].map((entity) => [
      entity,
      { entity, label: entity, su: null, towns: [], adm_years: [], spending: 1, state_placed_fte: 0, poverty_185_fpl: 0, english_learners: 0, act84_decrease: 0, blockers: [] },
    ]),
  ),
  towns: {},
  sus: {},
  groupings: [],
} as unknown as CombinerData;

function state(over: Partial<CombinerShareState> = {}): CombinerShareState {
  return {
    year: 2026,
    districts: ['ud/a', 'ud/b'],
    factor: '1',
    act84: '0',
    density: '',
    statePlaced: '',
    poverty: '',
    el: '',
    school: '',
    enrollment: '',
    schoolIn: '',
    avg: '13497',
    povertyEstimate: false,
    elEstimate: false,
    ...over,
  };
}

describe('the rows and the share state', () => {
  it('readExtraSchools: rows 2.. with any text, as typed, in row order; blank rows and row 1 left out', () => {
    const boxes: Record<string, string> = {
      'combiner-school': 'Hill',
      'combiner-school-2': 'Oak',
      'combiner-enrollment-2': ' 30 ',
      'combiner-school-in-2': 'ud/a',
      'combiner-enrollment-4': '12',
      'combiner-school-in-5': 'ud/b',
    };
    expect(readExtraSchools((id) => boxes[id] ?? '', 5)).toEqual([
      { row: 2, school: 'Oak', enrollment: ' 30 ', schoolIn: 'ud/a' },
      { row: 4, school: '', enrollment: '12', schoolIn: '' },
      { row: 5, school: '', enrollment: '', schoolIn: 'ud/b' },
    ]);
    // Rows past the count on the page are not read.
    expect(readExtraSchools((id) => boxes[id] ?? '', 3)).toEqual([{ row: 2, school: 'Oak', enrollment: ' 30 ', schoolIn: 'ud/a' }]);
    expect(readExtraSchools(() => '', 1)).toEqual([]);
  });

  it('combinerRowCount: 1 for a link from before the rows, else the highest row it carries', () => {
    const known = new Set(['ud/a', 'ud/b']);
    expect(combinerRowCount(decodeCombiner('y=2026&d=ud/a,ud/b&school=Hill&enrollment=40&school_in=ud/a', known).state)).toBe(1);
    expect(combinerRowCount(decodeCombiner('y=2026&d=ud/a,ud/b&school_3=Pine', known).state)).toBe(3);
    expect(combinerRowCount(decodeCombiner('y=2026&d=ud/a,ud/b&enrollment_2=5&school_in_7=ud/b', known).state)).toBe(7);
  });

  it('a page read back through readExtraSchools encodes to the same link it opened from', () => {
    const known = new Set(['ud/a', 'ud/b']);
    const link = 'y=2026&d=ud%2Fa%2Cud%2Fb&factor=1&school=Hill&school_in=ud%2Fa&school_2=Oak&enrollment_2=30&school_in_2=ud%2Fb&school_3=Pine';
    const opened = decodeCombiner(link, known).state;
    const page = combinerRows();
    page.rows.ensureRows(combinerRowCount(opened));
    for (const r of opened.extraSchools ?? []) {
      (page.box(NAME, r.row) as FakeEl).value = r.school;
      (page.box(ENROLLMENT, r.row) as FakeEl).value = r.enrollment;
      (page.box(DISTRICT, r.row) as FakeEl).value = r.schoolIn;
    }
    const extra = readExtraSchools((id) => page.doc.getElementById(id)?.value ?? '', page.rows.rowCount());
    expect(encodeCombiner({ ...opened, extraSchools: extra })).toBe(link);
  });
});

describe('combiner-tool.ts wiring (source)', () => {
  it('mounts the rows with the combiner’s ids, fills a new row’s district list, and reruns on Add and Remove', () => {
    expect(TOOL).toMatch(/import \{[^}]*\bCOMBINER_SCHOOL_ROWS\b[^}]*\bmountSchoolRows\b[^}]*\} from '\.\/small-school-rows-dom\.ts';/);
    const mount = TOOL.slice(TOOL.indexOf('const schoolRows = mountSchoolRows(document, {'));
    expect(mount.length).toBeLessThan(TOOL.length);
    const call = mount.slice(0, mount.indexOf('});') + 3);
    expect(call).toContain('...COMBINER_SCHOOL_ROWS,');
    expect(call).toContain('onRowMade: (row) => fillSchoolIn(document, byId<HTMLSelectElement>(rowId(COMBINER_ROW_BOXES.district, row)), schoolInChoices()),');
    expect(call).toContain('onChange: () => update(),');
  });

  it('renderSchoolIn fills every row’s district list from the ready picks', () => {
    expect(body('renderSchoolIn')).toContain('fillAllSchoolIn(document, schoolRows.rowCount(), schoolInChoices());');
    expect(TOOL).toContain('const schoolInChoices = (): SchoolInChoice[] => readyNow().map((slug) => ({ value: slug, label: nameOf(slug, data) }));');
  });

  it('readState carries rows 2..10 only when some row has text', () => {
    const read = body('readState');
    expect(read).toContain('const extraSchools = readExtraSchools((id) => byId<HTMLInputElement>(id)?.value ?? \'\', schoolRows.rowCount());');
    expect(read).toContain('if (extraSchools.length > 0) state.extraSchools = extraSchools;');
  });

  it('applyState makes the rows first, then fills the boxes, then each row’s district once its list is drawn', () => {
    const apply = body('applyState');
    const at = (text: string): number => {
      const i = apply.indexOf(text);
      expect(i, text).toBeGreaterThan(-1);
      return i;
    };
    const ensure = at('schoolRows.ensureRows(combinerRowCount(state));');
    expect(ensure).toBeLessThan(at('for (const [key, id] of TEXT_INPUTS) {'));
    const draw = at('renderSchoolIn();');
    expect(ensure).toBeLessThan(draw);
    const rows = at('for (const r of state.extraSchools ?? []) {');
    expect(rows).toBeGreaterThan(draw);
    expect(apply).toContain('if (r.schoolIn !== \'\' && picked.includes(r.schoolIn)) set(COMBINER_ROW_BOXES.district, r.schoolIn);');
  });
});

describe('the combiner’s own small-school stylesheet', () => {
  const style = (file: string): string => read('..', 'styles', file);
  it('is imported by the combiner page only; /model’s pages and the shared sheets never name it', () => {
    expect(PAGE).toContain("import '../styles/combiner-small-schools.css';");
    expect(style('combiner-small-schools.css')).toMatch(/\.small-school-row\b/);
    expect(MODEL_PAGE).not.toContain('combiner-small-schools');
    for (const file of ['wizard.css', 'model-small-schools.css', 'foundation-card.css', 'combiner.css']) {
      expect(style(file), file).not.toContain('combiner-small-schools');
    }
    expect(PAGE).not.toContain('model-small-schools');
  });
});
