/**
 * The math box on each wizard step: the step's formula rows drawn as term
 * chips, in the look of the design mockup.
 *
 * The markup is built as a string by pure functions (tested in node); the DOM
 * part only swaps it in and passes clicks back to the page.
 *
 * Chips: a number the reader typed is a button tied to its box (it lights up
 * while the box has focus, and a click goes to the box); a number from the law
 * is a dashed chip citing the law; a number worked out on an earlier step is a
 * green button that goes back to that step; the row's result is green.
 */

import type { StepKey } from '@vt-budget/model';

import { blankBoxesLine, type FormulaRow, type Term } from './formula.ts';
import type { FocusView } from './math-focus.ts';
import { FULL_STEP_SET, type StepSet } from './page-steps.ts';
import { STATUS_CLASS, STATUS_LABEL } from './status.ts';
import { LAW_GLOSS, MODEL_MAPS, type FormulaMaps } from './steps.ts';

const KIND_CLASS: Record<Term['kind'], string> = { input: 'c in', law: 'c law', carried: 'c carry', local: 'c', data: 'c data' };

/** The chip's classes: its kind, plus `na` when it has no value. */
export function chipClass(term: Term): string {
  return KIND_CLASS[term.kind] + (term.value === null ? ' na' : '');
}

const HINT_TEXT: Partial<Record<NonNullable<FormulaRow['hint']>, string>> = {
  clamped_at_0: 'This is never below 0. If spending is under the line, nothing is added.',
  rounded: 'Rounded to 3 decimal places.',
  rounded_up: 'Rounded up to a whole dollar, as the law says.',
  // State practice, not law: never say "the law" here.
  state_rounded_4: 'The State rounds this to 4 decimal places.',
  state_rounded_dollar: 'The State rounds this to a whole dollar.',
};

/** Statuses the row shows with a Show-the-work tag. A blank box has its Needs line instead; an estimate has its own tag. */
const NO_STATUS_TAG: ReadonlySet<FormulaRow['status']> = new Set(['ok', 'missing_input', 'estimated']);

export function esc(text: string): string {
  return text.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c] as string);
}

const capital = (text: string): string => text.charAt(0).toUpperCase() + text.slice(1);

/** The entry of `mathMarkup`'s `open` set that keeps a row's fold open (a bare row key keeps its legal words open). */
export const foldOpenKey = (key: string): string => `${key} fold`;

/** "a", "a and b", "a, b and c". */
function inWords(parts: readonly string[]): string {
  if (parts.length < 2) return parts.join('');
  return `${parts.slice(0, -1).join(', ')} and ${parts[parts.length - 1]}`;
}

function termMarkup(term: Term, row: FormulaRow, lit: string | null, set: StepSet, maps: FormulaMaps): string {
  const box = term.kind === 'input' ? term.box : term.kind === 'law' ? (maps.pickedBy?.[row.key] ?? null) : null;
  const cls = chipClass(term) + (box !== null && box === lit ? ' lit' : '');
  let small = esc(term.name);
  let title: string | null = null;
  let label = `${term.text} ${term.name}`;
  let attrs = '';
  if (box !== null) attrs = ` data-chip="${esc(box)}"`;
  if (term.kind === 'input' && box !== null) {
    title = `Your number in “${maps.boxLabel[box] ?? box}”. Click to go to the box.`;
    label += `: go to the box “${maps.boxLabel[box] ?? box}”`;
  } else if (term.kind === 'law') {
    title = `From the law: ${citationText(term.citation)}`;
    label += `, from the law: ${citationText(term.citation)}`;
    if (box !== null) {
      title += `. Picked by the number of people per square mile you gave. Click to go to that box.`;
      label += `. Picked by the number of people per square mile you gave: go to that box`;
    } else {
      // A click opens the row's "In legal words", where the law line is.
      attrs = ' data-law';
      title += '. Click to see it under the math.';
    }
  } else if (term.kind === 'data') {
    // A figure from a public series: shown with its source, never a button (it is not the reader's box,
    // not the law, and not a step to go back to). The row's "Source:" line repeats the credit as text.
    title = term.source === '' ? 'From a public source. The numbers are not there right now.' : `From a public source: ${term.source}`;
  } else if (term.kind === 'carried') {
    // A number worked out on a step this page does not have (the new page has no Result step) is a
    // plain chip: nowhere to go back to, so no link, no title and no step number.
    const n = set.numberOf(term.fromStep);
    if (n > 0) {
      attrs = ` data-goto="${esc(term.fromStep)}"`;
      title = `Worked out on step ${n}: ${set.titleOf(term.fromStep)}. Click to go back to it.`;
      label += `, from step ${n}: go back to step ${n}`;
      small += ` · step ${n}`;
    }
  }
  const inner = `${esc(term.text)}<small>${small}</small>`;
  const titled = title === null ? '' : ` title="${esc(title)}"`;
  const chip =
    attrs !== ''
      ? `<button type="button" class="${cls}"${attrs}${titled} aria-label="${esc(label)}">${inner}</button>`
      : `<span class="${cls}"${titled}>${inner}</span>`;
  const unverified = term.kind === 'law' && !term.verified ? ' <span class="tag unverified">not verified</span>' : '';
  return chip + unverified;
}

