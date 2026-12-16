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

import { STATUS_CLASS, STATUS_LABEL } from '../model-tool.ts';
import type { FormulaRow, Term } from './formula.ts';
import { BOX_LABEL, WIZARD_STEPS } from './steps.ts';

const KIND_CLASS: Record<Term['kind'], string> = { input: 'c in', law: 'c law', carried: 'c carry', local: 'c' };

/** The chip's classes: its kind, plus `na` when it has no value. */
export function chipClass(term: Term): string {
  return KIND_CLASS[term.kind] + (term.value === null ? ' na' : '');
}

/**
 * A law number that a box picks, by the row it sits in. The density box feeds
 * no node of its own (the engine reads the band straight from it), so without
 * this a filled density box would light no chip at all. The sparsity weight
 * from the law is the number it picks, so that chip stands for the box.
 */
const PICKED_BY: Record<string, string> = { 'sparse.weight': 'density' };

const HINT_TEXT: Partial<Record<NonNullable<FormulaRow['hint']>, string>> = {
  clamped_at_0: 'This is never below 0. If spending is under the line, nothing is added.',
  rounded: 'Rounded to 3 decimal places.',
};

/** Statuses the row shows with a Show-the-work tag. A blank box has its Needs line instead; an estimate has its own tag. */
const NO_STATUS_TAG: ReadonlySet<FormulaRow['status']> = new Set(['ok', 'missing_input', 'estimated']);

function esc(text: string): string {
  return text.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c] as string);
}

const capital = (text: string): string => text.charAt(0).toUpperCase() + text.slice(1);

function stepNumber(step: StepKey): number {
  return WIZARD_STEPS.findIndex((s) => s.id === step) + 1;
}

/** "a", "a and b", "a, b and c". */
function inWords(parts: readonly string[]): string {
  if (parts.length < 2) return parts.join('');
  return `${parts.slice(0, -1).join(', ')} and ${parts[parts.length - 1]}`;
}

function termMarkup(term: Term, row: FormulaRow, lit: string | null): string {
  const box = term.kind === 'input' ? term.box : term.kind === 'law' ? (PICKED_BY[row.key] ?? null) : null;
  const cls = chipClass(term) + (box !== null && box === lit ? ' lit' : '');
  let small = esc(term.name);
  let title: string | null = null;
  let attrs = '';
  if (box !== null) attrs = ` data-chip="${esc(box)}"`;
  if (term.kind === 'input' && box !== null) {
    title = `Your number in “${BOX_LABEL[box] ?? box}”. Click to go to the box.`;
  } else if (term.kind === 'law') {
    title = `From the law: ${term.citation}`;
    if (box !== null) title += `. Picked by the number of people per square mile you gave. Click to go to that box.`;
  } else if (term.kind === 'carried') {
    const n = stepNumber(term.fromStep);
    attrs = ` data-goto="${esc(term.fromStep)}"`;
    title = `Worked out on step ${n}: ${WIZARD_STEPS[n - 1]?.title ?? ''}. Click to go back to it.`;
    small += ` · step ${n}`;
  }
  const inner = `${esc(term.text)}<small>${small}</small>`;
  const titled = title === null ? '' : ` title="${esc(title)}"`;
  const chip =
    attrs !== ''
      ? `<button type="button" class="${cls}"${attrs}${titled}>${inner}</button>`
      : `<span class="${cls}"${titled}>${inner}</span>`;
  const unverified = term.kind === 'law' && !term.verified ? ' <span class="tag unverified">not verified</span>' : '';
  return chip + unverified;
}

function bodyMarkup(row: FormulaRow, lit: string | null): string {
  const terms = row.terms.map((t) => termMarkup(t, row, lit));
  switch (row.operator) {
    case 'value':
      return '';
    case 'average':
      return `average of ${inWords(terms)}<span class="op">=</span>`;
    case 'larger':
      return `the larger of ${inWords(terms)}<span class="op">=</span>`;
    default:
      return `${terms.join(`<span class="op">${row.operator}</span>`)}<span class="op">=</span>`;
  }
}

