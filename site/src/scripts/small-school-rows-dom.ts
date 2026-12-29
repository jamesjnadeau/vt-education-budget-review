/**
 * The "Add another small school" rows on Step 4 of /model and on /combiner's small-school step. Row 1
 * sits in the page's markup and is never touched here. Rows 2..CAP are made from the page's row template
 * inside the rows' container, only through `ensureRows` and the Add button; each page passes its own ids
 * (`MODEL_SCHOOL_ROWS`, `COMBINER_SCHOOL_ROWS`: the combiner's rows have a third box, the district). Every
 * decision (labels, whether a row fits, the values after a Remove, the cap note) is a pure helper in
 * `small-school-rows.ts`; this file only reads and writes the page.
 */
import {
  CAP_NOTE,
  MODEL_ROW_BOXES,
  COMBINER_ROW_BOXES,
  canAddRow,
  combinerRowLabel,
  nextRowLabel,
  removeRowValues,
  rowId,
  type RowBoxes,
  type RowLabels,
  type RowValues,
} from './small-school-rows.ts';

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
  /** The rows' box ids (row 1's; row n adds `-n`). /model's when not given. */
  boxes?: RowBoxes;
  /** The label texts of a row the script makes (rows 2..CAP). /model's (`nextRowLabel`) when not given. */
  labels?: (row: number) => RowLabels;
  /**
   * Called right after the script makes row `row` (by Add or `ensureRows`), before anything reads it,
   * so the page can fill what the template leaves empty (the combiner's district list).
   */
  onRowMade?: (row: number) => void;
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

/** The combiner page's ids (CombinerWizardPage.astro): three boxes a row, the third the district list. */
export const COMBINER_SCHOOL_ROWS = {
  container: 'combiner-school-rows',
  addButton: 'combiner-school-add',
  template: 'combiner-school-row-template',
  capNote: 'combiner-school-cap-note',
  boxes: COMBINER_ROW_BOXES,
  labels: combinerRowLabel,
} as const satisfies Omit<SchoolRowsOptions, 'onChange'>;

/** The row fields a page's boxes have, each with its base id: name and enrollment, and the district where there is one. */
function fieldsOf(boxes: RowBoxes): ReadonlyArray<readonly [keyof RowLabels, string]> {
  return [['name', boxes.name], ['enrollment', boxes.enrollment], ...(boxes.district === undefined ? [] : [['district', boxes.district] as const])];
}

export function mountSchoolRows(doc: RowsDocument, opts: SchoolRowsOptions): SchoolRows {
  const container = doc.getElementById(opts.container);
  const template = doc.getElementById(opts.template) as HTMLTemplateElement | null;
  const add = doc.getElementById(opts.addButton) as HTMLButtonElement | null;
  const note = opts.capNote ? doc.getElementById(opts.capNote) : null;
  // A wizard page without the small-school step has none of these: there is only ever row 1.
  if (!container || !template) return { ensureRows: () => undefined, rowCount: () => 1, removeExtraRows: () => undefined, removeLastRow: () => undefined };

  const boxes = opts.boxes ?? MODEL_ROW_BOXES;
  const fields = fieldsOf(boxes);
  const labelsFor: (row: number) => RowLabels = opts.labels ?? nextRowLabel;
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
    const labels = labelsFor(row);
    for (const [field, base] of fields) {
      const id = rowId(base, row);
      element.querySelector(`[data-row-field="${field}"]`)?.setAttribute('id', id);
      const label = element.querySelector(`[data-row-label="${field}"]`);
      if (label) {
        label.setAttribute('for', id);
        label.textContent = labels[field] ?? '';
      }
    }
    // Rows are renumbered by moving values and dropping the last element, so this element is always row `row`.
    element.querySelector('[data-remove-school]')?.addEventListener('click', () => removeRow(row));
    container.append(element);
    opts.onRowMade?.(row);
  };

  const removeRow = (row: number): void => {
    // Each row's values by field (name, enrollment, and the district where the rows have one).
    const values = Array.from({ length: rowCount() }, (_, i) => {
      const v: Record<string, string> = {};
      for (const [field, base] of fields) v[field] = box(base, i + 1)?.value ?? '';
      return v as unknown as RowValues & Record<string, string>;
    });
    const next = removeRowValues(values, row);
    next.forEach((v, i) => {
      for (const [field, base] of fields) {
        const el = box(base, i + 1);
        if (el) el.value = v[field] ?? '';
      }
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
    box(boxes.name, row)?.focus();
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
