# Questions for the Agency of Education about weighted pupil counts (LTWADM)

> **DRAFT - not sent; for James Nadeau to review.**
> Nothing in this file has been sent to anyone. Names, addresses and contact details are placeholders.
> The notes for James at the end must be deleted before sending.

**To:** [AOE School Finance team / LTWADM contact - name and address to fill in]
**Cc:** [optional: Vermont Department of Taxes, Property Valuation and Review - see the separate letter]
**From:** James Nadeau, [title / affiliation], [email], [phone]
**Date:** [date sent]
**Subject:** Questions on how LTWADM is counted, FY2025 to FY2028, and a few data requests

---

Dear [name],

I run a public project that rebuilds Vermont's education tax rates from the State's own published files and checks each step against the statutes. The project is at https://vermont-school-budgets.org/ and its code and data are public at https://github.com/jamesjnadeau/vt-education-budget-review.

Secretary Saunders' statement of December 11, 2026 invited scrutiny of the Agency's work. In that spirit, we went through every step of the weighted pupil count (LTWADM) for FY2025 to FY2028, using the Agency's files and the statute text. Our full write-up is in the repository at `docs/law-and-aoe-audit/`. This letter lists the points where we could not match the Agency's method to the words of the law, or where we could not tell which rule the Agency uses. We may have misread some of them. We would be grateful for corrections.

All figures below come from scripts in that write-up. Each one names the file that holds the output, so you can re-run it. Figures for FY2028 come from the Agency's **preliminary FY2028 LTWADM calculator dated December 18, 2026**, which is not yet certified.

## What checks out

We want to say first what we could confirm.

- The preliminary FY2028 calculator now averages two years of poverty and English-learner counts on all 327 town rows.
- Our independent rebuild of the FY2028 count matches the Agency's figure for all 148 districts, to within 0.03 of a pupil (`docs/law-and-aoe-audit/scripts/membership/rebuild_check.dec18.out`).
- The Agency's totals add up from town rows to districts to the statewide figure: 142,564.12 for FY2026 (122 of 122 districts) and 138,182.75 for FY2028 (148 of 148) (`repro.dec18.out`).
- The grade weights (−0.54, 0.36, 0.39) match the statute on every row, within 0.02 (`repro4.dec18.out`).
- The small-school weight reproduces from the Agency's own school table for 145 of 148 FY2028 districts (`repro2.dec18.out`). Of the three that do not, Newport Town is point 4 below. Jay and Westfield each get a small-school weight but have no row in the school table, which fits a split of their joint school; we have not found how it is split (our write-up, MEMBERSHIP-11).

## Points and questions

### 1. Poverty and English-learner counts: one year instead of a two-year average (FY2025 to FY2027)

- **What the law says.** 16 V.S.A. § 4010(d): "the Secretary shall compute the weighting count by using the long-term membership, as defined in subdivision 4001(7) of this title, in that category" (`model/statute/2026-11-29/16-vsa-4010.txt`, lines 67–69). § 4001(7)(A) defines long-term membership as the "average of the district's average daily membership ... over two school years, the latter of which is the current school year" (`model/statute/2026-12-16/16-vsa-4001.txt`, lines 96–99).
- **What the Agency did.** The Agency's statement says the calculation "incorrectly used a single year of students meeting the federal poverty level (FPL) criteria and English learners (EL), rather than the two-year average required under state law" (`intake/aoe-guidance/2026-12-11-ltwadm-calculation-error/press-release.txt`, line 138), and that the error "was also present in LTWADM calculations for FY25, FY26, and FY27" (line 155). We thank the Agency for saying so plainly.
- **Size, as the audit scripts measured it** (`docs/law-and-aoe-audit/scripts/membership/repro2.dec18.out`). These are the poverty and English-learner weights only:
  - **FY2026:** a two-year average gives 332.59 fewer weighted pupils statewide. 52 districts go up and 68 go down; 64 districts move by more than 1%. The largest moves are Orange Southwest (+82.86, or +5.99%) and Addison Central (−133.15, or −4.85%).
  - **FY2027:** 60.33 fewer statewide. 55 districts go up and 65 go down; 53 move by more than 1%. The largest rise is Barre (+87.48). This fits the Agency's finding of "a minimal change in statewide LTWADM" for FY27 (press release, line 156), while showing that single districts move more.
  - **FY2025:** we cannot size it, because we do not have the SY2022-23 counts (see data request 1).
  - **FY2028, for comparison** (preliminary calculator, December 18): the two-year average gives 754.67 more weighted pupils statewide than one year would (`repro.dec18.out`).
