# Several small schools on /model (Phase 1) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Step 4 of `/model` takes up to 10 small schools, each with its own weight row, share-link params and math-focus box, and offers a loaded district's schools as ticked suggestions.

**Architecture:** The engine already adds one weight per school in `small_schools`. Two small engine changes (a `row` position on `SmallSchool` and a numbered `small_school_enrollment_N` slot) let each math row point at its own box. A pure module `site/src/scripts/small-school-rows.ts` owns ids, params, slots and row reading, so Phase 2 (`/combiner`) reuses it. Rows are made by the page script from a template; row 1 keeps its ids.

**Tech Stack:** TypeScript, Astro 7, vitest (node environment, no jsdom: DOM code is tested with fake elements or by reading source text, as `wizard/district-reset.test.ts` does).

**Spec:** `docs/superpowers/specs/2026-12-29-model-multiple-small-schools-design.md` (approved 2026-12-29).

**Phase 2:** `docs/superpowers/plans/2026-12-29-combiner-multiple-small-schools.md`. This phase leaves `/combiner` unchanged in source and behaviour (its built page differs from an `origin/main` build only by content-hash names of shared chunks): no `combiner-*` file, no `CombinerWizardPage.astro` change. Task 8 proves it.

## Global Constraints

- Branch `feat/model-multiple-small-schools`, worktree `/workspace/scratch/wt-multi-small-schools`. Commit; never push until the owner says so; before any push to an existing PR branch run `gh pr view N --json state`.
- Cap is **10** schools (`SMALL_SCHOOL_CAP`, one constant, in `model/src/tags.ts`).
- Row 1 ids stay `small-school-name` / `small-school-enrollment`; row n (2..10) is `small-school-name-n` / `small-school-enrollment-n`. Share params: row 1 `school` / `enrollment`; row n `school_n` / `enrollment_n`. Old links decode unchanged.
- A row with no name is ignored; a named row with no enrollment stays in the list but adds no weight row (the box is marked blank), as today.
- Nothing is filled in without a tick. A ticked suggestion is marked an estimate.
- Public text follows `AGENT.md` (5th-grade reading level; gloss load-bearing terms once). Code, comments, commits and docs are exempt.
- "Done" = these pass and are reported: `npx vitest run` (root), `npm run typecheck` (root), `cd site && npm run build && npm run check`. Generated data must exist first: `npm run build:data`.
- Baseline before any edit: see Task 0.

## Refinements of the design

- The engine numbers by **row position**, not by position among named schools: `SmallSchool` gets an optional `row` (1-based). Without it a skipped blank row would shift every later school onto the wrong box. The design left the numbering owner open; this is the answer (engine tag, fed by the page).
- Test-only scenario builders (`wizard/tree-matrix.ts`, `wizard/matrix-reader.ts`) stay one-school: they are not the page.
- The "Add" and "Remove" controls are plain `<button type="button">` elements made by the page script; the markup holds a container, a template and the add button.

## Review Focus

1. A blank row 2 with a named row 3: school 3's math row must focus box 3, not box 2 (Task 1 and 4 tests).
2. Remove row 2 of 3: rows renumber, so ids stay contiguous and the share link has no gap (Task 5 test).
3. A link that has `school_3` but not `school_2`: rows 1..3 are created; row 2 stays blank (Task 3 test).
4. A loaded district whose AOE amount for small schools is used as given (`state-parts.ts`): editing any school row switches that part, not only row 1 (Task 4 test).
5. Same school ticked twice, or a suggestion ticked after the visitor typed a school with that name: no duplicate row (Task 7 test).

---

### Task 0: Set up and baseline

**Files:** none changed.

- [ ] **Step 1:** In the worktree run `npm install`, then `npm run build:data` (generated JSON is git-ignored; most site tests read it).
- [ ] **Step 2:** Run `npx vitest run`, `npm run typecheck`, `cd site && npm run build && npm run check`. Measured on `origin/main` 2a0a671 after `build:data`: root `npx vitest run` = 341 files passed, 2 skipped; 5993 tests passed, 79 skipped, 0 failed (without `build:data` 20 files fail on missing generated JSON). `typecheck` and the site build were not run at planning time. Record the counts you see in the commit message of Task 1. Failures that exist before any edit are listed in the final report as pre-existing, not fixed.

### Task 1: The engine numbers each school's enrollment slot

**Files:**
- Modify: `model/src/tags.ts` (Slot union, cap, helper), `model/src/membership.ts:134` (SmallSchool) and `:674-695` (the loop)
- Test: `model/src/small-school-slots.test.ts` (create)

