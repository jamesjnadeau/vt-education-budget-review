# Wizard analytics events: design

Status: draft for owner approval. Read against `origin/main` at cc054fc. Nothing built.

## Intent and why

The owner wants to learn how people use the wizards: where they get stuck, which steps and
inputs are used most, which "In legal words" explanations people read, and which communities
(towns/districts) are interested. Session replay was considered and **rejected**: nothing the
visitor types into a form may reach PostHog. Events carry only what we choose to send, so
they are the safer tool. Funnels, a most-used breakdown and a short survey are built on them.

## Goals

- Step-level funnel per wizard page (viewed -> field touched -> completed / abandoned).
- Most-used fields and steps, by `page` and `field`.
- Which "In legal words" rows get opened.
- Which towns/districts are picked, from the wizard's district dropdown, the combiner, and the `/my` picker.
- A PostHog survey shown on the last two steps of each wizard page.

## Non-goals

- No session recording, autocapture, heatmaps (all need or imply capturing form content).
- No person identification (`identify()` stays unused; `person_profiles: 'identified_only'` stays).
- Web Vitals: not in scope.
- Creating PostHog dashboards/funnels/survey is done in the PostHog UI; the repo documents
  their definitions only.

## Anti-goals (failure even if it works)

- Any event property that holds, derives from, or can reconstruct a value a visitor typed or
  an estimate they entered (dollar amounts, enrollment, rates). A field is named by id only.
- Any URL with a query/fragment leaving the browser (the existing `before_send` strip stays).
- PostHog loading outside the production Netlify context (existing opt-in rule stays).

## Constraints

- Same production-only opt-in as `components/posthog.astro` / `lib/analytics.ts`.
- `window.posthog` is absent in dev and previews; every call must tolerate that.
- Three wizard pages, named by `data-page` on `[data-wizard]`: `funding_taxes`,
  `foundation_best_guess` (same steps minus `result`), and `combiner`. The first two use
  `wizard/steps.ts` / `page-steps.ts`; the combiner uses `COMBINER_STEP_SET`
  (`combiner-steps.ts`).
- `initWizard(root, { steps, onStep })` in `wizard/shell.ts` is the step-change seam for all
  three pages. `onStep` is called only from `finish()` (a completed move), never for the
  opening step.

## Approaches considered

1. **Hand-placed `capture()` calls** (today's pattern: wrappers in `model-tool.ts` and
   `combiner-tool.ts`; `my-picker.ts` calls `window.posthog?.capture` directly). Smallest diff;
   names and properties scatter, and nothing prevents a value leaking into a property.
2. **One shared tracking module (chosen by owner).** `lib/track.ts` holds a typed catalogue of
   every event and its allowed properties; call sites use `track(name, props)`. A test fails
   if a property could carry an input value. The catalogue doubles as funnel documentation.
3. **PostHog autocapture + data attributes.** Least code, but re-enables autocapture, which
   conflicts with the privacy rule. Rejected.

## Design (approach 2)

### Module

`site/src/lib/track.ts`: a closed map `EventMap` of event name -> property types. `track()`
no-ops when `window.posthog` is absent. Existing events (`model_result_viewed`,
`parameter_mode_selected`, `scenario_link_shared`, `shared_link_opened`,
`district_prefill_applied`, `estimate_suggestion_toggled`, `town_selected`) move into the
catalogue with unchanged names and properties, so existing dashboards keep working. Today
`page` is added inconsistently (model-tool only when the wizard names a page; combiner via
`withWizardPage`; `town_selected` has none); `track()` keeps each event's current `page`
behaviour. One `Window.posthog` declaration lives in `track.ts`; the two wrappers and
`my-picker.ts`'s own declaration are removed.

### New events

