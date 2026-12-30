/**
 * The what-if page as a wizard: the glue between the model island
 * (`model-tool.ts`), the wizard shell and the math boxes. DOM only; the rules
 * it follows are pure and tested (`boxes.ts`, `state.ts`, `math-view.ts`).
 *
 * Use: `const page = modelWizard(root)`, hand `page.onResult` to
 * `initModelTool` as its `onResult` hook, then call `page.mount()`.
 */

import type { ParameterSet, StepKey } from '@vt-budget/model';

import { parseMode } from '../adjusted-mode.ts';
import { cardModel } from '../foundation-card.ts';
import { projectionOptions } from '../student-projection.ts';
import { clearFoundationCard, renderFoundationCard, yearFromSlider } from '../foundation-card-view.ts';
import type { ModelResult, ModelTool } from '../model-tool.ts';
import { bandBoxApplies } from '../state-parts.ts';
import { blankBoxes, boxApplies, COUNT_BOXES, schoolNamedFor, startValues } from './boxes.ts';
import { blockerTarget, stepRows } from './formula.ts';
import { focusView } from './math-focus.ts';
import { clearLines, drawLines } from './math-lines.ts';
import { gotoBoxButton, lightChips, renderMath } from './math-view.ts';
import { FULL_STEP_SET, pageIdOf, stepSetFor, type StepSet } from './page-steps.ts';
import { initWizard, type Wizard } from './shell.ts';
import { mountTips } from './tips-dom.ts';
import { openingStep } from './state.ts';
import { track } from '../../lib/track.ts';
import { attachTrackerListeners } from './wizard-tracker-dom.ts';
import { clearRate, startTracking, trackerConfigFor, createWizardTracker, type WizardTracker } from './wizard-tracker.ts';

/** How long a Start choice shows as picked before the wizard moves on. */
const ADVANCE_MS = 250;

/** The width at which the two columns stack: no line is drawn between them there. */
const STACKED = '(max-width: 760px)';

/**
 * Every box a math box or the compare card can name as blank on the full page:
 * the wizard's form boxes, then the compare card's three boxes (on the compare
 * step's panel, outside the form, so in no step's `boxes` list). The same
 * list as `FULL_STEP_SET.allBoxes`; a page with fewer steps reads its own set's.
 */
export const ALL_BOXES: readonly string[] = FULL_STEP_SET.allBoxes;

export interface ModelWizard {
  /** The model island's `onResult` hook: redraws every math box and the Result list's "Go to step N" links. */
  onResult(result: ModelResult): void;
  /** The model island's `onClear` hook: empties and hides the compare card (no parameter file, or a mode change). */
  onClear(): void;
  /** The model island's `onFieldSet` hook: tags a suggestion or prefill write. A no-op until `mount` has made the tracker. */
  onFieldSet(id: string, source: 'suggestion' | 'prefill'): void;
  /** The model island's `onDistrictPicked` hook: the visitor picked a district. A no-op until `mount`. */
  onDistrictPicked(entity: string): void;
  /** Builds the wizard, at the step the page's link asks for, and wires the Start choices. */
  mount(tool: ModelTool): void;
}

