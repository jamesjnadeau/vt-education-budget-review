# Economics: Towns That Closed Their School — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking. Also load the `vt-town-socioeconomic-data` skill before any data task.

**Goal:** A gated `/economics/` section showing, with numbers only, how 3–5 Vermont towns that closed their school changed afterwards, each beside 3–5 named comparison towns that kept theirs.

**Architecture:** Statewide sources enter through TypeScript importers (hashed `intake/` → `warehouse/`). A Python project in `analysis/economics/` picks comparison towns and builds per-case series, writing `derived/economics/*.yaml` plus `provenance.yaml`. `build:data` turns those into `site/src/generated/economics.json`; Astro pages under `/economics/` render them with a hand-drawn SVG chart component. Nothing is published until three cases are user-approved and complete.

**Tech Stack:** TypeScript (tsx, vitest, ajv), Astro 7, Python 3 via uv (polars, pyyaml, pytest), poppler `pdftotext -layout`.

**Spec:** `docs/superpowers/specs/2026-12-05-economics-school-closures-design.md`

## Global Constraints

- Public copy at a 5th-grade reading level; load-bearing terms glossed on first use (AGENT.md, `site/src/lib/glossary.ts`).
- Fetch anything on `*.vermont.gov` with `npm run vt:fetch -- <url> --out <dir>`; federal files are hashed into `intake/` with a `provenance.yaml` artifact entry (pattern: `intake/census/pep2025/provenance.yaml`).
- Census API key only from env `CENSUS_API_KEY` (user puts it in `/workspace/.env`; never committed, never pasted in chat). Detect a keyless HTML response as in `census-import.ts`.
- Secretary of State login only via `browser_vault` saved login. Never use credentials from chat.
- Netlify never runs Python. Derived outputs are committed; CI verifies hashes only.
- Numbers only. No education outcomes. No quotes or narrative accounts.
- ACS figures always carry their margin of error; change described in words only when margins don't overlap.
- Business series as yearly counts, never percentages.
- Policy breaks (closure vote, first year without school, merger vote, merger effective year, Act 127 = FY2026) marked on every series, never trimmed.
- Missing years are labelled gaps, never filled.
- Launch gate: no `/economics/` page is emitted and no nav link shown until ≥3 cases have `status: approved` and complete series.
- Plymouth is one case among equals; no page leads with it.

## Review Focus

1. **Census suppression sentinels** (ACS returns `-666666666`, `-999999999`, `-888888888`, `-222222222` and null MOEs): must become a gap with a reason, never a number. Test owned by Task 4.
2. **Zero vs missing in business counts**: a town-year with no registrations is `0`; a year outside the file's coverage is a gap. Test owned by Task 8.
3. **Name/GEOID joins across 2000/2010/2020** (e.g. "Plymouth town", gores and unorganized towns, renamed towns): an unjoined Vermont county subdivision is reported by name, never silently dropped. Test owned by Task 3.
4. **Launch gate at exactly 2 approved cases**: no economics routes built, no nav link. Test owned by Task 13.
5. **Case without a merger, or merger before closure**: markers are optional and ordered by date; the town-alone window ends at the earliest of merger-effective year or latest data. Test owned by Task 11.

---

## File Structure

| Path | Responsibility |
|---|---|
| `docs/economics/sources-reachability.md` | Task 1 survey: which source years/files exist, URLs, formats |
| `registry/school-closures.yaml` + `schemas/school-closures-1.0.schema.json` | Hand-curated closure cases with citations and approval status |
| `tools/src/census/api.ts` | Shared Census API fetch (keyless detection, rows → map by GEOID) |
| `tools/src/census/decennial.ts`, `acs.ts`, `pep-history.ts`, `zbp.ts`, `zcta.ts` | Pure parsers, one per source |
| `tools/src/cli/econ-census-import.ts` | Decennial + ACS + PEP import → `warehouse/census/*.yaml` |
| `tools/src/tax-rates/history-parse.ts`, `tools/src/cli/tax-history-import.ts` | Pre-FY2020 Tax Dept annual reports → `warehouse/tax-rates-history/` |
| `tools/src/cli/econ-business-import.ts`, `tools/src/econ/sos.ts` | SoS registry + ZBP → `warehouse/business/` |
| `schemas/econ-*.schema.json` | One schema per new warehouse/derived record |
| `analysis/economics/` (`pyproject.toml`, `uv.lock`, `src/econ/*.py`, `tests/`) | Matching, series, readings, provenance |
| `derived/economics/{comparisons,series}.yaml`, `provenance.yaml` | Committed analysis outputs |
| `tools/src/economics-data.ts` | Derived → `generated/economics.json`, launch gate |
| `site/src/lib/econ-chart.ts`, `site/src/components/EconSeries.astro` | Chart geometry and rendering |
| `site/src/pages/economics/[...page].astro` | Overview, method, per-town pages (catch-all so the gate can emit zero routes) |

