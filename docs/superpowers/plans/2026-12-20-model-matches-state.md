# /model/ gives the State's rate for a real district: Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** With an FY2026 district loaded on `/model/` and nothing edited, the page shows AOE's weighted pupil count and the Tax Department's billed homestead rate to 4 places, and editing a box switches only the part of the count that box feeds.

**Architecture:** The engine's `PublishedWeights` (from #172) becomes part-by-part: each amount may be `null` and is then worked out from the counts. The tax chain rounds the way the State does (CLA ÷ SA and the equalized rate to 4 places, the excess-spending threshold to whole dollars), labelled as State practice. A new pure page module, `site/src/scripts/state-parts.ts`, decides from a district load and the boxes the reader has edited which parts are AOE's; `computeModel`, its test mirror, the island, share links and the foundation report all go through it.

**Tech Stack:** TypeScript, Vitest (node environment, no DOM), Astro.

**Spec:** `docs/superpowers/specs/2026-12-20-model-matches-state-design.md` (owner approved 2026-12-20; corrected in this plan's commit, see its last section).

**Branch / worktree:** `spec/model-matches-state` at `/workspace/scratch/wt-model-match` (PR #175). Commit locally after each task. Do not push.

## Corrections and refinements of the spec (also written into the spec)

1. Population is **44**, not 45: `combiner.json` lists Norwich as also billed by `ud/dresden-interstate-union-school`. Real chain against the Tax table: D1 25/44, +D2+D3 32/44, +§5b **37/44**. **Superseded 2026-12-21 (owner):** that list is the registry's membership. The State's books (AOE's FY2026 weighting file) bill Norwich through `town/norwich` alone, with all 816.35 weighted pupils there and no Dresden row, so the population is **45** (`combiner.json` `towns[].state_districts`, read by `stateDistrictsOf`) and 37 of 45 match.
2. The allow-list gains **Ferdinand and Somerset** (no rate: AOE lists $0 FY2026 spending, so the page's spending box is blank). Norwich leaves the test population. **Superseded 2026-12-21:** Norwich is in the population and on the allow-list with its own reason: the State's published rate carries no excess spending charge although spending is $2,368.97 per pupil over the line; the cause is not established (an open question to AOE), so it is not listed as a bond exclusion.
3. The test compares with **`warehouse/tax-rates/fy2026.yaml`**, not `combiner.json`'s `published_homestead_rate` (AOE's copy; 0.0001 off in 15 towns, Arlington among them).
4. **§5b breaks three FY2025 golden rows** (Addison Central: Ripton, Shoreham, Weybridge) for the Cornwall cause. They move into the fixture's left-out comment. *Owner-visible: say so in the hand-off.*
5. §5b rounds the `state.equalized` node in place (no new node). `TownRateResult.equalizedRate` is then the 4-place rate, so the foundation card's "today" rate moves with it.
6. Published nodes become `data` chips through a `/model/`-only formula map (`stateFigureKeys`), not an engine hint, so `/combiner/` is unchanged.
7. If small school is worked out while sparsity is published, the engine still builds the density input.
8. "Edited" compares as numbers when both texts are numbers (`622.310` equals `622.31`); otherwise trimmed text.
9. The report page is `/model/foundation/report/`. `district` becomes a share field (DOM id `load-entity`, param `district`), the back link stops stripping it, and the report page gets a small build-time table of published parts and loaded values.
10. Public text outside `/model/` moves: `/ltwadm-error/` (Pownal "about 1.9 cents" → "about 1.8 cents"; flagged towns 25 → 21).

## Global Constraints

- FY2026 only for published parts: `statePartsFor` returns null for any other year, for `su/*` slugs, for the example and for "Type my own".
- D2, D3 and §5b live in the shared engine and apply in every year the chain runs. FY2025 is unchanged by D2 (statewide adjustment is 1) and D3 (excess spending suspended).
- No parameter file, citation or signature changes. The engine still refuses unverified parameters.
- No new outside data. Published parts come from `site/src/generated/combiner.json` (`adm_long_term`, `aoe_weights`), already built from `warehouse/aoe-weighting/fy2026.yaml`.
- Rounding is never called law. Hint texts are exactly `The State rounds this to 4 decimal places.` and `The State rounds this to a whole dollar.` Node notes say "practice of the Department of Taxes / Agency of Education, not statute". The threshold is rounded only for FY2025–FY2027; from FY2028 it is not rounded and carries no rounding note or hint (owner's decision 2026-12-20: no FY2028 threshold is published).
- A match means "the same as the State's figures", never "what the law says".
- Public copy follows AGENT.md (5th-grade reading level). Code comments, commits and `docs/` are exempt.
- Setup for a fresh worktree: per-entry `node_modules` links (already made here), then `npm run build:data` before `npx vitest run`. Never commit `node_modules`; they are ignored.
- The pins below came from throwaway probes run while writing this plan (not in the repo; the controller keeps them in the sandbox scratch folder `plan-model-match/`): `probe_45.mts` (44-district chain), `probe_t2.mts` and `probe_adj2.mts` (per-part totals), `probe_t3.mts` (rounding pins), `apply_rounding.py` (the scratch D2/D3/§5b patch), `vitest-all3b.json` (tests that move). Re-run them to settle a disputed pin.

## Review Focus

1. **Stale State figures after a year change.** FY2026 → FY2027 → FY2026 must not bring published parts back without a new district load. `computeModel` ignores a `stateLoad` whose year is not the mode's (Task 6 test), and the island clears it (Task 6 step).
2. **A box typed back to the loaded number.** `" 622.31 "` and `"622.310"` count as not edited; `"0"` and `""` in State-placed count as not edited (Task 5 test).
3. **A district whose band boxes are all blank** (Halifax). With AOE's counts in use it gets AOE's LTWADM and the State's rate (Halifax 1.5129); there is no blocked-bands note and no blank-box marks. Typing one band box makes the count wait (Tasks 5, 7, 8).
4. **Adjusted mode never throws.** The engine throws on per-year counts plus a published poverty or English-learner amount. `membershipParts` must null both in adjusted mode, so a reader can never reach the throw (Task 5 and Task 6 tests).
5. **A shared link whose district has no published parts** (an FY2027 link, an `su/` slug, a slug the build doesn't know) behaves exactly as today (Task 9 test).

---

### Task 1: Snapshot the engine from untouched code

**Files:**
- Create: `model/src/state-parts-snapshot.test.ts`

**Interfaces:**
- Consumes: nothing new.
- Produces: a green inline-snapshot test that Task 2 must keep green, and whose `rate chain` block Task 3 re-pins.

- [ ] **Step 1: Write the test with empty inline snapshots, on the untouched code.** FY2026 set from `loadParameterFile('model/parameters/fy2026.yaml')`. Helper `keyedValues(ctx, root): Record<string, number | null>` over every tagged node reachable from `root` (a repeated key gets `#2`, `#3`). Fixture "Milton": long-term bands `{160.87, 590.09, 306.52, 417.98}` (`includes_state_placed: true`, source `AOE FY2026 weighting file`), weights `grade {-86.87, 110.35, 163.01}`, poverty 640.98, EL 114.54, sparsity 0, small school 0, ltwadm 2417.47; counts econ 622.31, el 46, density 207.9; yearly boxes FY2025 `{165, 593.45, 305.22, 405.66}`, FY2026 `{157.3, 581.69, 304.56, 407.67}`. One `it` per scenario, each `expect({ total, keyed, fromLongTermCounts, fromPublishedWeights }).toMatchInlineSnapshot()`:
  - `yearly counts`;
  - `long-term counts, nothing published`;
  - `long-term counts, every part published`;
  - `adjusted per-year counts with long-term counts` (poverty 548.25 / 622.31, EL 41.95 / 46);
  - `density 40 with Hill School at 80, long-term counts`;
  - `a pool of two fully published members` (`combineMembership` of Milton and the `ALBURGH` fixture copied from `membership-published.test.ts`, pooled density 40).
  - `rate chain`: Milton fully published, then `perWeightedPupil` on spending 33,266,933 and `townRate` with CLA 0.8848, statewide average 13,497, Act 84 0.07; snapshot `keyedValues` from `billedRate`.
- [ ] **Step 2: Fill the snapshots.** Run: `npx vitest run model/src/state-parts-snapshot.test.ts -u`, then without `-u`. Expected: PASS. Sanity values in the snapshot: published total `2417.4700000000003`, `long-term, nothing published` total `2417.4689`, `yearly` total `2397.13305`, `result.billed` `1.2462366533301346`, `state.threshold` `15926.46`.
- [ ] **Step 3: Commit.** `git add model/src/state-parts-snapshot.test.ts && git commit -m "test(model): snapshot membership and rate chain before published parts"`

### Task 2: Published parts, each optional, in the engine

**Files:**
- Modify: `model/src/membership.ts` (`PublishedWeights` 94-107, `computeWeightedMembership` 432-739, `combineMembership` 867-874)
- Modify: `model/src/combine.ts:303,621,657`
- Modify: `model/src/index.ts` (export `fullyPublished`)
- Test: `model/src/membership-published.test.ts`

**Interfaces:**
- Produces:
  - `PublishedWeights`: `grade.{prekindergarten, grades_6_through_8, grades_9_through_12}: number | null`, `poverty`, `english_learner`, `sparsity`, `small_school: number | null`; `ltwadm: number` and `source: string` unchanged.
  - `export function fullyPublished(w: PublishedWeights | null | undefined): boolean` (every part non-null).
  - `MembershipResult.fromPublishedWeights` is set only when `fullyPublished`.
  - Throws (programming errors): grade or sparsity non-null without `long_term` → message containing `published_weights needs long_term counts`; any year in `adm_years` carrying `poverty_185_fpl` or `english_learners` while `poverty` or `english_learner` is non-null → `published poverty and English learner amounts cannot be used with per-year counts`.

- [ ] **Step 1: Write the failing tests** in `membership-published.test.ts` (FY2026 set, Milton fixture from Task 1; `toBeCloseTo(x, 6)` unless stated):
  - `a null poverty part is worked out from the count; the rest stay published` → total 2417.4693; a node keyed `weights.poverty` (640.9793), none keyed `weights.poverty.published`, `weights.english.published` still there; `fromPublishedWeights` undefined.
  - `a null English learner part with a count of 40` → 2402.53.
  - `grade and sparsity null with yearly counts and no long_term; poverty, EL and small school published` (yearly boxes, density 207.9) → 2397.13375.
  - `sparsity published and small school null: Hill School at 80, density 40` → 2434.27; one node keyed `sparse.density` (slot `density`); `sparse.small_school.weight` 16.8.
  - `adjusted counts with poverty and EL null, the rest published` (548.25/622.31, 41.95/46) → 2374.28615.
  - `every part null gives the long-term computed total` → 2417.4689.
  - `throws on a published grade amount without long_term`, `throws on a published sparsity amount without long_term`, `throws on per-year counts with a published poverty amount` (messages above). The existing `throws when published_weights comes without long_term` stays as is.
  - `fullyPublished`: true for Milton's weights; false with `poverty: null`; false for `null` and `undefined`.
- [ ] **Step 2: Run them.** `npx vitest run model/src/membership-published.test.ts` → the new tests FAIL (types or values).
- [ ] **Step 3: Implement.** `published = blankReason === undefined ? data.published_weights ?? null : null`. Each part is used as published when its value is non-null, else computed exactly as with no `published_weights`. Grade and sparsity use their published value only with `long_term`. Build the density input when sparsity or small school is computed (`pushSparsityWeight` builds it with sparsity; when only small school is computed, build the same tagged input before the small-school block). A published small school is used as given (no ceiling check, as #172). `combine.ts:303,621,657` and `membership.ts:867` test `fullyPublished(...)` instead of truthiness. `ltwadm` stays a reference: never substituted.
- [ ] **Step 4: Run.** `npx vitest run model/src/membership-published.test.ts model/src/state-parts-snapshot.test.ts model/src/combine-parity.test.ts model/src/combine-tags.test.ts` → PASS with no snapshot change. Then `npm run typecheck` → clean (site's `combiner-view.ts` `aoe_weights?: PublishedWeights | null` still type-checks).
- [ ] **Step 5: Commit.** `git commit -am "feat(model): each published weight part may be null and is then worked out"`

### Task 3: Round CLA ÷ SA, the equalized rate and the threshold as the State does

**Files:**
- Modify: `model/src/tags.ts:30` (`NodeHint` gains `'state_rounded_4' | 'state_rounded_dollar'`)
- Modify: `model/src/tax.ts` (`excessSpending` 335-339, `equalizedHomesteadRate` 397-404, `billedHomesteadRateParts` 442-446)
- Modify: `site/src/scripts/wizard/formula.ts:352` (pass the two new hints through)
- Modify: `site/src/scripts/wizard/math-view.ts:29-33` (`HINT_TEXT`)
- Modify (re-pins, each with its reason in the commit body): see Step 5
- Modify: `model/goldens/ud-addison-central-55-fy2025.yaml`
- Test: `model/src/engine.test.ts`, `site/src/scripts/wizard/formula.test.ts`

**Interfaces:**
- Produces: `spend.cla_ratio` value `round(CLA / SA, 4)` with hint `state_rounded_4`; `state.equalized` value `round(base × adjustment, 4)` with hint `state_rounded_4`; `state.threshold` value `round(average × ratio)` with hint `state_rounded_dollar` for FY2025–FY2027; from FY2028 `average × ratio`, unrounded, with no hint (owner's decision 2026-12-20). Rounding is `Math.round(x * 10^n) / 10^n` (half up). The CLA input node stays unrounded.

- [ ] **Step 1: Write the failing tests** in `engine.test.ts`, `describe('the State's rounding')`, each on a real parameter set (FY2026 unless stated), `townRate` with Act 84 decrease 0, values exact (`toBe`):
  - `CLA over SA to 4 places, a fraction below one half`: per pupil 10,000, CLA 0.6156 → `claDivisor` 0.8507 (raw 0.850746…; ceiling would give 0.8508).
  - `CLA over SA to 4 places, a fraction above one half` (synthetic set, SA 1.03, CLA 0.8) → `claDivisor` 0.7767 (floor would give 0.7766); this replaces the old `toBeCloseTo(1 / (0.8 / 1.03), 10)` with `toBeCloseTo(1 / 0.7767, 10)` in `divides by CLA over the statewide adjustment, not by CLA alone`.
  - `equalized rate to 4 places`: per pupil 10,000, CLA 0.6156 → `state.equalized` 1.1633 (raw 1.16333…), `equalizedRate` 1.1633; Milton (spending 33,266,933 over 2,417.47 pupils, CLA 0.8848, Act 84 0.07) → `state.equalized` 1.6009 (raw 1.600867…), Act 84 decrease 0.077, `equalizedRate` 1.5239 (today 1.523867…), billed 1.2462381419692508.
  - `threshold to whole dollars (FY2026 and FY2027)`: FY2026 average 13,497 → 15,926 (raw 15,926.46); average 13,498 → 15,928 (raw 15,927.64); FY2027 average 13,958 → 16,470 (raw 16,470.44), 13,957 → 16,469 (raw 16,469.26). FY2028 is not rounded (owner's decision 2026-12-20): average 13,497 × 1.155 = 15,589.035, with no `state_rounded_dollar` hint.
  - `the notes call it practice, not law`: the three nodes' notes contain `not statute` (FY2026 tree); the FY2028 threshold has no rounding note.
  - In `formula.test.ts`, the recombine loop (`:295-305`) gains two branches: `state_rounded_4` → `|round(raw, 4) − result| ≤ 1e-9`; `state_rounded_dollar` → `|round(raw) − result| ≤ 1e-9`. Add `it('marks the three State-rounded rows with their hints')` on the `FY2026 file` scenario: `spend.cla_ratio` and `state.equalized` hint `state_rounded_4`, `state.threshold` hint `state_rounded_dollar`.
  - In `math-view.test.ts`: the `FY2026 file` spending/town markup's `spend.cla_ratio` row contains `The State rounds this to 4 decimal places.` and no row anywhere contains `as the law says` next to a State-rounded key.
- [ ] **Step 2: Run them.** `npx vitest run model/src/engine.test.ts site/src/scripts/wizard/formula.test.ts site/src/scripts/wizard/math-view.test.ts` → the new tests FAIL.
- [ ] **Step 3: Implement** the three roundings as `derive` nodes with the same op, label, unit and inputs as today (so `formula.ts` still draws them as × or ÷ rows), the hints above, and the notes. Add the two `HINT_TEXT` entries with the exact copy in Global Constraints.
- [ ] **Step 4: Run.** Same command → PASS.
- [ ] **Step 5: Re-pin what moves** (measured with the scratch patch; values from `vitest-all3b.json` and follow-up runs):
  - `site/src/scripts/wizard/tag-coverage.test.ts`: `add('spend.cla_ratio', {..., hint: 'state_rounded_4'})`, `add('state.threshold', {..., hint: 'state_rounded_dollar'})`, `add('state.equalized', {..., hint: 'state_rounded_4'})` (64 scenario tests).
  - `model/src/combine-tags.test.ts:174,183,188`: the same three hints as the `add(...)` 5th argument (12 tests).
  - `model/src/combine-parity.test.ts`: `npx vitest run model/src/combine-parity.test.ts -u`; check the diff touches only the three rounded keys and values computed from them (equalized, Act 84 after/floor, billed, deltas, directions). 12 tests.
  - `model/src/state-parts-snapshot.test.ts` `rate chain` only, with `-u`. Expected diff: `spend.cla_ratio` 1.22277501381979 → 1.2228, `state.threshold` 15926.46 → 15926, `state.equalized` 1.6008670409984844 → 1.6009, `state.act84_after` and `state.act84_floor` 1.5238670409984845 → 1.5239, `result.billed` 1.2462366533301346 → 1.2462381419692508. The membership blocks must not change.
  - `model/src/combine.test.ts:89-95`: pooled billed for town/a and town/b `toBeCloseTo(1.1333, 10)`, deltas `0.1333` and `-0.0867`.
  - `model/src/combine-lower-limit.test.ts:243-244`: `at500.rate` 1.1333, `at505.rate` 1.1296 (`toBeCloseTo(_, 10)`).
  - `site/src/scripts/combiner-foundation.test.ts:262`: divide by `Math.round((0.8 / adjustment) * 1e4) / 1e4`.
  - `site/src/scripts/wizard/card-boxes.test.ts:255-256`: `today: '$7.4931'` (was $7.4932) and `'$7.1522'` (was $7.1523).
  - `model/goldens/ud-addison-central-55-fy2025.yaml`: move Ripton (2.0431), Shoreham (1.1532) and Weybridge (1.9429) out of `town_rates` into the comment beside Cornwall: with the district rate rounded to 4 places as the Department does, the chain's 1.4973 against its published 1.4974 puts these towns more than 0.0001 off (FY2025 intermediate rounding, not handled).
  - Run `npm run build:data` (rebuilds `site/src/generated/ltwadm-correction.json`), then:
    - `tools/src/ltwadm-correction.test.ts`: title `Pownal district equalized rates: 1.36582 as administered, 1.38392 ± 0.00002 two-year (blend)`, values 1.36582 and 1.38392; title `rebuild_gap is within 0.0001 for 229 of 250 towns; Canaan, Hartford, Woodstock are flagged, Troy is not`, `toHaveLength(229)`, flagged `toHaveLength(21)`, loop over Canaan, Hartford, Woodstock, and `expect(town('Troy').rebuild_off).toBe(false)`.
    - `site/src/lib/ltwadm-copy.test.ts:168-169`: `p.change` `toBeCloseTo(0.018474, 6)` and `'about 1.8 cents per $100'`.
  - `site/src/scripts/wizard/math-baseline.test.ts`: re-pin by the header's procedure. Dump every part before and after (a throwaway dump script, as the plan-writing probes did), confirm the old dump hashes to `f4e9a93…`, and confirm every changed entry differs only in `spend.cla_ratio`, `state.threshold` and `state.equalized` rows, their hint lines and the figures computed from them (115 of 415 in the plan's scratch run). Pin the new hash and add a dated "Re-pinned" paragraph saying so.
- [ ] **Step 6: Run everything.** `npx vitest run` → all pass. `npm run typecheck` → clean.
- [ ] **Step 7: Commit** with every re-pin and its reason in the body: `git commit -am "feat(model): round CLA/SA, the equalized rate and the threshold as the State does"`

### Task 4: Golden fixtures without the CLA ÷ SA exclusions

**Files:**
- Modify: `model/goldens/ud-champlain-valley-56-fy2026.yaml:61-64`, `model/goldens/town-colchester-fy2026.yaml:50-55`, `model/goldens/ud-harwood-60-fy2027.yaml:74-80`

- [ ] **Step 1: Restore the rows** and replace each "left out" comment with one line saying the rate now reproduces because the engine rounds CLA ÷ SA as the Department does: `{ town: town/williston, billed_rate: 1.8632 }`, `{ town: town/colchester, billed_rate: 1.8634 }` (replacing `town_rates: []`), `{ town: town/fayston, billed_rate: 2.4630 }`. Fix Harwood's tolerance comment (it says the engine does not round). Tolerance stays 0.0001.
- [ ] **Step 2: Run.** `npx vitest run model/src/goldens.test.ts` → **123 passed** (123 before Task 3, 120 after it removed the three FY2025 rows, 123 with these three back; the plan's scratch run passed all three restored rows with D2, D3 and §5b).
- [ ] **Step 3: Commit.** `git commit -am "test(goldens): Williston, Colchester and Fayston reproduce with CLA/SA rounded"`

### Task 5: The page's State-parts module

**Files:**
- Create: `site/src/scripts/state-parts.ts`
- Test: `site/src/scripts/state-parts.test.ts`

**Interfaces:**
- Consumes: `PublishedWeights`, `fullyPublished`, `MembershipInput` (Task 2); `Mode` (`adjusted-mode.ts`); `CombinerData` (`combiner-view.ts`); `ResolvedAdmData`, `RawParameterSet` (`model-tool.ts`, `foundation-params.ts`); `AoeCountsData`, `planAoeCounts`; `planAdmPrefill`, `bandFill`, `spendingFill`, `act84Fill`; `planDistrictInputs`, `fieldAction`; `BoxReader` (`model-compute.ts`, type-only import).
- Produces:
  - `export type StatePart = 'counts' | 'poverty' | 'english' | 'sparsity' | 'small_school'` (`counts` = long-term membership and the three grade amounts, which always switch together).
  - `export interface StateParts { readonly entity: string; readonly fiscal_year: 2026; readonly long_term: NonNullable<MembershipInput['long_term']>; readonly weights: PublishedWeights }`
  - `export interface StateLoad { readonly parts: StateParts; readonly loaded: ReadonlyMap<string, string> }`
  - `export const STATE_PART_BOXES: readonly string[]` = the 8 band boxes, `state-placed`, `econ`, `el`, `econ-prior`, `el-prior`, `density`, `small-school-name`, `small-school-enrollment`.
  - `export function statePartsFor(entity: string, mode: Mode, data: Pick<CombinerData, 'fiscal_year' | 'districts'>): StateParts | null`
  - `export interface DistrictLoadData { readonly resolved: ResolvedAdmData; readonly combiner: CombinerData; readonly aoeCounts: AoeCountsData | null; readonly sets: readonly RawParameterSet[] }`
  - `export function districtLoadValues(entity: string, mode: Mode, data: DistrictLoadData): Record<string, string> | null` — every box a fresh district load writes, with `''` for a box it blanks; null when `planAdmPrefill` gives no `fill`. Mirrors `applyAdmPrefill` + `applyDistrictInputs` in `model-tool.ts` (the same helpers, ticked suggestions only; `econ-prior`/`el-prior` refused outside adjusted mode).
  - `export function editedBoxes(read: BoxReader, loaded: ReadonlyMap<string, string>): Set<string>` over `STATE_PART_BOXES`: a box is edited when its trimmed text differs from `loaded.get(id) ?? ''`, comparing as numbers when both are numbers; `state-placed` is never edited while it is `''` or `0`.
  - `export interface PartsChoice { readonly long_term: MembershipInput['long_term']; readonly published_weights: PublishedWeights | null; readonly computed: ReadonlySet<StatePart> }`
  - `export function membershipParts(parts: StateParts, edited: ReadonlySet<string>, adjusted: boolean): PartsChoice`
  - `export function stateLoadFor(entity: string, mode: Mode, data: DistrictLoadData, kept: ReadonlySet<string>): StateLoad | null` — parts plus `districtLoadValues` restricted to `STATE_PART_BOXES`, minus `kept` (boxes the reader typed before the load, which the load left alone).

- [ ] **Step 1: Write the failing tests** (data from `site/src/generated/*.json`, `describe.skipIf` when absent, as `district-inputs.test.ts` does):
  - `statePartsFor`: `town/milton` FY2026 plain and adjusted → bands `{160.87, 590.09, 306.52, 417.98}`, `weights.ltwadm` 2417.47; null for FY2027, for `{ kind: 'example' }`, for `su/milton`, for `town/averill` (no weights).
  - `districtLoadValues('town/milton', FY2026 plain)` `toMatchObject`: `prek-1 '165'`, `k5-1 '593.45'`, `g68-1 '305.22'`, `g912-1 '405.66'`, `prek-2 '157.3'`, `k5-2 '581.69'`, `g68-2 '304.56'`, `g912-2 '407.67'`, `spending '33266933'`, `act84-decrease '0.07'`, `econ '622.31'`, `el '46'`, `econ-prior ''`, `el-prior ''`, `density '207.9'`, `cla '0.8848'`. Adjusted: `econ-prior '548.25'`, `el-prior '41.95'`. Halifax plain: all 8 band boxes `''`.
  - `editedBoxes`: loaded econ `'622.31'` → `' 622.31 '` and `'622.310'` not edited, `'622.3'` edited; `state-placed` `''` and `'0'` not edited, `'5'` edited; a kept box missing from `loaded` holding `'7'` is edited; a band loaded `''` and still `''` not edited.
  - `membershipParts`, one `it` per row of the spec's §3 table (Milton parts, plain): nothing edited → `long_term` set, every weight non-null, `computed` empty; `k5-2` (and separately `state-placed`) → `long_term` null, the three grade amounts and `sparsity` null, poverty/EL/small school published, `computed` = {counts, sparsity}; `density` → `sparsity` and `small_school` null; `econ` → `poverty` null; `el` → `english_learner` null; `small-school-name` (and separately `small-school-enrollment`) → `small_school` null; `spending`, `cla`, `statewide-avg`, `act84-decrease`, `capital-reserve`, `bond-exclusion` → nothing changes. Adjusted, nothing edited → `poverty` and `english_learner` null, `computed` = {poverty, english}.
  - `stateLoadFor` with `kept = {'econ'}` → `loaded` has no `econ`.
- [ ] **Step 2: Run.** `npx vitest run site/src/scripts/state-parts.test.ts` → FAIL (module missing).
- [ ] **Step 3: Implement** `site/src/scripts/state-parts.ts` with the signatures above. `districtLoadValues` uses `(slug) => slug` for planAoeCounts' `nameOf` (names change notes, not values).
- [ ] **Step 4: Run** → PASS; `npm run typecheck` → clean.
- [ ] **Step 5: Commit.** `git add site/src/scripts/state-parts.ts site/src/scripts/state-parts.test.ts && git commit -m "feat(site): decide which parts of the count are the State's"`

### Task 6: computeModel uses the State's parts; the test mirror and the island follow

**Files:**
- Modify: `site/src/scripts/model-compute.ts:105-249`
- Modify: `site/src/scripts/wizard/tree-matrix.ts` (`Boxes` 136-159, `build` 235-254, `treeMatrix` 357-376)
- Modify: `site/src/scripts/model-compute.test.ts:27-40` (pass `stateLoad`)
- Modify: `site/src/scripts/wizard/steps.ts` (`MODEL_MAPS` short names for the 7 published keys, copied from `combiner-steps.ts:172-178`)
- Modify: `site/src/scripts/wizard/tag-coverage.test.ts` (table entries for the 7 published keys, copied from `combine-tags.test.ts:122-136`; the density test at `:367-372` skips the State's-figures scenario: AOE's sparsity amount reads no density)
- Modify: `site/src/scripts/wizard/formula.test.ts:308-309` (row floor: the State's-figures scenario draws fewer rows, 23 in the plan's prototype; set the floor from the run and say why in the comment)
- Modify: `site/src/scripts/wizard/math-baseline.test.ts:29` (filter out names containing `State's figures`, as FY2028: new markup, not a change)
- Modify: `site/src/scripts/model-tool.ts` (state wiring)

**Interfaces:**
- Consumes: Task 5's `StateLoad`, `editedBoxes`, `membershipParts`, `stateLoadFor`, `DistrictLoadData`.
- Produces:
  - `computeModel(read, { mode, parameters, foundation, estimates, stateLoad?: StateLoad | null })`. Used only when `mode.kind === 'live' && mode.year === stateLoad.parts.fiscal_year && parameters.fiscal_year === 2026`; otherwise ignored.
  - `ModelComputed.state: { readonly computed: ReadonlySet<StatePart>; readonly fully: boolean; readonly edited: ReadonlySet<string> } | null` (null when no `stateLoad` applies; `fully` = `computed` is empty).
  - `ModelResult.stateCounts: boolean` (AOE's long-term counts are in use).
  - `Boxes.stateLoad?: StateLoad` in `tree-matrix.ts`; `build` spreads `membershipParts(...)` into `membershipInput` exactly as `computeModel` does.
  - Scenario `FY2026 file, the State's figures for a district`: FY2026 set, Milton boxes (Task 5's loaded values plus statewide average 13,497, State-placed 0, CLA 0.8848), `stateLoad` from the Milton parts with `loaded` equal to those boxes. Written inline from the Task 1 fixture, not read from `site/src/generated/` (the matrix must not need `build:data`).

- [ ] **Step 1: Write the failing tests** in `model-compute.test.ts`:
  - the existing `builds what the tree matrix builds` passes `stateLoad: s.boxes.stateLoad ?? null` and now covers the new scenario.
  - `the State's figures for Milton`: `membership.total` within 0.01 of 2417.47; `Math.round(rate.billedRate.value * 1e4) / 1e4` is 1.2462; `state.fully` true.
  - `editing one box switches only its part`: from the Milton scenario's boxes, `econ` `'700'` → total 2497.49, node `weights.poverty` present, `weights.english.published` present; `density` `'40'` → total 2594.5252, `sparse.weight` 177.0552, no `sparse.weight.published`; `k5-2` `'600'` → no node keyed `students.band_mean.k5` with op `input`, no `weights.grade.g68.published`, `weights.poverty.published` present; `spending` `'1'` → every `.published` key still present; `econ` typed back as `'622.310'` → `state.fully` true.
  - `adjusted mode with the State's parts does not throw and averages poverty and EL` (mode adjusted, `econ-prior` 548.25, `el-prior` 41.95) → total 2374.28615.
  - `a State load is ignored in another year`: same `stateLoad`, mode FY2027 → `state` null, no `.published` keys.
- [ ] **Step 2: Run.** `npx vitest run site/src/scripts/model-compute.test.ts` → FAIL.
- [ ] **Step 3: Implement** `computeModel`'s option and `ModelComputed.state`, the mirror in `tree-matrix.ts`, the scenario, the short names, the tag table entries, the density-test skip, the row floor and the baseline filter.
- [ ] **Step 4: Wire the island** (`model-tool.ts`; no DOM tests, the browser walk in Task 10 checks it). Keep `let stateLoad: StateLoad | null = null`, with `loadData: DistrictLoadData` built from `resolvedAdmData`, `combinerData`, `aoeCounts`, `liveParameters`:
  - end of `applyAdmPrefill` with a `fill` plan: `stateLoad = stateLoadFor(entity, parseMode(modeSelect.value), loadData, userEditedAdm)`. Boxes the load never writes (`state-placed`, the two small-school boxes) are absent from `loaded`, so `editedBoxes` compares them with blank. A non-`fill` plan sets it to null.
  - the mode `change` handler: a mode that is not FY2026 live sets it to null; FY2026 plain ↔ adjusted with a district loaded recomputes it after `applyDistrictInputs`.
  - `resetDistrict` sets it to null.
  - `recompute` passes `stateLoad` to `computeModel` and sets `ModelResult.stateCounts`.
- [ ] **Step 5: Run.** `npx vitest run site/src` → PASS. `npm run typecheck` → clean.
- [ ] **Step 6: Commit.** `git commit -am "feat(site): /model/ uses the State's parts for a loaded FY2026 district"`

### Task 7: The 44 districts reproduce the State's figures

**Files:**
- Create: `site/src/scripts/state-parts.real.test.ts`

**Interfaces:**
- Consumes: `computeModel`, `parametersFor` (Task 6); `stateLoadFor`, `districtLoadValues` (Task 5); `publishedStatewideAverage` (`model-tool.ts`).

- [ ] **Step 1: Write the test** (`describe.skipIf` without `site/src/generated/combiner.json`). Population: `combiner.districts` with `aoe_weights` and `adm_long_term`, exactly one town, and `combiner.towns[town].districts` equal to `[entity]`. Boxes: `districtLoadValues(entity, FY2026 plain)` plus `statewide-avg` from `publishedStatewideAverage(FY2026 set)` and `state-placed '0'`. Run `computeModel` with `stateLoadFor(entity, mode, data, new Set())`. Published rate: `warehouse/tax-rates/fy2026.yaml` (`yaml` package), row whose `town` equals `combiner.towns[town].label`.
  - `the population is the 44 one-town districts billed only by themselves`: length 44; contains `town/milton`; does not contain `town/norwich`. (Since 2026-12-21: 45, read from the State's books with `stateDistrictsOf`; contains `town/norwich`, which joins `ALLOW` with its own reason; 37 of 45 match.)
  - `every district's weighted count is AOE's LTWADM`: 44 of 44 within 0.01 of `aoe_weights.ltwadm`.
  - `the billed rate equals the Tax table to 4 places, except the allow-list`: `ALLOW` = `town/hartford` and `town/canaan` ("TAX-3: a bond exclusion we can't see"), `town/buels-gore` ("TAX-13: an unorganized gore whose rate is fixed at 1.00"), `town/burlington` and `town/south-burlington` ("TAX-7: the Tax table's district rate is 0.0001 off"), `town/ferdinand` and `town/somerset` ("AOE lists $0 FY2026 spending, so the spending box is blank and no rate shows"). The 37 others match. Each allow-listed district must miss (so a stale entry fails), and Ferdinand's and Somerset's billed rate is null.
  - `the six that depend on rounding the equalized rate match`: `town/georgia`, `town/halifax`, `town/south-hero`, `town/stowe`, `town/winhall`, `town/winooski`.
  - `Milton`: 2417.47 pupils (within 0.01), billed 1.2462. `Halifax` (all band boxes blank): billed 1.5129.
- [ ] **Step 2: Run.** `npx vitest run site/src/scripts/state-parts.real.test.ts` → PASS (it tests Tasks 3, 5 and 6 together; a failure here is a bug there, not a re-pin).
- [ ] **Step 3: Commit.** `git add site/src/scripts/state-parts.real.test.ts && git commit -m "test(site): 37 of 44 FY2026 one-town districts give the State's billed rate"`

### Task 8: Labels, the Result line and the comparison lines

**Files:**
- Modify: `site/src/scripts/wizard/formula.ts` (`FormulaMaps.stateFigureKeys?: ReadonlySet<string>`; `termFor` 163-185)
- Modify: `site/src/scripts/wizard/steps.ts` (`MODEL_MAPS.stateFigureKeys`)
- Modify: `site/src/scripts/state-parts.ts` (`stateFiguresLine`, `PART_WORDS`, `LTWADM_NOTE`)
- Modify: `site/src/scripts/model-tool.ts` (`recompute` 958-996, `refreshBlockedNote` 888-900)
- Modify: `site/src/scripts/wizard/model-page.ts:89-90` (`applies`)
- Test: `site/src/scripts/state-parts.test.ts`, `site/src/scripts/wizard/formula.test.ts`

**Interfaces:**
- Produces:
  - `MODEL_MAPS.stateFigureKeys` = the 7 `.published` keys and `students.band_mean.{prek,k5,g68,g912}`. `termFor` returns `kind: 'data'` (source from the node) for an `input` node whose key is in it, and its chip text ends `(the State’s figure)`.
  - `export function stateFiguresLine(state: ModelComputed['state'], adjusted: boolean): string | null`
  - `export function showAdmComparison(state: ModelComputed['state'], adjusted: boolean): boolean` — adjusted: always true (keep `model-tool.ts:982-989`); plain: true unless `state?.fully`.
  - `export const LTWADM_NOTE = { text: 'The State’s FY2026 count used one year of counts of students from low-income families and English learners.', link: 'Read why', path: '/ltwadm-error/' }`

- [ ] **Step 1: Write the failing tests.**
  - `stateFiguresLine` copy, exact strings (`PART_WORDS`: counts → `the student counts`, poverty → `the extra for low-income homes`, english → `the extra for English learners`, sparsity → `the extra for sparse areas`, small_school → `the extra for small schools`; lists joined "a, b and c"):
    - plain, `computed` empty → `This uses the State’s own weighted pupil count for FY2026, so it matches the State’s rate.`
    - plain, {counts, sparsity} → `This uses the State’s own figures except for the ones you changed: the student counts and the extra for sparse areas.`
    - plain, all five → null.
    - adjusted, {poverty, english} → `This uses the State’s own figures, except the counts of students from low-income families and English learners. Those are averaged over two years from your boxes.`; adjusted, {poverty, english, small_school} → the same plus ` It also uses your numbers for the extra for small schools.`
    - `state` null → null.
  - `showAdmComparison`: plain fully → false; plain {econ edited} → true; adjusted fully → true; null → true.
  - `formula.test.ts`: on the State's-figures scenario, the `weights.grade_total` row's `weights.grade.g68.published` term has `kind: 'data'`, source `AOE FY2026 weighting file`, name ending `(the State’s figure)`; a `students.band.k5` row's long-term input term is `data` too; in the `FY2026 file` scenario no term is `data`.
- [ ] **Step 2: Run.** `npx vitest run site/src/scripts/state-parts.test.ts site/src/scripts/wizard/formula.test.ts` → FAIL.
- [ ] **Step 3: Implement**, then in the island: after the summary `dl`, append `<p class="state-figures">` with `stateFiguresLine(...)` when non-null, and in plain mode while any part is the State's, `LTWADM_NOTE` with its link built as `combiner-view.ts`'s `COUNT_MISTAKE_PATH` link is. Gate the plain `weightedAdmComparison` line on `showAdmComparison`. Hide `#blocked-bands` while `stateCounts` (call `refreshBlockedNote` after `computeModel`). In `model-page.ts`, `applies(id)` is false for the 8 band boxes while `last?.stateCounts`.
- [ ] **Step 4: Run.** `npx vitest run site/src` → PASS; `npm run typecheck` → clean.
- [ ] **Step 5: Commit.** `git commit -am "feat(site): label the State's figures on /model/ and say when the rate matches"`

### Task 9: Shared links and the foundation report carry the district

**Files:**
- Modify: `site/src/scripts/share-link.ts:39-67` (insert `{ id: 'load-entity', param: 'district' }` right after `parameter-mode`)
- Modify: `site/src/scripts/report/report-links.ts` (`REPORT_ONLY` = `ps`, `filled`; `district` stays in `REPORT_PARAMS` and `decodeReportExtras`)
- Modify: `site/src/scripts/report/foundation-rebuild.ts` (`rebuildFoundation` inputs gain `stateDistricts?: StateDistrictTable`)
- Modify: `site/src/scripts/state-parts.ts` (`StateDistrictTable`, `stateDistrictTable`)
- Modify: `site/src/pages/model/foundation/report/index.astro` (build the table in frontmatter from `combiner.json`, `aoe-counts.json`, `resolved-adm.json`, `parameters.json`; pass it as `window.__VT_STATE_DISTRICTS__`)
- Modify: `site/src/scripts/report/foundation-report.ts:214-220` (a `Source` line `State’s weighted pupil count` → `AOE FY2026 weighting file` when `computed.state` is non-null)
- Modify: `site/src/scripts/model-tool.ts` (shared-link open, 1438-1460)
- Test: `site/src/scripts/share-link.test.ts`, `site/src/scripts/report/report-links.test.ts:45`, `site/src/scripts/report/foundation-rebuild.test.ts`, `site/src/scripts/state-parts.test.ts`

**Interfaces:**
- Produces:
  - `export type StateDistrictTable = Record<string, { parts: StateParts; loaded: { plain: Record<string, string>; adjusted: Record<string, string> } }>` (loaded values restricted to `STATE_PART_BOXES`).
  - `export function stateDistrictTable(data: DistrictLoadData): StateDistrictTable` (every district `statePartsFor` accepts in FY2026).
  - `rebuildFoundation(query, { sets, foundation, stateDistricts? })`: district = the link's `load-entity`, else `extras.district`; uses `{ parts, loaded: table[district].loaded[plain|adjusted] }` as `stateLoad` when the mode is FY2026 live and the table has the district.

- [ ] **Step 1: Write the failing tests.**
  - `share-link.test.ts`: `SHARE_FIELDS[1]` equals `{ id: 'load-entity', param: 'district' }`; `encodeScenario({ 'parameter-mode': '2026', 'load-entity': 'town/milton', econ: '622.31' })` is `mode=2026&district=town%2Fmilton&econ=622.31`; `decodeScenario` round-trips it.
  - `report-links.test.ts:45`: the back link keeps `district=` and drops `ps` and `filled`.
  - `state-parts.test.ts`: `stateDistrictTable(...)` has 122 entries; `town/milton`'s `loaded.adjusted['econ-prior']` is `'548.25'`; no `su/` key.
  - `foundation-rebuild.test.ts`: a link with mode 2026, district `town/milton` and Milton's loaded boxes → `computed.membership.total` within 0.01 of 2417.47 and `computed.state.fully` true; the same link with `econ=700` → `state.computed` = {poverty}; the same boxes with mode 2027 → `state` null; district `su/milton` → `state` null; district `town/nowhere` → `state` null; no `stateDistricts` input → `state` null (today's behaviour).
- [ ] **Step 2: Run.** `npx vitest run site/src/scripts/share-link.test.ts site/src/scripts/report site/src/scripts/state-parts.test.ts` → FAIL.
- [ ] **Step 3: Implement.** In the island, after `applyScenario`: when the link carries `load-entity`, its option exists, and the mode is FY2026 live, fill the load-year options for that entity (as the `load-entity` change handler does, without `applyAdmPrefill`), select `2026`, set `aoeWeightedAdm` as `applyAdmPrefill` does, and set `stateLoad = { parts, loaded }` from `stateLoadFor(entity, mode, loadData, new Set())` so the link's boxes count as edited where they differ. Otherwise leave everything as today.
- [ ] **Step 4: Run.** Same command → PASS; `npx vitest run` → PASS; `npm run typecheck` → clean.
- [ ] **Step 5: Commit.** `git commit -am "feat(site): shared links and the foundation report carry the district"`

### Task 10: Full checks and the browser walk

**Files:** none new.

- [ ] **Step 1: Run every check** from the worktree root: `npm run build:data`, `npm run typecheck`, `npx vitest run`, `cd site && npm run build && npm run check && cd ..`, `npm run validate`. Expected: all pass; `git status` shows only the plan's files.
- [ ] **Step 2: Browser walk** on `cd site && npx astro preview` (or the dev server), `/model/`:
  1. Start → Load a district → Milton, FY2026. Result step (step 7): weighted long-term membership 2,417.47; billed $1.2462; the line "This uses the State’s own weighted pupil count for FY2026, so it matches the State’s rate."; the one-year-count note with its link to `/ltwadm-error/`; no "AOE publishes … This page counts …" line. Extra-weights step: the grade amounts are data chips ending "(the State’s figure)", with a "Source: AOE FY2026 weighting file." line.
  2. Type 700 in the poverty box: the line lists "the extra for low-income homes"; total 2,497.49; the comparison line returns. Type 622.31 back: the first line returns.
  3. Load Halifax FY2026: no blocked-bands note, no blank marks on the students step, billed $1.5129. Type a number in one band box: the note and the marks return, and the count waits.
  4. Switch to FY2026 (adjusted): the adjusted line shows and the old "The State's figure was …" line stays. Switch to FY2027: no State line, no data chips. Back to FY2026: still none until the district is loaded again.
  5. Copy the shareable link with Milton loaded and poverty 700; open it in a new tab: same numbers and line. Open `/model/foundation/` with Milton FY2026, open the report: the report's figures match the page.
  6. The example card and "Type my own" show no State line and no data chips.
- [ ] **Step 3: Record** the walk's results in the PR description (not committed).

---

## Self-review notes

- **Spec coverage:** §1 per-part input, throws, density rule, "fully published" retyping → Task 2. §2 data from `combiner.json` → Task 5. §3 when it applies → Tasks 5, 6; box-to-part table → Task 5; "edited" and kept boxes → Tasks 5, 6; blank bands → Tasks 7, 8; CLA and spending blanks → Task 7 (allow-list); student step counts and labels → Task 8; Result line and note → Task 8; comparison lines → Task 8; test mirror and district scenario → Task 6; share links and report → Task 9. §4 D2, §5 D3, §5b → Task 3. §6 engine tests → Tasks 2, 3; page real-data test → Task 7; edits test → Task 6; goldens → Tasks 3, 4; tests that move and math baseline → Task 3. Anti-goals: mixed figures labelled → Task 8; no "law" wording → Global Constraints and Task 3 test; non-district rates move only by the three roundings → Task 1 snapshot and Task 3 re-pin list. Non-goals (other years, combiner beyond D2/D3/§5b, AOE's method) → no task, by design.
- **Pins and where they came from:** see Global Constraints. Every number in a test step above was printed by one of those scripts or by the scratch vitest run, on `435f53a` data.
- **Not verified:** the island wiring (no DOM tests; Task 10's walk), the exact new math-baseline hash (depends on the final note and hint text), and the State's-figures scenario's row count beyond the prototype's 23.
