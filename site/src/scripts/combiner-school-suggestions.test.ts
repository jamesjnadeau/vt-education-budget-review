import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { describe, expect, it } from 'vitest';
import type { InputEstimate } from '@vt-budget/model';

import { combinerLinkFields, decodeCombiner, encodeCombiner, linkFigureNote, type CombinerShareState } from './combiner-share.ts';
import { SCHOOL_LIST_HELP, fillSchoolIn, picksKey, schoolEstimateRows, type SchoolInChoice } from './combiner-school-rows.ts';
import {
  CAP_IN_USE_NOTE,
  COMBINER_SUGGESTIONS_HEADING,
  combinerHelpLines,
  helpLines,
  nextFreeRow,
  suggestSchools,
  suggestSchoolsForPicks,
  suggestionLine,
  suggestionNote,
  type PickedSchool,
  type PicksSchoolsData,
  type SchoolYears,
} from './district-schools.ts';
import { COMBINER_SCHOOL_SUGGESTIONS, mountSuggestions, type SchoolSuggestions } from './district-schools-dom.ts';
import { COMBINER_ROW_BOXES, rowId } from './small-school-rows.ts';
import { COMBINER_SCHOOL_ROWS, mountSchoolRows, type RowsDocument } from './small-school-rows-dom.ts';
import { FakeDocument, parseHtml, rowsFieldset, type FakeEl } from './small-school-rows-dom.test-support.ts';

/**
 * Suggested small schools on /combiner (Phase 2, Task 6): the picks' schools (`suggestSchoolsForPicks`),
 * the block drawn by the shared `mountSuggestions` with the combiner's ids (a tick also fills the row's
 * district list), the estimate mark a share link carries (`school_est`), and the page script's wiring.
 */
const HERE = dirname(fileURLToPath(import.meta.url));
const read = (...parts: string[]): string => readFileSync(join(HERE, ...parts), 'utf8');
const PAGE = read('..', 'components', 'CombinerWizardPage.astro');
const TOOL = read('combiner-tool.ts');

const NAME = COMBINER_ROW_BOXES.name;
const ENROLLMENT = COMBINER_ROW_BOXES.enrollment;
const DISTRICT = COMBINER_ROW_BOXES.district;
const YEARS: SchoolYears = [2025, 2026];

describe('suggestSchoolsForPicks', () => {
  const data: PicksSchoolsData = {
    districts: {
      'ud/a': { schools: [{ name: 'Oak School', average_enrollment: 40 }, { name: 'Big School', average_enrollment: 300 }, { name: 'Pine School', average_enrollment: null }] },
      'ud/b': { schools: [{ name: 'Elm School', average_enrollment: 249.9 }, { name: 'Ash School', average_enrollment: 250 }] },
      // AOE's long-term counts and weights: the engine passes none of this pick's schools, so none is offered.
      'ud/p': { schools: [{ name: 'Published School', average_enrollment: 20 }], aoe_weights: { ltwadm: 1 }, adm_long_term: { total: 1 } },
      // AOE's weights without its long-term counts are not taken as published (toMember), so its schools still count.
      'ud/w': { schools: [{ name: 'Weights Only School', average_enrollment: 20 }], aoe_weights: { ltwadm: 1 } },
      'ud/none': {},
    },
  };

  it('gives each pick’s schools under 250 (or with no figure), with the pick’s slug, pick by pick in pick order', () => {
    expect(suggestSchoolsForPicks(['ud/b', 'ud/a'], data)).toEqual([
      { name: 'Elm School', enrollment: 249.9, district: 'ud/b' },
      { name: 'Oak School', enrollment: 40, district: 'ud/a' },
      { name: 'Pine School', enrollment: null, district: 'ud/a' },
    ]);
  });

  it('drops schools of 250 or more (Big School 300, Ash School 250)', () => {
    const names = suggestSchoolsForPicks(['ud/a', 'ud/b'], data).map((s) => s.name);
    expect(names).not.toContain('Big School');
    expect(names).not.toContain('Ash School');
  });

  it('gives none for a pick with AOE’s published weights, a pick with no schools, or one the data lacks', () => {
    expect(suggestSchoolsForPicks(['ud/p', 'ud/none', 'ud/missing'], data)).toEqual([]);
    expect(suggestSchoolsForPicks(['ud/w'], data)).toEqual([{ name: 'Weights Only School', enrollment: 20, district: 'ud/w' }]);
    expect(suggestSchoolsForPicks([], data)).toEqual([]);
  });

  it('on the built data: a district with AOE’s weights gives none, though suggestSchools lists its schools', () => {
    const built = JSON.parse(read('..', 'generated', 'combiner.json')) as PicksSchoolsData;
    const slug = 'ud/addison-central-55';
    expect(built.districts[slug]?.aoe_weights).toBeTruthy();
    expect(built.districts[slug]?.adm_long_term).toBeTruthy();
    expect(suggestSchools(slug, built).length).toBe(4);
    expect(suggestSchoolsForPicks([slug], built)).toEqual([]);
  });
});

