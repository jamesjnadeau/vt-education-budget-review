# FOUNDATION audit: Act 73 of 2025 / Act 170 of 2026 foundation formula, transition, small-and-sparse grants

Auditor: subagent, 2026-12-20. Worktree `the repo` (read-only). Scripts and fetches under `docs/law-and-aoe-audit/scripts/foundation/`.
Contingent text read throughout (the "[Effective July 1, 2029 if contingency met]" versions), not the in-force text.

**Engine tests:** `npx vitest run model/src/foundation model/src/small-sparse` → 5 files passed, 95 tests passed, 15 skipped (all 15 in `small-sparse-goldens.test.ts`: "does not divide by total area" / "gives a different answer under the other reading of the enrollment basis" cases, skipped by design, not by missing data). No failures.

**Official worked example:** none on file. Searched `intake/`, `docs/`, `warehouse/` for "foundation formula", "educational opportunity payment", "15,033". Only the JFO fiscal note `intake/vt-legislature/2026-acts/H.955-Fiscal-Note_As-Enacted-ID-406213.pdf` (no formula arithmetic; it says Secs. 79–83 have "no estimated fiscal impact" and gives the effective-date table), the enacted acts, and our own docs. The only worked example is the repo's own Burlington run in `docs/foundation-transition-review-worksheet.md` §2.3, which is engine output, not an official figure. So the engine cannot be checked against a published foundation figure (see Not checked).

**Signature status:** `fy2030-foundation.yaml`: all 21 entries `verified: true`, `verified_by: James Nadeau` (2026-12-17; the four phase-in shares re-signed 2026-12-19), `contingent: true`; the file header says `status: draft` by owner decision. `fy2030-small-sparse.yaml`: 17 statutory entries `verified: true` (2026-11-22, "automated read ... countersigned by James Nadeau"; stacking rule signed on his reading), all `contingent: false`, file `status: draft`; framework entries are `is_law: false` (SBE proposal) and two `open_questions` unsigned.

## Scope

| Step | Statute | Engine | AOE / other source |
|---|---|---|---|
| Base amount $15,033, inflation-adjusted FY2025→FY, rounded up | 16 V.S.A. § 4001(16) (`model/statute/2026-12-16/16-vsa-4001.txt` l.129-137) | `foundation-payment.ts` `priceRatioNode`, `restatedUp` (l.126-209); key `foundation_formula.base_amount` | BEA NIPA 1.1.9 line 26 `warehouse/bea-deflator/state-local-deflator.yaml` |
| Categorical base $6,800 (separate quantity) | § 4011(b), § 4001(13) (`2026-12-16/16-vsa-4011.txt` l.33-42) | key `foundation_formula.categorical_base_amount`; **not read by any engine code** | — |
| Weights | § 4010(d)(1)-(6) (`2026-11-29/16-vsa-4010.txt`, contingent, l.182-200); Act 73 Sec. 35 PDF p.74-76 | `buildFoundation` weightedMembership (prek, poverty, EL level 5-6 only) | `warehouse/aoe-weighting/fy2026.yaml` (counts) |
| Hold harmless 96.5% | § 4010(e) (l.201-203) | **not modelled** | Act 127 Sec. 8(b) suspension FY2025-29 |
| Payment = base × weighted LTM | § 4001(17), § 4010(f) | `formulaPayment` (product) | — |
| Transition payment (gap × 0.8/0.6/0.4/0.2) | Act 170 Sec. 80(a),(c) (ACT170 txt l.6909-6978) | `gap`, `phaseInAmount`, `payment` | AOE FY2025 edspend `warehouse/aoe-edspend/fy2025.yaml` |
| Supplemental spending, cap 10% FY2030-34, 9/8/7/6% FY2035-38 | § 5401(22) (`2026-12-16/32-vsa-5401.txt` l.239-245); Act 170 Sec. 77, 81 (txt l.6486, 6980-7006) | `cap`, `supplemental` (FY2030-34 only) | — |
| Rate transition (gap × share) | Act 170 Sec. 82 (txt l.7008-7036); § 5402(a),(b),(f) | `rateGap`, `ratePhaseIn`, `equalizedRate`, `billedRate` | Tax Dept rates (goldens) |
| Start date / conditions | Act 73 Sec. 70(f)(1) as amended by Act 170 Sec. 18 (txt l.2393-2440); Sec. 86(6) (l.7265-7270) | notes only | JFO fiscal note App. 1 |
| Small / sparse grants $3,157 / $1,954, two-year average, inflation | § 4019 (Act 170 Sec. 29, txt l.3394-3480) | `small-sparse.ts` `enrollmentScreen`, `densityScreen`, `computeGrantLines` | AOE/SBE `intake/sbe/2025-10-10-schools-sparsity-pop-density/*.xlsx` |
| Class size minimums | 16 V.S.A. § 165(a)(9) (Act 73 Sec. 6, act73 PDF l.1314-1385 of my text extraction); § 11(a)(36)-(43) (Act 170 Sec. 29c) | none (docs only) | AOE memo 2026-02-06 |

