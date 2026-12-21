# /model/ and the foundation page start the density box from AOE's sparsity data (Q45): implementation plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Status: plan only (draft).** Nothing here is built. The owner questions at the end are open; every task below follows the recommended answer, and the tasks that a different answer would change are named in each question.

**Goal:** On `/model/` (Funding & Taxes) and `/model/foundation/` (Foundation Formula Best Guess), a district load starts the "Persons per square mile in the district" box from the State's figure for that fiscal year (AOE's population over land plus water area, the way `/combiner/` does since #169), instead of the Census 2020 count over land area, and the foundation report names that source.

**Architecture:** Two PRs. P1 (data) adds one pure helper to `model/src/population-density.ts` and, at build time, gives every district in `combiner.json` its State density for each fiscal year the page offers (FY2025-FY2027 from AOE's 2025 sparsity file at the July 1 estimate for fiscal year − 3; FY2028 from AOE's own district figure in the preliminary FY2028 calculator), plus one source entry per year. No page reads it yet. P2 (site) makes the density plan take the fiscal year, reads the new figures, rewrites the box note and the foundation report's source line, keeps old FY2026 district links opening the way the sharer saw them, and adds one note where the box's band and the State's own sparsity amount disagree (Oxbow).

**Tech Stack:** TypeScript (tools, model, site), Vitest, Astro, YAML warehouse.

