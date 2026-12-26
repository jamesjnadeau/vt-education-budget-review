# Town enrollment projections through FY2034 (design)

Status: **draft, not approved.** Written 2026-12-26 against `origin/main` at `48f7870`. Nothing here is built. Figures come from `docs/town-projections/probe.py` unless another source is named.

## Intent

The AOE merger-tools RFP asks the Foundation Formula Calculator to "estimate impacts of enrollment changes, demographic shifts, and district configurations" (`intake/aoe-rfp/2026-08-rfp-8626-.../VT AOE District Imp Merger Tools RFP rev 8-10-26.txt`, line 180). Our foundation page computes FY2030 to FY2034 from today's student counts. It has no future counts. A merger committee comparing districts for 2034 is comparing 2026 students.

The owner wants projections **by town**, using the State's tools where they exist, to fill that RFP line (PR #148).

## Goals

1. For every town with students, projected long-term average daily membership (ADM) for FY2029 to FY2034, in the four bands the formula uses: prekindergarten, K-5, 6-8, 9-12.
2. Town projections add up to districts and to any merger group a user picks.
3. Every projection carries a range taken from how far the method missed on past years.
4. A public methodology page and a rerunnable backtest, so a district can check the method.
5. The foundation page and the combiner can run a future year on projected counts, beside today's.

## Non-goals and anti-goals

- No projections by school building, and none of total town population.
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
| Public school counts by grade, SY2004-SY2026 | `intake/aoe-enrollment/2026-dashboard/` | Where students attend, not where they live. Early years list some schools twice; `tools/src/small-sparse/enrollment.ts` already handles that. Academies are not in it. |
| Town ADM, SY2019-SY2023 | `warehouse/aoe-adm/` | Two groups only. Headed "K-6" and "7-12", but the first appears to include prekindergarten: on 173 towns the SY2023 total is 78,358, against 76,993 with prekindergarten and 69,492 without in SY2024. |
| Town ADM in four bands, SY2024-SY2026 | `warehouse/aoe-adm-subgroups/` | Some bands withheld in about 80 of 254 towns. |
| Long-term ADM in four bands, by town within district | `warehouse/aoe-weighting/fy2028.yaml` | 252 towns, no blanks, 79,076.4 in all. **Preliminary.** The FY2026 file has 253 towns and is the average of SY2024 and SY2025 (median gap 0.44%); its K-5 is the total less the other three bands. FY2027 has no town rows. |

The calculator files matter most: they give published bands for nearly every town, so nothing withheld has to be estimated.

**Kindergarten tracks births.** Statewide kindergarten was 94% to 99% of births six years before the school year's label in SY2022-SY2026.

**Backtest.** Typical (median) miss across towns, in percent:

| Method | SY21→23 | SY23→26 | SY19→23 | SY21→26 | SY20→26 | SY19→26 |
|---|---|---|---|---|---|---|
| No change | 6.0 | 6.2 | 7.0 | 9.0 | 9.6 | 10.9 |
| Town's own trend | 7.3 | 6.8 | n/a | 12.2 | n/a | n/a |
| County projection, by share (option 1) | 5.1 | 3.9 | 6.4 | 6.2 | 6.6 | 7.9 |
| Aged town by town (option 2) | 4.7 | 4.1 | 6.1 | 6.0 | 5.9 | 7.1 |
| **Half and half** | 5.0 | 3.9 | 5.8 | 5.3 | 5.8 | 6.3 |

- **Total students:** the cohort methods landed within 1.8% of the actual total in every window. "No change" was 3.5% to 9.3% too high.
- **Option 2 alone does not clearly beat option 1.** The half-and-half mix has the lowest miss in all four windows of four years or more, and is within 0.3 points of the best in the two shorter ones.
- **By size, five years out (SY21→26):** 80% of towns with 100-300 students were within 14.3%, and of larger towns within 8.6%.
- **Small towns stay noisy.** Four years out (SY19→23), 80% of towns under 100 students were within 25.6%. Later windows have only 6 or 7 such towns, because their bands are withheld.
- **Groups do better.** Supervisory union sums, SY19→23: typical miss 2.4%, against 4.3% for no change.

**Limits of the test.** The windows overlap, so they are not six independent trials, and all span the pandemic. The mix was chosen on the same windows it is scored on. Totals were tested; **the four bands were not**. Windows ending in SY2026 cover only the 167 town units with no withheld band.

**Statewide direction.** The same ratios take public K-12 from 68,199 in SY2026 to about 63,100 in SY2033, down 7.4%. With births after 2024 10% lower or higher, the drop is 9.3% or 5.5%.

## Constraints

