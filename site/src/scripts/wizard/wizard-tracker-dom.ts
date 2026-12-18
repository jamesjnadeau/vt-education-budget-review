/**
 * DOM glue for the wizard tracker. Kept tiny; decisions (dedupe, completion) live in
 * wizard-tracker.ts. DOM facts this file assumes (change them and update here):
 *  - Field boxes are inputs whose `id` is the box id the tracker's `stepOfBox` knows. Only the
 *    id is read, never the value.
 *  - The "legal words" fold is `<details class="wizard-why">` (math-view.ts, row markup ~line 211),
 *    inside a `[data-row="<row key>"]` element.
 *  - Its `<summary>` text is exactly `In legal words` (engine explanation) or `From the law`
 *    (law lines only). Exactly `In legal words` => kind 'legal'; anything else => 'law'.
 *  - `toggle` does not bubble, so it is heard in the capture phase. A math redraw re-fires
 *    `toggle` for rows rendered open; the tracker dedupes per row.
 */

import type { WizardTracker } from './wizard-tracker.ts';

type Listener = (event: { target: unknown }) => void;

export interface ListenerHost {
  addEventListener(type: string, listener: Listener, capture?: boolean): void;
}

interface IdTarget {
  id?: unknown;
}

interface WhyTarget {
  open?: unknown;
  matches?: (selector: string) => boolean;
  closest?: (selector: string) => { dataset?: { row?: string } } | null;
  querySelector?: (selector: string) => { textContent: string | null } | null;
}

const LEGAL_SUMMARY = 'In legal words';

export function attachTrackerListeners(
  root: ListenerHost,
  tracker: WizardTracker,
  win: ListenerHost,
): void {
  root.addEventListener('input', (event) => {
    const target = event.target as IdTarget | null;
    const id = target?.id;
    if (typeof id === 'string' && id !== '') tracker.fieldChanged(id, 'typed');
  });

  root.addEventListener(
    'toggle',
    (event) => {
      const target = event.target as WhyTarget | null;
      if (!target || typeof target.matches !== 'function') return;
      if (!target.matches('details.wizard-why') || target.open !== true) return;
      const row = target.closest?.('[data-row]')?.dataset?.row;
      if (row === undefined || row === '') return;
      const summary = target.querySelector?.('summary')?.textContent;
      tracker.legalWordsOpened(row, summary === LEGAL_SUMMARY ? 'legal' : 'law');
    },
    true,
  );

  win.addEventListener('pagehide', () => tracker.abandon());
  // A page restored from the back/forward cache is live again: re-arm, so a later leave is reported.
  win.addEventListener('pageshow', (event) => {
    if ((event as { persisted?: unknown }).persisted === true) tracker.resume();
  });
}
