# Review: our calculations, the law, and what AOE publishes

**Date:** 2026-12-20, updated the same day for AOE's newer FY2028 calculators. **Repo state reviewed:** `origin/main` at `1bfe433`; the update was re-checked after merging `main` with #174. **Branch:** `docs/law-and-aoe-audit`.

This document checks every step the project computes against two things:

1. **The law**, using the statute snapshots in `model/statute/` and the enacted acts in `intake/vt-legislature/`.
2. **What the Agency of Education (AOE) and the Tax Department publish**, using the warehouse files, the AOE guides and the FY2028 LTWADM calculator.

It groups the findings by who departs from what. Each finding has a box to tick and room for a note. Nothing in the repo has been changed apart from this folder.

## Update: AOE's newer FY2028 calculators (2026-12-20)

The first version of this review used the FY2028 calculator dated **Dec 11**. AOE has since posted five more versions, dated Dec 14, 15, 16, 17 and 18. All six are now in the repo:
- the files are in `intake/aoe-weighting/fy2028/`, with provenance (#174);
- the newest is imported into `warehouse/aoe-weighting/fy2028.yaml`.

I re-ran every membership script on the **Dec 18** version. The scripts now read the calculator from the repo, and each script's output is saved as `.dec11.out` and `.dec18.out`.

**The method did not change between versions.**
- The instructions sheet is word for word the same in all six versions.
- The two-year poverty and English-learner averages hold on every row.
- Town areas are identical, so water is still counted.
- Only the student counts moved:
  - the current-year low-income count (154 rows);
  - this year's ADM (57 rows);
  - fall 2026 school enrollment (13 schools).

**Every finding still holds.** Two numbers moved by more than rounding:

| Figure | Dec 11 | Dec 18 | Where used |
|---|---:|---:|---|
| Statewide weighted pupils | 137,816.19 | 138,182.75 | F |
| Two-year vs one-year poverty and EL effect, FY2028 | +1,112.83 | +754.67 | A1 (MEMBERSHIP-1) |
| Small-school weight, AOE's years vs the statute's, FY2028 | −72.53 | −72.69 | A3 |
| Taconic & Green's part of that | −39.37 | −39.39 | A3 |
| Land-only effect on the 6 lakeside districts, FY2028 | −281.49 | −281.53 | A2 |
| Newport Town's small-school weight at 59.3 people per sq mi | 19.53 | 19.53 | A4 |
| Buels Gore counted on one year | 5 | 5 | A7 |
| Districts whose small-school weight reproduces from AOE's school table | 145 of 148 | 145 of 148 | F |
| Our rebuild of AOE's count, worst gap across 148 districts | 0.03 | 0.03 | E10 |

**AOE's written guide has not changed.** The LTWADM calculation-steps PDF online today has the same sha256 as the August 22, 2024 copy in `intake/`. It still describes one year of poverty and English-learner counts (A1, B2).

## How this was done, and how far to trust it

- Four agents audited one area each:
  - pupil counts (LTWADM)
  - the tax-rate chain
  - the FY2030 foundation formula
  - the combiner, data joins and the claims on public pages

  Their full reports are the appendices: [membership](membership-findings.md), [tax](tax-findings.md), [foundation](foundation-findings.md) and [combiner-data](combiner-data-findings.md). Their scripts and outputs are in [`scripts/`](scripts/).
- **What I re-checked myself.** I re-ran the main reproduction scripts and got the same output:
  - `tax/reproduce.py`, `detail.py`, `detail2.py`, `act84_check.py`
  - `membership/repro2.py`, `repro3.py`

  I also read the statute lines behind A3, A4, C1 and C3 and the press-release lines behind E2. Findings I did not re-check are marked *(agent only)*.
- **For the update,** I re-ran every script: membership, tax and combiner-data.
  - Membership was run on both the Dec 11 and Dec 18 calculators, and every output was regenerated from the current scripts. Every weight total is unchanged. What changed is the lines labelled superseded in `scripts/membership/README.md`, plus the corrected per-town and distinct-town checks.
  - Tax and combiner-data don't use the calculator. Their output is unchanged, apart from the order of one sample list in `joins.out`.
- **Status words:**
  - **Confirmed** = reproduced with numbers.
  - **Reading** = based on the statute text, with no numbers.
  - **Inference** = the pattern fits but isn't proven.
  - **Open** = unexplained.
- **Running the scripts.** They run from a checkout with `python3 docs/law-and-aoe-audit/scripts/<area>/<script>.py`.
  - They find the repo from their own location.
  - The membership scripts need `openpyxl` and `pyyaml`. They read the newest FY2028 calculator in `intake/aoe-weighting/fy2028/`; set `FY28_CALC` to a path to check another version.
  - The `.out` files beside each script hold the output it produced.

## Summary

| # | Finding | Who departs | Size | Status |
|---|---|---|---|---|
| A1 | Poverty and English-learner counts use one year, not a two-year average (FY2025–27) | AOE vs law | High | Confirmed (FY26, FY27) |
| A2 | Sparsity density counts lakes and ponds; the law says "land area" | AOE vs law | High | Confirmed |
| A3 | **New:** the small-school weight uses this year's unfinished enrollment; the law says "two most recently completed school years" | AOE vs law | Medium | Confirmed |
| A4 | **New:** Newport Town gets the small-school weight while above the 55-people-per-square-mile cap | AOE vs law | Medium (one town) | Confirmed |
| A5 | **New:** Act 84 tax-rate decreases are built on the wrong one-year FY2025 count, so the error runs through FY2029 | AOE vs law | Medium | Confirmed (inputs); effect not sized |
| A6 | **New:** towns in two districts get a blended rate weighted by *weighted* pupils; the statute names *unweighted* long-term membership | Department vs statute text | Medium | Confirmed (practice); Reading (law) |
| A7 | Unorganized towns and gores counted on one year of pupils | AOE vs law | Low | Confirmed (practice); Reading (law) |
| A8 | Population year is three years before the fiscal year; the law says "July 1 of the year of determination" | Judgment call | Low | Inference |
| C1 | **Our combiner sets a merged district's Act 84 decrease to 0.** The law gives it the largest decrease of its members. | Our engine vs law | High | Confirmed (text + code) |
| D1 | `/model/` still divides AOE's spending by our own pupil count, not AOE's | Our engine vs AOE | Medium | Confirmed |
| E1 | 4 of the "unexplained" FY2026 rate residuals in our docs are a join error on our side | Our docs | Low | Confirmed |
| E2 | The LTWADM error page says AOE will redo FY2025–27; AOE only promised an impact analysis | Our site | Medium | Confirmed |

**FY2026 tax rates now fully accounted for.** Using AOE's own inputs, the chain reproduces 213 of 253 town rates exactly. Every one of the other 40 has a known cause:
- 19 are off by ±0.0001 from rounding.
- 10 are in modified unions (B7).
- 10 are excess-spending cases (B6). For 7 Mountain Views towns, Hartford and Canaan, AOE's FY2026 worksheets print the offset that explains the rate. Norwich is open: its worksheet leaves an amount over the threshold and charges nothing.
- 1 is Buels Gore, whose rate is fixed at 1.00 (C7).

That includes the ten towns that `docs/act-127-transition.md` lists as unexplained.

---

## A. Where AOE (or the Tax Department) departs from the law

### A1. Poverty and English-learner counts are one year, not a two-year average (FY2025–27)
- **Law:** § 4010(d) computes each weighting count "by using the long-term membership, as defined in subdivision 4001(7)". § 4001(7)(A) makes long-term membership an average "over two school years". (`model/statute/2026-11-29/16-vsa-4010.txt` 67–69; `2026-12-16/16-vsa-4001.txt` 96–99.)
- **AOE:** AOE's guide weights "FY20XX 20 day census FPL ADM × 1.03", which is one year. AOE admitted the error for FY25–27 (press release, `intake/aoe-guidance/2026-12-11-ltwadm-calculation-error/press-release.txt` 155). The FY2028 calculator averages two years on all 327 rows.
- **Evidence:**
  - FY2027's poverty and EL amount equals one year of counts for 115 of 115 districts.
  - Using two years instead:
    - **FY2026:** −332.59 weighted pupils statewide. 52 districts go up and 68 go down. Orange Southwest is +82.86 (+6.0%) and Addison Central −133.15 (−4.9%). 64 districts move by more than 1%.
    - **FY2027:** −60.33 statewide. 55 up, 65 down. Barre is +87.48.
    - **FY2025:** can't be sized, because the SY2022-23 counts aren't on file.
    - **FY2028**, for comparison: AOE's corrected calculator does average. In the Dec 18 version, two years give 754.67 more weighted pupils statewide than one year would (1,112.83 in the Dec 11 version).
- **Status:** Confirmed. *(Appendix MEMBERSHIP-1.)*
- [ ] Agree  [ ] Disagree  Note:

### A2. Sparsity density counts water; the law says land
- **Law:** "persons per square mile residing within the land area of the geographic boundaries of the district" (§ 4010, 4010.txt 30–32, 82–83, 89–91).
- **AOE:** Divides population by "VCGI district Area", which includes lakes and ponds. In the FY2028 calculator, 236 of 247 towns (each counted once) are nearer land plus water than land.
- **Evidence:**
  - **FY2026:** land plus water reproduces AOE's weight for 121 of 122 districts; land only for 116. The audit's own re-run (`membership/repro.dec18.out`) now gives the same counts. Its first run gave 119 and 114 because `repro.py` counted Barton twice for Lake Region; fixed.
  - **FY2027:** 114 of 115 with water, 108 with land only (first run said 112 and 106, same cause).
  - **FY2028, land only:** 6 districts lose 281.5 weighted pupils in total. Quarry Valley −65.7, Addison NW −95.8, South Hero −36.0, Champlain Islands −30.6, Alburgh −26.3, North Country Jr −27.2.
- **Our side:** We follow AOE, by your ruling Q43 (`population-density.ts:69–71`). The sparsity-weights page shows both measures.
- **Status:** Confirmed. *(MEMBERSHIP-4; FOUNDATION-7; COMBDATA-2.)*
- [ ] Agree  [ ] Disagree  Note:

### A3. Small-school weight: AOE counts this year's unfinished enrollment (new)
- **Law:** "'average two-year enrollment' means the average enrollment of the two most recently completed school years" (§ 4010(b)(3)(B), 4010.txt 45–48).
- **AOE:** The FY2028 calculator averages "FY26, fall 25" with "FY27 fall 26" (ModelData DW14/DX14). At the December 2026 determination, the 2026-27 year isn't finished. The calculator's instructions say "(prior yr)" and "(current yr)".
- **Evidence:** The enrollment years AOE uses reproduce its weights far better than the statute's years do:

  | Year | AOE's years | Statute's years |
  |---|---|---|
  | FY2027 | 71 of 74 districts | 28 of 74 |
  | FY2026 | 37 of 53 | 8 of 53 |

  - **FY2028 size** (Dec 18 calculator): using the statute's years removes 72.7 weighted pupils statewide and changes 53 of 74 eligible districts. Taconic & Green −39.4, Orleans Central −25.4, Twinfield −17.2, Mountain Views +16.6.
  - **FY2026 size:** about −112.
- **Status:** Confirmed. It is the same kind of mistake as A1: which years get counted. *(MEMBERSHIP-2.)*
- [ ] Agree  [ ] Disagree  Note:

### A4. Newport Town gets the small-school weight above the density cap (new)
- **Law:** The small-school weight applies only "If the number of persons per square mile … is 55 or fewer" (§ 4010(d)(5), 4010.txt 89–92).
- **AOE:**
  - **FY2028:** AOE's own density for Newport Town is 59.3, and it applies the 55–100 sparsity band. It also gives a small-school weight of 19.53. Still true on the Dec 18 version (density 59.3, weight 19.53).
  - **FY2027:** AOE's sparsity weight puts Newport Town in the 55-and-over band, yet it gives a small-school weight of 20.27. That is 6.8% of the town's 296.84 weighted pupils.
- **Evidence:** Across FY2026–28, Newport Town is the only district with a small-school weight while at or above 55. Our engine would give 0.
- **Status:** Confirmed. *(MEMBERSHIP-3.)*
- [ ] Agree  [ ] Disagree  Note:

### A5. Act 84 decreases rest on AOE's wrong FY2025 count (new)
- **Law:** Act 84 Sec. 3(a) bases each district's decrease on its share of "long-term weighted average daily membership for fiscal year 2025" under Act 127 (`2026-10-22/act-2024-084-secs-3-5.txt` 52–64). That count should use two-year averages (A1).
- **AOE:**
  - The worksheet's "FY25 Act 127 Final LTW ADM" equals the FY2025 count AOE has admitted is wrong, for all 39 districts on it.
  - The worksheet's own header says it used two-year averages, which contradicts the press release.
  - The decreases carry into FY2026–29 at 80, 60, 40 and 20 percent.
- **Evidence:** The worksheet is internally consistent: one statewide ratio reproduces all 39 percentages, and the later columns equal round(share × FY2025, 2). The effect of the error on the decreases can't be sized without SY2022-23 counts.
- **Status:** Confirmed (inputs), effect not sized. *(TAX-10.)*
- [ ] Agree  [ ] Disagree  Note:

### A6. Towns in two districts: the blend uses weighted pupils; the statute names unweighted (new)
- **Law:** The blended rate is weighted "based upon the ratio of union school long-term membership, as defined in 16 V.S.A. § 4001(7)" (32 V.S.A. § 5402(e)(2)(C), `2026-12-16/32-vsa-5402.txt` 141–147). § 4001(7) is unweighted long-term membership. Weighted membership is a different term, § 4001(12).
- **Department:** It blends by weighted LTWADM. That reproduces 213 of 253 FY2026 town rates; the statute's wording reproduces 198. Fifteen towns match only with weighted shares.
- **Effect if the text were followed:** 41 of 42 blended towns would move, by up to ±$0.03 per $100 equalized. Holland −$38 and Jay +$26 per $100k on the bill; Morgan, Westfield, Derby, Hyde Park and Westminster also move.
- **Likely cause:** The section was not updated when Act 127 introduced weighted membership. Read it as a drafting gap to raise, not a clear error.
- **Status:** Confirmed (practice); Reading (law). *(TAX-2.)*
- [ ] Agree  [ ] Disagree  Note:

### A7. Unorganized towns and gores counted on one year
- **Law:** § 4001(10) makes an unorganized town or gore a "school district", and § 4001(7) gives every school district a two-year average. The only rule we found for these towns, § 4011(c), is about payment, not counts.
- **AOE:** Its guide says these are "a single year of ADM … per statute". Buels Gore is 3 for FY2026 where two years give 3.5, and 5 for FY2028 where two years give 4.5.
- **Size:** 7.92 of 142,564 weighted pupils.
- **Status:** Confirmed (practice); Reading (law). Ask AOE which statute it relies on. *(MEMBERSHIP-5; COMBDATA-4.)*
- [ ] Agree  [ ] Disagree  Note:

### A8. Population year for density
- **Law:** "as of July 1 of the year of determination", using "best available U.S. Census data" (4010.txt 32, 36–37).
- **AOE:** FY2025 uses July 2022, which its guide states. FY2026–28 fit 2023, 2024 and 2025. That is three years before the fiscal year, where a literal reading gives two.
- **Why it's defensible:** The July-1 estimate for the determination year isn't published until the following spring, so this fits "best available". We follow AOE.
- **Our public text needs a fix:** see E4. **Fixed in #176.**
- **Status:** Inference; judgment call, low impact. *(MEMBERSHIP-7; COMBDATA-3.)*
- [ ] Agree it's a defensible reading  [ ] Raise with AOE  Note:

### A9. What goes into the poverty count (open question for AOE)
- **Law:** The count is the "highest number" of pupils from either the universal income declaration form or direct certification (§ 4010(b)(1)(E), 4010.txt 25–28).
- **AOE:** Its guide lists a third source, the National School Lunch Program form, among 10 student-level categories. It is unclear whether "higher of" is applied per district, as the statute says, or per student.
- **Evidence:** AOE's records-request FRL file matches its weighting count exactly for 113 of 235 comparable towns (each town's rows summed across its districts), and 70 more are within 2 pupils.
- **Status:** Open. *(MEMBERSHIP-8.)*
- [ ] Ask AOE  [ ] Leave  Note:

