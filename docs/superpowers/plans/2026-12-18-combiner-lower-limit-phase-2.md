# Combiner lower-limit student counts, phase 2: the page: Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** On `/combiner/`, a switch (off by default) lets a visitor run districts the State hides student counts for, on the lowest counts the published towns allow, with every number labelled and the share of the pool it touches said out loud.

**Architecture:** A `CountMode` (`'published' | 'lower_limits'`, default `'published'`) is threaded through the page's pure view logic (`combiner-view.ts`, `combiner-groups.ts`, `combiner-result.ts`, `combiner-share.ts`), so every existing call is unchanged. One new pure module holds the new words and the share function. The island (`combiner-tool.ts`) holds the mode, redraws the lists, and draws the notices from `result.lowerLimits` (phase 1).

**Tech Stack:** TypeScript, Astro, vitest.

**Spec:** `docs/superpowers/specs/2026-12-18-combiner-lower-limit-counts-design.md` (approved 2026-12-18; read "Refinements made when planning").

**Branch:** `feat/combiner-lower-limit-page`, cut from `origin/main` after phase 1 is merged (`gh pr view <phase-1 PR> --json state` first; if it is not merged, branch from `feat/combiner-lower-limit-engine`, and after the squash run `git rebase --onto origin/main <old phase-1 tip>`). Worktree `/workspace/scratch/wt-ll-page`.

**Do not start until phase 1 is merged and its checks pass.** Re-read as merged: `CombinerResult.lowerLimits` and `LowerLimitCount` (`model/src/combine.ts`), `CombinerDistrict.lower_limit_ok` (`tools/src/combiner-data.ts`, `site/src/scripts/combiner-view.ts`), and the caveat and assumption `adm.lower_limits`. This plan names them by the signatures in the phase 1 plan; if the merged code differs, update this plan first. Phase 1 left every page's text and numbers as they were.

## Refinements of the design (found while planning)

- All of the spec's "Refinements made when planning" apply: 30 usable districts (limit above 0), "lower, or the same", the switch outside `boxes`, group cards redrawn, `admScale` takes the mode, analytics in `track.ts` and `docs/analytics.md`, `lower=1` counts as a link field.
- The switch is `#combiner-lower-limits`, a checkbox on Start with its own `change` listener (it is not in the form, like `#combiner-show-blocked`). It is not in any step's `boxes`.
- `CheckSummary` gains `lowerLimit: ReadonlyArray<{ slug: string; name: string; line: string }>`; `GroupRow` and `SuRow` gain `lower: number`; `DistrictRow` gains `lowerLimit: boolean` and `canUseLower: boolean`.
- Steps by position, counted from `COMBINER_STEPS`: 1 Start, 2 Your districts, 3 Check your group, 4 Counting some students extra, 5 Sparse areas and a small school, 6 Spending, 7 The State's figure, 8 Result, 9 New formula.

## Global Constraints

- With the switch off, every number, id, label, step and link on `/combiner/` equals what it was. Existing tests pass with **no edit**, except `combiner-page-source.test.ts` in Task 8 (an id list and the outside-the-form list, which only gain ids).
- `readyPicks(x, data)` and every function that gains a mode parameter default to `'published'`.
- Nothing is remembered between visits: no cookie, no storage. The switch starts off on every load unless the link says `lower=1`.
- A lower-limit figure never appears without its label (Result, step 9, Check, the picker, the link note). A limit of 0 is never used.
- README rule 3: no `savings`, no score, rank or recommendation, no good or bad words; up and down are said the same way.
- All public words read at about a 5th-grade level (AGENT.md), with a plain gloss on first use of any term that is not everyday ("average daily membership" is already glossed on Check).
- Share-state fields added to the link stay optional so an old link decodes to the identical object.
- `site/` tests cannot import `model/src/*.fixtures.ts` (TS2878): build small members locally or read the real parameter file the way `combiner-result.test.ts`'s real-data block does (line ~390).

## Review Focus

