# Merger Comparisons Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A page at `/model/merger-comparisons/` that shows, for every town in an Act 170 study group, the tax rate if each supervisory union (SU) merged and if the whole group merged, under today's rules and the new formula.

**Architecture:** A pure module runs the engine code `/combiner/` already uses, once per SU and once for the group, and returns plain rows. A pure view module turns rows into markup. A thin script reads the boxes and draws. One small data fix goes first, in its own PR.

**Tech Stack:** TypeScript, Astro 7, vitest in a node environment (no DOM).

**Spec:** `docs/superpowers/specs/2026-12-30-merger-comparisons-design.md` (approved 2026-12-30). If the plan and spec disagree, the plan is newer. If either disagrees with the code, the code wins: record it and take the closest option.

## Branches and PRs

| PR | Branch | Cut from | Tasks |
|---|---|---|---|
| A, data | `data/underhill-town-cla` | `origin/main` | 1 |
| B, page | `feat/merger-comparisons` | `docs/merger-comparisons-design`, so the spec and plan travel with the code | 2 to 6 |

B needs A's data. If A has not merged when Task 2 starts, `git merge data/underhill-town-cla` into B and say "merge A first" in B's PR body. Once A is squash-merged, `git merge origin/main` into B and rerun the checks. Commit as you go. **Do not push or open a PR until the owner says so.**

## Global Constraints

- Public words read at about a 5th-grade level (`AGENT.md`). Gloss *supervisory union* and *common level of appraisal* at first use.
- No savings, best, score or rank words, and no better/worse (README rule 3). Up and down are said the same way.
- No district-alone column and no "rate today" column (owner, 2026-12-30).
- No second copy of the merger math. Reuse the exports named in Task 2.
- No engine or parameter changes. `/combiner/`, `/model/` and `/model/foundation/` change only by the shared menu, plus Underhill Town's figures from PR A.
- The data year is always `combiner.fiscal_year`, never the number 2026 in code.
- Rates show 4 decimals through `formatValue(x, 'rate_per_100')`. Work out differences before rounding.
- No numbers or typed text in analytics events.
- No slugs (`town/…`, `ud/…`, `su/…`) in text a reader sees.

## Review Focus

1. **A town taxed by a second district outside the group** (Stannard in Group 11): the SU cell has a rate, the group cell has a dash and the reason, and the difference is a dash. Task 2.
2. **An SU that is one district, with an SU multiplier typed:** its figure must not move. Task 2.
3. **A hand-edited or stale link** (`group=6`, `group=abc`, `su=-1`, `year=2040`): start values and a plain note, never a thrown error or an empty page. Task 3.
4. **A box cleared while typing:** the table gives way to a line naming the box, and comes back when it is filled. Tasks 3 and 5.
5. **An unsigned parameter or a missing price series:** new-formula cells become dashes with a reason; today's-rules cells still show. Task 2.

## File Structure

| File | Responsibility |
|---|---|
| `tools/src/combiner-data.ts` (modify) | Underhill Town's common level of appraisal |
| `site/src/scripts/merger-comparison.ts` | Pure: sources, runs, rows |
| `site/src/scripts/merger-comparison-form.ts` | Pure: boxes, link encode and decode |
| `site/src/scripts/merger-comparison-view.ts` | Pure: words and markup |
| `site/src/scripts/merger-comparison-tool.ts` | DOM glue only |
| `site/src/pages/model/merger-comparisons.astro` | Markup and generated data |
| `site/src/styles/merger-comparison.css` | This page only |

## Setup

Worktrees go under `/workspace/scratch/`. In each: `npm ci --no-audit --no-fund`, `export PATH=$HOME/.local/bin:/var/lib/pn/.local/bin:$PATH`, `npm run build:data`. Never symlink a whole `node_modules` from another worktree: `@vt-budget/*` would load that tree's engine. Take a baseline of `npm run typecheck` and `npx vitest run` before editing. Before Task 1, build the site once at `origin/main` and keep that `site/dist` for the comparisons in Tasks 1 and 6. If tests fail only with `Test timed out`, rerun those files with `--testTimeout=60000` and report both runs.

