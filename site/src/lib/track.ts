/**
 * The one typed door to PostHog. Every analytics event is named in EventMap, so a
 * misspelt event or property fails typecheck. Nothing a visitor types may appear in
 * any property: fields are named by box id, rows by row key, districts by slug.
 *
 * posthog is absent in dev, previews and when the script is blocked; track() then
 * does nothing.
 */

export type PageId = 'funding_taxes' | 'foundation_best_guess' | 'combiner' | 'merger_comparisons';

export interface EventMap {
  // Existing events, properties exactly as sent today.
  model_result_viewed: {
    source: 'example' | 'blank' | 'prefill' | 'shared_link';
    has_estimates: boolean;
    fiscal_year?: number;
    adjusted?: boolean;
  };
  parameter_mode_selected: { mode: 'example' } | { mode: 'live'; fiscal_year: number; adjusted: boolean };
  scenario_link_shared: { delivery: 'clipboard' | 'manual' };
  shared_link_opened: { field_count: number; estimate_count: number };
  district_prefill_applied: { fiscal_year: number; adjusted: boolean };
  estimate_suggestion_toggled: { field: string; checked: boolean; lower_limit?: boolean };
  town_selected: { town: string; source: 'picker' };
  lower_limits_toggled: { checked: boolean };
  // New wizard events (these also carry `page`).
  wizard_step_viewed: { step: string; index: number };
  wizard_field_changed: { field: string; step: string; source: 'typed' | 'suggestion' | 'prefill' };
  wizard_completed: Record<string, never>;
  wizard_abandoned: { last_step: string };
  legal_words_opened: { row: string; kind: 'legal' | 'law' };
  district_selected: { entity: string; source: 'wizard' | 'combiner' };
  survey_step_reached: Record<string, never>;
  // The report and CSV exports (these also carry `page`).
  results_exported: { format: 'csv' | 'report' | 'print' | 'xlsx' };
  // The guided tips (these also carry `page`).
  tips_offer_answered: { answer: 'yes' | 'no' };
  tips_tour_started: { step: string; source: 'button' | 'auto' | 'marker' | 'offer' };
  tips_tour_finished: { step: string; reached_end: boolean };
}

// Adding an EventMap key without listing it here fails typecheck (missing property),
// and so does listing a name that is not in EventMap (excess property).
const EVENT_NAME_SET: Record<keyof EventMap, true> = {
  model_result_viewed: true,
  parameter_mode_selected: true,
  scenario_link_shared: true,
  shared_link_opened: true,
  district_prefill_applied: true,
  estimate_suggestion_toggled: true,
  town_selected: true,
  lower_limits_toggled: true,
  wizard_step_viewed: true,
  wizard_field_changed: true,
  wizard_completed: true,
  wizard_abandoned: true,
  legal_words_opened: true,
  district_selected: true,
  survey_step_reached: true,
  results_exported: true,
  tips_offer_answered: true,
  tips_tour_started: true,
  tips_tour_finished: true,
};

/** Every event name, for the doc-names test in track.test.ts. */
export const EVENT_NAMES: readonly (keyof EventMap)[] = Object.keys(EVENT_NAME_SET) as (keyof EventMap)[];

export type Sink = (
  event: string,
  properties: Record<string, string | number | boolean> | undefined,
  beacon: boolean,
) => void;

export interface TrackOptions {
  page?: string | undefined;
  beacon?: boolean;
}

type TrackFn = <K extends keyof EventMap>(name: K, props: EventMap[K], opts?: TrackOptions) => void;

/** Same logic as track(), with the destination injected (for tests). */
export function trackWith(sink: Sink): TrackFn {
  return (name, props, opts) => {
    const merged = { ...props, ...(opts?.page ? { page: opts.page } : {}) } as Record<
      string,
      string | number | boolean
    >;
    sink(name, merged, opts?.beacon === true);
  };
}

const posthogSink: Sink = (event, properties, beacon) => {
  if (typeof window === 'undefined') return;
  const ph = window.posthog;
  if (!ph) return;
  if (beacon) ph.capture(event, properties, { transport: 'sendBeacon' });
  else ph.capture(event, properties);
};

export const track: TrackFn = trackWith(posthogSink);