**Interfaces:**
- Produces: `SMALL_SCHOOL_CAP = 10`; `smallSchoolSlot(row: number): Slot` returning `'small_school_enrollment'` for row 1 and `` `small_school_enrollment_${row}` `` for 2..CAP (throws for anything else); `SmallSchool.row?: number`; `Slot` gains `` `small_school_enrollment_${number}` ``. All exported through `model/src/index.ts` (it re-exports `tags.ts`; `SmallSchool` is already exported from `membership.ts`).

- [ ] **Step 1: Snapshot first, from untouched code.** Write `small-school-slots.test.ts` with a test `one school and no school are unchanged`: run `computeWeightedMembership` (copy the call shape from `model/src/combine.fixtures.ts:107`, density 20, one school at enrollment 80, and the no-school case) and assert with `toMatchInlineSnapshot()` the `{label, value, tag}` of every node in `increments`. Run with `-u` once, read the snapshot, confirm school 1's tag is `{ step: 'sparse_small', key: 'sparse.small_school.enrollment', slot: 'small_school_enrollment' }`. Commit alone.
- [ ] **Step 2: Failing tests.** Add: `three schools get slots small_school_enrollment, _2, _3` (schools in order, no `row`); `row overrides position` (two schools with `row: 1` and `row: 3` get `small_school_enrollment` and `small_school_enrollment_3`); `smallSchoolSlot rejects 0, 11 and 1.5`; `a school over 250 pupils is skipped and keeps the numbers of the others` (rows 1, 2, 3 with enrollments 80, 400, 90: slots `…`, `…_3`). Run: FAIL (`smallSchoolSlot` not defined).
- [ ] **Step 3: Implement** `smallSchoolSlot` and the cap in `tags.ts`; add `row?: number` (with a one-line comment: the 1-based box this school was typed in; absent means "position in the list") to `SmallSchool`; in the loop use `slot: smallSchoolSlot(school.row ?? index + 1)` where `index` is the school's position in `data.small_schools` (not the position after skipped schools).
- [ ] **Step 4:** Run `npx vitest run model` and `npm run typecheck`. Expected: the Step 1 snapshot is untouched and green; `model/src/combine-tags.test.ts` and `site/src/scripts/wizard/tag-coverage.test.ts` still pass (they pin slot `small_school_enrollment` for school 1). If `tag-coverage` enumerates slots and fails on the new template type, extend its list to the numbered slots.
- [ ] **Step 5: Commit** `engine: number each small school's enrollment slot by its row`.

### Task 2: The shared row module

**Files:**
- Create: `site/src/scripts/small-school-rows.ts`
- Test: `site/src/scripts/small-school-rows.test.ts` (create)

**Interfaces:**
- Consumes: `SMALL_SCHOOL_CAP`, `smallSchoolSlot` from `../../../model/src/tags.ts` (use the same relative-import style as `model-compute.ts`).
- Produces:
  - `rowId(base: string, row: number): string`: `rowId('small-school-name', 1)` is `'small-school-name'`; row 2 is `'small-school-name-2'`.
  - `rowParam(base: string, row: number): string`: `('school', 3)` is `'school_3'`; row 1 is `'school'`.
  - `rowNumbers(): number[]`: `[1..CAP]`.
  - `slotBoxes(enrollmentBase: string): Record<string, string>`: `{ small_school_enrollment: base, small_school_enrollment_2: base-2, … }` for 1..CAP. Phase 2 passes `'combiner-enrollment'`.
  - `interface SchoolRow { row: number; name: string; enrollment: number | null }`
  - `readSchoolRows(opts: { name: (row: number) => string | null; enrollment: (row: number) => number | null }): SchoolRow[]`: rows 1..CAP with a non-blank trimmed name, in row order.
  - `rowCountFor(has: (row: number) => boolean): number`: the highest row `has` is true for (0 if none). Used to size the rows a link or a suggestion needs.

- [ ] **Step 1: Write failing tests** with exact assertions for each function above, including: `rowId` row 1 is the bare id; `slotBoxes('x')` has 10 keys and `small_school_enrollment_10` maps to `'x-10'`; `readSchoolRows` skips a blank-named row 2 and keeps row 3 with `row: 3`; a named row with `enrollment: null` is kept; a name of only spaces is skipped; `rowCountFor` of rows `{1,3}` is 3; row 0 and 11 throw in `rowId`.
- [ ] **Step 2:** Run `npx vitest run site/src/scripts/small-school-rows.test.ts`: FAIL.
- [ ] **Step 3:** Implement. Pure functions only, no DOM.
- [ ] **Step 4:** Run: PASS. **Step 5:** commit `site: shared small-school row helpers`.

