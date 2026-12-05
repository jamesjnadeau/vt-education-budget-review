# Economics section: where things are

Numbers-only study of Vermont towns that closed their school, shown beside nearby towns that kept
theirs. Pages are at `/economics/` and appear only when three approved, complete cases exist.

## Cases (approved by the user, 2026-12-05)

| Case | Comparison towns | Notes |
|---|---|---|
| Plymouth | Grafton, Windham, Cavendish, Rochester, Ludlow | Ludlow is a user choice (to include ski-town growth). It is 4.4 times Plymouth's size in 2000, so it carries a size warning. |
| Morgan | Sutton, Walden, Irasburg, Waterville, Franklin | No merger. |
| Granville-Hancock | Tinmouth, Whiting, Stockbridge, Middletown Springs, Bethel | Two towns counted as one. Whiting's school is shared with Leicester and Sudbury from 2018 and its placement is a user statement, not verified. |

Guildhall was dropped by the user: about two years as a town alone, no ZIP-code business series,
and comparison towns 4 to 10 times its size. It stays in the registry as `rejected`.

## Run it again

```
npm run econ:census -- --from-intake        # Census (decennial, ACS, PEP) from held files
npm run econ:census -- --brackets --from-intake
npm run econ:business -- --zbp --dol --from-intake
npm run tax-history:import                  # Tax Department history, scanned years included
cd analysis/economics
uv run econ match && uv run econ series     # then add --check to confirm nothing is stale
cd ../.. && npm run build:data && cd site && npm run build
```

The Secretary of State files are not held in the repo (about 110 MB). They are re-downloadable
from `bizfilings.vermont.gov/bulk-download` while signed in; hashes are in
`intake/business/sos/2026-11-29/provenance.yaml`. See `sos-profile.md`.

## Known gaps and judgement calls to review

- **FY2020 appraisal level (CLA).** `warehouse/tax-rates` and `warehouse/tax-rates-history` agree on rates
  and disagree on CLA for all towns. The series uses the Tax Department rate listing, which leads
  to a one-year definition change between FY2019 and FY2020. See `series-method.md`.
- **Tax index ends at FY2020.** No statewide base rate is on file after that.
- **Plymouth FY2012** prints an appraisal level of 118.74% (about 100% in nearby years). Shown as printed.
- **Walden FY2014** is a labelled gap: its printed grand list is 14.7% off what its taxes imply.
- **Spending per pupil** has no AOE file for FY2011 and FY2020, and several towns miss later years.
- **Hancock's closure vote** has news-only evidence for 2009 (no primary document yet).
- **Census years.** The 2020 census falls after Plymouth's and Granville-Hancock's merger, so most
  census-based measures read "not enough years". The yearly estimates and survey measures fill in.
- **Combined median** for Granville-Hancock is interpolated from summed income brackets (within a few
  percent of published medians for single towns) and has no margin of error.
- **Recent closures** (Holland 2019, Roxbury 2024, Ripton 2025) are listed only.
