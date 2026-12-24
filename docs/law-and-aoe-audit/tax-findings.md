# TAX audit: education spending to billed homestead and nonhomestead rates, FY2025–FY2027

Auditor: TAX agent, 2026-12-20. Repo read-only at `the repo` (origin/main 1bfe433).
All scripts and outputs are in `docs/law-and-aoe-audit/scripts/tax/`:
`load.py` (loaders), `check_pupils.py` → `check_pupils.out`, `reproduce.py` → `reproduce.out`,
`detail.py` → `detail.out`, `detail2.py` → `detail2.out`, `musd.py` → `musd.out`, `blend.out`,
`act84_check.py` → `act84_check.out`, `nipa.out`. Milton run: `milton.mts` (run from a scratch copy of the repo, `repo-copy/`, which is not committed; it was an rsync copy of the
worktree, git-initialised so `build-data` would run). Nothing was written in the worktree.

The statute versions I read: 32 V.S.A. §§ 5401 and 5402 at `model/statute/2026-12-16/`, using the in-force
("effective until contingency met" / "until July 1, 2027") text unless noted. 32 V.S.A. § 5402b at `model/statute/2026-12-19/`,
version "effective until July 1, 2028". 16 V.S.A. § 4001 at `2026-12-16`, § 4010 at `2026-11-29`. The acts are under
`2026-10-22/` (Act 84 Sec. 3; Act 183 Secs. 16, 17, 25), `2026-11-29/act-2024-183-secs-2-25.txt` and `2026-11-28/` (Act 24 of 2025,
Act 169 of 2026).

## Scope

