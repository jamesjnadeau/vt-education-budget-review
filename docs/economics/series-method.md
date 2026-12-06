# Per-case series and readings: how `econ series` works (plan Task 12)

For contributors. Public copy comes from the generated readings and the site pages, which follow AGENT.md.

Run: `cd analysis/economics && uv run econ match && uv run econ series` (`--check` on either compares and writes
nothing). `series` reads `derived/economics/comparisons.yaml`, so **rerun it after every `econ match`**.
`derived/economics/provenance.yaml` is one record for both files: `output_file` is `comparisons.yaml`, `outputs`
lists `comparisons.yaml` then `series.yaml`, and `inputs` pins the files both commands read.
`econ series --check` fails if `series.yaml` differs from a fresh build, if any input pin is stale, or if an output
hash in the record is stale.

Code: `src/econ/series.py` (builders, windows, document), `readings.py` (the three sentence templates),
`income.py` (median from brackets, margins). Schema: `schemas/econ-series-1.0.schema.json`.

## Cases and comparison towns

Only cases with `status: approved` in `comparisons.yaml` (and in `registry/school-closures.yaml`): Plymouth, Morgan,
Granville-Hancock. Both towns of Granville-Hancock are out of every pool (done by `econ match`). Per case the output
lists `comparisons` (slugs) and `comparison_details`:

- **Four comparisons for two cases.** Plymouth has four (Grafton, Windham, Cavendish, Rochester) and Granville-Hancock
  four (Tinmouth, Whiting, Stockbridge, Middletown Springs); Morgan has five. The user removed Ludlow from Plymouth and
  Bethel from Granville-Hancock (2026-12-05, `selection: user_removal`) and nothing replaced them. Each case lists such
  a town under `removed` (entity, name, rank, distance, reason, `picked_by`, and the `pool_check` it had); a removed
  town has no line, is in no median or change, and is not in `pool_check_warnings`. Plymouth's earlier swap of Londonderry
  for Ludlow is still in the decisions file, so Londonderry stays a reserve and does not come back.
- **Pool warning.** A comparison more than 3 times the case's size has `pool_check.warning` true and is listed in
  `pool_check_warnings`. After the removals no comparison of the three cases has one (Ludlow, the only one in Plymouth,
  is gone). A removed town keeps the check it had in `removed[].pool_check`.
- **School evidence flag.** Whiting (a Granville-Hancock comparison) has `school_evidence.status:
  user_statement_unverified`: its 2018 school (PS412, shared with Leicester and Sudbury) is the user's statement,
  not a document. The research notes say Whiting's campus is pre-kindergarten only from 2018-19 and that K-6 is taught
  in Leicester. Granville-Hancock's window is 2009-2018 and its town-alone window ends in 2018, so the flagged year is
  the last window year and the town-alone comparison years do not use anything after it. Every measure of that case
  carries a note saying so.

## Fewer comparison towns after the removals