1. Turning the switch off with lower-limit districts picked: they stay picked, drop to the left-out list with today's sentence, and Next re-gates if fewer than two remain. (Tasks 5, 9, 12)
2. A pool where nothing is hidden (Group 17) with the switch on: no notice, no share line, no assumptions entry, no chip; the result equals the switch-off result. (Tasks 4, 10, 12)
3. A share under half a percent: the share line says "less than 1 of every 100", never "0 of every 100". (Task 4)
4. A link `?lower=1` with no districts, and an old link with districts but no `lower`: the first opens at step 2 with the switch on; the second opens as before with it off. (Tasks 6, 12)
5. The 15 districts with a grade group nobody published: with the switch on they stay out with the new sentence, and the "What does that mean?" fold still shows. (Tasks 3, 5)

---

### Task 1: Baseline (controller; no commit)

- [ ] **Step 1:** Worktree setup as phase 1's Task 1. Record the `npm run typecheck` error count and the vitest counts. `cd site && npm run build` and copy `site/dist` to `/workspace/scratch/ll-page-parity/dist-base` (a folder that does not exist yet).
- [ ] **Step 2:** Re-run the phase 1 counts script on the fresh `combiner.json`: 131 districts, 53 ready, 30 with `lower_limit_ok`. Stop if they differ.

### Task 2: Pin today's behaviour first

**Files:** Create `site/src/scripts/combiner-default-mode.test.ts`.

- [ ] **Step 1:** Write a test that hashes (sha256 of `JSON.stringify`) the outputs below on the real `combiner.json` (skip with a message when it is missing, as `combiner-groups.test.ts:288` does): `groupRows`; `suRows(data, '')`; `districtRows` with `showBlocked` false and true; `checkSummary` for three pick lists (Group 13's members, Group 3's members, a list with one unknown slug); `planCombiner` for each list on a state with all text fields `''` except `factor: '1'`, `act84: '0'`, `avg: '19500'`, `density: '60'`, `poverty: '0'`, `el: '0'`, `statePlaced: '0'`; `leftOutLine` for Group 3 pressed; `admScale` for both lists. Expected hashes are placeholders.
- [ ] **Step 2:** Run it, paste each printed hash into the test as the expected value. Run again: PASS. Commit `site: pin the combiner's default-mode outputs`. Every later task keeps this green.

### Task 3: Mode in the view logic (`combiner-view.ts`)

**Files:** Modify `site/src/scripts/combiner-view.ts` (`admYearsFor` 134, `toMember` 148, `blockedReason` 205, `readyPicks` 221, `leftOutOf` 226, `planCombiner` 242, `admScale` 379); create `site/src/scripts/combiner-lower-limit.test.ts`.

**Interfaces:** Produces:
```ts
export type CountMode = 'published' | 'lower_limits';
export const LOWER_LIMIT_HOW: string; // "the State hid some towns' counts, so this is the total of the towns whose counts it published"
export function isUsable(d: CombinerDistrict | undefined, mode?: CountMode): boolean; // no blockers, or mode on and d.lower_limit_ok === true
export function readyPicks(slugs: readonly string[], data: CombinerData, mode?: CountMode): string[];
export function leftOutOf(slugs: readonly string[], data: CombinerData, mode?: CountMode): LeftOutDistrict[];
export function blockedReason(d: CombinerDistrict, mode?: CountMode): string;
export function admYearsFor(d: CombinerDistrict, fiscalYear: number, mode?: CountMode): AdmYear[];
export function toMember(d: CombinerDistrict, data: CombinerData, school: SmallSchool | null, mode?: CountMode): CombinerMember;
export function admScale(slugs: readonly string[], data: CombinerData, mode?: CountMode): AdmScale | null;
export function modeOf(state: { lowerLimits?: boolean }): CountMode;
```
`admYearsFor` in the lower mode: a band with `source === 'withheld'` and `range.low > 0` takes `range.low` and `estimates[band] = { how: LOWER_LIMIT_HOW, lowerLimit: true }`; a band with a limit of 0, or none, stays `null`. `blockedReason` in the lower mode for a district with `blockers` that is not `lower_limit_ok` and has no no-count and no-spending blocker: `The State hides every town's count for one of its grade groups, so there is no lowest student count to use.`; every other case returns today's sentence. `admScale` in the lower mode adds each hidden band's `range.low` and sets `complete: false`. `planCombiner` reads `modeOf(state)`, passes it to `readyPicks`, `leftOutOf` and `toMember`, and adds `lowerLimitPicks: string[]` (ready picks that are not ready in the published mode) to the `ready` plan.

