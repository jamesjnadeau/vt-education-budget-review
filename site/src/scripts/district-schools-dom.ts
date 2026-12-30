/**
 * The suggested small schools block: "Schools we found for this district" on Step 4 of /model, and
 * "Schools we found in the districts you picked" on /combiner (its schools grouped under each
 * district's name). One checkbox per suggested school (district-schools.ts decides which, and every
 * word). Ticking a school fills the first free small-school row (on /combiner its district list too)
 * and marks its enrollment box an estimate; unticking blanks that row again (and removes it when it is
 * the last added row, so ids never skip). This file only reads and writes the page; the rows
 * themselves are made and removed through the rows API (small-school-rows-dom.ts). Each page passes
 * its own ids (`MODEL_SCHOOL_SUGGESTIONS`, `COMBINER_SCHOOL_SUGGESTIONS`).
 *
 * Nothing is filled in without a tick. Another district on /model, or a Start card's reset, clears the
 * rows the last ticks filled (owner's ruling) and redraws the block. On /combiner a change of picks
 * clears only the tick-filled rows whose district is no longer picked (`keepsOwnedRow`; owner's ruling,
 * Phase 2): the others keep their ticks. A school already in a row is drawn ticked as a match, which an
 * untick or a clear leaves alone (the row is not the tick's to blank).
 */
import type { InputEstimate } from '@vt-budget/model';

import {
  CAP_IN_USE_NOTE,
  COMBINER_SUGGESTIONS_HEADING,
  SUGGESTIONS_HEADING,
  combinerHelpLines,
  findRowByName,
  headingLine,
  helpLines,
  nextFreeRow,
  suggestionLine,
  suggestionNote,
  type SchoolYears,
  type SuggestedSchool,
  type SuggestionTexts,
} from './district-schools.ts';
import { COMBINER_ROW_BOXES, MODEL_ROW_BOXES, moveRowEstimates, rowFieldOf, rowId, rowNumbers, shiftRow, type RowBoxes } from './small-school-rows.ts';
import type { RowsDocument, SchoolRows } from './small-school-rows-dom.ts';

/** The model page's id for the block (ModelWizardPage.astro). */
export const MODEL_SCHOOL_SUGGESTIONS = { container: 'small-school-suggestions' } as const;

/** The combiner page's block (CombinerWizardPage.astro): its ids, its rows' three boxes, and its words. */
export const COMBINER_SCHOOL_SUGGESTIONS = {
  container: 'combiner-school-suggestions',
  ids: { heading: 'combiner-school-suggestions-heading', capNote: 'combiner-school-suggestions-cap' },
  boxes: COMBINER_ROW_BOXES,
  texts: { heading: COMBINER_SUGGESTIONS_HEADING, help: combinerHelpLines },
} as const satisfies Partial<SuggestionsOptions>;

/** A school the block offers: on /combiner it also names the picked district it is in. */
export type OfferedSchool = SuggestedSchool & { district?: string };

export interface SuggestionsOptions {
  /** Id of the (hidden, empty) element the block is drawn in. */
  container: string;
  /** Ids the block gives its heading and its cap note. /model's when not given. */
  ids?: { heading: string; capNote: string };
  /** The rows' box ids. /model's when not given; with a district box a tick fills it too. */
  boxes?: RowBoxes;
  /** The block's heading and help. /model's when not given. */
  texts?: SuggestionTexts;
  /** The heading of the group a school is listed under (/combiner: its district's name). No groups when not given. */
  groupOf?: (school: OfferedSchool) => string;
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
  /**
   * Whether a draw for another district (or set of picks) keeps the row a tick filled for `school`, with its
   * tick, its boxes and its estimate mark. /combiner: while the school's district is still a ready pick. Not
   * given: no row is kept, so a new district or a Start card clears every tick-filled row (/model's rule).
   */
  keepsOwnedRow?: (school: OfferedSchool) => boolean;
}

