/**
 * Which wizard analytics events to send, and when. Pure logic: no DOM, no window, no
 * posthog. The caller injects `send` (the function `trackWith(sink)` returns) and
 * reports what happened. Nothing a visitor types is ever passed in: fields are named
 * by box id, rows by row key, districts by slug.
 */

import type { PageId, trackWith } from '../../lib/track.ts';

export interface TrackerConfig {
  page: PageId;
  stepIds: readonly string[];
  stepOfBox: ReadonlyMap<string, string>;
  completion: { step: string; needsRate: boolean };
  send: ReturnType<typeof trackWith>;
}

/** The step whose view completes the wizard on each page, and whether a computed rate is also needed. */
export function completionFor(page: PageId): { step: string; needsRate: boolean } {
  switch (page) {
    case 'funding_taxes':
      return { step: 'result', needsRate: true };
    case 'foundation_best_guess':
      return { step: 'compare', needsRate: false };
    case 'combiner':
      return { step: 'result', needsRate: false };
  }
}

export interface WizardTracker {
  stepShown(index: number): void;
  rateComputed(): void;
  fieldChanged(boxId: string, source: 'typed' | 'suggestion' | 'prefill'): void;
  legalWordsOpened(row: string, kind: 'legal' | 'law'): void;
  districtSelected(entity: string, source: 'wizard' | 'combiner'): void;
  abandon(): void;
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
    rateComputed() {
      rateSeen = true;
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
  };
}