- [ ] **Step 1: Failing tests** on a small hand-built `CombinerData` (three districts: ready; hidden count with low 40; hidden count with low 0; plus one with no count): `isUsable` in both modes; `readyPicks` default equals `'published'`; in the lower mode includes the low-40 district only; `leftOutOf` reasons (published: `The State hides 1 of its student counts.`; lower: the new sentence for the low-0 district; unchanged for no-count); `admYearsFor` lower sets the value 40 with the estimate and leaves the 0 band `null`; `planCombiner` in the lower mode returns members whose pooled-year bands carry `estimates`, and in the published mode returns exactly today's members (`toEqual` with the same call without the mode argument).
- [ ] **Step 2:** FAIL. **Step 3:** Implement. **Step 4:** `npx vitest run site/src/scripts/combiner-view site/src/scripts/combiner-lower-limit site/src/scripts/combiner-default-mode` PASS. **Step 5:** Commit.

### Task 4: The new words and the share (`combiner-lower-limit.ts`)

**Files:** Create `site/src/scripts/combiner-lower-limit.ts`, `combiner-lower-limit-copy.test.ts`.

**Interfaces:** Consumes Task 3. Produces:
```ts
export interface LowerLimitShare { share: number; hidden: number; counts: number } // share 0..1; hidden = counts that are limits; counts = all band-years
export function lowerLimitShare(slugs: readonly string[], data: CombinerData): LowerLimitShare | null; // usable picks only, mode on; null when none
export function shareLine(s: LowerLimitShare): string | null; // null when hidden === 0
export function resultNotice(lowerLimits: ReadonlyArray<LowerLimitCount>): string | null; // null when empty
export function checkLine(d: CombinerDistrict, data: CombinerData): string | null; // per usable lower-limit district
export const COPY: { switchLabel; switchHelp; statusLine; tag; pickerHint; meaningMore; startCount(row); linkNote; glossary }; // each a string or a function returning one
```
`lowerLimitShare`: over each usable pick's two latest years up to `data.fiscal_year`, `share = Σ range.low of withheld bands ÷ Σ every band's value (limit for a withheld band)`; `hidden` counts withheld bands; `counts` all band-years. Strings (exact): switch `Use the lowest student counts the State's numbers allow`; help `The State hides a town's student count when it covers 10 students or fewer. It still publishes the other towns. We add up the counts that are published. The real count is at least that much, and may be more.`; status `Using the lowest possible student counts. You can change this on step 1.`; tag `Lowest counts`; picker hint `You can use its lowest counts: turn that on at step 1.`; Check fold addition `With the switch on, we use the lowest count the State's published numbers allow. The real count is higher.`; Start card `${ready} of ${total} can run, ${lower} with lowest counts`; share `About ${n} of every 100 students counted here are in a grade group where the State hid a town's count.` with `n = Math.round(share * 100)`, and when `n === 0` (share above 0) `Fewer than 1 of every 100 students counted here are in a grade group where the State hid a town's count.`; result notice `These rates use the lowest possible student counts for ${N} counts in ${M} districts. The real counts are higher. More students means a lower rate. So the real rates are probably lower than these, or the same, if every other box is right.` (`1 count`, `1 district` singular); Check line `${name}: the State hid ${k} of its student counts (${bands}; FY${y1} and FY${y2}). We used the lowest they could be.`; link note item `Student counts: the lowest the State's numbers allow, because the sharer turned that on.`; glossary entry `**Lower limit.** The least a number could be. When the State hides a small count to protect students' privacy, we add up the counts it did publish. The real count is at least that much, and may be more.`

