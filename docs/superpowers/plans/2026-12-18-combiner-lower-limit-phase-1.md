# Combiner lower-limit student counts, phase 1: engine and build data: Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Make the pooled combiner result carry the "lower limit" label when a member's hidden student count is filled with its published limit, and make the build say which districts can use that. Nothing on any page reads it yet.

**Architecture:** `combineMembership` stops dropping per-band `estimates`, so the engine's existing `lower_limit_input` blocker reaches the pooled total, per-pupil spending and each town rate. `runCombiner` lists the lower-limit counts it used (additive field, one assumption, one caveat). `buildCombinerData` adds `lower_limit_ok` to each district. `blockers` and every existing value stay as they are.

**Tech Stack:** TypeScript, vitest, the `model`, `tools` and `site` npm workspaces.

**Spec:** `docs/superpowers/specs/2026-12-18-combiner-lower-limit-counts-design.md` (approved 2026-12-18; read "Refinements made when planning" first).

**Branch:** `feat/combiner-lower-limit-engine`, cut from `origin/main`. Worktree `/workspace/scratch/wt-ll-engine`. Setup per the `vt-worktree-setup-and-parity` skill (`npm ci --no-audit --no-fund`, then `npm run build:data`, then the baseline). **Phase 2** (`2026-12-18-combiner-lower-limit-phase-2.md`) does not start until this phase is merged. This phase changes no page text and no number any page shows.

## Refinements of the design (found while planning)

- A district is `lower_limit_ok` only when **every hidden count in the window has a limit above 0** (spec Refinement 1). 30 districts, not the first draft's 45.
- The direction claim is "lower, or the same": at the rate floor more students do not move the rate (spec Refinement 2). Task 3 pins both cases.
- The build adds a key to the JSON that `/combiner/` and `/model/` embed, so those pages' inline data changes by that one key (spec Refinement 3). Task 6's parity check allows exactly that.
- `combine-parity.test.ts` already pins `runCombiner`'s whole node tree for six scenarios, and checks the scenario key list exactly. It stands in for a snapshot-first task: do not add scenarios to it; new cases go in new test files.

## Global Constraints

