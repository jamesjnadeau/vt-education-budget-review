// Pure helpers for the "several small schools" rows (ids, share params,
// math-focus slots, row reading). No DOM. Shared by /model and /combiner.
import { SMALL_SCHOOL_CAP, smallSchoolSlot } from '@vt-budget/model';

function checkRow(row: number): void {
  if (!Number.isInteger(row) || row < 1 || row > SMALL_SCHOOL_CAP) {
    throw new RangeError(`small-school row must be 1..${SMALL_SCHOOL_CAP}, got ${row}`);
  }
}

/** Element id for a row: row 1 keeps the bare id, row n is `base-n`. */
export function rowId(base: string, row: number): string {
  checkRow(row);
  return row === 1 ? base : `${base}-${row}`;
}

/** Share-link param for a row: row 1 keeps the bare name, row n is `base_n`. */
export function rowParam(base: string, row: number): string {
  checkRow(row);
  return row === 1 ? base : `${base}_${row}`;
}

/** [1..CAP]. */
export function rowNumbers(): number[] {
  return Array.from({ length: SMALL_SCHOOL_CAP }, (_, i) => i + 1);
}

/** Enrollment slot name -> id of the box it focuses, for rows 1..CAP. */
export function slotBoxes(enrollmentBase: string): Record<string, string> {
  const boxes: Record<string, string> = {};
  for (const row of rowNumbers()) boxes[smallSchoolSlot(row)] = rowId(enrollmentBase, row);
  return boxes;
}

/**
 * A page's base ids for one row's boxes (row 1's ids; row n adds `-n`). /model has two boxes a row;
 * /combiner has a third, the district the school is in.
 */
export interface RowBoxes {
  readonly name: string;
  readonly enrollment: string;
  /** The `<select>` of the district the school is in (/combiner only). */
  readonly district?: string;
}

/** /model's boxes (ModelWizardPage.astro). Every helper here takes these unless it is given others. */
export const MODEL_ROW_BOXES = { name: 'small-school-name', enrollment: 'small-school-enrollment' } as const satisfies RowBoxes;

/** /combiner's boxes (CombinerWizardPage.astro). */
export const COMBINER_ROW_BOXES = {
  name: 'combiner-school',
  enrollment: 'combiner-enrollment',
  district: 'combiner-school-in',
} as const satisfies RowBoxes;

/** The name box of the row an enrollment box belongs to; null for any id that is not row 1..CAP's enrollment box. */
export function ownNameBoxFor(enrollmentId: string, boxes: RowBoxes = MODEL_ROW_BOXES): string | null {
  for (const row of rowNumbers()) {
    if (rowId(boxes.enrollment, row) === enrollmentId) return rowId(boxes.name, row);
  }
  return null;
}

export interface SchoolRow {
  row: number;
  name: string;
  enrollment: number | null;
}

/** Rows 1..CAP with a non-blank (trimmed) name, in row order. */
export function readSchoolRows(opts: {
  name: (row: number) => string | null;
  enrollment: (row: number) => number | null;
}): SchoolRow[] {
  const rows: SchoolRow[] = [];
  for (const row of rowNumbers()) {
    const name = (opts.name(row) ?? '').trim();
    if (name === '') continue;
    rows.push({ row, name, enrollment: opts.enrollment(row) });
  }
  return rows;
}

/** The highest row `has` is true for (0 if none). */
export function rowCountFor(has: (row: number) => boolean): number {
  let count = 0;
  for (const row of rowNumbers()) if (has(row)) count = row;
  return count;
}

/** The words under the add button once every row is there. */
export const CAP_NOTE = `You can add up to ${SMALL_SCHOOL_CAP} small schools.`;

/** One row's two box values, as typed. */
export interface RowValues {
  name: string;
  enrollment: string;
}

/**
 * The rows' values after Remove on `row` (1-based): that row goes, every later row moves up one, and
 * the list is one shorter, so the page drops its last row and ids stay contiguous. Row 1 has no Remove
 * button, so row 1 (and a row not in the list) throws.
 */
export function removeRowValues<T extends RowValues>(rows: ReadonlyArray<T>, row: number): T[] {
  if (!Number.isInteger(row) || row < 2 || row > rows.length) {
    throw new RangeError(`can only remove rows 2..${rows.length}, got ${row}`);
  }
  return rows.filter((_, i) => i !== row - 1).map((r) => ({ ...r }));
}