/**
 * A citation as the page shows it, with a plain gloss for a Vermont statute:
 * "16 V.S.A. § 4010(d)(2) (Vermont law, title 16, section 4010)".
 */
export function citationText(citation: string): string {
  if (citation.trim() === '') return 'no citation on file';
  // The example set's numbers are made up; its citation says so in test-fixture words.
  if (citation.startsWith('SYNTHETIC TEST FIXTURE')) return 'the example, not Vermont law (a made-up number)';
  const statute = /^(\d+) V\.S\.A\. § (\d+)/.exec(citation);
  return statute ? `${citation} (Vermont law, title ${statute[1]}, section ${statute[2]})` : citation;
}

/** One "Law:" line per number from the law in the row, so its citation can be read without a mouse. */
function lawLines(row: FormulaRow): string {
  return row.terms
    .map((t) =>
      t.kind === 'law'
        ? `<p class="wizard-law" tabindex="-1">Law: ${esc(t.name)} (${esc(t.text)}) comes from ${esc(citationText(t.citation))}` +
          `${t.verified ? '' : ' (not verified yet)'}.${t.key !== null && LAW_GLOSS[t.key] ? ` ${esc(LAW_GLOSS[t.key] as string)}` : ''}</p>`
        : '',
    )
    .join('');
}

/** One "Source:" line per figure from a public series in the row, so the credit reads without a mouse. */
function dataLines(row: FormulaRow): string {
  return [...new Set(row.terms.flatMap((t) => (t.kind === 'data' && t.source !== '' ? [t.source] : [])))]
    .map((source) => `<p class="wizard-data">Source: ${esc(source)}.</p>`)
    .join('');
}

/** The Needs line. A blank box on another step gets a "Go to step N" link after its name. */
function needsMarkup(row: FormulaRow, step: StepKey, set: StepSet, maps: FormulaMaps): string {
  if (row.needs === null) return '';
  if (row.blankBoxes.length === 0) return `<p class="wizard-need">Needs: ${esc(row.needs)}</p>`;
  const line = blankBoxesLine(
    row.blankBoxes,
    (label, box) => {
      const at = set.stepOfBox.get(box);
      if (at === undefined || at === step) return esc(label);
      // The page's own numbering; a box on a step the page lacks gets its name and no link.
      const n = set.numberOf(at);
      if (n === 0) return esc(label);
      return `${esc(label)} (${gotoBoxButton(box, n, maps)})`;
    },
    maps,
  );
  return `<p class="wizard-need">Needs: ${line}</p>`;
}

/** A "Go to step N" button that takes the reader to a box on step N. */
export function gotoBoxButton(box: string, n: number, maps: FormulaMaps = MODEL_MAPS): string {
  const label = `Go to step ${n}, the box “${maps.boxLabel[box] ?? box}”`;
  return `<button type="button" class="wizard-goto" data-goto-box="${esc(box)}" aria-label="${esc(label)}">Go to step ${n}</button>`;
}

