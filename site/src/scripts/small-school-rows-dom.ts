/**
 * The "Add another small school" rows on Step 4 of /model (and, in Phase 2, /combiner). Row 1 sits
 * in the page's markup and is never touched here. Rows 2..CAP are made from the page's row template
 * inside the rows' container, only through `ensureRows` and the Add button. Every decision (labels,
 * whether a row fits, the values after a Remove, the cap note) is a pure helper in
 * `small-school-rows.ts`; this file only reads and writes the page.
 */
import { CAP_NOTE, canAddRow, nextRowLabel, removeRowValues, rowId, type RowValues } from './small-school-rows.ts';

/** The parts of the page this reads and writes (faked in tests). */
export type RowsDocument = Pick<Document, 'getElementById' | 'createElement'>;

export interface SchoolRowsOptions {
  /** Id of the element that holds rows 2..CAP, one child element per row. */
  container: string;
  /** Id of the Add button. */
  addButton: string;
  /** Id of the `<template>` one row is made from. */
  template: string;
  /** Id of the note shown under the Add button once every row is there. */
  capNote?: string;
  /** Called once after the visitor adds or removes a row (not after `ensureRows` / `removeExtraRows`). */
  onChange: () => void;
  /**
   * Called when the visitor removes row `row` (2..), after the values moved up and before `onChange`,
   * so the page can move what it keeps per row (estimate marks, ticked suggestions) the same way.
   */
  onRemove?: (row: number) => void;
}

export interface SchoolRows {
  /** Makes rows up to `count` (at most the cap); never removes one. A page write: the caller recomputes. */
  ensureRows(count: number): void;
  /** Rows on the page, row 1 included. */
  rowCount(): number;
  /** Removes rows 2..; row 1 and its values stay. A page write: the caller recomputes. */
  removeExtraRows(): void;
  /** Removes the last row if it is row 2 or later (row 1 stays). A page write: the caller recomputes. */
  removeLastRow(): void;
}

/** The model page's ids (ModelWizardPage.astro). */
export const MODEL_SCHOOL_ROWS = {
  container: 'small-school-rows',
  addButton: 'small-school-add',
  template: 'small-school-row-template',
  capNote: 'small-school-cap-note',
} as const satisfies Omit<SchoolRowsOptions, 'onChange'>;

const NAME = 'small-school-name';
const ENROLLMENT = 'small-school-enrollment';
const FIELDS = [
  ['name', NAME],
  ['enrollment', ENROLLMENT],
] as const;

export function mountSchoolRows(doc: RowsDocument, opts: SchoolRowsOptions): SchoolRows {
  const container = doc.getElementById(opts.container);
  const template = doc.getElementById(opts.template) as HTMLTemplateElement | null;
  const add = doc.getElementById(opts.addButton) as HTMLButtonElement | null;
  const note = opts.capNote ? doc.getElementById(opts.capNote) : null;
  // A wizard page without the small-school step has none of these: there is only ever row 1.
  if (!container || !template) return { ensureRows: () => undefined, rowCount: () => 1, removeExtraRows: () => undefined, removeLastRow: () => undefined };

  const rowCount = (): number => 1 + container.children.length;

  const box = (base: string, row: number): HTMLInputElement | null => doc.getElementById(rowId(base, row)) as HTMLInputElement | null;

  /** The Add button and the cap note follow the row count. */
  const refresh = (): void => {
    const room = canAddRow(rowCount());
    if (add) {
      add.disabled = !room;
      // The button points a screen reader at the note only while the note shows.
      if (room || !note) add.removeAttribute('aria-describedby');
      else add.setAttribute('aria-describedby', note.id);
    }
    if (note) {
      // No words while hidden, so the status region (role="status" in the markup) says nothing until the cap.
      note.textContent = room ? '' : CAP_NOTE;
      note.hidden = room;
    }
  };

  const makeRow = (row: number): void => {
    const element = doc.createElement('div');
    element.className = 'small-school-row';
    element.setAttribute('data-school-row', String(row));
    // Each row is a named group, so every "Remove this school" button says which school it removes.
    // Rows renumber by moving values, so element n is always row n and its name stays right.
    element.setAttribute('role', 'group');
    element.setAttribute('aria-label', `Small school ${row}`);
    element.append(template.content.cloneNode(true));
    const labels = nextRowLabel(row);
    for (const [field, base] of FIELDS) {
      const id = rowId(base, row);
      element.querySelector(`[data-row-field="${field}"]`)?.setAttribute('id', id);
      const label = element.querySelector(`[data-row-label="${field}"]`);
      if (label) {
        label.setAttribute('for', id);
        label.textContent = labels[field];
      }
    }
    // Rows are renumbered by moving values and dropping the last element, so this element is always row `row`.
    element.querySelector('[data-remove-school]')?.addEventListener('click', () => removeRow(row));
    container.append(element);
  };

  const removeRow = (row: number): void => {
    const values: RowValues[] = Array.from({ length: rowCount() }, (_, i) => ({
      name: box(NAME, i + 1)?.value ?? '',
      enrollment: box(ENROLLMENT, i + 1)?.value ?? '',
    }));
    const next = removeRowValues(values, row);
    next.forEach((v, i) => {
      const name = box(NAME, i + 1);
      const enrollment = box(ENROLLMENT, i + 1);
      if (name) name.value = v.name;
      if (enrollment) enrollment.value = v.enrollment;
    });
    container.lastElementChild?.remove();
    // The add button first comes back on (it was off at the cap): a disabled button cannot take focus.
    refresh();
    add?.focus();
    opts.onRemove?.(row);
    opts.onChange();
  };

  add?.addEventListener('click', () => {
    if (!canAddRow(rowCount())) return;
    const row = rowCount() + 1;
    makeRow(row);
    refresh();
    box(NAME, row)?.focus();
    opts.onChange();
  });

  refresh();
  return {
    ensureRows(count: number): void {
      while (rowCount() < count && canAddRow(rowCount())) makeRow(rowCount() + 1);
      refresh();
    },
    rowCount,
    removeExtraRows(): void {
      while (container.lastElementChild) container.lastElementChild.remove();
      refresh();
    },
    removeLastRow(): void {
      container.lastElementChild?.remove();
      refresh();
    },
  };
}