export interface SchoolSuggestions {
  /**
   * Draws the block for district `entity`'s schools (null: no district, after a reset). Another
   * district (or null) first clears the rows the last district's ticks filled, with one onChange,
   * except the rows `keepsOwnedRow` keeps (their ticks carry over to the new draw). A
   * school already in a row shows ticked, as a match. The same district again keeps its ticks and
   * rows and only refreshes. No schools: the block hides and empties.
   */
  show(entity: string | null, schools: ReadonlyArray<OfferedSchool>, years: SchoolYears): void;
  /** Redraws the help (density line) and which schools can still be ticked (every row in use). */
  refresh(): void;
  /** The visitor typed in the form (`target` is the input event's): a school row's enrollment loses its estimate mark, and the row its tick. Events from inside the block itself are ignored. */
  boxTyped(target: EventTarget | null): void;
  /** The visitor removed row `row`: estimate marks and ticks move up with the values. */
  rowRemoved(row: number): void;
}

/** /model's ids for the block's heading and cap note. */
const MODEL_IDS = { heading: 'small-school-suggestions-heading', capNote: 'small-school-suggestions-cap' } as const;
/** /model's words. */
const MODEL_TEXTS: SuggestionTexts = { heading: SUGGESTIONS_HEADING, help: helpLines };