describe('the combiner’s words for the block', () => {
  it('heading, help and the density line (from the ceiling it is given), with curly apostrophes', () => {
    expect(COMBINER_SUGGESTIONS_HEADING).toBe('Schools we found in the districts you picked');
    expect(combinerHelpLines(null, 55)).toEqual([
      'These are small public schools the State lists for the districts you picked. The numbers are the State’s own. Tick a school to add it, with its district. Then check the number and change it if you know better.',
    ]);
    expect(combinerHelpLines(60, 55)[1]).toBe(helpLines(60, 55)[1]);
    expect(combinerHelpLines(60, 55)[1]).toBe('These schools only count where 55 or fewer people live in each square mile.');
    expect(combinerHelpLines(55, 55)).toHaveLength(1);
    expect(combinerHelpLines(60, null)).toHaveLength(1);
  });

  it('the reference list says its numbers are the State’s own, for another test, and that the weight here uses two years', () => {
    expect(SCHOOL_LIST_HELP).toBe(
      'This list shows every public school in the districts you picked, with the State’s own counts. ' +
        'The weight here uses each school’s average enrollment over two years. ' +
        'The “per grade” numbers are for a different State test. ' +
        'Only a school you tick above is filled in. This list does not say that a school qualifies for anything.',
    );
    expect(SCHOOL_LIST_HELP).not.toContain('grant test');
    for (const text of [SCHOOL_LIST_HELP, COMBINER_SUGGESTIONS_HEADING, ...combinerHelpLines(60, 55)]) expect(text).not.toContain("'");
  });
});

describe('picksKey and schoolEstimateRows', () => {
  it('picksKey: the same picks in any order are one set; none is null', () => {
    expect(picksKey(['ud/b', 'ud/a'])).toBe(picksKey(['ud/a', 'ud/b']));
    expect(picksKey(['ud/a', 'ud/b'])).not.toBe(picksKey(['ud/a', 'ud/b', 'ud/c']));
    expect(picksKey([])).toBeNull();
  });

  it('schoolEstimateRows: rows whose enrollment box is marked and still holds a number, in row order', () => {
    const marks = new Map<string, unknown>([
      [rowId(ENROLLMENT, 3), {}],
      [ENROLLMENT, {}],
      [rowId(ENROLLMENT, 2), {}],
      ['combiner-poverty', {}],
      [rowId(ENROLLMENT, 5), {}],
    ]);
    const boxes: Record<string, string> = { [ENROLLMENT]: '86.5', [rowId(ENROLLMENT, 2)]: '  ', [rowId(ENROLLMENT, 3)]: '45', [rowId(ENROLLMENT, 5)]: '9' };
    expect(schoolEstimateRows(marks, (id) => boxes[id] ?? '', 4)).toEqual([1, 3]);
    expect(schoolEstimateRows(new Map(), (id) => boxes[id] ?? '', 4)).toEqual([]);
  });
});