### Task 3: Compute and share link read every row

**Files:**
- Modify: `site/src/scripts/model-compute.ts:149-192`, `site/src/scripts/share-link.ts:40-70`
- Test: `site/src/scripts/model-compute.test.ts` (extend; find the file with `ls site/src/scripts/model-compute*.test.ts` and use its fixture style), `site/src/scripts/share-link.test.ts` (extend)

**Interfaces:**
- Consumes: Task 2's `readSchoolRows`, `rowId`, `rowParam`, `rowNumbers`.
- Produces: `SHARE_FIELDS` includes, directly after row 1's pair and in row order, `{ id: 'small-school-name-n', param: 'school_n' }` and `{ id: 'small-school-enrollment-n', param: 'enrollment_n' }` for n = 2..10. `computeModel` passes `small_schools: SchoolRow[] → { name, average_two_year_enrollment, row }`.

- [ ] **Step 1: Failing tests.**
  - compute: with boxes `small-school-name`=`A`, `-enrollment`=`80`, `-name-3`=`C`, `-enrollment-3`=`120` (row 2 blank) and density 20, the weighted total includes two school weights (assert the two `sparse_small` weight rows exist, with labels `Additional weighting for the small school A` and `… C`) and C's enrollment input carries slot `small_school_enrollment_3`.
  - compute: with only row 1 filled, the result equals today's (assert against the Task 1 snapshot shape or an equal-by-`toEqual` run of the same boxes).
  - share: `encodeScenario({ 'small-school-name-2': 'B', 'small-school-enrollment-2': '60' })` is `school_2=B&enrollment_2=60`; `decodeScenario('school=A&enrollment=80&school_3=C')` is `{ 'small-school-name': 'A', 'small-school-enrollment': '80', 'small-school-name-3': 'C' }`; the existing test `school=Maple+%26+Oak` still passes unchanged; `est=enrollment_2` round-trips through `decodeEstimated`.
- [ ] **Step 2:** Run both files: FAIL.
- [ ] **Step 3:** Implement: in `model-compute.ts` replace the two reads with `readSchoolRows({ name: (n) => boxText(read(rowId('small-school-name', n))), enrollment: (n) => num(rowId('small-school-enrollment', n)) })` and map to `SmallSchool` with `row`. In `share-link.ts` build the extra `SHARE_FIELDS` entries with a loop over `rowNumbers().slice(1)`; keep the file's comment about every id existing in the page template, and amend it to say rows 2..10 exist only once added.
- [ ] **Step 4:** Run the two files plus `site/src/scripts/wizard/built-model-pages.test.ts` (it checks that every `SHARE_FIELDS` id is an element in the page; it will fail until Task 4 adds the template; widen its expectation to "or a row the script adds" in this task).
- [ ] **Step 5:** commit `model: read and share every small school row`.

### Task 4: Step map, box rules and the "edited" rule know every row

**Files:**
- Modify: `site/src/scripts/wizard/steps.ts:74,133,187-188`, `site/src/scripts/wizard/boxes.ts:38-55`, `site/src/scripts/wizard/model-page.ts:94`, `site/src/scripts/state-parts.ts:73-74,255`, `site/src/scripts/report/foundation-report.ts:144-145`
- Test: `wizard/steps.test.ts:202`, `wizard/boxes.test.ts`, `wizard/formula.test.ts`, `wizard/page-steps.test.ts`, `wizard/card-boxes.test.ts`, `state-parts.test.ts`

**Interfaces:**
- Consumes: Task 2 (`rowId`, `rowNumbers`, `slotBoxes`).
- Produces: `boxApplies(id, set, adjusted, schoolNamed)` unchanged in signature; `model-page.ts` now passes whether the box's *own row* has a name (`small-school-enrollment-n` → `small-school-name-n`). `STEP_BOXES` for `sparse_small` lists the ids of all 10 rows (name and enrollment) after `density`; an id with no element on the page is already tolerated by `valueOf` (returns null, never blank). `BOX_FOR_SLOT` is the old map with `small_school_enrollment: …` replaced by `...slotBoxes('small-school-enrollment')`.