### A10. AOE's class-size memo (Feb 2026) vs Act 73
The memo quotes § 165(a)(9) exactly. It then departs from the statute in four ways:
- It defines "content area" by course-code categories, not licensing area.
- It sets no October 1 count date.
- It adds a multiage rule and exemptions the statute doesn't state.
- It contradicts itself on related arts.

Our engine doesn't use the memo, so this is for information only. *(FOUNDATION-9, agent only.)*
- [ ] Noted  Note:

---

## B. Where AOE is inconsistent with itself, or uses rules the law doesn't state

### B1. Land only in one file, land and water in another
The statute's words are the same ("land area") for both tests. AOE's 2025 State Board school file divides by land only for the small-and-sparse grant test. Its LTWADM sparsity weights divide by land plus water. Counting water would add seven sparse towns, six of which have a school. *(FOUNDATION-7.)*
- [ ] Noted  Note:

### B2. AOE's LTWADM calculation guide departs from statute or from AOE's own files in 13 places
Examples:
- The small-school step says "> 100" where the law says fewer than 100.
- Pre-K's −0.54 is written as positive.
- K–5 is listed as "× 1", which would double-count if summed.
- It adds early-college "phantom" pupils, which § 4001(1) doesn't mention. § 946 isn't snapshotted.
- It names a third poverty source (A9).
- It uses one year for poverty, EL and gores (A1, A7).