- [ ] **Step 1: Failing tests** in the two files: on the real data when present, `lowerLimitShare` for Group 13's usable picks (`ud/champlain-valley-56`, `ud/harwood-60`, `ud/mount-mansfield-401`) is `share` 0.1272, `hidden` 4, `counts` 24 (`toBeCloseTo(…, 4)`); Group 3's usable six (`ud/ludlow-mt-holly-83`, `ud/mettawee-84`, `ud/river-valleys-73`, `town/stamford`, `ud/taconic-and-green-regional-63`, `ud/wells-spring-69`) 0.63602, 20, 48; Group 1's three (`ud/addison-central-55`, `ud/addison-northwest-54`, `ud/mt-abraham-61`) 0.20164, 8, 24; Group 17's seven: `hidden` 0 and `shareLine` null. On a hand-built fixture: a share of 0.003 gives the "Fewer than 1" line; 0.636 gives "About 64"; `resultNotice` singular and plural forms; `checkLine` names the grade groups in the engine's band order and both years. A copy scan: every string in `COPY` (call the functions with sample values), the share line and the notice contain none of `saving`, `savings`, `cheaper`, `better`, `worse`, `best`, `worst`, `good`, `bad`, `should`, `recommend`; and each sentence has at most 30 words.
- [ ] **Step 2:** FAIL. **Step 3:** Implement. **Step 4:** PASS. **Step 5:** Commit.

### Task 5: Mode in the picker, groups and Check (`combiner-groups.ts`, `combiner-result.ts`)

**Files:** Modify `site/src/scripts/combiner-groups.ts` (`groupRows` 73, `suRows` 124, `districtRows` 142, `checkSummary` 163, `canLeaveDistricts` 199, `clampOpeningStep` 208, `togglePick` 221, `readyCountText`, `meterLabel`, `districtNotes`), `combiner-result.ts:333` (`leftOutLine`); extend `combiner-lower-limit.test.ts`.

**Interfaces:** Each gains a trailing `mode: CountMode = 'published'` (for `districtRows` a `mode?` key in `opts`, for `leftOutLine` a 5th parameter). `GroupRow.lower` and `SuRow.lower`: how many members are usable only because of the mode (0 in the published mode). `DistrictRow.lowerLimit` is true when the mode is on and the district is usable only because of it; `DistrictRow.canUseLower` is true when the mode is off and `lower_limit_ok`. `districtNotes` takes an optional fourth field `canUseLower` in its `Pick` (existing three-field calls still type) and appends `COPY.pickerHint` when it is true; the page shows `COPY.tag` when `lowerLimit`. `readyCountText(row)` gives `COPY.startCount` when `row.lower > 0`, else today's `N of M can run`. `CheckSummary.lowerLimit` as in Refinements. A new `blockedCount(data: CombinerData, mode?: CountMode): number` (districts not usable in the mode).