describe('the share link: school_est', () => {
  const known = new Set(['ud/a', 'ud/b']);
  const base = (over: Partial<CombinerShareState> = {}): CombinerShareState => ({
    year: 2026,
    districts: ['ud/a', 'ud/b'],
    factor: '',
    act84: '',
    density: '',
    statePlaced: '',
    poverty: '',
    el: '',
    school: 'Oak School',
    enrollment: '86.5',
    schoolIn: 'ud/a',
    avg: '',
    povertyEstimate: false,
    elEstimate: false,
    ...over,
  });

  it('writes the marked rows with a number, in row order, after the other estimate flags', () => {
    const query = encodeCombiner(
      base({
        el: '3',
        elEstimate: true,
        extraSchools: [
          { row: 2, school: 'Elm School', enrollment: '', schoolIn: 'ud/b' },
          { row: 3, school: 'Pine School', enrollment: '45', schoolIn: 'ud/a' },
        ],
        schoolEstimates: [3, 2, 1],
      }),
    );
    expect(query).toBe(
      'y=2026&d=ud%2Fa%2Cud%2Fb&school=Oak+School&enrollment=86.5&school_in=ud%2Fa&school_2=Elm+School&school_in_2=ud%2Fb&school_3=Pine+School&enrollment_3=45&school_in_3=ud%2Fa&el_est=1&school_est=1%2C3',
    );
    // No marked row with a number: no param.
    expect(encodeCombiner(base({ enrollment: '', schoolEstimates: [1] }))).not.toContain('school_est');
    expect(encodeCombiner(base())).not.toContain('school_est');
  });

  it('reads it back as whole rows 1..10, once each, in order; an older link has no key at all', () => {
    expect(decodeCombiner('y=2026&d=ud/a,ud/b&school_est=3,1,1,x,11,0,2.5', known).state.schoolEstimates).toEqual([1, 3]);
    const old = decodeCombiner('y=2026&d=ud/a,ud/b&school=Oak&enrollment=80&school_in=ud/a', known).state;
    expect('schoolEstimates' in old).toBe(false);
    expect('schoolEstimates' in decodeCombiner('y=2026&school_est=x', known).state).toBe(false);
    expect(combinerLinkFields('?y=2026&school_est=1')).toEqual(['y', 'school_est']);
  });

  it('the link note says a marked enrollment came from the State’s counts, as an estimate, row by row', () => {
    const note = linkFigureNote(
      base({ extraSchools: [{ row: 2, school: 'Elm School', enrollment: '45', schoolIn: 'ud/b' }], schoolEstimates: [1, 2] }),
      null,
    );
    expect(note?.items).toEqual([
      'A small school’s average enrollment: 86.5, filled from the State’s October 1 counts as an estimate.',
      'A small school: Oak School.',
      'Small school 2: Elm School.',
      'Small school 2’s average enrollment: 45, filled from the State’s October 1 counts as an estimate.',
    ]);
    // Unmarked, the lines are as before.
    expect(linkFigureNote(base(), null)?.items).toEqual(['A small school’s average enrollment: 86.5.', 'A small school: Oak School.']);
  });
});

// ---------------------------------------------------------------------------
// The block on a fake combiner page
// ---------------------------------------------------------------------------

const A: SchoolInChoice = { value: 'ud/a', label: 'Alpha District' };
const B: SchoolInChoice = { value: 'ud/b', label: 'Beta District' };
const OAK: PickedSchool = { name: 'Oak School', enrollment: 86.5, district: 'ud/a' };
const PINE: PickedSchool = { name: 'Pine School', enrollment: null, district: 'ud/a' };
const ELM: PickedSchool = { name: 'Elm School', enrollment: 45, district: 'ud/b' };
const KEY = 'ud/a,ud/b';

/**
 * The combiner's school fieldset on a fake document, inside the form, wired as combiner-tool.ts wires it:
 * rows with each new row's district list filled, Remove telling the suggestions which row went, the
 * form's `input` listener handing its target to boxTyped and then running `update` (which redraws the
 * block for the same picks, as the page's update() does on every input). A change of picks keeps a
 * tick-filled row whose district is still picked, as combiner-tool.ts passes `keepsOwnedRow`; `modelRule`
 * leaves that out, so the block takes /model's rule (a new draw clears every tick-filled row).
 */