- [ ] **Step 1: Failing tests:** `steps.test.ts` expects the old map plus `small_school_enrollment_2: 'small-school-enrollment-2'` through `_10`; `boxes.test.ts`: `boxApplies('small-school-enrollment-3', set, false, true)` is true and with `schoolNamed=false` is false; `formula.test.ts`: a blocker on school 3's blank enrollment targets box `small-school-enrollment-3` (use the existing blocker test's setup with three schools, density 20, row 3 enrollment `null`); `state-parts.test.ts`: editing `small-school-name-2` marks the school part as edited; `page-steps.test.ts`: the `sparse_small` step's boxes include row 2 and row 10 ids; label table has `Small school 2 name` / `Small school 2 enrollment` (use `rowId` and generate labels as `Small school n name` for n ≥ 2; row 1 keeps today's labels).
- [ ] **Step 2:** Run these files: FAIL.
- [ ] **Step 3:** Implement the five edits. In `foundation-report.ts` add the 18 extra ids with the same `null` and `'pupils'` values as row 1 (generated by a loop).
- [ ] **Step 4:** Run the listed test files: PASS. **Step 5:** commit `model: step map and box rules for every small school row`.

### Task 5: The rows on the page

**Files:**
- Modify: `site/src/components/ModelWizardPage.astro:352-362`, `site/src/scripts/model-tool.ts` (`readScenario`/`applyScenario` area ~670-705, the init near `applyScenario(sharedScenario)`), `site/src/scripts/wizard/district-reset.ts`
- Create: `site/src/scripts/small-school-rows-dom.ts`
- Test: `site/src/scripts/small-school-rows-dom.test.ts` (create), `wizard/district-reset.test.ts` (extend)

**Interfaces:**
- Consumes: Task 2 helpers.
- Produces: `mountSchoolRows(doc: RowsDocument, opts: { container: string; addButton: string; template: string; onChange: () => void }): { ensureRows(count: number): void; rowCount(): number; removeExtraRows(): void }` where `RowsDocument` is the minimal `Pick<Document, 'getElementById' | 'createElement'>` the code uses (fake it in tests, as `district-reset.test.ts` does).

Markup (public text, 5th-grade): inside the `Sparsity & small schools` fieldset keep row 1 as it is, then `<div id="small-school-rows"></div>`, then `<button type="button" id="small-school-add" class="…">Add another small school</button>`, plus a `<template id="small-school-row-template">` holding a `.field` pair (name, enrollment) and a `<button type="button" data-remove-school>Remove this school</button>`. The script fills in each clone's ids (`rowId`), `for` attributes and labels (`Small school {n} name (optional)`, `Small school {n}: average two-year enrollment`). Hide the add button at the cap and say why in the button's `title` ("You can add up to 10.").