---

### Task 1: Underhill Town's common level of appraisal (PR A)

The Tax table's one "Underhill" row can only be Underhill Town: Underhill ID closed on 2015-07-01. The file already uses the row for the town's published rate, not for its common level of appraisal (CLA).

**Files:** Modify `tools/src/combiner-data.ts` (towns loop, near line 545, and the comments at 295-300 and 314-324). Tests listed below.

A trial run of this change on `e295e85` moved exactly two values in all of `site/src/generated` (the town's `cla` and `cla_source`) and exactly these eight tests.

- [ ] **Step 1: Change the expectations first**

| Test file | Old | New |
|---|---|---|
| `tools/src/combiner-data.test.ts:124` | "…leaves its CLA unmatched", `cla` null | renamed; `cla` is `0.95`, `cla_source` contains `row "Underhill"` |
| `tools/src/combiner-data.test.ts:738` | `cla: null, cla_source: null` | `cla: 0.8416`, same `published_homestead_rate: 1.313` |
| `site/src/scripts/combiner-published-rate.test.ts:105` | 201 towns | 202 |
| same file, `:137` and `:149` | 116 towns | 117 (title too) |
| `site/src/lib/rate-residuals.real.test.ts:76` | 201 | 202 |
| `site/src/scripts/state-parts.real.test.ts:260` | 165 picked towns | 166 (comment too) |
| `site/src/scripts/report/foundation-town-note.test.ts:363` | 210 | 211 (comment too) |
| `site/src/scripts/combiner-default-mode.test.ts`, "planCombiner for Group 13" | `planHash` | new hash, plus an `undoUnderhill` projection that sets the town's `cla` back to null and its `cla_source` to `no common level of appraisal on file`, and asserts the OLD hash returns. Apply it before `undoAoe` in the older-hash checks |

- [ ] **Step 2:** Run those files. Expected: the eight tests fail, each on the old value.
- [ ] **Step 3: Implement.** For `cla` and `cla_source`, use the row found today, else the row `taxRateRowName` finds. **Keep `label` as it is now** (`row?.town ?? e.name`), so the town still reads "Underhill Town". Do not add to `TAX_NAME_ALIASES`; that would change the label. Update the two comments that say the CLA is left unmatched on purpose.
- [ ] **Step 4:** `npm run build:data`, then compare `site/src/generated` with a build of `origin/main`, ignoring timestamps. Expected: only `combiner.json`, only `towns["town/underhill-town"].cla` and `.cla_source`.
- [ ] **Step 5:** Full `npx vitest run`, `npm run typecheck`, `npm run validate`, site build and check. If any test outside the table moves, stop and explain it before re-pinning. The town's rate today should be 1.3130, within 0.0005 of the published 1.313, so no new rate note may appear.
- [ ] **Step 6:** Compare `site/dist` with the kept base. Expected: only pages that embed `combiner.json` and `/changelog/` differ. List them in the PR body. In `docs/follow-ups.md` line 399, `197 of 208 town rows` changes; recount it by script and correct the sentence.
- [ ] **Step 7:** Commit: `fix(data): Underhill Town gets its common level of appraisal from the Tax table`. The PR title is public on `/changelog/`, so keep it plain and under 140 characters.

---

### Task 2: The rows (pure)

**Files:** Create `site/src/scripts/merger-comparison.ts`, `site/src/scripts/merger-comparison.test.ts`.

**Consumes** (all exist): `toMember`, `stateDensity`, `pooledAct84Start`, `isUsable`, `isListed`, `townDistricts`, `nameOf`, `plainText` (`combiner-view.ts`); `foundationForTowns`, `combinerFy2025`, `COMBINER_CARD_OPTIONS` (`combiner-foundation.ts`); `cardModel` (`foundation-card.ts`); `foundationOrNull`, `foundationSetOf`, `toParameterSet`, `RawParameterSet` (`foundation-params.ts`); `liveSets`, `homesteadBaseRate`, `propertyYield`, `publishedStatewideAverage` (`model-tool.ts`); `runCombiner` (`@vt-budget/model`).

**Produces:**

```ts
export interface MergerSources {
  data: CombinerData;
  parameters: ParameterSet;              // the year's set joined to the foundation set
  series: DeflatorRecord | null;
  spending: Readonly<Record<string, Readonly<Record<string, PrefillSpending>>>>;
  statewideAverage: number | null;
  baseRate: number | null;               // start of the State rate box
  yield: number | null;                  // start of the yield box
}
/** Null when the build has no parameter set for data.fiscal_year. */
export function mergerSources(raw: readonly RawParameterSet[], data: CombinerData, spending: MergerSources['spending'], series: DeflatorRecord | null): MergerSources | null;

export interface MergerBoxes { suFactor: number; groupFactor: number; statewideRate: number; supplementalYield: number }

export interface MergerRun {
  districts: string[];                   // usable members, as slugs
  single: boolean;                       // one district: always run at factor 1
  result: CombinerResult;
  foundation: CombinerFoundation;
}
export function runMerger(districts: readonly string[], factor: number, boxes: MergerBoxes, sources: MergerSources): MergerRun;

export interface RateCell { value: number | null; reason: string | null }   // reason set exactly when value is null
export interface RatePair { su: RateCell; group: RateCell; difference: number | null }   // group less su, unrounded
export interface MergerTownRow { town: string; su: string; today: RatePair; years: Readonly<Record<FoundationYear, RatePair>> }
export interface SuMerger { su: string; label: string; run: MergerRun; outside: string[] }   // outside: members not in the group

export type GroupComparison =
  | { kind: 'unknown_group' }
  | { kind: 'one_district'; number: number; name: string; district: string }
  | { kind: 'ready'; number: number; name: string; group: MergerRun; leftOut: string[]; sus: SuMerger[]; rows: MergerTownRow[] };
export function compareMergers(groupNumber: number, boxes: MergerBoxes, sources: MergerSources): GroupComparison;
```

Rules the types do not say:

- SUs come in the order their first member appears in the group. An SU's run takes **every** usable district in `data.sus[su].districts`. Rows follow SU order, then the group result's town order, and hold only the group's towns.
- `runMerger` builds members with `toMember(d, data, [], 'published')` and passes: the factor (1 when single); `pooledAct84Start(...).value`; `stateDensity(...)?.density ?? null`; `statewideAverage`; `pooled_inputs` all null; `town_districts: townDistricts(data)`. Do not go through `planCombiner`, which refuses one district.
- Today's-rules cells read `towns[].pooled.billedRate.value`. New-formula cells read that town's `foundation.years[y].billedRate.value`. Do not use `foundationTownRows`: its difference is inside one merger.
- When `cardModel(...).blocked` is not `'none'`, or there is no foundation build, every new-formula value is null.
- Reasons:
  - second district outside the merger: `A school district outside this merger also taxes this town, so its rate can’t be shown as one number.`
  - no CLA: `We have no common level of appraisal on file for this town.`
  - blocked card or no build: `The new formula’s numbers are not ready to show.`
  - otherwise: `plainText(notComputable, data)`

- [ ] **Step 1: Write the failing tests** on the real generated files, read with `readFileSync` (a JSON import fails typecheck). Skip with a message when they are missing, as `combiner-view.test.ts:618` does. Boxes start at `{ suFactor: 1, groupFactor: 1, statewideRate: 1, supplementalYield: 8596 }`.

Pins, derived 2026-12-30 with PR A's fix in place:

| Test | Expect |
|---|---|
| starting values | average 13497, baseRate 1, yield 8596 |
| all 18 groups | 248 rows; 244 with both of today's rates |
| today's rules, group against SU, to 4 decimals | 100 more, 141 less, 3 no change |
| 2034, group against SU | 150 of 244 the same to 4 decimals |
| group cell null, SU cell not | exactly Windham in Groups 3 and 5, Stannard in Groups 11 and 15, each with the first reason and a null difference |
| `outside` not empty for some SU | exactly Groups 2, 3, 4, 5, 7, 10, 11, 13, 15, 20 |
| Group 2, Greater Rutland County SU | `outside` is `['ud/wells-spring-69']` |
| Group 3 | `leftOut` is `['town/somerset']` |
| every SU single | Groups 1 and 18; Group 14 is `one_district`; group 6 is `unknown_group` |

Rates, `toBeCloseTo(x, 6)`:

| Town, boxes | SU today | Group today | SU 2030 | Group 2030 | SU 2034 | Group 2034 |
|---|---|---|---|---|---|---|
| Chittenden (Group 2), start | 1.713860 | 1.388797 | 1.654476 | 1.331569 | 1.293184 | 1.102657 |
| Chittenden, `suFactor` 0.95 | 1.628184 | 1.388797 | 1.523079 | 1.331569 | 1.144919 | 1.102657 |
| Chittenden, `groupFactor` 0.95 | 1.713860 | 1.309075 | 1.654476 | 1.267791 | 1.293184 | 1.102657 |
| Chittenden, rate 1.2, yield 9401 | 1.713860 | 1.388797 | 1.693200 | 1.375675 | 1.497401 | 1.323189 |
| Underhill Town (Group 13), start | 1.313301 | 1.321125 | 1.239690 | 1.278499 | 1.015162 | 1.015162 |
| Bristol (Group 1), start | 1.898360 | 1.822102 | 1.756656 | 1.737732 | 1.326073 | 1.326073 |
| Bristol, `suFactor` 0.95 | same as start in every cell, because its SU is one district | | | | | |

Also:

- `it('merged payments equal the members added up in 2034')`: for the 17 groups with two or more districts, the group's 2034 `payment` equals the sum of `runMerger([d], 1, …)` payments within $1.
- `it('a one-district SU matches that district’s rate today')`: within 0.0005 for every single SU, against `townRatesToday` where it has the town.
- `it('blocks only the new formula when the foundation set is missing')`: sources built without the foundation file give today's rates and null new-formula cells with the third reason.
- `it('reads the year from the data')`: `mergerSources` with `fiscal_year: 1999` is null.

- [ ] **Step 2:** `npx vitest run site/src/scripts/merger-comparison.test.ts`. Expected: FAIL, module not found.
- [ ] **Step 3:** Implement to the signatures and rules above.
- [ ] **Step 4:** Run again. Expected: PASS. If a pin differs, check the start values and that PR A's data is in before touching the pin.
- [ ] **Step 5:** `npm run typecheck`, then commit: `feat(merger): rows for the SU and group mergers`.

---

### Task 3: Boxes and link (pure)

**Files:** Create `site/src/scripts/merger-comparison-form.ts` and its test.

**Produces:**

```ts
export interface MergerForm { group: number | null; suFactor: string; groupFactor: string; year: FoundationYear; statewideRate: string; supplementalYield: string }
export type MergerBoxId = 'merger-su-factor' | 'merger-group-factor' | 'merger-rate' | 'merger-yield';
export function startForm(sources: MergerSources): MergerForm;              // factors '1', year 2034, rate and yield from sources
export function readBoxes(form: MergerForm): { ok: true; boxes: MergerBoxes } | { ok: false; problems: { box: MergerBoxId; text: string }[] };
export function encodeLink(baseUrl: string, form: MergerForm, start: MergerForm): string;
export function decodeLink(search: string, start: MergerForm, data: CombinerData): { form: MergerForm; notes: string[]; fields: number };
```

- Parameters, in this order: `group`, `su`, `all`, `year`, `rate`, `yield`. Write `group` when set and the others only when they differ from the start.
- All four boxes must be numbers above 0. Commas and a leading `$` are allowed. Problem text: `Type a number above 0 in the “<label>” box.`
- Labels: `Spending multiplier if each supervisory union merges`, `Spending multiplier if the whole group merges`, `State tax rate to assume`, `Yield for extra spending`.
- A bad link value takes the start value. Notes: `This link asked for a group we don’t have. Pick one from the list.` for the group; `Part of this link could not be read, so we used the starting numbers there.` once for anything else.

- [ ] **Step 1: Failing tests:** a round trip of every field; a start-value form with group 2 gives exactly `?group=2`; `group=6`, `group=abc` and `group=` each give `group: null` (the first two with the group note, the empty one with none); `su=-1`, `all=0`, `year=2040`, `yield=x` each give the start value and one note in total; `readBoxes` accepts `$8,596` and `0.95` and refuses `''`, `0`, `-1`, `abc`, naming the right box; unknown parameters are ignored without a note.
- [ ] **Step 2:** Run. Expected: FAIL.
- [ ] **Step 3:** Implement.
- [ ] **Step 4:** Run. Expected: PASS.
- [ ] **Step 5:** Commit: `feat(merger): boxes and link`.

---

### Task 4: Words and markup (pure)

**Files:** Create `site/src/scripts/merger-comparison-view.ts` and its test.

**Produces:**

```ts
export const MERGER_COPY: Readonly<Record<string, string>>;                          // every fixed sentence below
export function differenceText(difference: number | null): string;                     // '$0.3251 less' | '$0.0078 more' | 'no change' | '—'
export function mergerListMarkup(c: Extract<GroupComparison, { kind: 'ready' }>, data: CombinerData): string;
export function tablesMarkup(c: Extract<GroupComparison, { kind: 'ready' }>, year: FoundationYear, data: CombinerData): string;
export function filledInMarkup(c: Extract<GroupComparison, { kind: 'ready' }>, sources: MergerSources): string;
export function messageMarkup(c: Exclude<GroupComparison, { kind: 'ready' }>, data: CombinerData): string;
```

Copy, used word for word:

| Key | Text |
|---|---|
| `lede` | Pick a merger study group. See what each town’s home tax rate could be if the school districts in each supervisory union became one district, or if the whole group became one district. |
| `suGloss` | A supervisory union is a group of school districts that share one central office. |
| `notLaw` | reuse `NOT_LAW_NOTE` |
| `countMistake` | reuse `COUNT_MISTAKE_TEXT`, `COUNT_MISTAKE_LINK`, `COUNT_MISTAKE_PATH` |
| `factorHelp` | 1 means no change in spending. 0.95 means 5% less, and 1.05 means 5% more. Both boxes start at 1, so any change is one you chose. The Combine districts page calls this the spending factor. |
| `suFactorHelp` | This changes spending for every district in the supervisory union, even one outside this group. It does not change a supervisory union that is already one district. |
| `rateHelp` | The new formula has one State tax rate for homes. The State has not set it, so this is a what-if. You can change it. |
| `yieldHelp` | The yield is how many dollars a $1.00 tax rate raises for each student. It matters when a district spends more than the State pays. The State has not set one for the new formula, so this is a what-if. You can change it. |
| `whySame` | Under the new formula, the State’s payment is based on students. In our math, a merged district gets the same payment its districts would get apart. A town’s rate moves only when a district spends more than that payment. That is why many 2034 rates are the same in both columns. |
| `floorLine` (2031 to 2033 only) | These years leave out a floor in the law that could change the rates. |
| `alreadyOne` | Already one district, so this column shows it as it is. |
| `outside` | Not in this group: {names}. |
| `leftOut` | Left out: {names}. It has no school district budget of its own. |
| `oneDistrict` | {group} is one school district, so there is no merger to compare. |
| `notToday` | This page does not show today’s rates. You can see them on the Combine districts page. |

- **Two real `<table>`s,** captions `Under today’s rules` and `Under the new formula, {year}`. Each has columns Town, `If each supervisory union merged`, `If the whole group merged`, `Difference`, a `<tbody>` per SU with a `<th scope="rowgroup" colspan="4">` name row, and `<th scope="row">` town cells. Two tables, not one wide one, so they stack on a phone.
- A blank rate cell is `—` with its reason in a `<details>`, as `/combiner/` does. The difference is the group rate less the SU rate and keeps the same look up or down.
- `filledInMarkup` lists, for each merger: districts, students (`membership.longTermMembership`), weighted students (`membership.total`), spending for the data year and for FY2025, people per square mile, the Act 84 cut and which district it comes from; then the statewide average and each town's common level of appraisal, glossed as `how close the town’s listed property values are to what homes really sell for`. Name the source of each from the node or the data (`AOE_COUNT_SOURCE`, `SPENDING_SOURCE`, `cla_source`).
- Omissions reuse `omissionFacts(false)`.
- Escape every name with `esc` (`wizard/math-view.ts`).

- [ ] **Step 1: Failing tests:** `differenceText` for `-0.325063` → `$0.3251 less`, `0.007824` → `$0.0078 more`, `0.00004` → `no change`, null → `—`; Group 2 at 2034 has 24 town rows in each table and the text `$1.7139`, `$1.3888`, `$0.3251 less`; Wells Spring is named outside the group; Group 1 prints `alreadyOne` for all three SUs; Group 11 prints Stannard's reason; `floorLine` shows for 2031, 2032 and 2033 and not for 2030 or 2034. Over all 18 groups and 5 years the visible text has no `town/`, `ud/`, `su/`, `NaN`, `undefined` or `null`, and does not match `/saving|\bbest\b|\bbetter\b|\bworse\b|\brank|\bscor(e|ing)\b/i`.
- [ ] **Step 2:** Run. Expected: FAIL.
- [ ] **Step 3:** Implement.
- [ ] **Step 4:** Run. Expected: PASS.
- [ ] **Step 5:** Commit: `feat(merger): words and tables`.

---

### Task 5: The page

**Files:** Create `merger-comparison-tool.ts`, `merger-comparisons.astro`, `merger-comparison.css` (paths above) and `site/src/scripts/merger-comparison-page.test.ts`. Modify `site/src/layouts/Base.astro`, `site/src/lib/track.ts`, `docs/analytics.md`, `site/src/lib/suggest-edit.ts`, `scripts/a11y-check.mjs`, `site/src/pages/groupings/[number].astro`.

**Produces:** `initMergerComparison(raw, data, spending, series): void`.

- **Page.** Title `Merger Comparisons | Vermont School Budgets`; `<h1>Merger Comparisons</h1>`. Import generated JSON in the frontmatter and pass it on `window` as `CombinerWizardPage.astro` does, with `fy2025Slice` and `trimDeflator`; projections and school years are not needed. The picker's options are printed at build time from `combiner.json` groupings in number order, first option `Pick a group`.
- **Ids.** `merger-group`, the four box ids in Task 3, `merger-year`, `merger-message` (`role="status"`), `merger-list`, `merger-tables`, `merger-filled-in`, `merger-share`, `merger-share-status`, `merger-print`.
- **Order.** Lede and gloss; count-mistake line; group; multipliers; merger lists; tables, with the year picker above the second; the State rate and yield boxes; folds for why rates match, what we filled in and what this leaves out; Copy link and Print; the link to `/combiner/`.
- **Script.** Redraw on `input` and `change`. While a box is bad, hide the tables and list the problems in `merger-message`. Mark that box `aria-invalid`. Never rewrite a box while the reader types in it. Point the `/combiner/` link at the picked group: `?y=<year>&d=<slugs joined by commas>`.
- **Copy link.** Same clipboard and fallback behaviour as `combiner-tool.ts`. **Print** calls `window.print()`; print shows both tables, opens the folds and hides the controls.
- **Menu.** `['/model/merger-comparisons/', 'Merger Comparisons']` right after `['/combiner/', 'Combine districts']`.
- **Analytics.** Add `'merger_comparisons'` to `PageId`. Send `scenario_link_shared`, `shared_link_opened` (`field_count` from `decodeLink().fields`, `estimate_count: 0`) and `results_exported` `{ format: 'print' }`, each with the page id. No wizard, survey or field events. Update the page list in `docs/analytics.md` and widen the `print` description.
- **Group pages.** For numbers in `combiner.json` groupings only (not 6 or 16), add a `TrackerLink` to `/model/merger-comparisons/?group=N`: eyebrow `Merger comparison`, label `See what a merger could do to tax rates`, hint `Each supervisory union as one district, or the whole group.`
- **Edit link.** Map the path in `STATIC_PAGE_SOURCES`. **Accessibility.** Add the page to `PAGES`. The table is empty with no group in the address, so check that `a11y-check.mjs` can open `/model/merger-comparisons/?group=2`; if not, make it accept a query string.

- [ ] **Step 1: Failing tests** in `merger-comparison-page.test.ts`: the source has every id above once and a `<label for>` for each box; the menu entry follows Combine districts; the 18 group numbers get the link and 6 and 16 do not (test the condition as a small exported function); the script file imports no engine function directly (it calls `compareMergers`). With `site/dist` built (`skipIf` not): the built page has 18 options plus the first; `gluedWords` finds nothing; group page 2 links with `?group=2`; group page 6 has no such link.
- [ ] **Step 2:** Run. Expected: FAIL.
- [ ] **Step 3:** Implement. Keep every decision in Tasks 2 to 4's modules; the script only reads, calls and draws.
- [ ] **Step 4:** `cd site && npm run build && npm run check && npm run check:seo`, then the test file, `track.test.ts`, `track-guardrail.test.ts`, `suggest-edit.test.ts` and `nav.test.ts`. Expected: PASS.
- [ ] **Step 5:** Commit: `feat(merger): the Merger Comparisons page`.

---

### Task 6: Prove it, and write it down

- [ ] **Step 1: Full checks** on the final tree: `npm run validate`, `npm run typecheck`, site build, `npm run check`, `npx vitest run`, and `npm run a11y` (it needs Chromium and axe-core; see the header of `scripts/a11y-check.mjs`). Expected: no failures, no new accessibility violations.
- [ ] **Step 2: Built-page comparison** with the base `site/dist`. Expected: one page added; every page differs by the menu entry; 18 group pages also by the link; pages that embed `combiner.json` also by Underhill Town; nothing else. Strip those before comparing, and report the counts.
- [ ] **Step 3: Real browser,** at 1280 and 390 px wide. Serve `site/dist` on a free port and confirm it is your build.
  - Groups 2, 3, 13, 14 and 18; Group 11 for Stannard's reason.
  - `suFactor` 0.95 on Group 2 changes Chittenden to $1.6282 and leaves the group column alone; on Group 1 it changes nothing.
  - Clear the yield box, then refill it. Try each year. Copy a link and open it. Open `?group=6&su=-1`.
  - Print preview. No sideways scroll at 390 px. Tab through every control.
  - Compare Group 2's merged rates with `/combiner/` for the same eight districts.
- [ ] **Step 4: Docs.** Add a "From the Merger Comparisons page" section to `docs/follow-ups.md`: no rate-today or district-alone column, so the State contract's "existing vs. proposed" comparison is still open; CSV and Excel later; re-check the pins when AOE's corrected FY2026 counts arrive. Update the spec's status line to built.
- [ ] **Step 5: One whole-branch review** by a fresh reviewer against the spec and Review Focus. Fix what it finds and rerun Step 1.
- [ ] **Step 6:** Commit: `docs(merger): follow-ups and status`. Report to the owner. Do not push.