function page(opts: { density?: number | null; modelRule?: boolean } = {}) {
  const fieldset = rowsFieldset(PAGE, COMBINER_SCHOOL_ROWS);
  expect(fieldset, 'the combiner page has the rows’ fieldset').not.toBeNull();
  const doc = new FakeDocument();
  doc.body.append(...parseHtml(doc, `<form id="combiner-form">${fieldset ?? ''}</form>`));
  const form = doc.getElementById('combiner-form') as FakeEl;
  const estimates = new Map<string, InputEstimate>();
  const fieldSets: string[] = [];
  const state = { runs: 0, changes: 0, density: opts.density ?? null, key: KEY as string | null, schools: [OAK, PINE, ELM] as PickedSchool[] };
  const choices = [A, B];
  let suggestions: SchoolSuggestions | null = null;
  let drawing = false;
  const select = (row: number): FakeEl | null => doc.getElementById(rowId(DISTRICT, row));
  const rows = mountSchoolRows(doc as unknown as RowsDocument, {
    ...COMBINER_SCHOOL_ROWS,
    onRowMade: (row) => fillSchoolIn(doc as unknown as RowsDocument, select(row) as unknown as HTMLSelectElement, choices),
    onRemove: (row) => suggestions?.rowRemoved(row),
    onChange: () => update(),
  });
  // As combiner-tool.ts's update(): redraws the block for the picks, with the block's own onChange held back meanwhile.
  function update(): void {
    state.runs++;
    drawing = true;
    try {
      suggestions?.show(state.key, state.key === null ? [] : state.schools, YEARS);
    } finally {
      drawing = false;
    }
  }
  const names: Record<string, string> = { 'ud/a': 'Alpha District', 'ud/b': 'Beta District' };
  suggestions = mountSuggestions(doc as unknown as RowsDocument, {
    ...COMBINER_SCHOOL_SUGGESTIONS,
    rows,
    estimates,
    density: () => state.density,
    ceiling: () => 55,
    onChange: () => {
      state.changes++;
      if (!drawing) update();
    },
    onFieldSet: (id) => fieldSets.push(id),
    groupOf: (school) => names[school.district ?? ''] ?? '',
    ...(opts.modelRule ? {} : { keepsOwnedRow: (school: { district?: string }) => (state.key ?? '').split(',').includes(school.district ?? '-') }),
  });
  for (const row of [1]) fillSchoolIn(doc as unknown as RowsDocument, select(row) as unknown as HTMLSelectElement, choices);
  form.addEventListener('input', (event) => suggestions?.boxTyped(event.target as unknown as EventTarget));
  form.addEventListener('input', () => update());
  const block = doc.getElementById(COMBINER_SCHOOL_SUGGESTIONS.container) as FakeEl;
  const checks = (): FakeEl[] => block.querySelectorAll('input');
  const check = (i: number): FakeEl => checks()[i] as FakeEl;
  const box = (base: string, row: number): FakeEl | null => doc.getElementById(rowId(base, row));
  const values = (): string[][] =>
    Array.from({ length: rows.rowCount() }, (_, i) => [NAME, ENROLLMENT, DISTRICT].map((base) => box(base, i + 1)?.value ?? '?'));
  const type = (base: string, row: number, value: string): void => {
    const el = box(base, row) as FakeEl;
    el.value = value;
    el.dispatch('input');
  };
  const removeRow = (row: number): void => {
    (doc.getElementById(COMBINER_SCHOOL_ROWS.container) as FakeEl).children[row - 2]?.querySelector('[data-remove-school]')?.click();
  };
  const capNote = (): FakeEl => block.querySelector('[data-suggestions-cap]') as FakeEl;
  return { doc, rows, estimates, fieldSets, state, suggestions, update, block, checks, check, box, values, type, removeRow, capNote, select };
}
type Page = ReturnType<typeof page>;
const texts = (p: Page, selector: string): string[] => p.block.querySelectorAll(selector).map((el) => el.textContent.trim());
const ticked = (p: Page): boolean[] => p.checks().map((c) => c.checked);