---

## Amendments after approval (2026-12-05)

- A case may cover several towns (`joined_with`, `label` in `registry/school-closures.yaml`). Granville-Hancock is one case. Everywhere a task says "town", read "case area": the sum over `town` and `joined_with`. Rules for summing, margins of error, medians, Gini and tax are in the spec section "Added after approval". Task 10 matching uses combined features, and Task 12 series build combined lines (counts summed, shares recomputed, ACS margin = root of summed squares). Add tests for these to Task 12: a two-town case's population equals the sum, its share equals sum-of-numerators over sum-of-denominators, and its margin is the root of summed squares.
- AOE closure dates before 2020 are default dates and are never used as evidence.
- Task 1 found Department of Labor town-level covered employment (2000–2025), so the optional `--dol` step in Task 7 is on. It covers 248 areas, so a town with no row is a gap.
- Tax Department over AOE (user decision): Task 6 takes rates, CLA and grand list from Tax Department reports only. AOE workbooks feed spending per equalized pupil only. For the Tax Department years that are scanned images (FY2007–FY2009, and the FY2014 tables), read the rows for the case and comparison towns from rendered page images (`pdftoppm`), have the parser test pin each hand-read value, and mark them `read_by_eye: true` in the warehouse. Where that isn't done, the year is a gap. Never fill from AOE.
- Task 1 found renamed towns (Ferrisburg→Ferrisburgh, Alburg→Alburgh, Enosburg→Enosburgh). Task 3's geoid join must map them, with a test.

### Task 12 build amendments (2026-12-05)

What the built `derived/economics/series.yaml` adds to or changes in the Task 12 interface. Method in
`docs/economics/series-method.md`; schema `schemas/econ-series-1.0.schema.json`.

- **Top level:** `schema_version`, `method` (templates, before/after rule, tax notes), `groups` (people, money, businesses,
  taxes), `measure_order`, `cases`. Only cases approved in `comparisons.yaml` (and the registry).
- **Case:** plan fields plus `case_id`, `label`, `towns`, `status`/`approved_*`, `names`, `comparison_details` (rank,
  distance, `selection`, override fields, `school_evidence.status` = `documented | user_statement_unverified | none`,
  `pool_check.warning`), `pool_check_warnings`, `comparison_window`. Events carry `label` (and `school_year` for
  `last_year_open`, whose `year` is the year that school year ends in).
- **Window:** `{before_start, closure, closure_vote, merger_effective, town_alone_end, town_alone_last_year, latest_data_year}`.
  `town_alone_end` is the plan's value (merger first fiscal year, or the latest data year with no merger);
  `town_alone_last_year` is the last year counted as town alone (one less than the merger year).
