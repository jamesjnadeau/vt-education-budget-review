/**
 * Which math rows a box selects, and what the math box shows because of it.
 *
 * Pure: no DOM. `focusView` is the one place that decides the narrowing, the
 * count behind the "Show me all the math steps" link, and whether a line is
 * drawn; `math-view.ts` draws what it says.
 */

import type { FormulaRow } from './formula.ts';
import { PICKED_BY_ROW } from './steps.ts';

/** A line from the box to its rows is drawn for this many rows or fewer; more is clutter. */
export const LINE_MAX_ROWS = 4;

export interface MathFocus {
  /** The last box the reader focused on this step, or null before any. */
  readonly selected: string | null;
  /** The reader asked for every row. */
  readonly showAll: boolean;
}

export interface FocusView {
  /** The box feeds at least one row and at least one row does not use it: the panel has something to narrow. */
  readonly narrowed: boolean;
  /** The rows to draw, in order. */
  readonly shown: readonly FormulaRow[];
  /** The `nodeId`s of the rows that use the selected box; empty when not narrowed. */
  readonly related: ReadonlySet<string>;
  /** How many rows `shown` leaves out. */
  readonly hiddenCount: number;
  /** A line from the box to the related rows is drawn. */
  readonly line: boolean;
}

/**
 * Whether the row uses the box: the box is under the row's node, or the row
 * holds a law number the box picks (the density box and the sparsity weight).
 */
export function rowUsesBox(row: FormulaRow, box: string): boolean {
  return row.boxes.includes(box) || PICKED_BY_ROW[row.key] === box;
}

export function focusView(rows: readonly FormulaRow[], focus: MathFocus): FocusView {
  const used = focus.selected === null ? [] : rows.filter((r) => rowUsesBox(r, focus.selected as string));
  const narrowed = used.length >= 1 && used.length < rows.length;
  const shown = narrowed && !focus.showAll ? used : rows;
  return {
    narrowed,
    shown,
    related: new Set(narrowed ? used.map((r) => r.nodeId) : []),
    hiddenCount: rows.length - shown.length,
    line: narrowed && used.length <= LINE_MAX_ROWS,
  };
}