/** A row's label texts; `district` only on a page whose rows have the district box. */
export interface RowLabels extends RowValues {
  district?: string;
}

/** The two label texts for a row the page script makes (rows 2..CAP; row 1's are in the page). */
export function nextRowLabel(row: number): RowValues {
  checkRow(row);
  if (row === 1) throw new RangeError('row 1 has its labels in the page');
  return { name: `Small school ${row} name (optional)`, enrollment: `Small school ${row}: average two-year enrollment` };
}

/** /combiner's three label texts for a row the page script makes (rows 2..CAP; row 1's are in the page). */
export function combinerRowLabel(row: number): Required<RowLabels> {
  checkRow(row);
  if (row === 1) throw new RangeError('row 1 has its labels in the page');
  return {
    name: `Small school ${row}: name`,
    enrollment: `Small school ${row}: average enrollment over two years`,
    district: `Small school ${row}: in which district`,
  };
}

/** Whether another row fits after `count` rows. */
export function canAddRow(count: number): boolean {
  return count < SMALL_SCHOOL_CAP;
}

/**
 * How many rows a scenario (keyed by box id, as a decoded share link) needs: its highest row with a name or an
 * enrollment (or, on a page whose rows have one, a district).
 */
export function rowsInScenario(scenario: Readonly<Record<string, string | undefined>>, boxes: RowBoxes = MODEL_ROW_BOXES): number {
  const bases = [boxes.name, boxes.enrollment, ...(boxes.district === undefined ? [] : [boxes.district])];
  return rowCountFor((n) => bases.some((base) => scenario[rowId(base, n)] !== undefined));
}

/** Where row `row` (1..cap) ends up when the visitor removes `removedRow` (2..cap): null for the removed row itself. */
export function shiftRow(row: number, removedRow: number): number | null {
  if (!Number.isInteger(removedRow) || removedRow < 2 || removedRow > SMALL_SCHOOL_CAP) {
    throw new RangeError(`can only remove rows 2..${SMALL_SCHOOL_CAP}, got ${removedRow}`);
  }
  if (row === removedRow) return null;
  return row > removedRow ? row - 1 : row;
}

/**
 * The rows whose enrollment box carries an estimate mark after Remove on `removedRow`: the values move
 * up one row (removeRowValues), so the marks do too, and the removed row's mark goes. A new set.
 */
export function shiftEstimateRows(marked: ReadonlySet<number>, removedRow: number): Set<number> {
  const next = new Set<number>();
  for (const row of marked) {
    const to = shiftRow(row, removedRow);
    if (to !== null) next.add(to);
  }
  return next;
}

/**
 * Moves the page's estimate marks (by box id) on the rows' enrollment boxes as shiftEstimateRows says,
 * each with its note. Marks on other boxes stay.
 */
export function moveRowEstimates<E>(estimates: Map<string, E>, removedRow: number, boxes: RowBoxes = MODEL_ROW_BOXES): void {
  const byRow = new Map<number, E>();
  for (const row of rowNumbers()) {
    const id = rowId(boxes.enrollment, row);
    const mark = estimates.get(id);
    if (mark === undefined) continue;
    byRow.set(row, mark);
    estimates.delete(id);
  }
  for (const row of shiftEstimateRows(new Set(byRow.keys()), removedRow)) {
    // The mark at `row` now is the one that was on the row below a removed row, or on the same row above it.
    const from = row >= removedRow ? row + 1 : row;
    estimates.set(rowId(boxes.enrollment, row), byRow.get(from) as E);
  }
}

/** The box of a row a small-school box id names. */
export type RowField = 'name' | 'enrollment' | 'district';

/** The row and box a small-school box id names (`small-school-name-3` is row 3's name box); null for any other id. */
export function rowFieldOf(id: string, boxes: RowBoxes = MODEL_ROW_BOXES): { row: number; field: RowField } | null {
  for (const row of rowNumbers()) {
    if (id === rowId(boxes.name, row)) return { row, field: 'name' };
    if (id === rowId(boxes.enrollment, row)) return { row, field: 'enrollment' };
    if (boxes.district !== undefined && id === rowId(boxes.district, row)) return { row, field: 'district' };
  }
  return null;
}
