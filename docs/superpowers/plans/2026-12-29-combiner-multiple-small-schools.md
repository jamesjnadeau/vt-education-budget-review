# Several small schools on /combiner (Phase 2) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Step "Sparse areas and a small school" on `/combiner` takes up to 10 small schools, each with a name, an enrollment and the picked district it is in, and offers the picked districts' schools as ticked suggestions.

**Architecture:** Reuse Phase 1's `small-school-rows.ts` (ids, params, slot map, row reading), the numbered engine slot, and the DOM helper `small-school-rows-dom.ts`. The combiner adds a third box per row (district) and sends each school to its own member.

**Tech Stack:** TypeScript, Astro 7, vitest (node environment; fake DOM or source-text tests).

**Spec:** `docs/superpowers/specs/2026-12-29-model-multiple-small-schools-design.md` (Phase 2 section).

## GATE: do not start until Phase 1 has merged

Phase 1 (`2026-12-29-model-multiple-small-schools.md`, branch `feat/model-multiple-small-schools`) must be merged to `main` and its checks green. Then: branch `feat/combiner-multiple-small-schools` from `origin/main` in a new worktree under `/workspace/scratch/`, and **re-read the shared modules as merged** (`model/src/tags.ts` `smallSchoolSlot`/`SMALL_SCHOOL_CAP`, `SmallSchool.row`, `site/src/scripts/small-school-rows.ts`, `small-school-rows-dom.ts`, `district-schools.ts`). This plan names them by Phase 1's Interfaces; where the merged code differs, follow the merged code and say so in the commit message. Phase 1 leaves `/combiner` byte-identical; this phase is the one that changes it. Squash-merges happen mid-session: run `gh pr view N --json state` before any push.

## Global Constraints

- Cap 10 (`SMALL_SCHOOL_CAP`). Row 1 ids stay `combiner-school`, `combiner-enrollment`, `combiner-school-in`; row n is `…-n`. Share params: row 1 `school`, `enrollment`, `school_in`; row n `school_n`, `enrollment_n`, `school_in_n`. Old links decode unchanged.
- Commit; never push until told. Public text follows `AGENT.md` (5th-grade level).
- "Done" = `npm run build:data`, `npx vitest run`, `npm run typecheck`, `cd site && npm run build && npm run check`, results reported, anything not run named.
- Nothing is filled without a tick; a ticked suggestion is marked an estimate.

## Review Focus