- AGENT.md: vermont.gov files through `npm run vt:fetch`; public text at a 5th-grade reading level.
- Withheld cells are recorded as bounds and never solved.
- Raw files go to `intake/` with provenance, parsed records to `warehouse/`, computed results to `derived/` with `provenance.yaml`. `validate.ts` applies the `derived-municipality` schema to files under `derived/`, so a new directory needs its own route and schema.
- The FY2028 calculator is preliminary and is not shown on the site today.

## Approaches

1. **County projection split by each town's current share.** Simple and steady. Misses a town gaining or losing young families.
2. **Age each town forward from its own births and bands, with shared rates, tied to a larger total.** Picks up local births. More work, and noisier in larger towns.
3. **Each town's own rates by grade.** Closest to NESDEC. Needs a new AOE file by town and grade, mostly withheld in small towns; own-trend methods did worst in the test.

**Owner picked 2 (2026-12-26).** The test then showed that 2 alone roughly ties 1, so this design uses **2 averaged half and half with 1**. That change is mine and needs the owner's yes (question 1).

## The method

Units are towns as the Health Department reports births. Bennington ID with North Bennington, Barton ID with Orleans ID, Newbury with Wells River, and Essex Town with Essex Junction are each projected as one unit, then split by current share.

1. **Start** from each town's four bands in the AOE long-term calculator (question 2). A town in two districts is projected once; each district row gets the town's growth by band.
2. **Split bands into grades.** Prekindergarten to grade 6 follow the town's births; grades 7-12 follow the statewide grade mix.
3. **Move each grade up a year** with statewide grade-to-grade ratios over the last five years. Grade 8 to 9 is set to 1.0, because academy students leave the public school file but stay in ADM.
4. **Bring in new children** from town births: two thirds from the birth year six years before the school year's label, one third from the year before that. Multiply by the statewide kindergarten-to-births ratio (three years) and a town factor for families moving in or out after a birth. That factor is pulled toward the county's, more strongly for small towns (weight of 30 expected children).
5. **Births not yet known.** 2024 is the last published year. Later years use the 2022-2024 average, with 10% lower and higher as the low and high cases.
6. **Average** the aged result with the town's share of its county's projection.
7. **Convert to formula years.** The calculator's year is a two-year average, so each step forward is one formula year. FY2034 is six steps from FY2028.
8. **Range.** The 80th-percentile past miss for the town's size and the number of years ahead. Groups use the misses of groups of similar size, not the sum of town ranges.

District poverty and English-learner counts scale with projected students, holding today's shares. The page says that is an assumption.

## What people see

On the foundation page and the combiner, beside the year picker:

```
Student counts to use:  (o) Today's counts   ( ) Our projection for 2034

  Your group in 2034:  about 1,840 students  (today 1,990)
  Likely between 1,730 and 1,950. Four out of five past tests fell in a range this wide.
  How we worked this out
```

(Numbers invented for the sketch.) Today's counts stay the default, so existing links and figures do not change.

## Phases, each its own branch and PR

1. **Data and method.** Import births; build `derived/town-projections/`; a tested backtest report; the methodology doc. No page changes.
2. **Foundation page and combiner.** The switch above, the range, CSV and print.
3. **Town pages.** Projected students on each `/my/` town page.

**Gate for phase 1.** Over the six windows above, the shipped method must have a lower median miss than "no change" in every window, and no worse than option 1 in every window of four years or more. The probe passes this for totals. Phase 1 must also run it by band. Two windows support a band test: SY2024→SY2026 for all four bands, and SY2019→SY2023 for the two older groups. If a band fails, projected bands are the projected total at today's band mix, and the doc says so.

## My calls

- `vt:fetch` gets `www.healthvermont.gov` added by exact name. It is a State site on its own domain; the tool refuses it today.
- TypeScript in `tools/src/projection/`, like the other importers. `probe.py` is deleted once phase 1 reproduces its figures.
- The projection is an engine input labelled "our estimate", never a parameter and never `verified`.
- New AOE or Health Department files mean a rerun, not a redesign.

## Questions for the owner

1. **Half-and-half mix instead of option 2 alone?** Recommended: yes.
2. **Which starting counts?** Recommended: the preliminary FY2028 calculator, labelled preliminary and rerun when AOE certifies it. The alternative is the final FY2026 file: settled, but two years older.
3. **Towns under 100 students?** Recommended: show only a range, with no single number.
4. **What ships by 2027-01-15?** Recommended: phases 1 and 2, with phase 3 later.

## Left to the builder

File formats, module boundaries, rounding, the wording of page copy, chart or no chart, and how the share link stores the switch.