- [ ] **Step 1: Failing tests** on the real data (skip when missing): `blockedCount` is 78 in the published mode and 48 in the lower mode; `groupRows(data, 'lower_limits')` lists the groups in the order `1 10 13 17 18 19 20 8 2 4 9 7 11 15 5 3 12 14` with `ready/total` strings `1:3/3 10:7/7 13:3/3 17:7/7 18:3/3 19:5/5 20:6/6 8:5/6 2:6/8 4:3/4 9:6/8 7:4/6 11:4/6 15:6/9 5:4/7 3:6/13 12:3/16 14:1/1` and 17 groups can run; the published mode still gives today's pinned order (the existing test); `checkSummary(group 3's members, data, 'lower_limits').ready.length` is 6 and `.leftOut.length` is 7; `togglePick` adds a low-40 district only in the lower mode; `clampOpeningStep(7, [], data, 'lower_limits')` is 1; `leftOutLine` for Group 3 pressed in the lower mode says `These rates are for the 6 districts that can be combined, not all 13 in Group 3.` (and today's 2 in the published mode). On the fixture: `countsLeftOut` still true for the new reason sentence.
- [ ] **Step 2:** FAIL. **Step 3:** Implement; existing tests unedited. **Step 4:** `npx vitest run site/src/scripts` PASS. **Step 5:** Commit.

### Task 6: The share link

**Files:** Modify `site/src/scripts/combiner-share.ts` (`CombinerShareState` 21, `COMBINER_PARAMS` 98, `encodeCombiner` 110, `decodeCombiner` 135, `linkFigureNote` 215); extend `combiner-share.test.ts` with new `it` blocks only.

**Interfaces:** `CombinerShareState.lowerLimits?: boolean`. Param `lower`, value `1`: written only when `true`, placed after the estimate flags and before the compare fields; read as `params.get('lower')?.trim() === '1'`, and the key is set on the decoded state only then, so every old link decodes to the object it did. `COMBINER_PARAMS` includes `lower`. `linkFigureNote` adds `COPY.linkNote` when `state.lowerLimits`.

- [ ] **Step 1: Failing tests:** encode with `lowerLimits: true` ends `…&lower=1` in the right place, and without it no `lower`; decode of `?y=2026&d=a,b&lower=1` has `lowerLimits: true`; decode of an old link `toEqual` the object the current code returns (same call before the change, copy the literal); `combinerOpeningStep('?lower=1', '', ids)` equals `ids.indexOf('result')`, and `clampOpeningStep(thatIndex, [], data, 'lower_limits')` is 1; `linkFigureNote` for `{…, lowerLimits: true}` and nothing else lists exactly the one item.
- [ ] **Step 2:** FAIL. **Step 3:** Implement. **Step 4:** `npx vitest run site/src/scripts/combiner-share` PASS, no existing test edited. **Step 5:** Commit.

### Task 7: Direction, on the real data

**Files:** Create `site/src/scripts/combiner-lower-limit-direction.test.ts`.

- [ ] **Step 1:** On the real `combiner.json` and the FY2026 parameter set read as `combiner-result.test.ts` does: pick the first district (sorted slug) with empty `blockers` whose towns each have a CLA and exactly one serving district as the partner (expected `town/alburgh`; assert it, so a data change is loud). For each of the 30 `lower_limit_ok` districts, `runCombiner` on `[toMember(partner), toMember(d, …, 'lower_limits')]` with statewide average 19,500, density 60, pooled counts 0, consolidation 1, Act 84 0, and again with 5 students added to every hidden count (edit the members' `adm_years` bands, keep the estimates). Expect: no pooled rate higher with the extra students; 29 strictly lower; the one that is equal is `ud/north-country-union-high` (its pool sits at the rate floor); every pooled `billedRate.status` is `'estimated'` (if the one at the rate floor is not, report it: the label must not be lost at the floor, and that is an engine fix, not a test edit) and `result.lowerLimits.length` equals the district's hidden counts in the window; with the published mode and the partner alone, status `'ok'` and `lowerLimits` `[]`.
- [ ] **Step 2:** It should PASS on first run (phase 1 supplies the engine); if the 29 or the name differs, stop: the spec's sentence "lower, or the same" is what is on trial, tell the controller. **Step 3:** Commit.

### Task 8: Markup (`CombinerWizardPage.astro`, `combiner.css`)

**Files:** Modify `site/src/components/CombinerWizardPage.astro` (Start step near line 108; the districts step near 151; Check; Result; step 9 card), `site/src/styles/combiner.css`; modify `site/src/scripts/combiner-page-source.test.ts` (the id list and `OUTSIDE_FORM`: **add** the ids only).

**Interfaces:** New ids, all outside `#combiner-form`: `combiner-lower-limits` (checkbox in a `<label class="combiner-switch">` with `COPY.switchLabel` and a `field-help` `combiner-lower-help` under it with `COPY.switchHelp`), `combiner-blocked-count` (a `<span>` around the number in the show-blocked label, server-rendered with today's `blockedCount`), `combiner-lower-notice` (above the result table, `hidden`), `combiner-lower-notice-card` (in the step-9 card, `hidden`), `combiner-check-lower` (on Check, `hidden`). Each of steps 2 to 9 gets `<p class="field-help combiner-lower-status" data-lower-status hidden>` as the first child after its heading. The `:global` styles reuse `combiner-switch`, `field-help` and the estimate-chip look; add `.combiner-tag`.

- [ ] **Step 1: Failing test:** `combiner-page-source.test.ts` expects the new ids present and the switch outside the form; the status paragraph appears once in each of the eight panels; `combiner-show-blocked`'s label still matches the existing regex.
- [ ] **Step 2:** FAIL. **Step 3:** Implement. **Step 4:** `npx vitest run site/src/scripts/combiner-page-source` PASS; `cd site && npm run build` succeeds. **Step 5:** Commit.

