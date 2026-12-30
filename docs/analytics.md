# Analytics events

The site sends product events to PostHog. This page lists every event, the funnels and
breakdowns to build, the survey to set up, and what is never sent.

PostHog loads only on the production Netlify deploy (`PUBLIC_POSTHOG_ENABLED=1` and a
`posthogConfig`). In dev, local builds and previews `window.posthog` is missing and every
call does nothing. All events go through `site/src/lib/track.ts`; the list below comes from
its `EventMap`, and a test (`site/src/lib/track.test.ts`) fails if an event name is missing
from this page.

## 1. Events

`page` is one of `funding_taxes`, `foundation_best_guess`, `combiner` (the `data-page` on the
wizard) or `merger_comparisons` (the Merger Comparisons page, which has no wizard and sends only
`scenario_link_shared`, `shared_link_opened` and `results_exported`; it sends no wizard, survey or
field events). Where "page" appears in the last column it is attached as shown; `town_selected` never
carries it.

| Event | Properties | When it fires |
| --- | --- | --- |
| `model_result_viewed` | `source` (`example`, `blank`, `prefill`, `shared_link`), `has_estimates` (bool), `fiscal_year` (not for the example), `adjusted` (only when true), `page` (only when the wizard names a page) | Once per page load, the first time the model shows a billed rate. |
| `parameter_mode_selected` | `mode` = `example`; or `mode` = `live` with `fiscal_year`, `adjusted`; `page` when named | The reader changes the year / rule-set selector, or picks the "example" start card (which sets the selector to `example` and fires its change). |
| `scenario_link_shared` | `delivery` (`clipboard` or `manual`); `page` when named | The reader asks for a share link. `clipboard` if the copy worked, `manual` if they must copy it by hand. |
| `shared_link_opened` | `field_count`, `estimate_count` (numbers only); `page` when named | The page loads from a link that carries a saved scenario. |
| `district_prefill_applied` | `fiscal_year`, `adjusted`; `page` when named | The reader loads a district's numbers into the form. |
| `estimate_suggestion_toggled` | `field` (box id; on the combiner `combiner-<key>`), `checked` (bool), `lower_limit` (model pages only); `page` when named (combiner: always) | The reader ticks or unticks "use this estimate" on a box. |
| `town_selected` | `town` (slug), `source` = `picker` | The reader submits the "Find my town" picker. No `page`. |
| `lower_limits_toggled` | `checked` (bool); `page` (combiner) | The reader turns the "lowest student counts" switch on or off. |
| `wizard_step_viewed` | `step` (step id), `index` (1-based position), `page` | The first time each step is shown in a page load. A deep link counts: its opening step is viewed once. |
| `wizard_field_changed` | `field` (box id), `step` (the step that holds the box), `source` (`typed`, `suggestion`, `prefill`), `page` | A box changes. Once per box per source per page load. `typed` = the reader changed a box by hand (typing, or choosing in a dropdown such as the district or year picker); `suggestion` = they ticked a "use this" suggestion (the model pages' suggestion boxes, and the combiner's); `prefill` = the page wrote a value into the box after it was ready (model pages only; see "What `prefill` means" below). A box typed in and also prefilled sends two events, one per source. |
| `wizard_completed` | `page` only | Once per page load, when the finish step is shown (see section 5 for each page). |
| `wizard_abandoned` | `last_step` (step id), `page` | When the page is left (`pagehide`; only that event is listened to), if at least one step was viewed and `wizard_completed` has not fired. Sent with `sendBeacon`, at most once per page load, except that a page restored from the back/forward cache re-arms it (`pageshow` with `persisted`), so leave, come back, leave again sends it twice. `abandoned` followed by a `completed` for the same visitor means they came back. |
| `legal_words_opened` | `row` (row key), `kind` (`legal` for "In legal words", `law` for "From the law"), `page` | The reader opens a legal-words fold on a math row. Once per row per page load, even if the math redraws. |
| `district_selected` | `entity` (district slug), `source` (`wizard` or `combiner`), `page` | The reader picks a district: on the model pages, by choosing one in the "load a district" dropdown (the `change` itself, before pressing Load); on the combiner, by pressing Add / Use (a removal never fires). Once per district per page load. A shared link does not fire it. `useAll` (the group and supervisory-union buttons) fires it for every member added, including ones the combine check later rejects: it counts interest. |
| `survey_step_reached` | `page` only | Once per page load, the first time one of the page's last two steps is shown (`funding_taxes`: `result`, `compare`; `foundation_best_guess`: `state_figure`, `compare`; `combiner`: `result`, `compare`). It exists only to trigger the survey. |
| `tips_offer_answered` | `answer` (`yes` or `no`), `page` | The reader answers the one-time "New here?" line on a step-by-step tool. No typed values. |
| `tips_tour_started` | `step` (step id), `source` (`button`, `auto`, `marker`, `offer`), `page` | A tour or one ? tip opens. `auto` = tips are on and a new step opened. No typed values. |
| `tips_tour_finished` | `step` (step id), `reached_end` (bool), `page` | A tour or tip closes. `reached_end` is true if the last tip was shown. No typed values. |
| `results_exported` | `format` (`csv`, `report`, `print` or `xlsx`), `page` (`combiner`, `foundation_best_guess`, `funding_taxes` or `merger_comparisons`) | `csv`: the reader downloads the CSV on the wizard page. `report`: a report page opens and draws a report. `print`: the reader presses "Print or save as PDF" on a report page, or on the Merger Comparisons page (`page` = `merger_comparisons`). `xlsx`: the reader presses "Download Excel" on `/model/` or `/model/foundation/`; sent only after the file is made, never when it fails. No numbers, no link, no file text. |

