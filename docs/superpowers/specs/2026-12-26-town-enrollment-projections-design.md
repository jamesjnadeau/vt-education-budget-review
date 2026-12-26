# Town enrollment projections through FY2034 (design)

Status: **approved by the owner 2026-12-26.** Written 2026-12-26 against `origin/main` at `48f7870`, revised the same day after a builder check. Nothing here is built.

Figures come from the throwaway scripts in `docs/town-projections/`: `probe.py` (the main backtest), `bands.py` (by grade band, and the SY2018 fix), `twoyear.py` (two-year averages), `method.py` (the final method end to end) and `gate.py` (the approved gate). SY2026 means the school year ending in 2026. Fiscal year N's long-term count averages school years N-2 and N-1.

## Intent

The AOE merger-tools RFP asks the Foundation Formula Calculator to "estimate impacts of enrollment changes, demographic shifts, and district configurations" (`intake/aoe-rfp/2026-08-rfp-8626-.../VT AOE District Imp Merger Tools RFP rev 8-10-26.txt`, line 180). Our foundation page and combiner work out FY2030 to FY2034 from one set of student counts. In the combiner those are FY2026 counts, which average SY2024 and SY2025. A merger committee looking at 2034 is looking at students from eight formula years earlier.

The owner wants projections **by town**, using the State's tools where they exist, to fill that RFP line (PR #148).

## Goals

1. For every town with students, projected long-term average daily membership (ADM) for FY2029 to FY2034: the total, and the prekindergarten part. Those are the two student counts the foundation formula uses, besides poverty and English learners (`model/src/foundation-payment.ts`).
2. Town projections add up to districts and to any merger group a user picks.
3. Every projection carries a range taken from how far the method missed on past years.
4. A public methodology page and a rerunnable backtest, so a district can check the method.
5. The foundation page and the combiner can run FY2030 to FY2034 on projected counts, beside today's.

## Non-goals and anti-goals

- No projections by school building, by single grade, or for the K-5, 6-8 and 9-12 bands. The foundation formula gives those bands no weight.
- No projection of total town population.
- No effect from new housing, school closings, or school choice. The page says so.
- Not a replacement for a district's own NESDEC or demographer study.
- Anti-goal: a small-town figure that looks exact.
- Anti-goal: revealing or solving for a count AOE withheld.
- Anti-goal: presenting this as the State's model.

## What the recon found

**State tools.** Act 73 tells AOE to develop a formal enrollment projection model or use an existing one (16 V.S.A. § 3442(11)). AOE asked its construction advisory board in March 2026 which model to adopt in rule. I found no answer in the June minutes or the December 2026 report; not every meeting's minutes were read. The Commerce agency's town projections date from 2013 and stop at 2030. So we use the State's data and the standard cohort method, and swap in the State's model if one is adopted.

**Data on file or public**

| Data | Where | Limits |
|---|---|---|
| Births by town of residence, 2009-2024 | Health Department annual vital statistics PDFs (healthvermont.gov) | Not in the repo. All 16 years parse and match all 14 county totals. The 2005-2008 PDFs gave no text. |
| Public school counts by grade, SY2004-SY2026 | `intake/aoe-enrollment/2026-dashboard/` | Where students attend, not where they live. Academies are not in it. Early years repeat some schools' rows, which `tools/src/small-sparse/enrollment.ts` collapses. **SY2018 also has 10 schools with doubled counts inside one row** (U-32 reads 749, 1,366, 724 across SY2017-SY2019), about 2,058 students too many; nothing catches that today. |
| Town ADM, SY2019-SY2023 | `warehouse/aoe-adm/` | Two groups only. Headed "K-6" and "7-12", but the first appears to include prekindergarten: on 173 towns the SY2023 total is 78,358, against 76,993 with prekindergarten and 69,492 without in SY2024. |
| Town ADM in four bands, SY2024-SY2026 | `warehouse/aoe-adm-subgroups/` | Some bands withheld in about 80 of 254 towns. SY2026 is marked preliminary. |
| Long-term ADM, by town within district | `warehouse/aoe-weighting/` | FY2026: 253 towns, the average of SY2024 and SY2025 (median gap 0.44%). FY2028: 252 towns, no blanks, 79,076.4 in all, **preliminary**. FY2027 has no town rows. |

The calculator files give published totals and prekindergarten for nearly every town, so nothing withheld has to be estimated.

**Kindergarten tracks births.** Statewide kindergarten was 94% to 99% of births six years before the school year's label in SY2022-SY2026.

**Backtest, total students.** Typical (median) miss across towns, in percent:

| Method | SY21→23 | SY23→26 | SY19→23 | SY21→26 | SY20→26 | SY19→26 |
|---|---|---|---|---|---|---|
| No change | 6.0 | 6.2 | 7.0 | 9.0 | 9.6 | 10.9 |
| Town's own trend | 7.3 | 6.8 | n/a | 12.2 | n/a | n/a |
| Split by share (option 1) | 5.1 | 3.9 | 6.4 | 6.2 | 6.6 | 7.9 |
| Aged town by town (option 2) | 4.7 | 4.1 | 6.1 | 6.0 | 5.9 | 7.1 |
| **Half and half** | 5.0 | 3.9 | 5.8 | 5.3 | 5.8 | 6.3 |