export function mountSuggestions(doc: RowsDocument, opts: SuggestionsOptions): SchoolSuggestions {
  const block = doc.getElementById(opts.container);
  const boxes: RowBoxes = opts.boxes ?? MODEL_ROW_BOXES;
  const NAME = boxes.name;
  const ENROLLMENT = boxes.enrollment;
  const DISTRICT = boxes.district;
  const { heading: HEADING_ID, capNote: CAP_NOTE_ID } = opts.ids ?? MODEL_IDS;
  const texts = opts.texts ?? MODEL_TEXTS;
  const box = (base: string, row: number): HTMLInputElement | null => doc.getElementById(rowId(base, row)) as HTMLInputElement | null;
  const names = (): string[] => rowNumbers().map((row) => box(NAME, row)?.value ?? '');
  const enrollments = (): string[] => rowNumbers().map((row) => box(ENROLLMENT, row)?.value ?? '');
  const districts = (): string[] => (DISTRICT === undefined ? [] : rowNumbers().map((row) => box(DISTRICT, row)?.value ?? ''));
  /** The first row a tick may fill (every box blank), or null when there is none. */
  const freeRow = (): number | null => nextFreeRow(names(), enrollments(), districts());
  /**
   * The rows' names as they can match `school`: on a page whose rows name a district, a row in another
   * district is no match (two districts may each have an "Oak School"); a row with no district chosen is.
   */
  const namesFor = (school: OfferedSchool | undefined): string[] => {
    const all = names();
    if (DISTRICT === undefined || school?.district === undefined) return all;
    const inRow = districts();
    return all.map((name, i) => ((inRow[i] ?? '') === '' || inRow[i] === school.district ? name : ''));
  };
  /** Blanks a row's boxes (name, enrollment and the district list where there is one). */
  const blankRow = (row: number): void => {
    for (const base of [NAME, ENROLLMENT, ...(DISTRICT === undefined ? [] : [DISTRICT])]) {
      const el = box(base, row);
      if (el) el.value = '';
    }
  };

  let schools: ReadonlyArray<OfferedSchool> = [];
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
    if (help) help.textContent = texts.help(opts.density(), opts.ceiling()).join(' ');
    const full = freeRow() === null;
    let anyBlocked = false;
    checks.forEach((check, i) => {
      const tied = ticks.has(i);
      // At the cap a school can still be ticked if its name is already in a row (the tick finds it).
      const blocked = !tied && full && findRowByName(namesFor(schools[i]), schools[i]?.name ?? '') === null;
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
    const existing = findRowByName(namesFor(school), school.name);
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
    // On /combiner the row's district list takes the school's district (the list already holds the picks).
    const district = DISTRICT === undefined || school.district === undefined ? null : box(DISTRICT, row);
    if (district && school.district !== undefined) district.value = school.district;
    const enrollmentId = rowId(ENROLLMENT, row);
    // A school with no figure is not an estimate: the visitor types its number.
    if (school.enrollment === null) opts.estimates.delete(enrollmentId);
    else opts.estimates.set(enrollmentId, { how: suggestionNote(years) });
    ticks.set(i, { row, owned: true });
    opts.onFieldSet?.(rowId(NAME, row));
    if (school.enrollment !== null) opts.onFieldSet?.(enrollmentId);
    if (district && DISTRICT !== undefined) opts.onFieldSet?.(rowId(DISTRICT, row));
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
    blankRow(row);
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
   * A row the page keeps (`keepsOwnedRow`) has had its tick taken out of `ticks` first, so it stays.
   */
  const clearOwnedRows = (): void => {
    const owned = [...new Set([...ticks.values()].filter((t) => t.owned).map((t) => t.row))];
    if (owned.length === 0) return;
    for (const row of owned) {
      blankRow(row);
      opts.estimates.delete(rowId(ENROLLMENT, row));
    }
    const last = opts.rows.rowCount();
    if (last >= 2 && owned.includes(last)) opts.rows.removeLastRow();
    opts.onChange();
  };

  const show = (entity: string | null, next: ReadonlyArray<OfferedSchool>, nextYears: SchoolYears): void => {
    // The same district again (a load-year change): keep every tick; only redraw what may have changed.
    if (entity !== null && entity === shownEntity) {
      refresh();
      return;
    }
    // Another district, or none (a Start card's reset): the rows the last ticks filled go, except those the
    // page keeps (/combiner: a school whose district is still picked). A kept row's tick is set aside so the
    // clear passes it by, and is tied again after the redraw, below.
    const kept: Array<{ school: OfferedSchool; row: number }> = [];
    for (const [i, t] of [...ticks]) {
      const school = schools[i];
      if (!t.owned || school === undefined || opts.keepsOwnedRow?.(school) !== true) continue;
      kept.push({ school, row: t.row });
      ticks.delete(i);
    }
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

    const heading = el('h3', texts.heading);
    heading.className = 'small-school-suggestions-heading';
    heading.setAttribute('id', HEADING_ID);
    heading.setAttribute('data-suggestions-heading', '');
    const countLine = el('p', count);
    countLine.className = 'field-help';
    countLine.setAttribute('data-suggestions-count', '');
    help = el('p');
    help.className = 'field-help';
    help.setAttribute('data-suggestions-help', '');
    // One list, or (with groupOf) one list per group under its heading, in the schools' order.
    const lists: HTMLElement[] = [];
    let list: HTMLElement | null = null;
    let group: string | null = null;
    next.forEach((school, i) => {
      const groupName = opts.groupOf?.(school) ?? null;
      if (list === null || groupName !== group) {
        group = groupName;
        if (groupName !== null) {
          const groupHeading = el('h4', groupName);
          groupHeading.className = 'small-school-suggestions-group';
          lists.push(groupHeading);
        }
        list = el('ul');
        list.className = 'small-school-suggestion-list';
        lists.push(list);
      }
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
      (list as HTMLElement).append(item);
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
    block.append(heading, countLine, help, ...lists, capNote);
    // A school already in a row when the block is drawn (typed, or restored by a shared link) shows ticked, as a match.
    next.forEach((school, i) => {
      const row = findRowByName(namesFor(school), school.name);
      if (row !== null) ticks.set(i, { row, owned: false });
    });
    // A row kept from the last draw is still its tick's own: unticking the school blanks it, as before.
    for (const { school, row } of kept) {
      const i = next.findIndex((s) => s.name === school.name && s.district === school.district);
      if (i >= 0) ticks.set(i, { row, owned: true });
    }
    refresh();
  };

  return {
    show,
    refresh,
    boxTyped(target: EventTarget | null): void {
      // A click in the block bubbles an `input` to the form too: that is no typing in a box.
      if (block && target && block.contains(target as Node)) return;
      const id = (target as Element | null)?.id ?? '';
      const at = rowFieldOf(id, boxes);
      if (at !== null) {
        // The box now holds the visitor's own number (or name, or district), not the suggestion.
        if (at.field === 'enrollment') opts.estimates.delete(id);
        untieRow(at.row);
      }
      refresh();
    },
    rowRemoved(row: number): void {
      moveRowEstimates(opts.estimates, row, boxes);
      for (const [i, t] of [...ticks]) {
        const to = shiftRow(t.row, row);
        if (to === null) ticks.delete(i);
        else ticks.set(i, { row: to, owned: t.owned });
      }
      refresh();
    },
  };
}
