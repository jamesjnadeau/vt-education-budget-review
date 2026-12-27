/**
 * The compare card's view: draws a `CardModel` (foundation-card.ts) into the
 * card's containers on /model/. Thin by design: every word and every decision
 * comes from the card model or the small pure helpers here; the labels sit in
 * the markup; this module only writes the model's text into the boxes the
 * markup already holds.
 *
 * Markup contract, all inside the card root (`#foundation-card`):
 * - `#foundation-year`: the year slider (`<input type="range">`, 2030 to 2034);
 * - text boxes `[data-card-top]`, `[data-card-year-words]`,
 *   `[data-card-phase-in]`, `[data-card-today]`, `[data-card-foundation]`,
 *   `[data-card-rate-unit]`, `[data-card-math-note]`, `[data-card-dollars]`,
 *   `[data-card-cap]`;
 * - `[data-card-announce]`: the polite live region (screen readers only); it
 *   reads the year words and the change line, and only when they change;
 * - `[data-card-lines]`: the box the lines are drawn into (not a live region);
 * - `[data-card-strip]`: the strip table's `<tbody>` (caption and heads are markup);
 * - `[data-card-omissions]`: a `<ul>`;
 * - `[data-card-students]`, `[data-card-students-range]`: projected students, on a page with the
 *   student-counts switch (StudentSource.astro).
 * The `data-math="compare"` box inside the card is drawn by the wizard's math view.
 */

import { FOUNDATION_YEARS, type FoundationYear } from '@vt-budget/model';

import { DIRECTION_WORDS, type CardLine, type CardModel } from './foundation-card.ts';

/** The slider's value as a year; anything that is not one of the five stops opens on 2034. */
export function yearFromSlider(value: string): FoundationYear {
  const text = value.trim();
  const n = Number(text);
  return text !== '' && (FOUNDATION_YEARS as readonly number[]).includes(n) ? (n as FoundationYear) : 2034;
}

/**
 * The direction words to print beside a line, or null when the line's label
 * already says them (the card model's labels end with "at least", "at most" or
 * "an assumption"), so the words show once, never twice.
 */
export function directionShown(line: Pick<CardLine, 'label' | 'direction'>): string | null {
  if (line.direction === null || line.direction === 'exact') return null;
  const words = DIRECTION_WORDS[line.direction];
  return line.label.includes(words) ? null : words;
}

/** The phase-in sentence shows under the slider in the four years of the move, not once it is done. */
export function showsPhaseInNote(year: FoundationYear): boolean {
  return year !== 2034;
}

/**
 * Whether the compare math box shows. While the card is blocked it would show
 * foundation figures the card itself hides (a statewide part, the price change),
 * so the box is hidden and the model's `mathNote` stands in its place. The same goes for projected
 * students in a group too small for one number.
 */
export function showsCompareMath(model: Pick<CardModel, 'blocked'> & Partial<Pick<CardModel, 'mathNote'>>): boolean {
  return model.blocked === 'none' && (model.mathNote ?? null) === null;
}

/**
 * The one sentence the card's polite live region reads: the year words and the
 * change line, nothing else, so a keystroke or a slider step is not followed by
 * the whole card read aloud.
 */
export function announceText(model: Pick<CardModel, 'yearWords' | 'lines'>): string {
  const change = model.lines.find((l) => l.id === 'compare');
  return change === undefined ? `${model.yearWords}.` : `${model.yearWords}. ${change.label}: ${change.text}.`;
}

function el<K extends keyof HTMLElementTagNameMap>(tag: K, className?: string, text?: string): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

function part(root: HTMLElement, name: string): HTMLElement | null {
  return root.querySelector<HTMLElement>(`[data-card-${name}]`);
}

/** Text into a box, hiding it when there is no text. */
function say(root: HTMLElement, name: string, text: string | null): void {
  const box = part(root, name);
  if (!box) return;
  box.textContent = text ?? '';
  box.hidden = text === null || text === '';
}

