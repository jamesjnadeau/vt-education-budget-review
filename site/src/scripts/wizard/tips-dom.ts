// DOM glue for the guided tips: draws the controls row, the ? markers and the driver.js tours.
// Every decision lives in tips.ts / tips-content.ts; this file only reads and writes the DOM.
// The driver.js script loads on demand (dynamic import), never with the page. Its CSS is imported in the same
// place, but the build hoists it into a stylesheet the three tool pages link (about 2 KB), so it loads with the page.

import type { driver as driverFn } from 'driver.js';

import { track, type PageId } from '../../lib/track.ts';
import { WIZARD_STEP_EVENT, type WizardStepDetail } from './shell.ts';
import { answerOffer, readState, safeStore, setOn, shouldAutoPlay, type TipsState, type TipsStore } from './tips.ts';
import { canShow, markersFor, tourFor, type Tip } from './tips-content.ts';

const TURN_OFF_TEXT = 'Turn tips off';

export type DriverFactory = typeof driverFn;
type Source = 'button' | 'auto' | 'marker' | 'offer';

export interface TipsDeps {
  store?: TipsStore & { broken: boolean };
  loadDriver?: () => Promise<DriverFactory>;
  send?: typeof track;
  doc?: Document;
  /** Calls `cb` whenever the children of `target` change. Injected so tests can drive it. */
  observe?: (target: Element, cb: () => void) => { disconnect(): void };
}

const defaultObserve = (target: Element, cb: () => void): { disconnect(): void } => {
  const mo = new MutationObserver(cb);
  mo.observe(target, { childList: true });
  return mo;
};

const defaultLoadDriver = async (): Promise<DriverFactory> => {
  const [mod] = await Promise.all([import('driver.js'), import('driver.js/dist/driver.css')]);
  return mod.driver;
};

/** The tips of a step whose element can be shown, each with its element. */
export function resolveTips(
  tips: readonly Tip[],
  panel: Element | null,
  doc: Document,
): Array<{ tip: Tip; el: HTMLElement }> {
  const out: Array<{ tip: Tip; el: HTMLElement }> = [];
  for (const tip of tips) {
    const scope = tip.absolute ? doc : panel;
    if (scope === null) continue;
    const el = tip.selector === ':panel' ? (panel as HTMLElement | null) : scope.querySelector<HTMLElement>(tip.selector);
    const position = el ? (doc.defaultView?.getComputedStyle(el).position ?? '') : '';
    if (el && canShow({ offsetParent: el.offsetParent, textContent: el.textContent, tagName: el.tagName, position })) {
      out.push({ tip, el });
    }
  }
  return out;
}

