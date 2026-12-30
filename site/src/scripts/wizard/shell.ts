/**
 * A step-by-step wizard shell: a step bar, a stage of panels that slide left
 * to right, and Back / Next. It knows nothing about Funding & Taxes, so the
 * Combine districts page can reuse it.
 *
 * Markup contract, all inside `root`:
 * - `[data-wizard-bar]`: an empty box the shell fills with one button per step;
 * - `[data-wizard-stage]` holding one `<section data-wizard-panel>` per step,
 *   in step order (as its children, or inside a `<form>` in it; panels never
 *   nest), each with an `<h2 tabindex="-1">` (focused after a slide);
 * - `[data-wizard-back]`, `[data-wizard-next]` (buttons);
 * - `[data-wizard-where]`: a polite live region that reads "Step 3 of 8: …".
 *
 * The motion is in `wizard.css` (`.wizard-in-fwd` and friends). The rules the
 * shell follows (visited steps, bar state, the hash) are pure, in `state.ts`.
 */

import { barState, hashFor, stepHasBlanks, visitedUpTo } from './state.ts';

/** The DOM event the root fires after each slide ends (not for the opening step). */
export const WIZARD_STEP_EVENT = 'wizard:step';

export interface WizardStepDetail {
  index: number;
  id: string;
}

export interface WizardStep {
  id: string;
  title: string;
  /** The step's name on the step bar. */
  bar: string;
  ask: string;
}

export interface WizardOptions {
  steps: readonly WizardStep[];
  /** Per step id, the boxes whose blank state marks the step "has blanks". Never blocks Next. */
  required: Record<string, readonly string[]>;
  /** True when a box is blank. A box that is hidden must count as not blank. */
  isBlank: (id: string) => boolean;
  /** Called after each slide ends, with the new step's 0-based index. */
  onStep?: (index: number) => void;
  /**
   * The 0-based step to open at (see `openingStep`). It is put in place with no
   * slide, no scroll and no focus move, and every step up to it counts as
   * visited. Out of range opens at the first step.
   */
  start?: number;
  /**
   * Asked on every forward move (Next, a click on a later bar step, `go` to a later step). A move
   * from step `cur` to step `index` needs `canLeave(k)` true for every step `k` from `cur` up to
   * but not including `index`, asked in order and stopping at the first false (so a jump over
   * several steps cannot pass a closed gate). False keeps the wizard where it is: nothing slides,
   * nothing is marked visited, and the shell says nothing (the page owns any message). Back and a
   * click on an earlier step are never asked. Without it, every move is allowed.
   */
  canLeave?: (from: number) => boolean;
}

export interface Wizard {
  /** Slide to a step (0-based). A call during a slide finishes that slide first. */
  go(index: number): void;
  /** The step on screen; during a slide, the step being left. */
  current(): number;
}

const MOTION_CLASSES = ['wizard-in-fwd', 'wizard-out-fwd', 'wizard-in-back', 'wizard-out-back'];

/** Extra wait past the slide time before the fallback timer ends a slide whose `animationend` never came. */
const FALLBACK_MS = 80;

function part<T extends HTMLElement>(root: HTMLElement, selector: string): T {
  const found = root.querySelector<T>(selector);
  if (!found) throw new Error(`wizard: no ${selector} inside the wizard root`);
  return found;
}

/** The first duration in a computed `animation-duration` ("1s", "0.15s", "150ms"), in ms. */
function durationMs(value: string): number {
  const first = (value.split(',')[0] ?? '').trim();
  const n = Number.parseFloat(first);
  if (!Number.isFinite(n)) return 0;
  return first.endsWith('ms') ? n : n * 1000;
}