- **Statewide total:** the cohort methods landed within 1.8% in every window. "No change" was 3.5% to 9.3% too high.
- **Option 2 alone does not clearly beat option 1.** Half and half has the lowest miss in all four windows of four years or more, and is within 0.3 points of the best in the two shorter ones.
- **By size, five years out (SY21→26):** 80% of towns with 100-300 students were within 14.3%, and of larger towns within 8.6%.
- **Small towns stay noisy.** Four years out (SY19→23), 80% of towns under 100 students were within 25.6%. Later windows have only 6 or 7 such towns, because their bands are withheld.
- **Groups do better.** Supervisory union sums, SY19→23: typical miss 2.4%, against 4.3% for no change.
- **On two-year averages,** which is how the formula counts, the methods are closer: half and half 3.1, 4.0 and 4.4 in three windows two or three years long; option 1 3.2, 3.8 and 4.8; no change 3.2, 4.4 and 5.1. Longer two-year windows were not run.

**Backtest, prekindergarten (SY24→26, 157 town units).** No method is good. No change missed by 16.1, option 2 by 16.6, option 1 and half and half by 17.4, and the cohort methods came out 12.7% too low statewide. **Holding each town's prekindergarten share of its total did best, at 14.5.** The design uses that.

**Final method, run end to end (after approval, while planning).** This adds the SY2018 fix and the fitted prekindergarten rate, which the tables above lack.

| Window | No change | Option 1 | Option 2 | Half and half |
|---|---|---|---|---|
| SY21→23 | 6.04 | 5.11 | 4.62 | 5.07 |
| SY23→26 | 6.22 | 3.83 | 4.01 | 3.93 |
| SY19→23 | 7.00 | 6.46 | 6.26 | 6.19 |
| SY21→26 | 9.03 | 5.89 | 5.70 | 5.38 |
| SY20→26 | 9.58 | 6.63 | 5.67 | 5.89 |
| SY19→26 | 10.89 | 7.40 | 7.08 | 5.66 |

**Half and half passes the gate below in every window.** On two-year averages, over the six windows four to six years long, it beats option 1 in all six; the mean miss is 4.8 against 5.3.

**Correction (2026-12-26, found while building).** An earlier version of this table had the option 1 and option 2 columns swapped, because `method.py` and `gate.py` printed them under each other's names. That made half and half look as if it failed SY20→26. The owner was told so and chose half and half anyway; the choice stands, and it needs no exception to the rule.