function bodyMarkup(row: FormulaRow, lit: string | null, open: ReadonlySet<string>, set: StepSet, maps: FormulaMaps): string {
  const terms = row.terms.map((t) => termMarkup(t, row, lit, set, maps));
  switch (row.operator) {
    case 'value':
      return '';
    case 'average':
      return `average of ${inWords(terms)}<span class="op">=</span>`;
    case 'larger':
      return `the larger of ${inWords(terms)}<span class="op">=</span>`;
    case 'smaller':
      return `the smaller of ${inWords(terms)}<span class="op">=</span>`;
    default: {
      const sum = terms.join(`<span class="op">${row.operator}</span>`);
      if (row.foldNoun === undefined) return `${sum}<span class="op">=</span>`;
      // A long sum (the members of a group) folds: "sum of 3 districts" opens to the terms.
      const summary = `sum of ${row.terms.length} ${esc(row.foldNoun)}`;
      return `<details class="wizard-fold"${open.has(foldOpenKey(row.key)) ? ' open' : ''}><summary>${summary}</summary>${sum}</details><span class="op">=</span>`;
    }
  }
}

function rowMarkup(
  row: FormulaRow,
  step: StepKey,
  lit: string | null,
  open: ReadonlySet<string>,
  set: StepSet,
  maps: FormulaMaps,
  extraClass = '',
): string {
  const result = `<span class="c res${row.resultValue === null ? ' na' : ''}">${esc(row.resultText)}</span>`;
  const range = row.rangeText !== null ? ` <span class="wizard-range">range ${esc(row.rangeText)}</span>` : '';
  // A Needs line naming blank boxes is the plain reason; the engine's status for the same gap
  // ("not computable from public data", "blocked: figure not published") would contradict it.
  const status =
    NO_STATUS_TAG.has(row.status) || row.blankBoxes.length > 0
      ? ''
      : ` <span class="tag ${STATUS_CLASS[row.status]}">${esc(STATUS_LABEL[row.status])}</span>`;
  const estimate = row.estimated || row.status === 'estimated' ? ' <span class="tag estimated">estimate</span>' : '';
  const badges = row.badges.map((b) => ` <span class="badge">✓ ${esc(b)}</span>`).join('');
  const lines = [
    row.hint !== null && HINT_TEXT[row.hint] !== undefined ? `<p class="wizard-hint">${HINT_TEXT[row.hint]}</p>` : '',
    row.estimateNote !== null ? `<p class="wizard-estimate">${esc(row.estimateNote)}</p>` : '',
    dataLines(row),
    needsMarkup(row, step, set, maps),
  ].join('');
  // A row with no value has its Needs line instead of the engine's explanation, which calls a
  // blank box "not published" (wrong for a box the reader left empty). The law lines stay.
  const explain = row.resultValue === null ? '' : `<p>${esc(row.explanation)}</p>`;
  const law = lawLines(row);
  let words = '';
  if (row.operator === 'value') {
    words = explain === '' ? '' : `<p class="wizard-explain">${esc(row.explanation)}</p>`;
  } else if (explain !== '' || law !== '') {
    // The engine's explanation is legal wording, so the summary says so (the plain lines sit above it).
    const summary = explain !== '' ? 'In legal words' : 'From the law';
    words = `<details class="wizard-why"${open.has(row.key) ? ' open' : ''}><summary>${summary}</summary>${explain}${law}</details>`;
  }
  // A fold is a <details>, which cannot sit inside a <p>, so a fold row's line is a <div>.
  const eq = row.foldNoun === undefined ? 'p' : 'div';
  return (
    `<div class="wizard-row${extraClass}" data-row="${esc(row.key)}">` +
    `<p class="wizard-row-name">${esc(capital(row.name))}</p>` +
    `<${eq} class="wizard-eq">${bodyMarkup(row, lit, open, set, maps)}${result}${range}${status}${estimate}${badges}</${eq}>` +
    lines +
    words +
    '</div>'
  );
}

const LEGEND =
  '<p class="wizard-legend"><span class="c in lit">yellow</span> lights up when you click its box · ' +
  '<span class="c law">dashed</span> a number from the law · ' +
  '<span class="c carry">green</span> a worked-out number (click one from an earlier step to go back)</p>';