describe('the combiner’s suggestions block', () => {
  it('sits in the school group, after the add button, before the row template, hidden and empty', () => {
    const fieldset = rowsFieldset(PAGE, COMBINER_SCHOOL_ROWS) ?? '';
    expect(fieldset).toMatch(/<div id="combiner-school-suggestions" class="small-school-suggestions" hidden><\/div>/);
    const at = (s: string): number => fieldset.indexOf(s);
    expect(at('id="combiner-school-suggestions"')).toBeGreaterThan(at('id="combiner-school-cap-note"'));
    expect(at('id="combiner-school-suggestions"')).toBeLessThan(at('id="combiner-school-row-template"'));
    expect(PAGE.split('id="combiner-school-suggestions"')).toHaveLength(2);
    const p = page();
    expect(p.block.hidden).toBe(true);
    expect(p.block.children).toHaveLength(0);
  });

  it('draws the heading, the count, the help, and each district’s schools under its name, unticked', () => {
    const p = page({ density: 60 });
    p.update();
    expect(p.block.hidden).toBe(false);
    expect(texts(p, '[data-suggestions-heading]')).toEqual(['Schools we found in the districts you picked']);
    expect(p.block.querySelector('[data-suggestions-heading]')?.getAttribute('id')).toBe('combiner-school-suggestions-heading');
    expect(texts(p, '[data-suggestions-count]')).toEqual(['We found 3 small schools.']);
    expect(texts(p, '[data-suggestions-help]')).toEqual([combinerHelpLines(60, 55).join(' ')]);
    expect(p.block.descendants().filter((el) => el.tag === 'h4').map((el) => el.textContent.trim())).toEqual(['Alpha District', 'Beta District']);
    expect(p.block.querySelectorAll('ul').map((ul) => ul.querySelectorAll('li').map((li) => li.textContent.trim()))).toEqual([
      [suggestionLine(OAK, YEARS), suggestionLine(PINE, YEARS)],
      [suggestionLine(ELM, YEARS)],
    ]);
    expect(suggestionLine(OAK, YEARS)).toBe('Oak School: about 87 students (average of the 2025 and 2026 school years)');
    expect(ticked(p)).toEqual([false, false, false]);
    expect(p.capNote().getAttribute('id')).toBe('combiner-school-suggestions-cap');
    // Drawing fills nothing in.
    expect(p.values()).toEqual([['', '', '']]);
    expect(p.estimates.size).toBe(0);
  });

  it('a tick survives the form’s input (update runs first): it fills the name, the enrollment and the district, and marks the estimate', () => {
    const p = page();
    p.update();
    const before = p.state.runs;
    p.check(0).click();
    expect(ticked(p)).toEqual([true, false, false]);
    expect(p.values()).toEqual([['Oak School', '86.5', 'ud/a']]);
    expect(p.estimates.get(ENROLLMENT)).toEqual({ how: suggestionNote(YEARS) });
    expect(p.fieldSets).toEqual([NAME, ENROLLMENT, DISTRICT]);
    // The form's input ran update once, then the tick ran it once more.
    expect(p.state.runs).toBe(before + 2);
  });

  it('a second tick makes row 2, whose district list already holds the picks, and fills it', () => {
    const p = page();
    p.update();
    p.check(0).click();
    p.check(2).click();
    expect(p.values()).toEqual([
      ['Oak School', '86.5', 'ud/a'],
      ['Elm School', '45', 'ud/b'],
    ]);
    expect(p.select(2)?.children.map((o) => o.getAttribute('value'))).toEqual(['', 'ud/a', 'ud/b']);
    expect([...p.estimates.keys()].sort()).toEqual([ENROLLMENT, rowId(ENROLLMENT, 2)]);
  });

  it('a school with no figure fills its name and district, and is not marked an estimate', () => {
    const p = page();
    p.update();
    p.check(1).click();
    expect(p.values()).toEqual([['Pine School', '', 'ud/a']]);
    expect(p.estimates.size).toBe(0);
  });

  it('never writes over a row the visitor typed in (an enrollment alone counts)', () => {
    const p = page();
    p.update();
    p.type(ENROLLMENT, 1, '12');
    p.check(0).click();
    expect(p.values()).toEqual([
      ['', '12', ''],
      ['Oak School', '86.5', 'ud/a'],
    ]);
  });

  it('never writes over a row whose district alone the visitor chose (nextFreeRow reads the district list too)', () => {
    expect(nextFreeRow(['', ''], ['', ''], ['ud/b', ''])).toBe(2);
    expect(nextFreeRow(['', ''], ['', ''])).toBe(1);
    const p = page();
    p.update();
    p.type(DISTRICT, 1, 'ud/b');
    p.check(0).click();
    expect(p.values()).toEqual([
      ['', '', 'ud/b'],
      ['Oak School', '86.5', 'ud/a'],
    ]);
  });

  it('a school already in a row, in its district or with none chosen, is drawn ticked as a match; unticking it leaves the row', () => {
    const p = page();
    p.box(NAME, 1)!.value = ' oak  SCHOOL ';
    p.box(DISTRICT, 1)!.value = 'ud/a';
    p.rows.ensureRows(2);
    p.box(NAME, 2)!.value = 'Elm School';
    p.update();
    expect(ticked(p)).toEqual([true, false, true]);
    p.check(0).click();
    expect(ticked(p)).toEqual([false, false, true]);
    expect(p.values()).toEqual([
      [' oak  SCHOOL ', '', 'ud/a'],
      ['Elm School', '', ''],
    ]);
  });

  it('a row of the same name in another district is not a match', () => {
    const p = page();
    p.box(NAME, 1)!.value = 'Oak School';
    p.box(DISTRICT, 1)!.value = 'ud/b';
    p.update();
    expect(ticked(p)).toEqual([false, false, false]);
  });

  it('unticking an owned tick blanks its three boxes, drops its mark and removes its row when it is the last', () => {
    const p = page();
    p.update();
    p.check(0).click();
    p.check(2).click();
    p.check(2).click();
    expect(p.values()).toEqual([['Oak School', '86.5', 'ud/a']]);
    expect([...p.estimates.keys()]).toEqual([ENROLLMENT]);
    p.check(0).click();
    expect(p.values()).toEqual([['', '', '']]);
    expect(p.estimates.size).toBe(0);
  });

  it('new picks clear the rows ticks filled for a district no longer picked, with one run, and keep the rows the visitor typed', () => {
    const p = page();
    p.update();
    p.check(0).click(); // row 1
    p.rows.ensureRows(2);
    p.type(NAME, 2, 'Typed School');
    p.check(2).click(); // row 3
    expect(p.rows.rowCount()).toBe(3);
    const before = p.state.runs;
    p.state.key = 'ud/a,ud/c';
    p.state.schools = [OAK];
    p.update();
    expect(p.state.runs).toBe(before + 1);
    // Oak's district (ud/a) is still picked: its row stays ticked. Elm's (ud/b) is not: its row goes.
    expect(p.values()).toEqual([
      ['Oak School', '86.5', 'ud/a'],
      ['Typed School', '', ''],
    ]);
    expect([...p.estimates.keys()]).toEqual([ENROLLMENT]);
    expect(ticked(p)).toEqual([true]);
  });

  it('the same picks again (any redraw) keep every tick and every row', () => {
    const p = page();
    p.update();
    p.check(0).click();
    p.update();
    p.update();
    expect(ticked(p)).toEqual([true, false, false]);
    expect(p.values()).toEqual([['Oak School', '86.5', 'ud/a']]);
  });

  it('no picks (null) hide and empty the block, and clear the rows ticks filled', () => {
    const p = page();
    p.update();
    p.check(0).click();
    p.state.key = null;
    p.update();
    expect(p.block.hidden).toBe(true);
    expect(p.block.children).toHaveLength(0);
    expect(p.values()).toEqual([['', '', '']]);
  });

  it('typing in a ticked row’s enrollment drops its mark and its tick; choosing another district drops the tick', () => {
    const p = page();
    p.update();
    p.check(0).click();
    p.check(2).click();
    p.type(ENROLLMENT, 1, '90');
    expect(ticked(p)).toEqual([false, false, true]);
    expect([...p.estimates.keys()]).toEqual([rowId(ENROLLMENT, 2)]);
    p.type(DISTRICT, 2, 'ud/a');
    expect(ticked(p)).toEqual([false, false, false]);
    expect([...p.estimates.keys()]).toEqual([rowId(ENROLLMENT, 2)]);
  });

  it('Remove on a row moves the marks and ticks below it up, on the combiner’s boxes', () => {
    const p = page();
    p.update();
    p.rows.ensureRows(1);
    p.check(0).click(); // row 1
    p.rows.ensureRows(2);
    p.type(NAME, 2, 'Typed School');
    p.check(2).click(); // row 3
    p.removeRow(2);
    expect(p.values()).toEqual([
      ['Oak School', '86.5', 'ud/a'],
      ['Elm School', '45', 'ud/b'],
    ]);
    expect([...p.estimates.keys()].sort()).toEqual([ENROLLMENT, rowId(ENROLLMENT, 2)]);
    expect(ticked(p)).toEqual([true, false, true]);
    // The moved tick still owns its row: unticking it removes row 2.
    p.check(2).click();
    expect(p.rows.rowCount()).toBe(1);
  });

  it('with all 10 rows in use, an unticked school is disabled and the status note says why', () => {
    const p = page();
    p.rows.ensureRows(10);
    for (let row = 1; row <= 10; row++) p.box(NAME, row)!.value = `School ${row}`;
    p.update();
    expect(p.checks().map((c) => c.disabled)).toEqual([true, true, true]);
    expect(p.checks().map((c) => c.getAttribute('aria-describedby'))).toEqual(Array(3).fill('combiner-school-suggestions-cap'));
    expect(p.capNote().hidden).toBe(false);
    expect(p.capNote().textContent).toBe(CAP_IN_USE_NOTE);
    expect(CAP_IN_USE_NOTE).toBe('All 10 school boxes are in use.');
    expect(p.capNote().getAttribute('role')).toBe('status');
  });
});