Statewide, long-term ADM goes from 82,460 in FY2026 to 79,076 in FY2028 (AOE's preliminary count) and about 71,350 in FY2034, 13.5% below FY2026. Births after 2024 10% lower or higher give 69,590 or 73,110. Both methods give the same statewide total.

**Limits of the test.** The windows overlap, so they are not independent trials, and all but SY23→26 span the first pandemic years. Half and half was chosen on the same windows it is scored on. Windows ending in SY2026 score against preliminary counts, for the 167 town units with no withheld band. Every window used births already known; by SY2033, prekindergarten to grade 2 rest on births not yet published.

**Statewide direction.** The same ratios take public K-12 from 68,199 in SY2026 to about 63,100 in SY2033, down 7.4%. With births after 2024 10% lower or higher, the drop is 9.3% or 5.5%.

## Constraints

- Public text at a 5th-grade reading level (AGENT.md).
- Withheld cells are recorded as bounds and never solved.
- Raw files go to `intake/` with provenance, parsed records to `warehouse/`, computed results to `derived/` with `provenance.yaml`. `validate.ts` applies the `derived-municipality` schema to files under `derived/`, so a new directory needs its own route and schema.
- The FY2028 calculator is preliminary and is not shown on the site today.
- `buildFoundation` takes one set of counts for all five years, and the formula payment and the transition gap are worked out once, outside the year loop. Projected counts need an engine change.

## Approaches

1. **Split by share.** Each county's projected total, divided by each town's current share. Simple and steady. Misses a town gaining or losing young families.
2. **Age each town forward** from its own births and counts, with shared rates. Picks up local births. More work, and noisier in larger towns.
3. **Each town's own rates by grade.** Closest to NESDEC. Needs a new AOE file by town and grade, mostly withheld in small towns; own-trend did worst in all three windows where it was tested.

**Owner picked 2 (2026-12-26).** The test then showed that 2 alone roughly ties 1, so this design uses **2 averaged half and half with 1**. The owner agreed the same day (decision 1).

## The method

Units are towns as the Health Department reports births. Bennington ID with North Bennington, Barton ID with Orleans ID, Newbury with Wells River, and Essex Town with Essex Junction are each projected as one unit, then split by current share.

1. **Start** from each town's counts in the preliminary FY2028 AOE long-term calculator (decision 2).
2. **Spread the counts over grades.** Prekindergarten and K-5 follow the town's births. Grades 6-8 and 9-12 follow the statewide grade mix inside each band.
3. **Move each grade up a year** with statewide grade-to-grade ratios over the last five years, leaving out the doubled SY2018 rows. Grade 8 to 9 is set to 1.0, because academy students leave the public school file but stay in ADM.
4. **Bring in new children** from town births: two thirds from the birth year six years before the school year's label, one third from the year before that. Multiply by the statewide kindergarten-to-births ratio (three years) and a town factor for families moving in or out after a birth. That factor is pulled toward the county's, more strongly for small towns (weight of 30 expected children). Prekindergarten entry rates are fitted from the statewide counts, not the placeholder numbers in `probe.py`.
5. **Births not yet known.** 2024 is the last published year. Later years use the 2022-2024 average, with 10% lower and higher as the low and high cases.
6. **Split-by-share figure.** Add up the aged towns in each county, then divide that sum by each town's current share. There is no separate county forecast.
7. **Average** the aged figure and the split-by-share figure. That is the town's projected total.
8. **Prekindergarten** is the projected total times the town's current prekindergarten share.
9. **Formula years.** The start is a two-year average, so births and ratios are averaged over the same two years and each step is one formula year. FY2034 (SY2032 and SY2033) is six steps from FY2028 (SY2026 and SY2027).
10. **Range.** The 80th-percentile past miss for the town's size and the years ahead, scored on two-year averages where the data allow, and widened to cover the low and high birth cases. Size classes with too few towns are pooled. Groups use the misses of groups of similar size, not the sum of town ranges.

**From towns to districts.** The published output is each town's **growth factor**: its projected total divided by its FY2026 total. The combiner multiplies the FY2026 district rows it already uses by that factor. The same factor scales prekindergarten, poverty and English-learner counts, since each holds its share. So the district list stays as it is, a town in two districts gets one factor, and "today" on the page means the same counts as now.

## What changes in the engine and pages

- `FoundationInputs` gets optional counts for each year. Each year then has its own formula payment, cap and per-pupil extra spending. The transition gap uses FY2030's payment, as Act 170 Sec. 80 defines it. With no yearly counts, results stay exactly as today, pinned by the existing tests.
- Projected counts feed the foundation card only. Today's rate keeps today's counts.
- Poverty and English-learner counts keep their share of total students: the box value divided by today's total, times the projected total. The page says this is an assumption.
- The range shows on the student-count line only. The dollar figures use the middle projection, and the page says so.
- The card's notes about which years are "at least" rely on 2034 having the same counts as 2033 (`foundation-card.ts`). They must be rechecked, along with the note on the § 4010(e) floor, because falling counts make that floor more likely to apply.

## What people see

Beside the 2030 to 2034 slider:

```
Student counts to use:  (o) Today's counts   ( ) Our projection

  Your group in 2034:  about 1,840 students  (today 1,990)
  Likely between 1,730 and 1,950. In past tests, about 4 out of 5 landed in a range this wide.
  How we worked this out
```

(Numbers invented for the sketch.) The switch applies to all five years. Today's counts stay the default, so existing links and figures do not change.

## Phases, each its own branch and PR

1. **Data and method.** Import births; flag the doubled SY2018 rows; build `derived/town-projections/`; a tested backtest report; the methodology doc. No page changes.
2. **Engine, foundation page and combiner.** The yearly counts and the switch above, the range, CSV and print.
3. **Town pages.** Projected students on each `/my/` town page.

**Gate for phase 1.** Over the six windows above, the shipped method for total students must have a lower median miss than "no change" in every window, and no worse than option 1 in every window of four years or more. The probe passes this. Phase 1 reruns it with the SY2018 fix, and adds the longest two-year windows the data allow. If half and half fails, ship option 1 and tell the owner. Prekindergarten must beat "no change" on SY24→26.

## My calls

- The birth importer downloads from healthvermont.gov itself, as the Census importer does for census.gov. `vt:fetch` and its vermont.gov-only rule stay as they are.
- TypeScript in `tools/src/projection/`, like the other importers. The scripts in `docs/town-projections/` are deleted once phase 1 reproduces their figures.
- The projection is an engine input labelled "our estimate", never a parameter and never `verified`.
- New AOE or Health Department files mean a rerun, not a redesign.

## Owner decisions (2026-12-26)

The owner accepted all four recommended defaults.

1. **Method:** half and half of options 1 and 2, not option 2 alone.
2. **Starting counts:** the preliminary FY2028 calculator, labelled preliminary, rerun when AOE certifies it.
3. **Towns under 100 students:** show only a range, with no single number.
4. **By 2027-01-15:** phases 1 and 2. Phase 3 (town pages) comes later.

## Left to the builder

File formats, module boundaries, rounding, the wording of page copy, chart or no chart, and how the share link stores the switch.