- [ ] **Step 1: Failing tests.** `mountSchoolRows` with a fake document: `ensureRows(3)` creates rows 2 and 3 with ids `small-school-name-2/3` and `small-school-enrollment-2/3`; calling it again adds none; `ensureRows(11)` stops at 10; the add button is hidden at 10; clicking Remove on row 2 of 3 moves row 3's values into row 2, drops the last row, and calls `onChange` once; `removeExtraRows()` leaves row 1 only and empties nothing else. `district-reset.test.ts`: the page text contains `small-school-rows`; clearing a district does not touch the rows' values (schools typed by the visitor are not a district's). The Start cards ("Use the example", "Type my own", "Load a district") do not touch the small-school boxes today (`boxes.test.ts:57` pins that the small-school ids are not in `COUNT_BOXES`), so they leave the added rows alone too: do not change `startValues` or `COUNT_BOXES`. Pre-flight correction (controller, 2026-12-29).
- [ ] **Step 2:** Run: FAIL.
- [ ] **Step 3:** Implement. In `model-tool.ts`, before `applyScenario(sharedScenario)` call `rows.ensureRows(rowCountFor((n) => sharedScenario[rowId('small-school-name', n)] !== undefined || sharedScenario[rowId('small-school-enrollment', n)] !== undefined))`. `readScenario`/`applyScenario` already loop `SHARE_FIELDS`, so need no change except skipping ids with no element (they already do). The form's `input` listener already recomputes; Remove and Add call `recompute()` through `onChange`.
- [ ] **Step 4:** Run the two files and `npx vitest run site/src/scripts/wizard`: PASS. Then open the built page (Task 8) to see it.
- [ ] **Step 5:** commit `model: add-another-small-school rows on Step 4`.

### Task 6: Check the prefill source before building it

**Files:** `docs/superpowers/specs/2026-12-29-model-multiple-small-schools-design.md` (edit the Prefill caveat)

- [ ] **Step 1:** Read `tools/src/small-sparse/build.ts` (around line 360-400) and `model/src/small-sparse.ts` (around 380-460) to find which fiscal years `averageEnrollment` averages over, and `tools/src/combiner-data.ts:431` for what `schools[].average_enrollment` is copied from. Write the answer in the design's Prefill caveat as a fact with file and line.
- [ ] **Step 2:** Compare with the years the `/model` page uses for the loaded fiscal year (`laterYear`, `laterYear - 1`). If they match, say so. If they differ, Task 7's suggestion text names the years the figure covers (from the data), and the estimate note says "different years than the law's two-year average".
- [ ] **Step 3:** Count, by script over `site/src/generated/combiner.json`, how many districts have at least one school under 250, how many such schools there are, and how many have `average_enrollment: null`. Put these three numbers in the commit message (nothing is quoted to the owner that a script did not print).
- [ ] **Step 4:** commit `docs: record the basis of the school enrollment figure`.

### Task 7: Suggested schools for a loaded district

**Files:**
- Create: `site/src/scripts/district-schools.ts`, `site/src/scripts/district-schools.test.ts`
- Modify: `site/src/components/ModelWizardPage.astro` (a `<div id="small-school-suggestions" hidden>` under the add button), `site/src/scripts/model-tool.ts` (inside `applyDistrictInputs`, and the district reset path ~808)

**Interfaces:**
- Consumes: `CombinerData` (`combiner-view.ts`), `rowId`/`rowCountFor` (Task 2), the page's `estimates` map.
- Produces: `suggestSchools(entity: string, data: CombinerData): SuggestedSchool[]` where `SuggestedSchool = { name: string; enrollment: number | null }`: the district's `schools` with `average_enrollment === null` or `< 250` (the top weight tier, § 4010(d)(5)), in the data's order; `[]` for an unknown entity or no schools. And `nextFreeRow(taken: (row: number) => boolean): number | null` (first row whose name box is blank; null at the cap).

- [ ] **Step 1: Failing tests:** `suggestSchools` keeps 173.5, 90.5, 86.5 and null, drops 469.5 and 396 (use the values in `site/src/scripts/fixtures/combiner-lower-limit.fixture.json`); an unknown entity gives `[]`; exactly 250 is dropped (the tier is under 250); `nextFreeRow` skips filled rows and returns null at 10 filled.
- [ ] **Step 2:** Run: FAIL. **Step 3:** Implement the two pure functions.
- [ ] **Step 4:** Page wiring (no unit test beyond a source-text check that the container exists): after a district loads, render one checkbox per suggestion: `{name}: {enrollment} students on average` (or `{name}: we have no enrollment number`). Ticking: if a row already holds that name, only tick it; otherwise take `nextFreeRow`, fill name and enrollment, add the enrollment box to `estimates` with the note from Task 6 (so the share link's `est` param carries it), and recompute. Unticking blanks that row and removes it if it is the last. District reset and a new load hide and empty the block. A visitor's typed school with the same name (case-insensitive) is not duplicated: the box shows ticked. Add the Review Focus 5 test as a pure helper `findRowByName(names: string[], name: string): number | null` in `district-schools.ts`, tested.
- [ ] **Step 5:** Public text, in plain words: heading "Schools we found for this district", help "These are small public schools the State lists for this district. Tick a school to add it. You can change the number after." If the density box is above 55, add "These schools only count where 55 or fewer people live in each square mile."
- [ ] **Step 6:** Run `npx vitest run site/src/scripts`; commit `model: suggest a loaded district's small schools`.

### Task 8: Prove it and report

- [ ] **Step 1:** Run, from the worktree: `npm run build:data`, `npx vitest run`, `npm run typecheck`, `cd site && npm run build && npm run check`. Report each result; list anything not run.
- [ ] **Step 2: Combiner untouched.** `git diff --stat origin/main -- site/src/scripts/combiner-* site/src/components/CombinerWizardPage.astro site/src/pages/combiner` prints nothing. Compare `site/dist/combiner/index.html` between a build of `origin/main` and this branch (see skill `vt-site-build-parity-check`): identical.
- [ ] **Step 3: Look at it.** Serve `site/dist` (port 4100, `--bind 0.0.0.0`), open `/model/#step-4`, and by browser: add 3 schools, check each weight row appears in the math, click school 3's row and see box 3 focus, share a link, open it, remove row 2, load a district with schools and tick one. Screenshot Step 4.
- [ ] **Step 4:** Mark the design doc "Phase 1 built". Report branches with unpushed commits.