describe('the combiner’s suggestions block: a change of picks (owner’s ruling: only the tick-filled rows of a district no longer picked go)', () => {
  /** Picks A and B, with Oak (A) ticked into row 1 and Elm (B) into row 2; the onChange count starts at 0. */
  function twoTicks(opts: { modelRule?: boolean } = {}): Page {
    const p = page(opts);
    p.update();
    p.check(0).click(); // Oak -> row 1
    p.check(2).click(); // Elm -> row 2
    expect(p.values()).toEqual([
      ['Oak School', '86.5', 'ud/a'],
      ['Elm School', '45', 'ud/b'],
    ]);
    p.state.changes = 0;
    return p;
  }

  it('removing B clears only Elm’s row; Oak’s row keeps its tick, name, enrollment, district and mark; one onChange, one run', () => {
    const p = twoTicks();
    const before = p.state.runs;
    p.state.key = 'ud/a';
    p.state.schools = [OAK, PINE];
    p.update();
    expect(p.values()).toEqual([['Oak School', '86.5', 'ud/a']]);
    expect([...p.estimates.keys()]).toEqual([ENROLLMENT]);
    expect(ticked(p)).toEqual([true, false]);
    expect(p.state.changes).toBe(1);
    expect(p.state.runs).toBe(before + 1);
    // Oak's tick still owns its row: unticking it blanks the row.
    p.check(0).click();
    expect(p.values()).toEqual([['', '', '']]);
    expect(p.estimates.size).toBe(0);
  });

  it('removing B keeps a row typed in B and a row a tick only matched in B; with no tick-filled row in B, no onChange', () => {
    const p = page();
    p.update();
    p.check(0).click(); // Oak -> row 1 (owned, in A)
    p.rows.ensureRows(3);
    p.type(NAME, 2, 'Typed School');
    p.type(DISTRICT, 2, 'ud/b');
    p.type(NAME, 3, 'Elm School');
    p.type(DISTRICT, 3, 'ud/b');
    p.check(2).click(); // Elm is already in row 3: a match
    expect(ticked(p)).toEqual([true, false, true]);
    p.state.changes = 0;
    p.state.key = 'ud/a';
    p.state.schools = [OAK, PINE];
    p.update();
    expect(p.values()).toEqual([
      ['Oak School', '86.5', 'ud/a'],
      ['Typed School', '', 'ud/b'],
      ['Elm School', '', 'ud/b'],
    ]);
    expect(ticked(p)).toEqual([true, false]);
    expect(p.state.changes).toBe(0);
  });

  it('adding C clears nothing and calls no onChange: every tick, row and mark stays, and each tick still owns its row', () => {
    const p = twoTicks();
    const before = p.state.runs;
    p.state.key = 'ud/a,ud/b,ud/c';
    p.update();
    expect(p.values()).toEqual([
      ['Oak School', '86.5', 'ud/a'],
      ['Elm School', '45', 'ud/b'],
    ]);
    expect([...p.estimates.keys()].sort()).toEqual([ENROLLMENT, rowId(ENROLLMENT, 2)]);
    expect(ticked(p)).toEqual([true, false, true]);
    expect(p.state.changes).toBe(0);
    expect(p.state.runs).toBe(before + 1);
    p.check(2).click();
    expect(p.rows.rowCount()).toBe(1);
  });

  it('removing every pick clears every tick-filled row, with one onChange', () => {
    const p = twoTicks();
    p.state.key = null;
    p.update();
    expect(p.values()).toEqual([['', '', '']]);
    expect(p.estimates.size).toBe(0);
    expect(p.block.hidden).toBe(true);
    expect(p.state.changes).toBe(1);
  });

  it('without keepsOwnedRow (the /model rule, the default) removing B clears every tick-filled row, with one onChange', () => {
    const p = twoTicks({ modelRule: true });
    p.state.key = 'ud/a';
    p.state.schools = [OAK, PINE];
    p.update();
    expect(p.values()).toEqual([['', '', '']]);
    expect(p.estimates.size).toBe(0);
    expect(ticked(p)).toEqual([false, false]);
    expect(p.state.changes).toBe(1);
  });

  it('combiner-tool.ts keeps a tick-filled row while its district is a ready pick; model-tool.ts passes no keepsOwnedRow', () => {
    const mount = TOOL.slice(TOOL.indexOf('schoolSuggestions = mountSuggestions(document, {'));
    expect(mount.slice(0, mount.indexOf('});') + 3)).toContain("keepsOwnedRow: (school) => readyNow().includes(school.district ?? ''),");
    expect(read('model-tool.ts')).not.toContain('keepsOwnedRow');
  });
});

