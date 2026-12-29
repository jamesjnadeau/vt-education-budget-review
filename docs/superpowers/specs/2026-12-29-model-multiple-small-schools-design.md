# Several small schools on the model page (Step 4) and the combiner

Status: approved 2026-12-29; Phase 1 built (PR #215); Phase 2 built (see the notes at the end). Size: small change per phase.

**Phases.** Phase 1 builds the shared piece and uses it on `/model` (this branch). Phase 2 adopts it on `/combiner` as its own branch and PR. Phase 1 leaves the combiner unchanged. The owner asked for the combiner too, on the view that it shares most of the code.

## Intent and why

Step 4 of `/model` ("Sparse areas and small schools") takes one small school: one name box and one enrollment box. Some districts have several small schools, and each one earns its own weight under 16 V.S.A. § 4010(d)(5). A visitor modelling such a district cannot enter them all, so the weighted count comes out low.

The math engine already handles this. `computeWeightedMembership` loops over `small_schools` and adds one weight per school. The limit is only on the page.

## Goals

- A visitor can enter any number of small schools (cap 10) on Step 4.
- Each school gets its own weight row in the math, and clicking that row focuses that school's enrollment box.
- Share links carry every school. Links made before this change still open the same way.
- When a district is loaded, its schools are offered as suggestions (see Prefill).

## Non-goals

- No change to the weight tiers or the density check. The engine gets one additive change: each school may carry the box row it was typed in (`SmallSchool.row`), and its enrollment slot is numbered (`small_school_enrollment`, `_2`, `_3`, ...). School 1's output is unchanged (pinned by a snapshot test).
- Phase 1 does not touch `/combiner`; Phase 2 covers it.
- No claim that a suggested school qualifies for anything. The density check still decides.

## Approaches

- **A. Rows you add (chosen by the owner).** Step 4 starts with one row. "Add another small school" adds a row; each row has Remove.
- B. One text box, a line per school. Rejected: no per-box math focus, easy typing mistakes.
- C. Five fixed rows. Rejected: longer page for everyone, arbitrary cap.

## Design

**Boxes.** Row 1 keeps ids `small-school-name` and `small-school-enrollment`. Row *n* (2..10) uses `small-school-name-n` and `small-school-enrollment-n`. Rows are created by the page script; the markup holds a container and the button. The cap is a single constant.

**Compute.** `model-compute.ts` reads rows 1..10 and builds `small_schools` from every row with a name. A row with a name and no enrollment stays in the list, but the engine adds no weight row for a school with no enrollment (same as one school today); the page marks the blank enrollment box instead (`blankBoxes` / `boxApplies`). A row with no name is ignored, as today.

**Share link.** Row 1 keeps `school` and `enrollment`. Row *n* uses `school_n` and `enrollment_n`. Only non-empty rows are written. `SHARE_FIELDS` gains the extra ids so `encode`/`decode` stay one registry. Old links decode unchanged. Opening a link with `school_3` creates rows up to 3.

**Math follows the box.** The engine tags every school's enrollment row with the same slot, `small_school_enrollment`. The wizard map (`steps.ts` `BOX_FOR_SLOT`) points that slot at one box. The engine will number the schools in order (a small, additive change to the tag), and the map will resolve school *n* to row *n*'s box. Which of the two places owns the numbering is for the plan to settle; the rows must end up in the same order as the boxes.

**Other places that name the two ids** and need the extra ids: `wizard/boxes.ts` (unit and "applies" rule), `wizard/model-page.ts` (the "applies" check reads whether a school name is filled), `report/foundation-report.ts` (unit table), and the district reset (`district-reset.ts`). The test-only scenario builders (`wizard/matrix-reader.ts`, `tree-matrix.ts`) stay at one school. The district reset, like the Start cards, leaves every school row alone: the rows hold the visitor's schools (typed, or ticked from a suggestion), not the district's figures. It only hides and empties the suggested-schools block.

**Prefill.** When a visitor loads a district, `combinerData.districts[entity].schools` lists its public schools with `average_enrollment`. Schools whose average is under 250 (the top of the weight tiers) are offered as suggested rows, using the page's existing suggestion mechanism: a "use suggestion" checkbox that, when ticked, fills the row and marks it as an estimate (so a shared link keeps the label). Nothing is filled without a tick.

Caveats, to check in the plan before building:
- **Checked (Task 6, from source and a script).** `average_enrollment` is the mean of AOE's October 1 counts for the two latest school years in the fall-enrollment file, today school years 2025 and 2026 (counted October 1, 2024 and 2025):
  - `tools/src/small-sparse/build.ts:252` sets `enrollmentYears = latestYears(fall)` (the two newest years in the data, `tools/src/small-sparse/enrollment.ts:120-124`); `:253` sets the as-of year to the later one plus 1; `:333-334` pass that and `two_year_average` to the engine; `:400` copies `statutory.enrollment.averageEnrollment`.
  - `model/src/small-sparse.ts:369-373` (`enrollmentYears`): for `two_year_average` the years are `[fiscalYear - 2, fiscalYear - 1]`. `:413-416` take the mean of those two years. A year with no AOE figure blocks the mean (`:403-406` comment, `:457` returns `averageEnrollment: null`). So `null` means a missing year, not zero.
  - `tools/src/combiner-data.ts:431` copies `sc.average_enrollment` unchanged into `schools[].average_enrollment`. The built `small-sparse.json` records the years as `enrollment_school_years: [2025, 2026]`; `combiner.json` has `fiscal_year: 2026`.
  - **The law defines the two years.** 16 V.S.A. § 4010(b)(3)(B) (`model/statute/2026-11-29/16-vsa-4010.txt:45-47`, same text in `2026-07-29/...:43-45`): "average two-year enrollment" means the average enrollment of the two most recently completed school years, and enrollment is the pupils enrolled on October 1. The § 4010(d)(5) tiers (`model/parameters/fy2028.yaml:312-339`) use that term.
  - **The model does not compute this figure.** The page's small-school enrollment is a box the visitor fills (`model/src/membership.ts:687` takes `school.average_two_year_enrollment` as an input). The page's own year pair is the loaded fiscal year and the one before it (`site/src/scripts/model-tool.ts:1074-1075`, `model-compute.ts:132-133`), but that pair is for average daily membership (§ 4001), not for small-school enrollment.
  - **Result.** For a loaded fiscal year N, the law's two years are school years N-2 and N-1 (school year = the year it ends in, as `build.ts:469` labels them). The data's years are fixed at 2025 and 2026. They match the law only when N = 2027. For FY2026 the law's years are 2024 and 2025; for FY2028 they are 2026 and 2027 (2027 is not counted yet). The loadable years are 2025, 2026, 2027, 2028 and 2030 (`site/src/generated/parameters.json`). So the suggestion text must name the years the figure covers, taken from the data (`enrollment_school_years`, not hard-coded), and the estimate note must say the figure may cover different years than the law's two-year average for the loaded year.
- Some schools have `average_enrollment: null` (4 of 280; see counts below). They are listed by name with no enrollment suggested.
- **Counts** (`/workspace/scratch/seat-t6/count.py` over `site/src/generated/combiner.json`; "such school" = `average_enrollment` null or under 250): 83 of 131 districts have at least one such school; 183 such schools; 4 schools have `average_enrollment: null`; 47 districts have more than one such school; the most in one district is 6 (`ud/kingdom-east-64`, `ud/lake-region-union-elementary-middle`, `ud/windham-southeast-96`; then 5 each for `ud/mountain-views` and `ud/southwest-vermont-union-elementary-87`). The cap of 10 is never reached by suggestions.
- The combiner page deliberately says "nothing below is filled in for you." That text is about a different test (grade size under 12); this prefill only offers, never fills.
- Suggestions apply to a loaded district only. A pooled or typed-in district has none.

## Public text

Everything a visitor reads follows `AGENT.md`'s 5th-grade rule. Draft strings: "Add another small school", "Remove this school", "Small school 2 name (optional)", "Small school 2: average two-year enrollment", "Schools we found for this district. Tick to use them." Each is checked against the rule when written.

## Constraints

- Fetch rules: no new sources are pulled; prefill uses data already built into the page.
- Checks to run before "done": `cd site && npm run build && npm run check`, root `npm run typecheck`, `npx vitest run`.

## Left to the builder

- Where the school numbering lives (engine tag vs. wizard map).
- Exact suggestion UI (one checkbox per school vs. one "use all" box). Default: one per school.
- Tests: rows 1..3 in compute; share round trip incl. an old link; math focus for school 2; reset and Start cards leave the rows.

## Phase 1 notes (built)

- /combiner is unchanged in source. Its built page differs from an `origin/main` build only by content-hash names of shared chunks (the combiner bundle differs only in minified local names).
- Decided: on `/model` a new district (or a Start card) clears the rows a tick filled; typed rows stay.

## Phase 2 notes (built)

- On `/combiner` a change of picks clears only the tick-filled rows whose district is no longer picked. A kept row keeps its tick, values and estimate mark.
- The share link carries `school_n`, `enrollment_n`, `school_in_n` for rows 2..10, and `school_est` (the rows whose enrollment was ticked, so it is marked an estimate). Old links open unchanged.
- A school name repeated anywhere in the pool is refused.
- The printed report and CSV list every school row.
- With today's data the school boxes and the suggestions never show on the real page: a pick hides them when AOE publishes its weights, and all 120 usable districts have them. Row 1 was already hidden this way before Phase 2. The rows show when a pick lacks published weights.
- Follow-ups: three label sets for a row's boxes (page, math and report); the link note numbers rows 2..10 but not row 1.

## Shared piece (built in Phase 1)

A small module, `site/src/scripts/small-school-rows.ts`, with no DOM in its logic:
- the cap (10) and the id/param naming rule (`name`, `name-2`, `school_2`),
- reading rows from a box reader into a school list, and writing a decoded link back to a row count,
- the slot-to-box rule: school *n* of the engine's `small_school_enrollment` slot maps to row *n*'s enrollment box. Both `/model` (`wizard/steps.ts` `BOX_FOR_SLOT`) and `/combiner` (`combiner-steps.ts` `boxForSlot`) have the same slot-to-box map shape, so one rule serves both.
- a small DOM helper that renders the add/remove buttons and the rows from a template, given the ids and labels.

## Phase 2: the combiner

What differs from `/model`, found on `origin/main`:
- Each school has **three** boxes: name (`combiner-school`), enrollment (`combiner-enrollment`) and "in which district" (`combiner-school-in`, a list of the picked districts). Each added row gets all three, and the district list is refilled for every row when the picks change (`renderSchoolIn`).
- Share state (`CombinerShareState`: `school`, `enrollment`, `schoolIn`; params `school`, `enrollment`, `school_in`) gets `school_n`, `enrollment_n`, `school_in_n`. Row 1 and old links are unchanged. The "This link filled in some figures" note lists every school.
- `planCombiner` (`combiner-view.ts`) today builds one `SmallSchool` and hands it to the one member it belongs to. It becomes a list: each school goes to the member named in its own row, and each row is checked for a name, a district among the picks and a valid enrollment, with the problem pointing at that row's box.
- `toMember` takes a list of schools for its member instead of one.
- The page hides the school boxes when every pick has AOE's published weighted amounts (`combiner-groups.ts`); all added rows hide with them, and the group's existing "already counted" line stays.
- A blank-enrollment school gets an "extra weight (enrollment blank)" row named by the school (`blockBlankSmallSchools`, `combine.ts`). Those rows are keyed by name, so two schools with the same name would collide; the plan must say how a repeated name is handled (default: reject a repeated name in the same district with a plain message).
- Prefill: the page already lists each picked district's schools beside the boxes, for reference. Phase 2 adds the same "use suggestion" tick there, and since each listed school belongs to a known district, the district box is filled too. The existing sentence "nothing below is filled in for you" is reworded (only ticked suggestions fill anything). Only schools with an average enrollment under 250 are offered, and only when the pick does not have AOE's published weights.
- Pooled density: the pool's density gates every school, as today.