function rowMarkup(row: FormulaRow, lit: string | null, open: ReadonlySet<string>): string {
  const result = `<span class="c res${row.resultValue === null ? ' na' : ''}">${esc(row.resultText)}</span>`;
  const range = row.rangeText !== null ? ` <span class="wizard-range">range ${esc(row.rangeText)}</span>` : '';
  // A Needs line naming blank boxes is the plain reason; the engine's status for the same gap
  // ("not computable from public data", "blocked: figure not published") would contradict it.
  const blankNamed = row.needs !== null && /\b(is|are) blank$/.test(row.needs);
  const status =
    NO_STATUS_TAG.has(row.status) || blankNamed
      ? ''
      : ` <span class="tag ${STATUS_CLASS[row.status]}">${esc(STATUS_LABEL[row.status])}</span>`;
  const estimate = row.estimated || row.status === 'estimated' ? ' <span class="tag estimated">estimate</span>' : '';
  const badges = row.badges.map((b) => ` <span class="badge">✓ ${esc(b)}</span>`).join('');
  const lines = [
    row.hint !== null && HINT_TEXT[row.hint] !== undefined ? `<p class="wizard-hint">${HINT_TEXT[row.hint]}</p>` : '',
    row.estimateNote !== null ? `<p class="wizard-estimate">${esc(row.estimateNote)}</p>` : '',
    row.needs !== null ? `<p class="wizard-need">Needs: ${esc(row.needs)}</p>` : '',
  ].join('');
  // A row with no value has its Needs line instead: the engine's explanation of a missing value
  // calls a blank box "not published", which is wrong for a box the reader left empty.
  const words =
    row.resultValue === null
      ? ''
      : row.operator === 'value'
      ? `<p class="wizard-explain">${esc(row.explanation)}</p>`
      : `<details class="wizard-why"${open.has(row.key) ? ' open' : ''}><summary>In plain words</summary><p>${esc(row.explanation)}</p></details>`;
  return (
    `<div class="wizard-row" data-row="${esc(row.key)}">` +
    `<p class="wizard-row-name">${esc(capital(row.name))}</p>` +
    `<p class="wizard-eq">${bodyMarkup(row, lit)}${result}${range}${status}${estimate}${badges}</p>` +
    lines +
    words +
    '</div>'
  );
}

const LEGEND =
  '<p class="wizard-legend"><span class="c in lit">yellow</span> lights up when you click its box · ' +
  '<span class="c law">dashed</span> a number from the law · ' +
  '<span class="c carry">green</span> worked out on an earlier step (click it to go back)</p>';

/**
 * The whole math box for one step. `lit` is the id of the box that has focus
 * (its chips light up); `open` holds the row keys whose "In plain words" the
 * reader has opened, so a redraw keeps them open.
 */
export function mathMarkup(rows: readonly FormulaRow[], lit: string | null, open: ReadonlySet<string>): string {
  const body =
    rows.length > 0
      ? rows.map((r) => rowMarkup(r, lit, open)).join('')
      : '<p class="wizard-math-empty">Nothing to work out on this step for the numbers you gave.</p>';
  return `<h3 class="wizard-math-title">The math, with your numbers plugged in</h3>${body}${LEGEND}`;
}

/** Light the chips tied to one box (or none), across the page. */
export function lightChips(root: ParentNode, box: string | null): void {
  for (const chip of root.querySelectorAll<HTMLElement>('[data-chip]')) chip.classList.toggle('lit', chip.dataset.chip === box);
}

/**
 * Draw a step's math box (`container` carries `data-math="<step>"`). A redraw
 * keeps the open explanations and the lit chips. A click on a carried chip
 * calls `onGoto` with its step; a click on a chip tied to a box calls
 * `onFocusBox` with the box id.
 */
export function renderMath(
  container: HTMLElement,
  rows: FormulaRow[],
  onGoto: (stepKey: StepKey) => void,
  onFocusBox: (id: string) => void,
): void {
  const open = new Set<string>();
  for (const details of container.querySelectorAll('details[open]')) {
    const key = details.closest<HTMLElement>('[data-row]')?.dataset.row;
    if (key !== undefined) open.add(key);
  }
  const active = document.activeElement;
  const lit = active instanceof HTMLElement && active.id !== '' ? active.id : null;
  container.innerHTML = mathMarkup(rows, lit, open);
  container.onclick = (event) => {
    const target = event.target instanceof Element ? event.target : null;
    const goto = target?.closest<HTMLElement>('[data-goto]')?.dataset.goto;
    if (goto !== undefined) {
      onGoto(goto as StepKey);
      return;
    }
    const box = target?.closest<HTMLElement>('[data-chip]')?.dataset.chip;
    if (box !== undefined) onFocusBox(box);
  };
}