Removing a town changes the comparison. For Plymouth and Granville-Hancock, 45 of the 54 before-and-after readings have
a different comparison change or `difference` than before the removals (23 of 26 and 22 of 28); no reading changed kind
(change, can't tell, not enough years) and Morgan did not change at all. The median of a smaller group is noisier. The removal was chosen after the charts were
seen, so it is a judgement made with the result in view, not part of the fixed recipe; the method page says so. The
readings are still the same three templates, and a removal does not turn a reading into a claim of cause. `K_MIN` (3)
still applies: a case with fewer than three comparisons left is not built.

## Measures

`measure_order` in the file is the order below. Groups: people, money (money in town), businesses, taxes (school
taxes). Shares and rates are in percent (0 to 100); "taken" is the month the figure refers to (used for before and
after).

| id | what | source | taken | combined case |
|---|---|---|---|---|
| `population` | census count 2000/2010/2020 | decennial | April | summed |
| `pep` | yearly estimate (labelled estimate) | PEP | July | summed |
| `under18_share`, `age_under5`, `age_5_17`, `age_18_34`, `age_35_64`, `age_65plus` | share of all people | decennial | April | sums, then divide |
| `seasonal_share` | seasonal homes / all homes, census count | decennial | April | sums, then divide |
| `seasonal_share_acs` | same, survey estimate, with margin | ACS B25004, housing units | Dec (vintage) | sums, root of summed squares, then the Census share formula |
| `median_income` | middle household income | 2000 SF3 + ACS B19013 | Dec | median of the summed brackets of one period, `method: bracket_interpolation`, `rough`, no margin; each town's own median under `parts` |
| `poverty_rate` | below poverty / people asked | 2000 SF3 + ACS | Dec | sums, then divide; margin as above |
| `gini` | income gap | ACS B19083 | Dec | none: each town under `parts`, `case_line: null` |
| `zbp_establishments` | places of business by ZIP Code | ZBP | March | summed; a blank town blanks the sum |
| `dol_establishments`, `dol_employment` | employers and jobs, all employers | DOL QCEW | Dec | summed |
| `dol_establishments_private`, `dol_employment_private` | the private-only variant | DOL QCEW | Dec | summed |
| `sos_formed`, `sos_ended`, `sos_ended_administrative` | registrations per year (companies, nonprofits, partnerships) | SoS | Dec | summed |
| `sos_assumed_formed`, `sos_assumed_ended` | trade names per year | SoS | Dec | summed |
| `tax_homestead_rel`, `tax_nonres_rel` | equalized rate / statewide base | Tax Department | June (fiscal year) | average weighted by equalized grand list; each town under `parts` |
| `spending_per_pupil` | AOE spending per equalized pupil | AOE via the tax history | June | none: each town under `parts` |

Notes that matter:

- School staff are local-government employees: they are in `dol_*` all-employers figures and not in the `_private`
  ones. `dol_*` and ZBP count different sets of employers and are never drawn together.
- SoS entity registrations and assumed names are separate measures and are never added. Out-of-state and unplaced
  registrations are in no town. Administrative endings are counted in `sos_ended` and again in
  `sos_ended_administrative` (the second is a part of the first).
- Dollar series are in each year's own dollars. ACS dollars are in the vintage year's dollars and the 2000 census
  is in 1999 dollars; nothing is adjusted for price changes.
- ACS years are the vintage's last year (2012 = the 2008-2012 estimate); each point has `period_start`.
- PEP is modelled and does not equal a census count in the same year.
- The age bands are shares, not counts, so towns of different sizes can be compared.

## Gaps

`value: null` always has a `gap_reason`; a value never does. Never filled, interpolated or zeroed:

- A year outside a source's coverage: SoS entity formed 1999-2025, ended 2010-2025; assumed names formed 1979-2023,
  ended 1989-2024; ZBP 1994-2023; DOL 2000-2025 (and a town's own missing years); ACS vintages 2009-2024 (no Gini in
  2009); decennial 2000/2010/2020 (a decennial measure has points only at those years); PEP 2000-2025.
- A year inside SoS coverage with nothing happening is **0**, not a gap.
- Towns with no ZBP series (no ZIP Code 80 percent inside the town) have the warehouse's reason on every year.
- Walden FY2014: the printed grand list is unexplained after three reads; the year is a gap with that reason.
- Suppressed or not-computed ACS cells are gaps with the Census Bureau's reason.
- Every yearly line runs from 2000 to the latest year with any data for the case (2025).

## Events and window

Events per case, sorted by year (ties in this order): `closure_vote`, `last_year_open` (year = the year that school
year ends in, with `school_year`), `merger_vote`, `merger_effective` (the union's first fiscal year), `act127` (FY2026).
A case with no merger (Morgan) has no merger events.

`window.town_alone_end` is the merger's first fiscal year, or the latest data year when there is no merger or the
merger starts after the data end. `town_alone_last_year` is the last year counted as town alone: one less than the
first fiscal year (a union district starts on 1 July), the latest data year otherwise.

## Before and after years

For each measure, per subject (the case line, or each part for a measure with no combined line):

1. A year is usable when the subject has a value and at least three comparison towns do. (With four comparison towns,
   the median is the mean of the middle two values; with three it is the middle one. `n` in `comparison_median` counts the
   towns with a value that year, so it is 4 or fewer for Plymouth and Granville-Hancock and 5 or fewer for Morgan.)
2. **Before** = the latest usable year taken on or before 30 June of the year the last school year ended in
   (`closure`). A figure taken after June is not "before" for that year: yearly estimates (July), ACS vintages and
   calendar-year figures (December) count only up to the year before.
3. **After** = the latest usable year taken before the union district started (`merger_effective - 1`, 1 July). With no
   merger, the latest usable year. For tax measures too.
4. The comparison change is the **median of the comparison towns' own changes** between the same two years, with at
   least three towns that have both years.

Result as of this run (years differ by what each source covers; see `changes[].y0`/`y1` in the file):

- Plymouth (last school year 2009-10, union from FY2019): fiscal-year and census figures 2010 to 2018; July estimates,
  ACS and calendar-year figures 2009 to 2017. The census counts have no year after 2010 inside the window (the
  2020 census is after the merger), so those readings are "not enough years".
- Morgan (last school year 2011-12, no merger): decennial 2010 to 2020; yearly figures 2011 to 2025 (ACS to 2024); tax
  FY2012 to FY2020 (no statewide base after FY2020); spending FY2012 to FY2018.
- Granville-Hancock (last school year 2008-09, union from FY2019): decennial 2000 to 2010; fiscal-year figures 2009
  to 2018; calendar-year figures 2008 to 2017. ACS starts with the 2009 vintage (2005-2009), which includes the closing
  year, so there is no clean ACS "before" (measures that need one are "not enough years"; income and poverty use the
  2000 long-form figure, which has no margin, so those readings are "can't tell").

`difference` = case change minus the comparison median change. It is given only when the reading is a change, and the
page shows the two changes side by side. It is a number to read, not an effect.

## Readings

Exactly three templates (`readings.py`). Business and other counts are never written as percentages; shares and
rates are written as "percentage points". Choice:

1. No before year, no after year, after not later than before, fewer than three comparison towns, or two ACS
   five-year periods that overlap: "There are not enough years of data after the closure to compare."
2. A survey figure (ACS, or the 2000 sample) with no margin of error, a rough combined median, or margins that overlap
   or just touch: "The change in {town} is inside the survey's margin of error, so we can't tell if it really changed."
3. Otherwise the first template with the case change and the comparison median change.

A combined measure with no combined line (Gini, spending in Granville-Hancock) has one reading per town; a sentence
that would be said twice is said once.

## Granville-Hancock (one case)

Counts summed; shares recomputed from the summed numerators and denominators (not averaged); ACS margin of a sum =
root of the summed squares, null if any input margin is null; a share's margin uses the Census proportion formula on
the summed counts (ratio formula when the root is of a negative number). Median income cannot be summed: it is
interpolated from the summed income brackets of one period only (2000 SF3, or one ACS vintage), a port of
`tools/src/census/income-median.ts`, and reproduces the published combined values 2000 $32,794, 2012 $48,158,
2019 $57,391, 2024 $71,061 (`tests/test_income.py`). It is labelled `bracket_interpolation`, `rough`, and has no margin
of error, so a reading built on it is "can't tell". Gini and spending per pupil cannot be combined (no pupil counts
for a weighted spending average), so each town has its own line.

## School tax index

`index = billed rate x CLA / statewide base rate of that year`, homestead and nonresidential; 1.00 is the state's base.
Tax Department figures only (AOE only for spending per pupil). Averaged for two towns weighted by equalized grand list
of the same fiscal year.

- **Plymouth FY2012**: the printed CLA is 118.74 percent (neighbours around 100 to 102). It is a real printed value and
  is charted as it is (index 1.70 against 1.16 the year before), not smoothed.
- **Base rate**: from the annual reports' statewide base (FY2007-FY2020). The nonresidential base is not printed for
  FY2017 and FY2018, so the nonresidential index is a gap in those two years. **From FY2021 the index is a gap**: no
  Tax Department statewide base for those years is held (the rate listings print town rates only; the model parameter
  files hold FY2025-FY2027 bases from the yield acts, but the CLA and spending adjustment changed under Act 127 and
  nothing has been checked to make the later index comparable). Extending it needs a held source for FY2021-FY2024 and a
  definition decision for FY2026 on.
- **FY2020 CLA (decision).** `warehouse/tax-rates-history/fy2020` (Tax Department PVR annual report 2019) and
  `warehouse/tax-rates/fy2020` (the Department's "FY2020 Education Tax Rates, as of 09/30/2019" listing) agree on
  every rate and disagree on CLA for all towns (Plymouth 0.9918 vs 0.9744), so they are not two readings of one
  number. Evidence: the listing's FY(N) CLA equals the annual report's FY(N-1) CLA for 211 of 241 towns (N = 2020),
  and the listing's FY2021 CLA equals the report's FY2020 CLA for 217 of 241 towns; the report's FY2020 row is the
  CLA that went into FY2021 rates. In the 241 towns in both files, rate x CLA is identical for towns of the same
  district (equal "equalized rate") with the listing's CLA for 139 towns and with the report's CLA for 4. So the
  listing's CLA is the one the Department used to set the FY2020 rates, and it is the Department's own FY2020
  listing, which the user said to trust. **FY2020 uses the listing's CLA** (a point has `basis: rate_listing_cla`);
  the base and the weight (equalized grand list) still come from the annual report, which prints them. If the
  listing has no row for a town the year is a gap, never the report's CLA.
- **Consequence to know about.** FY2010-FY2019 use the annual report's CLA from the same row (`basis:
  annual_report_cla`), which for those years is also one year ahead of the CLA that set the rate (rate x CLA of the
  year before clusters better by district in FY2011-FY2019: for example FY2019, 88 towns against 14). So the index
  has a one-year change in definition at FY2020, and the report-row CLA may be a year ahead for FY2010-FY2019. This was
  not changed because the report's printed "effective rate" is defined with its own row's CLA and because FY2007-FY2009
  are scanned reads. Using the lagged CLA throughout is possible if the user prefers (it would move Plymouth's FY2012
  spike to FY2013).

## Spending per pupil

AOE spending per equalized pupil from the tax-history warehouse: FY2007-FY2010, FY2012-FY2018, and FY2019 for some towns.
FY2011 and FY2020 have no AOE workbook; later years are not held. A gap carries the warehouse's reason. Nominal
dollars.