- **Questions.**
  - (a) Do these FY2026 and FY2027 sizes match the Agency's own figures? If not, where do our methods differ?
  - (b) The statement promises a public analysis of "district-level impacts" on prior years (line 168). Will it cover FY2025, FY2026 and FY2027, and is there a date for it?

### 2. Sparsity: land area, or land and water?

- **What the law says.** Sparsity is "measured by the number of persons per square mile residing within the land area of the geographic boundaries of the district" (§ 4010(b)(2)(A), `16-vsa-4010.txt`, lines 30–32; the same words appear in (d)(4) and (d)(5), lines 80–84 and 89–92).
- **What the Agency did.** The calculation guide divides by "VCGI district Area (square miles)" (`intake/aoe-guidance/ltwadm-calculation-steps/edu-calculation-steps-for-long-term-weighted-average-daily-membership.pdf`, page 2). In the FY2028 calculator, 278 of 291 town areas are closer to land plus water than to land alone (`repro2.dec18.out`). For example, South Hero's density is 37.18 with lake water counted and 115.72 on land alone (`repro3.dec18.out`).
- **The Agency's other file uses land only.** The State Board file "Schools Sparsity and Population Density 2025" (October 10, 2025; `intake/sbe/2025-10-10-schools-sparsity-pop-density/`) describes its area column as "The total land area of the geographic area, measured in square miles. Does not include water." Its density equals population ÷ land area for 256 of 256 municipalities (audit foundation appendix, FOUNDATION-7, re-checked for this letter). That file applies the same statutory words: its data dictionary quotes the "sparse area" definition of 16 V.S.A. § 4019(a)(3) "as passed in Act 73 of 2025" ("within the land area of the geographic boundaries", sheet DataDictionary; `intake/vt-legislature/2025-acts/ACT073 As Enacted.txt`, lines 3825–3831). Act 170 of 2026 keeps those words in § 4019(a)(4) (`intake/vt-legislature/2026-acts/ACT170 As Enacted.txt`, lines 3428–3434).
- **Size, as the audit scripts measured it** (`repro3.dec18.out`). On land alone, using the Agency's own FY2028 population figures (preliminary calculator, December 18), six lakeside districts would lose 281.53 weighted pupils in total: Quarry Valley −65.67, Addison Northwest −95.75, South Hero −36.00, Champlain Islands −30.61, North Country Junior High −27.22 and Alburgh −26.29. For past years, land plus water reproduces the Agency's sparsity band for 121 of 122 districts in FY2026 (July 1, 2023 population) and 114 of 115 in FY2027 (July 1, 2024); land alone reproduces 116 and 108 (`tools/src/aoe/sparsity/band-check.test.ts`).
- **How our site handles it.** Our project follows the Agency's practice (land plus water) when it combines districts, by the owner's decision, so that our figures match the Agency's. Our sparsity page shows both measures.
- **Question.** Which area does the Agency intend for the LTWADM sparsity and small-school weights: land only, as the statute and the State Board file read, or land and water, as the calculator does? If water is included on purpose, what is the reading of "land area" behind it?

### 3. Small-school weight: which two enrollment years?

- **What the law says.** "'average two-year enrollment' means the average enrollment of the two most recently completed school years, and 'enrollment' means the number of pupils who are enrolled in a school operated by the district on October 1" (§ 4010(b)(3)(B), `16-vsa-4010.txt`, lines 45–48). The count is determined "On or before the first day of December during each school year" (§ 4010(b), line 17).
- **What the Agency did.** The FY2028 calculator averages the columns headed "FY26, fall 25" and "FY27 fall 26" (sheet ModelData, cells DW14 and DX14). Its instructions call them "Oct. 1 Enrollment (prior yr)" and "Oct. 1 Enrollment (current yr)" (sheet INSTRUCTIONS, D26–D27). At a December 2026 determination, the 2026-27 school year has started but is not finished. We read "most recently completed" as SY2024-25 and SY2025-26 for FY2028.
- **Size, as the audit scripts measured it.**
  - The Agency's years reproduce its published small-school weights much better than the statute's years: FY2027, 71 of 74 districts against 28 of 74 (`repro.dec18.out`); FY2026, 37 of 53 against 8 of 53 (`repro3.dec18.out`). So we believe we have the Agency's method right.
  - **FY2028** (preliminary calculator, December 18): using the two completed years would lower the small-school weight from 1,385.78 to 1,313.09 statewide (−72.69) and change 53 of 74 eligible districts. Two of those 53, Jay (−6.94) and Westfield (−6.61), change only because our method cannot place their joint school's pupils (see "What checks out"), so about 13.55 of the −72.69 is ours, not the Agency's. The largest changes are Taconic & Green −39.39, Orleans Central −25.40, Twinfield −17.15 and Mountain Views +16.63 (`repro2.dec18.out`). Our completed-year counts come from the Agency's enrollment dashboard. For fall 2025 they equal the calculator's own column for only 202 of 292 schools (`repro2.dec18.out`), so treat this size as approximate.
  - **FY2026:** about −111.59 statewide (`repro.dec18.out`; this uses the FY2028 school-to-district map, so treat it as approximate).
