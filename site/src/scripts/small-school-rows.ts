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

/** The name box of the row an enrollment box belongs to; null for any id that is not row 1..CAP's enrollment box. */
export function ownNameBoxFor(enrollmentId: string): string | null {
  for (const row of rowNumbers()) {
    if (rowId('small-school-enrollment', row) === enrollmentId) return rowId('small-school-name', row);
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
export function removeRowValues(rows: ReadonlyArray<RowValues>, row: number): RowValues[] {
  if (!Number.isInteger(row) || row < 2 || row > rows.length) {
    throw new RangeError(`can only remove rows 2..${rows.length}, got ${row}`);
  }
  return rows.filter((_, i) => i !== row - 1).map((r) => ({ ...r }));
}

/** The two label texts for a row the page script makes (rows 2..CAP; row 1's are in the page). */
export function nextRowLabel(row: number): RowValues {
  checkRow(row);
  if (row === 1) throw new RangeError('row 1 has its labels in the page');
  return { name: `Small school ${row} name (optional)`, enrollment: `Small school ${row}: average two-year enrollment` };
}

/** Whether another row fits after `count` rows. */
export function canAddRow(count: number): boolean {
  return count < SMALL_SCHOOL_CAP;
}

/** How many rows a scenario (keyed by box id, as a decoded share link) needs: its highest row with a name or an enrollment. */
export function rowsInScenario(scenario: Readonly<Record<string, string | undefined>>): number {
  return rowCountFor(
    (n) => scenario[rowId('small-school-name', n)] !== undefined || scenario[rowId('small-school-enrollment', n)] !== undefined,
  );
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
export function moveRowEstimates<E>(estimates: Map<string, E>, removedRow: number): void {
  const byRow = new Map<number, E>();
  for (const row of rowNumbers()) {
    const id = rowId('small-school-enrollment', row);
    const mark = estimates.get(id);
    if (mark === undefined) continue;
    byRow.set(row, mark);
    estimates.delete(id);
  }
  for (const row of shiftEstimateRows(new Set(byRow.keys()), removedRow)) {
    // The mark at `row` now is the one that was on the row below a removed row, or on the same row above it.
    const from = row >= removedRow ? row + 1 : row;
    estimates.set(rowId('small-school-enrollment', row), byRow.get(from) as E);
  }
}

/** The row and box a small-school box id names (`small-school-name-3` is row 3's name box); null for any other id. */
export function rowFieldOf(id: string): { row: number; field: 'name' | 'enrollment' } | null {
  for (const row of rowNumbers()) {
    if (id === rowId('small-school-name', row)) return { row, field: 'name' };
    if (id === rowId('small-school-enrollment', row)) return { row, field: 'enrollment' };
  }
  return null;
}
