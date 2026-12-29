/**
 * The "Schools we found for this district" block on Step 4 of /model: one checkbox per suggested
 * school (district-schools.ts decides which, and every word). Ticking a school fills the first free
 * small-school row and marks its enrollment box an estimate; unticking blanks that row again (and
 * removes it when it is the last added row, so ids never skip). This file only reads and writes the
 * page; the rows themselves are made and removed through the rows API (small-school-rows-dom.ts).
 *
 * Nothing is filled in without a tick. Another district, or a Start card's reset, clears the rows the
 * last district's ticks filled (owner's ruling) and redraws the block; a school already in a row is
 * drawn ticked as a match, which an untick or a clear leaves alone (the row is not the tick's to blank).
 */
import type { InputEstimate } from '@vt-budget/model';

import {
  CAP_IN_USE_NOTE,
  SUGGESTIONS_HEADING,
  findRowByName,
  headingLine,
  helpLines,
  nextFreeRow,
  suggestionLine,
  suggestionNote,
  type SchoolYears,
  type SuggestedSchool,
} from './district-schools.ts';
import { moveRowEstimates, rowFieldOf, rowId, rowNumbers, shiftRow } from './small-school-rows.ts';
import type { RowsDocument, SchoolRows } from './small-school-rows-dom.ts';

/** The model page's id for the block (ModelWizardPage.astro). */
export const MODEL_SCHOOL_SUGGESTIONS = { container: 'small-school-suggestions' } as const;

export interface SuggestionsOptions {
  /** Id of the (hidden, empty) element the block is drawn in. */
  container: string;
  /** The small-school rows: a tick may make one, an untick may remove the last. */
  rows: Pick<SchoolRows, 'ensureRows' | 'rowCount' | 'removeLastRow'>;
  /** The page's estimate marks, by box id (what the share link's `est` param carries). */
  estimates: Map<string, InputEstimate>;
  /** The density box's number, or null when blank. */
  density: () => number | null;
  /** The year's small-school density ceiling (`weights.small_school.density_ceiling`), or null. */
  ceiling: () => number | null;
  /** A tick or an untick changed the boxes: recompute. */
  onChange: () => void;
  /** A box was filled by a tick (ids only), as the page's other suggestions report it. */
  onFieldSet?: (id: string) => void;
}

export interface SchoolSuggestions {
  /**
   * Draws the block for district `entity`'s schools (null: no district, after a reset). Another
   * district (or null) first clears the rows the last district's ticks filled, with one onChange. A
   * school already in a row shows ticked, as a match. The same district again keeps its ticks and
   * rows and only refreshes. No schools: the block hides and empties.
   */
  show(entity: string | null, schools: ReadonlyArray<SuggestedSchool>, years: SchoolYears): void;
  /** Redraws the help (density line) and which schools can still be ticked (every row in use). */
  refresh(): void;
  /** The visitor typed in the form (`target` is the input event's): a school row's enrollment loses its estimate mark, and the row its tick. Events from inside the block itself are ignored. */
  boxTyped(target: EventTarget | null): void;
  /** The visitor removed row `row`: estimate marks and ticks move up with the values. */
  rowRemoved(row: number): void;
}

const NAME = 'small-school-name';
const ENROLLMENT = 'small-school-enrollment';
const CAP_NOTE_ID = 'small-school-suggestions-cap';
const HEADING_ID = 'small-school-suggestions-heading';