AOE's spreadsheets apply most of these correctly, so the guide is wrong, not the arithmetic. The full list is in MEMBERSHIP-6.
- [ ] Send the list to AOE  [ ] Leave  Note:

### B3. Rounding the Tax Department uses but the law doesn't state
- **CLA ÷ SA is rounded to 4 places** before dividing. That reproduces 260 of 260 billed homestead and nonhomestead rates in FY2026 and FY2027. Our exact division matches only 150 (FY2026) and 174 (FY2027). (TAX-1, re-run.)
- **The Act 84 decrease is rounded to 3 places.** That reproduces 213 town rates; the literal whole-cent reading reproduces 147. Our doc still says "source: TODO" for the Department's confirmation (`docs/act-127-transition.md`). (TAX-7, re-run.)
- **FY2025 spending adjustment to 5 places:** 209 of 211 single-district towns reproduce with it. (TAX-7.)
- [ ] Adopt these as documented conventions  Note:

### B4. FY2025 per-pupil figures that aren't spending ÷ pupils
AOE printed a per-pupil figure that doesn't equal its own spending ÷ pupils for two districts, and the Tax Department used the printed figure:
- **Canaan:** printed $13,029.73 against $13,136.54 computed.
- **NEK Choice:** printed $12,424.31 against $12,555.28 computed.