**Spec:** none. The plan argues from the owner's ruling Q45 (plan `docs/superpowers/plans/2026-12-19-combiner-rate-today.md`, "Owner decisions (2026-12-19)": `/model/` and the foundation page move to the AOE file in a separate, later plan), Q43 in the same plan (land + water for the sparsity weight's density only; `/small-sparse/` stays on land), its finding (a) (fiscal year − 3), the `docs/follow-ups.md` rows "`/model/` and the foundation page still start from the Census 2020 count over land area" and "Checked against #174" (villages), and `docs/superpowers/specs/2026-12-20-model-matches-state-design.md` (merged as #184/#185/#188/#189: a loaded FY2026 district uses the State's published weight parts while its boxes are as loaded).

**Base:** `origin/main` at `d329951` (#191 merged). Every count below was made by throwaway probes run on that commit after `npm run build:data`, through the page's own code (`districtLoadValues`, `statePartsFor`, `computeModel`) with the boxes a district load fills; the probes are not in the repo. Re-derive a disputed pin the same way.

## What changes, measured (base `d329951`)

### Where the density box matters today

- `/model/` and `/model/foundation/` are one island (`site/src/scripts/model-tool.ts`, `ModelWizardPage.astro`). A district load fills the box from `planDistrictInputs` (`site/src/scripts/district-inputs.ts:83-89`, `combinedDensity`: Census 2020 count over Census land, one figure for every year). The mode switch re-runs `applyDistrictInputs` (`model-tool.ts:1484`), so the box is re-planned when the year changes.
- **Loadable entities:** 127 (`resolved-adm.json` `entities`): 100 districts and 27 supervisory unions. Load years: FY2025, FY2026, FY2027 (no entity has an FY2028 row; FY2028 is reached by loading and then switching the year option, which re-plans the box).
- **FY2026 with a district loaded and nothing edited (the page's main path since #185):** sparsity and small school are the State's published amounts; the density box is not read (spec correction 7). Switching the source changes the box and what the load recorded together, so **no count or rate moves**: 0 of 100 districts in plain mode, 0 of 100 in adjusted mode (probe; the dry run below also keeps `state-parts.real.test.ts`, 37 of 45 matches, green).
- **Where it does matter:** FY2025, FY2027 and FY2028 (no published parts on `/model/`); FY2026 once a grade-band or State-placed box is edited (sparsity becomes the page's) or the density box itself is edited; any year when the reader types a small school (the ≤ 55 ceiling); and the foundation card's "today" rate, which is `/model/`'s billed rate (the FY2030 card figures do not read density: small and sparse grants are left out, `foundation-card.ts:281`).
- **The 27 supervisory unions** are not in `combiner.json` `districts`, so their density is refused today ("The population density for this district is not published.") and stays refused (non-goal; Q7).

### Density, band and weighted pupils moved (land + water; FY2025-FY2027 at July 1 of FY − 3; FY2028 AOE's calculator)

Over the 100 loadable districts the median density change is 0.6 people per square mile (FY2026: 26 up, 60 down, 9 the same, 5 newly filled). Burlington moves most (4,342.7 → 2,909.3: its town line takes in Lake Champlain water); no district at or above 100 changes band except as listed.

| District | Today (Census 2020 / land) | FY2025 (2022) | FY2026 (2023) | FY2027 (2024) | FY2028 (calculator) | Band (weight) | Weighted pupils moved where the page works sparsity out (AOE long-term ADM × weight change) |
|---|---:|---:|---:|---:|---:|---|---|
| Alburgh | 72.4 | 45.7 | 45.7 | 45.7 | 45.2 | 0.07 → 0.12 | FY2026 +14.04 (engine, page's own counts: +13.82); FY2027 +14.15 (engine +14.01); FY2028 +13.65 |
| South Hero | 112.2 | 37.1 | 37.1 | 37.2 | 37.2 | 0 → 0.12 | FY2026 +26.52 (engine +26.37); FY2027 +26.63 (engine +26.49); FY2028 +26.30 |
| Addison Northwest | 65.9 | 53.4 | 53.6 | 53.8 | 53.6 | 0.07 → 0.12 | FY2026 +45.43; FY2027 +44.44; FY2028 +43.11 (engine blank: AOE withholds band cells) |
| Champlain Islands | 93.1 | 36.4 | 36.4 | 36.5 | 36.6 | 0.07 → 0.12 | FY2026 +20.61; FY2027 +19.58; FY2028 +19.20 (engine blank: withheld cells) |
| Oxbow | 54.2 | 55.0 | 55.1 | 55.3 | 51.6 | 0.12 → 0.07 in FY2025-27; stays 0.12 in FY2028 | FY2026 −31.58 (engine −31.38); FY2027 −30.64 (engine −30.50); FY2028 0 |
| Quarry Valley | 102.9 | 100.2 | 100.0 | 100.2 | 98.9 | 0 → 0.07 in FY2028 only | FY2028 +65.67 |
| Blue Mountain (Wells River) | blank | 28.9 | 28.9 | 28.9 | 27.2 | blank → 0.15 | count was blocked; FY2026 0.15 × 392.88 = 58.93 |
| Lake Region Elem.-Middle (Barton ID, Orleans ID) | blank | 32.8 | 32.7 | 32.4 | 32.0 | blank → 0.15 | was blocked; FY2026 100.93 |
| Lake Region High | blank | 32.8 | 32.7 | 32.4 | 32.0 | blank → 0.15 | was blocked; FY2026 47.37 |
| Essex Westford (Essex Junction) | blank | 313.1 | 311.4 | 310.5 | 309.9 | blank → 0 | was blocked; 0 |
| Mount Anthony Union High (Bennington ID, N. Bennington) | blank | 125.3 | 124.7 | 124.1 | 122.7 | blank → 0 | was blocked; 0 |
| Milton (the page's named case) | 207.9 | 176.2 | 176.7 | 177.2 | 174.6 | 0 → 0 | 0 |

- **Every band change is one AOE's own published weights agree with**, except Oxbow in FY2025-FY2027: AOE's FY2026 sparsity amounts are 0.12 × long-term ADM for Alburgh (33.71), South Hero (26.52), Addison Northwest (109.04) and Champlain Islands (49.45), and 0.12 for Oxbow (75.80) although the file's whole-town figure puts Oxbow at 55.06. AOE's FY2028 calculator gives Quarry Valley 0.07 (65.67) and Oxbow 0.12 (71.10).
- **Billed rates that move** (FY2026, boxes as loaded, sparsity worked out by the page; the only one-town districts among the band changes): Alburgh 1.8326 → 1.7854, South Hero 2.7157 → 2.3031 (adjusted: 1.8565 → 1.8081 and 2.7420 → 2.3255). FY2027 and FY2028 have no rate on a load (no FY2027 spending file; FY2028 yield not set).
- **Small-school ceiling (≤ 55):** Alburgh, South Hero, Addison Northwest and Champlain Islands cross under 55 (a small school the reader types now counts); Oxbow crosses over 55 in FY2025-FY2027 (a typed school gets 0) and is back under in FY2028 (51.6). No load fills a small school, so nothing moves until the reader types one; with the State load in FY2026 the published small-school amount is used unless density or a small-school box is edited.
- **FY2028 band check (why the calculator):** AOE's own FY2028 district density reproduces AOE's FY2028 band for 121 of 121 districts that have one; the 2025 file at July 1, 2024 with villages as whole towns reproduces 119 (misses Quarry Valley 100.2 and Oxbow 55.3). The calculator takes incorporated villages out of their towns (Oxbow = Bradford ID 29.85 sq mi + Newbury without Wells River 62.47 sq mi = 51.6), which is why Oxbow fits there and not in the 2025 file.
- **Coverage, all 131 `combiner.json` districts:** FY2025-FY2027 129 (missing Orford NH and Warren's Grant, both not listed); FY2028 121 (the 10 missing are all not listed: Averill, Avery's Gore, Fairfield, Ferdinand, Glastenbury, Lewis, Orford NH, Warner's Grant, Warren's Grant, Dresden interstate). All 120 listed districts have a figure in every year. Of the 100 loadable districts only Ferdinand has no FY2028 figure.

### Old FY2026 links that carry a district

A link made since #185 carries `district` and the density box as the sharer saw it (the Census figure). On open, a box that differs from a fresh load counts as edited (`sharedDistrictOpen`, `state-parts.ts:388`). After the switch, 91 of the 100 FY2026 districts load a different density text, so without a rule (Q4 (b)) 64 such links would open with a different weighted count (5 of them blank: the 5 newly filled districts, whose links carry no density) and 27 more would lose "This uses the State’s own weighted pupil count". With the rule in Task 2.4 (Q4 (a)), 0.

### Which pins and fixtures move

- **Golden fixtures: none.** The 8 `model/goldens/town-*.yaml` and `ud-*.yaml` fixtures divide by `weighted_membership_published` and never read density; the `model/goldens/small-sparse/` fixtures are the land-only screen (Q43, unchanged).
- **Dry run** (a scratch edit that made `planDistrictInputs` use the combiner's FY2026 `stateDensity`, then `npx vitest run site/src tools/src model/src`): 3 tests failed of 5,637, all Milton's density text `207.9` → `176.7`: `district-inputs.test.ts` › "density is suggested from the 2020 Census and ticked"; `state-parts.test.ts` › "districtLoadValues › town/milton FY2026 plain" and "stateLoadFor › Milton plain: the parts and what the load filled into the count's boxes". `state-parts.real.test.ts` (45 districts, 37 match), `ltwadm-*`, `combiner-*` and `math-baseline.test.ts` stayed green. Changing `MILTON_BOXES.density` in `site/src/scripts/wizard/tree-matrix.ts:406` to 176.7 also leaves all 1,051 wizard tests green, `math-baseline.test.ts`'s hash included (no density node is drawn while sparsity is published).
- Not dry-run: the year-dependent FY2025/FY2027/FY2028 plans, the new `combiner.json` fields, the report line and the link rule (P2 tasks add their tests).

## Refinements this plan makes (read before reviewing)

1. **Per district, per fiscal year, at build time.** `/model/` loads one district, and FY2028's State figure is per district (the calculator), so the build stores each district's density by fiscal year in `combiner.json` rather than town populations for every year. `/combiner/` keeps its town-level `state_*` fields and `stateDensity` (pools); both go through one new pure helper, so "each municipality once, land + water" lives in one place.
2. **The State's own district figure wins where it exists.** For a fiscal year whose AOE weighting record publishes a district density (FY2028's calculator), the page uses it; otherwise the 2025 sparsity file at fiscal year − 3; otherwise nothing (no fallback to another year, as P1 of the combiner plan). Under this rule FY2025-FY2027 use the file and FY2028 the calculator (Q2).
3. **"The Census has since revised" only where true.** The combiner's note says it for 2023. The file is Census Vintage 2024, so the sentence is written only when the population year is before `census_vintage` (FY2025, FY2026), not for FY2027 (July 1, 2024).
4. **An old link's Census density counts as the load's.** Not asked in Q45, but without it a day-old feature (district links, #185) would change what 91 of 100 FY2026 links show (Q4).
5. **One note for a band the State did not use** (Oxbow, FY2026). Not asked in Q45; one district (Q5).

## Phases

```
P1  data/model-state-density   combiner.json: each district's State density per fiscal year (2025-2028) + sources   pages: /model/, /model/foundation/, /combiner/ only in the embedded combinerData; /changelog/
P2  site/model-state-density   the density box, its note, the report line, old links, the Oxbow note            pages: /model/, /model/foundation/ (+ report page table)
```

One branch from `origin/main` and one draft PR per phase. **Gate:** do not start P2 until P1 has merged and its checks pass on `main`; then re-read the files P2 names (line numbers here are at `d329951`).

## Global Constraints

- Area is land + water through `sparsityArea` (Q43). Nothing here changes `/small-sparse/`, `tools/src/small-sparse/`, `tools/src/census/`, `warehouse/census/` or `model/goldens/small-sparse/` (it stays on land with AOE's July 1, 2024 figure, #191).
- Population year: `densityYearFor(fiscalYear)` (fiscal year − 3; `model/src/population-density.ts`). Never typed as a literal outside tests.
- `warehouse/aoe-sparsity/*.yaml` and `warehouse/aoe-weighting/*.yaml` are read, never written (their importers own them).
- `combiner.json` keeps every existing field and value; P1 only adds. `/combiner/`'s pooled density (`stateDensity`, `state_density`) is unchanged.
- FY2026 State-load results do not move: `state-parts.real.test.ts` stays as it is (45 districts, 37 match), and `math-baseline.test.ts` keeps its hash.
- Public text: AGENT.md's 5th-grade rule; "the Agency of Education" spelled out in box notes; no "savings"; never "what the law says" for AOE's area measure.
- The density suggestion stays a ticked estimate (`tickByDefault: true`, not `reported`) in every year (Q6).
- A test that pins today's data changes only in the PR that moves it, and its commit message gives old value, new value and why.
- Worktree setup per phase: `git worktree add <a scratch folder>/wt-<branch> -b <branch> origin/main`; a real `node_modules` directory linking each entry of an installed tree's `node_modules` (and `.bin`) except `@vt-budget`, plus `node_modules/@vt-budget/{model,site,tools} -> ../../{model,site,tools}`; `site/node_modules` may be a symlink; check `readlink -f node_modules/@vt-budget/model` points into the new worktree; `PATH=$HOME/.local/bin:/var/lib/pn/.local/bin:$PATH`; `npm run build:data` before `npx vitest run`.

## Review Focus

1. **The year changes after a load.** Load Milton in FY2026 (176.7), switch to FY2027: the box becomes 177.2 and its note names July 1, 2024; switch to FY2028: 174.6 from the calculator. A density the reader typed stays through every switch (`fieldAction` keep). Pinned in Task 2.2.
2. **A year with no State figure for the district.** Ferdinand in FY2028 (no calculator row; the file has no July 1, 2025): the box is blank with the reason, never the 2024 figure. A record without the year gives no figure at all. Pinned in Tasks 1.2 and 2.1.
3. **Rounding at a band edge.** The box holds the figure rounded to 1 decimal and the engine bands the box: a fixture of 5,496 people over 100 sq mi gives 55.0 and the 0.07 weight (54.96 unrounded would be 0.12). Same rule as `/combiner/`. Pinned in Task 1.1.
4. **An old FY2026 link.** Milton with `density=207.9` opens with 176.7 in the box and the State's count; Essex Westford with no density opens with 311.4 and the State's count; Milton with `density=50` opens with 50, counted as edited. Pinned in Task 2.4.
5. **Water stays in, land stays out.** A district density divides by land + water: South Hero is 37.1 in FY2026, not the land-only 115.5. Pinned in Task 1.2 (guards a swap back to land, as the small/sparse fixture guards the other way).

## Checks (every phase, after its last commit)

```bash
export PATH=$HOME/.local/bin:/var/lib/pn/.local/bin:$PATH
npm run build:data
npm run combiner:coverage        # unchanged from main
npm run typecheck
npx vitest run
npm run validate
cd site && npm run build && npm run check
```

Record vitest file and test counts beside `main`'s in each PR.

### Built-site comparison (every phase)

1. Baseline: a detached worktree of `origin/main` (`git worktree add --detach <a scratch folder>/wt-q45-base origin/main`), link `node_modules` the same way, `npm run build:data && (cd site && npm run build)`.
2. `diff -rq` the two `site/dist`; re-diff changed files with ISO timestamps removed (`sed -E 's/[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9:.]+Z//g'`). Never print a raw dist diff.
3. `/model/`, `/model/foundation/` and `/combiner/` embed `combiner.json` (`combinerData`): compare them with that string replaced by `""` in both trees.
4. Compare `site/src/generated/*.json` with the parity script of the `vt-worktree-setup-and-parity` skill.

| Phase | May differ | Must not differ |
|---|---|---|
| P1 | `combiner.json` (new fields only: `districts[*].state_density_by_year`, `district_density_sources`); `/model/`, `/model/foundation/`, `/combiner/` only in `combinerData`; `/changelog/` | every other page; every other generated JSON; `/model/foundation/report/` (its table is built through `planDistrictInputs`, unchanged in P1) |
| P2 | `/model/` and `/model/foundation/` (script chunks only; the box note is drawn in the browser); `/model/foundation/report/` (`__VT_STATE_DISTRICTS__`: each district's `loaded.*.density` and new `legacy_density`; new `__VT_DENSITY_SOURCES__`); hashed chunk names on pages that share the model-tool chunk (`/combiner/` may change only in an asset name) | every generated JSON; `/small-sparse/`, `/su/*`, `/my/*`, `/town/*`, `/groupings/*`, `/methodology/*`, `/changelog/` |

---

## P1: each district's State density per fiscal year in combiner.json

Branch `data/model-state-density`. Goal: `combiner.json` gives every district its State density for FY2025-FY2028 and says where each year's figure comes from. No page reads it.

**Files:**
- Modify `model/src/population-density.ts` (add `densityOverMunicipalities`), `model/src/population-density.test.ts`.
- Create `tools/src/district-density.ts` and `tools/src/district-density.test.ts`.
- Modify `tools/src/combiner-data.ts` (`CombinerInputs.weightingFy28?`, `CombinerDistrict.state_density_by_year?`, `CombinerData.district_density_sources?`; build at about lines 473-550), `tools/src/combiner-data.test.ts`, `tools/src/cli/build-data.ts:460-480` (pass `weightingFy28: loadWeighting(2028)`).
- Modify `site/src/scripts/combiner-view.ts` (mirror types beside `CombinerDistrict` at line 59 and `CombinerData` at line 154; `stateDensity` at 828 calls the helper).

**Interfaces (produces):**
- `model/src/population-density.ts`: `export function densityOverMunicipalities(parts: ReadonlyArray<{ readonly municipality: string; readonly population: number; readonly land_sq_mi: number; readonly water_sq_mi: number }>): number | null`: each municipality once (the last entry for a name wins, as `stateDensity`'s map does), population sum over `sparsityArea` sum, rounded to 1 decimal (`Math.round(x * 10) / 10`); null for no parts or zero area.
- `tools/src/district-density.ts`:
  - `export interface DistrictDensity { readonly density: number | null; readonly municipalities: number; readonly villages: ReadonlyArray<{ readonly village: string; readonly town: string }>; readonly missing: readonly string[] }` (`village` and `missing` are town slugs; `town` is the municipality name, as `state_part_of`).
  - `export type DistrictDensitySource = { readonly kind: 'sparsity_file'; readonly fiscal_year: number; readonly population_year: number; readonly census_vintage: number; readonly source: string } | { readonly kind: 'weighting_calculator'; readonly fiscal_year: number; readonly population_basis: string; readonly data_as_of: string; readonly source: string }`. `source` strings: `'Agency of Education, Schools Sparsity and Population Density 2025'` and `'Agency of Education, FY2028 LTWADM calculator (preliminary)'` (the year from the record).
  - `export const DENSITY_FISCAL_YEARS = [2025, 2026, 2027, 2028] as const` (the years `/model/` offers with sparsity weights).
  - `export function districtDensities(input: { districts: ReadonlyArray<{ entity: string; towns: readonly string[] }>; sparsity: SparsityRecord | null; calculators: ReadonlyArray<Fy28Record> }): { sources: Record<string, DistrictDensitySource>; byDistrict: Record<string, Record<string, DistrictDensity>> }`. Rule per fiscal year: a calculator record whose `fiscal_year` matches and whose district has `persons_per_square_mile > 0` gives `{ density: that value, municipalities: rows' distinct towns, villages: [], missing: [] }`; else the sparsity record at `densityYearFor(fy)` if `population_years` includes it (towns mapped through `part_of`, `densityOverMunicipalities`, `missing` = towns with no record entry, density null if any is missing); else no entry for that year. A year gets a `sources` entry only if at least one district has an entry from it.
- `CombinerDistrict.state_density_by_year?: Record<string, DistrictDensity>` (key = fiscal year); `CombinerData.district_density_sources?: Record<string, DistrictDensitySource>`. Site mirrors with the same names.

### Task 1.1: one helper for "each municipality once, over land + water"

- [ ] **Step 1: Write the failing tests** in `model/src/population-density.test.ts`:
  - `it('densityOverMunicipalities counts a municipality once: Barton ID and Orleans ID with Barton give Barton’s figure')` (fixture: two entries `municipality: 'Barton'`, 2,800 people, 40 + 2 sq mi → 66.7).
  - `it('rounds to 1 decimal: 5,496 people over 100 sq mi is 55.0')` (Review Focus 3; a fraction below .05 is dropped, so 5,494 gives 54.9).
  - `it('adds water to land')` (1,000 people, 20 land + 5 water → 40.0, not 50.0).
  - `it('is null with no parts or zero area')`.
- [ ] **Step 2: Run** `npx vitest run model/src/population-density.test.ts`. Expected: FAIL (not exported).
- [ ] **Step 3: Implement** `densityOverMunicipalities`; export it from `model/src/index.ts`. Then make `stateDensity` (`combiner-view.ts:828-871`) build its parts list and call it (its `missing`, `villages` and `municipalities` stay as they are).
- [ ] **Step 4: Run** `npx vitest run model/src/population-density.test.ts site/src/scripts/combiner-view.test.ts site/src/scripts/report/combiner-report.test.ts site/src/scripts/report/combiner-rebuild.test.ts`. Expected: PASS with no edit to the combiner tests (Grand Isle SU 38.8, Group 13 94.7, Addison Northwest SU 53.6, Orleans Central SU 32.7 hold).
- [ ] **Step 5: Commit** `feat(density): one helper for a density over municipalities, land plus water; the combiner uses it`.

### Task 1.2: each district's density per fiscal year

- [ ] **Step 1: Write the failing tests** in `tools/src/district-density.test.ts`:
  - Fixture: `it('uses the calculator’s own district figure for its year, the sparsity file at fiscal year − 3 otherwise, and nothing when neither has the year')` (a calculator with FY2028 only; a record with 2022-2024; FY2029 gets no entry; no fallback to 2024 for FY2028).
  - Fixture: `it('treats a calculator density of 0 as no figure')`.
  - Fixture: `it('names a town the record lacks and gives no density')`.
  - Real data (skip when `warehouse/aoe-sparsity/sbe-2025.yaml` or `warehouse/aoe-weighting/fy2028.yaml` is missing):
    - `it('Milton: 176.2, 176.7, 177.2 and 174.6 for FY2025-FY2028')`.
    - `it('Oxbow: 55.0, 55.1, 55.3 from the file with Bradford ID counted as Bradford, and 51.6 from the FY2028 calculator with no village')`.
    - `it('Quarry Valley 100.2, 100.0, 100.2, 98.9; Alburgh 45.7, 45.7, 45.7, 45.2')`.
    - `it('Blue Mountain counts Wells River as Newbury: 28.9 in FY2025-FY2027, 27.2 in FY2028')`.
    - `it('divides by land plus water: South Hero FY2026 is 37.1, not the land-only 115.5')` (Review Focus 5).
    - `it('sources: FY2025-FY2027 the sparsity file at July 1, 2022, 2023 and 2024 (vintage 2024); FY2028 the calculator, 2025 census, data as of 2026-12-18')`.
- [ ] **Step 2: Run** `npx vitest run tools/src/district-density.test.ts`. Expected: FAIL (module missing).
- [ ] **Step 3: Implement** `districtDensities` as in Interfaces.
- [ ] **Step 4: Run** it. Expected: PASS. If `fy2028.yaml` has been re-imported since `d329951` (a newer calculator), re-derive the FY2028 pins with the same function and say so in the commit.
- [ ] **Step 5: Commit** `feat(density): each district's State density for FY2025-FY2028 (AOE sparsity file at fiscal year − 3; AOE's FY2028 calculator)`.

### Task 1.3: into combiner.json

- [ ] **Step 1: Write the failing tests** in `tools/src/combiner-data.test.ts`: fixture `it('gives each district its state_density_by_year and the build its district_density_sources')`; `it('leaves both out without a sparsity record or calculator')`; real data `it('every listed district has a figure for FY2025-FY2028; of all 131, 129 have FY2025-FY2027 (not Orford NH, Warren’s Grant) and 121 have FY2028 (the 10 without are all not listed)')`.
- [ ] **Step 2: Run** `npx vitest run tools/src/combiner-data.test.ts`. Expected: FAIL.
- [ ] **Step 3: Implement** the fields in `buildCombinerData` and the `loadWeighting(2028)` input in `build-data.ts`; mirror the types in `combiner-view.ts`.
- [ ] **Step 4: Run** `npm run build:data`, the test, then `npx vitest run site/src tools/src model/src`. Expected: PASS with no other test edited; `npm run combiner:coverage` prints what `main` prints.
- [ ] **Step 5: Commit** `feat(combiner-data): each district's State density per fiscal year in combiner.json`.

### Task 1.4: checks and PR

- [ ] Checks and built-site comparison (P1 row). `git diff origin/main -- site/src/scripts/district-inputs.ts site/src/pages tools/src/small-sparse warehouse` must be empty.
- [ ] Draft PR. Title (the `/changelog/` entry): `The what-if pages' data now holds the State's population density for each district and year (not shown yet)`.

---

## P2: the box, its note, the report and old links

Branch `site/model-state-density`, after P1 merges. Goal: a district load fills the density box with the State's figure for the year in effect, names it, and the foundation report says where it came from.

**Files:**
- Create `site/src/scripts/district-density.ts` and `site/src/scripts/district-density.test.ts`.
- Modify `site/src/scripts/district-inputs.ts:57-91` (`planDistrictInputs` gains `fiscalYear`), `site/src/scripts/model-tool.ts:1242` (pass the mode's year), `site/src/scripts/state-parts.ts:154` (`districtLoadValues` passes `fy`), `state-parts.ts:388-422` (`sharedDistrictOpen`), `state-parts.ts:444-462` (`StateDistrictTable`, `stateDistrictTable`), `site/src/scripts/report/foundation-report.ts:261` and its input, `site/src/scripts/report/foundation-rebuild.ts`, `site/src/pages/model/foundation/report/index.astro` (embed the sources), `site/src/scripts/wizard/tree-matrix.ts:406`.
- Tests: `district-inputs.test.ts`, `state-parts.test.ts`, `report/foundation-report.test.ts`, `report/foundation-rebuild.test.ts`, `report/shared-district-flows.test.ts`, `state-parts.real.test.ts` (one added test).
- Leave `combinedDensity` and `combinedDensityText` in `combiner-view.ts` (the combiner's frozen-copy test and Task 2.4 read them).

**Interfaces (produces):**
- `district-density.ts`: `export function districtDensityPlan(entity: string, data: CombinerData, fiscalYear: number): InputPlan` (suggest, ticked, not `reported`; or refuse with the text below); `export function districtDensityText(entity: string, data: CombinerData, fiscalYear: number): string`; `export function legacyCensusDensity(entity: string, data: CombinerData): string` (`String(combinedDensity([entity], data)?.density2020 ?? '')`); `export function refreshLegacyDensity(scenario: Scenario, legacy: string, fresh: string): Scenario` (replaces `density` with `fresh` when the scenario's density, blank if absent, is the same as `legacy` by `sameBoxValue`; otherwise returns the scenario unchanged); `export function densityBandNote(parts: StateParts, density: string, parameters: ParameterSet): string | null`; `export function densitySourceLine(source: DistrictDensitySource): string`.
- `planDistrictInputs(entity: string, data: CombinerData, fiscalYear?: number | null)`: without a year the density plan is `refuse('Pick a tax year and this box can start from the State’s figure.')`; the four CLA-only callers (`state-parts.ts:409,654,762`, tests) are unchanged.
- `StateDistrictTable[entity].legacy_density: string`.
- `FoundationReportInput.densitySource?: DistrictDensitySource | null`.

Page copy (exact; pin in tests; curly apostrophes as the neighbouring text):
- File years: "The State’s figure for this district: {D} people per square mile, for FY{FY}. It uses the Census estimate of people on July 1, {Y}, from the Agency of Education’s 2025 sparsity file. The area is measured the way the Agency of Education does, including lake water." Then, only when {Y} < `census_vintage`: " The Census has since revised its {Y} estimates a little." Then, per town (the `stateDensityText` rule: a village whose name is its town's is not named): " {Village names} {is/are} counted as part of {Town}, because the file lists whole towns."
- Calculator years: "The State’s figure for this district: {D} people per square mile, for FY{FY}. It is the Agency of Education’s own figure, from its FY{FY} calculator, which is not final yet (data as of {Month D, YYYY}). The area includes lake water."
- A town without a figure: "The State’s figure for this district is not complete: {names} {has/have} no figure in the Agency of Education’s file, so nothing is filled in. Enter your own estimate or leave it blank."
- No figure for the year: "The Agency of Education’s files have no figure for this district for FY{FY}, so nothing is filled in. Enter your own estimate or leave it blank."
- A district with no towns (supervisory unions): unchanged, "The population density for this district is not published."
- Band note (Q5), under the box while the State load is in effect and the box is as loaded: "The State counted this district in a different density group than this number gives. The page uses the State’s count unless you change this box."
- Report source line, file years: `stateDensitySourceLine(population_year)` from `combiner-report.ts:99` (same words as `/combiner/`). Calculator years: "Agency of Education, FY{FY} LTWADM calculator, not final (data as of {Month D, YYYY}): its own population density for the district, with the area including lake water".

### Task 2.1: the plan and its words

- [ ] **Step 1: Write the failing tests** in `district-density.test.ts` (real `combiner.json`; skip when missing):
  - `it('Milton FY2026: 176.7, ticked, with the July 1, 2023 note and the revised sentence')` (whole string as above).
  - `it('Milton FY2027: 177.2 and no revised sentence (July 1, 2024 is the file’s own vintage)')`.
  - `it('Milton FY2028: 174.6 from the calculator, data as of December 18, 2026')`.
  - `it('Lake Region High FY2026: 32.7; names Orleans ID as part of Barton, not Barton ID')`; `it('Mount Anthony: North Bennington is counted as part of Bennington')`; `it('Blue Mountain: Wells River is counted as part of Newbury')`.
  - `it('Ferdinand FY2028: refused, no figure for FY2028; never the 2024 figure')` (Review Focus 2).
  - `it('su/milton: refused as today')`.
  - Fixture: `it('names the towns with no figure')`.
- [ ] **Step 2: Run** `npx vitest run site/src/scripts/district-density.test.ts`. Expected: FAIL.
- [ ] **Step 3: Implement** `districtDensityPlan` and `districtDensityText`; dates through one `longDate(iso)` helper.
- [ ] **Step 4: Run.** Expected: PASS.
- [ ] **Step 5: Commit** `feat(model-page): the State's density for a district and year, and its note`.

### Task 2.2: the load uses it, by year

- [ ] **Step 1: Re-pin and write the failing tests.**
  - `district-inputs.test.ts:169` `it('density is suggested from the 2020 Census and ticked')` becomes `it('density is suggested from the State’s figure for the year and ticked')`: Milton FY2026 value 176.7 (old `combinedDensity(...).density2020`, 207.9), note = `districtDensityText('town/milton', data, 2026)`. Update the helper at line 43 to take the year.
  - `state-parts.test.ts` › "districtLoadValues › town/milton FY2026 plain" and "stateLoadFor › Milton plain …": `density: '176.7'` (was `'207.9'`). Add `it('town/milton fills 176.2, 176.7 and 177.2 for FY2025, FY2026 (both options) and FY2027')` (Review Focus 1).
  - `state-parts.test.ts` › stateDistrictTable: `it('Milton’s loaded density is 176.7 in both FY2026 options')`.
  - `state-parts.real.test.ts`: add `it('no FY2026 State-load run moves: count and billed rate for all 100 loadable districts equal a run with the old Census density in both the box and the load')` (recompute the old density with `combinedDensity` inside the test).
  - Real-data engine pins (in `district-density.test.ts`, `computeModel` with the boxes `districtLoadValues` fills plus `state-placed` 0 and the year's published statewide average, as `state-parts.real.test.ts` builds them, and no `stateLoad`, i.e. the page's own sparsity): FY2026 Alburgh weighted count 536.33, billed 1.7854; South Hero 328.16, 2.3031; Oxbow sparsity increment 43.93 (Census figure: 522.51, 1.8326; 301.79, 2.7157; 75.31). FY2027 sparsity increments: Alburgh 33.62, South Hero 26.49, Oxbow 42.69 (were 19.61, 0, 73.19).
- [ ] **Step 2: Run** `npx vitest run site/src/scripts`. Expected: the new and re-pinned tests FAIL.
- [ ] **Step 3: Implement.** `planDistrictInputs` gets `fiscalYear` and calls `districtDensityPlan`; `districtLoadValues` passes `fy`; `applyDistrictInputs` (`model-tool.ts:1238`) passes `parseMode(modeSelect?.value)`'s year (null for the example). Set `MILTON_BOXES.density` to 176.7 in `tree-matrix.ts:406` (its comment says state-parts.test.ts pins these).
- [ ] **Step 4: Run** `npx vitest run site/src tools/src model/src`. Expected: PASS; `math-baseline.test.ts` keeps its hash. Any other failure is a behaviour change: fix the code, not the test.
- [ ] **Step 5: Commit** `feat(model-page): a district load starts the density box from the State's figure for the year (Milton 207.9 -> 176.7)`.

### Task 2.3: the foundation report says where the figure came from

- [ ] **Step 1: Write the failing tests** in `report/foundation-report.test.ts`: `it('names the AOE sparsity file and July 1, 2023 for an FY2026 run with density filled')`; `it('names the FY2028 calculator and its date for an FY2028 run')`; `it('has no Census line any more')` (no "2020 count and land area" in any line); update the header comment at line 15. In `report/foundation-rebuild.test.ts`: `it('the report page reads the density source from the embedded table')`.
- [ ] **Step 2: Run** `npx vitest run site/src/scripts/report`. Expected: FAIL.
- [ ] **Step 3: Implement** `densitySourceLine`; `foundation-report.ts:261` prints it from `input.densitySource` (the island passes `combinerData.district_density_sources?.[year]`; the report page embeds `combiner.district_density_sources` as `window.__VT_DENSITY_SOURCES__` and `foundation-rebuild.ts` passes the year's entry). The line still prints only when the density box is filled (`filledAny(['density'])`).
- [ ] **Step 4: Run.** Expected: PASS.
- [ ] **Step 5: Commit** `feat(foundation-report): the density source line names AOE's file and year`.

### Task 2.4: old FY2026 links keep the State's count (Q4 (a))

- [ ] **Step 1: Write the failing tests** in `state-parts.test.ts` (real data) and `report/shared-district-flows.test.ts` (Review Focus 4):
  - `it('a Milton link with density 207.9 opens with 176.7, not typed, and the State’s count 2417.47')`.
  - `it('an Essex Westford link with no density opens with 311.4 and the State’s count 5441.46')`.
  - `it('an Alburgh link with density 72.4 opens with the State’s count 553.17, not 527.43')`.
  - `it('a Milton link with density 50 keeps 50 and counts it as typed')`.
  - `it('the report page rebuilds the same: Milton’s link with 207.9 gives the State’s count and no "you changed" line')`.
- [ ] **Step 2: Run** them. Expected: FAIL.
- [ ] **Step 3: Implement.** `stateDistrictTable` adds `legacy_density: legacyCensusDensity(entity, data.combiner)`; `sharedDistrictOpen` applies `refreshLegacyDensity(scenario, legacy, fresh.density)` before computing `typed` and returns the refreshed box text so the island writes it; `foundation-rebuild.ts` applies the same function with the table row before `stateLoadFromTable`'s edited check.
- [ ] **Step 4: Run** `npx vitest run site/src/scripts`. Expected: PASS.
- [ ] **Step 5: Commit** `feat(model-page): an FY2026 link made with the old Census density opens with the State's figure`.

### Task 2.5: the band note (Q5 (a))

- [ ] **Step 1: Write the failing tests**: `it('Oxbow FY2026, as loaded: the box is 55.1 and the note shows (the State’s sparsity is 0.12 × 631.66 = 75.80)')`; `it('no note for the other 99 FY2026 loads, plain or adjusted')`; `it('no note once density is edited, or outside FY2026')`.
- [ ] **Step 2: Run.** Expected: FAIL.
- [ ] **Step 3: Implement** `densityBandNote`: the State's weight is the year's band weight nearest `parts.weights.sparsity / parts.long_term` total; the box's weight is the band of the box's number (`sparsityBand`); a note when they differ. The island appends it under the box's note while `stateLoadInEffect` and the box is as loaded.
- [ ] **Step 4: Run.** Expected: PASS.
- [ ] **Step 5: Commit** `feat(model-page): say when the State counted a district in another density group (Oxbow)`.

### Task 2.6: compare, walk, follow-ups and the PR

- [ ] Checks; built-site comparison (P2 row).
- [ ] Browser walk (`cd site && npm run preview`, the sandbox Chromium per the `vt-open-pull-request` skill): Milton FY2026: box 176.7 (207.9 on `main`), note names July 1, 2023 and lake water; Result still says "This uses the State’s own weighted pupil count for FY2026" and 1.2462. Switch to FY2027: 177.2, no "revised" sentence. Load Alburgh in FY2027: box 45.7, sparsity weight 0.12. Oxbow FY2026: band note. Open a Milton FY2026 link with `density=207.9`: box 176.7, State's count. Print the foundation report for Milton FY2026: the source line names AOE's file and July 1, 2023.
- [ ] `docs/follow-ups.md`: mark the row "`/model/` and the foundation page still start from the Census 2020 count over land area" done (this PR), fix the foundation report sentence in it, and add rows for what is left (Q-answers not taken; FY2028 calculator re-posts move the FY2028 pins; supervisory unions still blank; `/my/`'s "People (2020 Census)" is a different figure and unchanged).
- [ ] Draft PR `The what-if pages start the density box from the State's figure for the year, measured with lake water, as the combiner does`.

---

## Owner questions

Each is worded so "yes" takes the recommendation.

1. **Q1. Population year by fiscal year: July 1 of fiscal year − 3 from AOE's 2025 sparsity file (FY2025 → 2022, FY2026 → 2023, FY2027 → 2024)?** Options: (a) yes, the combiner's rule (`densityYearFor`), resting on AOE's FY2025 guide sentence, the FY2026/FY2027 band fits (finding (a) of the combiner plan) and the FY2028 calculator's "2025 census"; the draft letter to AOE (PR #178, point 8) asks AOE to confirm; (b) one year for every fiscal year (July 1, 2024, the file's newest). Recommended: (a). (b) would drop `densityYearFor` from Task 1.2 and change every FY2025/FY2026 pin.
2. **Q2. FY2028 (and any later year AOE posts a calculator for): AOE's own district density from its calculator?** Options: (a) yes: it is AOE's figure, reproduces AOE's FY2028 band for 121 of 121 districts, and gives Quarry Valley 98.9 (0.07) and Oxbow 51.6 (0.12) as AOE does; it is preliminary and moves when AOE re-posts (the pins say so); Ferdinand gets no figure; (b) the 2025 file's newest year (July 1, 2024) with villages as whole towns, labelled as not FY − 3 (119 of 121; misses Quarry Valley and Oxbow); (c) leave the box blank in FY2028 until a certified file. Recommended: (a). (b) or (c) changes Task 1.2's rule and Task 2.1's FY2028 copy.
3. **Q3. Villages in FY2025-FY2027: counted as their whole town, as `/combiner/` does?** Options: (a) yes (`part_of`; the note names them; Oxbow is 55.1 against AOE's 0.12, and the cause is visible in the FY2028 calculator: Wells River is counted in Newbury for Oxbow and again for Blue Mountain); (b) split each village out of its town using the FY2028 calculator's village area and population share for the earlier years (fixes Oxbow, not measured for FY2026; mixes a FY2028 file into earlier years, and `/model/` would then disagree with `/combiner/` for the same towns). Recommended: (a), with Q5's note; revisit both pages together if AOE answers.
4. **Q4. Should an FY2026 link made before this change, whose density is the district's old Census figure (or blank where that was blank), open with the State's figure and count as not typed?** Options: (a) yes (Task 2.4); 0 links change what they show; a sharer who had typed exactly the Census figure is treated as not having typed it; (b) no: the old figure counts as typed, and 64 of 100 districts' links open with a different count (5 blank), 27 more without the State's-count line. Recommended: (a).
5. **Q5. Show a note when the box's density band differs from the band the State's own sparsity amount used (FY2026, State load, box as loaded)?** Options: (a) yes (Task 2.5): 1 of 100 districts today, Oxbow; (b) no note, a follow-ups row only (the count is still the State's; only the box disagrees). Recommended: (a).
6. **Q6. Keep the density a ticked estimate (the "~" chip, listed as an estimate in the report) in every year?** Options: (a) yes, no change from today: it is this site's sum of AOE's town figures in FY2025-FY2027, and preliminary in FY2028; (b) mark it the State's figure (`reported`) in FY2028 only, where AOE published the district figure; (c) in every year. Recommended: (a). (b) or (c) adds `reported: true` in Task 2.1 and moves the report's estimate lines.
7. **Q7. Leave the 27 supervisory-union loads with a blank density box?** Options: (a) yes, as today: the law and AOE measure density per school district, and an SU-wide figure is not one the State uses; (b) fill it from the SU's member districts' towns, like a combiner pool. Recommended: (a).

## Out of scope

- `/combiner/` (its pooled density already uses the file; `stateDensity` only switches to the shared helper in Task 1.1).
- `/small-sparse/` and the § 4019 screen (land only, AOE's July 1, 2024 figure since #191).
- Giving `/model/` AOE's published FY2027 or FY2028 weight parts (the model-matches-state spec's non-goals); this plan only changes the density box.
- `/my/` pages' "People (2020 Census)" column (a headcount, not a density).
- Fetching VCGI boundaries in place of the Census water area.

## Risks and what was not checked

- FY2028 pins rest on AOE's preliminary calculator (data as of 2026-12-18); AOE re-posts it every few days (#174 holds six versions). A re-import moves Task 1.2's and 2.1's FY2028 pins; re-derive them, do not loosen them.
- The population year rests on one AOE sentence (FY2025), the band fits and the calculator header; AOE has not confirmed FY2026/FY2027 (the open draft letter). `densityYearFor` is the one place to change.
- The file's 2022 and 2023 figures are Census Vintage 2024 (revised), not the vintage AOE had when it set those years' weights; the note says so for those years.
- Area is Census 2023 land plus water, not the VCGI boundaries AOE's guide names; the departure from § 4010's "land area" is the owner's ruling Q43 for this weight, recorded in `docs/follow-ups.md`.
- The impact table's "weighted pupils moved" uses AOE's long-term ADM × the weight change; the page's own long-term count differs slightly (engine figures in brackets where the boxes allow a count). FY2025 loads have no FY2024 grade counts for most districts, so FY2025 counts stay blank either way.
- Not run for this plan: the site build and the built-site comparison, a browser walk, the P1 data change (only a FY2026 stand-in for P2 was dry-run), and any check on a later calculator version. No repo checks were run for this docs-only PR; CI's Validate is the check.
