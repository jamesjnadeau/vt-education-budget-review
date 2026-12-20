# Rate residual notes derived at build time: implementation plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Status: plan only.** Nothing here is built. The owner answered the spec's eleven questions on 2026-12-20, all as recommended (spec, "Owner decisions (2026-12-20)"); no question is open.

**Goal:** The FY2026 `/my/` notes about "this site's math" show only for towns whose engine rate today differs from the Tax Department's published homestead rate by more than 0.0005, with both numbers and a hand-kept cause, and `/combiner/` says the same thing for the same towns.

**Architecture:** One PR. The combiner's "rate today" loop, now inside `combiner-published-rate.test.ts`, moves into a pure function (`townRatesToday`). A rewritten `site/src/lib/rate-residuals.ts` compares its output with the Tax table rate in `combiner.json` (switched from AOE's copy), keeps a small cause table keyed by town, and builds the note text. The `/my/` town page shows the note, the district page a pointer line, and the combiner's `publishedRateNote` appends the same cause sentence.

**Tech Stack:** TypeScript, Vitest (node environment), Astro.

**Spec:** `docs/superpowers/specs/2026-12-20-rate-residual-notes-design.md` (approved 2026-12-20; read its "Refinements made when planning").

**Branch / worktree:** `site/rate-residual-notes` from `origin/main`, its own worktree, per-entry `node_modules` (see the `2026-12-19-combiner-rate-today.md` plan's Global Constraints for the recipe). Then `npm run build:data` before any vitest run.

## Gates (read first)

1. **Start only after the stopgap PR has merged** (branch `site/residual-notes-stopgap`, spec Q2). Then `site/src/lib/rate-residuals.ts` has five keys (`town/buels-gore`, `town/norwich`, `town/hartford`, `town/canaan`, `ud/mountain-views`), and `rate-residuals.test.ts` has the stopgap's tests (named in Task 3). Re-read both as merged. If the stopgap has not merged, stop and say so.
2. **#175** (`/model/` matches the State; engine rounding in `model/src/tax.ts`: CLA ÷ SA and the equalized rate to 4 places, the threshold to whole dollars). Either order works; this plan's notes are computed at build time, so they follow #175 without edits. The real-data pins below are written to hold on both sides of #175 (checked: see "Pins"). **Whichever of the two merges second** merges `origin/main`, re-runs `npm run build:data` and the three real-data tests (`combiner-published-rate.test.ts`, `rate-residuals.real.test.ts`, `rate-residual-pages.test.ts`), and, if a pin moved, re-derives it from a printed run and says why in the commit. Re-check the 10-town list and the cause table then; do not lower `PUBLISHED_RATE_GAP` (Burlington and South Burlington stay 0.0001 off under #175).

## Pins and where they came from

Throwaway probes (not in the repo) ran the loop of `site/src/scripts/combiner-published-rate.test.ts` on `origin/main` `7464d50` after `npm run build:data`, and again on #175's rounding commits (`d55ee71`, re-pins up to `06a07f9`, branch `feat/model-matches-state`, not yet pushed) with the same generated JSON. To settle a disputed pin, run the same loop (it is `townRatesToday` once Task 2 lands) and print the gaps.

| Quantity | On `7464d50` | With #175's rounding |
|---|---|---|
| Pools (18 study groups + 52 unions) / runnable | 70 / 41 | 70 / 41 |
| Towns with a rate today | 201 | 201 |
| Towns in more than one runnable pool / pools that disagree on a town's rate | 116 / 0 | 116 / 0 |
| Towns more than 0.0005 from the Tax table | 10 (below) | the same 10 |
| Rounding gaps (≤ 0.0002) / exact | 78 / 113 | 2 (Burlington, South Burlington, −0.0001) / 189 |
| Largest gap not flagged / smallest flagged | 0.00017 / 0.0089 | 0.00011 / 0.0090 |
| Engine pass time | about 160 ms | about 160 ms |

The 10 towns. "Published" is the Tax table's FY2026 homestead rate (`warehouse/tax-rates/fy2026.yaml`; what `/my/` shows). "Gap" is this site's billed rate today minus published. All 10 are positive: this site's rate is higher.

| Town (slug) | Cause | Published | Gap, `7464d50` | Gap, #175 |
|---|---|---:|---:|---:|
| Barnard (`town/barnard`) | exclusion (Mountain Views) | 1.5399 | 0.0587 | 0.0587 |
| Bridgewater (`town/bridgewater`) | exclusion (Mountain Views) | 1.4148 | 0.0539 | 0.0540 |
| Buels Gore (`town/buels-gore`) | gore | 0.7146 | 0.5977 | 0.5976 |
| Canaan (`town/canaan`) | exclusion | 1.6809 | 0.0245 | 0.0244 |
| Hartford (`town/hartford`) | exclusion | 1.2590 | 0.0089 | 0.0090 |
| Killington (`town/killington`) | exclusion (Mountain Views) | 3.3006 | 0.1258 | 0.1260 |
| Plymouth (`town/plymouth`) | exclusion (Mountain Views) | 3.1044 | 0.1184 | 0.1185 |
| Pomfret (`town/pomfret`) | exclusion (Mountain Views) | 1.6511 | 0.0630 | 0.0630 |
| Reading (`town/reading`) | exclusion (Mountain Views) | 1.5494 | 0.0592 | 0.0592 |
| Woodstock (`town/woodstock`) | exclusion (Mountain Views) | 2.6670 | 0.1019 | 0.1018 |

Tests pin each gap with `toBeCloseTo(gap7464d50, 3)` (|difference| < 0.0005): it holds on both sides of #175 (the largest move is 0.0002). They never pin this site's rate itself to 4 places on real data; the wording tests use fixtures.

Other pins:
- **Q9 switch** (Task 1): reading the Tax table with the journey-years name rule, `combiner.json`'s `published_homestead_rate` equals `journey-years.json`'s FY2026 `homestead_rate` for all 260 combiner towns (259 numbers, `town/orford-nh` null in both). Against today's AOE copy, 16 towns move: 15 by −0.0001 (Arlington 1.6222→1.6221, Braintree, Bridgewater 1.4149→1.4148, Brookfield, Groton, Killington 3.3008→3.3006, Middletown Springs, Plymouth 3.1045→3.1044, Pomfret 1.6512→1.6511, Randolph, Reading 1.5495→1.5494, Ryegate, Wells, Wells River, Woodstock 2.6671→2.667) and `town/north-bennington` null→1.4691. Underhill Town stays 1.1423. The 10 flagged towns are the same against either source.
- **/my/ FY2026** (`buildJourney(…, 2026)`): 259 town pages, 53 district pages. After the stopgap, 11 town pages (the 10 plus Norwich) and 1 district page (`mountain-views`) show a note. After this plan: the 10 town pages, and the `mountain-views` district page shows the pointer for 7 of its 7 towns. All 10 town pages have a rate (`showsTownRateNotes` true).
- No rate today (so no note): Norwich, Rockingham, Stannard, Cambridge, North Bennington, Brighton, Windham, Hardwick.

## Global Constraints

- Public text follows AGENT.md (5th-grade). The note copy is fixed by the spec (Q10) and pinned below; use the curly apostrophe (’) in every public sentence (spec refinement 4).
- No score, rank, verdict or "savings". The note calls the State's rate "the State’s rate" and ours "this site’s math"; it never calls either one right.
- `PUBLISHED_RATE_GAP` stays 0.0005 and is the one constant both pages use (Q6).
- Notes only for `combiner.json`'s `fiscal_year` (Q11). No other `/my/` year changes.
- A gap with no cause fails a test; the page then shows no note for it, never a "we don't know why" line (Q7).
- Norwich gets no note (Q4); `docs/act-127-transition.md` is not edited.
- The engine (`model/`) and the CLA join in `tools/src/combiner-data.ts` do not change. `combiner:coverage` stays as on `main`.
- A test that pins today's data changes only in the task that moves it; its commit message gives the old and new value and the reason.

## Review Focus

1. **A town in several pools.** 116 of the 201 towns are in more than one runnable pool. `townRatesToday` must give one rate per town and throw, naming the town, if two pools disagree (today none do). Pinned in Task 2.
2. **A gap whose direction contradicts its cause** (an exclusion where this site's rate is lower). The cause test fails rather than shipping a reason that cannot explain the gap. Pinned in Task 3.
3. **A town page in another year** (FY2025, FY2027) of a flagged town: no note. Pinned in Task 3 (`rateResidualsForYear` gives nothing for 2025 and 2027).
4. **A combiner row whose boxes the visitor changed.** The note still follows the row on screen; the cause sentence is added only for a town in the cause table, and a town outside it gets today's note unchanged. Pinned in Task 4.
5. **Underhill Town and North Bennington on `/combiner/`** after the source switch: Underhill keeps $1.1423 (no blank), North Bennington gains $1.4691; neither has a rate today, so neither gets a note. Pinned in Task 1.

## Files

- Modify `tools/src/combiner-data.ts` (published rate from the Tax row; export `taxKey`, `TAX_RATE_EXTRA_NAMES`, `taxRateRowName`), `tools/src/journey-years.ts` (use them; drop its local `key` and `EXTRA_NAMES`), `tools/src/combiner-data.test.ts`.
- Create `site/src/scripts/combiner-rates-today.ts`; modify `site/src/scripts/combiner-published-rate.test.ts`.
- Rewrite `site/src/lib/rate-residuals.ts` and `site/src/lib/rate-residuals.test.ts`; create `site/src/lib/rate-residuals.real.test.ts`.
- Modify `site/src/scripts/combiner-view.ts` (`PUBLISHED_RATE_GAP` re-export, `publishedRateNote`).
- Modify `site/src/lib/journey-data.ts` (`rateResidualsFor`), `site/src/pages/my/[year]/town/[slug].astro`, `site/src/pages/my/[year]/district/[slug].astro`, `site/src/components/ResidualNote.astro`; create `site/src/lib/rate-residual-pages.test.ts`.
- Modify `docs/follow-ups.md` (close the row).

---

### Task 1: the combiner's published rate comes from the Tax table (Q9)

**Interfaces:**
- Produces, in `tools/src/combiner-data.ts`: `export function taxKey(name: string): string` (apostrophes removed, then `normalizeTown`; moved from `journey-years.ts`'s `key`); `export const TAX_RATE_EXTRA_NAMES: Record<string, string[]>` (moved from `journey-years.ts`'s `EXTRA_NAMES`, with its comment: `'underhill town': ['underhill']`, `'warrens grant': ['warrens gore']`); `export function taxRateRowName(own: string, has: (name: string) => boolean): string | undefined` = first of `[TAX_NAME_ALIASES[own] ?? own, ...(TAX_RATE_EXTRA_NAMES[own] ?? [])]` that `has`.
- `CombinerTown.published_homestead_rate` = the Tax row's `homestead_rate` found by `taxRateRowName(taxKey(e.name), …)` over a map keyed by `taxKey(row.town)`. `label`, `cla` and `cla_source` keep today's join (`TAX_NAME_ALIASES` only), so Underhill Town still has no CLA and no rate today. `edspendTowns`' `homestead_rate` is no longer read (`union_districts` still is).

- [ ] **Step 1: Write the failing tests** in `tools/src/combiner-data.test.ts`:
  - `it('takes the published homestead rate from the Tax table row, not EdSpend')`: fixture with Tax `{ town: 'AA', cla: 0.9, homestead_rate: 1.5 }` and EdSpend `homestead_rate: 1.6` for `town/aa` → `1.5`.
  - `it('finds Underhill Town’s rate under the one "Underhill" row and leaves its CLA unmatched')`: registry town "Underhill Town", Tax row `{ town: 'Underhill', cla: 0.95, homestead_rate: 1.1423 }` → rate 1.1423, `cla` null, `cla_source` null.
  - `it('gives a null rate when no Tax row matches, even if EdSpend has one')`.
  - The existing `matches CLA by normalised name and gives null when there is none` stays as is; `journey-years.test.ts` stays as is (in particular `matches a name printed with an apostrophe, and the one Underhill row`).
- [ ] **Step 2: Run** `npx vitest run tools/src/combiner-data.test.ts tools/src/journey-years.test.ts`. Expected: the three new tests FAIL; the rest PASS.
- [ ] **Step 3: Implement** as in Interfaces; `journey-years.ts` imports `taxKey` and `taxRateRowName` instead of its own copies.
- [ ] **Step 4: Run** the same command (PASS), then `npm run build:data`. Check by script (python over the JSON) that `combiner.json`'s `published_homestead_rate` equals `journey-years.json`'s FY2026 `homestead_rate` for 260 of 260 towns, and that exactly the 16 towns under "Pins" moved against `main`'s `combiner.json`. Record both counts in the commit body.
- [ ] **Step 5: Run** `npx vitest run site/src/scripts tools/src`. Expected: PASS. A real-data test that reads one of the 16 towns' published rate may move by 0.0001; re-derive and say so in the commit. None was found when planning (no test names these rates).
- [ ] **Step 6: Commit** `feat(combiner-data): the published homestead rate comes from the Tax Department table, with the name rule /my/ uses`.

### Task 2: `townRatesToday`, shared by the test and the pages

**Interfaces:**
- Produces, in `site/src/scripts/combiner-rates-today.ts`: `export interface TownRateToday { readonly district: string; readonly billed: number }` and `export function townRatesToday(data: CombinerData, sets: readonly RawParameterSet[]): ReadonlyMap<string, TownRateToday>`. Body: the loop now in `combiner-published-rate.test.ts:53-90` (the live set for `data.fiscal_year`, `nextStatewideAverage(publishedStatewideAverage(set), '', null)!.field`, every grouping and union pool, `planCombiner` with the boxes the page fills, `runCombiner`, keep rows with `today.billedRate.value` not null). When a town is already in the map with a different `billed` or `district`, throw `townRatesToday: ${town} gets ${a} in one pool and ${b} in another`. Returns an empty map when no live set has `data.fiscal_year`.

- [ ] **Step 1: Write the failing tests.** Rewrite the real-data `describe` in `combiner-published-rate.test.ts` to call `townRatesToday(data, sets)` and `publishedRateNote({ town, today: { billedRate: { value: billed } } }, data)`; keep its pins: `today.size` 201; marked districts `['town/buels-gore', 'town/canaan', 'town/hartford', 'ud/mountain-views']`; the 10 names; Norwich absent. Add `it('gives each town one rate today, though 116 towns are in more than one pool')` (count the towns that appear in more than one runnable pool with a small loop over `planCombiner`'s ready members, expect 116, and expect `townRatesToday` not to throw). Add `it('gives nothing when the parameter files have no live set for the year')` (`{ ...data, fiscal_year: 1999 }` → size 0).
- [ ] **Step 2: Run** `npx vitest run site/src/scripts/combiner-published-rate.test.ts`. Expected: FAIL (module missing).
- [ ] **Step 3: Implement** the module; remove the copied loop from the test.
- [ ] **Step 4: Run.** Expected: PASS. The 10 names now come from the Tax table rate (Task 1); they are the same 10.
- [ ] **Step 5: Commit** `refactor(combiner): townRatesToday, the rate-today pass the published-rate test ran, as a module`.

### Task 3: causes, gaps and the note text

**Interfaces:**
- Produces, in `site/src/lib/rate-residuals.ts` (rewritten; imports only types from `site/src/scripts/`, plus `formatValue` from `@vt-budget/model`):
  - `export const PUBLISHED_RATE_GAP = 0.0005;` (moved here from `combiner-view.ts`, comment kept) and `export function differsFromPublished(mine: number, published: number): boolean` (`Math.abs(mine - published) > PUBLISHED_RATE_GAP + 1e-9`).
  - `export type ResidualCause = { readonly kind: 'exclusion'; readonly finding: 'TAX-3' } | { readonly kind: 'gore'; readonly finding: 'TAX-13' } | { readonly kind: 'modified_union'; readonly finding: 'TAX-5'; readonly district: string }`.
  - `export const RESIDUAL_CAUSES: Readonly<Record<string, ResidualCause>>`: exactly the 10 town slugs in the "Pins" table (9 `exclusion`, `town/buels-gore` `gore`); a comment per group cites `docs/law-and-aoe-audit/tax-findings.md` and says `exclusion` is a reading (amounts not on file).
  - `export function causePredictsStateLower(cause: ResidualCause): boolean` (`exclusion`, `gore` → true; `modified_union` → false, either direction).
  - `export function causeSentence(name: string, cause: ResidualCause): string`.
  - `export interface RateResidual { readonly town: string; readonly name: string; readonly published: number; readonly ours: number; readonly cause: ResidualCause | null }`.
  - `export function rateResiduals(today: ReadonlyMap<string, TownRateToday>, data: Pick<CombinerData, 'towns'>, nameOf: (slug: string) => string): RateResidual[]` (published = `data.towns[town].published_homestead_rate`; keeps `differsFromPublished`; sorted by slug).
  - `export function residualNoteText(r: RateResidual): string | null` (null when `cause` is null).
  - `export function districtPointerText(count: number): string | null` (null for 0).
  - `export function rateResidualsForYear(year: number, data: CombinerData, sets: readonly RawParameterSet[]): ReadonlyMap<string, RateResidual>` (empty unless `year === data.fiscal_year`; else keyed by town slug, from `townRatesToday` and `rateResiduals` with `(s) => nameOf(s, data)`).
  - `RATE_RESIDUALS`, `residualFor` and `RESIDUAL_YEAR` are removed.

Copy (exact; `{P}` and `{O}` are `formatValue(x, 'rate_per_100')`, e.g. `$1.2590`; "higher" when `ours > published`, else "lower"):
- Note: `The State’s rate for {name} is {P}. This site’s math gets {O}, which is {higher|lower}. {cause sentence}`
- `exclusion`: `The State may leave some costs, like paying back a loan for a school building, out of the extra charge for high spending. We don’t have those amounts yet, so this site’s math still counts them.`
- `gore`: `{name} is an unorganized gore, a place with no town government. State law (16 V.S.A. § 4031) sets one part of its school tax math, the spending adjustment, at one. This site’s math does not have that rule yet.`
- `modified_union`: `{name} is in {district}, a modified union school district. The State charges one rate to all the towns in it. This site’s math works out each town on its own.`
- Pointer, 1: `The State’s rate for 1 town in this district is not what this site’s math gets. Its page says why.`; n > 1: `The State’s rate for {n} towns in this district is not what this site’s math gets. Each town’s page says why.`

- [ ] **Step 1: Write the failing unit tests** in `site/src/lib/rate-residuals.test.ts` (replacing the stopgap's file; fixtures only):
  - `it('says the State’s rate, this site’s rate and which is higher, then the cause')`: `{ town: 'town/x', name: 'Hartford', published: 1.259, ours: 1.2679, cause: exclusion }` → `The State’s rate for Hartford is $1.2590. This site’s math gets $1.2679, which is higher. The State may leave …still counts them.` (full string).
  - `it('says lower when this site’s rate is lower')` (modified union fixture, `ours` 1.5, `published` 1.6, district "Lamoille North").
  - `it('gives the gore sentence with the law’s section')` (full string for "Buels Gore").
  - `it('gives no note for a gap with no cause')` → `residualNoteText` null.
  - `it('says 1 town and its page, or n towns and each town’s page')` (counts 1 and 7; 0 → null).
  - `it('flags a gap above 0.0005 and not one at 0.0005 or 0.0001')`: `differsFromPublished(1.5005, 1.5)` false, `(1.4999, 1.5)` false, `(1.5006, 1.5)` true, `(1.4994, 1.5)` true.
  - `it('uses curly apostrophes and no semicolons in every sentence')` over every cause kind, the pointer and a note.
  - `it('keys every cause by a town in the registry')` (kept from the old test: each key starts `town/` and is in `registry/entities/town.json`).
  - `it('has no district key, and none of the six join-error districts')` (no key starts `ud/`).
- [ ] **Step 2: Write the failing real-data tests** in `site/src/lib/rate-residuals.real.test.ts` (`describe.skipIf` without `site/src/generated/combiner.json`; read `combiner.json` and `parameters.json`):
  - `it('flags exactly the 10 towns in the plan, each with its published rate and gap')`: slugs as in "Pins"; `published` `toBe` the table's value; `ours - published` `toBeCloseTo(gap7464d50, 3)`.
  - `it('has a cause for every flagged town and a flagged town for every cause')` (Q7; a stale cause fails).
  - `it('has every gap on the side its cause predicts')` (all 10: `ours > published`).
  - `it('gives no note to Norwich or to the join-error towns')`: Norwich, Rockingham, Stannard, Cambridge, North Bennington, Brighton, Windham, Hardwick absent.
  - `it('compares with the rate /my/ shows')`: for each of the 201 towns with a rate today, `combiner.towns[t].published_homestead_rate` equals `journey-years.json`'s FY2026 `homestead_rate`.
  - `it('gives notes only for the combiner’s year')`: `rateResidualsForYear(2025 | 2027, …)` size 0; `(2026, …)` size 10.
- [ ] **Step 3: Run** `npx vitest run site/src/lib/rate-residuals.test.ts site/src/lib/rate-residuals.real.test.ts`. Expected: FAIL.
- [ ] **Step 4: Implement.** The stopgap's tests it replaces, one for one: `has exactly the five real residuals…` → the 10-town real-data test; `has none of the six district keys…` → `has no district key…`; `is still described by the town-level table in docs/act-127-transition.md` → dropped (the notes no longer copy the doc; Q4 keeps Norwich there); `has plain reasons without semicolons` and `is one sentence each` → the curly/semicolon test; `says what lower or higher is compared to…` → the two direction tests; the `reworded notes` block (Canaan $258, Mountain Views $687, Buels Gore § 4031, Norwich and Hartford unchanged) → the cause sentence tests (the per-pupil figures leave the public text; they stay in the audit); `residualFor` tests → the Norwich/no-note test. List this mapping in the commit body.
- [ ] **Step 5: Run.** Expected: PASS. `npm run typecheck` fails only where the pages still import `residualFor` (fixed in Task 5); if you commit before Task 5, keep the old exports until then and remove them in Task 5.
- [ ] **Step 6: Commit** `feat(site): derive the rate notes from this site's math and the Tax table; keep only the causes by hand`.

### Task 4: the combiner's note adds the cause (Q8)

**Interfaces:**
- Consumes: `PUBLISHED_RATE_GAP`, `differsFromPublished`, `RESIDUAL_CAUSES`, `causeSentence` (Task 3).
- `combiner-view.ts`: `export { PUBLISHED_RATE_GAP } from '../lib/rate-residuals.ts';` (its local constant goes). `publishedRateNote` uses `differsFromPublished`; when `RESIDUAL_CAUSES[row.town]` exists it appends `' ' + causeSentence(nameOf(row.town, data), cause)` after `The rate if combined uses this page’s math too.`

- [ ] **Step 1: Write the failing tests** in `combiner-published-rate.test.ts`:
  - The existing `says nothing when the rates agree to rounding…` and `names the town and both rates, in plain words, when they differ` stay word for word (the fixture town has no cause).
  - `it('adds the cause sentence for a town in the cause table')`: a copy of `FIXTURE_DATA` with a `town/hartford` entry (label "Hartford", published 1.259), today 1.2679 → the existing three sentences, then the `exclusion` sentence.
  - `it('leaves a town outside the cause table as it was, whatever the boxes')` (Review Focus 4): fixture town, today published + 0.1 → no cause sentence.
  - Real data: `it('ends each of the 10 marked rows with its town’s cause')`.
- [ ] **Step 2: Run** `npx vitest run site/src/scripts/combiner-published-rate.test.ts site/src/scripts/combiner-copy.test.ts`. Expected: the new tests FAIL; `combiner-copy.test.ts` PASS (the lines it pins at `:67-68` do not change).
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** `npx vitest run site/src/scripts`. Expected: PASS.
- [ ] **Step 5: Commit** `feat(combiner): the published-rate note gives the same cause as /my/`.

### Task 5: the `/my/` pages

**Interfaces:**
- Consumes: `rateResidualsForYear`, `residualNoteText`, `districtPointerText` (Task 3).
- `site/src/lib/journey-data.ts`: `export function rateResidualsFor(year: number): ReadonlyMap<string, RateResidual>` = `rateResidualsForYear(year, generated('combiner'), generated('parameters'))`, memoised per year like `journeyFor`.
- Town page: `const residual = rateResidualsFor(year).get(`town/${page.slug}`); const note = residual ? residualNoteText(residual) : null;` and `{note && <ResidualNote reason={note} />}` in the same place (still inside `showsTownRateNotes(page.rate)`).
- District page: `const pointer = districtPointerText(page.members.filter((m) => rateResidualsFor(year).has(`town/${m.town}`)).length);` and `{pointer && <ResidualNote reason={pointer} />}` where the note was.
- `ResidualNote.astro`: fixed sentence `The State’s published rate is shown.` (curly); its comment no longer says "eleven districts".

- [ ] **Step 1: Write the failing tests** in `site/src/lib/rate-residual-pages.test.ts`:
  - Page source (read the two `.astro` files as text): neither contains `residualFor` or `RESIDUAL_YEAR`; the town page contains `rateResidualsFor(year)` and `residualNoteText(`; the district page contains `districtPointerText(`; `ResidualNote.astro` contains `The State’s published rate is shown.`
  - Real data (skip without generated JSON; `buildJourney` over the generated files as `journey-data.ts` does, with `rateResidualsForYear` and fs-read JSON): `it('shows a note on exactly 10 FY2026 town pages')` (the 10 slugs; Norwich none); `it('shows the pointer on 1 FY2026 district page: Mountain Views, 7 towns')` (`The State’s rate for 7 towns in this district…`); `it('shows no note on any FY2025 or FY2027 page')`; `it('starts Barnard’s note with its published rate')` (`The State’s rate for Barnard is $1.5399. This site’s math gets $`; the rest moves with #175, so pin only the start and the cause).
- [ ] **Step 2: Run** `npx vitest run site/src/lib/rate-residual-pages.test.ts`. Expected: FAIL.
- [ ] **Step 3: Implement**; delete the old exports if Task 3 kept them.
- [ ] **Step 4: Run** `npx vitest run site/src` and `npm run typecheck`. Expected: PASS, clean.
- [ ] **Step 5: Commit** `feat(my): town notes derived from this site's math, and a pointer on the district page`.

### Task 6: checks, built-site comparison, follow-ups and PR

- [ ] **Checks** from the worktree root: `npm run build:data`, `npm run typecheck`, `npx vitest run`, `npm run validate`, `cd site && npm run build && npm run check`. Record vitest file and test counts beside `main`'s.
- [ ] **Built-site comparison.** Build `origin/main` in a detached worktree the same way; `diff -rq` the two `site/dist`; re-diff changed files with ISO timestamps stripped by `sed -E 's/[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9:.]+Z//g'`; compare `/model/` pages with the embedded `combinerData` string replaced by `""`. Never print a raw dist diff.

| May differ | Must not differ |
|---|---|
| `/my/2026/town/{barnard,bridgewater,buels-gore,canaan,hartford,killington,plymouth,pomfret,reading,woodstock}/` (note text); `/my/2026/town/norwich/` (note gone); `/my/2026/district/mountain-views/` (note → pointer) | every other `/my/` page, in every year |
| `/combiner/`, `/combiner/report/` (embedded `combiner.json`: 16 published rates) | `/su/*`, `/groupings/*`, `/town/*`, `/small-sparse/`, `/ltwadm-error/`, `/changelog/` |
| `/model/*` only in `combinerData` | `/model/*` outside `combinerData` |

  Also: `site/src/generated/*.json` byte-identical to `main` except `combiner.json` (the 16 rates) and timestamps.
- [ ] **Browser walk** (`astro preview`): `/my/2026/town/hartford/` shows "The State’s rate for Hartford is $1.2590. This site’s math gets $1.26…, which is higher." and the exclusion sentence; `/my/2026/town/norwich/` has no note; `/my/2026/district/mountain-views/` shows the 7-town pointer; `/my/2025/town/hartford/` has no note. `/combiner/`, pick Mountain Views' pool: Woodstock's "Why" fold gives both rates ($2.6670 published) and the exclusion sentence; Underhill Town's math fold still says the State published $1.1423.
- [ ] **Follow-ups:** mark the row "the site tells readers that the State's rate…" (section "From the audit's sources and docs fixes") done in this PR; add a row: #175's allow-list (`state-parts.real.test.ts`) could read `RESIDUAL_CAUSES` for Hartford, Canaan and Buels Gore (spec, "Interaction with #175").
- [ ] **PR** (ready, not draft, once the checks pass and the walk is done). Title (no `/changelog/` entry: the PR touches no `warehouse/`, `intake/`, `model/` or `registry/` file): `Rate notes on /my/ come from this site's math and the Tax table, with both numbers and the reason`. Body: the 10 towns with gaps, the 16 moved combiner rates, the dist table above, test counts, and whether #175 has merged (Gate 2).

---

## Self-review notes

- **Spec coverage:** Derive → Tasks 2, 3. Causes by hand, keyed by town → Task 3. Town level only, district pointer (Q5) → Task 5. Unknown cause fails (Q7) → Task 3. Wording (Q3, Q10) → Task 3. One story: shared tolerance (Q6), cause on the combiner (Q8) → Tasks 3, 4; Tax table for both (Q9) → Task 1. Year (Q11) → Tasks 3, 5. Norwich (Q4) → Tasks 3, 5. #175 → Gate 2. Spec tests 1-6 → Task 3 (1-3, 5, 6), Tasks 3 and 5 (4). Risks: build time → measured (about 160 ms); coupling → the real-data pins.
- **Not verified:** the built HTML (pages were counted from `buildJourney` and the pages' expressions, not rendered); #175's effect was run from its local unpushed commits, not a merged branch; the exact text of the stopgap's merged tests (read from its local commit `41ff025`, which may change before it merges); `formatValue`'s output for a rate was taken from the existing `publishedRateNote` test (`$` plus 4 places).