export function mountTips(root: HTMLElement, page: PageId, deps: TipsDeps = {}): { destroy(): void } {
  const doc = deps.doc ?? document;
  const send = deps.send ?? track;
  const loadDriver = deps.loadDriver ?? defaultLoadDriver;
  const observe = deps.observe ?? defaultObserve;
  const store = deps.store ?? safeStore(() => window.localStorage);

  const row = root.querySelector<HTMLElement>('[data-wizard-tips]');
  const tourBtn = root.querySelector<HTMLElement>('[data-tips-tour]');
  const switchBtn = root.querySelector<HTMLElement>('[data-tips-switch]');
  const offer = root.querySelector<HTMLElement>('[data-tips-offer]');
  const offerYes = root.querySelector<HTMLElement>('[data-tips-offer-yes]');
  const offerNo = root.querySelector<HTMLElement>('[data-tips-offer-no]');

  // Kept in memory for the page: never re-read after this first read.
  let state: TipsState = readState(store);
  const toured = new Set<string>();
  let markers: HTMLElement[] = [];
  let watchers: Array<{ disconnect(): void }> = [];
  /** Where focus goes once the tour that is closing has handed it back. */
  let focusAfter: HTMLElement | null = null;
  let open: { destroy(): void } | null = null;
  let gone = false;

  const currentStep = (): string => root.querySelector<HTMLElement>('.wizard-panel.on')?.dataset.step ?? '';
  const panelOf = (step: string): Element | null => root.querySelector(`.wizard-panel[data-step="${step}"]`);

  function closeTour(): void {
    const d = open;
    open = null;
    d?.destroy();
  }

  /** After a tour ends, focus must not be nowhere: if it fell to the page or to something now hidden
   *  (the offer's button), put it on "Show me around". */
  function rescueFocus(): void {
    if (gone || open !== null || !tourBtn) return;
    const a = doc.activeElement as HTMLElement | null;
    const lost = a === null || a === doc.body || (a.offsetParent === null && (doc.defaultView?.getComputedStyle(a).position ?? '') !== 'fixed');
    if (lost) tourBtn.focus();
  }

  function config(overlayOpacity: number, showProgress: boolean) {
    return {
      overlayOpacity,
      showProgress,
      allowClose: true,
      popoverClass: 'vtsb-tip',
      animate: !doc.defaultView?.matchMedia('(prefers-reduced-motion: reduce)').matches,
      nextBtnText: 'Next',
      prevBtnText: 'Back',
      doneBtnText: 'Done',
    };
  }

  const stepOf = (found: Array<{ tip: Tip; el: HTMLElement }>) =>
    found.map(({ tip, el }) => ({
      element: el,
      popover: { title: tip.title, description: tip.text, ...(tip.side ? { side: tip.side } : {}) },
      // A top tip is scrolled into place by onHighlightStarted, so driver.js does not move the page again.
      ...(tip.side === 'top' ? { scrollIntoView: false as const } : {}),
    }));

  /** Opens the given tips in one driver run (a tour, or one tip for a marker). */
  async function run(step: string, found: Array<{ tip: Tip; el: HTMLElement }>, source: Source, single: boolean, returnTo?: HTMLElement): Promise<void> {
    if (found.length === 0) return;
    let factory: DriverFactory;
    try {
      factory = await loadDriver();
    } catch {
      return; // the tour is a bonus; a failed load changes nothing
    }
    if (gone || currentStep() !== step) return;
    closeTour();
    let last = -1;
    const cfg = config(single ? 0 : 0.15, !single);
    const steps = stepOf(found);
    const d: ReturnType<DriverFactory> = factory({
      ...cfg,
      ...(single ? {} : { steps }),
      onHighlightStarted: (el, step) => {
        // A tip that opens above its anchor needs room above it, and driver.js flips it sideways (over the other
        // column) when there is none. So for these tips we do the scrolling: bring the anchor to the middle.
        const wantsTop = (step as { popover?: { side?: string } } | undefined)?.popover?.side === 'top';
        if (!wantsTop || !el) return;
        const r = el.getBoundingClientRect();
        if (r.top < 320 || r.bottom > (doc.defaultView?.innerHeight ?? 0) - 60) el.scrollIntoView({ block: 'center', behavior: 'instant' });
      },
      // A tour (not a single marker tip) offers a way out of the tips for good, in its footer.
      ...(single
        ? {}
        : {
            onPopoverRender: (popover: { footer: HTMLElement }) => {
              const off = doc.createElement('button');
              off.setAttribute('type', 'button');
              off.className = 'vtsb-tip-off';
              off.textContent = TURN_OFF_TEXT;
              off.addEventListener('click', () => {
                focusAfter = switchBtn;
                applyState(setOn(store, false));
                closeTour();
              });
              popover.footer.appendChild(off);
            },
          }),
      onHighlighted: (el, _step, opts) => {
        last = Math.max(last, opts.driver.getActiveIndex() ?? 0);
        // driver.js marks the lit element as a popup trigger; a paragraph or a div may not carry those ARIA attributes.
        if (el && !/^(BUTTON|A)$/.test(el.tagName)) {
          for (const a of ['aria-haspopup', 'aria-expanded', 'aria-controls']) el.removeAttribute(a);
        }
      },
      onDestroyed: () => {
        if (open === handle) open = null;
        send('tips_tour_finished', { step, reached_end: last >= found.length - 1 }, { page });
        // driver.js hands focus back after this hook; settle once it has.
        setTimeout(() => {
          // A tip opened from a ? marker hands focus back to that marker, when it is still on the page.
          const to = focusAfter;
          focusAfter = null;
          if (!gone && open === null && to) to.focus();
          else if (!gone && open === null && returnTo?.isConnected && returnTo.offsetParent !== null) returnTo.focus();
          else rescueFocus();
        }, 0);
      },
    });
    const handle = { destroy: () => d.destroy() };
    open = handle;
    send('tips_tour_started', { step, source }, { page });
    if (single) {
      d.highlight(steps[0]!);
      last = 0;
    } else {
      d.drive();
    }
  }

  function tourStep(step: string, source: Source): Promise<void> {
    toured.add(step); // a step toured by hand does not play again by itself
    return run(step, resolveTips(tourFor(page, step), panelOf(step), doc), source, false);
  }

  function clearMarkers(): void {
    for (const w of watchers) w.disconnect();
    watchers = [];
    for (const m of markers) m.remove();
    markers = [];
  }

  function drawMarkers(step: string): void {
    clearMarkers();
    const panel = panelOf(step);
    if (panel === null) return;
    const marked = new Set<HTMLElement>();
    for (const m of markersFor(page, step)) {
      const tip = m.tip;
      const hostTip = { ...tip, selector: m.selector };
      const host = resolveTips([hostTip], panel, doc)[0]; // where the marker sits: the whole column
      if (!host || !resolveTips([tip], panel, doc)[0] || marked.has(host.el)) continue;
      marked.add(host.el);
      const btn = doc.createElement('button');
      btn.setAttribute('type', 'button');
      btn.className = 'wizard-tip-marker';
      btn.setAttribute('aria-label', `Tip: ${m.label}`);
      btn.textContent = '?';
      btn.addEventListener('click', (ev) => {
        ev?.stopPropagation?.();
        const again = resolveTips([tip], panel, doc)[0]; // the math box is redrawn, so look the anchor up again
        if (again) void run(step, [again], 'marker', true, btn);
      });
      const grid = /grid|flex/.test(doc.defaultView?.getComputedStyle(host.el).display ?? '');
      // A grid or flex container lays its children out as cells, so the marker goes just before it.
      if (grid && host.el.parentNode) host.el.parentNode.insertBefore(btn, host.el);
      else {
        host.el.insertBefore(btn, host.el.firstChild);
        // The math boxes are redrawn with innerHTML, which wipes the marker: put it back first in the box.
        if (host.el.hasAttribute('data-math')) {
          const box = host.el;
          watchers.push(
            observe(box, () => {
              if (!gone && btn.parentNode !== box) box.insertBefore(btn, box.firstChild);
            }),
          );
        }
      }
      markers.push(btn);
    }
  }

  function showSwitch(): void {
    if (!switchBtn) return;
    switchBtn.setAttribute('aria-pressed', String(state.on));
    switchBtn.textContent = state.on ? 'Tips: on' : 'Tips: off';
  }
  function hideOffer(): void {
    if (offer) offer.hidden = true;
  }

  function applyState(next: TipsState): void {
    state = next;
    showSwitch();
    if (state.on) drawMarkers(currentStep());
    else clearMarkers();
  }

  if (row) row.hidden = false;
  showSwitch();
  if (offer) offer.hidden = !state.showOffer;
  if (state.on) drawMarkers(currentStep());

  tourBtn?.addEventListener('click', () => void tourStep(currentStep(), 'button'));
  switchBtn?.addEventListener('click', () => applyState(setOn(store, !state.on)));
  offerYes?.addEventListener('click', () => {
    send('tips_offer_answered', { answer: 'yes' }, { page });
    applyState(answerOffer(store, true));
    hideOffer();
    void tourStep(currentStep(), 'offer');
  });
  offerNo?.addEventListener('click', () => {
    send('tips_offer_answered', { answer: 'no' }, { page });
    applyState(answerOffer(store, false));
    hideOffer();
  });

  const onStep = (ev: Event): void => {
    const detail = (ev as CustomEvent<WizardStepDetail>).detail;
    closeTour();
    clearMarkers();
    if (!state.on) return;
    drawMarkers(detail.id);
    const activeTag = doc.activeElement ? doc.activeElement.tagName.toUpperCase() : null;
    if (shouldAutoPlay({ on: state.on, stepId: detail.id, toured, activeTag })) {
      void tourStep(detail.id, 'auto');
    }
  };
  root.addEventListener(WIZARD_STEP_EVENT, onStep);

  return {
    destroy(): void {
      gone = true;
      root.removeEventListener(WIZARD_STEP_EVENT, onStep);
      closeTour();
      clearMarkers();
    },
  };
}
