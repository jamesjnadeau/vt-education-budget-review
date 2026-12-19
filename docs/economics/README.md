# Town economics data

Town-level economic and tax history for every Vermont town, about 2000 to 2025. It was collected
for the school-closures study (PR #107, branch `feat/economics-section`). That study's analysis,
derived series and site pages stay on that branch. This folder documents the raw data and how it
was imported, so other work can use it.

Nothing here is published on the site. Each warehouse file is written by an importer from hashed
artifacts under `intake/`. Do not hand-edit a warehouse file; re-run its importer instead.

## What is in the warehouse

| File | What | Years | Importer |
|---|---|---|---|
| `warehouse/census/decennial-town.yaml` | Age bands, housing, seasonal homes; 2000 income and poverty (SF3) | 2000, 2010, 2020 | `npm run econ:census -- --decennial` |
| `warehouse/census/acs5-town.yaml` | ACS 5-year: population, median household income, poverty, Gini, seasonal homes, housing units, each with margin of error | vintages 2009-2024 | `npm run econ:census -- --acs` |
| `warehouse/census/income-brackets-town.yaml` | Households by income bracket (SF3 P052, ACS B19001) | 2000, 2009-2024 | `npm run econ:census -- --brackets` |
| `warehouse/census/pep-town-yearly.yaml` | Yearly population estimates (modelled, not counts) | 2000-2025 | `npm run econ:census -- --pep` |
| `warehouse/census/zcta-town.yaml` | Which towns each ZIP area lies in, by land-area share | 2020 boundaries | `npm run econ:business -- --zbp` |
| `warehouse/business/zbp-town.yaml` | ZIP Code Business Patterns establishments, summed to towns | 1994-2023 | `npm run econ:business -- --zbp` |
| `warehouse/business/dol-qcew-town.yaml` | VT Dept. of Labor covered employment and wages by town | 2000-2025 | `npm run econ:business -- --dol` |
| `warehouse/business/sos-town.yaml` | Secretary of State business registrations formed and ended, by town | entities formed 1999-2025, ended 2010-2025; assumed names formed 1979-2023, ended 1989-2024 | `npm run econ:business -- --sos` |
| `warehouse/tax-rates-history/fy2005.yaml` to `fy2020.yaml` | Town education tax rates, CLA, equalized grand list, spending per equalized pupil | FY2005-FY2020 | `npm run tax-history:import` |

`registry/village-to-town.yaml` maps village and post-office names to their town. The Secretary of
State importer uses it to place a business whose address is a village.

`registry/school-closures.yaml` lists towns whose school closed: 4 cases with the closure vote, the
last school year open and the Act 46 merger, plus 3 closures from 2019 on. Every date cites a primary
document (town plan, State Board item, AOE report). `npm run validate` checks it against
`schemas/school-closures-1.0.schema.json` and the town registry.

## Things to know before using it

- **Secretary of State workbooks are not in the repo** (about 110 MB). Their hashes and how to
  download them again are in `intake/business/sos/2026-11-29/provenance.yaml`
  (`held_in_repo: false`). The warehouse counts are committed.
- **Scanned tax reports, FY2007-FY2009 and FY2014:** these have no text layer. Rows were read by
  OCR and kept only where the report's own arithmetic holds; the 19 towns the closures study used
  were also read by eye twice. Each town row says which (`read_method`); towns that passed neither
  are listed under `not_published`. See `scanned-tax-reads.md`.
- **Tax history stops at FY2020.** From FY2021, use the existing `warehouse/tax-rates/` tables.
- **ZIP data is placed by land area.** A ZIP counts toward a town only if at least 80% of its land
  is inside the town.
- **ACS figures are estimates with margins of error.** Dollars are each vintage's own dollars.

## Other notes in this folder

- `sources-reachability.md`: which sources were tried, what each returned, and the gaps.
- `sos-profile.md`: the Secretary of State download format and its quirks.
- `income-brackets.md`: how to get a median for several towns combined, from brackets.
- `scanned-tax-reads.md` and `scanned-tax-reads/`: the two independent reads of each scanned year.
