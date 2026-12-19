# Turn on the combiner's "Rate today" and "Change": implementation plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Status: plan only (draft).** Nothing here is built. Open questions are under "OWNER questions".

**Goal:** Every town row in `/combiner/` whose district serves it alone shows a "Rate today" and a "Change", by giving each member district the State's own FY2026 weighted pupil figures, and by starting the pooled district's population density from the Agency of Education's (AOE) 2025 sparsity file.

**Architecture:** Three PRs. P0 imports AOE's SBE "Schools Sparsity and Population Density 2025" workbook into `intake/` and `warehouse/` with an importer and a band check. P1 starts the combiner's density box from that file (sum of population over sum of land, at the July 1 estimate the fiscal year uses) and names the year on the page, report and CSV; `/model/` and the foundation page are left alone. P2 adds one engine input, `published_weights`, that takes AOE's published weighted amounts for a district as they are, feeds it (plus AOE's poverty and English learner counts) to every member, carries the members' small-school amounts into the pool, and so turns on the two columns.

**Tech Stack:** TypeScript (tools, model, site), vitest, Astro, YAML warehouse, `readAllSheetRows` (`tools/src/aoe/adm/xlsx.ts`).

**Spec:** none. The plan argues from the owner's rulings of 2026-12-19 (copied in full under "Decisions"), the `docs/follow-ups.md` rows "The 'Rate today' column can never show" and "The 'Rate today' column and its 'Why' fold cannot show on the FY2026 site", and `docs/superpowers/plans/2026-12-19-combinable-districts.md` (whose P1 added the engine's `long_term` input this plan builds on).

**Data and probes (committed with this plan, under `docs/superpowers/plans/data/`):**
- `combiner-rate-today-sparsity-check.csv`: 237 rows (122 FY2026 + 115 FY2027 districts): towns as matched in the AOE file, villages mapped to their town, AOE's implied sparsity weight and band, density for each population year 2020-2024, match per year, and the July 1, 2023 density with land + water area.
- `combiner-rate-today-members.csv`: 208 rows, one per one-district town of a listed district: the member's weighted membership with AOE's published amounts, AOE's LTWADM, the engine's equalized and billed rate today, the Tax Department's published district and homestead rate, and whether each matches.
- The three probe scripts that made them and the counts below: `combiner-rate-today-sparsity-check.ts`, `combiner-rate-today-members.ts`, `combiner-rate-today-pool-density.ts`. Each runs from a worktree root with `npx tsx` (copy it there first); the header says how. Re-derive a disputed pin with them.

## Decisions (owner rulings, 2026-12-19)

The owner chose AOE's "Schools Sparsity and Population Density 2025", a State Board of Education agenda item dated October 10, 2025:
- Page: `https://education.vermont.gov/documents/edu-sbe-schools-sparsity-pop-density-2025`
- File: `https://education.vermont.gov/sites/aoe/files/documents/edu-sbe-schools-sparsity-pop-density-2025.xlsx` (sha256 `d4d98c06962f8d2e285683b1a658c6968fd4c3e1810947c4de0a41caa3f01e66`, 87,326 bytes, when fetched for this plan with `npm run vt:fetch`). P0 fetches it again into `intake/`; if the hash differs, record the new one and re-derive every pin below.
- Sheets: a field dictionary (30 rows); `SchoolSparsity` (286 schools: name, NCES id, AOE id, town, district, `Parent_Organization` SU, `Operating_Organization` org id, `Town_Density`, `Sparse` Y/N); `CensusPopEstimates` (256 municipalities: `Y2020`..`Y2024` July 1 population estimates, `ALAND_sqm`, `ALAND_sqmi`, `Density` = Y2024 / `ALAND_sqmi`, `SparseArea` flag under 55 per the Act 73 § 4019(a)(3) definition). The dictionary names the series: Census "Vintage 2024 Population Estimates. Released May 2025. SUB-MCD-EST2024-POP"; land area "Does not include water".

A read-only check was run before the rulings (summing each district's towns' population and land from this file, banding by the FY2026 sparsity bands under 36: 0.15; 36 to under 55: 0.12; 55 to under 100: 0.07; else 0, and comparing with the weight AOE used, `sparsity_weighted / lt_adm` in `warehouse/aoe-weighting/fy2026.yaml`). It matched 101 to 103 of 108 districts by year, with 5 lakeside misses and 13 districts not compared because town names did not match. This plan's research re-runs it for every district (below).