I also fetched Act 73 as enacted (`fetch/ACT073_As_Enacted.pdf`, sha256 `44f0e817…38f4`, same hash the repo's docs record) and extracted `fetch/act73.txt`. It is NOT in `intake/vt-legislature/` (only 2024 Acts 84/183 and 2026 Act 170 are there). See FOUNDATION-12.

## Findings

### FOUNDATION-1: The § 4010(e) floor (hold harmless) is left out of the payment, and the card's "at least" wording was only safe for FY2030 (since fixed in #162)
- **Kind:** Our engine vs law (owner-acknowledged; reading open)
- **Status:** CONFIRMED (arithmetic); READING (that the floor reaches the payment)
- **Severity:** Medium (moves payment and rate for districts whose FY2029 weighted membership under today's weights exceeds the new-weights figure, which is nearly all of them; labelled contingent)
- **Law:** "(e) Hold harmless. A district’s weighted long-term membership shall in no case be less than 96 and one-half percent of its actual weighted long-term membership the previous year prior to making any adjustment under this subsection" (`model/statute/2026-11-29/16-vsa-4010.txt` l.201-203). § 4001(12) and (17) define weighted LTM and the payment through all of § 4010. Act 73 Sec. 42(b) repeals the Act 127 suspension, so the floor runs FY2030 on (per `docs/foundation-transition-review-worksheet.md` §3.1; Act 127 text `2026-11-29/act-2022-127-secs-8-30.txt` l.19-21 re-read: "hold harmless provision under 16 V.S.A. § 4010(e) is suspended during fiscal years 2025–2029"). Act 170 adds no floor of its own (searched in the worksheet; I did not repeat that search).
- **AOE does:** nothing published for FY2030.
- **We do:** `foundation-payment.ts:212-242` builds `weightedMembership = LTM + prek×w + poverty×w + EL×w(5-6)`; no floor anywhere. `docs/follow-ups.md` rows F1/F2 (l.90-91) carry it as an open question; `foundation-transition-review-worksheet.md` §3 quantifies it.
- **Evidence (re-confirmed):** Burlington `warehouse/aoe-weighting/fy2026.yaml` (district `town/burlington`): LTM 3,448.82, prek 390.03, poverty 1,807.87, EL 502.55, `ltwadm` (today's weighted) 6,972.03. New-weights lower bound = 3,448.82 − 0.54×390.03 + 1.02×1,807.87 + 0.12×502.55 = 5,142.5 (worksheet says 5,142.53). Floor stand-in = 0.965 × 6,972.03 = 6,728.0 (worksheet 6,728.01). So the floor lifts Burlington's weighted membership about 31%. Because Sec. 80(c)(3) freezes the gap against the FY2030 payment, a higher FY2030 payment raises FY2030 and lowers FY2031-33 payments, so "payment is at least X" is not safe for FY2031-33 if the floor applies. The worksheet's dollar figures (+$4.93M FY2030, −$14.78M/−$9.85M/−$4.93M FY2031-33) were taken from it, not re-run; the weighted-membership inputs above were re-run.
- **Update, 2026-12-20:** #162 removed the direction words for FY2031-33 (`FLOOR_LOWERS_YEARS`, `site/src/scripts/foundation-card.ts:196`; the card now adds a "could be lower/higher if the floor applies in 2030" note). "At least" remains for FY2030 and FY2034, where the floor can only raise the payment.
- **Suggested action:** Owner decision on F1/F2 (whether the floor reaches the payment). The card wording no longer needs a change.

### FOUNDATION-2: Weighted membership uses only the lowest EL weight and no special-education, newcomer/SLIFE weights, so the payment is a floor on a floor
- **Kind:** Our engine vs law (documented simplification, R9 signed)
- **Status:** CONFIRMED (code read); magnitude for Burlington computed
- **Severity:** Medium
- **Law:** § 4010(d)(3) EL weights 2.11 / 1.41 / 1.20 / 0.12 by level; (d)(4) newcomer/SLIFE 0.42; (d)(5) special education 0.79 / 1.89 / 2.49 (`2026-11-29/16-vsa-4010.txt` l.186-198).
- **We do:** `foundation-payment.ts:215-240` applies `weights.english_learner.level_5_6` (0.12) to the whole EL count and nothing for the other 8 signed weights (`UNREAD` list, follow-ups l.187 "Eight foundation keys the engine never reads").
- **Evidence:** Burlington, EL 502.55: 0.12× = 60.3 weighted pupils; if every EL pupil were Level 1 plus newcomer (2.11+0.42) it would be 1,271.4, a spread of 1,211 weighted pupils × $15,536 (engine's base today, reproduced below) ≈ $18.8M before the 0.2/0.4/0.6/0.8 transition mixing. No special-education counts exist in the repo, so that part is unquantified. Note that the engine treats the 0.12 figure as a lower bound only if every EL pupil is Level 5-6 (correct as a bound).
- **Suggested action:** Keep, but make sure every surface says "lowest possible", not "estimated". Ask AOE/JFO for the Act 73 Sec. 45a report counts by level and category.

### FOUNDATION-3: Years and exemptions beyond the card window are not modelled (Sec. 81 FY2035-38 caps; § 5401(22) legacy debt and school construction; Sec. 80(b) tuition)
- **Kind:** Our engine vs law (scope gap)
- **Status:** CONFIRMED
- **Severity:** Low/Medium
- **Law:** Sec. 81: "(1) in fiscal years 2030–2034, 10 percent; (2) in fiscal year 2035, 9 percent; (3) … 2036, 8 percent; (4) … 2037, 7 percent; and (5) … 2038, 6 percent" (ACT170 txt l.6980-7006). § 5401(22): supplemental spending is spending above the payment "plus the annual debt service costs on any legacy school construction debt not covered by legacy debt aid"; "The cap on supplemental district spending shall not apply to school construction expenditures" (`2026-12-16/32-vsa-5401.txt` l.239-245; Act 170 Sec. 77). Sec. 80(b) sets tuition at adjusted base × (1 + weights).
- **We do:** `FOUNDATION_YEARS = [2030..2034]` (`foundation-payment.ts:55`), `supplemental_cap_share` stored only for fy2030-34 (yaml l.462-657; the structural note admits it). `supplemental = lesserOf(max(0, spending − payment), cap)` (l.306-326) ignores legacy debt service and the construction carve-out, so for a district with either, extra spending and the supplemental rate are understated and the cap may bind wrongly. Tuition (Sec. 80(b)) not modelled.
- **Evidence:** code read; yaml quotes for Sec. 81 match the Act text verbatim (script `quote_check.py`, all 17 foundation quotes found in the snapshots/Act 170).
- **Suggested action:** State on the card that FY2035-38 caps (9→6%) and legacy-debt/construction are outside the model; add 2035-38 keys if the window grows.

### FOUNDATION-4: Price index convention and "today's dollars" in place of FY2030
- **Kind:** Unclear law / judgment call
- **Status:** CONFIRMED (arithmetic), READING (convention)
- **Severity:** Low/Medium (the base differs by ~$480 per pupil, 3.2%, across plausible conventions)
- **Law:** base is adjusted "by the … NIPA implicit price deflator … from fiscal year 2025 through the fiscal year for which the amount is being determined, and rounding upward" (§ 4001(16), l.131-137). Sec. 80(c)(2): spending adjusted "from fiscal year 2025 through fiscal year 2030". Neither says how a fiscal-year index is formed from quarterly BEA data.
- **We do:** `fiscalYearIndex` = mean of the four quarters July-June (`model/src/deflator.ts:39-48`); ratio = latest full FY (FY2026) / FY2025; everything is stated in FY2026 dollars (R1/R4/R7 signed).
- **Evidence:** Script on `warehouse/bea-deflator/state-local-deflator.yaml`: FY2025 mean 132.00075, FY2026 mean 136.416, ratio 1.0334487, ceil(15,033 × ratio) = **15,536** (matches the worksheet's "$15,536"; re-confirmed). A Q2-over-Q2 convention (2026Q2/2025Q2) gives 1.0656 → 16,020. The statute year is FY2030, so the real base will include four more years of price change; the card's number is a FY2026-dollar restatement, not the FY2030 base.
- **Suggested action:** Ask AOE what index convention it uses for the existing § 4011(b) base (not in repo), and say "in FY2026 dollars" wherever the base is printed.

### FOUNDATION-5: Small-school and sparse-school grants are not inflation-adjusted
- **Kind:** Our engine vs law
- **Status:** CONFIRMED (code read)
- **Severity:** Medium (grant amounts understated by the price change; it grows to FY2030)
- **Law:** "(d) Inflationary adjustment. Each dollar amount under subsections (b) and (c) of this section shall be adjusted for inflation annually on or before November 15 by the Secretary … from fiscal year 2025 through the fiscal year for which the amount is being determined, and rounding upward to the nearest whole dollar amount." (ACT170 txt l.3470-3480; yaml `statutory.grants.*.inflation_index` quotes this).
- **We do:** `computeGrantLines` multiplies `pupils × rate` with the unadjusted `$3,157` / `$1,954` (`small-sparse.ts` product at ~l.835-845); the `inflation_index` keys are enums that no code reads (grep for `deflator|inflation` in `small-sparse.ts` returns nothing); the page and methodology text (`site/src/pages/small-sparse/index.astro`, `methodology/small-sparse.astro`) do not say the figures are FY2025 dollars.
- **Evidence:** with the FY2026/FY2025 ratio 1.0334487 the grants would already be 3,263 and 2,020 per pupil (ceil(3,157×1.0334487)=3,263; ceil(1,954×1.0334487)=2,020); the foundation card already applies the same restatement to its base.
- **Suggested action:** Either apply `restatedUp` to the grant rates or label the figures "FY2025 dollars, before the § 4019(d) inflation adjustment".

### FOUNDATION-6: Population series for the sparse test: our 2020 decennial vs AOE/SBE July 1, 2024 estimate; two schools flip
- **Kind:** Our engine vs AOE
- **Status:** CONFIRMED
- **Severity:** Medium for the two schools, Info overall
- **Law:** "'Sparse area' means a city, town, or incorporated village where the number of persons per square mile residing within the land area of the geographic boundaries … as of July 1 of the year of determination is fewer than 55 persons." (ACT170 txt, § 4019(a)(4)).
- **AOE does:** The SBE file's own density is July 1, 2024 estimate ÷ **land** area, and its `Sparse` flag is `Density < 55` (`intake/sbe/2025-10-10-schools-sparsity-pop-density/…xlsx`, sheets `CensusPopEstimates` and `SchoolSparsity`). I recomputed all 256 municipality rows: density = Y2024 / ALAND_sqmi in 256/256 rows, flag = (density < 55) in 256/256 rows, and 286/286 school rows (`Town_Density` vs `Sparse`) agree (`sparse_flip.py`).
- **We do:** owner decision 2026-11-22: use the 2020 decennial count (`fy2030-small-sparse.yaml` population_series note; `tools/src/small-sparse/build.ts:357`). July 1 is the reference date of the Census estimates, not of the decennial census (April 1), so the statute's wording points at the estimate (the yaml note says so).
- **Evidence:** 2020/land vs 2024/land flips two municipalities with a school: Newport Town (SBE 58.3 → "N"; ours 38.1 → sparse) with NEWPORT TOWN SCHOOL, and West Windsor (SBE 55.1 → "N"; ours 54.5 → sparse) with ALBERT BRIDGE SCH (W WIND) (`school_flips.py`). Sparse municipalities: 166 under 2024/land, 168 under 2020/land.
- **Suggested action:** Show both results for those two schools (the page already lists seven series-flip towns; check these two are marked), and ask AOE which year it will use for the "year of determination".

### FOUNDATION-7: AOE uses land for the school sparsity file but land + water for district sparsity weights (same statutory phrase)
- **Kind:** AOE internal inconsistency (and AOE vs law for the weights, already known)
- **Status:** CONFIRMED
- **Severity:** Medium for the weights (known), Info for the grants
- **Law:** current § 4010 (in-force text, `2026-11-29/16-vsa-4010.txt` l.31, 83, 90) and § 4019(a)(4) both say "within the land area of the geographic boundaries".
- **AOE does:** school sparsity (SBE 2025 file) = land only (verified above). District weights (brief; `warehouse/aoe-sparsity/sbe-2025.yaml` header says "A sparsity density divides by land + water … owner ruling Q43") = land + water. Our `densityScreen` uses `landAreaSqMi` (Census ALAND) (`small-sparse.ts:498-506`), which matches the statute and the SBE file.
- **We do:** two measures in one codebase on purpose: land+water for current-law weights (to match AOE), land for § 4019 (to match law). Consistent with law for the grants.
- **Evidence:** with 2024 estimates, land+water would add seven sparse towns that the land test calls not sparse: Alburgh 74.5, Ferrisburgh 56.7, Isle La Motte 63.2, North Hero 72.3, South Hero 115.8, West Windsor 55.1, Wilmington 56.7 (densities on land). Six have a school (Albert Bridge, Alburgh, Ferrisburgh, Folsom/South Hero, North Hero, Twin Valley). `Warren's gore` has no water record and was not evaluated.
- **Suggested action:** Keep land for § 4019; tell the owner AOE's two files disagree; watch whether AOE's FY2030 school determinations follow the SBE file.

### FOUNDATION-8: Act 170 grant status labels: `contingent: false` on contingent grants
- **Kind:** Our engine vs law (metadata)
- **Status:** CONFIRMED
- **Severity:** Low
- **Law:** Sec. 86(6): Sec. 29 (16 V.S.A. § 4019) "shall take effect on July 1, 2029, provided that the conditions under 2025 Acts and Resolves No. 73, Sec. 70(f)(1), as amended by this act, have been met." (ACT170 txt l.7265-7270).
- **We do:** all 17 statutory entries in `fy2030-small-sparse.yaml` have `contingent: false` (`grep -c "contingent: true"` = 0, `false` = 17), while the foundation file marks all 21 `contingent: true`. The page text does say the grants start July 1, 2029 only if conditions are met (`small-sparse/index.astro:184`).
- **Suggested action:** Mark them contingent (a range block is required by the parser; same one-point range trick as the foundation file) or document why not.

### FOUNDATION-9: AOE class-size memo (2026-02-06) vs Act 73 Sec. 6 / Act 170 Sec. 29c
- **Kind:** AOE vs law
- **Status:** CONFIRMED (text comparison); READING (which differences matter)
- **Severity:** Info for the project (no engine use); relevant to districts' FY2027-28 staffing
- **Law:** § 165(a)(9) as in Act 73 Sec. 6: first grade 10, grades 2-5 12, grades 6-8 15 "in all required content areas", grades 9-12 18 "in all required content area classes"; "'content area' means a group of courses within a specific licensing endorsement area"; (v) multiage K-8 "limited to two grade levels per classroom"; (vi) exclusions (act73 text l.1314-1362). Act 170 Sec. 29c § 11(a)(36)-(43): "content area" = "a single educator endorsement area as defined by the Vermont Standards Board"; "Student" = "enrolled in and assigned to a school as of October 1"; each course section is a class; a third exclusion "(C) specialized or targeted academic opportunities"; Sec. 29a(b) pauses the three-year clock until the SBE updates the rule or July 1, 2027.
- **AOE does** (`intake/aoe-guidance/2026-02-06-class-size-minimums/…memo.txt`): (a) quotes § 165(a)(9) and (vi) verbatim (matches act73 text, CONFIRMED); (b) defines content area by SCED categories 01-05 as a "standardization" proxy, not by licensing endorsement area; (c) averages "# of students enrolled … DIVIDED by total # of courses" with no October 1 date; (d) multiage: "the class size minimum becomes the lower grade value" and uses K+1st as an example, but the statute has no such rule and excludes kindergarten; (e) "terminal course" = last in sequence and above graduation requirements, "advisory classes … coded 22 or 23 … exempt" (not in statute; advisory is not a statutory exclusion); (f) says related arts "will be counted" while also calling SCED 22/23 courses exempt, internally inconsistent; (g) cites "Act 73, Sections 6(b-c)" for "annual data collections", "corrective action plan" and AOE recommendations, but the statute text of § 165(b)-(c) (act73 text l.1400-1440) has a written action plan and technical assistance, a two-year review, and the three-year test is in (a)(9)(C); there is no statutory "annual data collection" (that comes from Sec. 8 rulemaking / AOE's DC04 plan); (h) the memo never states the 12/15/18 minimums.
- **We do:** nothing computes from it (`docs/act-73-class-size-minimums.md` says so; I re-read it and the Act 170 §11 text: the doc's table of §11(a)(36)-(43) matches the act).
- **Evidence:** text comparison only.
- **Suggested action:** none for the engine; the docs already say the act wins over the memo. If the project ever shows class-size compliance, use endorsement areas and October 1 counts.

### FOUNDATION-10: Sec. 82 rate transition: modelled as the text reads; the stand-ins are what differ
- **Kind:** Info (checked, one open reading)
- **Status:** READING
- **Severity:** Info
- **Law:** Sec. 82(b): the gap "results from subtracting the uniform homestead property tax rate for fiscal year 2030 were it calculated assuming no tax rate transition … from the homestead property tax rate for the school district in fiscal year 2029" (txt l.7028-7036); "subtracting X from Y" is Y − X, i.e. FY2029 rate − uniform rate.
- **We do:** `rateGap = currentEqualizedRate − statewideRate` (`foundation-payment.ts:275-279`): same sign and order. Stand-ins: today's rate for the FY2029 rate (R8), one statewide-rate box for the uniform rate and for the rate imposed in each year (T3), supplemental tax included in the base the adjustment is added to (T5). All three are signed in `foundation-transition-review-worksheet.md`.
- **Evidence:** Sec. 80(c)(3) is the same construction (spending − payment) and the engine's `gap` has the matching sign (l.257). Burlington demo values from the worksheet were not re-run.
- **Suggested action:** none; mention that the equalized-vs-billed question (T4) is the owner's reading, not statutory.

### FOUNDATION-11: Stale duplicates and a dead stub
- **Kind:** Our engine vs our docs
- **Status:** CONFIRMED
- **Severity:** Low
- **Evidence:** `docs/sparse-schools/fy2030-small-sparse.yaml` and `docs/sparse-schools/small-sparse.ts` are old copies; `diff` against `model/parameters/fy2030-small-sparse.yaml` is 1,339 lines and against `model/src/small-sparse.ts` 1,445 lines. `model/src/foundation.ts` reads `foundation.base_amount` and `foundation.statewide_homestead_rate`, both removed from `fy2027.yaml` on 2026-12-17 (signoff worksheet l.60-85); it is exported (`model/src/index.ts:20`) but used by no site code, and its header still says the formula starts 2028-29 and "the Legislature has not set its parameters". `model/src/small-sparse.ts` sentence text still says "Act 73 defines a sparsely populated area" (l.~529) where Act 170 § 4019(a)(4) now does.
- **Suggested action:** delete or mark the `docs/sparse-schools/` copies; refresh the `foundation.ts` header or remove it.

### FOUNDATION-12: Act 73 as enacted is not an intake artifact
- **Kind:** Data gap
- **Status:** CONFIRMED
- **Severity:** Low
- **Evidence:** `intake/vt-legislature/` holds 2024-acts (84, 183) and 2026-acts (170 + fiscal note + `04019.html`); Act 73 of 2025 is cited by the weights/base/phase-in quotes (4010(d), § 4001(16) via snapshots) and by `docs/act-73-class-size-minimums.md`, which fetched it but did not commit it. I fetched it again (`npm run vt:fetch`, sha256 `44f0e81743a7f7860b82d81d665edcedc0143902438577b17b0149210deb38f4`, identical to the hash in the docs).
- **Suggested action:** add it to `intake/vt-legislature/2025-acts/` with provenance so the PDF the weights come from is on file.

## Checked and OK

| Step | Evidence |
|---|---|
| Base amount $15,033, FY2025 dollars, rounded up | § 4001(16) `2026-12-16/16-vsa-4001.txt` l.129-137; yaml quote matches (script `quote_check.py`); value agrees with the Act 73 text (`fetch/act73.txt` l.3270, "$15,033.00"). |
| Categorical base $6,800 kept separate from the $15,033 base | § 4011(b) l.33-42 and § 4001(13) l.119-121; yaml key `foundation_formula.categorical_base_amount`; engine uses `foundation_formula.base_amount`, not the categorical key. |
| Weights prek −0.54, poverty 1.02, EL 2.11/1.41/1.20/0.12, newcomer 0.42, special ed 0.79/1.89/2.49 | § 4010(d)(1)-(5) in `2026-11-29/16-vsa-4010.txt` (newer than the 2026-07-29 copy; I read the first 30 lines of the diff, which show the "July 1, 2028" heading and § (c) wording changes, and did not read the rest); Act 73 Sec. 35 PDF p.74-76 has the same figures (poverty "1.03 1.02" struck/inserted → 1.02). The contingent § 4010 has no grade-level (6-8, 9-12) weights, no sparsity weight and no small-school weight; the engine includes none. |
| Payment = weighted LTM × base | § 4010(f), § 4001(17); `formulaPayment` (product). |
| Phase-in shares 0.80/0.60/0.40/0.20 for FY2030-33, none for FY2034 | Sec. 80(a), 82(a) (txt l.6913-6927, 7012-7026); yaml quotes matched (Sec. 80 and Sec. 82 parts each found in the Act text). |
| Gap = FY2025 spending (inflation-adjusted, rounded up) − FY2030 § 4010(f) payment, sign negative allowed, one gap used all four years | Sec. 80(c)(2)-(3); `foundation-payment.ts:244-259`. |
| Cap = 10% × base × LTM (not weighted LTM) FY2030-34 | Sec. 81(1), § 4001(7); yaml `supplemental_cap_share.fy2030-2034` = 0.1 each; cap node uses `ltm` and rounded-up base. |
| Supplemental tax divided by CLA / statewide adjustment | § 5402(b)(1) l.80-89 and (f)(1) l.150-160; engine `divisor` shared. |
| Reproduces $15,536 base from BEA | script above (FY index mean of July-June quarters). |
| Sec. 70(f)(1) moved to July 1, 2029; Secs. 77, 80-82 effective July 1, 2029 on the same conditions | Act 170 Sec. 18 (txt l.2393), Sec. 86(6) (l.7265-7270); JFO fiscal note App. 1 agrees (Sec. 80-82 and Sec. 29 listed under July 1, 2029). |
| Small school: average grade size < 12, two-year average enrollment ÷ grades above PreK, rounded down | § 4019(a)(1),(3) (txt l.3396-3412); `enrollmentScreen` uses `Math.floor` of the mean ÷ grades, `lt` comparator (`small-sparse.ts:435`; yaml `small_enrollment.*`). |
| Sparse area < 55 persons per sq mi of **land**, school's own town | § 4019(a)(4)-(5); `densityScreen` divides by `landAreaSqMi` (ALAND). SBE file also uses land (FOUNDATION-6/7). |
| $3,157 / $1,954 per pupil of two-year average enrollment; additive for a school that is both | § 4019(b),(c) (txt l.3460-3470); yaml `grants.*`; stacking additive is the owner's reading (no sentence in the act). |
| Necessity rules due March 31, 2027 | Act 170 Sec. 26 (txt) per yaml quote; quote matched. |
| Foundation yaml quotes | `quote_check.py`: 17 of 17 non-phase-in quotes found verbatim (normalised) in the 2026-12-16/2026-11-29 snapshots or the Act 170 text; the 4 phase-in quotes (Sec. 80 + Sec. 82 spliced) match part by part (`quote_debug.py`). § 4019 quotes: 17 of 17 found in the Act text. |
| Engine tests | 95 passed, 15 skipped (by design), 0 failed. |

## Not checked

- **Any official foundation worked example or AOE/JFO FY2030 figure:** none exists in the repo and I found no published one; the engine cannot be reproduced against a State number. The Sec. 45a foundation formula report (the expert's report) is not in `intake/`.
- **Special-education, EL-level and newcomer counts:** no data in the repo, so the FOUNDATION-2 spread for special ed is unquantified.
- **The dollar effects in `foundation-transition-review-worksheet.md` §2.3 and §3:** taken from the doc, not re-run (I re-ran the weighted-membership inputs only).
- **AOE's actual fiscal-year inflation convention** (FOUNDATION-4): no FY2026-27 AOE base education amount is in `model/parameters` to compare.
- **SBE framework (`framework.*`) quotes** in the small-sparse yaml: they quote the SBE deck, not statute; I did not run them against `intake/sbe/2025-12-17-small-sparse-framework/`.
- **Whether AOE's "small by necessity"/"sparse by necessity" determinations exist:** rules due March 31, 2027, nothing to check.
- **Incorporated villages** as separate "sparse areas" under § 4019(a)(4): the SBE file gives villages their whole town's figures (`sbe-2025.yaml` header), so a village-level test was not evaluated (INFERENCE only: villages are denser than their towns, so it should not add schools).
- **Merged districts' FY2025 spending** (the gap for new unified districts): the engine has a helper that sums predecessors, with no caller (follow-ups l.77); Act 170 Sec. 80(c)(3) says "the school district's education spending in fiscal year 2025", which is undefined for a district that did not exist in FY2025.
- **Poverty/EL counts feeding the card come from the existing LTWADM chain:** if AOE's one-year count error (brief) is in those inputs, the foundation weighted membership inherits it; not traced here.
