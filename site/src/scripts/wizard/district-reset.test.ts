import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { describe, expect, it } from 'vitest';

import { clearDistrictForm, DISTRICT_LINES, DISTRICT_NOTES, DISTRICT_ONLY_BOXES, type ResetDocument } from './district-reset.ts';

const HERE = dirname(fileURLToPath(import.meta.url));
const PAGE = readFileSync(join(HERE, '..', '..', 'components', 'ModelWizardPage.astro'), 'utf8');
const TOOL = readFileSync(join(HERE, '..', 'model-tool.ts'), 'utf8');

/** Just enough of an element for the reset: value, text, hidden, checked, option count, child lookup. */
class FakeEl {
  value = '';
  textContent: string | null = '';
  hidden = false;
  checked = false;
  /** Option count of a select. */
  length = 0;
  readonly children: FakeEl[] = [];
  constructor(
    readonly tag: string,
    readonly attrs: Record<string, string> = {},
  ) {}
  querySelector(tag: string): FakeEl | null {
    return this.children.find((c) => c.tag === tag) ?? null;
  }
}

/** A fake page holding every element the reset touches, as the real page has them, in a district-loaded state. */
function loadedPage(): { doc: ResetDocument; byId: Map<string, FakeEl>; all: FakeEl[] } {
  const byId = new Map<string, FakeEl>();
  const all: FakeEl[] = [];
  const add = (el: FakeEl): FakeEl => {
    all.push(el);
    if (el.attrs.id) byId.set(el.attrs.id, el);
    return el;
  };
  // Every element of the real page that carries one of the attributes, with its value.
  for (const sel of [...DISTRICT_NOTES, ...DISTRICT_LINES, '[data-use-suggestion]']) {
    const attr = sel.slice(1, -1);
    for (const m of PAGE.matchAll(new RegExp(`\\s${attr}(?:="([^"]*)")?[\\s>/]`, 'g'))) {
      const el = add(new FakeEl(attr === 'data-use-suggestion' ? 'label' : 'small', { [attr]: m[1] ?? '' }));
      el.textContent = 'from Burlington budget';
      if (attr === 'data-use-suggestion') {
        el.children.push(new FakeEl('input'), new FakeEl('span'));
        (el.children[0] as FakeEl).checked = true;
        (el.children[1] as FakeEl).textContent = 'Use this number (12)';
      }
    }
  }
  const entity = add(new FakeEl('select', { id: 'load-entity' }));
  entity.value = 'burlington';
  const year = add(new FakeEl('select', { id: 'load-year' }));
  year.length = 4;
  year.value = '2026';
  add(new FakeEl('p', { id: 'load-status' })).textContent = 'No parameter file';
  const town = add(new FakeEl('select', { id: 'cla-town' }));
  town.length = 3;
  for (const id of [...DISTRICT_ONLY_BOXES, 'econ', 'spending', 'statewide-avg']) add(new FakeEl('input', { id })).value = '7';

  const matches = (el: FakeEl, sel: string): boolean => sel.split(', ').some((s) => s.slice(1, -1) in el.attrs);
  const doc = {
    getElementById: (id: string) => byId.get(id) ?? null,
    querySelectorAll: (sel: string) => all.filter((el) => matches(el, sel)),
  } as unknown as ResetDocument;
  return { doc, byId, all };
}

describe('clearing a loaded district', () => {
  it('knows every note and line the tool writes on a district load', () => {
    for (const attr of ['data-adm-source', 'data-input-note', 'data-spending-source', 'data-act84-source']) {
      expect(TOOL, attr).toContain(`[${attr}`);
      expect(DISTRICT_NOTES).toContain(`[${attr}]`);
    }
    for (const attr of ['data-adm-range', 'data-adm-pair', 'data-spending-suggestion']) {
      expect(TOOL, attr).toContain(`[${attr}`);
      expect(DISTRICT_LINES).toContain(`[${attr}]`);
    }
  });

  it('clears the district and year pickers and the load message', () => {
    const { doc, byId } = loadedPage();
    expect(clearDistrictForm(doc)).toBe(true);
    expect(byId.get('load-entity')?.value).toBe('');
    expect(byId.get('load-year')).toMatchObject({ value: '', length: 1 });
    expect(byId.get('load-status')?.textContent).toBe('');
  });

  it('clears every district note and line, and unticks and hides every suggestion', () => {
    const { doc, all } = loadedPage();
    const labels = all.filter((el) => 'data-use-suggestion' in el.attrs);
    // The page has one suggestion box per count box that takes one: 8 grade boxes, 6 district inputs, spending.
    expect(labels.length).toBe(15);
    expect(all.filter((el) => 'data-adm-source' in el.attrs).length).toBe(8);
    clearDistrictForm(doc);
    for (const el of all.filter((e) => e.tag === 'small')) expect(el.textContent, JSON.stringify(el.attrs)).toBe('');
    for (const el of all.filter((e) => DISTRICT_LINES.some((s) => s.slice(1, -1) in e.attrs))) expect(el.hidden).toBe(true);
    for (const label of labels) {
      expect(label.hidden, JSON.stringify(label.attrs)).toBe(true);
      expect(label.querySelector('input')?.checked, JSON.stringify(label.attrs)).toBe(false);
      expect(label.querySelector('span')?.textContent).toBe('');
    }
  });

  it('empties the town picker and the boxes only a district fills, and leaves the rest to the Start card', () => {
    const { doc, byId } = loadedPage();
    clearDistrictForm(doc);
    expect(byId.get('cla-town')).toMatchObject({ length: 0, hidden: true });
    for (const id of DISTRICT_ONLY_BOXES) expect(byId.get(id)?.value, id).toBe('');
    // Count boxes are the Start card's to set; the State's figure stays.
    expect(byId.get('econ')?.value).toBe('7');
    expect(byId.get('statewide-avg')?.value).toBe('7');
  });

  it('leaves every small-school row the visitor typed: schools typed by the visitor are not a district’s', () => {
    // The page holds the rows' container; rows 2.. are made inside it by the page script.
    expect(PAGE).toContain('id="small-school-rows"');
    const { doc, byId, all } = loadedPage();
    const schoolBoxes = ['small-school-name', 'small-school-enrollment', 'small-school-name-2', 'small-school-enrollment-2', 'small-school-name-3', 'small-school-enrollment-3'];
    schoolBoxes.forEach((id, i) => {
      const el = new FakeEl('input', { id });
      el.value = `v${i}`;
      byId.set(id, el);
      all.push(el);
    });
    expect(clearDistrictForm(doc)).toBe(true);
    schoolBoxes.forEach((id, i) => expect(byId.get(id)?.value, id).toBe(`v${i}`));
    for (const id of schoolBoxes) expect(DISTRICT_ONLY_BOXES, id).not.toContain(id);
  });

  it("leaves a reader's own older-year and Act 84 numbers when no district was loaded", () => {
    const { doc, byId } = loadedPage();
    (byId.get('load-entity') as FakeEl).value = '';
    expect(clearDistrictForm(doc)).toBe(false);
    for (const id of DISTRICT_ONLY_BOXES) expect(byId.get(id)?.value, id).toBe('7');
  });
});