export function mountSuggestions(doc: RowsDocument, opts: SuggestionsOptions): SchoolSuggestions {
  const block = doc.getElementById(opts.container);
  const box = (base: string, row: number): HTMLInputElement | null => doc.getElementById(rowId(base, row)) as HTMLInputElement | null;
  const names = (): string[] => rowNumbers().map((row) => box(NAME, row)?.value ?? '');
  const enrollments = (): string[] => rowNumbers().map((row) => box(ENROLLMENT, row)?.value ?? '');
  /** The first row a tick may fill (name and enrollment both blank), or null when there is none. */
  const freeRow = (): number | null => nextFreeRow(names(), enrollments());

  let schools: ReadonlyArray<SuggestedSchool> = [];
  let years: SchoolYears = null;
  /** The district the block was last drawn for (null: none, or after a reset). */
  let shownEntity: string | null = null;
  /**
   * Ticked schools: index in `schools` -> the row the tick is tied to, and whether the tick itself
   * filled that row (`owned`). A tick that found the school already in a row (typed, restored by a
   * shared link, or filled by another tick) is a match: unticking it changes nothing in the rows.
   */
  const ticks = new Map<number, { row: number; owned: boolean }>();
  let checks: HTMLInputElement[] = [];
  let help: HTMLElement | null = null;
  let capNote: HTMLElement | null = null;
  /**
   * The checkbox the visitor is clicking, from its `click` until its own `change` handler runs. A click
   * fires `input` (which bubbles to the form's listeners) before `change`; a redraw in between must not
   * set this box back, or the change handler would read the old state.
   */
  let clicking: HTMLInputElement | null = null;

  const el = <K extends keyof HTMLElementTagNameMap>(tag: K, text?: string): HTMLElementTagNameMap[K] => {
    const element = doc.createElement(tag);
    if (text !== undefined) element.textContent = text;
    return element;
  };

  /** Unties every tick on `row` (its schools show unticked). */
  const untieRow = (row: number): void => {
    for (const [i, t] of [...ticks]) if (t.row === row) ticks.delete(i);
  };

  const refresh = (): void => {
    if (!block || checks.length === 0) return;
    if (help) help.textContent = helpLines(opts.density(), opts.ceiling()).join(' ');
    const current = names();
    const full = freeRow() === null;
    let anyBlocked = false;
    checks.forEach((check, i) => {
      const tied = ticks.has(i);
      // At the cap a school can still be ticked if its name is already in a row (the tick finds it).
      const blocked = !tied && full && findRowByName(current, schools[i]?.name ?? '') === null;
      // The box being clicked keeps the state the visitor gave it until its change handler has run.
      if (check !== clicking) check.checked = tied;
      check.disabled = blocked;
      // Only a box the cap blocks points a screen reader at the cap note.
      if (blocked) check.setAttribute('aria-describedby', CAP_NOTE_ID);
      else check.removeAttribute('aria-describedby');
      anyBlocked ||= blocked;
    });
    if (capNote) {
      capNote.hidden = !anyBlocked;
      // No words while hidden, so the status region says nothing until the cap is reached.
      capNote.textContent = anyBlocked ? CAP_IN_USE_NOTE : '';
    }
  };

  const tick = (i: number): void => {
    const school = schools[i];
    if (!school) return;
    const current = names();
    const existing = findRowByName(current, school.name);
    if (existing !== null) {
      // Already in a row (typed, restored by a link, or another tick): a match, shown ticked; nothing added.
      ticks.set(i, { row: existing, owned: false });
      refresh();
      return;
    }
    const row = freeRow();
    if (row === null) {
      refresh();
      return;
    }
    opts.rows.ensureRows(row);
    const name = box(NAME, row);
    const enrollment = box(ENROLLMENT, row);
    if (name) name.value = school.name;
    if (enrollment) enrollment.value = school.enrollment === null ? '' : String(school.enrollment);
    const enrollmentId = rowId(ENROLLMENT, row);
    // A school with no figure is not an estimate: the visitor types its number.
    if (school.enrollment === null) opts.estimates.delete(enrollmentId);
    else opts.estimates.set(enrollmentId, { how: suggestionNote(years) });
    ticks.set(i, { row, owned: true });
    opts.onFieldSet?.(rowId(NAME, row));
    if (school.enrollment !== null) opts.onFieldSet?.(enrollmentId);
    refresh();
    opts.onChange();
  };

  const untick = (i: number): void => {
    const tied = ticks.get(i);
    if (tied === undefined) return;
    if (!tied.owned) {
      // A match: the row is the visitor's (or another tick's). Only the tick goes.
      ticks.delete(i);
      refresh();
      return;
    }
    const { row } = tied;
    untieRow(row);
    const name = box(NAME, row);
    const enrollment = box(ENROLLMENT, row);
    if (name) name.value = '';
    if (enrollment) enrollment.value = '';
    opts.estimates.delete(rowId(ENROLLMENT, row));
    // Only the last added row goes; a middle row stays blank, so the rows' ids never skip one.
    if (row >= 2 && row === opts.rows.rowCount()) opts.rows.removeLastRow();
    refresh();
    opts.onChange();
  };

  /**
   * Clears every row a tick filled (owner's ruling: a new district or a Start card takes them away):
   * blanks its two boxes and drops its estimate mark, then removes the last row if it was one of them
   * (a middle row stays blank, so the rows' ids never skip one). Rows the visitor typed, or that a
   * tick only matched, are left. One onChange for the whole clear, and none when nothing was cleared.
   */
  const clearOwnedRows = (): void => {
    const owned = [...new Set([...ticks.values()].filter((t) => t.owned).map((t) => t.row))];
    if (owned.length === 0) return;
    for (const row of owned) {
      const name = box(NAME, row);
      const enrollment = box(ENROLLMENT, row);
      if (name) name.value = '';
      if (enrollment) enrollment.value = '';
      opts.estimates.delete(rowId(ENROLLMENT, row));
    }
    const last = opts.rows.rowCount();
    if (last >= 2 && owned.includes(last)) opts.rows.removeLastRow();
    opts.onChange();
  };

  const show = (entity: string | null, next: ReadonlyArray<SuggestedSchool>, nextYears: SchoolYears): void => {
    // The same district again (a load-year change): keep every tick; only redraw what may have changed.
    if (entity !== null && entity === shownEntity) {
      refresh();
      return;
    }
    // Another district, or none (a Start card's reset): the rows the last district's ticks filled go.
    clearOwnedRows();
    shownEntity = entity;
    schools = next;
    years = nextYears;
    ticks.clear();
    checks = [];
    help = null;
    capNote = null;
    if (!block) return;
    block.textContent = '';
    const count = headingLine(next.length);
    block.hidden = count === null;
    if (count === null) return;

    const heading = el('h3', SUGGESTIONS_HEADING);
    heading.className = 'small-school-suggestions-heading';
    heading.setAttribute('id', HEADING_ID);
    heading.setAttribute('data-suggestions-heading', '');
    const countLine = el('p', count);
    countLine.className = 'field-help';
    countLine.setAttribute('data-suggestions-count', '');
    help = el('p');
    help.className = 'field-help';
    help.setAttribute('data-suggestions-help', '');
    const list = el('ul');
    list.className = 'small-school-suggestion-list';
    next.forEach((school, i) => {
      const item = el('li');
      const label = el('label');
      label.className = 'use-suggestion';
      const check = el('input');
      check.setAttribute('type', 'checkbox');
      check.setAttribute('data-suggested-school', String(i));
      check.addEventListener('click', () => {
        clicking = check;
      });
      check.addEventListener('change', () => {
        const wanted = check.checked;
        clicking = null;
        if (wanted) tick(i);
        else untick(i);
      });
      label.append(check, el('span', ` ${suggestionLine(school, nextYears)}`));
      item.append(label);
      list.append(item);
      checks.push(check);
    });
    capNote = el('p');
    capNote.className = 'field-help';
    capNote.setAttribute('id', CAP_NOTE_ID);
    capNote.setAttribute('role', 'status');
    capNote.setAttribute('data-suggestions-cap', '');
    capNote.hidden = true;
    block.setAttribute('role', 'group');
    block.setAttribute('aria-labelledby', HEADING_ID);
    block.append(heading, countLine, help, list, capNote);
    // A school already in a row when the block is drawn (typed, or restored by a shared link) shows ticked, as a match.
    const current = names();
    next.forEach((school, i) => {
      const row = findRowByName(current, school.name);
      if (row !== null) ticks.set(i, { row, owned: false });
    });
    refresh();
  };

  return {
    show,
    refresh,
    boxTyped(target: EventTarget | null): void {
      // A click in the block bubbles an `input` to the form too: that is no typing in a box.
      if (block && target && block.contains(target as Node)) return;
      const id = (target as Element | null)?.id ?? '';
      const at = rowFieldOf(id);
      if (at !== null) {
        // The box now holds the visitor's own number (or name), not the suggestion.
        if (at.field === 'enrollment') opts.estimates.delete(id);
        untieRow(at.row);
      }
      refresh();
    },
    rowRemoved(row: number): void {
      moveRowEstimates(opts.estimates, row);
      for (const [i, t] of [...ticks]) {
        const to = shiftRow(t.row, row);
        if (to === null) ticks.delete(i);
        else ticks.set(i, { row: to, owned: t.owned });
      }
      refresh();
    },
  };
}
