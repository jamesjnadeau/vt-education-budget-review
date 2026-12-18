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
- Which towns/districts are picked, from the wizard's district dropdown and the `/my` picker.
- A PostHog survey shown on the last two steps of each wizard page.

## Non-goals

- No session recording, autocapture, heatmaps (all need or imply capturing form content).
- No person identification (`identify()` stays unused; `person_profiles: 'identified_only'` stays).
- Web Vitals: not in scope (owner asked what it gives; not chosen).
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
- Three wizard pages exist, named by `data-page` on `[data-wizard]`: `funding_taxes`,
  `foundation_best_guess` (same steps minus `result`), and `combiner`. Steps for the first two
  are in `wizard/steps.ts` / `page-steps.ts`; the combiner has its own set
  (`combiner-steps.ts`, `COMBINER_STEP_SET`).
- `initWizard(root, { steps, onStep })` in `wizard/shell.ts` is the one step-change seam for
  all three pages.

## Approaches considered

1. **Hand-placed `capture()` calls** (today's pattern in `model-tool.ts`, `combiner-tool.ts`,
   `my-picker.ts`). Smallest diff; names and properties scatter, and nothing prevents a value
   leaking into a property.
2. **One shared tracking module (chosen by owner).** `lib/track.ts` holds a typed catalogue of
   every event and its allowed properties; call sites use `track(name, props)`. A test fails
   if a property could carry an input value. The catalogue doubles as funnel documentation.
3. **PostHog autocapture + data attributes.** Least code, but re-enables autocapture, which
   conflicts with the privacy rule. Rejected.

## Design (approach 2)

### Module

`site/src/lib/track.ts`: a closed map `EventMap` of event name -> property types (string
unions or ids only; no free `string` for anything that could be a value). `track()` merges
`page` from `data-page` (reusing `withWizardPage`), no-ops when `window.posthog` is absent.
Existing events (`model_result_viewed`, `parameter_mode_selected`, `scenario_link_shared`,
`shared_link_opened`, `district_prefill_applied`, `estimate_suggestion_toggled`,
`town_selected`) move into the catalogue with unchanged names and properties, so existing
dashboards keep working.

### New events

| Event | When | Properties |
|---|---|---|
| `wizard_step_viewed` | `onStep` in `initWizard`, once per step per page load | `step` (id), `index` (1-based), `page` |
| `wizard_field_changed` | first change of a field per page load | `field` (box id), `step`, `source`: typed / suggestion / prefill |
| `wizard_completed` | the page's final result is first shown | `page` |
| `wizard_abandoned` | `pagehide`, if a step was viewed and completion has not fired; sent with `sendBeacon` | `last_step`, `page` |
| `legal_words_opened` | first open of a row's "In legal words" fold per row per load | `row` (row key), `page` |
| `district_selected` | `load-entity` change in the model wizard (and the combiner's town picker, if it has a comparable pick) | `entity` (slug, e.g. `town/winooski`), `source`: wizard / combiner |

`town_selected` (from `/my`) stays and gains no new properties; funnels or breakdowns that
want both union `town_selected` and `district_selected`.

### Survey

A PostHog survey ("Did this answer your question?" + optional free text) shown on the last two
steps of each page. "Last two" is computed from the page's own step list, not hardcoded:
`funding_taxes` = `result`, `compare`; `foundation_best_guess` = `state_figure`, `compare`;
`combiner` = its last two ids (builder reads `COMBINER_STEP_SET`). Targeting is by event
(`wizard_step_viewed` with `step` in the pair and `page`), shown once per visitor. Survey copy
tells people not to include personal details, since free text is the one place a visitor could
type their own numbers. Surveys must be enabled in the PostHog project.

### Guardrail test

`lib/track.test.ts`: (a) catalogue properties are typed ids/enums/numbers; (b) a source scan
or call-site test confirms no `track()` call passes `.value` of an input; (c) existing
`posthogConfig` tests unchanged. Details are for the builder.

### Docs

README analytics paragraph updated; a short `docs/analytics.md` lists each event, its
properties, and the funnel/survey definitions to create in PostHog.

## Decided by the owner

- Events, not recordings. Survey on the last two wizard steps.
- Add events for "In legal words" opens and for town selection.
- Shared tracking module (approach 2).

## My calls (check these)

- Once-per-load de-duplication for field, step and legal-words events.
- `wizard_abandoned` via `pagehide`/`sendBeacon`.
- Combiner page included, since it shares `initWizard`.
- Survey free-text warning line.
- Check whether PostHog stores visitor IPs by default and, if configurable in `init`, turn it
  off; builder confirms against PostHog docs before building.

## Left to the builder

Exact call sites in `model-tool.ts` and `combiner-tool.ts`; how "final result first shown" is
detected per page; the guardrail test mechanism; the combiner's town-pick seam; file layout.

## Open

- Combiner "last two steps" ids and whether it has a town pick to instrument.
- Whether anything stored client-side (cookie, localStorage) holds typed values that could ride
  along on events: builder to confirm none does.