Act 183's FY2025 Canaan and NEK sections haven't been read; they may explain it. *(TAX-6.)*
- [ ] Read Act 183 sections  Note:

### B5. The excess-spending threshold can't be rebuilt from AOE's data, and its index changed
- **Thresholds:** AOE's FY2026 ($15,926) and FY2027 ($16,470) thresholds don't reproduce from AOE's FY2025 data under any base tried.
- **Index:** The in-force § 5401(12)(B) now names the NIPA deflator (Act 164 of 2026, effective June 18, 2026). The FY2026 and FY2027 thresholds were set under the NEEP index. `docs/excess-spending-threshold.md` still describes NEEP as current.
- **Branch:** The `params/fy2027-excess-threshold-16746` branch isn't in this clone or on origin, so $16,470 vs $16,746 is unresolved.

- **Update 2026-12-24:** the arithmetic is now on file in published slides (`intake/aoe-guidance/pr178-finance-evidence/`). FY2026: 13,168 × 102.5% (NEEP 133.5 ÷ 130.2) = 13,497, × 118% = 15,926 (AOE and Tax webinar, slide 17). FY2027: 13,958 × 118% = 16,470 (JFO, May 13, 2026, slide 6). Still open: the budgets behind the 13,168, and which index gave FY2027's 106.0%.