function lineItem(line: CardLine): HTMLElement {
  const item = el('div', 'foundation-line');
  item.dataset.line = line.id;
  if (line.direction !== null) item.dataset.direction = line.direction;
  item.append(el('dt', 'foundation-label', line.label));
  const dd = el('dd', 'foundation-value');
  dd.append(el('span', 'foundation-number', line.text));
  const words = directionShown(line);
  if (words !== null) dd.append(document.createTextNode(' '), el('span', 'foundation-direction', `(${words})`));
  if (line.needs !== null) dd.append(el('p', 'foundation-needs', line.needs));
  if (line.note !== null) dd.append(el('p', 'foundation-note', line.note));
  item.append(dd);
  return item;
}

function stripRow(model: CardModel, row: CardModel['strip'][number]): HTMLTableRowElement {
  const tr = el('tr');
  if (row.year === model.year) {
    tr.className = 'on';
    tr.setAttribute('aria-current', 'true');
  }
  const th = el('th', undefined, String(row.year));
  th.scope = 'row';
  tr.append(th, el('td', undefined, row.paymentText), el('td', undefined, row.rateText));
  return tr;
}

/**
 * Draw the card. `onYear` runs when the reader moves the slider; it should
 * redraw from the last result, never recompute. `drawMath` draws the compare
 * math box; it is called only while the box shows (`showsCompareMath`). Safe to
 * call on every result: the slider keeps one handler.
 */
export function renderFoundationCard(
  root: HTMLElement,
  model: CardModel,
  onYear: (y: FoundationYear) => void,
  drawMath: (box: HTMLElement) => void,
): void {
  root.hidden = false;
  root.dataset.blocked = model.blocked;

  const slider = root.querySelector<HTMLInputElement>('#foundation-year');
  if (slider) {
    slider.value = String(model.year);
    slider.setAttribute('aria-valuetext', `${model.year}: ${model.yearWords}`);
    slider.oninput = () => onYear(yearFromSlider(slider.value));
  }

  say(root, 'top', model.topLine);
  say(root, 'year-words', model.yearWords);
  say(root, 'phase-in', showsPhaseInNote(model.year) ? model.phaseInNote : null);

  say(root, 'students', model.students?.main ?? null);
  say(root, 'students-range', model.students?.range ?? null);

  // The live region reads only when its sentence changes.
  const announce = part(root, 'announce');
  const sentence = announceText(model);
  if (announce && announce.textContent !== sentence) announce.textContent = sentence;

  const lines = part(root, 'lines');
  if (lines) {
    const dl = el('dl', 'foundation-lines');
    dl.append(...model.lines.map(lineItem));
    lines.replaceChildren(dl);
  }

  say(root, 'today', model.todayText);
  say(root, 'foundation', model.foundationText);
  say(root, 'rate-unit', model.rateUnitNote);

  const mathBox = root.querySelector<HTMLElement>('[data-math="compare"]');
  if (mathBox) {
    if (showsCompareMath(model)) {
      mathBox.hidden = false;
      drawMath(mathBox);
    } else {
      mathBox.replaceChildren();
      mathBox.hidden = true;
    }
  }
  say(root, 'math-note', model.mathNote);

  part(root, 'strip')?.replaceChildren(...model.strip.map((row) => stripRow(model, row)));
  // The markup's sentence right under the strip says two payments are "at least this much", which a projection cannot.
  const atLeast = root.querySelector<HTMLElement>('.foundation-strip-box + .foundation-small');
  if (atLeast) atLeast.hidden = model.students !== null;
  say(root, 'dollars', model.dollarsNote);

  part(root, 'omissions')?.replaceChildren(...model.omissions.map((text) => el('li', undefined, text)));
  say(root, 'cap', model.capNote);
}

/** Empty the card and hide it, so no number from an earlier result stays on screen. */
export function clearFoundationCard(root: HTMLElement): void {
  root.hidden = true;
  delete root.dataset.blocked;
  for (const name of ['top', 'students', 'students-range', 'year-words', 'phase-in', 'today', 'foundation', 'rate-unit', 'math-note', 'dollars', 'cap']) {
    say(root, name, null);
  }
  // The live region stays in place (never hidden), so it is there to read the next change.
  const announce = part(root, 'announce');
  if (announce) announce.textContent = '';
  for (const name of ['lines', 'strip']) part(root, name)?.replaceChildren();
  root.querySelector<HTMLElement>('[data-math="compare"]')?.replaceChildren();
}