export function modelWizard(root: HTMLElement, set: StepSet = stepSetFor(pageIdOf(root.dataset.page))): ModelWizard {
  const form = root.querySelector<HTMLFormElement>('form');
  const modeSelect = document.getElementById('parameter-mode') as HTMLSelectElement | null;
  const blockerList = document.getElementById('blockers');
  const panels = [...root.querySelectorAll<HTMLElement>('[data-wizard-panel]')];
  let wizard: Wizard | null = null;
  let tool: ModelTool | null = null;
  /** Made in `mount`; the island is built before `mount`, so its early prefills (page load) are not seen. */
  let tracker: WizardTracker | null = null;
  /** A billed rate has been computed (the island's first result lands before `mount`, so `mount` replays it). */
  let rateReady = false;
  /** The parameter set of the last result, and whether it is an adjusted mode: which boxes apply. */
  let active: { set: ParameterSet; adjusted: boolean } | null = null;
  /** A box to focus once the slide to its step ends. */
  let pendingFocus: HTMLElement | null = null;
  /** The compare card (outside the form, on the last step, after Result), its year slider, and the result it was drawn from. */
  const card = document.getElementById('foundation-card');
  const slider = document.getElementById('foundation-year') as HTMLInputElement | null;
  let last: ModelResult | null = null;
  /** The last box the reader focused on a step that has a math box. It stays when focus leaves; a step change clears it. */
  let selection: { step: StepKey; box: string } | null = null;
  /** The reader asked the narrowed math box for every row. */
  let showAll = false;
  /** Who the line is drawn for, set by `drawMath`: null when no line is wanted. */
  let lineFor: { step: StepKey; box: string } | null = null;
  let linesQueued = false;

  /** A box's value, or null when it is not a box or is hidden (a hidden box is never blank). */
  function valueOf(id: string): string | null {
    const box = document.getElementById(id);
    if (!(box instanceof HTMLInputElement || box instanceof HTMLSelectElement)) return null;
    if (box.hidden || box.closest('[hidden]')) return null;
    return box.value;
  }
  // A small school's enrollment applies only when its OWN row's name box is filled (enrollment-n -> name-n).
  const ownRowNamed = (id: string): boolean => schoolNamedFor(id, valueOf);
  // While AOE's long-term counts are in use the 8 band boxes are not read, so a blank one is never marked (bandBoxApplies).
  const applies = (id: string): boolean =>
    bandBoxApplies(id, last?.stateCounts ?? false) &&
    (active === null || boxApplies(id, active.set, active.adjusted, ownRowNamed(id)));
  const isBlank = (id: string): boolean => blankBoxes([id], valueOf, applies).has(id);

  function goToStep(step: StepKey): void {
    const i = set.ids.indexOf(step);
    if (i >= 0) wizard?.go(i);
  }

  function focusBox(id: string): void {
    const box = document.getElementById(id);
    if (!box) return;
    const i = panels.indexOf(box.closest<HTMLElement>('[data-wizard-panel]') as HTMLElement);
    if (wizard === null || i < 0 || i === wizard.current()) {
      box.focus();
      return;
    }
    pendingFocus = box;
    wizard.go(i);
  }

  /** Draw every step's math box from the last result. The box of the step the reader is on may be narrowed to the rows their box feeds. */
  function drawMath(): void {
    if (last === null) return;
    const { ctx, roots } = last;
    const blank = blankBoxes(set.allBoxes, valueOf, applies);
    lineFor = null;
    for (const container of root.querySelectorAll<HTMLElement>('[data-math]')) {
      const step = container.dataset.math;
      // The compare box draws one year's roots, with the card (drawCard).
      if (step === undefined || step === 'start' || step === 'compare') continue;
      const rows = stepRows(ctx, roots, step as StepKey, blank, set);
      if (selection === null || selection.step !== step) {
        renderMath(container, rows, goToStep, focusBox, set);
        continue;
      }
      const view = focusView(rows, { selected: selection.box, showAll });
      renderMath(container, rows, goToStep, focusBox, set, {
        draw: { view, selected: selection.box, showAll },
        onToggleAll: () => toggleAll(container),
      });
      if (view.line) lineFor = { step: step as StepKey, box: selection.box };
    }
    drawLinesNow();
  }

  /** Flip between the narrowed rows and every row. The redraw replaces the link, so the keyboard focus goes back to the new one. */
  function toggleAll(container: HTMLElement): void {
    showAll = !showAll;
    drawMath();
    container.querySelector<HTMLElement>('[data-show-all]')?.focus();
  }

  /** The reader focused a box: narrow that step's math box to the rows it feeds. */
  function select(id: string): void {
    const step = set.stepOfBox.get(id);
    if (step === undefined || step === 'start' || step === 'compare' || selection?.box === id) return;
    // A `/model/` step set holds only engine steps; 'start' and 'compare' are turned away just above.
    selection = { step: step as StepKey, box: id };
    showAll = false;
    drawMath();
  }

  /** Draw (or take away) the line from the selected box to the rows it feeds, on the panel the reader sees. */
  function drawLinesNow(): void {
    for (const cols of root.querySelectorAll<HTMLElement>('.wizard-cols')) clearLines(cols);
    if (lineFor === null || window.matchMedia(STACKED).matches) return;
    const panel = root.querySelector<HTMLElement>(`.wizard-panel.on[data-step="${lineFor.step}"]`);
    const cols = panel?.querySelector<HTMLElement>('.wizard-cols');
    const box = document.getElementById(lineFor.box);
    if (!cols || !box) return;
    drawLines(cols, box, [...cols.querySelectorAll<HTMLElement>('.wizard-math .wizard-row.rel')]);
  }

  /** The math box sticks to the top while the boxes scroll past, so the line is drawn again on a scroll or a resize, once a frame. */
  function queueLines(): void {
    if (linesQueued) return;
    linesQueued = true;
    window.requestAnimationFrame(() => {
      linesQueued = false;
      drawLinesNow();
    });
  }

  function onResult(result: ModelResult): void {
    last = result;
    rateReady = result.billed.value !== null;
    tracker?.rateComputed(rateReady);
    // Show the card before reading the boxes: a box inside a hidden card is never blank.
    if (card) card.hidden = result.compare === null;
    const mode = parseMode(modeSelect?.value);
    active = { set: result.ctx.parameters, adjusted: mode.kind === 'live' && mode.adjusted };
    drawMath();
    const blank = blankBoxes(set.allBoxes, valueOf, applies);
    drawCard(blank);
    // The tool has just redrawn the Result list: a blocker that names a box gets a "Go to step N" link.
    for (const name of blockerList?.querySelectorAll<HTMLElement>('li > code.blocker-name') ?? []) {
      const target = blockerTarget(result.ctx, result.roots, name.textContent ?? '', set);
      if (target !== null) name.parentElement?.insertAdjacentHTML('beforeend', ` ${gotoBoxButton(target.box, target.stepIndex + 1)}`);
    }
  }

  /**
   * Draw the compare card and its math box from the last result, for the
   * slider's year. The slider calls this directly: moving it never recomputes.
   */
  function drawCard(blank: ReadonlySet<string> = blankBoxes(set.allBoxes, valueOf, applies)): void {
    const compare = last?.compare ?? null;
    if (!card || last === null || compare === null) {
      onClear();
      return;
    }
    const year = yearFromSlider(slider?.value ?? '');
    const example = parseMode(modeSelect?.value).kind === 'example';
    const { ctx } = last;
    // The view draws the math box only while the card is not blocked (showsCompareMath).
    renderFoundationCard(
      card,
      cardModel(compare, year, blank, { example, ...projectionOptions(last.projection) }),
      () => drawCard(),
      (box) => renderMath(box, stepRows(ctx, compare.rootsFor(year), 'compare', blank, set), goToStep, focusBox, set),
    );
  }

  function onClear(): void {
    last = null;
    rateReady = clearRate(tracker);
    if (card) clearFoundationCard(card);
  }

  /** Move on from Start once the reader can see which choice they picked. */
  function advanceSoon(): void {
    window.setTimeout(() => {
      if (wizard?.current() === 0) wizard.go(1);
    }, ADVANCE_MS);
  }

  function wireStart(): void {
    const cards = [...root.querySelectorAll<HTMLButtonElement>('[data-start]')];
    const districtGroup = document.getElementById('load-district-group');
    const loadEntity = document.getElementById('load-entity') as HTMLSelectElement | null;
    const loadYear = document.getElementById('load-year') as HTMLSelectElement | null;
    const loadStatus = document.getElementById('load-status');
    // The made-up figures the page starts with, so "Use the example" can put them back.
    const defaults: Record<string, string> = {};
    for (const id of COUNT_BOXES) {
      const box = document.getElementById(id);
      if (box instanceof HTMLInputElement) defaults[id] = box.defaultValue;
    }
    // The district picker shows once the reader picks "Load a district" (or already has a district loaded).
    if (districtGroup && (loadEntity?.value ?? '') === '') districtGroup.hidden = true;

    const fill = (values: Record<string, string>): void => {
      for (const [id, value] of Object.entries(values)) {
        const box = document.getElementById(id);
        if (box instanceof HTMLInputElement) box.value = value;
      }
    };
    // Code that sets a value fires no event, so tell the form, as typing would: the tool recomputes
    // and the step bar redraws its "has blanks" marks.
    const changed = (): void => void form?.dispatchEvent(new Event('input', { bubbles: true }));

    for (const card of cards) {
      card.setAttribute('aria-pressed', 'false');
      card.addEventListener('click', () => {
        for (const other of cards) other.setAttribute('aria-pressed', String(other === card));
        const choice = card.dataset.start === 'own' || card.dataset.start === 'district' ? card.dataset.start : 'example';
        // Every card starts from a clean slate: a district loaded before leaves nothing behind.
        const wasLoaded = tool?.resetDistrict() ?? false;
        const values = startValues(choice, defaults, wasLoaded);
        fill(values);
        if (choice === 'district') {
          if (wasLoaded) changed();
          if (districtGroup) districtGroup.hidden = false;
          loadEntity?.focus();
          return;
        }
        if (choice === 'example' && modeSelect && modeSelect.value !== 'example') {
          // As if the reader picked it: the year's State figure fills in and the tool recomputes.
          modeSelect.value = 'example';
          modeSelect.dispatchEvent(new Event('change', { bubbles: true }));
        } else {
          changed();
        }
        advanceSoon();
      });
    }
    // "Load a district" moves on once a district's year has filled the boxes (no message means it did).
    loadYear?.addEventListener('change', () => {
      const picked = cards.find((c) => c.dataset.start === 'district')?.getAttribute('aria-pressed') === 'true';
      if (picked && loadYear.value !== '' && (loadStatus?.textContent ?? '') === '') advanceSoon();
    });
  }

  function mount(modelTool: ModelTool): void {
    tool = modelTool;
    wireStart();
    // A box with focus lights its chips in the math boxes.
    form?.addEventListener('focusin', (e) => {
      const id = e.target instanceof HTMLElement && e.target.id !== '' ? e.target.id : null;
      lightChips(root, id);
      if (id !== null) select(id);
    });
    form?.addEventListener('focusout', () => lightChips(root, null));
    // The compare card's boxes sit outside the form, so they light their chips themselves.
    card?.addEventListener('focusin', (e) => {
      lightChips(root, e.target instanceof HTMLInputElement && e.target.id !== '' ? e.target.id : null);
    });
    card?.addEventListener('focusout', () => lightChips(root, null));
    blockerList?.addEventListener('click', (e) => {
      const box = e.target instanceof Element ? e.target.closest<HTMLElement>('[data-goto-box]')?.dataset.gotoBox : undefined;
      if (box !== undefined) focusBox(box);
    });
    window.addEventListener('scroll', queueLines, { passive: true });
    window.addEventListener('resize', queueLines);
    // Opening or closing "In legal words" moves the rows below it. `toggle` does not bubble, so listen while it travels down.
    root.addEventListener('toggle', queueLines, true);
    // On paper the link that brings the other rows back does nothing, so print every row.
    window.addEventListener('beforeprint', () => {
      selection = null;
      showAll = false;
      drawMath();
    });
    const page = pageIdOf(root.dataset.page);
    const t = createWizardTracker({ ...trackerConfigFor(page, set), send: track });
    tracker = t;
    attachTrackerListeners(root, t, window);
    const start = openingStep(window.location.search, window.location.hash, set.ids);
    wizard = initWizard(root, {
      steps: set.steps,
      required: Object.fromEntries(set.steps.map((s) => [s.id, s.required])),
      isBlank,
      start,
      onStep: (i) => {
        t.stepShown(i);
        // A step opens showing every row; a box focused below (a pending "Go to step N") selects again.
        selection = null;
        showAll = false;
        drawMath();
        if (pendingFocus && panels[i]?.contains(pendingFocus)) pendingFocus.focus();
        pendingFocus = null;
      },
    });
    // The opening step never fires onStep, so report it (and replay a rate computed before mount) here.
    startTracking(t, { rateReady, opening: wizard.current() });
    mountTips(root, page);
  }

  return {
    onResult,
    onClear,
    onFieldSet: (id, source) => tracker?.fieldChanged(id, source),
    onDistrictPicked: (entity) => tracker?.districtSelected(entity, 'wizard'),
    mount,
  };
}