*(TAX-9.)*
- [ ] Ask AOE for its threshold worksheet  Note:

### B6. Bond exclusions from excess spending aren't published by district
Every large FY2026 residual is a district over the threshold whose published rate carries less penalty, or none:
- **Norwich and Hartford:** no penalty at all.
- **Mountain Views:** about $1.0M excluded.
- **Canaan:** about $67k excluded.
- **West River:** no penalty.

Thetford, Marlboro, Hartland and Jay take the full penalty, which confirms the rule itself. This fits § 4001(6)(B), which excludes bonds approved before July 1, 2024. AOE's per-district amounts aren't on file. *(TAX-3; inference.)*

**Update 2026-12-24.** AOE's FY2026 final cash flow reports print a per-pupil offset for each of these (`intake/aoe-guidance/pr178-finance-evidence/README.md`), and it explains Hartford, Canaan, Mountain Views and West River without inferring any amount. Norwich is different: its report nets $511.63, which still leaves $1,857.34 over the threshold, and charges nothing. AOE says it has historically not applied excess spending to interstate districts and defers to Legislative Counsel on the law (memo of April 30, 2026, page 3). We found no statute for that. The draft letters in `docs/letters/` ask.
- [ ] Request AOE's excess-spending calculation by district  Note:

### B7. Modified unified unions get one uniform rate
Lamoille North and West River member towns all pay one rate:
- **Lamoille North:** 1.5407 reproduces exactly.
- **West River:** 1.8647 reproduces only with no excess spending on either part (B6). AOE's Jamaica report prints the offsets that take both parts under the threshold, and its Hyde Park report prints the method (50.99% × 1.4263 + 49.01% × 1.6597).

§ 5402(e) only names unified and union districts, so the law is silent here. *(TAX-5.)*
- [ ] Model as the Department does  Note:

### B8. Smaller data issues
These are agent-only findings:
- **FY2026 long-term ADM** in the weighting file is 0.6% above resident ADM, always in the same direction. The cause is unknown; early-college pupils or state-placed students are possible. (COMBDATA-8)
- **Union small-school weights** are spread across member towns with no stated key.
- **Jay and Westfield** each get a small-school share with no school row.
- **30 tiny town-coded rows** carry a sparsity band but zero density. (MEMBERSHIP-11)
- **Ferdinand and Somerset** have FY2026 pupils but $0 spending. (COMBDATA-10)
- **Rounding drifts** of under 0.04 per row. (MEMBERSHIP-12)
- [ ] Noted  Note:

---

## C. Where our engine departs from the law

### C1. The combiner gives a merged district no Act 84 decrease (High)
- **Law:** "the combined district shall receive the greatest decrease under the section available to any of the merged districts" (Act 84 Sec. 3(g)(1), added by Act 183 Sec. 17; `model/statute/2026-10-22/act-2024-183-secs-16-17-25.txt` 73–79). That is the snapshot we already hold.
- **We do:**
  - The pooled decrease defaults to 0 (`site/src/scripts/combiner-tool.ts:196`).
  - The page says "No one has said what cut a combined district would get" (`CombinerWizardPage.astro:379`).
  - The engine comment says the snapshot is silent. That is wrong.
  - No test covers the rule.
- **Effect:** A pool containing Norwich (0.19) shows a pooled rate about 0.21 per $100 too high in FY2026, and 0.16 too high in FY2027. Pools without a decreased district aren't affected. How many of the page's pools are affected isn't counted.
- **Update, 2026-12-20:** The owner approved fixing this in #172: the pooled Act 84 decrease starts at the members' largest (Act 84 Sec. 3(g)(1)), and a sentence links `/ltwadm-error/` about the State's FY2026 count error. E5 is fixed by the same change.
- [ ] Fix: default to the members' largest decrease, cite 3(g), keep the override box  Note:

### C2. The foundation payment leaves out the § 4010(e) hold-harmless floor
- **Law:** A district's weighted long-term membership "shall in no case be less than 96 and one-half percent" of last year's (4010.txt 201–203). The suspension ends after FY2029.
- **Evidence:** For Burlington, the floor lifts weighted pupils from about 5,142 to about 6,728. Because the transition gap freezes at FY2030, the floor would raise FY2030 and lower FY2031–33. #162 has since removed the direction words ("at least", "at most") for FY2031–33: `FLOOR_LOWERS_YEARS` in `site/src/scripts/foundation-card.ts:196`, with a note that the number could be lower or higher if the floor applies in 2030. "At least" stays only for FY2030 and FY2034. Whether the floor reaches the payment at all is still open.
- **Status:** Already an open owner question (follow-ups F1/F2). *(FOUNDATION-1.)*
- [ ] Decide F1/F2  Note:

### C3. Small-school and sparse-school grants aren't adjusted for inflation
- **Law:** "Each dollar amount under subsections (b) and (c) of this section shall be adjusted for inflation annually" (§ 4019(d), Act 170 Sec. 29; `intake/vt-legislature/2026-acts/ACT170 As Enacted.txt`, about line 3473).
- **We do:** We show the raw $3,157 and $1,954. With the FY2026 price change they are already about $3,263 and $2,020.
- *(FOUNDATION-5.)*
- **Update:** **Labelled in #176**: the two amounts now read "in FY2025 dollars, before the inflation adjustment the law requires" with the § 4019(d) cite, on `/methodology/` and `/methodology/small-sparse/` (no page shows them on `/small-sparse/`). The engine still does not apply the adjustment; that is a separate engine change.
- [x] Label the figures as FY2025 dollars (#176)  [ ] Apply the adjustment  Note: **Owner decision 2026-12-21: keep the label; do not apply the adjustment now.** Applying it would put a figure in the engine that no State number confirms, and it needs an index choice. Reopen when AOE publishes the adjusted amounts.

### C4. Other foundation simplifications
These are documented in the code; the findings are agent-only.
- **Weights:** Only the lowest English-learner weight is used, with no special-education or newcomer weights. That makes the payment a lower bound; for Burlington the EL gap alone may be about $18.8M. (FOUNDATION-2)
- **Not modelled:** the FY2035–38 caps, § 5401(22) legacy debt and construction, and Sec. 80(b) tuition. (FOUNDATION-3)
- **Index convention:** The base amount is shown in FY2026 dollars; other index conventions give about $16,020 against $15,536. (FOUNDATION-4)
- **Labels:** The grant parameters are marked `contingent: false`, but the grants are contingent. (FOUNDATION-8) **Fixed for the four numbers 2026-12-21** (3157, 1954, 12, 55: `contingent: true` with a one-point range, re-signed by James Nadeau; the twelve text entries stay `false` with a header note, since the loader cannot mark a text value contingent; `docs/audit-signoff-worksheet.md` C4).
- [ ] Noted  Note:

### C5. Smaller engine errors
- **`nonhomesteadRate`** divides the yield-act rate by SA a second time, so it would match 0 of 260 towns. Only a test uses it. (TAX-11)
- **`incomeBasedRate`** leaves out excess spending, the floor of one and the Act 84 decrease. Nothing calls it. (TAX-12)
- **No unorganized-town rule:** the published rate for all 9 unorganized towns and gores is 1.0000 (16 V.S.A. § 4031, now snapshotted in `model/statute/2026-12-20/16-vsa-4031.txt`). Our chain gives Buels Gore 1.8362. (TAX-13)
- **Combiner small-school years:** probably neither the statute's years nor AOE's. This is traced in code but not run. (MEMBERSHIP-2)
- **Draft PR #172** (branch `model/combiner-rate-today`, commit `5e31776` and later) takes AOE's published weighted amounts as inputs. If merged, the engine inherits A1, A2 and A3. Label those inputs "as AOE did it" and keep a statute option. (MEMBERSHIP-9)
- [ ] Noted  Note:

---

## D. Where our engine departs from AOE

### D1. `/model/` still uses its own pupil count (the Milton bug, narrowed)
- **Re-run on Milton FY2026** with today's prefill:
  - **Pupils:** 2,397.13 against AOE's 2,417.47.
  - **Equalized rate:** 1.5374 against 1.5239.
  - **Billed rate:** 1.2573 against 1.2462.
- **What changed since the persona review:** the 20% error and the false excess-spending penalty from the 2026-11-24 review are gone, thanks to the AOE-count prefill. The tool still divides by its own count (`model-compute.ts:179`), not AOE's published one.
- *(TAX-14.)*
- [ ] Default to AOE's published count in live mode, and show ours as the what-if  Note:

### D2. Billed rates use the exact CLA ÷ SA
See B3. This moves about 40% of towns by ±0.0001–0.0002. The goldens pass only because of their 0.0001 tolerance.
- [ ] Round to 4 places like the Department  Note:

### D3. Rounded statewide-average inputs
Our thresholds come out as $15,926.46 and $16,470.44, not AOE's $15,926 and $16,470. This moves Hartland by 0.0001. *(TAX-8.)*
- [ ] Store the published threshold  Note:

### D4. Population series for the sparse-school test
We use the 2020 Census. AOE's file uses the July 1, 2024 estimate. Two schools flip: Newport Town School and Albert Bridge School. Separately, `/model/` and the foundation page use Census land while the combiner uses AOE land plus water, so one pool can get different densities on different pages. *(FOUNDATION-6; COMBDATA-2.)*
- [ ] Noted  Note:

**Decided 2026-12-21** (`docs/audit-signoff-worksheet.md` D4): the screen switches to AOE's July 1, 2024 estimate, with the 2020 count shown beside it and the two schools marked; ask AOE which year it will use. Recorded in the `population_series` `structural_note`; the page and build change is #191. The land vs land + water point is still open.

### D5. Joining tax rates by town name
- **Codes don't line up:** the Tax Department's school code isn't AOE's id; 244 of 260 rows differ.
- **Two alias maps** do the same job (`combiner-data.ts`, `ltwadm-correction.ts`).
- **Underhill Town** gets no CLA, though its Tax and AOE rates agree.
- **"Shaftsbury ID"** is a Tax row with no AOE or registry match.

*(COMBDATA-7.)*
- [ ] Merge the alias maps; fix Underhill  Note:

---

## E. Our own docs and public pages that are wrong or stale

| # | Where | Problem | Fix | ✓ |
|---|---|---|---|---|
| E1 | `docs/act-127-transition.md` residual table | 4 districts listed as "published above the chain" (Orleans Southwest, Bellows Falls, Mt. Anthony, Lamoille North B), plus North Country Sr and West River B, are compared against member-town rates. Each reproduces when blended, to ±0.0001 (TAX-4, re-run). | Rewrite the table at town level. **Fixed in #177** (town-level table: Buels Gore, Norwich, Hartford, Canaan, Mountain Views, modified unions, ±0.0001 rounding; the "source: TODO" now says Department practice, unconfirmed). | [x] |
| E2 | `site/src/pages/ltwadm-error/index.astro:115` | "It has said it will redo FY2025, FY2026 and FY2027." The press release (lines 155–168) commits only to "a detailed analysis of the impact … including district-level impacts". | Reword. **Fixed in #176.** | [x] |
| E3 | `site/src/pages/methodology/small-sparse.astro:64, 117` | Cites Act 73 Sec. 37, which Act 170 Sec. 28 repealed. Also says every legal number is "blank and unchecked", though 27 are signed. The public sentence at `model/src/small-sparse.ts:528` says "Act 73 defines a sparsely populated area as one below N persons per square mile" (not a Sec. 37 cite, but Act 73 no longer defines it). | Cite § 4019 / Act 170 Sec. 29. **Fixed in #176** (the signed counts are now worked out from the parameter file at build time; the sentence in `small-sparse.ts` cites § 4019). | [x] |
| E4 | `site/src/pages/methodology/sparsity-weights/index.astro:182` | Says FY2026 uses the three-years-before estimate "because the Agency's guide says" so. The guide states only FY2025. | "We assume the same lag". **Fixed in #176** (also cites AOE's preliminary FY2028 calculator, which fits the same gap). | [x] |
| E5 | `site/src/components/CombinerWizardPage.astro:379` | "No one has said what cut a combined district would get". The law does say (C1). | Fix with C1 (approved for #172, 2026-12-20) | [ ] |
| E6 | `model/src/membership.ts:631` | Comment says hold harmless "binds in FY2025"; it is suspended FY2025–29. The parameter is correct. | Comment fix | [ ] |
| E7 | `model/parameters/fy2026.yaml` (about lines 358, 456, 473) | Quotes say "left null" or "not transcribed" beside signed values 1.703, 8,596 and 12,172. | Re-cite to the Act 24 snapshot (needs your sign-off). **Fixed on branch `params/audit-signoff-2026-12-21`** (re-cited to Act 24 Sec. 1 and re-signed by James Nadeau, 2026-12-21; `docs/audit-signoff-worksheet.md` E7). | [x] |
| E8 | `docs/excess-spending-threshold.md` | Describes NEEP as the current index (B5). | Update. **Fixed in #177** (NEEP for the FY2026–27 thresholds as set; NIPA in force under Act 164 Sec. 14 and from FY2028; the B5 data request stands). | [x] |
| E9 | `docs/sparse-schools/`, `model/src/foundation.ts` | Stale copies and a dead stub that reads removed keys (FOUNDATION-11). Act 73 as enacted isn't in `intake/` (FOUNDATION-12). | Tidy; add Act 73 to intake. **Fixed in #177** (stale `docs/sparse-schools/` copies and the `foundation.ts` stub deleted; Act 73 is now in `intake/vt-legislature/2025-acts/`). | [x] |
| E10 | `site/src/pages/ltwadm-error/index.astro:16, 131` | The page links the Dec 11 calculator, which AOE has since replaced five times. Its claim that our rebuild matches AOE's count for all 148 districts within 0.03 of a student still holds on the Dec 18 version (worst gap 0.03). | Link AOE's LTWADM folder, or the newest version, and say which version was checked | [x] Fixed in #196: the page links the Dec 18 version (the newest we have; the Dec 19 to 21 dated names return errors, checked 2026-12-21), says so, and links AOE's folder. A test fails when a newer version is imported into `intake/aoe-weighting/fy2028/` until the page names it. |

---

## F. Checked and agrees with both the law and AOE

| Step | Evidence |
|---|---|
| Grade weights −0.54 / 0.36 / 0.39, with K–5 unweighted | Every FY2026 and FY2028 row within 0.02 (MEMBERSHIP) |
| Poverty × 1.03 and EL × 2.49 applied to the count shown | 299 and 118 FY2026 rows exact |
| Sparsity bands (<36, 36–<55, 55–<100) and the small-school ≤55 gate | FY2028 bands match AOE's own density for 131 of 131; no district sits exactly at 55 |
| Small-school tiers (<100, 100–<250; 0.21 / 0.07) | 145 of 148 FY2028 districts reproduce from AOE's school table; the 3 exceptions are A4 and B8 |
| Long-term membership = two-year average + state-placed | FY2028 within 0.04 on 325 of 327 rows |
| AOE totals add up: rows → districts → statewide | FY2026 142,564.12 (122/122); FY2028 138,182.75 (148/148, Dec 18 version; 137,816.19 in Dec 11) |
| Hold harmless suspended FY2025–29 | AOE applies none; our parameters are off for all four years |
| Yields and nonhomestead rates, FY2025–27 | Match Acts 183, 24 and 169 (re-confirmed) |
| Statewide adjustment values | 0.7236 (FY2026) and 0.7033 (FY2027) on all 260 rows; not rebuilt from grand lists |
| AOE pupils = AOE LTWADM; per pupil = spending ÷ pupils | FY2026 122/122; FY2025 120/122 (B4) |
| Excess penalty suspended in FY2025; 118% rule in FY2026 | FY2025 209/209; FY2026 four full-penalty districts reproduce |
| $1.00 floor and spending-adjustment floor of one | No rate below 1.0000; Stratton FY2025 held at 1.0000 |
| Combiner pooling (sum bands per year, then average; density = total people ÷ total area) | 163 combiner tests pass |
| Foundation parameters (21 signed) match the contingent text and Act 170 | Quote check script; 95 foundation and small-sparse tests pass |
| Dataset joins: duplicates, ids, statewide sums | 0 duplicates or mismatches across edspend FY2023–26 and weighting FY2025–27 |
| Tax and AOE homestead rates for every name-matched town | 0 differences, FY2025 and FY2026 |
| Engine golden fixtures | 123 of 123 pass (agent run) |

---

## G. Not checked, and why

- **FY2025 per-district components and two-year sizing.** The SY2022-23 counts and per-district weighted amounts aren't on file.
- **FY2027 rates town by town.** There is no AOE FY2027 spending file; only the 6 FY2027 golden fixtures were run.
- **The statewide adjustment rebuilt from grand lists.** The FY2026 and FY2027 grand lists aren't on file.
- **Sources the first version listed as missing, captured in #177** (via `npm run vt:fetch`, 2026-12-20):
  - `model/statute/2026-12-20/16-vsa-946.txt` (early college)
  - `model/statute/2026-12-20/16-vsa-4013.txt` (English-learner definition; the page carries a "[Reserved]" version and the in-force text)
  - `model/statute/2026-12-20/16-vsa-4031.txt` (unorganized towns and gores)
  - `model/statute/2026-12-20/32-vsa-6066.txt` (income sensitivity)
  - `intake/vt-legislature/2026-acts/ACT164 As Enacted.pdf` (Act 164 of 2026)
  - `intake/vt-legislature/2025-acts/ACT073 As Enacted.pdf` (Act 73 of 2025)
  They are on file but this review's findings were not re-checked against them, except E1 and E8.
- **Still not snapshotted:** 16 V.S.A. ch. 11 (union formation).
- **Student-level ADM rules** (part-time, tuition, pre-K hours). These need student data.
- **Bond and capital-reserve amounts by district** (B6).
- **The 48 FY2025 towns in more than one district.** There is no town split for FY2025.
- **About 30 public numeric claims** that rest on documents not in the repo, such as the income limits and the "87 percent borrowing" figure. They are listed in COMBDATA "Not checked".
- **No official worked example of the foundation formula exists on file**, so the FY2030 engine can't be checked against a State figure.

## Suggested next steps (for you to pick)

1. **Raise with AOE in one letter:** A1, A3, A4 and A5 (all about which years and counts feed LTWADM), A7, A9 and B2. Add A6 for the Tax Department and Legislative Counsel.
2. **Fix our engine:** C1 (a High-severity bug in the combiner) and D1. D2 and D3 are small but make the goldens exact.
3. **Fix our public text:** E2, E3 and E4 (done in #176); E5 (done in #172).
4. **Request data:** AOE's excess-spending calculation by district (B6), its threshold worksheet (B5) and the SY2022-23 counts (A1 and A5).