1. Two schools with the same name in the same district: rejected with a plain message at the second row's name box (blank-weight rows are keyed by name).
2. A school whose district is picked, then the district is removed from the picks: that row's district box clears and the plan says "Pick which district this small school is in" at that row.
3. Every pick has AOE's published weights: all rows hide; no row's values reach the engine (`toMember`'s `!published` rule).
4. Pooled density above 55: each named school gets no weight, as today (one rule for all rows).
5. A link with `school_2` and `school_in_2` naming a district not in the link's picks: the row is created and the plan flags that row's district (Task 2 test).

---

### Task 1: Engine: blank-enrollment rows carry the numbered slot

**Files:** `model/src/combine.ts:670-700` (`blockBlankSmallSchools`), tests `model/src/combine-tags.test.ts:661`, `site/src/scripts/combiner-steps.test.ts:721`

- [ ] **Step 1: Failing test:** two blank-enrollment schools with `row: 1` and `row: 3` in one member produce input nodes tagged `small_school_enrollment` and `small_school_enrollment_3`. Run: FAIL (both carry the base slot).
- [ ] **Step 2:** Implement: `slot: smallSchoolSlot(school.row ?? index + 1)` in `blockBlankSmallSchools`; pass `row` through `namedSchools` and the pooled list at `combine.ts:308-327` (the pool keeps each school's own `row`; two members' schools can share a row number, so a pooled list renumbers by position when any `row` repeats; test with two members each holding a row-1 school).
- [ ] **Step 3:** Run `npx vitest run model`; snapshot-first: before editing, write an inline snapshot test of the one-school pooled and per-member tags from untouched code and commit it alone. **Step 4:** commit.

### Task 2: Share state carries every row

**Files:** `site/src/scripts/combiner-share.ts:33-36,103-105,202-204,266,295`; test `combiner-share.test.ts`

**Interfaces:** `CombinerShareState` keeps `school`, `enrollment`, `schoolIn` (row 1) and gains `extraSchools: ReadonlyArray<{ row: number; school: string; enrollment: string; schoolIn: string }>` (rows 2..10, only non-empty, in row order). Encode writes `school_n`, `enrollment_n`, `school_in_n`; decode reads them with `rowParam`/`rowNumbers`. `linkFigureNote` adds one `A small school: …` line per named row and one enrollment line per row (`A small school’s average enrollment`).

- [ ] **Step 1: Failing tests:** old link `?school=A&enrollment=80&school_in=ud%2Fx` decodes to the same row-1 fields and `extraSchools: []`; encode of two extra rows is stable and ordered; a link with `school_3` only creates `extraSchools: [{row: 3, …}]`; the note lists every school (assert exact strings); `school_in_2` naming an unpicked district decodes (the plan, not the codec, flags it: Review Focus 5).
- [ ] **Step 2:** FAIL. **Step 3:** Implement; keep `CombinerShareInput` accepting the old shape. **Step 4:** PASS; commit.

### Task 3: `planCombiner` plans every school

**Files:** `site/src/scripts/combiner-view.ts:322-350` (`toMember`), `:486-525` (`planCombiner`); test `combiner-view.test.ts`

**Interfaces:** `toMember(d, data, schools: readonly SmallSchool[], mode)` (was one `SmallSchool | null`); the plan's problems use `{ box, text }` as today with `box` the row's id (`rowId('combiner-school', n)` etc.).

- [ ] **Step 1: Failing tests:** two schools in two different picked districts each reach their own member (`members[i].membership.small_schools`); two in one district both reach it, with `row` set; row 2 with an enrollment and no name: problem at `combiner-enrollment-2` "Give small school 2 a name, or clear its enrollment."; row 2 named with no district: problem at `combiner-school-in-2`; row 2 enrollment `-1`: problem at its box; repeated name in one district: problem at the second name box (Review Focus 1); all-published picks: no schools are passed and no problems are raised for hidden rows (the existing branch at `:506`).
- [ ] **Step 2:** FAIL. **Step 3:** Implement with `readSchoolRows`-style reading over the share state's row 1 plus `extraSchools`; keep the exact current texts for row 1 so old tests pass unchanged. **Step 4:** PASS; commit.

### Task 4: Step map, hidden boxes and labels

**Files:** `site/src/scripts/combiner-steps.ts:63,119-121,196,204`, `combiner-groups.ts:412`; tests `combiner-steps.test.ts:721`, `combiner-groups.test.ts`

- [ ] **Step 1: Failing tests:** `boxForSlot` equals the old map with `…slotBoxes('combiner-enrollment')` in place of the one entry; the sparse step's boxes list every row's three ids; labels `Small school n name`, `Small school n enrollment`, `District small school n is in`; `hiddenBoxes` with all-published picks includes all 30 row ids.
- [ ] **Step 2:** FAIL. **Step 3:** Implement. **Step 4:** PASS; commit.

### Task 5: Rows on the combiner page

**Files:** `site/src/components/CombinerWizardPage.astro:297-320`, `site/src/scripts/combiner-tool.ts` (`renderSchoolIn` ~686, `readState` ~815, state restore ~868, `renderSchoolList` ~789), test `combiner-tool` source-text/fake-DOM tests in the style of the existing `combiner-tool*.test.ts` (find with `ls site/src/scripts/combiner-tool*.test.ts`)

- [ ] **Step 1: Failing tests:** the page text has `combiner-school-rows`, an add button and a template; `mountSchoolRows` (Phase 1) is called with the combiner's ids; `renderSchoolIn` fills the district `<select>` of every row from the picks and clears a row whose district was unpicked; `readState` returns `extraSchools` from the rows; restoring a state creates the rows first, then sets values.
- [ ] **Step 2:** FAIL. **Step 3:** Implement: the template adds the district `<select>`; `renderSchoolIn` loops all row selects; the `combiner-school-group` hide and the "already counted" line (`combiner-school-included`) cover all rows because the rows live inside the group. Heading `A small school (optional)` becomes `Small schools (optional)`, help text: "Add each very small school. For each one, say which district it is in."
- [ ] **Step 4:** PASS; commit.

### Task 6: Suggestions beside the list of schools

**Files:** `combiner-tool.ts:787-810` (`renderSchoolList`), `district-schools.ts` (Phase 1), test `district-schools.test.ts` and a source-text test

**Interfaces:** reuse `suggestSchools`; the combiner's version also carries the district slug, so add `suggestSchoolsForPicks(slugs: readonly string[], data: CombinerData): Array<SuggestedSchool & { district: string }>` in `district-schools.ts`.

- [ ] **Step 1: Failing tests:** two picks give each school with its own slug; a district with AOE's published weights gives none (the boxes are hidden then); schools of 250 or more are dropped.
- [ ] **Step 2:** FAIL. **Step 3:** Implement; in the page each listed school under 250 (or without a figure) gets a tick: ticking takes `nextFreeRow`, fills name, enrollment and the district box, and marks the enrollment as an estimate in the share link (`est` list). Reword the list's help text: "These are the public schools in the districts you picked. Tick a small school to add it to the boxes above. Nothing is filled in until you tick. The numbers in the list are for the State's small-school grant test, which is a different test; the weight here uses the average of two years of enrollment." (verify the wording against Phase 1 Task 6's finding on years.)
- [ ] **Step 4:** PASS; commit.

### Task 7: Prove it and report

- [ ] **Step 1:** Run the checks in Global Constraints; report each.
- [ ] **Step 2:** Serve `site/dist` on port 4100. By browser at `/combiner/`: pick two districts, add two schools in different districts, see both weights in the math, click each math row (focus goes to its own box), share a link and reopen it, tick a suggested school, and pick districts that have AOE's published weights (rows hide).
- [ ] **Step 3:** Parity: `/model/index.html` in `site/dist` is byte-identical to a build of the Phase 1 merge commit (skill `vt-site-build-parity-check`).
- [ ] **Step 4:** Mark the design doc "Phase 2 built". Report branches with unpushed commits.