- **Question.** Is there a reading of "two most recently completed school years" that includes the current year, or a rule elsewhere that we have missed?

### 4. Newport Town: small-school weight above the density limit

- **What the law says.** The small-school weight applies only "If the number of persons per square mile residing within the land area of the geographic boundaries of a school district as of July 1 of the year of determination is 55 or fewer" (§ 4010(d)(5), `16-vsa-4010.txt`, lines 89–92).
- **What the Agency did.**
  - **FY2028** (preliminary calculator, December 18): Newport Town's density is 59.3 in the Agency's own column (ModelData row 302, column BU). The calculator puts Newport Town in the 55-to-100 sparsity band, and also gives it a small-school weight of 19.53 (AB302 = 93 pupils, AC302 = 19.53). This is unchanged in `warehouse/aoe-weighting/fy2028.yaml`, lines 1658–1696: sparsity 9.83 on 140.39 long-term pupils (the 0.07 band), small-school weight 19.53, density 59.3.
  - **FY2027:** Newport Town's sparsity weight is 10.26 on 146.56 pupils, which is the 0.07 rate for districts at 55 or more. Yet it also has a small-school weight of 20.27, out of 296.84 weighted pupils, about 6.8% (`warehouse/aoe-weighting/fy2027.yaml`, lines 241–248).
- **Size, as the audit scripts measured it** (`repro3.dec18.out`). Across FY2026 to FY2028, Newport Town is the only district with a small-school weight while in the 55-and-over band. The weight is 19.53 of 278.88 weighted pupils in FY2028 and 20.27 of 296.84 in FY2027. A larger pupil count lowers per-pupil spending, and so the town's tax rate.
- **Question.** Is there a reason Newport Town qualifies, for example a different population or area figure for the small-school test? If not, will the final FY2028 count correct it, and will FY2027 be reviewed?

### 5. Act 84 tax-rate decreases rest on the one-year FY2025 count

- **What the law says.** Act 84 of 2024, Sec. 3(a)(3)–(4), bases each district's decrease on its share of "the long-term weighted average daily membership for fiscal year 2025 using the funding formula created by 2022 Acts and Resolves No. 127" (`model/statute/2026-10-22/act-2024-084-secs-3-5.txt`, lines 52–64). The decreases phase out at 80, 60, 40 and 20 percent in FY2026 to FY2029 (Act 183 of 2024, Sec. 16, `model/statute/2026-10-22/act-2024-183-secs-16-17-25.txt`, lines 47–69).
- **What the Agency did.** The Agency's worksheet "FY25 to FY29 Act 127 Tax Rate Discount by District" (February 8, 2024; `intake/aoe-guidance/2024-02-08-act-84-tax-rate-discount/`) uses a column "FY25 Act 127 Final LTW ADM". For all 39 districts on it, that column equals the FY2025 weighted pupil count in the Agency's FY2025 spending file (`warehouse/aoe-edspend/fy2025.yaml`). That is the FY2025 count the Agency now says used one year of poverty and English-learner counts. The worksheet's header describes it as "Act 127 weighting applied to 2-year average daily membership, economic disadvantage, English language learners, sparsity, and small schools." We may be reading that header wrongly. We are not sure whether "2-year" is meant to cover the poverty and English-learner counts too.
- **Size.** The worksheet is internally consistent (`docs/law-and-aoe-audit/scripts/tax/act84_check.out`): one statewide ratio reproduces all 39 percentages, and the FY2026 to FY2029 columns follow from FY2025. We could not size the effect of a two-year FY2025 count on the decreases without the SY2022-23 counts (data request 1).
- **Questions.** Will the Agency recompute the FY2025 shares under Act 84 Sec. 3(a) once the FY2025 count is corrected? If any district's whole-cent decrease changes, how would that be handled for FY2026 to FY2029?

