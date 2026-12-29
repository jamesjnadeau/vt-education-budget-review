# Several small schools on the model page (Step 4) and the combiner

Status: draft, awaiting owner approval. Size: small change per phase.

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

- No change to the engine, the weight tiers, or the density check.
- Phase 1 does not touch `/combiner`; Phase 2 covers it.
- No claim that a suggested school qualifies for anything. The density check still decides.

## Approaches

- **A. Rows you add (chosen by the owner).** Step 4 starts with one row. "Add another small school" adds a row; each row has Remove.
- B. One text box, a line per school. Rejected: no per-box math focus, easy typing mistakes.
- C. Five fixed rows. Rejected: longer page for everyone, arbitrary cap.

## Design

**Boxes.** Row 1 keeps ids `small-school-name` and `small-school-enrollment`. Row *n* (2..10) uses `small-school-name-n` and `small-school-enrollment-n`. Rows are created by the page script; the markup holds a container and the button. The cap is a single constant.

**Compute.** `model-compute.ts` reads rows 1..10 and builds `small_schools` from every row with a name. A row with a name and no enrollment stays in the list (same as today: it shows as a blank row in the math). A row with no name is ignored, as today.

**Share link.** Row 1 keeps `school` and `enrollment`. Row *n* uses `school_n` and `enrollment_n`. Only non-empty rows are written. `SHARE_FIELDS` gains the extra ids so `encode`/`decode` stay one registry. Old links decode unchanged. Opening a link with `school_3` creates rows up to 3.

**Math follows the box.** The engine tags every school's enrollment row with the same slot, `small_school_enrollment`. The wizard map (`steps.ts` `BOX_FOR_SLOT`) points that slot at one box. The engine will number the schools in order (a small, additive change to the tag), and the map will resolve school *n* to row *n*'s box. Which of the two places owns the numbering is for the plan to settle; the rows must end up in the same order as the boxes.

**Other places that name the two ids** and need the extra ids: `wizard/boxes.ts` (unit and "applies" rule), `wizard/model-page.ts` (the "applies" check reads whether a school name is filled), `report/foundation-report.ts` (unit table), `wizard/matrix-reader.ts` and `tree-matrix.ts` (test scenario builders), and the district reset (`district-reset.ts`) which must clear and remove added rows.

**Prefill.** When a visitor loads a district, `combinerData.districts[entity].schools` lists its public schools with `average_enrollment`. Schools whose average is under 250 (the top of the weight tiers) are offered as suggested rows, using the page's existing suggestion mechanism: a "use suggestion" checkbox that, when ticked, fills the row and marks it as an estimate (so a shared link keeps the label). Nothing is filled without a tick.

Caveats, to check in the plan before building:
- `average_enrollment` is the small/sparse page's average of AOE's published enrollment across the years it uses. Confirm those are the same two years as § 4010(d)(5)'s "average two-year enrollment" for the page's fiscal year. If they are not, the suggestion text says which years it is.
- Some schools have `average_enrollment: null`. They are listed by name with no enrollment suggested.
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
- Tests: rows 1..3 in compute; share round trip incl. an old link; math focus for school 2; reset removes added rows.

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