### Step ids per page

| Page | Steps, in order (`index` = position, from 1) |
| --- | --- |
| `funding_taxes` | `start`, `students`, `extra_weight`, `sparse_small`, `spending_town`, `state_figure`, `result`, `compare` (8) |
| `foundation_best_guess` | the same without `result`: `start`, `students`, `extra_weight`, `sparse_small`, `spending_town`, `state_figure`, `compare` (7) |
| `combiner` | `start`, `districts`, `students`, `extra_weight`, `sparse_small`, `spending_town`, `state_figure`, `result`, `compare` (9) |

### What `prefill` means

`source: prefill` is reported by the model pages when the page itself writes a non-empty value
into a box after `mount`. Call sites in `site/src/scripts/model-tool.ts`:

- `applyStatewidePrefill` (`statewide-avg`) and `applyFoundationRatePrefill` (`foundation-rate`),
  both run by `applyYearPrefills` when the reader changes the year / rule set, and also when a
  district load changes the year.
- `applyDistrictInputs` (a suggestion that is ticked for the reader, any suggested box).
- `fillSpending` (`spending`), `fillFy2025Spending` (`fy2025-spending`), `fillAct84`
  (`act84-decrease`) and `fillBandRow` (the grade-band boxes), run only from `applyAdmPrefill`,
  when a district is picked or its year changes.

Only the two year prefills (`applyYearPrefills`) also run once while the page starts, before
`mount` has made the tracker. Those startup writes are not reported (see the gaps in section 5).
The district-fill functions do not run at startup. The combiner never sends `prefill`.

## 2. Funnels to build

Build one funnel per page. Filter every step on the `page` property.

1. **Completion funnel.** Step 1: `wizard_step_viewed` where `step` is the first step. Then one
   step per later `wizard_step_viewed` (breakdown or separate steps by `step`; `index` gives
   the order). Last step: `wizard_completed`. Use "unique users" and a conversion window of
   one day or less (a visit is one page load).
2. **Where people leave.** Trend or table of `wizard_abandoned` broken down by `last_step`,
   filtered by `page`. Compare it with the `wizard_step_viewed` count for the same step to get
   a drop-off rate. This is a floor, not an exact count (see section 5).
3. **Reach.** `wizard_step_viewed` by `step`, as a bar chart, shows how far people go.

## 3. Breakdowns used most

- `wizard_field_changed` by `field`, then by `source`. Shows which boxes people fill by hand,
  which they take from a suggestion, and which a district load fills. Filter by `page`.
- `legal_words_opened` by `row`, then by `kind`. Shows which rows people want explained.
- `district_selected` by `entity` (and by `source`). Compare with `town_selected` by `town`
  to see which places people look up. `town` is a town slug, `entity` a district slug.