### 6. Unorganized towns and gores: one year "per statute" - which statute?

- **What the law says.** § 4001(10): "'School district' means ... a unified union district, or an unorganized town or gore" (`16-vsa-4001.txt`, lines 106–108). § 4001(7) gives every school district a two-year average (lines 96–101). The rules we found that name these towns are about money, not counting: § 4011(c), on payment ("An unorganized town or gore shall receive an amount equal to its per pupil education spending for that year for each student", `model/statute/2026-12-16/16-vsa-4011.txt`, lines 45–48), and § 4031(a), which sets their spending adjustment at one for the tax rate (`model/statute/2026-12-20/16-vsa-4031.txt`, lines 11–12).
- **What the Agency did.** The guide says unorganized towns and gores "for purposes of weighted pupils are a single year of ADM from the most recently available ADM per statute" (guide, page 1). In the FY2028 calculator, Buels Gore's long-term count is 5, its FY2027 average daily membership; its FY2026 membership was 4, so a two-year average would give 4.5. In the FY2026 weighting file its long-term count was 3, its FY2025 membership; with FY2024's 4, a two-year average gives 3.5.
- **Size.** Small. All unorganized towns and gores together carry 7.92 of 142,564.12 weighted pupils in FY2026: Buels Gore 5.23, Ferdinand 1.54 and Somerset 1.15 (`repro3.dec18.out`). We raise it as a question of method, not of size.
- **Question.** Which statute does the guide mean by "per statute"?

### 7. What goes into the poverty count, and corrections to the calculation guide

- **What the law says.** The poverty count uses "the highest number of pupils in the district: (i) that meet this definition under the universal income declaration form; or (ii) who are directly certified for free and reduced-priced meals" (§ 4010(b)(1)(E), `16-vsa-4010.txt`, lines 25–28).
- **What the Agency did.** The FY2028 calculator says "(the higher of Universal Income Declaration or FRL Direct Cert)" (INSTRUCTIONS F21), which matches the statute. The guide names a third source, "the National School Lunch Program form", and says the Agency uses "10 categories of National School Lunch Program eligibility" at the student level (guide, page 2).
- **Size, as the audit scripts measured it** (`repro.dec18.out`). We compared the town poverty counts in the Agency's FY2026 weighting file with the SY2024-25 free-and-reduced-lunch counts by town that the Agency sent us in answer to a records request (`warehouse/aoe-adm-subgroups/town-sy25.yaml`). They match exactly for only 90 of 281 town rows. Another 60 are within 2, and 131 differ by more; Middlebury, for example, is 346.91 against 316.91. So the two are not the same series, and we cannot tell how the weighting count is built.
- **Questions.**
  - (a) Is the "higher of" test applied per district, as § 4010(b)(1)(E) reads, or per student across categories?
  - (b) Are students who qualify only through the National School Lunch Program form counted?
- **The calculation guide.** The guide online (issued August 22, 2024) has the same file hash as the copy we saved, so it has not been revised. The Agency's spreadsheets get most of the following right; we list them in case the guide is being reissued:
  1. The Step 1 formula is written for "FY20XX" but hard-codes "FY23 EC Phantoms" and "FY24 EC Phantoms" (page 1).
  2. It adds early-college "phantom" pupils to average daily membership without citing a rule; § 4001(1) does not mention them. The calculator's Early College sheet cites 16 V.S.A. § 946 (cell B15). § 946(c)(3) keeps early-college students out of average daily membership but lets a district count those above five percent of its grade 12 residents (`model/statute/2026-12-20/16-vsa-946.txt`, lines 30–38), which fits the guide's "decline of greater than 5% of 12th graders". The guide could cite it.
  3. Unorganized towns and gores on one year "per statute" (page 1; point 6 above).
  4. The pre-K weight is written as "X (.54)", positive; the statute says "negative 0.54" (`16-vsa-4010.txt`, line 72). The spreadsheets apply −0.54.
  5. "Elementary K to 5 = 2-year avg LT ADM X 1" is listed as a weight. The statute gives kindergarten to grade 5 no weight (lines 70–74), and adding it to the sum would count those pupils twice. The spreadsheets use 0.
  6. The poverty and English-learner formulas use one year: "FY20XX 20 day census FPL ADM × 1.03" and the same for ELL (page 2; point 1).
  7. A third poverty source, the National School Lunch Program form (page 2; this point).
  8. English learners: "Federal monitoring is not counted" and student matching to WIDA data (page 2). The statute's EL pupils are those "identified as English learners through the screening protocols required under 20 U.S.C. § 6823(b)(2)" (§ 4010(a)(1) refers to § 4013; § 4013(a)(3), `model/statute/2026-12-20/16-vsa-4013.txt`, lines 17–18). The guide could say how its rules follow from that definition.
  9. Sparsity divides by "VCGI district Area" (page 2; point 2).
  10. The population year is stated for FY2025 only (page 2; point 8).
  11. The small-school step says "2 year avg enrollment > 100 = ... X .21" (page 3). The statute says "fewer than 100" (line 94). The spreadsheets apply under 100.
  12. The guide does not say which two enrollment years the small-school weight uses (page 3; point 3).
  13. It does not mention hold harmless or rounding. Its title describes the count "for a supervisory union/supervisory district" (page 1), while the statute computes it for each school district.