### Task 9: The island, part a: mode, lists and picks

**Files:** Modify `site/src/scripts/combiner-tool.ts` (`readyNow` 331, the groups block 410-424, `suItem`/`renderSuList` 427-438, `districtItem`/`renderDistrictList` 442-465, `renderTray`/`renderCheck` 469-540, `readState` 645, `applyState` 673, `update` 723, the load block 1357-1395, the nav gate 1455).

**Interfaces:** Consumes Tasks 3 to 6 and the markup. `let mode: CountMode` (starts `'published'`); `const setMode = (next: CountMode) => {…}` is the only writer. `readyNow = () => readyPicks(picked, data, mode)`. Every call listed in the grep for `checkSummary`, `canLeaveDistricts`, `togglePick`, `districtRows`, `suRows`, `groupRows`, `admScale`, `leftOutLine`, `clampOpeningStep`, `planCombiner` passes the mode (`planCombiner` through `readState()`, which sets `lowerLimits: true` only when the mode is on). The group list is drawn by `renderGroupList()` (called at load and on every mode change; it keeps focus on the pressed "Use" button when redrawn by one). The switch's own `change` listener calls `setMode`, then redraws the group, union and district lists, `renderPicks()` and `update()`, sets `#combiner-blocked-count` to `blockedCount(data, mode)`, shows or hides every `[data-lower-status]` with `COPY.statusLine` (hidden when off), and sends the analytics event (Task 11). `applyState` sets the switch from `state.lowerLimits` before the first draw; `clampOpeningStep` gets the mode.

- [ ] **Step 1: Failing test:** extend `combiner-page-source.test.ts` (new `it`): `combiner-tool.ts` source contains no bare `readyPicks(picked, data)` and no `groupRows(data)` call without a mode, and `readState` only adds `lowerLimits` when the mode is on. (The behaviour is walked in the browser, Task 12.)
- [ ] **Step 2:** FAIL. **Step 3:** Implement. **Step 4:** `npx vitest run site/src/scripts` PASS (the default-mode pin included); `npm run typecheck` at baseline. **Step 5:** Commit.

### Task 10: The island, part b: Check, Result, step 9, link

**Files:** Modify `site/src/scripts/combiner-tool.ts` (`renderCheck` 499-540, `renderResult` 1054-1090, `renderSummary` 1092-1129, `drawLeftOut` 1037, `drawStep9` 917, `linkFigureNote` use 1373).

**Interfaces:** Consumes Task 4. `renderCheck` lists `summary.lowerLimit` lines in `#combiner-check-lower`, tags each lower-limit district `COPY.tag`, and adds `COPY.meaningMore` to the "What does that mean?" fold when the mode is on. `renderResult` fills `#combiner-lower-notice` with `resultNotice(outcome.lowerLimits)` followed by `shareLine(lowerLimitShare(ready picks, data))`, hidden when `outcome.lowerLimits` is empty, and does the same in `#combiner-lower-notice-card` from `drawStep9`. The "Students, FY…" fact uses `admScale(…, mode)` and so says "at least". Nothing else on Result changes: the engine's chip, caveat and assumptions entry arrive by themselves.

- [ ] **Step 1: Failing test:** a pure helper `lowerNotice(outcome: Pick<CombinerResult,'lowerLimits'>, picks, data): { text: string; share: string | null } | null` in `combiner-lower-limit.ts` (add it there, with its test): `null` for an empty list; both strings for a non-empty one; the share is `null` when `hidden` is 0.
- [ ] **Step 2:** FAIL. **Step 3:** Implement the helper and the island wiring. **Step 4:** `npx vitest run site/src/scripts` PASS; build. **Step 5:** Commit.

### Task 11: Analytics

**Files:** Modify `site/src/lib/track.ts` (`EventMap` ~14-33, `EVENT_NAME_SET` ~38-55), `docs/analytics.md` (the events table, after `estimate_suggestion_toggled`), `combiner-tool.ts` (the switch listener).

**Interfaces:** Event `lower_limits_toggled: { checked: boolean }`, sent as `track('lower_limits_toggled', { checked }, { page: root.dataset.page })`. The doc row: ``| `lower_limits_toggled` | `checked` (bool); `page` (combiner) | The reader turns the "lowest student counts" switch on or off. |``.