- With no member carrying an estimate, `runCombiner` output equals today's in every value, id, label, status and explanation: `combine-parity.test.ts`, `goldens.test.ts` and every other existing test pass with **no edit**. New cases go in new files; new `it` blocks may be added to `tools/src/combiner-data.test.ts`, existing ones are not changed.
- `CombinerDistrict.blockers` and each blocker sentence stay byte-for-byte as built today.
- "No invented centre" (`2026-08-20-suppressed-value-representation-design.md`): a lower limit is used as a bound, never raised, averaged or guessed. A limit of 0 is not used.
- No `savings` field, no ranking, no good or bad words (README rule 3). Engine text that reaches a page (the caveat, the assumption's rationale) reads at about a 5th-grade level (AGENT.md).
- Engine changes are additive to `CombinerResult`. Tests in `site/` cannot import `model/src/*.fixtures.ts` (TS2878).

## Review Focus

1. Two members both carrying a lower limit on the same band: one pooled blocker, not two, and it names both. (Task 2)
2. A string estimate (`estimated_input`) on one member and a lower limit on another, same band: the pooled band is a lower limit. (Task 2)
3. A lower limit on a year outside the two-year window: not listed, and no label on the pool. (Tasks 2, 3)
4. Pool blocked for another reason (blank density): `lowerLimits` and the caveat still appear, the rate stays null. (Task 3)
5. A hidden count with `range.low` of 0, a null `low`, or no range; hidden counts plus no spending or no member towns: `lower_limit_ok` false. (Task 4)

---

### Task 1: Baseline (done by the controller; no commit)

- [ ] **Step 1:** In the worktree: `npm ci --no-audit --no-fund`, `export PATH=$HOME/.local/bin:/var/lib/pn/.local/bin:$PATH`, `npm run build:data`, `npm run typecheck`, `npx vitest run`. Ledger the typecheck error count and the test, skip and file counts.
- [ ] **Step 2:** Run `npx vitest run model/src/combine-parity.test.ts model/src/goldens.test.ts` and confirm both pass; these are the files that must stay green untouched.
- [ ] **Step 3:** Read `site/src/generated/combiner.json` with a script and ledger: 131 districts; 53 with empty `blockers`; and the count of districts that have a withheld band in their two latest years up to 2026 with `range.low > 0` on every such band and no other blocker (expected 30). If the numbers differ from these, stop and tell the controller: the pins in Tasks 4 and 5 move.

### Task 2: `combineMembership` carries estimates

**Files:** Modify `model/src/membership.ts:616-648` (`combineMembership`); create `model/src/combine-estimates.test.ts`.

**Interfaces:** Consumes `AdmYear.estimates?: Partial<Record<Band, string | InputEstimate>>` (`membership.ts:60-68`) and `InputEstimate` (`node.ts:361`). Produces: each pooled `AdmYear` that `combineMembership` builds has `estimates?: Partial<Record<Band, InputEstimate>>`, set for a band only when at least one part has an estimate for that band in that fiscal year. Its `lowerLimit` is `true` when any part's estimate is a lower limit; its `how` names every estimated part by `entity` slug and reads, in plain words: "the sum of the members' counts; ud/a, ud/b are lower limits" (one part: "ud/b is a lower limit"; no lower limit among them: "is an estimate" / "are estimates"). With no estimates on any part, the pooled `AdmYear` objects are exactly as before (no `estimates` key).

- [ ] **Step 1: Failing tests** in `combine-estimates.test.ts`, on `syntheticParameters()` with `createContext`; parts are two districts of two years (FY2025, FY2026) with all four bands numeric:
  - `carries a lower limit to the pooled band`: part B has `estimates: { grades_6_through_8: { how: 'x', lowerLimit: true } }` on FY2026. Expect `collectBlockers(result.total)` to hold exactly one blocker of kind `lower_limit_input`, whose `ref` is `FY2026 average daily membership, grades six through eight` and whose detail contains `ud/b`; `result.total.status` is `'estimated'`; `result.total.value` equals the value from the same call with no estimates.
  - `dedupes two members' limits on one band`: both parts carry it. Expect one `lower_limit_input` blocker, and its detail contains both `ud/a` and `ud/b`.
  - `a lower limit wins over an estimate`: part A has the string `'a guess'` on the band, part B the lower limit. Expect `lower_limit_input`. With only the string on both: expect `estimated_input` and no `lower_limit_input`.
  - `labels only the year it belongs to`: the estimate is on FY2025 only. Expect a blocker whose `ref` starts `FY2025`, none whose `ref` starts `FY2026`.
  - `adds nothing when no part has an estimate`: `collectBlockers(result.total)` is `[]`.
- [ ] **Step 2:** `npx vitest run model/src/combine-estimates.test.ts`. Expected: FAIL (no blocker, status `ok`).
- [ ] **Step 3:** Implement in `combineMembership`: while summing a year, collect each part's estimate for each band (normalize a string to `{ how }`); after the sum, attach the merged `estimates`. Keep the sums and the `years` map shape; do not touch `addNullable`.
- [ ] **Step 4:** `npx vitest run model` passes, `combine-parity` and `goldens` unedited.
- [ ] **Step 5:** Commit `model: combineMembership carries per-band estimates to the pooled district`.

### Task 3: `runCombiner` lists the lower limits it used

**Files:** Modify `model/src/combine.ts` (the `CombinerResult` interface at 118-145, `runCombiner` at 176-457, `caveats` at 644-707); create `model/src/combine-lower-limit.test.ts`.

**Interfaces:** Consumes Task 2. Produces, exported through `model/src/index.ts` (it already does `export * from './combine.ts'`):
```ts
export interface LowerLimitCount {
  readonly entity: string;
  readonly fiscal_year: number;
  readonly band: 'prekindergarten' | 'kindergarten_through_5' | 'grades_6_through_8' | 'grades_9_through_12';
  readonly value: number;
}
// CombinerResult.lowerLimits: readonly LowerLimitCount[]
```
`lowerLimits` is, for each member in order, each year of the averaging window (`averagingWindow`, `combine.ts:460`) in ascending order, each band in `BANDS` order, where that member's `estimates[band]` has `lowerLimit === true` and the band value is a number. It is `[]` when there are none. When it is not empty: one `Assumption` `{ key: 'adm.lower_limits', label: 'Student counts at their lower limit', value: lowerLimits.length, unit: 'count', userAdjustable: false, rationale }` appended after the existing assumptions, and one caveat appended after the existing ones. Exact caveat (N counts, M districts, M = distinct entities): `Some student counts are lower limits: the State hid a town's count, so we used the towns it did publish. The real counts are higher, so the pooled rates are probably lower than shown, or the same. Lower limits used: N, in M districts.` Rationale: `For N counts, the State hid a town's student count. We used the total of the towns it did publish, which is the least the real count could be. Nothing was added for the hidden part. The real counts are higher. More students means a lower rate, so the real rates are probably lower than these, or the same.`

- [ ] **Step 1: Failing tests** in `combine-lower-limit.test.ts`, using `member`, `k5Only`, `OPTIONS` copied as small local helpers (site and model fixtures are separate; here `model/src/combine.fixtures.ts` can be imported) and `syntheticParameters({ transition: true })`:
  - `lists the counts, in order`: two members, one with limits on FY2026 prekindergarten and FY2026 grades 6 to 8 (value 7 and 9), the other on FY2025 grades 9 to 12. Expect `lowerLimits` equal to the three entries in member, year, band order.
  - `leaves a year outside the window out`: three years supplied, window 2 (the synthetic set), the limit on the oldest year. Expect `lowerLimits` `[]`, no `adm.lower_limits` assumption, and `collectBlockers(result.pooled.membership.total)` without `lower_limit_input`.
  - `says so in the assumptions and caveats`: expect the assumption's key, value 3, `userAdjustable` false, and the caveat string above with N 3, M 2 as the last entry of `caveats`.
  - `still says so when the pool is blocked for another reason`: `pooled_persons_per_square_mile: null`. Expect every town's `pooled` `null`, `lowerLimits` length 3, the caveat present.
  - `adds nothing without a limit`: on `SCENARIOS.twoDistrictPool` and `SCENARIOS.unpublishedCounts` (from `combine.fixtures.ts`), `lowerLimits` is `[]`, no assumption has key `adm.lower_limits`, and no caveat contains `lower limits`.
  - `carries the label to the town rate`: with a limit, every computed `towns[i].pooled.billedRate.status` is `'estimated'` and `collectBlockers(...)` has a `lower_limit_input`.
  - `direction, above the floor`: partner `member('ud/a', k5Only('ud/a', 1000), 12_000_000, [['town/a', 1]])`, candidate `ud/b` with `k5Only('ud/b', 500)` at $5,000,000, town `town/b` CLA 1, whose FY2025 and FY2026 K-5 counts both carry `estimates: { kindergarten_through_5: { how: 'lower limit', lowerLimit: true } }`; `OPTIONS` with pooled inputs 0 (state-placed, poverty, English learners). With the count at 500 the first town's pooled billed rate is 1.1333333 (pooled spending per pupil 11,333.33); with 505 it is 1.1295681 (`toBeCloseTo(…, 6)` for both) and is less than the first.
  - `direction, at the floor`: the same with the partner's spending $8,000,000. The billed rate is exactly 1 with the count at 500 and at 505 (`toBe(1)`), though the pooled spending per pupil falls (8,666.67 to 8,637.87). So the rate never goes up and may stay put.
- [ ] **Step 2:** Run the file: FAIL (`lowerLimits` is undefined).
- [ ] **Step 3:** Implement in `runCombiner`: build `lowerLimits` from the members' window years; append the assumption and the caveat only when non-empty (pass the count and the distinct-entity count to `caveats`). Add the field to the returned object.
- [ ] **Step 4:** `npx vitest run model` passes, with `combine-parity.test.ts` and `goldens.test.ts` unedited. Then `npm run typecheck`.
- [ ] **Step 5:** Commit `model: runCombiner lists the lower-limit counts it used, with an assumption and a caveat`.

### Task 4: The build says which districts can use lower limits

**Files:** Modify `tools/src/combiner-data.ts` (`admBlockers` at 177-195, the `CombinerDistrict` interface at ~84-104, the loop at ~259-282); add `it` blocks to `tools/src/combiner-data.test.ts`.

**Interfaces:** Produces `CombinerDistrict.lower_limit_ok: boolean`, and an exported
`function admHiddenCounts(years: AdmYear[] | null): ReadonlyArray<{ year: number; band: string; source: 'withheld' | 'unavailable'; low: number | null }>` over the same window `admBlockers` uses (the two latest years up to `COMBINER_FISCAL_YEAR`, ascending). `admBlockers` is rebuilt on it and returns exactly the sentences it returns today. `lower_limit_ok` is `blockers.length > 0` and every blocker is a withheld-band sentence (no spending, no member towns and no-count blockers disqualify) and every hidden count has `low` a number above 0.

- [ ] **Step 1: Failing tests** (new `it` blocks; the fixture's `ud/beta` has FY2025 grades 6 to 8 withheld with `range.low` 5):
  - `ud/beta` has `lower_limit_ok` true and its `blockers` equal the sentence the existing test pins (one entry).
  - `ud/alpha` (all published) is false. `town/solo` (no spending) is false.
  - Cases built by editing the fixture, each false: `range.low` 0; `range.low` null; no `range` key; a second band `source: 'unknown'`; hidden count plus no spending for `ud/beta`; hidden count with `member_towns` emptied so it has no towns.
  - A hidden count in FY2024 only (years 2024, 2025, 2026): outside the window, so the district is ready and false.
  - `blockers` for every district equal what the same fixture gave before the change (compare against the literal arrays already asserted in the file: `[]`, the one `ud/beta` sentence, `['No published education spending.']`).
- [ ] **Step 2:** `npx vitest run tools/src/combiner-data.test.ts`: the new cases FAIL (`lower_limit_ok` undefined), the old ones pass.
- [ ] **Step 3:** Implement `admHiddenCounts`, rebuild `admBlockers` on it, add the field.
- [ ] **Step 4:** `npx vitest run tools` passes; `npm run build:data`; spot-check `combiner.json` (Task 5 pins it).
- [ ] **Step 5:** Commit `tools: combiner data marks the districts that can run on lower limits`.

### Task 5: The site's type and a real-data pin

**Files:** Modify `site/src/scripts/combiner-view.ts:56-71` (add `lower_limit_ok?: boolean` to `CombinerDistrict`, optional so an older build still types); create `site/src/scripts/combiner-lower-limit-data.test.ts`.

**Interfaces:** Consumes Task 4's built JSON. Produces nothing else.

- [ ] **Step 1: Failing test** in the new file, skipping with a message when `site/src/generated/combiner.json` is missing (the `ctx.skip` pattern at `combiner-groups.test.ts:288`). It derives its own answers from `adm_years`, not from the built flag: a district is expected usable when it has blockers, none of them is a no-count or no-spending sentence, and in its two latest `adm_years` up to `data.fiscal_year` every band with `source === 'withheld'` has `range.low > 0`. Assertions: 131 districts; 53 with empty `blockers`; 30 with `lower_limit_ok === true`; the flag equals the derived answer for every district; no district with empty `blockers` has the flag; the 18 groups' counts of members that are ready or flagged are `1:3 2:6 3:6 4:3 5:4 7:4 8:5 9:6 10:7 11:4 12:3 13:3 14:1 15:6 17:7 18:3 19:5 20:6`, and the groups with two or more are 17.
- [ ] **Step 2:** Run it: FAIL until Task 4's build has run in this worktree, then it should PASS without more code. If it fails after `npm run build:data`, the pins above are wrong: stop and re-derive them with a script.
- [ ] **Step 3:** Commit `site: type and pin the combiner's lower-limit flag`.

### Task 6: Close the phase

- [ ] **Step 1:** In order, unpiped: `npm run typecheck` (same error count as the baseline), `npx vitest run` (the baseline's tests all pass, plus the new files), `npm run build:data`, `cd site && npm run build && npm run check`.
- [ ] **Step 2: Built-page parity** with the `vt-site-build-parity-check` skill: build `origin/main` and this branch the same way. Strip `"lower_limit_ok":true,` and `"lower_limit_ok":false,` from every `.html` in both `dist` folders, then `diff -rq`. Expected: no differing page. If any page differs after the strip, it is a failure. Say which pages carried the key (expected: the pages embedding `combiner.json`, `/combiner/` and the `/model/` pages).
- [ ] **Step 3:** Mutation probe: temporarily change `combineMembership` to drop `estimates` again; Task 2's and Task 3's label tests must fail. Restore with `git checkout -- model/src/membership.ts` and confirm `git status` is clean.
- [ ] **Step 4:** Open the PR with the `vt-open-pull-request` skill. Body: summary tree, the parity result and its allowed key, the baseline and final counts, what was not run. Phase 2's plan stays in the repo for the next branch.

## Not in this phase

The switch, the pages, the share link, analytics, the glossary entry and every word the public reads (phase 2). The two caveat and rationale sentences above reach a page only when phase 2 draws them.