### 8. Which population year does the sparsity density use?

- **What the law says.** Density is measured "as of July 1 of the year of determination" (§ 4010(b)(2)(A), `16-vsa-4010.txt`, line 32), and "shall be based on the best available U.S. Census data as provided to the Agency of Education by the Vermont Center for Geographic Information" (lines 36–37).
- **What the Agency did.** The guide says: "For FY25 LTW ADM, town populations are census 2020 data updated for 2022" (page 2). The FY2028 calculator labels its population column "2025 census" (ModelData BR15; also `warehouse/aoe-weighting/fy2028.yaml`, `population_basis: 2025 census`). Both fit a rule of "fiscal year minus three". We assume that rule for FY2026 and FY2027 too (July 2023 and July 2024). It is a sensible reading of "best available", because the Census Bureau publishes each July 1 estimate the following spring.
- **Size.** Small, and the sparsity bands barely tell the years apart. Measuring area as the State Board file's land plus Census water, the July 1, 2023 estimate reproduces 121 of 122 FY2026 bands (the one miss is Oxbow, at 55.06) and the July 1, 2024 estimate 114 of 115 FY2027 bands (Oxbow again, at 55.30). One district tells the years apart: Newport Town fits its FY2026 band only on the 2023 estimate (51.8) and its FY2027 band only on the 2024 estimate (55.6) (`tools/src/aoe/sparsity/band-check.test.ts`). The 2021 and 2022 estimates also give 121 of 122 for FY2026, and the 2024 estimate 120.
- **Question.** Please confirm which July 1 population estimate the Agency used for FY2026, FY2027 and FY2028.
- **A related question for the small and sparse school grants.** Act 170 defines a "sparse area" as a place where the number of persons per square mile "within the land area of the geographic boundaries of the city, town, or incorporated village as of July 1 of the year of determination is fewer than 55 persons" (16 V.S.A. § 4019(a)(4) as enacted, `intake/vt-legislature/2026-acts/ACT170 As Enacted.txt`, lines 3428–3434). The State Board file of October 10, 2025 uses the July 1, 2024 estimate (its density is "Y2024 / ALAND_sqmi"). Our small and sparse schools page now uses that estimate too, with the 2020 count beside it. On the 2020 Census count two more schools would count as sparse: Newport Town School (36.75 on the count, 58.30 on the estimate) and Albert Bridge School in West Windsor (54.37 and 55.14). Which year will the Agency treat as "the year of determination" when the grants begin, and will it use a July 1 estimate or a count?

## Data requests

