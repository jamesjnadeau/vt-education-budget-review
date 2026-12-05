# Economics section: where things are

Numbers-only study of Vermont towns that closed their school, shown beside nearby towns that kept
theirs. Pages are at `/economics/` and appear only when three approved, complete cases exist.

## Cases (approved by the user, 2026-12-05)

| Case | Comparison towns | Notes |
|---|---|---|
| Plymouth | Grafton (0.38), Windham (0.92), Cavendish (1.57), Rochester (1.68) | Four, not five. Ludlow was taken out at the user's request (2026-12-05, "it skews the charts too much") and nothing replaced it. Londonderry, the fourth nearest, stays out too: an earlier user choice had put Ludlow in its place, and the removal does not bring it back. |
| Morgan | Sutton, Walden, Irasburg, Waterville, Franklin | No merger. |
| Granville-Hancock | Tinmouth (0.34), Whiting (0.67), Stockbridge (0.93), Middletown Springs (1.01) | Four, not five. Bethel was taken out at the user's request (2026-12-05) and nothing replaced it. Two towns counted as one. Whiting's school is shared with Leicester and Sudbury from 2018 and its placement is a user statement, not verified. |

Numbers in brackets are the distance from the case (lower is more alike). Morgan's list is unchanged at five.

**Removals (2026-12-05).** The user asked for Ludlow (Plymouth) and Bethel (Granville-Hancock) to be removed
"because it skews the charts too much", after seeing the charts. They are recorded as `selection: user_removal`
decisions in `analysis/economics/src/econ/data/town-decisions.yaml`, listed under `removed` in
`derived/economics/comparisons.yaml` and `series.yaml`, and not replaced. Effects: the comparison median of four towns
is the mean of the middle two, a smaller group is noisier, and the removal was chosen after the charts were seen, so
it is a researcher's choice, not part of the fixed matching recipe. The method page says all of this. Ludlow's and
Bethel's scanned tax-year hand reads stay in the warehouse (`scanned-tax-reads.md`): they are statewide data.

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
