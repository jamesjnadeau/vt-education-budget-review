# Analytics events

The site sends product events to PostHog. This page lists every event, the funnels and
breakdowns to build, the survey to set up, and what is never sent.

PostHog loads only on the production Netlify deploy (`PUBLIC_POSTHOG_ENABLED=1` and a
`posthogConfig`). In dev, local builds and previews `window.posthog` is missing and every
call does nothing. All events go through `site/src/lib/track.ts`; the list below comes from
its `EventMap`, and a test (`site/src/lib/track.test.ts`) fails if an event name is missing
from this page.

## 1. Events

`page` is one of `funding_taxes`, `foundation_best_guess` or `combiner` (the `data-page` on the
wizard). Where "page" appears in the last column it is attached as shown; `town_selected` never
carries it.

| Event | Properties | When it fires |
| --- | --- | --- |
| `model_result_viewed` | `source` (`example`, `blank`, `prefill`, `shared_link`), `has_estimates` (bool), `fiscal_year` (not for the example), `adjusted` (only when true), `page` (only when the wizard names a page) | Once per page load, the first time the model shows a billed rate. |
| `parameter_mode_selected` | `mode` = `example`; or `mode` = `live` with `fiscal_year`, `adjusted`; `page` when named | The reader changes the year / rule-set selector. |
| `scenario_link_shared` | `delivery` (`clipboard` or `manual`); `page` when named | The reader asks for a share link. `clipboard` if the copy worked, `manual` if they must copy it by hand. |
| `shared_link_opened` | `field_count`, `estimate_count` (numbers only); `page` when named | The page loads from a link that carries a saved scenario. |
| `district_prefill_applied` | `fiscal_year`, `adjusted`; `page` when named | The reader loads a district's numbers into the form. |
| `estimate_suggestion_toggled` | `field` (box id; on the combiner `combiner-<key>`), `checked` (bool), `lower_limit` (model pages only); `page` when named (combiner: always) | The reader ticks or unticks "use this estimate" on a box. |
| `town_selected` | `town` (slug), `source` = `picker` | The reader submits the "Find my town" picker. No `page`. |
| `wizard_step_viewed` | `step` (step id), `index` (1-based position), `page` | The first time each step is shown in a page load. A deep link counts: its opening step is viewed once. |
| `wizard_field_changed` | `field` (box id), `step` (the step that holds the box), `source` (`typed`, `suggestion`, `prefill`), `page` | A box changes. Once per box per source per page load. `typed` = the reader typed in it; `suggestion` = they ticked an estimate; `prefill` = a district load filled it after the page was ready. |
| `wizard_completed` | `page` only | Once per page load, when the finish step is shown (see section 5 for each page). |
| `wizard_abandoned` | `last_step` (step id), `page` | When the page is hidden or left (`pagehide`), if at least one step was viewed and `wizard_completed` has not fired. Sent as a beacon, once. |
| `legal_words_opened` | `row` (row key), `kind` (`legal` for "In legal words", `law` for "From the law"), `page` | The reader opens a legal-words fold on a math row. Once per row per page load, even if the math redraws. |
| `district_selected` | `entity` (district slug), `source` (`wizard` or `combiner`), `page` | The reader picks a district (the wizard's picker, or the combiner's Add / Use). Once per district per page load. A shared link filling the form does not fire it. |
| `survey_step_reached` | `page` only | Once per page load, when one of the last two steps is shown. It exists only to trigger the survey. |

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

## 5. Privacy rules and known gaps

**Never sent**

- Anything a visitor types. Boxes are named by id (`field`), rows by row key, districts by slug.
  No value, no length, no count of what was typed. `field_count` and `estimate_count` count
  settings in a shared link, not values.
- URL query strings and fragments. A `before_send` in `site/src/components/posthog.astro`
  strips them from every URL-bearing property, including nested `$set` and `$set_once`.
  Share links carry the reader's numbers in the query, so this matters.
- No `identify()`. `person_profiles` is `identified_only`, `autocapture` is off, session
  recording is off.

**Known gaps**

- Page-load prefills are not reported. The tracker hooks are no-ops until the wizard is
  mounted, so fields a shared link or a starting district fills on load send no
  `wizard_field_changed`. Only later changes are reported.
- `wizard_field_changed` is once per box per source per page load. Many edits to one box
  count once; it measures "who used this box", not how often.
- Exception capture is on (unhandled errors and rejections). Error messages and stack frames
  are **not** scrubbed. They could in theory contain page text. This is an owner decision.
- Campaign parameters (`utm_*` and similar) are **not** stripped by `before_send`. They are
  kept on purpose for now; this is an owner decision.
- `wizard_abandoned` fires on `pagehide` and may miss some closes (a killed tab, a crash, a
  browser that skips the event). Treat it as a lower bound.
- The events have not been seen live in production yet (see `docs/follow-ups.md`).

**What `wizard_completed` means on each page**

| Page | Completed when |
| --- | --- |
| `funding_taxes` | The `result` step is shown and a billed rate has been computed. |
| `foundation_best_guess` | The `compare` step is shown. |
| `combiner` | The `result` step is shown. |