| Event | When | Properties |
|---|---|---|
| `wizard_step_viewed` | `onStep` (step id = `set.ids[i]`, `index = i + 1`), once per step per page load. The opening step is sent right after `initWizard` returns, from `wizard.current()` | `step`, `index`, `page` |
| `wizard_field_changed` | first change of a field per page load | `field` (box id), `step`, `source`: typed / suggestion / prefill |
| `wizard_completed` | see Completion | `page` |
| `wizard_abandoned` | `pagehide`, if a step was viewed and completion has not fired; sent with `posthog.capture(..., { transport: 'sendBeacon' })` | `last_step`, `page` |
| `legal_words_opened` | first open of a row's `details.wizard-why` per row per load; capture-phase `toggle` listener on the wizard root (as `model-page.ts:291`), filtered to `open === true`. Redraws via `innerHTML` re-fire `toggle` for rows already open (tested in Chrome); the once-per-row set absorbs that | `row` (`closest('[data-row]').dataset.row`), `kind`: legal ("In legal words") / law ("From the law"), `page` |
| `district_selected` | user-initiated picks only, once per slug per load: `load-entity` change on the model pages (`model-tool.ts:1415`), and `setPicks()` on the combiner's `districts` step from user action, never from `applyState` (shared links). The combiner's `town-picker.ts` is a filter, not an interest pick and is not instrumented | `entity` (slug, e.g. `town/winooski`), `source`: wizard / combiner |
| `survey_step_reached` | entering either of the page's last two steps | `page` |

`town_selected` (from `/my`) is unchanged; breakdowns that want all picks union
`town_selected` and `district_selected`.

### Completion

- `funding_taxes`: first time the `result` step is shown with a non-null billed rate (my call).
  The existing `model_result_viewed` stays as is; it fires on the first rate on any step.
- `combiner`: first time the `result` step is shown; a deep link opening on `result` counts.
- `foundation_best_guess`: no `result` step; see Open.

### Survey

A PostHog survey ("Did this answer your question?" plus optional free text) on the last two
steps of each page, computed from the page's own step list: `funding_taxes` = `result`,
`compare`; `foundation_best_guess` = `state_figure`, `compare`; `combiner` = `result`,
`compare`. PostHog's "user sends event" trigger is not confirmed to filter on event
properties, so the survey triggers on `survey_step_reached` (my call), shown once per visitor.
Free text is the one place a visitor could type their own numbers; see Open.

### Guardrail test

`lib/track.test.ts`: catalogue properties are ids/enums/numbers; `EventMap` uses id-union
types for `field`, `step`, `row`, `entity`; a source scan fails on `.value` or `valueOf(`
inside a `track(` call; existing `posthogConfig` tests unchanged.

### Docs

README analytics paragraph updated (it currently says picking a town sends one event);
`docs/analytics.md` lists each event, its properties, and the funnel/survey definitions to
create in PostHog.

## Decided by the owner

- Events, not recordings. Survey on the last two wizard steps.
- Events for "In legal words" opens and for town selection.
- Shared tracking module (approach 2).

## My calls (check these)

- Once-per-load de-duplication for field, step, legal-words and district events.
- `wizard_abandoned` via `pagehide`/`sendBeacon`.
- Combiner page included, since it shares `initWizard`.
- `legal_words_opened` counts "From the law" too, tagged `kind`.
- `survey_step_reached` as the survey trigger.
- `wizard_completed` on `funding_taxes` = result step shown with a non-null rate.
- Both `district_selected` and `district_prefill_applied` stay.
- `wizard_field_changed` `source` tagged at the write sites: `typed` from the `input`
  listener, `suggestion` from the estimate checkbox handler, `prefill` from the apply
  functions (programmatic writes don't dispatch `input`).
- IP addresses: posthog-js's `ip` init option is deprecated and has no effect; the only
  control is the PostHog project setting "Discard client IP data" (owner action, see Open).

## Left to the builder

Exact call sites in `model-tool.ts` and `combiner-tool.ts`; file layout; the source-scan
mechanics.

## Checked

- Client-side storage: the only app cookie is `my_town` (a town slug); no localStorage or
  sessionStorage in site source. Share links put typed inputs in the query string; the existing
  `before_send` strips only five top-level URL properties. Builder must confirm nested URL
  properties and `$pageview` on `history.replaceState` (the wizard replaces the hash per step)
  are covered, and extend the strip if not.
- Combiner step ids: start, districts, students, extra_weight, sparse_small, spending_town,
  state_figure, result, compare.
- Builder to confirm the combiner's strip rows carry `data-row` and `wizard-why`.

## Owner decisions after the builder check (approved 2026-12-18)

- `wizard_completed` on `foundation_best_guess` = the last step (`compare`) is first shown.
- Survey: a rating plus an optional comment, with a "no personal details" line (my
  recommendation, accepted).
- "Discard client IP data" is switched on in PostHog (owner did it).
- Design approved; next step is the implementation plan.