- **Measures** (26, not the plan's 14): `population` (census), `pep`, `under18_share`, five age-band shares
  (`age_under5` ... `age_65plus`) instead of one `age_bands`, `seasonal_share` (census) and `seasonal_share_acs`,
  `median_income`, `poverty_rate`, `gini`, `zbp_establishments`, DOL `dol_employment` / `dol_establishments` and their
  `_private` variants, five SoS measures (`sos_formed`, `sos_ended`, `sos_ended_administrative`, `sos_assumed_formed`,
  `sos_assumed_ended`), `tax_homestead_rel`, `tax_nonres_rel`, `spending_per_pupil`. Shares and rates are percent.
- **Per measure:** `title`, `group`, `unit` (`count | share | dollars | index | rate`), `unit_label`, `precision`, `survey`,
  `x_range`, `source_keys`, `notes` (includes the Whiting flag note), `case_line` (key of the case's line in `lines`, or
  null when a combined case has no combined line), `lines` (case line + comparison towns), `parts` (each town of a
  combined case, for median income, Gini, tax and spending), `comparison_median` (`{year, value, n}`; null below three
  towns), `changes`, `reading`, `has_values`. Points are `{year, value, moe, gap_reason}` plus `basis`, `period_start`
  (ACS), `method` / `rough` where they apply.
- **Changes:** one per subject (the case line, or each part when there is no combined line): `y0`, `y1`, `case_change`,
  `comparison_median_change`, `comparison_n`, `difference` (only for a reading that is a change; never called an
  effect), `kind` (`change | cant_tell | not_enough`), `reading`. `measures[].reading` joins them, saying a repeated
  sentence once.
- **Before and after years** are per measure, by when each figure is taken (see the method doc); the comparison change is
  the median of the comparison towns' own changes.
- **Tax index** is a gap from FY2021 (no statewide base held after FY2020); FY2020 takes its CLA from the Tax
  Department's rate listing, not the annual report (the two are one year out of step, see the method doc).
- **Files:** `income.py` (median from brackets ported from `income-median.ts`, margins of sums and shares), `load.py`
  gained `sos_coverage`, `dol_missing_years`, `income_brackets` and a `statewide_base_nonres_rate` column in `tax()`,
  and reads YAML with the C loader. `provenance.yaml` is one record for both outputs: `output_file` stays
  `comparisons.yaml`, `outputs` lists `comparisons.yaml` then `series.yaml`, inputs are the union of what `econ match`
  and `econ series` read. Run `econ match` then `econ series`.

## Phase 0 — Research (no product code)

### Task 1: Source reachability survey

**Files:** Create `docs/economics/sources-reachability.md`

- [ ] **Step 1:** For each row of the spec's "Measures and sources" table, record: exact URL pattern, years actually available, format, Vermont town-level availability (yes/no/partial), and any key or login needed. Use `npm run vt:fetch -- <url> --out /workspace/scratch/econ-probe` for vermont.gov; `curl -sI` for www2.census.gov.
- [ ] **Step 2:** Confirm specifically:
  - Census API datasets `2000/dec/sf1`, `2000/dec/sf3`, `2010/dec/sf1`, `2020/dec/dhc`, `acs/acs5` (2009–latest) answer for `county subdivision:*&in=state:50` with the user's key; list the exact variable codes for tables P012/P12 (sex by age), H005/H5 (vacancy status, seasonal row), P053 (2000 median HH income), P087 (2000 poverty), B19013, B17001, B19083, B25004, B01003 by reading each dataset's `variables.json`.
  - PEP intercensal county-subdivision files for 2000–2010 and 2010–2020 (exact file names).
  - Tax Dept `https://tax.vermont.gov/sites/tax/files/documents/<YEAR>AnnualReport.pdf` for 2004–2019: which years exist, and which page tables hold town homestead rate, nonresidential rate, CLA, equalized grand list; and where spending per equalized pupil for those years is published (Tax Dept or AOE).
  - ZBP totals files 1994–latest and the 2020 ZCTA↔county-subdivision relationship file name.
  - Whether VT Dept of Labor publishes covered employment at town level (spec: add only if so).
  - SoS bulk download: page location and file format (ask the user to save the login with `browser_vault save_login` when the login page appears; stop if declined).
- [ ] **Step 3:** Commit: `git add docs/economics/sources-reachability.md && git commit -m "docs(economics): source reachability survey"`

**Acceptance:** every later importer task can take its URLs and variable codes from this file. If a source is unreachable, the doc says so and the dependent task's chart ships as "not yet obtained".

### Task 2: Closure cases registry (research + schema)

**Files:**
- Create: `schemas/school-closures-1.0.schema.json`, `registry/school-closures.yaml`
- Modify: `tools/src/validate/schemas.ts` (add `'school-closures'`), `tools/src/cli/validate.ts` (validate `registry/school-closures.yaml`)
- Test: `tools/src/validate/school-closures.test.ts`

**Interfaces — Produces:** YAML shape consumed by Tasks 10–13:
```yaml
schema_version: "1.0"
cases:
  - town: town/plymouth            # registry slug
    school: Plymouth Elementary School
    closure_vote: { year: 2009, citation: {url, title, page} }
    last_year_open: 2009-10        # school year
    merger: { vote: {year: 2017, citation}, effective_fy: 2019, citation } | null
    status: proposed | approved | rejected
    notes: string | null
recent_closures:                    # listed on the overview only
  - { town, school, year, citation }
```

- [ ] **Step 1: Write failing tests** in `school-closures.test.ts`: valid record passes; missing `closure_vote.citation.url` fails; `status: maybe` fails; `town` not in `registry/entities/town.json` fails via `checkRegistryRefs`.
- [ ] **Step 2:** Run `npx vitest run tools/src/validate/school-closures.test.ts` → FAIL.
- [ ] **Step 3:** Add the schema and validation routing.
- [ ] **Step 4:** Run the test → PASS; `npm run validate` → no new findings.
- [ ] **Step 5: Research.** Populate Plymouth (vote 2009 per 2012 town plan, trorc.org; first year without school 2010–11; Windsor Central merger vote April 2017 per AOE State Board item 2017-10-18 P2; confirm effective FY from a document) and 4–6 more candidates closed ~2005–2015, each with a primary citation, all `status: proposed`. List Roxbury (2024) and other 2019+ closures under `recent_closures`.
- [ ] **Step 6:** Commit: `git commit -m "registry: school closure cases (proposed)"`

---

## Phase 1 — Statewide importers (independent of which towns are chosen)

### Task 3: Census API helper + decennial importer

**Files:**
- Create: `tools/src/census/api.ts`, `tools/src/census/decennial.ts`, `tools/src/cli/econ-census-import.ts`, `schemas/econ-decennial-1.0.schema.json`
- Modify: `package.json` (`"econ:census": "tsx tools/src/cli/econ-census-import.ts"`), `tools/src/validate/schemas.ts`, `tools/src/cli/validate.ts` (route `warehouse/census/decennial-town.yaml`)
- Test: `tools/src/census/decennial.test.ts`, `tools/src/census/api.test.ts`

**Interfaces — Produces:**
- `fetchCensusTable(dataset: string, variables: string[], key: string): Promise<CensusRows | null>` — `null` on keyless HTML response. `CensusRows = { header: string[]; rows: string[][] }`.
- `parseDecennial(rows: CensusRows, year: 2000 | 2010 | 2020, codes: DecennialCodes): Map<geoid, DecennialTown>` where `DecennialTown = { total: number; age: { under5, a5_17, a18_34, a35_64, a65plus: number }; housing_units: number; seasonal_vacant: number; median_hh_income?: number; poverty_universe?: number; below_poverty?: number }` (income/poverty only for 2000, from SF3).
- Warehouse file `warehouse/census/decennial-town.yaml`: `{ schema_version, sources: [{year, dataset, variables, retrieved}], towns: [{entity, geoid, years: {"2000": DecennialTown, ...}}], unjoined: [{geoid, name, year}] }`.

Age bands are fixed: under 5, 5–17, 18–34, 35–64, 65+ (sum of the sex-by-age cells; codes from Task 1).

- [ ] **Step 1: Failing tests.**
  - `api.test.ts`: an HTML body with status 200 returns `null`; a JSON array body returns header + rows.
  - `decennial.test.ts`: a fixture of three rows (Plymouth `5002756050` 2020 total 641; a second town; a gore) parses totals and bands, and band sums equal `total`. A geoid absent from the registry lands in `unjoined` with its name (Review Focus 3).
- [ ] **Step 2:** `npx vitest run tools/src/census` → FAIL.
- [ ] **Step 3:** Implement. The CLI saves each raw API response as `intake/census/econ-<dataset-slug>/<file>.json` with a provenance artifact entry (sha256, bytes, url without the key), supports `--from-intake`, and joins via the existing `joinToRegistry` in `tools/src/census/gazetteer.ts`.
- [ ] **Step 4:** Tests PASS. Run `npm run econ:census -- --decennial` with the key set; then `npm run validate` → clean. Spot-check: Plymouth 2020 total is 641 (matches `warehouse/census/vt-town-land-and-population.yaml`).
- [ ] **Step 5:** Commit intake, warehouse, code: `git commit -m "census: decennial 2000/2010/2020 town age, housing and 2000 income"`

### Task 4: ACS 5-year importer

**Files:** Create `tools/src/census/acs.ts`, `schemas/econ-acs-1.0.schema.json`; modify `econ-census-import.ts` (`--acs`), validate routing for `warehouse/census/acs5-town.yaml`. Test `tools/src/census/acs.test.ts`.

**Interfaces — Produces:** `parseAcs(rows: CensusRows, vintage: number): Map<geoid, AcsTown>`, `AcsTown = Record<Measure, { estimate: number | null; moe: number | null; blank_reason?: 'suppressed' | 'not_computed' }>` for measures `population, median_hh_income, poverty_universe, below_poverty, gini, seasonal_vacant`. Warehouse: `towns[].vintages["2009".."latest"]`.

- [ ] **Step 1: Failing test:** each sentinel `-666666666`, `-999999999`, `-888888888`, `-222222222` becomes `estimate: null` with a `blank_reason`; a null MOE alongside a real estimate keeps the estimate and sets `moe: null` (Review Focus 1). A normal row keeps both numbers.
- [ ] **Step 2:** FAIL. **Step 3:** implement. **Step 4:** PASS; run import for every vintage from 2009 to the latest available; validate clean.
- [ ] **Step 5:** Commit: `git commit -m "census: ACS 5-year town income, poverty, Gini, seasonal homes"`

### Task 5: PEP yearly population 2000–2025

**Files:** Create `tools/src/census/pep-history.ts`; modify `econ-census-import.ts` (`--pep`). Output `warehouse/census/pep-town-yearly.yaml` `{ towns: [{entity, geoid, years: {"2000": n, ...}}], series_notes }`. Test `pep-history.test.ts`.

- [ ] **Step 1:** Failing test: intercensal fixture with `POPESTIMATE2001..2009` columns parses SUMLEV 061 only (reuse rule from `tools/src/census/pep.ts`); a year present in two files (2010, 2020) keeps the later file's value and records which file it came from.
- [ ] **Steps 2–4:** FAIL → implement → PASS; import; validate.
- [ ] **Step 5:** Commit: `git commit -m "census: yearly town population estimates 2000-2025"`

### Task 6: Historical education tax rates and spending per pupil

**Files:** Create `tools/src/tax-rates/history-parse.ts`, `tools/src/cli/tax-history-import.ts`, `schemas/econ-tax-history-1.0.schema.json`; add `"tax-history:import"` script. Output `warehouse/tax-rates-history/fy<YYYY>.yaml` `{ fiscal_year, source, towns: [{ entity, homestead_rate, nonresidential_rate, cla, equalized_grand_list, spending_per_equalized_pupil | null, statewide_base_rate }] }`. Test `history-parse.test.ts`.

Follow the act84 precedent: the hashed PDF and its `pdftotext -layout` `.txt` sit side by side in `intake/tax-rates-history/fy<YYYY>/`.

- [ ] **Step 1:** Failing test on a fixture cut from the real 2010 report text: Addison's 2010 row parses to the published equalized grand list; a town whose row is split across a page break still parses; a town missing from a year is absent (not zero).
- [ ] **Steps 2–4:** FAIL → implement → PASS; fetch each available year with `npm run vt:fetch`; import; validate. Years Task 1 found unavailable are written as `not_published` entries.
- [ ] **Step 5:** Commit: `git commit -m "tax: town education rates and spending, pre-FY2020 annual reports"`

### Task 7: ZIP Code Business Patterns + ZCTA crosswalk

**Files:** Create `tools/src/census/zbp.ts`, `tools/src/census/zcta.ts`, `tools/src/cli/econ-business-import.ts` (`--zbp`), schemas `econ-zbp-1.0`, `econ-zcta-1.0`. Outputs `warehouse/business/zbp-town.yaml`, `warehouse/census/zcta-town.yaml`.

**Interfaces — Produces:** `zctaToTown(rel): Map<zip, { entity: string; share_of_zip_pop: number }[]>`; `townEstablishments`: per town-year `{ establishments, by_size: {"1-4", "5-9", "10-19", "20+"}, zips: string[] }` built only from ZIPs whose population share in that town ≥ 0.8; others listed under `excluded_zips` with their share.

- [ ] **Step 1:** Failing tests: a ZIP split 0.6/0.4 is excluded and listed; a ZIP 0.95 inside a town is used; a year with no row for an included ZIP is a gap, not 0.
- [ ] **Steps 2–4:** FAIL → implement → PASS; import all years; validate.
- [ ] **Step 5:** If Task 1 found town-level Department of Labor covered employment, add `--dol` to this CLI the same way (per town-year `{establishments, employment, total_wages}`, gaps for suppressed cells) with its own parser test; otherwise skip and note it on the method page.
- [ ] **Step 6:** Commit: `git commit -m "business: ZIP Code Business Patterns by town"`

### Task 8: Secretary of State registrations

**Files:** Create `tools/src/econ/sos.ts`; extend `econ-business-import.ts` (`--sos <path-to-download>`); schema `econ-sos-1.0`. Output `warehouse/business/sos-town.yaml`: per town-year `{ formed, ended, ended_administrative }`, plus file-level `coverage: {first_year, last_year}` and per-town `out_of_town_address_count`.

Only aggregated counts go in the warehouse. The raw download is hashed into `intake/business/sos/<date>/` (LFS if zip).

- [ ] **Step 0:** Download with the browser using the vault login (`browser_vault` action `list`; if empty, `save_login` on the login page and wait for the user). Record the download page as `source_url`.
- [ ] **Step 1:** Failing tests: a town with no formations in a covered year yields `formed: 0`; a year outside `coverage` yields no entry (gap) (Review Focus 2); an entity whose principal address town isn't a Vermont town increments nothing and is counted in a statewide `unplaced` total; administrative terminations are counted in both `ended` and `ended_administrative`.
- [ ] **Steps 2–4:** FAIL → implement (town matched from principal-office city against registry town names, with the village→town map from `registry/`) → PASS; import; validate.
- [ ] **Step 5:** Commit: `git commit -m "business: Secretary of State formations and terminations by town"`

---

## Phase 2 — Analysis (Python)

### Task 9: Python project, loaders, provenance writer

**Files:** Create `analysis/economics/pyproject.toml` (python ≥3.11; deps polars, pyyaml; dev pytest), `uv.lock`, `analysis/economics/src/econ/{__init__,load,provenance}.py`, `analysis/economics/tests/test_load.py`, `test_provenance.py`, `analysis/economics/README.md` (how to run). Modify `tools/src/cli/validate.ts`: route `derived/economics/*.yaml` to per-file schemas (`comparisons.yaml` → `econ-comparisons`, `series.yaml` → `econ-series`) instead of `derived-municipality`.

**Interfaces — Produces:**
- `load.decennial() -> pl.DataFrame` (cols: entity, year, total, under5, a5_17, a18_34, a35_64, a65plus, housing_units, seasonal_vacant, median_hh_income, below_poverty, poverty_universe); `load.acs()`, `load.pep()`, `load.tax()`, `load.zbp()`, `load.sos()`, `load.closures()` each long-format with `entity` and `year`.
- `provenance.write(out_dir: Path, inputs: list[Path], algorithm: str, version: str, outputs: list[Path]) -> None` — writes `provenance.yaml` matching `schemas/provenance-1.0.schema.json` (`kind: derived`, sha256 pins, `run_by: uv run econ <cmd>`, `output_sha256` per file).

- [ ] **Step 1:** Failing tests: loaders read tiny fixture YAMLs from `tests/fixtures/`; ACS blanks load as null; `provenance.write` emits `schema_version`, `kind: derived`, `derivation.inputs[].pin` equal to the sha256 of each fixture input, and `output_sha256` equal to the sha256 of the written output.
- [ ] **Step 2:** `cd analysis/economics && uv run pytest` → FAIL.
- [ ] **Steps 3–4:** implement → PASS.
- [ ] **Step 5:** Commit: `git commit -m "analysis: economics python project, loaders, provenance"`

### Task 10: Comparison-town matching

**Files:** Create `analysis/economics/src/econ/match.py`, CLI entry `econ match` in `pyproject.toml` scripts, `schemas/econ-comparisons-1.0.schema.json`, tests `tests/test_match.py`. Output `derived/economics/comparisons.yaml`.

**Interfaces — Produces:** `match(case: str, pool: pl.DataFrame, k: int = 5, k_min: int = 3) -> list[Comparison]`, `Comparison = {entity, distance, features: {...}, school_evidence: None}`.

Method (fixed): features from 2000 decennial — `log(total)`, share under 18, share 65+, `log(median_hh_income)`; z-scored across all Vermont towns; Euclidean distance. Pool = towns in the same or an adjacent county, excluding every town in `registry/school-closures.yaml` (any status) and any town flagged as having had no school during the case window. Take the nearest 5. `school_evidence` is filled by hand (a document showing an elementary school operated in the town every year of the window) before the checkpoint.

- [ ] **Step 1:** Failing tests: identical features → distance 0 ranks first; a closure town is never in the pool; fewer than 3 candidates raises `InsufficientComparisons`; output is deterministic (ties broken by entity slug).
- [ ] **Steps 2–4:** FAIL → implement → PASS; `uv run econ match` writes comparisons + provenance; `npm run validate` clean.
- [ ] **Step 5:** Fill `school_evidence` for every proposed comparison from primary documents. Commit: `git commit -m "analysis: proposed comparison towns"`

### Task 11: CHECKPOINT — user approves towns — DONE 2026-12-05

- [x] **Step 1:** Presented to the user: each proposed case and its comparison towns.
- [x] **Step 2:** Applied the user's answer (2026-12-05). Overrides live in a committed decisions file the matcher reads (`analysis/economics/src/econ/data/town-decisions.yaml`, validated by `econ.decisions`, tests in `tests/test_decisions.py`), not in hand edits of `comparisons.yaml`:
  - **Guildhall dropped.** `status: rejected` plus `status_note` in `registry/school-closures.yaml` ("only about 2 town-alone years, no ZBP series, comparison towns 4-10x its size"). It has no case in `derived/economics/comparisons.yaml` and does not count toward the launch gate. Its town stays out of every comparison pool (it still had a closure). Research stays in the registry and `docs/economics/closure-research-findings.md`.
  - **Whiting stays** a Granville-Hancock comparison. Its 2018 school (AOE PS412, "Whiting Sudbury Learning Academy", later Otter Creek Academy) is a three-town school with no document placing it in Whiting alone, so it is recorded in `school-placements.yaml` as `basis: user_statement`, `verified: false`, with the documents found and what they do and do not show. Whiting Village School (PS340) covers 2009-2017 on its town plan.
  - **Plymouth: Ludlow replaces Londonderry** (`selection: user_override`, `replaces: town/londonderry`, reason: capture the ski-town boom). Ludlow is more than 3x Plymouth's population; the pool-check warning stays in the output. Londonderry is a reserve (`displaced_by: town/ludlow`). *Superseded the same day by the removal below: Ludlow is no longer a comparison.*
  - **Amendment (2026-12-05, user: "remove ludlow and bethal from these, it skews the charts too much").** A second decision kind, `selection: user_removal` (no `replaces`), takes a town out of a case's comparisons with no one in its place: Ludlow from Plymouth and Bethel from Granville-Hancock. Plymouth ends with 4 comparisons (Grafton, Windham, Cavendish, Rochester), Granville-Hancock with 4 (Tinmouth, Whiting, Stockbridge, Middletown Springs), Morgan keeps 5. Nothing backfills, Londonderry stays a reserve, `K_MIN` 3 still applies. Matcher 1.2.0, series 1.1.0; `comparisons.yaml` and `series.yaml` gain `removed`. The removal was chosen after the charts were seen, and the method page says so. Ludlow's and Bethel's scanned tax-year reads stay in the warehouse.
  - **School records accepted** as evidence (AOE October 1 enrollment). **Granville-Hancock income** stays the household-weighted approximation for matching; final pages use the bracket-derived median.
  - **Plymouth, Morgan and Granville-Hancock approved** (`status: approved`, `approved_by: user`, `approved_on: 2026-12-05`) in the registry and, copied through by the matcher, in `comparisons.yaml`. Schemas `school-closures-1.0` and `econ-comparisons-1.0` gained the fields, with tests.
- [x] **Step 3:** Commit.

**Do not start Task 12 until at least one case is approved (done). Do not publish until three are approved and complete (Task 13). Task 13's gate counts only cases with `status: approved`; a `rejected` case is never in `cases`.**

### Task 12: Series builder and plain-language readings

**Files:** Create `analysis/economics/src/econ/series.py`, `readings.py`, CLI `econ series`, `schemas/econ-series-1.0.schema.json`, tests `tests/test_series.py`, `tests/test_readings.py`. Output `derived/economics/series.yaml`.

**Interfaces — Produces (consumed by Task 13):**
```yaml
cases:
  - town: town/plymouth
    comparisons: [town/...]
    events: [{kind: closure_vote|last_year_open|merger_vote|merger_effective|act127, year: 2009}]
    window: {before_start: 2000, closure: 2010, town_alone_end: 2019}
    measures:
      <measure_id>:            # population, pep, under18_share, age_bands, seasonal_share,
                               # median_income, poverty_rate, gini, zbp_establishments,
                               # sos_formed, sos_ended, tax_homestead_rel, tax_nonres_rel,
                               # spending_per_pupil
        unit: count|share|dollars|index|rate
        source_keys: [warehouse path, ...]
        lines: {<entity>: [{year, value|null, moe|null, gap_reason|null}]}
        comparison_median: [{year, value}]
        reading: string | null
```
Relative tax index = town equalized homestead rate ÷ that year's statewide base (spec "Settled after builder review"). Dollar series are nominal; label them so.

Readings come only from these templates (fill-ins in braces), chosen by `readings.py`:
- `"{town} {gained|lost} about {x} {unit} between {y0} and {y1}. The towns that kept their schools {gained|lost} about {m} over the same years."`
- `"The change in {town} is inside the survey's margin of error, so we can't tell if it really changed."`
- `"There are not enough years of data after the closure to compare."`

- [x] **Step 1: Failing tests:**
  - town with no merger: `events` lacks merger kinds and `town_alone_end` = latest data year (Review Focus 5);
  - merger vote before closure vote: events sorted by year, `town_alone_end` = merger effective year;
  - ACS estimates whose MOE intervals overlap → second template, never the first;
  - a business count series never yields a percentage string (assert no `%` in any reading);
  - a gap year stays `value: null` with its `gap_reason`.
- [x] **Steps 2–4:** FAIL → implement → PASS; `uv run econ series`; `npm run validate` clean.
- [ ] **Step 5:** Commit: `git commit -m "analysis: per-case series and plain-language readings"`

---

## Phase 3 — Site

### Task 13: Site data and launch gate

**Files:** Create `tools/src/economics-data.ts`, test `tools/src/economics-data.test.ts`; modify `tools/src/cli/build-data.ts` to write `site/src/generated/economics.json`.

**Interfaces — Produces:** `buildEconomics(series: SeriesDoc, closures: ClosuresDoc): EconomicsPublication` where `EconomicsPublication = { published: boolean; cases: CasePage[]; recent_closures: [...]; sources: SourceRef[] }`. `published` is true only when ≥3 cases have `status: approved` and every one of their measures has ≥1 non-null value. `CasePage.slug` is the town slug without `town/`.

- [ ] **Step 1:** Failing tests: 2 approved complete cases → `published: false` (Review Focus 4); 3 approved → true; 3 approved with one having all-null measures → false; a rejected case is never in `cases`.
- [ ] **Steps 2–4:** FAIL → implement → PASS; `npm run build:data` writes the file.
- [ ] **Step 5:** Commit: `git commit -m "site data: economics publication with three-town launch gate"`

### Task 14: Chart geometry and `EconSeries` component

**Files:** Create `site/src/lib/econ-chart.ts`, `site/src/lib/econ-chart.test.ts`, `site/src/components/EconSeries.astro`.

**Interfaces — Produces:** `layoutSeries(input: { lines: Record<string, Point[]>; emphasis: string; median: Point[]; events: Event[]; width: number; height: number }): ChartLayout` returning path strings (broken at nulls), MOE bar segments, event marker x-positions with labels, axis ticks. `EconSeries.astro` props: `{ title; unit; measure; emphasis; townNames: Record<string,string>; events; reading; sourceKeys }`. It renders an SVG in the style of `RateHistory.astro` (emphasis line, muted comparison lines, dashed median, MOE bars, labelled vertical markers), a caption listing gap years, the `reading` sentence, and a `SourceLine`.

- [ ] **Step 1:** Failing tests: a null in the middle splits the path into two segments; MOE bars only where `moe` is non-null; markers outside the x-range are dropped and listed; a count-unit axis has integer ticks only.
- [ ] **Steps 2–4:** FAIL → implement → PASS; `cd site && npm run check` clean.
- [ ] **Step 5:** Commit: `git commit -m "site: EconSeries chart component"`

### Task 15: Economics pages, glossary, navigation

**Files:**
- Create: `site/src/pages/economics/[...page].astro`
- Modify: `site/src/layouts/Base.astro` (header + footer "Economics" link only when `economics.json.published`), `site/src/lib/glossary.ts` + `site/src/content/explanations/vt-4-glossary.md` (add "Margin of error", "Seasonal home", "Gini index", "Equalized tax rate" if absent), `site/src/lib/sources.ts` (source lines for new intake files)
- Test: `site/src/lib/economics-pages.test.ts`

`getStaticPaths()` returns `[]` when `published` is false. Otherwise it returns `undefined` (overview), `method`, and one entry per case slug.

- **Overview:** title "Economics", subtitle "What happened to towns that closed their school". It shows a short "what this can and can't tell you" box, the case towns as equal cards in alphabetical order (none featured), and the recent closures listed as "too recent to show change yet".
- **Town page:** dates (closure vote, last year open, merger), then one `EconSeries` per measure, grouped under "People", "Money in town", "Businesses" and "School taxes". The "can't tell you" box appears at the top.
- **Method page:** sources and years, the matching method and features, the relative tax formula, the margin-of-error rule, and why counts aren't shown as percentages.

- [ ] **Step 1:** Failing tests: with a fixture publication `published: false`, `getStaticPaths()` is empty; with `published: true`, the paths include `method` and each slug; the overview card order is alphabetical; no page copy contains `%` next to a business measure.
- [ ] **Steps 2–4:** FAIL → implement → PASS.
- [ ] **Step 5: Verify.** Run `npm run build:data && cd site && npm run build && npm run check`, then `npm run typecheck` and `npx vitest run` from the repo root. All must pass. Confirm `site/dist/economics/` exists only when published.
- [ ] **Step 6:** Read every page aloud for reading level (AGENT.md) and fix anything that sounds like a spec.
- [ ] **Step 7:** Commit: `git commit -m "site: economics section (gated until three towns)"`

### Task 16: Handoff and skill update

- [ ] **Step 1:** Update `handoff.md` with the Economics state: the cases approved, which sources are held, which sources are "not yet obtained", and how to re-run (`npm run econ:census`, `tax-history:import`, `econ-business-import`, `uv run econ match|series`).
- [ ] **Step 2:** Patch the `vt-town-socioeconomic-data` skill's `references/sources.md` with the confirmed URLs, variable codes and pitfalls from Task 1 onward.
- [ ] **Step 3:** Commit: `git commit -m "docs: handoff for economics section"`