- [ ] **Step 1:** Run `npx vitest run site/src/lib/track site/src/lib/track-guardrail` to see the doc test and the guardrail pass; add the event to `EventMap` only: typecheck and `track.test.ts` FAIL (name set and doc). **Step 2:** Add `EVENT_NAME_SET`, the doc row and the call. **Step 3:** PASS. **Step 4:** Commit.

### Task 12: Glossary, then the whole check and the walk

**Files:** Modify `site/src/content/explanations/vt-4-glossary.md` (a new entry between **Joint Fiscal Office (JFO)** and **Non-homestead**, text `COPY.glossary`), `site/src/lib/glossary.ts` (`lowerLimit: 'Lower limit'` in `GLOSSARY_TERMS`).

- [ ] **Step 1:** `glossary.test.ts` already checks each term has an entry: add the term first (FAIL), then the entry (PASS). Link the first use of "lower limit" on the page (the switch help is plain; link in the Result notice's chip tooltip only if `GlossaryLink` is already used on that page, otherwise leave the entry to be read in the glossary).
- [ ] **Step 2:** Unpiped, in order: `npm run typecheck` (baseline count), `npx vitest run` (baseline tests all pass; count new ones), `npm run build:data`, `cd site && npm run build && npm run check`.
- [ ] **Step 3: Parity, switch off.** `vt-site-build-parity-check`: token-diff `dist-base` against this branch for `/combiner/` and for one page that does not embed the island (`/faq/`). Expected: `/faq/` 0 differing lines; `/combiner/` differs only by the new elements (the switch and its help, the status paragraphs, the three hidden notice holders, the blocked-count span) and the island chunk. List each difference.
- [ ] **Step 4: Browser walk** (serve `site/dist` on a free port 4100 to 4119, prove it is yours as the worktree skill says). With the switch off: Group 13 has "1 of 3 can run" and cannot be used; Group 3 runs on 2. Turn it on at Start: the cards redraw in the Task 5 order, Group 13 reads "3 of 3 can run, 2 with lowest counts"; use Group 13: step 2's blocked count reads 48, Check lists `Champlain Valley` and `Mount Mansfield` with the new line and the fold sentence, Result's notice says `4 counts in 2 districts` and the share line says `About 13 of every 100 …`; the rates carry the "lower limit estimate" chip; the assumptions list has the new entry; step 9 shows the notice. Use Group 3 for the 64 line. Group 17 with the switch on shows no notice. Turn it off with Group 13 picked: Check says `2 districts are left out`, step 2's Next re-gates. Open `?y=2026&d=ud/champlain-valley-56,ud/harwood-60&lower=1`: it opens at Result with the switch on and the link note; the same link without `lower` opens at step 2 with Champlain Valley left out (one district can be combined). The share button's URL carries `lower=1` only while the switch is on. With "also show the districts that can't be combined" on, a zero-limit district (`town/winhall`) is listed with the new reason and no Add button. Phone width 390: no horizontal scroll. Print emulation: the notice prints. Say which of these were not driven.
- [ ] **Step 5:** Open the PR with `vt-open-pull-request`: body with the parity result, counts, the walk, and the items not run (a real phone, a screen reader, paper).

## Spec coverage

| Spec line | Task |
|---|---|
| Switch off by default, not remembered, link flag `lower=1` | 6, 8, 9 |
| Usable = 30, reasons for the 15 and the 33 | 3, 5, 12 |
| Group cards re-sort and re-count; 17 of 18 run | 5, 9, 12 |
| Picker tag, blocked count 48 vs 78 | 5, 8, 9 |
| Status line on steps 2 to 9 | 8, 9 |
| Check lines and fold sentence | 4, 5, 10 |
| Result notice, share line, chip, assumptions entry | 4, 10 (chip, entry from phase 1) |
| Step 9 notice | 10, 12 |
| Share link round-trip, old link unchanged | 6 |
| "Lower, or the same" backed by a test | 7 (and phase 1 Task 3) |
| Analytics event | 11 |
| Glossary entry | 12 |
| Default-mode output unchanged | 2, 12 |
