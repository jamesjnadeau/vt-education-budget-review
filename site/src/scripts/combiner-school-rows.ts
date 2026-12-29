/**
 * The combiner's small-school rows (step "Sparse areas and a small school"): what is not shared with
 * /model. Each row has a third box, the `<select>` of the picked district the school is in, filled
 * from the ready picks; and the rows go in and out of the share state (row 1 is `school`,
 * `enrollment`, `schoolIn`; rows 2..10 are `extraSchools`). The rows themselves are made by
 * `small-school-rows-dom.ts` with `COMBINER_SCHOOL_ROWS`.
 */
import type { CombinerExtraSchool, CombinerShareState } from './combiner-share.ts';
import { combinerSchoolRows } from './combiner-view.ts';
import { COMBINER_ROW_BOXES, rowId, rowNumbers } from './small-school-rows.ts';
import type { RowsDocument } from './small-school-rows-dom.ts';

/** One choice in a district list: a picked district's slug and the name the visitor reads. */
export interface SchoolInChoice {
  value: string;
  label: string;
}

/** The first choice in every district list: no district yet. */
export const NO_DISTRICT_LABEL = 'Pick a district';

/** A district list's value after its choices change: the old value while it is still a choice, else none (''). */
export function keptSchoolIn(keep: string, choices: ReadonlyArray<SchoolInChoice>): string {
  return keep !== '' && choices.some((c) => c.value === keep) ? keep : '';
}

/**
 * Fills one district list: "Pick a district", then each choice in order. The value it held stays
 * while its district is still a choice; a district no longer picked leaves the list on "Pick a
 * district", so the plan asks for one (Review Focus 2).
 */
export function fillSchoolIn(doc: RowsDocument, select: HTMLSelectElement | null, choices: ReadonlyArray<SchoolInChoice>): void {
  if (!select) return;
  const keep = select.value;
  select.textContent = '';
  for (const { value, label } of [{ value: '', label: NO_DISTRICT_LABEL }, ...choices]) {
    const option = doc.createElement('option');
    option.setAttribute('value', value);
    option.textContent = label;
    select.append(option);
  }
  select.value = keptSchoolIn(keep, choices);
}

/** Fills the district list of every row on the page (rows 1..`rowCount`). */
export function fillAllSchoolIn(doc: RowsDocument, rowCount: number, choices: ReadonlyArray<SchoolInChoice>): void {
  for (const row of rowNumbers().filter((n) => n <= rowCount)) {
    fillSchoolIn(doc, doc.getElementById(rowId(COMBINER_ROW_BOXES.district, row)) as HTMLSelectElement | null, choices);
  }
}

/** Rows 2..`rowCount` as the share state keeps them: each row with any text, its three boxes' raw text. */
export function readExtraSchools(read: (id: string) => string, rowCount: number): CombinerExtraSchool[] {
  const rows: CombinerExtraSchool[] = [];
  for (const row of rowNumbers().filter((n) => n >= 2 && n <= rowCount)) {
    const school = read(rowId(COMBINER_ROW_BOXES.name, row));
    const enrollment = read(rowId(COMBINER_ROW_BOXES.enrollment, row));
    const schoolIn = read(rowId(COMBINER_ROW_BOXES.district, row));
    if ([school, enrollment, schoolIn].some((v) => v.trim() !== '')) rows.push({ row, school, enrollment, schoolIn });
  }
  return rows;
}

/** How many rows a state needs on the page: its highest row (at least 1). */
export function combinerRowCount(state: CombinerShareState): number {
  return Math.max(1, ...combinerSchoolRows(state).map((r) => r.row));
}
