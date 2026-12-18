/**
 * The one typed door to PostHog. Every analytics event is named in EventMap, so a
 * misspelt event or property fails typecheck. Nothing a visitor types may appear in
 * any property: fields are named by box id, rows by row key, districts by slug.
 *
 * posthog is absent in dev, previews and when the script is blocked; track() then
 * does nothing.
 */

export type PageId = 'funding_taxes' | 'foundation_best_guess' | 'combiner';

export interface EventMap {
  // Existing events, properties exactly as sent today.
  model_result_viewed: {
    source: string;
    has_estimates: boolean;
    fiscal_year?: number;
    adjusted?: boolean;
  };
  parameter_mode_selected: { mode: 'example' | 'live'; fiscal_year?: number; adjusted?: boolean };
  scenario_link_shared: { delivery: 'clipboard' | 'manual' };
  shared_link_opened: { field_count: number; estimate_count: number };
  district_prefill_applied: { fiscal_year: number; adjusted: boolean };
  estimate_suggestion_toggled: { field: string; checked: boolean; lower_limit?: boolean };
  town_selected: { town: string; source: 'picker' };
  // New wizard events (these also carry `page`).
  wizard_step_viewed: { step: string; index: number };
  wizard_field_changed: { field: string; step: string; source: 'typed' | 'suggestion' | 'prefill' };
  wizard_completed: Record<string, never>;
  wizard_abandoned: { last_step: string };
  legal_words_opened: { row: string; kind: 'legal' | 'law' };
  district_selected: { entity: string; source: 'wizard' | 'combiner' };
  survey_step_reached: Record<string, never>;
}

export type Sink = (
  event: string,
  properties: Record<string, string | number | boolean> | undefined,
  beacon: boolean,
) => void;

export interface TrackOptions {
  page?: PageId | string;
  beacon?: boolean;
}

declare global {
  interface Window {
    posthog?: {
      capture: (
        event: string,
        properties?: Record<string, string | number | boolean>,
        options?: { transport?: 'sendBeacon' | 'XHR' | 'fetch' },
      ) => void;
    };
  }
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
