# How we project each town's students

This is our estimate, not the State's. It says how many public school students are likely to live in each Vermont town from fiscal year 2029 to 2034.

- **Result:** `derived/town-projections/vt-town-projections.yaml`
- **Run it:** `npm run project:towns`
- **Code:** `tools/src/projection/`
- **Why it is built this way:** `docs/superpowers/specs/2026-12-26-town-enrollment-projections-design.md`

## What it says

Statewide, AOE's long-term count was 82,460 students in FY2026 and is 79,076 in its preliminary FY2028 file. We project about 71,350 in FY2034, 13.5% below FY2026. If births after 2024 run 10% lower or higher, that becomes about 69,590 or 73,110.

Of 248 places, 229 are projected to have fewer students in FY2034 than in FY2026 and 19 to have more.

## Words used here

- **SY2026** is the school year that ends in 2026.
- **Fiscal year N** counts students as the average of school years N-2 and N-1. That is how the funding formula counts, so FY2028 is SY2026 and SY2027.
- **Growth** is projected students divided by FY2026 students. A growth of 0.88 means 12% fewer.

## Is there a State tool?

We did not find one that is ready to use. Act 73 tells AOE to develop an enrollment projection model or adopt one (16 V.S.A. § 3442(11)). In March 2026 AOE was still asking its construction advisory board which to pick, and we found no answer in the June 2026 minutes or the December 2026 report. (We did not read every meeting's minutes.) The Commerce agency's town projections date from 2013 and stop at 2030.

So this uses the State's data with the usual method for school projections: follow each group of children up through the grades. If the State adopts a model, use that instead.

## What goes in

| Data | From | Used for |
|---|---|---|
| Births by town the mother lives in, 2009 to 2024 | Department of Health yearly reports (`npm run births:import`) | Children who will enter school |
| Public school students by grade, statewide, SY2004 to SY2026 | AOE dashboard file | How many move up from each grade to the next |
| Students by town in FY2026 and FY2028 | AOE long-term weighted count calculators | Where the projection starts, and what growth is measured from |
| Students by town, SY2019 to SY2026 | AOE yearly resident counts | Testing the method on past years |

The FY2028 file is **preliminary**.

Some places are projected together because the birth reports count, or used to count, them together: Bennington with North Bennington, Barton with Orleans, Newbury with Wells River, and Essex with Essex Junction, which got its own row in 2022. Each place in a pair gets the same growth.

## The steps

1. **Start** with each town's FY2028 students.
2. **Split them into single grades.** Prekindergarten to grade 5 follow the town's births. Older grades follow the statewide mix.
3. **Move each grade up a year**, using how statewide grades changed over the last five years. Grade 8 to 9 is set to no change: students who go on to an academy leave the public school file but still count in their town.
4. **Bring in new children** from the town's births. A kindergartner in SY2026 was born from September 2019 to August 2020, so two thirds of the group comes from 2020 births and one third from 2019. Some towns draw more families than their births suggest and some fewer. Each town's figure is adjusted for that, and a small town's adjustment is pulled toward its county's.
5. **Births we do not know yet** (2025 on) use the average of 2022 to 2024.
6. That gives the **aged** figure. Add it up for each county, and split the county total by each town's share of today's students. That gives the **share** figure.
7. **Average the two.** That is the projection. James Nadeau chose the average on 2026-12-26.

Both figures have the same total in every county. They differ only in how the county's change is split among its towns.

### The numbers we chose

| Number | What it does | Where |
|---|---|---|
| 5 years | Years of grade-to-grade change to average | `RATIO_WINDOW` |
| 3 years | Years of kindergarten-to-births to average | `KINDERGARTEN_WINDOW` |
| 30 children | A town expecting 30 young students is pulled halfway to its county | `PULL` |
| 0.15 | A little of the statewide age mix, so a year with no births does not empty a grade | `AGE_MIX_SHARE` |
| 10% | How far births are moved for the low and high cases | `BIRTH_CASES` |
| 1.6 times | A school counted this far above both years beside it is treated as counted twice | `DOUBLED_RATIO` |

AOE's 2017-18 file counts 10 schools twice. The grade-to-grade figures that touch that year leave those schools out.

## How far off has it been?

We ran the method from old years and compared it with what AOE later counted. Each figure below is the typical (median) miss for a town, in percent. "No change" means assuming every town keeps the students it has.

**Single school years**

| From, to | Places | No change | Share | Aged | **Average** |
|---|---|---|---|---|---|
| SY2021 to SY2023 | 247 | 6.0 | 5.1 | 4.6 | **5.1** |
| SY2023 to SY2026 | 167 | 6.2 | 3.8 | 4.0 | **3.9** |
| SY2019 to SY2023 | 248 | 7.0 | 6.5 | 6.3 | **6.2** |
| SY2021 to SY2026 | 167 | 9.0 | 5.9 | 5.7 | **5.4** |
| SY2020 to SY2026 | 167 | 9.6 | 6.6 | 5.7 | **5.9** |
| SY2019 to SY2026 | 167 | 10.9 | 7.4 | 7.1 | **5.7** |

**Two-year averages, four to six years ahead**

| From, to | Places | No change | Share | Aged | **Average** |
|---|---|---|---|---|---|
| FY2021 to FY2025 | 169 | 6.2 | 5.2 | 4.8 | **4.7** |
| FY2022 to FY2026 | 161 | 7.3 | 5.2 | 5.1 | **4.7** |
| FY2023 to FY2027 | 157 | 8.1 | 4.6 | 4.4 | **4.3** |
| FY2021 to FY2026 | 161 | 7.6 | 5.5 | 4.9 | **5.0** |
| FY2022 to FY2027 | 157 | 9.0 | 5.7 | 5.0 | **5.1** |
| FY2021 to FY2027 | 157 | 9.2 | 5.8 | 5.9 | **5.1** |

The statewide total was within 1.5% in every test. "No change" was up to 9.3% too high. One year ahead, the method is no better than "no change": from FY2022 to FY2023 it missed by 1.7% against 1.6%. All 25 tests are in the result file.

`npm run project:towns` runs these tests first. It writes nothing unless the method beats "no change" in every single-year test, does no worse than the share figure in every one of four years or more, and beats "no change" for prekindergarten.

**Prekindergarten is weak.** Keep each town's share of students in prekindergarten the same and the typical miss over two years is 14.3%, against 16.2% for "no change".

## The likely range

In past tests, about 4 out of 5 places landed within this much of the projection:

| Students today | 1 year | 2 | 3 | 4 | 5 | 6 years |
|---|---|---|---|---|---|---|
| Under 100 | 9% | 14% | 20% | 26% | 32% | 32% |
| 100 to 299 | 5% | 8% | 10% | 12% | 14% | 15% |
| 300 to 999 | 3% | 5% | 6% | 6% | 7% | 7% |
| 1,000 or more | 2% | 3% | 4% | 5% | 5% | 5% |

Towns and supervisory unions of the same size are tested together. For towns under 100 students, few past cases reach four or more years, so those cells are filled in from steadier ones. **Do not show a single number for a town under 100 students.** Show the range.

## What it cannot see

- New housing, a school closing, or families choosing another school.
- Single schools. AOE's town counts are by where students live, not where they go.
- Poverty and English learner counts. Anyone who uses those is assuming they stay the same share of students.

The tests have limits too:

- They overlap, so they are not separate proofs. All but one of the single-year tests include the first pandemic years.
- The average was picked using the same years it is tested on, so expect real misses to be somewhat larger.
- Tests that end in 2024 or later cover fewer places, because AOE withholds small counts. We never work out a withheld count. The places left out are mostly small.
- The tests know some things a real projection would not. They use the births that really happened after each start year, and a prekindergarten entry rate taken from FY2026 counts. By FY2034, prekindergarten and the early grades rest on births not yet published, so expect a larger miss.

## When to run it again

**AOE certifies or re-posts the FY2028 counts.** Run `npm run weighting:import`, then `npm run project:towns`.

**The Department of Health posts births for 2025.** Add the report's address to `REPORTS` in `tools/src/cli/births-import.ts`, run `npm run births:import`, then `npm run project:towns`. The import stops if the towns do not add up to their county, the counties do not add up to the State, or the columns have changed.

**Either way:**

1. Tests that pin exact figures will fail. Check that each change makes sense before updating it.
2. Update the figures on this page.
3. Raise `ALGORITHM_VERSION` in `tools/src/projection/output.ts` only if the method itself changed.