| Step | Law | Engine | AOE / Tax source |
|---|---|---|---|
| Education spending | 16 V.S.A. § 4001(6), 2026-12-16 lines 75-84 (32 V.S.A. § 5401(8) points there) | input (`model-compute.ts:170`) | `warehouse/aoe-edspend/fy2025.yaml`, `fy2026.yaml` |
| Per pupil = spending ÷ weighted LTM | 16 V.S.A. § 4010(f), 2026-11-29 lines 106-109; § 4001(12) lines 110-111 | `perWeightedPupil` / `perPupilEducationSpending` | edspend `pupils`, `spending_per_pupil`; `warehouse/aoe-weighting/fy2026.yaml` |
| Excess spending exclusions | § 4001(6)(B) lines 82-84 (bonds before July 1, 2024); § 5401(12)(A) lines 163-166 (capital reserve, 24 V.S.A. § 2804(b)) | `comparedSpending` tax.ts:198-266 | not published per district (none on file) |
| Excess threshold | § 5401(12)(B), 2026-12-16 lines 167-175; 2026-07-29 lines 134-141 (NEEP) | `excessSpending` tax.ts:289-364; `inputs.statewide_average_per_pupil` | $15,926 (FY2026) and $16,470 (FY2027), as cited in `model/parameters/fy2026.yaml:67`, `fy2027.yaml:70` |
| Spending adjustment, floor of 1 | § 5401(13)(A) lines 183-188 | `spendingAdjustment` tax.ts:369-392 | Tax table `district_rate` |
| Yields, nonhomestead rate | § 5401(15), § 5402b(b); Act 183 Sec. 2; Act 24 Sec. 1; Act 169 Sec. 1 | `yield.*`, `tax.nonhomestead_base_rate` | `warehouse/tax-rates/fy2025-27.yaml` |
| Equalized homestead rate | § 5402(a)(2), lines 17-21 | `equalizedHomesteadRate` tax.ts:397 | `district_rate` |
| Act 84 transition | Act 84 Sec. 3(a)-(d), amended by Act 183 Secs. 16 and 17 | `transitionRate` tax.ts:469-552 | `warehouse/aoe-act84/fy2025.yaml` (AOE worksheet 2-8-2024) |
| Union and member-town rates | § 5402(e)(1)-(2), lines 130-148 | not modelled (`combine.ts:433` not computable); `tools/src/ltwadm-correction.ts:310-331` | `aoe-weighting/fy2026.yaml` town×district rows |
| Statewide adjustment | § 5401(17), lines 211-213 | `tax.statewide_adjustment` | SA column, Tax table |
| Billed rate = rate ÷ (CLA ÷ SA) | § 5402(b)(1), lines 49-60 | `billedHomesteadRateParts` tax.ts:423-455 | `homestead_rate`, `cla_over_sa` |
| Nonhomestead billed | § 5402(a)(1) lines 15-16; yield acts ("notwithstanding (a)(1)") | `nonhomesteadRate` tax.ts:585-589 | `nonhomestead_rate` |
| Unorganized towns and gores | 16 V.S.A. § 4031 (not snapshotted; quoted on AOE's Act 84 worksheet) | none | `district_rate` = 1.0000 |
| Income sensitivity | § 5401(13)(B) lines 189-192; § 5401(16); Act 84 Sec. 3(e) | `incomeBasedRate` tax.ts:598-609 (unused) | not checked |

## Findings

### TAX-1: The Tax Department divides by CLA ÷ SA rounded to 4 places; the engine divides by the exact ratio
- **Kind:** Our engine vs AOE
- **Status:** CONFIRMED
- **Severity:** Low (±$0.0001–0.0002 per $100 in about 40% of towns; can fail a 4-decimal comparison)
- **Law:** § 5402(b)(1) says the rate is "divided by the number resulting from dividing the municipality's most recent common level of appraisal by the statewide adjustment" (5402.txt lines 50-51). It sets no rounding.
- **AOE does:** The Tax table prints `cla_over_sa` at 4 places. For every row, the printed figure is round(CLA/SA, 4), and the homestead and nonhomestead rates are divided by that rounded figure.
- **We do:** `quotient(cla, statewide)` with no rounding, then the rate ÷ that ratio (tax.ts:442-451). `tools/src/ltwadm-correction.ts:331` already uses the rounded `cla_over_sa`.
- **Evidence:** `detail.out`, last block. Published district rate ÷ rounded CLA/SA reproduces the published homestead rate in **260/260** towns in both FY2026 and FY2027. With the exact ratio it reproduces 150/260 (FY2026) and 174/260 (FY2027). In FY2026 the exact ratio gives gaps of −0.0001 (58 towns), +0.0001 (50) and +0.0002 (1). Nonhomestead gives the same result: 260/260 rounded, 151/260 and 179/260 exact. The goldens pass only because their tolerance is 0.0001 (`goldens.test.ts:225`). This is the "CLA ÷ SA rounding" that the goldens README notes for Williston, Colchester and Fayston.
- **Suggested action:** Round CLA ÷ SA to 4 places in `billedHomesteadRateParts`, and note that this is the Department's convention, not statute. Then drop the billed-rate exclusions from the goldens.

### TAX-2: The union-town blend uses weighted LTWADM; § 5402(e)(2)(C) names unweighted long-term membership
- **Kind:** AOE vs law (Unclear law: the text was never updated for Act 127's weighted membership)
- **Status:** CONFIRMED (that the Department uses weighted shares); READING (that the law says unweighted)
- **Severity:** Medium (41 of 42 multi-district towns; up to ±$0.03 per $100 equalized)
- **Law:** The combined rate is weighted "based upon the ratio of union school long-term membership, as defined in 16 V.S.A. § 4001(7), from the member municipality to total long-term membership of the member municipality" (5402.txt lines 141-147). § 4001(7) is long-term membership, unweighted: the two-year ADM average plus state-placed students (4001.txt lines 96-101). Weighted long-term membership is a different term, § 4001(12) (lines 110-111).
- **AOE does:** It blends by each town's weighted LTWADM in each district (`aoe-weighting/fy2026.yaml` `towns[].by_district[].ltwadm`).
- **We do:** The engine does not model the blend (`combine.ts:433` returns not computable). The LTWADM-correction tool blends by weighted LTWADM, the same as the Department (`ltwadm-correction.ts:320`).
- **Evidence:** `reproduce.py`, FY2026 town level. Weighted shares reproduce **213/253** district rates and unweighted shares 198/253. Fifteen towns match only with weighted shares (`detail.out`). If the blend used § 4001(7) membership, 41 of 42 multi-district towns would move (`blend.out`). The largest moves: Holland −0.0299 equalized (−$38 per $100k on the bill), Jay +0.0272 (+$26), Morgan −0.0258, Westfield +0.0178, Derby −0.0152, Hyde Park +0.0139, Westminster +0.0130.
- **Suggested action:** Ask the Department and AOE which membership § 5402(e)(2)(C) means after Act 127. Record the answer on the methodology page. If the engine models the blend, follow the Department and label it as a practice that departs from the statute text.

### TAX-3: Every large FY2026 residual is a district over the excess threshold where the published rate carries less excess, or none
- **Kind:** Data gap (AOE applies the bond exclusion of § 4001(6)(B); the per-pupil offsets are printed on AOE's FY2026 worksheets, see the updates below; what each is made of is not on file)
- **Status:** CONFIRMED from the worksheets for Hartford, Canaan, Mountain Views and West River (updates below); OPEN for Norwich. The "implied exclusion" column in the table is the original inference and is superseded.
- **Severity:** Medium (High for the 14 towns involved: up to $0.28 per $100 equalized)
- **Law:** "For all bonds approved by voters prior to July 1, 2024, voter-approved bond payments toward principal and interest shall not be included in 'education spending' for purposes of calculating excess spending" (4001.txt lines 82-84). Capital reserve draws are added under § 5401(12)(A) (lines 163-166).
- **AOE does:** The published rates imply an exclusion for these districts (`detail2.out` block B, threshold $15,926, yield $8,596):

  | District (FY2026) | Over threshold, $/pupil | Published vs chain | Implied exclusion |
  |---|---:|---|---|
  | Norwich | 2,368.97 | published 1.9183 = chain with **no** excess | ≥ $1,933,909 (counterfactual only; the worksheet offset is $511.63 per pupil and there is still no charge) |
  | Hartford | 109.34 | published 1.7994 = chain with no excess | ≥ $235,345 (superseded; the worksheet offset is $1,398.03 per pupil) |
  | Mountain Views (7 towns) | 1,426.06 | published 2.0936 vs chain 2.1735 | ≈ $686.98/pupil ≈ $1,006,703 |
  | Canaan | 1,036.32 | published 2.0638 vs chain 2.0938 | ≈ $258.21/pupil ≈ $66,714 |
  | West River A and B (Brookline, Jamaica, Newfane, Townshend, Windham) | 172.86 / 33.79 | published = MUSD rate with no excess (TAX-5) | ≥ overage |
  | Thetford, Marlboro, Hartland, Jay | 1,366.83 / 429.74 / 1,581.96 / 1,197.47 | published = chain **with full** excess | none |
- **We do:** `comparedSpending` takes the bond and capital-reserve amounts as optional inputs, defaulting to none (tax.ts:198-266). No district's amounts are on file, so the engine over-states these rates.
- **Evidence:** The rows above. Four districts take the full penalty, which confirms the 118% rule and that the overage goes into the numerator. Only districts with a bond exclusion would publish less than the chain.
- **Update 2026-12-23 (released worksheets, `intake/aoe-guidance/pr178-finance-evidence/`):** three of the rows above are settled by offsets printed on the worksheets, so no amount has to be inferred. AOE's FY2026 final worksheets net a per-pupil offset from spending before the threshold test. AOE describes these offsets as pre-July-2024 bond exclusions (January 9, 2026 update, page 11: "38 districts declared about $40M in excluded spending"; April 30, 2026 memo, page 2); what each district's is made of is not on file. Canaan: offset 258.09 ÷ 8,596 = 0.0300, the gap between published 2.0638 and the chain 2.0938. Mountain Views (Woodstock union column): offset 686.57 ÷ 8,596 = 0.0799, which matches the 0.0799 gap to within 0.0001. Hartford: offset 1,398.03 takes spending of 16,035.34 under the $15,926 threshold, so no charge (PDF page 5). Norwich is different: its worksheet nets offset 511.63 from 18,294.97, which leaves 1,857.34 over the threshold, yet line 3 is blank and the rate carries no charge (PDF page 5). The Agency's April 30, 2026 testimony (page 3) says historically it has not applied excess spending to interstate districts and defers to Counsel. Norwich is the one open case in TAX-3. Its offset's make-up is not on file.
- **Update 2026-12-24:**
  - West River is an offset case too. Jamaica's FY2026 worksheet (PDF page 3) prints offsets of 165.73 (West River UED, 15,959.79 per pupil) and 172.89 (the modified union district, 16,098.86), which take both parts under $15,926, so neither is charged.
  - The JFO draft table that marks Norwich "exempt" is dated May 29, 2026 (budget data as of May 18). It lists $0 of FY2027 exclusions for Norwich.
  - No statute excludes interstate districts or their members from excess spending in 16 V.S.A. chapters 11, 15 and 133, 32 V.S.A. chapter 135, or Acts 127, 84, 183, 73, 164, 169 and 170. § 4001(10) lists "the member school districts of an interstate school district" as school districts. The only interstate carve-out is the contingent § 5401(22) supplemental-spending cap. The compact section is at `model/statute/2026-12-24/16-vsa-781.txt`.
- **Suggested action:** Get AOE's FY2026 and FY2027 excess-spending calculation by district (bond P&I excluded, capital-reserve add-on). Load it as a warehouse record and feed it to `ExcessSpendingAdjustments`. Until then, flag these districts on their pages. (Superseded for Canaan, Mountain Views and Hartford by the update above: their offsets are on the worksheets; West River's too, as of 2026-12-24. Norwich remains open.)

### TAX-4: The four districts "published above the chain" in docs/act-127-transition.md are a join error
- **Kind:** Our engine vs AOE (analysis docs)
- **Status:** CONFIRMED
- **Severity:** Low (docs only, but they send readers hunting for causes that do not exist)
- **Law:** § 5402(e)(2) blending, lines 135-147.
- **AOE does:** The rows the doc treated as each union district's own published rate are member towns' blended rates (`detail2.out` block D). Orleans Southwest 1.8195 is **Stannard**. Bellows Falls 1.4886 is **Rockingham**. Mt. Anthony 1.3044 is **North Bennington and Shaftsbury**. Lamoille North B 1.5241 is **Cambridge**. The same happens with North Country Sr 1.4251 (**Brighton**) and West River B 1.7207 (**Windham**).
- **We do:** `docs/act-127-transition.md:137-154` lists them as open residuals and says each is "probably not about the transition at all".
- **Evidence:** Blending each town's districts by AOE's weighted shares reproduces every one of these towns to within ±0.0001 (`detail.out`): Stannard 1.8194 vs 1.8195, Rockingham 1.4885 vs 1.4886, Shaftsbury 1.3522 vs 1.3523, Cambridge 1.5242 vs 1.5241. Windham reproduces at 1.7207 once West River B carries no excess (TAX-3).
- **Suggested action:** Rewrite the residual table at town level. What remains is TAX-3 (excess), TAX-5 (MUSD), Buels Gore (TAX-13) and ±0.0001 rounding (TAX-7).

### TAX-5: A modified unified union charges one rate to towns in both parts, blended by the members' combined LTWADM
- **Kind:** Unclear law (§ 5402(e) names only unified and union districts)
- **Status:** CONFIRMED for Lamoille North; INFERENCE for West River (it also depends on TAX-3)
- **Severity:** Low (10 towns; the per-town blend misses by up to ±0.012)
- **Law:** § 5402(e)(1): a unified union member uses "a spending adjustment ... based upon the per pupil education spending of the unified union" (lines 132-134). Modified unions are not mentioned.
- **AOE does:** Belvidere, Eden, Hyde Park, Johnson and Waterville all get 1.5407. Brookline, Jamaica, Newfane and Townshend all get 1.8647.
- **We do:** The engine has no MUSD rule. The LTWADM-correction tool blends town by town, giving Belvidere 1.5311, Eden 1.5525 and so on.
- **Evidence:** `musd.out`. Lamoille North: A at 1.6597, weight 1,106.72, and B at 1.4263, weight 1,151.35 (the members' share of B) give **1.5407**, exact. West River: the same method with no excess on either part (TAX-3) gives **1.8647**, exact; with excess it gives 1.8768. Update 2026-12-24: AOE's own worksheets show both. Hyde Park's (PDF page 3) prints 50.99% × 1.4263 + 49.01% × 1.6597; Jamaica's prints the offsets that take both West River parts under the threshold (`intake/aoe-guidance/pr178-finance-evidence/`).
- **Suggested action:** Model an MUSD as one district for its full members (the part A towns). Partial members (Cambridge, Windham) keep the § 5402(e)(2) blend.

### TAX-6: FY2025: the Department used AOE's printed per-pupil figure, which for Canaan and NEK Choice is not AOE's own spending ÷ pupils
- **Kind:** AOE internal inconsistency
- **Status:** CONFIRMED (the reproduction); OPEN (the cause)
- **Severity:** Low (Canaan and the 11 NEK Choice towns, about 0.011–0.013 per $100)
- **Law:** § 4010(f): per pupil education spending "shall equal a school district's education spending divided by its weighted long-term membership" (4010.txt lines 108-109).
- **AOE does:** `aoe-edspend/fy2025.yaml` prints a per-pupil figure that is not spending ÷ pupils for two districts. Canaan: 3,594,157 ÷ 273.60 = 13,136.54, printed 13,029.73. Northeast Kingdom Choice: 6,531,757 ÷ 520.24 = 12,555.28, printed 12,424.31. The Tax rates follow the printed figures.
- **We do:** The engine takes spending and LTWADM and divides them. The goldens README lists Canaan and NEK Choice as unexplained.
- **Evidence:** `reproduce.out`, `detail.out`, `detail2.out` block A. FY2025 single-district towns reproduce 186/211 with spending ÷ pupils and 197/211 with AOE's printed figure. Adding a 5-place rounding of the spending adjustment (TAX-7) gives **209/211**. The two left are Ferdinand and Somerset, unorganized towns at 1.0000 (TAX-13). Canaan's printed figure implies 275.85 pupils (+2.25); NEK Choice's implies 525.73 (+5.49). Act 183's FY2025 Canaan provisions were not read.
- **Suggested action:** Read Act 183's Canaan and NEK sections. Use AOE's printed per-pupil figure for FY2025 golden inputs, citing it.

### TAX-7: Rounding conventions the statute does not state
- **Kind:** Unclear law / judgment call
- **Status:** CONFIRMED (Act 84 rounding and the FY2025 rounding); OPEN (19 FY2026 towns at ±0.0001)
- **Severity:** Low
- **Law:** The amended Act 84 Sec. 3(c) gives "$0.01 for every relative percent decrease ... divided by the statewide adjustment, rounded to the nearest whole cent". The phase-out is "80 percent of the rate decrease it received under subsection (b)" (act-2024-183-secs-16-17-25.txt lines 33-51). Subsection (b) produces a percentage, not a decrease, so the cross-reference is a drafting slip.
- **AOE does:** Tested at town level on FY2026, 253 towns (`reproduce.out`):

  | Act 84 decrease rounding | Towns matched |
  |---|---:|
  | 3 places | **213** |
  | literal 0.8 × round(d/SA, 2) | 147 |
  | 2 places | 141 |
  | unrounded | 139 |
  | 4 places | 132 |

  The three-place convention is re-confirmed. FY2025 matches best with the spending adjustment rounded to 5 places, 209/211; FY2026 does not (207/253, versus 213 without it). In FY2026, rounding each district rate to 4 places before blending lifts the count to 218. The 19 towns left at ±0.0001 are mostly blended towns: North Country, Lake Region, Athens and Grafton, plus Burlington and South Burlington. No rule I tested explains all of them.
- **We do:** 3-place rounding (tax.ts:522), with a note that it is a convention. No other rounding.
- **Evidence:** Above. The doc's 86/97 district-level count is consistent with this result (re-run at town level, not district level).
- **Suggested action:** Record the confirmation of the three-place rounding (`docs/act-127-transition.md:123` still says "source: TODO"). Ask the Department for its rounding at each step: per pupil, adjustment, district rate, blend weights.

### TAX-8: The engine's statewide-average inputs are rounded, so its thresholds are $15,926.46 and $16,470.44
- **Kind:** Our engine vs AOE
- **Status:** CONFIRMED
- **Severity:** Low (flips Hartland FY2026 by 0.0001)
- **Law:** § 5401(12)(B): 118% of the statewide average increased by inflation (lines 167-175).
- **AOE does:** It publishes thresholds of $15,926 (FY2026) and $16,470 (FY2027), as cited in `fy2026.yaml:66-69` and `fy2027.yaml:69-72`.
- **We do:** `inputs.statewide_average_per_pupil` is 13497 (fy2026.yaml:59) and 13958 (fy2027.yaml:62). Multiplied by 1.18 these give 15,926.46 and 16,470.44.
- **Evidence:** `check_pupils.out`, and `detail.out` ("threshold 15926 vs 15926.46 flips: Hartland 0.0 → −0.0001").
- **Suggested action:** Store the published threshold, or the average unrounded (15926/1.18 = 13,496.61), so the product equals AOE's figure.

### TAX-9: The excess-spending base and index cannot be reproduced, and the index wording changed in 2026
- **Kind:** Unclear law / Data gap
- **Status:** OPEN
- **Severity:** Medium (the threshold decides which districts pay the penalty)
- **Law:** At the 2026-07-29 snapshot (lines 134-141), § 5401(12)(B) inflates "the statewide average district per pupil education spending for fiscal year 2025" by the "New England Economic Project cumulative price index". The in-force text at 2026-12-16 (lines 167-175, history "2025, No. 164 (Adj. Sess.), § 14, eff. June 18, 2026") uses the "NIPA implicit price deflator ... for state and local government consumption expenditures and gross investment". So NEEP governed the FY2026 and FY2027 determinations (November 2024 and November 2025), and NIPA governs from June 18, 2026. Act 164's text is on file since #177 (`intake/vt-legislature/2026-acts/ACT164 As Enacted.txt`, Sec. 14). `docs/excess-spending-threshold.md:203` says "NEEP for FY2025–FY2027", which is right for the determinations but stale as a statement of current text.
- **AOE does:** $15,926 and $16,470. AOE's own FY2025 figures give two candidate bases: total spending ÷ total LTWADM = **13,168.86** (`aoe-edspend/fy2025.yaml` statewide_total), and the simple mean of district per-pupil figures = 13,260.66. With the first, the implied inflation is ×1.02489 to FY2026 and ×1.05990 to FY2027. NIPA actuals FY2026/FY2025 = 1.03345 would give $16,059 (`nipa.out`), so NIPA actuals do not reproduce the figure (expected, since the determination used NEEP, a forecast).
- **Update 2026-12-23 and 2026-12-24 (published slides, `intake/aoe-guidance/pr178-finance-evidence/`):** the arithmetic is published, so the title's "cannot be reproduced" now applies only to the base and the FY2027 index.
  - FY2026: the AOE and Tax webinar of December 12, 2024, slide 17, gives "NEEP CPI" 130.2 and 133.5, a factor of 102.5%, and 13,168 × 102.5% = 13,497, × 118% = 15,926. The slide labels the 13,168 "Round to 0 decimal places". The 13,168.86 above comes from a file last saved on 2026-10-16 (`aoe-edspend/fy2025.yaml` banner), so the base at the time was a little lower; it was not cut off.
  - FY2027: JFO's slides of May 13, 2026 give 13,958 (slide 6), and 13,958 × 118% = 16,470.44. That is 13,168 × 106.0%. Slide 6 calls the inflation "NIPA", before Act 164 took effect; which index was used is still open.
  - FY2028 on: Act 169 of 2026, Secs. 6–7 replace the rule (115.5% of a NIPA-inflated base, rounded up).
- **We do:** We take the threshold ÷ 1.18 as the input. That is fine as an input, but nothing checks it.
- **Evidence:** `check_pupils.out`, `nipa.out`. The `params/fy2027-excess-threshold-16746` branch does not exist in this clone or on origin (`git for-each-ref` and `git ls-remote` found nothing). $16,746 would imply ×1.07766.
- **Suggested action:** Get AOE's worksheet (the FY2025 base, which average, which pupils, and the NEEP factors). Decide which of $16,470 and $16,746 governs FY2027.

### TAX-10: Act 84 decreases are built on AOE's single-year FY2025 LTWADM, so the admitted error runs through FY2029
- **Kind:** AOE vs law
- **Status:** CONFIRMED (the inputs are identical); INFERENCE (the size of the effect)
- **Severity:** Medium (39 districts' decreases through FY2029)
- **Law:** Act 84 Sec. 3(a)(3)-(4): shares of "long-term weighted average daily membership for fiscal year 2025 using the funding formula created by 2022 Acts and Resolves No. 127" (act-2024-084-secs-3-5.txt lines 52-64). § 4001(7) calls for a two-year average.
- **AOE does:** The worksheet's "FY25 Act 127 Final LTW ADM" equals the FY2025 edspend `pupils`, the LTWADM AOE has admitted used one year of counts, for **39/39** districts. The worksheet header says it used "2-year average daily membership, economic disadvantage, English language learners" (worksheet .txt line 3), which contradicts the press release.
- **We do:** We take AOE's FY2025 decrease as an input (`aoe-act84/fy2025.yaml`).
- **Evidence:** `act84_check.out`. The worksheet is internally consistent: one statewide ratio k = T_pre/T_post in [0.61753, 0.61795] reproduces all 39 printed percents, the cents equal |percent|, and the FY2026-29 columns equal round(share × FY2025, 2).
- **Suggested action:** When the corrected two-year LTWADM exists for FY2025, recompute each district's relative share change and show which whole-cent decreases change. Raise it alongside the LTWADM correction.

### TAX-11: The engine's nonhomestead rate divides the yield-act rate by SA, which the Department does not do
- **Kind:** Our engine vs law
- **Status:** CONFIRMED
- **Severity:** Low (the function is used only in `estimated-range.test.ts`)
- **Law:** Each yield act says: "Notwithstanding 32 V.S.A. § 5402(a)(1) ... the nonhomestead property tax rate shall be $1.703 per $100.00 of equalized education property value" (Act 24 lines 25-27; Act 169 lines 33-35, $1.643; Act 183 Sec. 2(3), $1.391). The act's figure replaces "$1.59 divided by the statewide adjustment".
- **AOE does:** Nonhomestead billed = 1.703 ÷ round(CLA/SA, 4) in 260/260 towns (FY2026), and 1.643 ÷ … in 260/260 (FY2027). FY2025 is 1.391 ÷ CLA, 260/260.
- **We do:** `nonhomesteadRate` = `tax.nonhomestead_base_rate` ÷ SA (tax.ts:585-589), which is 2.3535 for FY2026. Divided by CLA ÷ SA that becomes 1.703 ÷ CLA, which matches **0/260** (`detail.out`).
- **Suggested action:** Drop the ÷ SA when the parameter is the yield-act rate, or rename the parameter. Do it before any page uses the function.

### TAX-12: incomeBasedRate leaves out excess spending, the floor of one, and the Act 84 decrease
- **Kind:** Our engine vs law
- **Status:** READING
- **Severity:** Info (unused in production code; grep finds no caller)
- **Law:** § 5401(13)(B): "the greater of one or a fraction in which the numerator is the district's per pupil education spending plus excess spending ... and the denominator is the income dollar equivalent yield" (5401.txt lines 189-192). Act 84 Sec. 3(e) applies the decrease to the income percentage. Act 183 Sec. 2(4) raised FY2025 credits by 13%.
- **AOE does:** Not checked (§ 6066 is not on file).
- **We do:** (spending ÷ income yield) × 0.02, with no excess, no floor and no decrease (tax.ts:598-609).
- **Suggested action:** Fix it before using it, or delete it. Income sensitivity stays "not modelled".

### TAX-13: The engine has no rule that fixes unorganized towns and gores at 1.00
- **Kind:** Our engine vs law
- **Status:** READING (§ 4031 is not snapshotted; the rule is quoted from AOE's worksheet); CONFIRMED that the published rates follow it
- **Severity:** Low
- **Law:** AOE's Act 84 worksheet: "16 V.S.A. § 4031 sets their equalized homestead tax rate at one".
- **AOE does:** All 9 rows (Averill, Avery's Gore, Buels Gore, Ferdinand, Glastenbury, Lewis, Somerset, Warner's Grant, Warren Gore) show district_rate 1.0000 in FY2025, FY2026 and FY2027 (`detail.out`).
- **We do:** The ordinary chain: Buels Gore FY2026 1.8362; Ferdinand FY2025 2.7312; Somerset FY2025 1.5470.
- **Suggested action:** Snapshot 16 V.S.A. § 4031 and add an "unorganized: rate 1.00" path, or mark these rows not computable.

### TAX-14: /model/ still divides AOE spending by its own computed membership (Milton FY2026 re-run)
- **Kind:** Our engine vs AOE
- **Status:** CONFIRMED
- **Severity:** Medium (no longer 43% off, but the structural cause remains)
- **Law:** § 4010(f) divides by the district's weighted long-term membership, which AOE determines.
- **AOE does:** Milton FY2026: LTWADM 2,417.47, spending $33,266,933, published district rate 1.5239, billed 1.2462.
- **We do:** `model-compute.ts:179` `perWeightedPupil(ctx, spending, membership.total)`, where `membership.total` is computed from the form's boxes.
- **Evidence:** `milton.mts` ran `computeModel` with the boxes the prefill fills (AOE grade bands from `resolved-adm.json`, AOE FY2026 poverty 622.31 and EL 46, density 207.9, CLA 0.8848, Act 84 0.07, statewide average 13497). Result: membership **2,397.13** (−0.84% against AOE), per pupil $13,877.80 (below the threshold, so the original false penalty is gone), equalized **1.5374** against 1.5239, billed **1.2573** against 1.2462 (+$0.0111). The 43% error from the 2026-11-24 feedback is fixed by the AOE-count prefill, but the tool still does not use AOE's published LTWADM.
- **Suggested action:** In live (non-adjusted) mode, default the denominator to AOE's published LTWADM and show the computed membership beside it as a what-if. The membership audit area should explain the remaining 20.34 pupils.

### TAX-15: Stale citation quotes in the FY2026 parameter file
- **Kind:** Data gap (documentation)
- **Status:** CONFIRMED
- **Severity:** Info
- **Law:** n/a. The values are right: Act 24 Sec. 1 sets $8,596, $12,172 and $1.703 (act-2025-024 lines 21-27).
- **We do:** `fy2026.yaml:358` says "Left null rather than assumed" beside `value: 1.703`. Lines 456 and 473 say "has not been transcribed here" beside 8596 and 12172. All are marked `verified: true`.
- **Suggested action:** Re-cite these three to the Act 24 snapshot.
- **Fixed 2026-12-21:** re-cited to 2025 Acts No. 24, Sec. 1(1)-(3) and re-signed by James Nadeau (audit item E7, `docs/audit-signoff-worksheet.md`); the old quotes are in each entry's `structural_note`.

## Checked and OK

| Step | Evidence |
|---|---|
| FY2025, FY2026 and FY2027 yields and nonhomestead rates | Act 183 Sec. 2: $9,893, $10,110, $1.391 (2026-11-29 lines 16-25). Act 24 Sec. 1: $8,596, $12,172, $1.703 (2026-11-28 lines 21-27). Act 169 Sec. 1: $9,401, $12,960, $1.643 (lines 28-35). All equal `model/parameters/fy202X.yaml`. Re-confirmed. |
| Statewide adjustment values | SA is 0.7236 on 260/260 FY2026 rows and 0.7033 on 260/260 FY2027 rows. `cla_over_sa` = round(CLA/SA, 4) on 260/260 rows both years (`detail.out`). FY2025 has no SA (Act 183 Sec. 25(b): effective July 1, 2025). |
| Billed homestead and nonhomestead rates from the published district rate | FY2025: district ÷ CLA 260/260; 1.391 ÷ CLA 260/260. FY2026 and FY2027: 260/260 each with rounded CLA ÷ SA (TAX-1). |
| AOE pupils = AOE LTWADM, and per pupil = spending ÷ pupils | FY2026: 122/122 districts' `pupils` equal `aoe-weighting/fy2026.yaml` `ltwadm_published`; `spending_per_pupil` = round(spending/pupils, 2) for 122/122; sums equal the statewide total (1,988,482,210 ÷ 142,564.12). FY2025: 120/122 (TAX-6 for the two exceptions); the FY2025 weighting file has no LTWADM to compare (`check_pupils.out`). |
| Excess penalty suspended in FY2025 | 209/209 organized single-district towns reproduce with no excess (`detail2.out`). |
| Excess rule (118%, overage added to the numerator) in FY2026 | Thetford, Marlboro, Hartland and Jay reproduce with the full penalty (TAX-3 table). |
| Floor of one (§ 5401(13)(A)) and Act 84 floor of $1.00 (Sec. 3(d)) | No district_rate below 1.0000 in any year. Stratton FY2025 is held at 1.0000 (decrease 0.14). |
| Act 84 shares and ÷ SA | 1 in FY2025 (no SA), 0.8 ÷ 0.7236 in FY2026 with 3-place rounding (213 town matches against 132–147 for other readings); 0.6 ÷ 0.7033 in FY2027 through the goldens. |
| Town-level reproduction, FY2026 | 213/253 exact. All 40 misses are classified: 19 at ±0.0001 rounding (Cambridge among them), 10 in the MUSDs (9 full members under TAX-5, plus Windham), 7 Mountain Views, plus Norwich, Hartford and Canaan for excess (TAX-3), and Buels Gore (TAX-13). The 6 towns not computed are unorganized with no edspend row. |
| Engine goldens | `npx vitest run model/src/goldens.test.ts` in repo-copy: 123/123 pass (6 FY2027, 6 FY2026, 7 FY2025 fixtures). Re-confirmed. |
| Act 84 worksheet arithmetic | Internally consistent (TAX-10). |

## Not checked

- **Statewide adjustment from its inputs (§ 5401(17)).** There are no FY2026 or FY2027 per-town education or equalized grand-list values on file (`warehouse/tax-rates-history` has older years only), so 0.7236 and 0.7033 could not be rebuilt.
- **FY2027 district rates for every town.** There is no AOE FY2027 spending workbook on file. Only the six FY2027 goldens were re-run; the README's "11 of 15" is taken from `model/goldens/README.md`, not re-run. Billed-from-district reproduction is 260/260 (TAX-1).
- **FY2025 multi-district towns (48).** The FY2025 weighting file has no town × district split, so their blends could not be checked.
- **Bond exclusion and capital-reserve amounts by district.** Not published on file (TAX-3). (2026-12-23: the per-pupil offsets for eight towns' worksheets are now in `intake/aoe-guidance/pr178-finance-evidence/`; what they are made of is still not on file.)
- **NEEP index values, Act 164 of 2026 § 14, and the `params/fy2027-excess-threshold-16746` branch.** None was on file or in this clone when this was written (TAX-9). (Since then: Act 164 is on file, #177; the FY2026 NEEP values 130.2 and 133.5 are on webinar slide 17. The FY2027 index values are still missing.)
- **16 V.S.A. § 4031 and 32 V.S.A. § 6066 text, Act 169 Sec. 3 (§ 6061 statewide-adjustment correction), and Act 183's Canaan and NEK FY2025 provisions.** Not snapshotted. Nothing was fetched, to keep within the time budget and legislature crawl etiquette.
- **The FY2027 rate table re-issue.** The warehouse holds FY27EdTaxRates_120726 (re-issue); its differences from the 2026-07-29 table were not diffed. Two rows have budget status "B" (§ 5402(b)(3) interim rate); not examined.
- **Income-sensitized rates.** Not modelled (TAX-12).