1. **SY2022-23 poverty and English-learner counts by town and district**, as used for FY2025. We need them to size point 1 for FY2025 and point 5 (the Act 84 shares).
2. **The excess-spending calculation by district for FY2026 and FY2027.** That means the bond payments excluded under 16 V.S.A. § 4001(6)(B) ("For all bonds approved by voters prior to July 1, 2024, voter-approved bond payments toward principal and interest shall not be included", `16-vsa-4001.txt`, lines 82–84), any other amount left out, and any capital-reserve amount added under 32 V.S.A. § 5401(12)(A) (`model/statute/2026-12-16/32-vsa-5401.txt`, lines 164–166). Our audit could reproduce 213 of 253 FY2026 town rates from the Agency's inputs. Apart from rounding, Buels Gore (whose rate 16 V.S.A. § 4031 sets) and the two modified union districts (request 4), every town left is in a district over the threshold whose published rate carries less excess-spending penalty than the full rule gives. Norwich's published rate equals the rate with no penalty, which implies at least $1,933,909 left out. Hartford implies at least $235,345, Mountain Views about $1,006,703 and Canaan about $66,714 (`docs/law-and-aoe-audit/scripts/tax/detail2.out`). Thetford, Marlboro and Hartland, by contrast, take the full penalty. The Agency's update to Senate Finance of January 9, 2026 says the threshold is applied "after excluding principal and interest payments for bonds approved before July 1, 2024", that 38 districts declared about $40 million of excluded spending in FY2026, and that "In FY26, 6 districts were over the threshold (by anywhere from $400 to $1500 over)" (page 11). That fits our figures: with the amounts the published rates imply, six districts stay over (Marlboro, Canaan, Mountain Views, Jay, Thetford and Hartland, by about $430 to $1,582 per pupil; `detail2.out`). Bond exclusions could explain Hartford, Mountain Views and Canaan, but we cannot check them without the amounts. For Norwich they look too small: all the debt service in the Norwich budgets we have on file comes to about $1,065,602 (`docs/follow-ups.md`, Norwich questions), so we do not know what else was left out.
3. **The threshold worksheet for FY2026 ($15,926) and FY2027 ($16,470).** We cannot rebuild either figure from the Agency's FY2025 spending file under any base we tried (`docs/law-and-aoe-audit/scripts/tax/check_pupils.out`). We would like the FY2025 statewide average used (and whether it is total spending ÷ total pupils, or an average of district figures) and the inflation factors applied. Before June 18, 2026, § 5401(12)(B) named the New England Economic Project index (`model/statute/2026-07-29/32-vsa-5401.txt`, lines 134–141). Since then it names the NIPA price deflator (Act 164 of 2026, Sec. 14, in force on passage, signed June 18, 2026: `intake/vt-legislature/2026-acts/ACT164 As Enacted.txt`, lines 605, 3194 and 3261; `model/statute/2026-12-16/32-vsa-5401.txt`, lines 167–175). The two figures appear in the Agency's "AOE Education Financing Update" to Senate Finance, January 9, 2026, page 11. [Source to capture: that update is not yet saved in our repository.]
4. **Modified unified union districts.** In FY2026 the full member towns of Lamoille North (Belvidere, Eden, Hyde Park, Johnson and Waterville) all pay 1.5407, and the full members of West River (Brookline, Jamaica, Newfane and Townshend) all pay 1.8647. We reproduce both by treating the two parts of each district as one, weighted by the members' combined LTWADM (`docs/law-and-aoe-audit/scripts/tax/musd.out`; West River matches only with no excess-spending penalty, see request 2). 32 V.S.A. § 5402(e) names only unified union and union districts (`model/statute/2026-12-16/32-vsa-5402.txt`, lines 130–148). Is a single rate for all member towns the intended method, and is it set out in a rule or guidance we could cite?

## Closing

Thank you for reading this. Our write-up, with every script and output, is at https://github.com/jamesjnadeau/vt-education-budget-review/tree/main/docs/law-and-aoe-audit. I am glad to send any file as an attachment instead, or to talk through any point by phone. Where we have misread the law or the Agency's files, we will correct our public pages.

Sincerely,

[Signature]
James Nadeau
[title / affiliation]
[email] · [phone]

---

## Appendix: points, audit findings and evidence

All paths are in the repository. "Audit" means `docs/law-and-aoe-audit/README.md`; the appendices are the `*-findings.md` files beside it.