- `model_result_viewed` by `source`, and `shared_link_opened`, for how people arrive at a result.

## 4. Survey

Create it in PostHog (Surveys):

- **Trigger:** the user sends the event `survey_step_reached`.
- **Frequency:** show once per visitor (do not repeat after it is shown or answered).
- **Question 1:** a rating, 1 to 5. Ask how easy the page was to use.
- **Question 2:** open text, **optional**, with this exact line shown above or inside it:
  "Please don't include personal details or your own budget numbers."
- Appearance: a popover is fine. Keep the copy at a 5th-grade reading level (`AGENT.md`).

Owner-only PostHog steps (not code, cannot be done from the repo):

1. Turn on surveys for the PostHog project (Project settings, enable surveys).
2. Keep "Discard client IP data" on. The owner has already done this.
3. Keep Logs (console log capture) and Conversations switched OFF in the PostHog project
   settings; the code cannot force them off. Logs records carry the full page URL including
   the query (a share link holds the reader's numbers) and skip `before_send`.

## 5. Privacy rules and known gaps

**Never sent**

- Anything a visitor types into the wizard. Boxes are named by id (`field`), rows by row key,
  districts by slug. No value, no length, no count of what was typed. `field_count` and
  `estimate_count` count settings in a shared link, not values.
- One exception, on purpose: the survey's optional comment box is free text the visitor types,
  and PostHog stores it as written. The survey shows this line with it: "Please don't include
  personal details or your own budget numbers."
- URL query strings and fragments. A `before_send` in `site/src/components/posthog.astro`
  strips them from the listed URL-bearing keys (and any key whose name says url, href, path,
  referrer or filename), walking nested objects and arrays to a depth limit of 12, including
  `$set` and `$set_once`, and renames object keys that are URLs. It also drops `ph_keyword`
  referrer-search keywords. This is a backstop. The primary protection is that the features
  below are switched off. Share links carry the reader's numbers in the query, so this matters.
- The init forces off exactly five settings: `capture_heatmaps`, `capture_performance` (web
  vitals) and `capture_dead_clicks` are `false`; `mask_all_text` and
  `mask_all_element_attributes` are `true` as a backstop. A test checks all five. It does
  not switch off every PostHog feature: console-log capture (Logs) and Conversations are not
  forced off in code (see the owner steps in section 4).
- No `identify()`. `person_profiles` is `identified_only`, `autocapture` is off, session
  recording is off.

**Known gaps**

- Page-load prefills are not reported. The tracker hooks are no-ops until the wizard is
  mounted, so the startup writes (the year prefills run at the end of model-tool startup, and a
  shared link's fields) send no `wizard_field_changed`. Only later changes are reported.
- `wizard_field_changed` is once per box per source per page load (the key is the pair box +
  source). Many edits to one box by the same source count once; it measures "who used this
  box", not how often.
- Exception capture is on (unhandled errors and unhandled rejections; console errors are off).
  `before_send` (`scrubProperties` in `posthog.astro`) scrubs these events: each stack frame's
  `filename` and `abs_path` lose their query and fragment, and `$exception_message` and every
  `$exception_list[].value` are replaced by the error type name only (`Error` when there is no
  type). So the message text never leaves the browser. The cost: errors are harder to debug.
  Whether to loosen that is an owner decision.
- Campaign parameters (`utm_*`, `gclid` and similar) are **not** stripped. The links this site
  makes for sharing do not carry them, so they appear only when a visitor arrives from a
  campaign link.
- `$exception_steps` and `$sentry_*` properties are not scrubbed. This app does not emit them.
- `wizard_abandoned` fires on `pagehide` and may miss some closes (a killed tab, a crash, a
  browser that skips the event). Treat it as a lower bound.
- The events have not been seen live in production yet (see `docs/follow-ups.md`).

**What `wizard_completed` means on each page**

| Page | Completed when |
| --- | --- |
| `funding_taxes` | The `result` step is shown and a billed rate is computed right now (in either order; a rate that later goes blank does not undo it). A shared link that opens on `result` with a computable rate counts, so each recipient's open can count as a completion. |
| `foundation_best_guess` | The `compare` step is shown. |
| `combiner` | The `result` step is shown. A shared link that opens on `result` counts. |