const MATH_TITLE = '<h3 class="wizard-math-title">The math, with your numbers plugged in</h3>';

/** The words of the link under a narrowed math box, and of the line that says what the box is narrowed to. */
const MORE_LINK = 'Show me all the math steps';
const LESS_LINK = 'Show only the math for this box';

/**
 * A box the reader selected, and what `focusView` made of it. When the view is
 * not narrowed the markup is the same as with no focus at all.
 */
export interface MathFocusDraw {
  readonly view: FocusView;
  readonly selected: string;
  readonly showAll: boolean;
}

/** `/model/`'s focus argument to `renderMath`: the drawn focus and the link's action. */
export interface MathFocus {
  readonly draw: MathFocusDraw;
  readonly onToggleAll: () => void;
}

/**
 * The sixth argument of `mathMarkup`/`renderMath` is either a page's `maps`
 * (the combiner) or `/model/`'s focus (then the maps are `MODEL_MAPS`); a
 * seventh argument carries the focus when maps come first. A focus object has
 * `view` (draw) or `draw` (render); `FormulaMaps` has neither.
 */
function isMaps(arg: FormulaMaps | object | undefined): arg is FormulaMaps {
  return arg !== undefined && 'boxLabel' in arg;
}

/**
 * The whole math box for one step. `lit` is the id of the box that has focus
 * (its chips light up); `open` holds the row keys whose "In legal words" the
 * reader has opened, and `foldOpenKey(key)` for each open fold, so a redraw
 * keeps them open. Box ids, labels and names come from the page's `maps`.
 * `focus`, when its view is narrowed, draws only the rows the selected box
 * feeds (or all of them, the others dimmed, when the reader asked), with a
 * line saying so and the link.
 */
export function mathMarkup(
  rows: readonly FormulaRow[],
  step: StepKey,
  lit: string | null,
  open: ReadonlySet<string>,
  set?: StepSet,
  focus?: MathFocusDraw,
): string;
export function mathMarkup(
  rows: readonly FormulaRow[],
  step: StepKey,
  lit: string | null,
  open: ReadonlySet<string>,
  set: StepSet | undefined,
  maps: FormulaMaps,
  focus?: MathFocusDraw,
): string;
export function mathMarkup(
  rows: readonly FormulaRow[],
  step: StepKey,
  lit: string | null,
  open: ReadonlySet<string>,
  set: StepSet = FULL_STEP_SET,
  mapsOrFocus?: FormulaMaps | MathFocusDraw,
  lastFocus?: MathFocusDraw,
): string {
  const maps = isMaps(mapsOrFocus) ? mapsOrFocus : MODEL_MAPS;
  const focus = isMaps(mapsOrFocus) ? lastFocus : mapsOrFocus;
  const narrowed = focus !== undefined && focus.view.narrowed;
  const drawn = narrowed ? focus.view.shown : rows;
  const body =
    drawn.length > 0
      ? drawn
          .map((r) => {
            const mark = !narrowed ? '' : focus.view.related.has(r.nodeId) ? ' rel' : ' dim';
            return rowMarkup(r, step, lit, open, set, maps, mark);
          })
          .join('')
      : '<p class="wizard-math-empty">Nothing to work out on this step for the numbers you gave.</p>';
  if (!narrowed) return `${MATH_TITLE}${body}${LEGEND}`;
  const label = maps.boxLabel[focus.selected] ?? focus.selected;
  const link = focus.showAll ? LESS_LINK : `${MORE_LINK} (${focus.view.hiddenCount} more)`;
  return (
    MATH_TITLE +
    `<p class="wizard-math-for">Math that uses “${esc(label)}”</p>${body}` +
    `<p class="wizard-more"><button type="button" class="wizard-more-btn" data-show-all>${link}</button></p>${LEGEND}`
  );
}

/**
 * A math box with no rows: a page whose math did not run says why, one Needs
 * line each. The lines are markup already (escaped text, “Go to step N” buttons).
 */