| # | Point | Audit IDs | Law (snapshot, lines) | Evidence files |
|---|---|---|---|---|
| 1 | Poverty and EL on one year, FY2025–27 | A1; MEMBERSHIP-1 | `model/statute/2026-11-29/16-vsa-4010.txt` 67–69; `model/statute/2026-12-16/16-vsa-4001.txt` 96–99 | `scripts/membership/repro2.dec18.out`, `repro.dec18.out`; `intake/aoe-guidance/2026-12-11-ltwadm-calculation-error/press-release.txt` 138, 155, 156, 168 |
| 2 | Sparsity: land vs land and water | A2, B1; MEMBERSHIP-4, FOUNDATION-7, COMBDATA-2 | `16-vsa-4010.txt` 30–32, 80–84, 89–92; `intake/vt-legislature/2025-acts/ACT073 As Enacted.txt` 3825–3831; `intake/vt-legislature/2026-acts/ACT170 As Enacted.txt` 3428–3434 | `scripts/membership/repro2.dec18.out`, `repro3.dec18.out`; `tools/src/aoe/sparsity/band-check.test.ts`; `intake/sbe/2025-10-10-schools-sparsity-pop-density/` |
| 3 | Small-school enrollment years | A3; MEMBERSHIP-2, MEMBERSHIP-11 | `16-vsa-4010.txt` 17, 45–48 | `scripts/membership/repro2.dec18.out`, `repro3.dec18.out`, `repro.dec18.out`; `intake/aoe-weighting/fy2028/FY28 LTWADM Calculator 2026-12-18.xlsx` (ModelData DW14, DX14; INSTRUCTIONS D26–D27) |
| 4 | Newport Town above the 55 limit | A4; MEMBERSHIP-3 | `16-vsa-4010.txt` 89–92 | `scripts/membership/repro3.dec18.out`; `warehouse/aoe-weighting/fy2028.yaml` 1658–1696; `warehouse/aoe-weighting/fy2027.yaml` 241–248 |
| 5 | Act 84 decreases on the one-year FY2025 count | A5; TAX-10 | `model/statute/2026-10-22/act-2024-084-secs-3-5.txt` 52–64; `act-2024-183-secs-16-17-25.txt` 47–69 | `scripts/tax/act84_check.out`; `warehouse/aoe-act84/fy2025.yaml`; `warehouse/aoe-edspend/fy2025.yaml` |
| 6 | Unorganized towns and gores on one year | A7; MEMBERSHIP-5, COMBDATA-4 | `16-vsa-4001.txt` 96–101, 106–108; `model/statute/2026-12-16/16-vsa-4011.txt` 45–48; `model/statute/2026-12-20/16-vsa-4031.txt` 11–12 | `scripts/membership/repro3.dec18.out`, `repro2.dec18.out`; calculator ModelData row 122 (DH–DK); guide page 1 |
| 7 | Poverty count sources; guide corrections | A9, B2; MEMBERSHIP-6, MEMBERSHIP-8 | `16-vsa-4010.txt` 25–28, 70–74, 94; `model/statute/2026-12-20/16-vsa-946.txt` 30–38; `model/statute/2026-12-20/16-vsa-4013.txt` 17–18 | `scripts/membership/repro.dec18.out`; `intake/aoe-guidance/ltwadm-calculation-steps/` |
| 8 | Population year | A8; MEMBERSHIP-7, COMBDATA-3 | `16-vsa-4010.txt` 32, 36–37 | `tools/src/aoe/sparsity/band-check.test.ts`; guide page 2; calculator ModelData BR15; `tools/src/small-sparse/series.test.ts` (the two schools) |
| D1 | SY2022-23 counts | A1, A5; audit section G | n/a | none on file |
| D2 | Excess spending by district | B6; TAX-3 | `16-vsa-4001.txt` 82–84; `32-vsa-5401.txt` (2026-12-16) 164–166; `model/statute/2026-12-20/16-vsa-4031.txt` 11–12 | `scripts/tax/detail2.out`, `reproduce.out`; `docs/act-127-transition.md` (residual table); `docs/follow-ups.md` (Norwich questions); AOE update to Senate Finance, 2026-01-09, p. 11 (not yet on file) |
| D3 | Threshold worksheet | B5; TAX-9 | `32-vsa-5401.txt` 2026-07-29 134–141; 2026-12-16 167–175; `intake/vt-legislature/2026-acts/ACT164 As Enacted.txt` 605, 3194, 3261 | `scripts/tax/check_pupils.out`, `nipa.out`; AOE update to Senate Finance, 2026-01-09, p. 11 (not yet on file) |
| D4 | Modified unions on one rate | B7; TAX-5 | `32-vsa-5402.txt` (2026-12-16) 130–148 | `scripts/tax/musd.out` |

---

## Notes for James (delete before sending)