describe('combiner-tool.ts and the page wire the suggestions (source)', () => {
  const at = (text: string, part: string): number => {
    const i = text.indexOf(part);
    expect(i, part).toBeGreaterThan(-1);
    return i;
  };

  it('the page passes small-sparse.json’s years through define:vars to initCombinerTool, as /model does', () => {
    expect(PAGE).toContain("import smallSparse from '../generated/small-sparse.json';");
    expect(PAGE).toMatch(/import \{[^}]*\bschoolYearsJson\b[^}]*\} from '\.\.\/scripts\/district-schools\.ts';/);
    expect(PAGE).toContain('const schoolYearsData = schoolYearsJson(smallSparse);');
    expect(PAGE).toMatch(/<script define:vars=\{\{[^}]*\bschoolYearsData\b[^}]*\}\}>/);
    expect(PAGE).toContain('window.__VT_SCHOOL_YEARS__ = JSON.parse(schoolYearsData);');
    expect(PAGE).toMatch(/import \{ initCombinerTool \} from '\.\.\/scripts\/combiner-tool';\s*import \{ schoolYearsOf \} from '\.\.\/scripts\/district-schools';/);
    expect(PAGE).toMatch(/schoolYearsOf\(window\.__VT_SCHOOL_YEARS__\),\s*\);/);
    expect(TOOL).toContain('schoolYears: SchoolYears = null,');
  });

  it('mounts the block with the combiner’s ids, the rows, the estimate marks, the density box and the year’s ceiling', () => {
    const mount = TOOL.slice(at(TOOL, 'schoolSuggestions = mountSuggestions(document, {'));
    const call = mount.slice(0, mount.indexOf('});') + 3);
    for (const part of [
      '...COMBINER_SCHOOL_SUGGESTIONS,',
      'rows: schoolRows,',
      'estimates: schoolEstimates,',
      "density: () => numberOrNull(byId<HTMLInputElement>('combiner-density')?.value ?? ''),",
      'ceiling: () => (yearParams === null ? null : densityCeilingOf(yearParams)),',
      'if (!drawingSuggestions) update();',
      "onFieldSet: (id) => tracker?.fieldChanged(id, 'suggestion'),",
      'groupOf: (school) => nameOf(school.district ?? \'\', data),',
    ]) {
      expect(call, part).toContain(part);
    }
    expect(TOOL).toContain('onRemove: (row) => schoolSuggestions?.rowRemoved(row),');
  });

  it('update draws the block after the district lists and before the result; the draw holds back its own rerun', () => {
    const update = TOOL.slice(at(TOOL, 'function update(): void {'));
    const body = update.slice(0, update.indexOf('\n  }\n'));
    expect(at(body, 'renderSchoolIn();')).toBeLessThan(at(body, 'renderSchoolSuggestions();'));
    expect(at(body, 'renderSchoolSuggestions();')).toBeLessThan(at(body, 'renderResult();'));
    const draw = TOOL.slice(at(TOOL, 'function renderSchoolSuggestions(): void {'));
    const drawBody = draw.slice(0, draw.indexOf('\n  }\n'));
    expect(drawBody).toContain('drawingSuggestions = true;');
    expect(drawBody).toContain('schoolSuggestions?.show(picksKey(picks), suggestSchoolsForPicks(picks, data), schoolYears);');
    expect(drawBody).toContain('drawingSuggestions = false;');
  });

  it('hands every form input to boxTyped before the form’s rerun', () => {
    const typed = at(TOOL, "form.addEventListener('input', (event) => schoolSuggestions?.boxTyped(event.target));");
    expect(typed).toBeLessThan(at(TOOL, "form.addEventListener('input', () => update());"));
  });

  it('the share link carries the marks, and a link puts them back', () => {
    expect(TOOL).toContain('const schoolEstimates = new Map<string, InputEstimate>();');
    const readState = TOOL.slice(at(TOOL, 'function readState(): CombinerShareState {'));
    expect(readState.slice(0, readState.indexOf('\n  }\n'))).toContain(
      "const estimated = schoolEstimateRows(schoolEstimates, (id) => byId<HTMLInputElement>(id)?.value ?? '', schoolRows.rowCount());",
    );
    const applyState = TOOL.slice(at(TOOL, 'function applyState(state: CombinerShareState): void {'));
    expect(applyState.slice(0, applyState.indexOf('\n  }\n'))).toContain(
      "for (const row of state.schoolEstimates ?? []) schoolEstimates.set(rowId(COMBINER_ROW_BOXES.enrollment, row), { how: 'a suggestion carried in the shared link' });",
    );
  });

  it('the reference list of every school uses the reworded help', () => {
    const list = TOOL.slice(at(TOOL, 'function renderSchoolList(): void {'));
    expect(list.slice(0, list.indexOf('\n  }\n'))).toContain("schoolList.append(el('p', 'field-help', SCHOOL_LIST_HELP));");
    expect(TOOL).not.toContain('nothing below is filled in for you');
  });
});