export function mathNoteMarkup(lines: readonly string[]): string {
  return MATH_TITLE + lines.map((line) => `<p class="wizard-need">${line}</p>`).join('');
}

/** Draw `mathNoteMarkup` in a math box; a “Go to step N” button calls `onFocusBox` with its box. */
export function renderMathNote(container: HTMLElement, lines: readonly string[], onFocusBox: (id: string) => void): void {
  container.innerHTML = mathNoteMarkup(lines);
  container.onclick = (event) => {
    const id = event.target instanceof Element ? event.target.closest<HTMLElement>('[data-goto-box]')?.dataset.gotoBox : undefined;
    if (id !== undefined) onFocusBox(id);
  };
}

/** Light the chips tied to one box (or none), across the page. */
export function lightChips(root: ParentNode, box: string | null): void {
  for (const chip of root.querySelectorAll<HTMLElement>('[data-chip]')) chip.classList.toggle('lit', chip.dataset.chip === box);
}

/**
 * Draw a step's math box (`container` carries `data-math="<step>"`). A redraw
 * keeps the open explanations and folds, and the lit chips. A click on a carried chip
 * calls `onGoto` with its step; a click on a chip tied to a box, or on a "Go
 * to step N" link, calls `onFocusBox` with the box id; a click on a law chip
 * opens the row's explanation and moves focus to the law line; a click on the
 * "Show me all the math steps" link calls `focus.onToggleAll`. The sixth
 * argument is the page's `maps` or `/model/`'s focus, as in `mathMarkup`.
 */
export function renderMath(
  container: HTMLElement,
  rows: FormulaRow[],
  onGoto: (stepKey: StepKey) => void,
  onFocusBox: (id: string) => void,
  set?: StepSet,
  focus?: MathFocus,
): void;
export function renderMath(
  container: HTMLElement,
  rows: FormulaRow[],
  onGoto: (stepKey: StepKey) => void,
  onFocusBox: (id: string) => void,
  set: StepSet | undefined,
  maps: FormulaMaps,
  focus?: MathFocus,
): void;
export function renderMath(
  container: HTMLElement,
  rows: FormulaRow[],
  onGoto: (stepKey: StepKey) => void,
  onFocusBox: (id: string) => void,
  set: StepSet = FULL_STEP_SET,
  mapsOrFocus?: FormulaMaps | MathFocus,
  lastFocus?: MathFocus,
): void {
  const maps = isMaps(mapsOrFocus) ? mapsOrFocus : MODEL_MAPS;
  const focus = isMaps(mapsOrFocus) ? lastFocus : mapsOrFocus;
  const open = new Set<string>();
  for (const details of container.querySelectorAll('details[open]')) {
    const key = details.closest<HTMLElement>('[data-row]')?.dataset.row;
    if (key !== undefined) open.add(details.classList.contains('wizard-fold') ? foldOpenKey(key) : key);
  }
  const active = document.activeElement;
  const lit = active instanceof HTMLElement && active.id !== '' ? active.id : null;
  container.innerHTML = mathMarkup(rows, container.dataset.math as StepKey, lit, open, set, maps, focus?.draw);
  container.onclick = (event) => {
    const target = event.target instanceof Element ? event.target : null;
    if (target?.closest('[data-show-all]')) {
      focus?.onToggleAll();
      return;
    }
    const goto = target?.closest<HTMLElement>('[data-goto]')?.dataset.goto;
    if (goto !== undefined) {
      onGoto(goto as StepKey);
      return;
    }
    const law = target?.closest<HTMLElement>('[data-law]');
    if (law) {
      const row = law.closest<HTMLElement>('[data-row]');
      const details = row?.querySelector<HTMLDetailsElement>('details.wizard-why');
      if (details) details.open = true;
      const index = [...(row?.querySelectorAll('[data-law], [data-chip].law') ?? [])].indexOf(law);
      row?.querySelectorAll<HTMLElement>('.wizard-law')[index]?.focus();
      return;
    }
    const box = target?.closest<HTMLElement>('[data-goto-box], [data-chip]');
    const id = box?.dataset.gotoBox ?? box?.dataset.chip;
    if (id !== undefined) onFocusBox(id);
  };
}