- **Every number in this letter was checked** against the `.out` file or warehouse file named beside it, on 2026-12-20, and again on 2026-12-21 after `main` moved (#177 to #191; merged into this branch). Some were checked by a throwaway script outside the repo, because no committed output prints them:
  - the 39 of 39 Act 84 worksheet rows that equal the FY2025 spending file's pupils (the audit states it in TAX-10, but `act84_check.out` does not print it; 31 join by name, 8 by AOE's other spelling of the same district, e.g. "Mountain Views UUSD" for "Windsor Central UUSD");
  - the 256 of 256 State Board rows where density = population ÷ land (the audit's `sparse_flip.py` has no saved output);
  - the other-year sparsity counts in point 8 (see "Sparsity counts" below).
  - Also from the calculator directly: the cell labels (DW14, DX14, BR15, INSTRUCTIONS D26–D27 and F21, Early College B15), Newport Town's row 302, and Buels Gore's yearly counts (row 122, DH–DK: 5, 4, 3, 4 for FY2027 back to FY2024).
  - The guide's file hash was re-checked online on 2026-12-21 (`vt:fetch`, same sha256 `7768d8a4…`), so "has not been revised" still holds.
- **Left out on purpose.** These are our own engine bugs (audit C and D), the Tax Department rounding points (in the other letter), the class-size memo (A10), the FY2025 per-pupil puzzles for Canaan and NEK Choice (B4), and the smaller data items in B8. (The MEMBERSHIP-11 allocation key is under "Your calls" below.)
- **One small inconsistency in the audit's outputs.** `repro2.dec18.out` says the dashboard's fall 2025 counts equal the calculator's for 202 of 292 schools, while `repro.dec18.out` says 192 of 292. The letter cites 202 (the script behind the size figure) and calls the size approximate either way.
- **Sparsity counts (points 2 and 8).** The letter now gives only the site's pinned counts (121 of 122 and 116 on land for FY2026; 114 of 115 and 108 on land for FY2027; `band-check.test.ts`). The audit's `repro.dec18.out` (119, 118, 112, 111; land 114 and 106) is 2 low in every case because `repro.py`'s `density()` sums each town row, and Lake Region's two districts (U024, U093) list both `town/barton-id` and `town/orleans-id`, which the State Board record both give Barton's whole-town figures (`part_of: Barton`). Barton is counted twice: 37.59 against AOE's under-36 band; counted once, as `bandCheck` does, 32.65, which matches. A throwaway port of `bandCheck` (it reproduces all four pinned counts) gives the rest of point 8: FY2026 is 121 of 122 at 2021, 2022 and 2023 and 120 at 2024; FY2027 is 113 at 2023. Those three are not pinned by a test. The audit's script and README line still need the fix (not done here; outside the letters). The `$16,746` FY2027 threshold the audit mentions has no source on file, so it is left out.
- **Sources to capture before sending,** with `npm run vt:fetch`: the January 9, 2026 AOE Education Financing Update to Senate Finance (`https://legislature.vermont.gov/Documents/2026/Workgroups/Senate%20Finance/Education%20Funding/W~Ted%20Gates~AOE%20Education%20Financing%20Update~1-9-2026.pdf`; read for this review, page 11 has both thresholds and the D2 quotes). Act 127 of 2022 Secs. 24 and 29 matter only to the other letter. 16 V.S.A. §§ 946, 4013 and 4031 and Act 164 are on `main` (#177) and are now cited in points 6 and 7 and request 3; the old "read it before sending" notes on guide items 2 and 8 are done.
- Whether to cc the Tax Department is your call; the rate questions are in the separate letter.
- **Your calls (not changed in the letter):**
  - `docs/follow-ups.md` (Norwich questions) has a Norwich-specific AOE question marked "Send it": what amount was excluded and under which provision (pre-July-2024 bonds, the Dresden interstate assessment, or something else). Request 2 now asks for the amounts in general and says Norwich's is unknown, but does not ask that exact question. Recommended: add it to request 2 as one sentence, so the letter and the follow-ups row agree.
  - Point 3 could add one fact: the calculator's average column is headed "FY25, FY26" (ModelData DY14) though its formula averages the "FY26, fall 25" and "FY27 fall 26" columns (`=AVERAGE(DW15,DX15)`). Recommended: add it; it is the Agency's own label for the statute's years.
  - The MEMBERSHIP-11 allocation key (Jay and Westfield) is now named in "What checks out" but not asked. Recommended: add a one-line data request 5.
- **Data request 2 (Norwich) was changed to match `docs/follow-ups.md`.** It used to say "We think bond exclusions explain this"; the Norwich investigation found the budgets on file do not support a bond exclusion of $1,933,909 (all debt service about $1,065,602). That $1,065,602 is taken from the follow-ups row; it was **not re-derived** in this review (the Norwich and SAU 70 budgets are in `intake/su-school-administrative-unit-70/`). Check it, or drop the figure, before sending. The January 9, 2026 deck's three statements (bond exclusion applied before the threshold; 38 districts, about $40M; 6 districts over, $400 to $1,500) were read on its page 11 from a copy fetched with `vt:fetch` to scratch (sha256 `157efc88…d57870`); it is still not in the repository.
