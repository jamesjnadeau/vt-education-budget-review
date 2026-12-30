/**
 * Which wizard analytics events to send, and when. Pure logic: no DOM, no window, no
 * posthog. The caller injects `send` (the function `trackWith(sink)` returns) and
 * reports what happened. Nothing a visitor types is ever passed in: fields are named
 * by box id, rows by row key, districts by slug.
 */

import type { PageId, trackWith } from '../../lib/track.ts';

/** The pages that are wizards. Merger Comparisons has no wizard, so no step or completion to track. */
export type WizardPageId = Exclude<PageId, 'merger_comparisons'>;

export interface TrackerConfig {
  page: WizardPageId;
  stepIds: readonly string[];
  stepOfBox: ReadonlyMap<string, string>;
  completion: { step: string; needsRate: boolean };
  send: ReturnType<typeof trackWith>;
}

/** The step whose view completes the wizard on each page, and whether a computed rate is also needed. */
export function completionFor(page: WizardPageId): { step: string; needsRate: boolean } {
  switch (page) {
    case 'funding_taxes':
      return { step: 'result', needsRate: true };
    case 'foundation_best_guess':
      return { step: 'compare', needsRate: false };
    case 'combiner':
      return { step: 'result', needsRate: false };
  }
}

/** The page's step ids and box map, as the tracker reads them (a page's `StepSet` fits). */
export interface TrackerStepSet {
  readonly ids: readonly string[];
  readonly stepOfBox: ReadonlyMap<string, string>;
}

/** Everything the tracker needs about a page except how to send: used by every wizard page, so none hard-codes its own. */
export function trackerConfigFor(page: WizardPageId, set: TrackerStepSet): Omit<TrackerConfig, 'send'> {
  return { page, stepIds: set.ids, stepOfBox: set.stepOfBox, completion: completionFor(page) };
}

/**
 * Start tracking once the wizard is built: replay a rate that was computed before the tracker
 * existed (a shared link computes it before mount), then report the step the wizard opened on
 * (a deep link opens mid-wizard, or on the result, and counts).
 */
export function startTracking(t: WizardTracker, state: { rateReady: boolean; opening: number }): void {
  if (state.rateReady) t.rateComputed(true);
  t.stepShown(state.opening);
}

/** The page cleared its result (no parameter file): the rate no longer counts. Returns the new rate flag. */
export function clearRate(t: Pick<WizardTracker, 'rateComputed'> | null): false {
  t?.rateComputed(false);
  return false;
}

export interface WizardTracker {
  stepShown(index: number): void;
  /** Whether the billed rate is computed right now. The latest call wins, so a rate that goes blank no longer counts. */
  rateComputed(hasRate?: boolean): void;
  fieldChanged(boxId: string, source: 'typed' | 'suggestion' | 'prefill'): void;
  legalWordsOpened(row: string, kind: 'legal' | 'law'): void;
  districtSelected(entity: string, source: 'wizard' | 'combiner'): void;
  abandon(): void;
  /** The page came back from the back/forward cache after being left: a later leave is reported again. */
  resume(): void;
}

export function createWizardTracker(config: TrackerConfig): WizardTracker {
  const { page, stepIds, stepOfBox, completion, send } = config;
  const stepsSeen = new Set<string>();
  const fieldsSeen = new Set<string>();
  const rowsSeen = new Set<string>();
  const districtsSeen = new Set<string>();
  const surveyIds = stepIds.slice(-2);
  let surveySent = false;
  let rateSeen = false;
  let completed = false;
  let abandoned = false;
  let lastStep: string | undefined;

  function evaluateCompletion(): void {
    if (completed) return;
    if (!stepsSeen.has(completion.step)) return;
    if (completion.needsRate && !rateSeen) return;
    completed = true;
    send('wizard_completed', {}, { page });
  }

  return {
    stepShown(index) {
      const step = stepIds[index];
      if (step === undefined) return;
      lastStep = step;
      if (!stepsSeen.has(step)) {
        stepsSeen.add(step);
        send('wizard_step_viewed', { step, index: index + 1 }, { page });
      }
      if (!surveySent && surveyIds.includes(step)) {
        surveySent = true;
        send('survey_step_reached', {}, { page });
      }
      evaluateCompletion();
    },
    rateComputed(hasRate = true) {
      rateSeen = hasRate;
      evaluateCompletion();
    },
    fieldChanged(boxId, source) {
      const step = stepOfBox.get(boxId);
      // At most one event per box per source, so an edit of a prefilled box still counts.
      const key = `${boxId}\u0000${source}`;
      if (step === undefined || fieldsSeen.has(key)) return;
      fieldsSeen.add(key);
      send('wizard_field_changed', { field: boxId, step, source }, { page });
    },
    legalWordsOpened(row, kind) {
      if (rowsSeen.has(row)) return;
      rowsSeen.add(row);
      send('legal_words_opened', { row, kind }, { page });
    },
    districtSelected(entity, source) {
      if (districtsSeen.has(entity)) return;
      districtsSeen.add(entity);
      send('district_selected', { entity, source }, { page });
    },
    abandon() {
      if (abandoned || completed || lastStep === undefined) return;
      abandoned = true;
      send('wizard_abandoned', { last_step: lastStep }, { page, beacon: true });
    },
    resume() {
      abandoned = false;
    },
  };
}