1. Use this AOE file as the density source (replacing the combiner's Census 2020 figure for the pooled district).
2. Each member district's own "rate today" uses the State's OWN FY2026 sparsity and small-school weighted counts already in `warehouse/aoe-weighting/fy2026.yaml` (reproduces AOE exactly, including the 5 lakeside districts); no density is needed for members.
3. The pooled (new) district's density = sum of population / sum of land over all pooled towns, from this file.
4. Population YEAR for the pooled district: do NOT hard-code. Look first for AOE's stated method for which July 1 estimate a fiscal year's sparsity uses (FY2026 weighting notes, the 2026-12-11 LTWADM calculation-error guidance, AOE weighting documents, the statute's "as of July 1 of the year of determination"). If none is found, tie the year to the fiscal year: the latest July 1 estimate the Census had published when that year's weights were set (FY2026 -> July 1, 2023; FY2027 -> July 1, 2024), and the page names the year used. The file is Census Vintage 2024, which revises earlier years, so its 2023 figure is not exactly the vintage AOE had then; say so.
5. The 5 lakeside mismatches: record them (follow-ups) and investigate only as far as cheap (land area or water, a statutory exception). They do not block, because members use AOE's own weighted counts.

Effect the owner expects: the "Rate today" and "Change" columns turn on. Today every member has `persons_per_square_mile: null` (`site/src/scripts/combiner-view.ts:278`, `toMember`), so the engine refuses every member's rate today.

## Research findings (all counted by script at `origin/main` `c489d9f`, after `npm run build:data`)

### (a) Which July 1 estimate a fiscal year uses: found for FY2025, and the data agree for FY2026 and FY2027

AOE's "Calculation Steps for Long Term Weighted Average Daily Membership" (issued August 22, 2024; in the repo at `intake/aoe-guidance/ltwadm-calculation-steps/edu-calculation-steps-for-long-term-weighted-average-daily-membership.pdf`, page 2 of 3, "Sparsity") says:

> District population density (pop den) = VCGI district town population / VCGI district Area (square miles)
> ...
> For FY25 LTW ADM, town populations are census 2020 data updated for 2022.

So FY2025 used the July 1, 2022 estimate: three years before the fiscal year. Nothing in `intake/aoe-guidance/` (the 2026-12-11 press release, the Act 84 worksheet, the class-size memo), `intake/aoe-weighting/` (the FY2025 district data has only a "District pop 2020 census" column; the FY2026 and FY2027 workbooks have no population or area cells) or `docs/` states the year for FY2026 or later. The statute (16 V.S.A. § 4010(d)(4), (5)) says only "as of July 1 of the year of determination".

The FY2026 and FY2027 weights agree with the same three-year step (decision 4's fallback gives the same years):
- **Newport Town** is the one district whose band changes across the file's years (density 38.1, 43.2, 49.2, 54.3, 58.3 for 2020-2024). AOE gave it 0.12 in FY2026 (fits 2020-2023, not 2024) and 0.07 in FY2027 (fits 2024 only).
- So the plan uses `densityYearFor(fiscalYear) = fiscalYear − 3`: FY2026 -> July 1, 2023; FY2027 -> July 1, 2024. The page names the year.
- Caveat for the page and report: the file is Vintage 2024 (released May 2025). Its 2023 figure is the Census's revised estimate, not the earlier vintage AOE had when it set the FY2026 weights.
- Not checked: the Census release calendar (when each vintage came out). The plan does not rely on it.

### (b) Every district's towns matched: final counts

The probe matches all 253 town entities in the FY2026 weighting record to the file's 256 municipalities, with 0 not compared. Rules (P0 pins them in a test):
- `town/st-*` -> "Saint *" (St. Johnsbury, St. George, St. Albans City and Town); `town/mt-*` -> "Mount *" (Mt. Tabor, Mt. Holly).
- `town/essex-town` -> "Essex"; `town/essex-junction` -> "Essex Junction" (its own row); `town/underhill-town` -> "Underhill".
- Incorporated villages and their school districts are inside a town, and the file has towns only, so each maps to its town, flagged "part of": `town/barton-id` and `town/orleans-id` -> Barton; `town/bradford-id` -> Bradford; `town/bennington-id` and `town/north-bennington` -> Bennington; `town/wells-river` -> Newbury. A district's towns are de-duplicated after mapping (Lake Region counts Barton once).

Districts whose AOE sparsity band the file reproduces (district density = sum of town population ÷ sum of town area, banded):

| Fiscal year (districts compared) | Area | Y2020 | Y2021 | Y2022 | Y2023 | Y2024 |
|---|---|---:|---:|---:|---:|---:|
| FY2026 (122) | land (the file's) | 117 | 116 | 116 | **116** | 114 |
| FY2026 (122) | land + water | 120 | 121 | 121 | 121 | 120 |
| FY2027 (115; 7 suppressed) | land | 109 | 108 | 108 | 108 | **108** |
| FY2027 (115) | land + water | 112 | 113 | 113 | 113 | 114 |

Water area is from the Census 2023 Gazetteer already in `intake/census/fy2023/2023_gaz_cousubs_50.txt`. Bold = the year the plan uses.

FY2026 misses with land area at July 1, 2023 (6): the 5 lakeside districts (Alburgh, South Hero, Champlain Islands, Addison Northwest, North Country Union Junior High), all weighted 0.12 by AOE although the file puts them above 55; and Oxbow (density 55.50, AOE 0.12). FY2027 at 2024 adds Fletcher (36.17, AOE 0.15). Oxbow and Fletcher are each within 0.6 of a band line, where any difference in area measure decides the band.

### (c) The 5 lakeside mismatches: AOE's area includes water

Cheap and conclusive enough to record:
- With land + water area, all 5 fall in AOE's 0.12 band at 2023: Alburgh 45.7, South Hero 37.1, Champlain Islands 36.4, Addison Northwest 53.6, North Country Junior High 52.9 (land only: 74.6, 115.5, 95.8, 66.5, 56.6). FY2026 matches rise from 116 to 121 of 122.
- AOE's own guide (finding (a)) takes area from "VCGI district Area", the Vermont Center for Geographic Information's town boundaries, which include water inside town lines. The statute says "land area".
- So the cause is AOE's area measure, not a statutory exception. Members are unaffected (decision 2). The pooled district is affected only where a pool holds lake towns: of 70 study groups and supervisory unions, 3 change band between land and land + water at 2023 (Group 13: 100.1 -> 94.7; Grand Isle SU: 91.8 -> 38.8; Addison Northwest SU: 66.5 -> 53.6). See OWNER-2.

### (d) How many town rows get a rate today, and how many members reproduce the published rate

Over every study group and supervisory union whose districts can run (42 pools, 416 town rows; the same count `docs/follow-ups.md` made, now on the 120-district build):

| Members get | Town rows with a rate today | Rows with a change |
|---|---:|---:|
| today (`persons_per_square_mile: null`) | 0 of 416 | 0 |
| AOE's sparsity and small-school amounts only (decision 2 as written) | **0 of 416** | 0 |
| those, plus AOE's FY2026 poverty and English learner (EL) counts | **328 of 416** | 328 |

Decision 2 alone turns on nothing: every member's poverty and EL counts are also blank in `combiner.json` (131 of 131 districts), and the engine refuses a member's rate today for each blank count (`model/src/combine.ts:616-619`). See OWNER-1. Of the 88 rows still without a rate today, 86 are towns served by more than one district (no rate today by design, Q30 of the combinable-districts plan) and 2 are Underhill (no common level of appraisal on file; an existing data gap).

Members' rate today against the Tax Department's published FY2026 rates (`warehouse/tax-rates/fy2026.yaml`), every listed district alone:
- **Weighted membership:** AOE's published amounts add up to AOE's own LTWADM for all 122 districts in the record (largest gap 0.0000). With them, 120 of 120 listed members equal AOE's LTWADM. Recomputing the amounts from counts × weights instead matches only 48 of 120 to the cent (115 within 0.05), because AOE rounds each town row.
- **District rate:** 89 members have at least one town they serve alone. With AOE's published amounts, **84 of 89** reproduce the published district equalized rate on every such town to four places (0.0001, the fixtures' tolerance); 197 of 208 town rows. From counts × weights: 80 of 89.
- **Billed (homestead) rate:** 193 of 208 rows within 0.0001, 197 within 0.0003. The Tax Department divides by a rounded CLA ratio, which moves the fourth place.
- **The 5 that do not reproduce** are all among the 11 that `docs/act-127-transition.md` already lists: Buels Gore (1.0000 by § 4031), Canaan, Hartford, Norwich, Mountain Views.
- This is a different population from the "86 of 97" in `docs/act-127-transition.md` (one-to-one districts of the AOE × Tax join, fed AOE's LTWADM directly). Both say the same thing: the engine's rate is its own figure, and for a few districts it is not the published one.

Spot checks (engine rate today with AOE's amounts / published district rate): Alburgh 1.5243 / 1.5243; South Hero 1.7430 / 1.743; Champlain Islands 1.7125 / 1.7125; Addison Northwest 1.7408 / 1.7408 (all five towns); Oxbow 1.5394 / 1.5394; Ira 1.1093 / 1.1093 (1.1095 from counts × weights); Norwich 2.1938 / 1.9183 (a known miss).

## Refinements this plan makes (read before reviewing)

1. **Phase order is density first, engine second.** The task sketch put the engine before the pooled density. Here P1 moves the pooled density to the AOE file while "Change" is still hidden, so that the first time "Change" appears both sides use State sources. A "Change" that compared AOE's member weights with a Census 2020 pool would show differences from the data source, not from combining.
2. **`published_weights` carries all five § 4010(d) amounts, not only sparsity and small school.** Grade, poverty and EL amounts recomputed from counts round differently from AOE (48 of 120 members to the cent; 80 of 89 rates). With every amount as published, 120 of 120 and 84 of 89. Decision 2 named sparsity and small school; the others are the same principle (AOE's own figure). Stated in OWNER-1.
3. **The pool carries its members' small-school amounts** (gated on the pooled density, 55 or fewer). Without it, every pool with any of the 55 districts that have a small-school weight would show a rate rise only because the page drops those weights. See OWNER-3.
4. **`combinedDensity` stays as it is.** `/model/` and the foundation page (`site/src/scripts/district-inputs.ts:83-89`) keep the Census 2020 figure in this plan; the combiner gets a new `stateDensity`. See OWNER-4.
5. **Area is land, as decision 3 says.** Finding (c) is recorded and asked as OWNER-2, not built.

## Phases

```
P0  data/aoe-sparsity-file      import the SBE file (intake, warehouse, importer, band check)   pages: /admin/coverage/ (+2 documents), /changelog/
P1  site/combiner-state-density density box starts from the file at July 1, 2023; year named   pages: /combiner/; /model/ only in combinerData
P2  model/combiner-rate-today   published_weights input; members' rate today; Change on        pages: /combiner/, /changelog/; /model/ only in combinerData
```

Each phase is its own branch from `origin/main` and its own draft PR. **Gate:** do not start a phase until the one before it has merged and its checks pass on `main`; then re-read the files it names (line numbers here are at `c489d9f`).

## Global Constraints

- Raw artifacts in `intake/` are never edited. `*.vermont.gov` files are fetched only with `npm run vt:fetch -- <url> --out <dir>` (AGENT.md).
- `warehouse/aoe-sparsity/*.yaml` is written only by `npm run sparsity:import`; `warehouse/aoe-weighting/*.yaml` only by `npm run weighting:import`. P1 and P2 change neither.
- Public text: AGENT.md's 5th-grade rule; no scores, ranks, verdicts or "savings". Gloss "AOE" as "the Agency of Education (AOE)" the first time a step uses it.
- "Rate today" is this page's own figure, worked out the same way as the rate if combined. The page never calls it the State's rate, never prints a count of how many districts match the published rate (the existing test in `combiner-page-source.test.ts:204-210` stays), and the report and CSV never export the published rate (`combiner-report.ts:15`).
- `COMBINER_FISCAL_YEAR` stays 2026.
- A test that pins today's data changes only in the PR that moves it; its commit message gives the old and new value and the reason.
- Worktree setup for each phase: `git worktree add /workspace/scratch/wt-<branch> -b <branch> origin/main`, then a real `node_modules` directory linking each entry of an installed tree's `node_modules` (and `.bin`) except `@vt-budget`, plus `node_modules/@vt-budget/{model,site,tools} -> ../../{model,site,tools}`; `site/node_modules` may be a symlink. Check `readlink -f node_modules/@vt-budget/model` points into the new worktree. `PATH=$HOME/.local/bin:/var/lib/pn/.local/bin:$PATH`.

## Review Focus

1. **A pooled district above 55 people per square mile whose members had small-school weight.** The pool gets no small-school weight, and the step says why (the law gates it on the district's density). Pinned in Task 2.2.
2. **Village districts in a pool.** Barton ID + Orleans ID count Barton once; Blue Mountain alone counts all of Newbury for Wells River, and the density note says so. Pinned in Task 1.2.
3. **Old share links.** A link with a typed density keeps it (labelled typed in the report); a link with a blank density opens with the State figure. A link with poverty, EL or small-school entries opens cleanly when those boxes are hidden, and the engine ignores the entries. Pinned in Tasks 1.3 and 2.4.
4. **A member without AOE figures in a pool** (cannot happen in FY2026; can in a later year): its rate today stays blank with the density and count reasons, and the pool carries no small-school amount. Pinned in Task 2.2.
5. **A shared town in a pool where other towns have a rate today.** The "Rate today" column now shows; the shared town's cell holds the "Why" fold with `SHARED_TOWN_TODAY_NOTE`, and its "Change" is blank with the same note (report and CSV too). Pinned in Task 2.5 on real data (Group 12: 1 of 19 rows has a rate today).

## Checks (every phase, after its last commit)

```bash
export PATH=$HOME/.local/bin:/var/lib/pn/.local/bin:$PATH
npm run build:data
npm run combiner:coverage        # must stay 120 / 120 / 0; shared towns 42 / 40
npm run typecheck
npx vitest run
npm run validate
cd site && npm run build && npm run check
```

Record vitest file and test counts next to `main`'s in each PR.

### Built-site comparison (every phase)

1. Baseline: `git worktree add --detach /workspace/scratch/wt-rate-today-base origin/main`, link `node_modules` the same way, `npm run build:data && (cd site && npm run build)`.
2. `diff -rq /workspace/scratch/wt-rate-today-base/site/dist site/dist`; re-diff changed files with ISO timestamps removed by `sed -E 's/[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9:.]+Z//g'`. Never print a raw dist diff.
3. `/model/` pages embed `combiner.json` (`combinerData`); compare them with that string replaced by `""` in both trees.
4. Also compare `site/src/generated/aoe-counts.json`, `ltwadm-correction.json` and `small-sparse.json` byte for byte (none of them may move).

| Phase | May differ | Must not differ |
|---|---|---|
| P0 | `/admin/coverage/` (document list: 436 -> 438), `/changelog/` | everything else, `combiner.json` included |
| P1 | `/combiner/` (and its report page); `/model/*` (the foundation page `/model/foundation/` included) only in `combinerData` | `/su/*`, `/my/*`, `/groupings/*`, `/town/*`, `/small-sparse/`, `/changelog/` |
| P2 | `/combiner/`, `/changelog/`; `/model/` only in `combinerData` | everything else; `/model/` byte-identical apart from `combinerData` although P2 changes engine code it runs |

---

## P0: import the AOE sparsity file

Branch `data/aoe-sparsity-file`. Goal: the file is in `intake/` with provenance, and `warehouse/aoe-sparsity/sbe-2025.yaml` holds every municipality's July 1 estimates and land area, keyed by town entity, by an importer that checks the hash first. No page reads it yet.

**Files:**
- Create `intake/sbe/2025-10-10-schools-sparsity-pop-density/` with the `.xlsx`, the page's `.txt` (both from `vt:fetch`), `provenance.yaml` (copy the shape of `intake/sbe/2025-12-17-small-sparse-framework/provenance.yaml`: `entity: source/sbe`, `fiscal_year: 2026`, one artifact entry each; the xlsx note names the sheets, the Vintage 2024 series and the land-only area) and `README.md`.
- Create `tools/src/aoe/sparsity/parse.ts`, `towns.ts`, `record.ts`, `band-check.ts` and a `.test.ts` beside each; `tools/src/cli/sparsity-import.ts`; `schemas/aoe-sparsity-1.0.schema.json`.
- Create `model/src/population-density.ts` and `model/src/population-density.test.ts`; export from `model/src/index.ts`.
- Modify `package.json` (`"sparsity:import": "tsx tools/src/cli/sparsity-import.ts"`), `tools/src/validate/schemas.ts` (`SchemaName`), `tools/src/cli/validate.ts` (a `warehouse/aoe-sparsity/` branch beside `aoe-weighting`), `tools/src/warehouse-budgets.ts` (`NON_BUDGET_DIRS` gets `'aoe-sparsity'`).

**Interfaces (produces):**
- `model/src/population-density.ts`: `export interface SparsityRecord { schema_version: '1.0'; source: string; document_date: string; census_vintage: number; area_measure: 'aland'; population_years: number[]; towns: SparsityTown[] }`, `export interface SparsityTown { entity: string; municipality: string; geographic_area: string; population: Record<string, number>; land_sq_mi: number; part_of?: string }` (`part_of` set on the six village entities, naming the town entity whose figures they carry). `export const SPARSITY_YEARS_BEFORE_FISCAL_YEAR = 3` with a comment quoting AOE's FY2025 sentence; `export function densityYearFor(fiscalYear: number): number`.
- `tools/src/aoe/sparsity/parse.ts`: `parseCensusPopEstimates(sheets: readonly { name: string; rows: unknown[][] }[]): Array<{ geographic_area: string; municipality: string; population: Record<string, number>; land_sq_mi: number }>`. Finds the sheet by its first header cell `Geographic Area`; requires the header `Geographic Area, Municipality, Y2020..Y2024, ALAND_sqm, ALAND_sqmi, Density, SparseArea` (year columns found by `/^Y(\d{4})$/`, not position); rejects a missing, non-integer or negative population and a non-positive land area, naming the sheet and row.
- `tools/src/aoe/sparsity/towns.ts`: `export const SPARSITY_TOWN_ALIASES: Readonly<Record<string, string>>` (entity -> municipality) and `export const SPARSITY_VILLAGES: Readonly<Record<string, string>>` (village entity -> town entity), the lists in finding (b); `municipalityFor(entity: string, names: ReadonlySet<string>): string | null` (aliases, then `st-`/`mt-` spelled out, then the slug's own name).
- `tools/src/aoe/sparsity/band-check.ts`: `bandCheck(record: SparsityRecord, weighting: Fy26Record, year: number): { compared: number; matched: number; misses: string[]; notCompared: string[] }` (district density = sum of population ÷ sum of land over its de-duplicated towns; FY2026 bands as in the Decisions).

### Task 0.1: fetch, parse and record

- [ ] **Step 1: Fetch.** `npm run vt:fetch -- <page url> <file url> --out intake/sbe/2025-10-10-schools-sparsity-pop-density`. Check the xlsx sha256 against the Decisions; `git lfs ls-files` must list the xlsx after `git add` (`.gitattributes` sends `intake/**/*.xlsx` to LFS). Write `provenance.yaml` and `README.md`.
- [ ] **Step 2: Write the failing tests.**
  - `parse.test.ts` › `it('reads 256 municipalities from CensusPopEstimates: Addison first (1353 in 2020, 41.587 sq mi), Worcester last (960 in 2024)')`; `it('sums to 648,708 people in 2023 and 648,493 in 2024')`; `it('finds the year columns by name and rejects a text population, naming the sheet')` (fixture rows). Real-file tests skip on an LFS pointer, as `tools/src/aoe/weighting/parse.test.ts` does.
  - `towns.test.ts` › `it('maps every town entity in the FY2026 weighting record to a municipality: 253 of 253')`; `it('maps St. and Mt. towns, Essex town, Underhill town and the six villages')` with each pair from finding (b) written out.
  - `population-density.test.ts` › `it('densityYearFor gives 2022 for FY2025, 2023 for FY2026, 2024 for FY2027')`.
- [ ] **Step 3: Run** `npx vitest run tools/src/aoe/sparsity model/src/population-density.test.ts`. Expected: FAIL (modules missing).
- [ ] **Step 4: Implement** the parser, the mapping and `buildSparsityRecord(rows, provenance): SparsityRecord` in `record.ts` (one `towns` entry per registry town entity found in the file, plus one per village with `part_of`; `census_vintage: 2024` and `population_years` read from the dictionary and headers, not typed).
- [ ] **Step 5: Run** the tests. Expected: PASS.
- [ ] **Step 6: Commit** `feat(sparsity): parse AOE's 2025 sparsity file (256 towns, July 1 estimates 2020-2024)` (intake files in the same commit).

### Task 0.2: importer, schema, validator and band check

- [ ] **Step 1: Write the failing tests.**
  - `record.test.ts` › `it('refuses to import when the xlsx hash does not match provenance')` (temp files; the hash check is an exported function).
  - `band-check.test.ts` › `it('FY2026 at July 1, 2023: 122 compared, 116 match, misses are the five lakeside districts and Oxbow, none not compared')`; `it('FY2027 at July 1, 2024 matches 108 of 115 and adds Fletcher')`; `it('Newport Town fits 0.12 at 2023 and 0.07 at 2024')`. Real-data; skip when the warehouse file is missing.
- [ ] **Step 2: Run** them. Expected: FAIL.
- [ ] **Step 3: Implement** the CLI (`--check` mode; hash first; writes `warehouse/aoe-sparsity/sbe-2025.yaml` with the "do not hand-edit; re-run the import" header), the schema (`additionalProperties: false`; populations integers ≥ 0; `land_sq_mi` > 0; entity pattern `^town/`), the `SchemaName` entry, the validator branch and `NON_BUDGET_DIRS`.
- [ ] **Step 4: Run** `npm run sparsity:import -- --check`, `npm run sparsity:import`, `npm run validate` (0 errors). Hand-change one population in the YAML, confirm `npm run validate` or `--check` fails, revert. Run the tests. Expected: PASS.
- [ ] **Step 5: Commit** `feat(sparsity): import AOE's town population and land area to warehouse/aoe-sparsity (band check 116 of 122)`.

### Task 0.3: checks and PR

- [ ] Checks and built-site comparison (P0 row). `combiner.json` must be byte-identical.
- [ ] Add a `docs/follow-ups.md` section "From the AOE sparsity file" with rows: the 5 lakeside districts (finding (c), OWNER-2); Oxbow and Fletcher (within 0.6 of a band line); the `SchoolSparsity` sheet is in `intake/` but not imported (the FY2030 small/sparse layer may want its `Sparse` flag later).
- [ ] Draft PR. Title (the `/changelog/` entry): `Add the Agency of Education's 2025 town population and land area file, which shows how spread out each town is`.

---

## P1: the pooled density starts from the AOE file

Branch `site/combiner-state-density`. Goal: the combiner's density box starts from the AOE file's July 1 estimate for `densityYearFor(2026)` (2023) over land area, names the year, and fills in for the 5 pools the Census figure leaves blank today. No engine change; "Rate today" is still hidden.

Today vs P1 at 2023, land, over 70 pools: the band changes for 1 (Group 13: Census 2020 99.0 -> 100.1, so its 0.07 sparsity weight goes to 0), and 5 pools get a figure where today's box is blank because a village town has no Census row (Groups 10 and 12; Southwest Vermont, Orange East and Orleans Central SUs).

**Files:**
- Modify `tools/src/combiner-data.ts` (`CombinerInputs.sparsity?: SparsityRecord`; `CombinerTown.state_population`, `state_land_sq_mi`, `state_municipality`; `CombinerData.state_density`), `tools/src/cli/build-data.ts` (load the record), `tools/src/combiner-data.test.ts`.
- Modify `site/src/scripts/combiner-view.ts` (types; add `stateDensity`, `stateDensityText`), `site/src/scripts/combiner-tool.ts:668-686` (the box uses them), `site/src/components/CombinerWizardPage.astro:285-290` (help text and button), `site/src/scripts/report/combiner-rebuild.ts:62`, `site/src/scripts/report/combiner-report.ts:123,339`, `site/src/scripts/report/fixtures.ts` (state fields on the fixture towns).
- Leave `combinedDensity`, `combinedDensityText` and `site/src/scripts/district-inputs.ts` unchanged.

**Interfaces (produces):**
- `CombinerTown.state_population?: number | null` (the chosen year's estimate), `state_land_sq_mi?: number | null`, `state_municipality?: string | null` (set on a village: the town whose figures it carries).
- `CombinerData.state_density?: { population_year: number; census_vintage: number; source: string }` with `source = 'Agency of Education, Schools Sparsity and Population Density 2025'`.
- `interface StateDensity { towns: number; municipalities: number; density: number | null; year: number; missing: string[]; villages: Array<{ village: string; town: string }> }`; `stateDensity(slugs: readonly string[], data: CombinerData): StateDensity | null` (union of the picks' towns, each municipality once, rounded to 1 decimal; null for no picks or no `state_density`).
- `stateDensityText(d: StateDensity | null): string`.

Page copy (exact; pin in tests):
- `stateDensityText`, figure known: "The State’s figure for the {N} towns the picked districts cover: {D} people per square mile. It uses the Census estimate of people on July 1, {Y}, from the Agency of Education’s 2025 sparsity file, and land area only, not water. The Census has since revised its {Y} estimates a little." Then, when villages are present, one sentence per town: "{Village names} {is/are} counted as part of {Town}, because the file lists whole towns."
- Figure missing: "The State’s figure for these {N} towns is not complete: {names} {has/have} no figure in the Agency of Education’s file, so nothing is filled in. Enter your own estimate or leave it blank."
- No picks: "Pick districts and this box can start from the State’s figure for their towns."
- Box help (`CombinerWizardPage.astro:285-286`): "How spread out people are (the law calls this sparsity), for the combined district. It starts from the State’s figure for the towns you picked. You can change it."
- Button: "Use the State’s figure".
- Report source line (`combiner-report.ts:339`): "Agency of Education, Schools Sparsity and Population Density 2025: the Census estimate for July 1, {Y} and the land area of the towns".

### Task 1.1: the figures in combiner.json

- [ ] **Step 1: Write the failing tests** in `combiner-data.test.ts`: `it('gives each town its July 1, 2023 estimate and land area from the sparsity record, and a village its town’s figures')` (fixture record); `it('sets state_density to 2023 for FY2026, vintage 2024')`; `it('leaves the state fields null for a town the record lacks')`. Real data: `it('every town of every listed district has a state figure (0 missing)')`.
- [ ] **Step 2: Run** `npx vitest run tools/src/combiner-data.test.ts`. Expected: FAIL.
- [ ] **Step 3: Implement.** The year is `densityYearFor(COMBINER_FISCAL_YEAR)`; if the record lacks that year, every state field is null and `state_density` is absent (no fallback to another year).
- [ ] **Step 4: Run** the test and `npm run build:data`. Expected: PASS.
- [ ] **Step 5: Commit** `feat(combiner-data): each town's July 1, 2023 population and land area from AOE's sparsity file`.

### Task 1.2: `stateDensity` and its words

- [ ] **Step 1: Write the failing tests** in `combiner-view.test.ts`:
  - `it('stateDensity sums population over land across the picks’ towns, each town once')` (fixture).
  - `it('counts Barton once for Barton ID and Orleans ID, and names them in the note')`.
  - `it('says nothing is filled in, naming the towns, when a town has no state figure')`.
  - `it('uses only the ready picks')` (copy of the `combinedDensity` test at line 806).
  - Real data: `it('Grand Isle SU 91.8, Group 13 100.1, Addison Northwest SU 66.5, Orleans Central SU 33.6')` (re-derive with `combiner-rate-today-pool-density.ts` if the build moved).
- [ ] **Step 2: Run** `npx vitest run site/src/scripts/combiner-view.test.ts`. Expected: FAIL.
- [ ] **Step 3: Implement** `stateDensity` and `stateDensityText` with the copy above.
- [ ] **Step 4: Run.** Expected: PASS.
- [ ] **Step 5: Commit** `feat(combiner): the State's density figure for the picked towns`.

### Task 1.3: the box, the report and the CSV use it

- [ ] **Step 1: Write the failing tests.**
  - `combiner-rebuild.test.ts:38`: `opened.density` is `String(stateDensity(ready, FIXTURE_DATA)?.density)` (old: `combinedDensity(...).density2020`).
  - `combiner-report.test.ts` › `it('names the AOE sparsity file and July 1, 2023 as the density source when the box holds the State figure')` and `it('calls a density from an old link that differs from the State figure typed')`.
  - `combiner-page-source.test.ts` › `it('starts the density box from the State’s figure')` (help text and button text above; no "Census figure" left in the combiner page).
- [ ] **Step 2: Run** `npx vitest run site/src/scripts`. Expected: FAIL.
- [ ] **Step 3: Implement** the swap in `combiner-tool.ts:668-686`, `combiner-rebuild.ts:62`, the report's source line and comment, the page copy, and the fixture's state fields.
- [ ] **Step 4: Run** `npx vitest run site/src/scripts` and sort every other failure: a hash in `combiner-default-mode.test.ts` may move only through `combiner.json`'s new town fields (readable asserts first). `district-inputs.test.ts`, `model-tool.district-inputs.test.ts` and `foundation-report.test.ts` must not change.
- [ ] **Step 5: Commit** `feat(combiner): start the density box from the State's July 1, 2023 figure, and say so in the report`.

### Task 1.4: compare, walk and open the PR

- [ ] Checks; built-site comparison (P1 row).
- [ ] Browser walk (`cd site && npm run preview`): pick Grand Isle SU: box 91.8, the note names July 1, 2023 and land only. Pick Orleans Central SU: box 33.6 and the Barton sentence (blank on `main`). Type 50, then "Use the State’s figure" restores 91.8. Print the report: the source line names the file and year. `/model/` for Milton still starts from the Census 2020 figure.
- [ ] Follow-ups row: `/model/` and the foundation page still start from Census 2020 (OWNER-4).
- [ ] Draft PR `Combiner: start the population density box from the State's July 1, 2023 town figures`.

---

## P2: members' rate today and the change

Branch `model/combiner-rate-today`. Goal: every member carries AOE's published FY2026 weighted amounts and its poverty and EL counts; its own weighted membership equals AOE's LTWADM; "Rate today" and "Change" show for 328 of 416 town rows over the 42 runnable pools. Coverage stays 120 / 120 / 0.

### Task 2.1: snapshot first

- [ ] `model/src/combine-parity.test.ts` and its six `model/src/__snapshots__/combine-parity.*.txt` already pin `runCombiner`. Run `npx vitest run model/src/combine-parity.test.ts` before any edit (PASS) and keep `git status model/src/__snapshots__` clean through Task 2.2. No commit.

### Task 2.2: the engine's `published_weights` input

**Files:** Modify `model/src/membership.ts` (`MembershipInput`, `computeWeightedMembership:340-623`, `combineMembership:703`) and `model/src/combine.ts` (`runCombiner:301-308`, `memberMembershipReasons:609-631`, `ownBlankSchools:648-651`). Create `model/src/membership-published.test.ts`. Modify `model/src/combine.test.ts`, `model/src/combine-tags.test.ts` (hand table).

**Interfaces (produces):**
- `export interface PublishedWeights { readonly grade: { readonly prekindergarten: number; readonly grades_6_through_8: number; readonly grades_9_through_12: number }; readonly poverty: number; readonly english_learner: number; readonly sparsity: number; readonly small_school: number; readonly ltwadm: number; readonly source: string }`
- `MembershipInput.published_weights?: PublishedWeights | null`. Only with `long_term` set; `computeWeightedMembership` throws `'published_weights needs long_term counts'` otherwise.
- `MembershipInput.carried_small_school?: { readonly amount: number; readonly source: string } | null`, set only by `combineMembership`.
- `MembershipResult.fromPublishedWeights?: true`.
- Keys (all `slot: null`): `weights.grade.prek.published`, `weights.grade.g68.published`, `weights.grade.g912.published`, `weights.poverty.published`, `weights.english.published` (step `extra_weight`); `sparse.weight.published`, `sparse.small_school.published`, `sparse.small_school.carried` (step `sparse_small`). New keys, so no page map links them to a box.

Rules:
- With `published_weights`: the prek, 6-8 and 9-12 grade increments, the poverty and EL increments, sparsity and small school are each one `input` node with AOE's amount and `source`. K-5 stays computed (weight 0). No density node and no named-school nodes are built. The poverty and EL count nodes still show the counts (display only). Total = long-term membership + increments.
- `memberMembershipReasons`: with `published_weights`, no density, poverty, EL or blank-school reason. `ownBlankSchools` returns `[]`.
- `combineMembership`: the pool is computed as today from summed bands and summed counts. When every part has `published_weights`, the pool gets `carried_small_school` = sum of parts' `small_school`, source joined. Then: pooled density null -> blank (today's reason); density ≤ `weights.small_school.density_ceiling` -> input node with the amount; above it -> 0 with the note "The combined district has more than 55 people per square mile, so its small schools get no extra weight. The law gives that weight only where a district has 55 or fewer." When some parts have it and some do not, no carry.
- `runCombiner`: when every member has `published_weights`, pass no named schools to the pool (`pooledSchools` empty).

- [ ] **Step 1: Write the failing tests** in `membership-published.test.ts`:
  - `it('Alburgh: AOE amounts give 553.17, its LTWADM')` with Alburgh's inputs: long-term bands from `adm_long_term` (total 280.89), grade −12.03 / 21.31 / 34.93, poverty 182.67, EL 0, sparsity 33.71, small school 11.69.
  - `it('Champlain Islands gives 699.69 and Addison Northwest 1525.58, though the file puts both above 55')` (amounts: −22, 30.53, 52.4, 160.22, 0, 49.45, 16.98; and −48.04, 69.49, 95.89, 322.69, 32.37, 109.04, 35.52).
  - `it('builds no density node and reads no named school')`.
  - `it('throws when published_weights comes without long_term')`.
  - `it('tags each published amount with its .published key and the AOE source')`.
  - `it('a pool of members with published weights carries their small-school amounts at density 40, and 0 with the note at 60')`.
  - `it('a pool with density blank leaves small schools blank, as today')`.
  - `it('a pool where one member lacks published weights carries nothing')` (Review Focus 4).
  - In `combine.test.ts`: `it('a member with published weights and counts has a rate today, and no density or count reason')`; `it('a member without them keeps today’s density and count reasons')`.
  - In `combine-tags.test.ts`: add the eight keys to the hand table with their step and label; `it('produces every key in the hand table')` (line 377) must find them in a new scenario with published weights.
- [ ] **Step 2: Run** `npx vitest run model`. Expected: the new tests FAIL; `combine-parity` PASS.
- [ ] **Step 3: Implement** as above.
- [ ] **Step 4: Run** `npx vitest run model`. Expected: PASS, snapshots unchanged.
- [ ] **Step 5: Commit** `feat(model): published weighted amounts as a membership input; pools carry small-school amounts`.

### Task 2.3: AOE's figures in combiner.json

**Files:** Modify `tools/src/combiner-long-term.ts` (add `districtPublishedWeights`), `tools/src/combiner-data.ts` (`CombinerDistrict.aoe_weights`, `poverty_185_fpl`, `english_learners` from the record), `tools/src/combiner-long-term.test.ts`, `tools/src/combiner-data.test.ts`, `tools/src/combiner-coverage.ts` and its test.

**Interfaces (produces):** `districtPublishedWeights(d: Fy26District): PublishedWeights` (sums the member rows' `grade_weighted`, `poverty_weighted`, `el_weighted`, `sparsity_weighted`, `small_school_weighted`; `ltwadm = ltwadm_published`; throws naming the district when long-term ADM plus the amounts differs from `ltwadm_published` by more than 0.015). `CombinerDistrict.aoe_weights: PublishedWeights | null`. `CombinerCoverage.published_weights: number`.

- [ ] **Step 1: Write the failing tests.** Real record: Alburgh, Champlain Islands and Addison Northwest as in Task 2.2; `ud/north-country-union-high`: 0, 0, 264.86, 406.36, 12.45, 81.49, 0, LTWADM 1444.18; `town/stannard`: 0, 1.08, 1.66, 3.09, 0, 1.09, 0, 14.17. `it('for all 122 districts the amounts and long-term ADM add up to the published LTWADM')`. In `combiner-data.test.ts`: `it('gives a district in the record its AOE amounts and its poverty and EL counts (Alburgh 177.35 and 0)')`; `it('leaves both null for a district not in the record')`. Coverage pin gains `published_weights: 120`; every other value stays.
- [ ] **Step 2–4:** Run (FAIL), implement, run `npm run build:data && npm run combiner:coverage` (`"published_weights": 120`, ready 120, blocked 0).
- [ ] **Step 5: Commit** `feat(combiner-data): each district's AOE FY2026 weighted amounts and poverty and EL counts`.

### Task 2.4: the page passes them and hides the boxes they replace

**Files:** Modify `site/src/scripts/combiner-view.ts` (`CombinerDistrict.aoe_weights?`, `toMember:259-291`), `site/src/scripts/combiner-groups.ts` (add `allPublishedWeights`), `site/src/scripts/combiner-tool.ts` (fieldsets beside the State-placed hide at 634-638), `site/src/components/CombinerWizardPage.astro` (wrappers and replacement lines), `site/src/scripts/combiner-steps.ts` (the eight keys' names and sources; asks that mention the poverty, EL and school boxes).

**Interfaces (produces):** `toMember` passes `published_weights: { ...d.aoe_weights, source: AOE_COUNT_SOURCE }`, `poverty_185_fpl`, `english_learners` and `small_schools: []` when `aoe_weights` is set (the visitor's school is not passed). `allPublishedWeights(slugs: readonly string[], data: CombinerData): boolean`.

Page copy (exact): when every ready pick has AOE figures, the poverty and EL fieldset is replaced by "Students from lower-income homes and English learners are already counted, from the Agency of Education (AOE) FY2026 weighting file, so there are no boxes for them here." and the small-school fieldset by "Small schools are already counted in the State’s figures for each district. The combined district keeps that extra weight only if it has 55 or fewer people per square mile."

- [ ] **Step 1: Write the failing tests.**
  - `combiner-view.test.ts` › `it('passes AOE’s published amounts and counts to the engine, and no school')`.
  - `combiner-groups.test.ts` › `it('allPublishedWeights is true for an all-AOE pick and false when one pick lacks them')`.
  - `combiner-page-source.test.ts` › `it('wraps the poverty, EL and small-school fieldsets so the island can hide them, with their replacement lines')`.
  - `combiner-steps.test.ts` › `it('gives every key a combiner tree can carry a plain name')` (line 519) and `it('carry every new key and both keyed families')` (line 495) include the eight keys.
  - `combiner-rebuild.test.ts` › `it('a link with poverty, EL and school entries opens; the engine ignores them when every pick has AOE figures')` (Review Focus 3).
- [ ] **Step 2: Run** `npx vitest run site/src/scripts`. Expected: FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** and sort the rest (Task 2.6's table).
- [ ] **Step 5: Commit** `feat(combiner): members use AOE's FY2026 weighted amounts and counts; hide the boxes they replace`.

### Task 2.5: the columns show, with words that keep "today" this page's figure

**Files:** `site/src/scripts/combiner-tool.ts` (`renderTowns` from 1352, `rowMath:1301-1328`, "What is missing" at 1466-1477), `site/src/components/CombinerWizardPage.astro:401-411`, `site/src/scripts/report/combiner-report.ts` (no logic change expected: `anyToday` at 238 already adds the lines), tests.

Copy (exact):
- Rate warning (`combiner-rate-warning`), when `anyToday`: "These rates rest on the figures above. Small changes in those figures move the rate a lot. The rate today is this page’s own math for today, done the same way as the rate if combined. For most districts it is the rate the State published, but not for all."
- `rowMath` published line, heading "Published rate": "The State published {rate} for {town}. This page works out its own rate today the same way as the rate if combined, so the change comes from combining, not from a difference between the two."
- "What is missing": keep "A line that names one district blocks that district’s rate today." (now reachable).
- The Result notice at `CombinerWizardPage.astro:404-406` stays word for word (pinned at `combiner-page-source.test.ts:204-210`).

- [ ] **Step 1: Write the failing tests.**
  - `combiner-copy.test.ts:56` `it('promises no "rate today" column ...')` is rewritten as `it('says the rate today is this page’s own math, not the State’s published rate')`: the warning text above is in `combiner-tool.ts`; still no "rate today is beside".
  - `combiner-result.test.ts` (real data) › `it('Group 1: all 16 towns have a rate today and a change')`; `it('Group 12: 1 of 19 towns has a rate today; the 18 shared towns show the Why fold with SHARED_TOWN_TODAY_NOTE')`; `it('Grand Isle SU: Alburgh’s rate today is $1.7310 billed')` (equals the published 1.731).
  - `combiner-report.test.ts`: keep `'writes no Rate today or Change line when no town has a rate today'` (fixture). Add `it('real Group 1: every ticked town has Rate today and Change lines whose values are numbers the page shows')` (the `showsNumber` rule, line 160) and `it('the CSV has a Rate today and a Change row per ticked town, and no published rate')`. Update the comment at line 149 ("No real pool has a rate today").
- [ ] **Step 2: Run** `npx vitest run site/src/scripts`. Expected: FAIL.
- [ ] **Step 3: Implement** the copy.
- [ ] **Step 4: Run.** Expected: PASS.
- [ ] **Step 5: Commit** `feat(combiner): show rate today and the change, and say whose math the rate today is`.

### Task 2.6: pins that P2 moves, and the checks

Re-derive each from a printed run; readable asserts before any hash. Commit messages say "AOE weighted amounts, this plan".

| Test | Old | New |
|---|---|---|
| `combiner-copy.test.ts:56` | no "rate today" promise | Task 2.5's text |
| `combiner-report.test.ts:149` comment | no real pool has a rate today | real pools do; the synthetic test stays |
| `combiner-default-mode.test.ts` (`planCombiner` hashes) | members without `published_weights` | members with it; readable asserts first |
| `combiner-result.test.ts` real-data `run()` tests, e.g. the group 17 hand check (`$1.2760`, `$0.4358 less`) | the pool used the typed poverty 2000 and EL 150 | every member now has counts, so the engine uses their sum and ignores the typed boxes; the pool may also carry small-school amounts. Re-derive each figure and say why |
| `combiner-foundation.test.ts`, `combiner-strips.test.ts`, `journey.real.test.ts` and other readers of the real `combiner.json` | — | sort each failure the same way |
| `combiner:coverage` pin | — | adds `published_weights: 120` |

Anything else that fails is a behaviour change: fix the code, not the test.

- [ ] Run the Checks. Record the vitest counts.
- [ ] Remove the two follow-ups rows that say "Rate today" can never show; add rows for anything left (the report still lists a hidden box's linked value, as it does for State-placed today).

### Task 2.7: compare, walk and open the PR

- [ ] Built-site comparison (P2 row). `/model/` byte-identical apart from `combinerData`.
- [ ] Browser walk:
  1. Group 1 Result: columns Town, District today, Rate today, Rate if combined, Change, CLA; 16 rows filled; the warning says whose math "today" is.
  2. Grand Isle SU: Alburgh today $1.7310; the row's math fold shows the published $1.731 and the new words.
  3. Group 12: the column shows; 18 rows have the "Why" fold.
  4. The poverty, EL and small-school boxes are replaced by their lines; the State-placed line is still there.
  5. Download the CSV: Rate today and Change rows, no published rate. Print the report: both columns.
  6. `/model/` for one district runs as before.
- [ ] Draft PR. Title (the `/changelog/` entry): `Combiner shows each town's rate today and the change, using the State's own FY2026 weighted student counts for each district`.

---

## OWNER questions

- **OWNER-1. Poverty and English learner figures for members.** Decision 2 (sparsity and small school only) turns on 0 of 416 rows, because every member's poverty and EL counts are also blank. **Recommend yes:** give each member AOE's FY2026 poverty and EL counts (as AOE worked them out, from one year's counts; the `/ltwadm-error/` page explains the two-year question) and AOE's published grade, poverty and EL amounts, so its weighted membership is AOE's LTWADM (120 of 120; 84 of 89 rates reproduce). The pool then adds the members' counts, and the poverty and EL boxes are hidden as the State-placed box is (Q39). Without the grade, poverty and EL amounts (counts × weights instead): 80 of 89.
- **OWNER-2. Land or land + water for the pooled density.** AOE's own guide measures district area with VCGI town boundaries, and with water included 121 of 122 FY2026 districts reproduce, against 116 with land. The statute and decision 3 say land, and the repo already has a fixture that fails if land is swapped for total area (`model/goldens/small-sparse/land-versus-total-area.yaml`). It changes the band for 3 of 70 pools (Group 13, Grand Isle SU, Addison Northwest SU). **Recommend land (as decided):** the note says "land area only, not water", the box stays editable, and the difference is a follow-ups row.
- **OWNER-3. Small schools in the pool.** 55 districts have small-school weight. **Recommend carrying the members' AOE small-school amounts into the pool when the pooled density is 55 or fewer, and hiding the small-school box when every pick has AOE figures** (so no school is counted twice). Without it, every such pool shows a rate rise caused only by dropping those weights.
- **OWNER-4. `/model/` and the foundation page.** They start their density box from Census 2020 (`district-inputs.ts:83-89`). **Recommend a later, separate plan:** switch them to the AOE file at the same year, and consider AOE's own sparsity amount for an existing district on `/model/` the way this plan does for members. P1 and P2 leave both pages unchanged.

## Risks and what was not checked

- "Rate today" is the engine's figure. It reproduces the published district rate for 84 of 89 members (and the repo's wider check finds 86 of 97 one-to-one districts); the page and report must keep saying it is this page's math. The Result notice and its no-count test stay.
- The population year rests on AOE's FY2025 sentence and one district (Newport Town) for FY2026 and FY2027. If AOE states a different rule later, `densityYearFor` is the one place to change.
- The file's 2023 figures are Vintage 2024 (revised), not the vintage AOE used for FY2026. The note says the Census revised them.
- Villages are counted as their whole town. For a pool that holds Blue Mountain without Oxbow, Wells River brings all of Newbury.
- The pooled grade, poverty and EL amounts are recomputed from summed counts, so a pool's total can differ from the members' published sum by AOE's row rounding (well under 1 pupil); the change includes that.
- The probe simulated `published_weights` without the engine change (a stand-in density in AOE's band, stand-in schools for the small-school amount, and the rounding gap moved into the poverty count). Task 2.2's tests must reproduce the same totals; if they do not, re-run `combiner-rate-today-members.ts --exact` before changing a pin.
- No repo checks were run for this plan (docs only). `npm run build:data` was run to count.