export function initWizard(root: HTMLElement, opts: WizardOptions): Wizard {
  const { steps } = opts;
  const bar = part(root, '[data-wizard-bar]');
  const stage = part(root, '[data-wizard-stage]');
  const back = part<HTMLButtonElement>(root, '[data-wizard-back]');
  const next = part<HTMLButtonElement>(root, '[data-wizard-next]');
  const where = part(root, '[data-wizard-where]');
  // Panels are the stage's children, or a form's inside it: on /model/ the form holds the
  // steps whose boxes feed the tool, and the Result and compare panels sit after it, outside the form.
  const panels = [...stage.querySelectorAll<HTMLElement>('[data-wizard-panel]')];
  if (panels.length !== steps.length) {
    throw new Error(`wizard: ${steps.length} steps but ${panels.length} panels`);
  }

  const start = opts.start ?? 0;
  const opening = Number.isInteger(start) && start >= 0 && start < steps.length ? start : 0;
  let cur = opening;
  /** The step the bar shows as current: the slide's target while a slide runs. */
  let shown = opening;
  const visited = visitedUpTo(opening);
  let slide: { from: HTMLElement; dest: HTMLElement; to: number; timer: number; onEnd: (e: AnimationEvent) => void } | null =
    null;

  const list = document.createElement('ol');
  list.className = 'wizard-bar-list';
  const barButtons = steps.map((step, i) => {
    const item = document.createElement('li');
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'wizard-bar-step';
    button.addEventListener('click', () => {
      if (visited.has(i) && i !== shown) go(i);
    });
    const n = document.createElement('span');
    n.className = 'wizard-bar-n';
    n.setAttribute('aria-hidden', 'true');
    const name = document.createElement('span');
    name.className = 'wizard-bar-name';
    const blanks = document.createElement('span');
    blanks.className = 'wizard-bar-blanks';
    blanks.textContent = 'has blanks';
    // The space keeps the visible text "1 Start" (not "1Start") so it matches the start of the accessible name.
    name.textContent = ` ${step.bar}`;
    button.append(n, name, blanks);
    item.append(button);
    list.append(item);
    return { button, n, blanks };
  });
  bar.replaceChildren(list);

  function drawBar(): void {
    steps.forEach((step, i) => {
      const { button, n, blanks } = barButtons[i]!;
      const state = barState(i, shown, visited);
      button.dataset.state = state;
      button.disabled = state === 'ahead';
      if (state === 'current') button.setAttribute('aria-current', 'step');
      else button.removeAttribute('aria-current');
      n.textContent = state === 'visited' ? '✓' : String(i + 1);
      const hasBlanks = state === 'visited' && stepHasBlanks(opts.required[step.id] ?? [], opts.isBlank);
      blanks.hidden = !hasBlanks;
      button.setAttribute(
        'aria-label',
        // Starts with the visible text (the number or check mark, then the name) so the accessible name contains it (WCAG 2.5.3).
        `${n.textContent} ${step.bar}${hasBlanks ? ' has blanks' : ''}, step ${i + 1} of ${steps.length}${state === 'visited' ? ', visited' : ''}`,
      );
    });
    back.disabled = shown === 0;
    next.disabled = shown === steps.length - 1;
  }

  function say(i: number): void {
    where.textContent = `Step ${i + 1} of ${steps.length}: ${steps[i]!.title}`;
  }

  function show(panel: HTMLElement, on: boolean): void {
    panel.classList.toggle('on', on);
    panel.inert = !on;
  }

  function finish(): void {
    if (!slide) return;
    const { from, dest, to, timer, onEnd } = slide;
    slide = null;
    window.clearTimeout(timer);
    dest.removeEventListener('animationend', onEnd);
    from.classList.remove(...MOTION_CLASSES);
    dest.classList.remove(...MOTION_CLASSES);
    show(from, false);
    show(dest, true);
    cur = to;
    shown = to;
    history.replaceState(history.state, '', hashFor(to));
    drawBar();
    say(to);
    dest.querySelector<HTMLElement>('h2')?.focus({ preventScroll: true });
    opts.onStep?.(to);
    root.dispatchEvent(new CustomEvent<WizardStepDetail>(WIZARD_STEP_EVENT, { detail: { index: to, id: steps[to]!.id } }));
  }

  function go(index: number): void {
    if (!Number.isInteger(index) || index < 0 || index >= steps.length) return;
    if (slide) finish();
    if (index === cur) return;
    const forward = index > cur;
    if (forward && opts.canLeave) {
      for (let k = cur; k < index; k++) if (!opts.canLeave(k)) return;
    }
    const from = panels[cur]!;
    const dest = panels[index]!;
    visited.add(index);
    shown = index;
    // Both panels are on screen and neither takes typing until the slide ends.
    from.inert = true;
    dest.inert = true;
    dest.classList.add('on');
    dest.scrollTop = 0;
    from.classList.add(forward ? 'wizard-out-fwd' : 'wizard-out-back');
    dest.classList.add(forward ? 'wizard-in-fwd' : 'wizard-in-back');
    const onEnd = (e: AnimationEvent): void => {
      if (e.target === dest) finish();
    };
    dest.addEventListener('animationend', onEnd);
    // A hidden tab runs no animations, so `animationend` may never come; the timer ends the slide anyway.
    const timer = window.setTimeout(finish, durationMs(getComputedStyle(dest).animationDuration) + FALLBACK_MS);
    slide = { from, dest, to: index, timer, onEnd };
    drawBar();
    bringIntoView();
    // A hidden tab would hold the slide until its throttled timer fires; there is nothing to watch, so end it now.
    if (document.hidden) finish();
  }

  // A step change scrolls the top of the wizard (the step bar) to the top of the screen. The wizard
  // has no fixed height now, so a tall step runs on below it and the page scrolls.
  // The first load leaves the page where it is.
  function bringIntoView(): void {
    const still =
      document.hidden ||
      root.classList.contains('reduce') ||
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    root.scrollIntoView({ block: 'start', behavior: still ? 'auto' : 'smooth' });
  }

  // A Back or Next click during a slide only ends that slide: the step it lands on is the one
  // the bar already shows as current. Working out "one back" from the step being left would
  // skip a step (or, on the first slide, ask for step 0 and be ignored).
  function stepBy(delta: number): void {
    if (slide) finish();
    else go(cur + delta);
  }
  back.addEventListener('click', () => stepBy(-1));
  next.addEventListener('click', () => stepBy(1));
  // Typing can fill or empty a box, which changes the "has blanks" marks.
  root.addEventListener('input', drawBar);
  root.addEventListener('change', drawBar);
  // Hiding or showing the tab mid-slide ends the slide, so no panel is left half way.
  document.addEventListener('visibilitychange', finish);

  panels.forEach((panel, i) => show(panel, i === cur));
  drawBar();
  say(cur);

  return { go, current: () => cur };
}
