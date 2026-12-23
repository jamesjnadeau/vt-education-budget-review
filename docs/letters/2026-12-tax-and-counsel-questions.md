# Questions for the Department of Taxes and the Office of Legislative Counsel: the two-district town rate, rounding, and Norwich

> **DRAFT - not sent; for James Nadeau to review.**
> Nothing in this file has been sent to anyone. Names, addresses and contact details are placeholders.
> The notes for James at the end must be deleted before sending.

**To:** [Vermont Department of Taxes, Property Valuation and Review - name and address to fill in]; [Office of Legislative Counsel - name and address to fill in]
**Cc:** [optional: Agency of Education School Finance team]
**From:** James Nadeau, [title / affiliation], [email], [phone]
**Date:** [date sent]
**Subject:** Questions on homestead rates: the blend for towns in two districts (32 V.S.A. § 5402(e)(2)(C)), modified unions, rounding conventions, and Norwich's rate

---

Dear [names],

I run a public project that rebuilds Vermont's education tax rates from the State's published files and checks each step against the statutes. The project is at https://vermont-school-budgets.org/; its code and data are public at https://github.com/jamesjnadeau/vt-education-budget-review.

Using the Department's FY2026 and FY2027 rate tables and the Agency of Education's inputs, we can reproduce the published homestead rates closely. We reproduce 213 of 253 FY2026 town rates exactly. Of the other 40, 19 are off by ±$0.0001 (rounding, point 2d), one is Buels Gore, whose spending adjustment 16 V.S.A. § 4031(a) sets at one, and 10 are member towns of two modified union districts (point 1, questions (c) and (d)). The last 10 are in four districts over the excess-spending threshold. For nine of them (Hartford, Canaan and the seven Mountain Views towns), the Agency's FY2026 worksheets take a per-pupil offset off spending before the threshold test, and the published rate matches once that offset is applied. The tenth, Norwich, does not match that way: its worksheet shows an offset and an amount over the threshold, yet no charge. Point 3 asks about it. Several things we can only match by following a practice that the statute text does not state. We would be grateful if the Department could confirm its practice, and if Legislative Counsel could say how the statute should be read. We may have misread the text.

The figures come from scripts in our write-up (`docs/law-and-aoe-audit/` in the repository). Each figure names the file that holds the output.

## 1. Towns in two districts: weighted or unweighted membership in the blend?

- **What the law says.** 32 V.S.A. § 5402(e)(2)(C) sets the combined rate as "the weighted average of the rates determined under subdivisions (A) and (B) of this subdivision (2), with weighting based upon the ratio of union school long-term membership, as defined in 16 V.S.A. § 4001(7), from the member municipality to total long-term membership of the member municipality" (`model/statute/2026-12-16/32-vsa-5402.txt`, lines 141–147).
  - 16 V.S.A. § 4001(7) is long-term membership without weights: the two-year average of average daily membership, plus state-placed students (`model/statute/2026-12-16/16-vsa-4001.txt`, lines 96–101).
  - Weighted membership is a separate term: "'Weighted long-term membership' of a school district in any school year means the long-term membership adjusted pursuant to section 4010 of this title" (§ 4001(12), same file, lines 110–111).
- **What the Department appears to do.** The published FY2026 rates match when each town's two district rates are weighted by its **weighted** pupil count (LTWADM) in each district. Those counts come from the Agency of Education's FY2026 weighting file, town by district (`warehouse/aoe-weighting/fy2026.yaml`). That file has 253 towns: 211 in one district, 36 in two and 6 in three.
  - The Agency's FY2026 Final Cash Flow Report for Jay (PDF page 3) says each rate is "pro-rated, based on the number of LTW pupils that belong to each district", and gives three shares: 59.29%, 27.06% and 13.65% (`intake/aoe-guidance/pr178-finance-evidence/Jay  FY2026 Final Cash Flow Rpt.pdf`). The same report divides Norwich's spending by its LTW pupils ($14,935,099 ÷ 816.35 = $18,294.97), so the report's "LTW pupils" is the weighted count (`Norwich  FY2026 Final Cash Flow Rpt.pdf`, PDF page 5).
- **Size, as the audit scripts measured it.**
  - With weighted shares, 213 of 253 FY2026 town rates reproduce exactly. With unweighted long-term membership, as the text reads, 198 do. Fifteen towns match only with weighted shares (`docs/law-and-aoe-audit/scripts/tax/reproduce.out`, `detail.out`).
  - If the blend used § 4001(7) membership, 41 of the 42 towns split between districts would move (`blend.out`). The largest moves, per $100 of equalized value, are Holland −0.0299, Jay +0.0272, Morgan −0.0258 and Westfield +0.0178. On the bill, that is about −$38 per $100,000 of value in Holland and +$26 in Jay.
- **Where the words came from.** The § 4001(7) reference is not left over from before Act 127. Act 127 of 2022 wrote it: Sec. 29 struck "equalized pupils" from § 5402(e)(2)(C) and put "long-term membership, as defined in 16 V.S.A. § 4001(7)" in its place (2022 Acts and Resolves No. 127, Sec. 29, as enacted, page 40; the section's history note lists it as "2021, No. 127 (Adj. Sess.), § 29, eff. July 1, 2024", `32-vsa-5402.txt`, line 181) (`model/statute/2026-12-21/act-2022-127-secs-24-29.txt`, lines 54–87). The same act repealed the definition of "equalized pupils", which was "the long-term weighted average daily membership multiplied by the ratio of the statewide long-term average daily membership to the statewide long-term weighted average daily membership" (Act 127, Sec. 24, former 16 V.S.A. § 4001(3); `model/statute/2026-12-21/act-2022-127-secs-24-29.txt`, lines 20–22). Because that ratio is one statewide number, a town's shares by equalized pupils were the same as its shares by weighted pupils. So the Department's practice gives the same shares as the blend did before Act 127, while the words Act 127 put in name the unweighted count.
- **Questions.**
  - (a) For the Department: does it weight the blend by each town's weighted long-term membership (LTWADM) in each district? If so, what authority or rule does it rely on?
  - (b) For Legislative Counsel: since Act 127, Sec. 29, replaced "equalized pupils" with "long-term membership, as defined in 16 V.S.A. § 4001(7)", should § 5402(e)(2)(C) be read as the unweighted count those words define, or is there a reading under which the blend still uses weighted long-term membership (§ 4001(12))?
  - (c) For Legislative Counsel: the last sentence of § 5402(e)(2)(C) says, "If necessary, the Commissioner may adopt a rule to clarify and facilitate implementation of this subsection (e)." Has the Commissioner adopted or proposed a rule on which membership counts the blend uses? If one exists, please send it. If none does, please say what the weighted practice rests on.
- **Modified union districts (Lamoille North and West River).** For each full member town of Lamoille North (Belvidere, Eden, Hyde Park, Johnson and Waterville), the FY2026 published rate is 1.5407. That is the average of two rates computed separately, the member's part A rate (1.6597) and the union's part B rate (1.4263), weighted by the members' shares of the two parts (1,106.72 and 1,151.35 pupils). It is not a rate computed on the two districts' pooled spending. West River gives 1.8647 the same way (`docs/law-and-aoe-audit/scripts/tax/musd.out`). The statute we have read does not state this method. 2017 Acts No. 49, Sec. 21(b)(1), sets one narrow case at the average of other districts' rates, and Sec. 22 says the 2010 Act 155 Sec. 13(a)(1) rate rules do not apply to partial members of a modified unified union (`intake/vt-legislature/2017-acts/ACT049 As Enacted.pdf`). Neither says how a full member of a modified union is rated.
  - (d) For the Department: what rule or authority gives a modified union's full members the average of the two parts' separately computed rates? Does the Department ever compute such a member's rate on the pooled spending of the two parts?

## 2. Rounding the statute does not state

Except where noted in 2b, none of the steps below has a rounding rule in the statute. In each case one rounding reproduces the published rates much better than the exact arithmetic. We would like to record these as the Department's practice, not our guess.

### 2a. CLA ÷ statewide adjustment, rounded to 4 places

- **What the law says.** The Commissioner divides the rates "by the number resulting from dividing the municipality's most recent common level of appraisal by the statewide adjustment" (§ 5402(b)(1), `32-vsa-5402.txt`, lines 49–51). No rounding is stated.
- **What the Department did.** The FY2026 and FY2027 rate tables print CLA ÷ SA at 4 places. On every row, the printed figure equals CLA ÷ SA rounded to 4 places, with SA = 0.7236 (FY2026) and 0.7033 (FY2027) (`warehouse/tax-rates/fy2026.yaml`, `fy2027.yaml`; `docs/law-and-aoe-audit/scripts/tax/detail.out`).
- **Size, as the audit scripts measured it** (`detail.out`). Dividing the district rate by the rounded ratio reproduces the published homestead rate for 260 of 260 towns in both FY2026 and FY2027. The exact ratio reproduces 150 of 260 (FY2026) and 174 of 260 (FY2027). Nonhomestead rates show the same: 260 of 260 with rounding, 151 and 179 without. The differences are ±$0.0001 to $0.0002 per $100.
- **Question.** Does the Department round CLA ÷ SA to 4 places before dividing, as a fixed practice?

### 2b. Act 84 decrease: the nearest whole cent, and the 80% phase-out

- **What the law says.** As amended by Act 183 of 2024, Sec. 16, Act 84 Sec. 3(c) gives "$0.01 for every relative percent decrease calculated under subsection (b) of this section divided by the statewide adjustment, rounded to the nearest whole cent". In FY2026 a district receives "80 percent of the rate decrease it received under subsection (b) of this section" (`model/statute/2026-10-22/act-2024-183-secs-16-17-25.txt`, lines 31–51). Act 183 Sec. 16 took effect July 1, 2025 (Sec. 25(b)), the first day of FY2026.
- **The statute states a rounding rule here.** It is the nearest whole cent, applied to the decrease divided by the statewide adjustment. The published rates do not follow it on the Norwich example. Norwich's decrease, 0.19 ÷ 0.7236, is 0.2626. Rounded to the nearest cent that is 0.26, and 80% of 0.26 is 0.208. The published Norwich rate carries 0.210, which is 80% of 0.2626 rounded to three places.
- **What the published rates fit.** The FY2026 decrease rounded to 3 places matches best. We tested five readings against 253 FY2026 town rates (`docs/law-and-aoe-audit/scripts/tax/reproduce.out`):

  | How the FY2026 decrease is rounded | Town rates matched |
  |---|---:|
  | 3 places | 213 |
  | 80% of (the decrease ÷ SA, rounded to whole cents): our literal reading | 147 |
  | 2 places | 141 |
  | not rounded | 139 |
  | 4 places | 132 |

- **Questions.**
  - (i) For the Department (or the Agency of Education, if it computes the decrease): does it round the decrease to the nearest whole cent, as the statute says, or to 3 places, as the published rates fit?
  - (ii) Is the 80% phase-out taken before that rounding or after it? Our literal reading rounds to whole cents first and takes 80% of the rounded figure. The 3-place reading takes 80% first and rounds the result.
  - (iii) Is FY2027 done the same way?

### 2c. FY2025 spending adjustment, rounded to 5 places

- **What the law says.** The spending adjustment is "the greater of one or a fraction" of per-pupil education spending (plus excess spending) over the property yield (32 V.S.A. § 5401(13)(A), `model/statute/2026-12-16/32-vsa-5401.txt`, lines 183–188). No rounding is stated.
- **What the published rates fit** (`docs/law-and-aoe-audit/scripts/tax/detail2.out`). For FY2025, using the Agency's printed per-pupil figures, rounding the adjustment to 5 places reproduces 209 of 211 single-district towns. Without rounding, 197 do. The two left are Ferdinand and Somerset, unorganized towns whose spending adjustment 16 V.S.A. § 4031(a) sets at one, so their rate is 1.0000 (`model/statute/2026-12-20/16-vsa-4031.txt`, lines 11–12). In FY2026, rounding to 5 places does not help (207 of 253, against 213 without it).
- **Question.** Did the Department round the FY2025 spending adjustment to 5 places? What rounding, if any, does it apply in FY2026 and FY2027?

### 2d. The rest of the chain

In FY2026, 19 towns still differ from the published rate by ±$0.0001 under the rules above (`docs/law-and-aoe-audit/scripts/tax/detail.out`, FY2026 block). Seventeen of them are towns split between districts; the other two are Burlington and South Burlington. Rounding each district rate to 4 places before the blend raises the match from 213 to 218 of 253, but no rule we tested matches them all (`detail2.out`; `docs/law-and-aoe-audit/tax-findings.md`, TAX-7). **Question:** could the Department tell us its rounding at each step: per-pupil spending, the spending adjustment, the district rate, and the blend weights?

## 3. Norwich: an offset and an amount over the threshold, but no excess charge

Norwich is a town in the Dresden Interstate School District. The Agency's FY2026 final report for Norwich (`intake/aoe-guidance/pr178-finance-evidence/Norwich  FY2026 Final Cash Flow Rpt.pdf`, PDF page 5, "Calculation of Homestead Tax Rate") shows:

- Line 1, education spending per LTW pupil: 18,294.97.
- Line 2, net offsets per LTW pupil for the excess-spending calculation: 511.63.
- Line 3, amount per LTW pupil over the excess-spending threshold: blank, which means zero.
- Line 4, spending used for the rate: 18,294.97. Line 5 divides it by the $8,596 FY2026 yield. Line 6 gives 1.9183 after the Act 84 decrease of 0.210.

Line 3 is blank even though the form's own figures leave an amount over. Line 1 less line 2 is 17,783.34, which is $1,857.34 above the FY2026 threshold of $15,926 (this difference is our arithmetic; the form prints no figure for it). The threshold is set in 32 V.S.A. § 5401(12)(B) (`model/statute/2026-12-16/32-vsa-5401.txt`, lines 167–175).

The same form, and the same section of the other FY2026 reports, nets the offset before the threshold test for other towns:

- Hartford (`intake/aoe-guidance/pr178-finance-evidence/Hartford  FY2026 Final Cash Flow Rpt.pdf`, PDF page 5): spending 16,035.34 less an offset of 1,398.03 is 14,637.31, under the threshold, so no charge. The published rate is the rate with no charge.
- Canaan: spending 16,962.32 less an offset of 258.09 leaves 778.23 over the threshold, and the published rate carries that charge.

If Norwich's offset were netted the same way, its rate would be about 2.1344, not 1.9183 (our arithmetic: (18,294.97 + 1,857.34) ÷ 8,596 − 0.210). What the 511.63 offset is made of is not stated on the form.

What the Agency has said about the practice:

- Its April 30, 2026 testimony to the House Committee on Ways and Means, page 3: "The Agency defers to legislative counsel for a legal interpretation of this, but we can confirm that historically the Agency has not applied excess spending to the interstate districts." (`intake/aoe-guidance/pr178-finance-evidence/W~Ted Gates~Agency of Education Testimony on the Yield Bill~4-30-2026.pdf`). Page 2 says the only current exemption from the threshold is principal and interest on voter-approved bonds approved before July 1, 2024.
- For FY2027, the Agency's cohort workbook (`intake/aoe-guidance/pr178-finance-evidence/edu-fy27-cohort-spending-by-school-type.xlsx`, sheet SpendData FY27rpt, row 59) gives Norwich 834.92 LTW ADM, $19,085.98 per LTW ADM and an equalized rate of 1.8682. The FY2027 threshold is $16,470. The May 18, 2026 draft analysis of H.949 (`intake/aoe-guidance/pr178-finance-evidence/H.949-Excess-Spending-Threshold-Analysis-for-Committee-of-Conference-as-of-5.18.26.pdf`, PDF page 5) marks Norwich's excess as "exempt", with $0 charged. The FY2027 offset is not on file.

Questions:

- (a) For the Department: do the FY2026 and FY2027 rates for Norwich rest on the interstate practice described in the Agency's testimony? If so, what authority or written rule covers a town that belongs to an interstate school district?
- (b) For Legislative Counsel: does any provision of 16 V.S.A. § 4001(6) (`model/statute/2026-12-16/16-vsa-4001.txt`, lines 82–84) or 32 V.S.A. § 5401(12) exclude a town of an interstate school district from the excess-spending comparison? If one does, which words do it? If none does, is the historical practice consistent with the statute?

## Closing

Thank you for your time. Our write-up, with every script and output, is at https://github.com/jamesjnadeau/vt-education-budget-review/tree/main/docs/law-and-aoe-audit. I am glad to send any file as an attachment or to talk by phone. If we have misread the statute or the tables, we will correct our public pages.

Sincerely,

[Signature]
James Nadeau
[title / affiliation]
[email] · [phone]

---

## Appendix: points, audit findings and evidence

All paths are in the repository. "Audit" means `docs/law-and-aoe-audit/README.md`; the tax appendix is `docs/law-and-aoe-audit/tax-findings.md`. Released agency and legislative documents are in `intake/aoe-guidance/pr178-finance-evidence/` (its `README.md` indexes them) and `intake/vt-legislature/2017-acts/`.

| # | Point | Audit IDs | Law (snapshot, lines) | Evidence files |
|---|---|---|---|---|
| 1 | Blend for towns in two districts: weighted vs unweighted; rulemaking sentence | A6; TAX-2 | `model/statute/2026-12-16/32-vsa-5402.txt` 141–147, 181; `model/statute/2026-12-16/16-vsa-4001.txt` 96–101, 110–111; 2022 Acts No. 127, Secs. 24 and 29 (`model/statute/2026-12-21/act-2022-127-secs-24-29.txt`: Sec. 24 lines 16–52, Sec. 29 lines 54–87) | `scripts/tax/reproduce.out`, `detail.out`, `blend.out`; `warehouse/aoe-weighting/fy2026.yaml`; `intake/aoe-guidance/pr178-finance-evidence/Jay  FY2026 Final Cash Flow Rpt.pdf` (PDF page 3) |
| 1(d) | Modified union districts: average of separately computed rates | TAX-5 | none in § 5402(e); `intake/vt-legislature/2017-acts/ACT049 As Enacted.pdf` Secs. 21(b)(1), 22 | `scripts/tax/musd.out` |
| 2a | CLA ÷ SA to 4 places | B3, D2; TAX-1 | `32-vsa-5402.txt` 49–51 | `scripts/tax/detail.out`; `warehouse/tax-rates/fy2026.yaml`, `fy2027.yaml` |
| 2b | Act 84 decrease: nearest whole cent; 80% phase-out order; Act 183 Sec. 16 in force 7/1/25 | B3; TAX-7 | `model/statute/2026-10-22/act-2024-183-secs-16-17-25.txt` 31–51; Sec. 25(b) | `scripts/tax/reproduce.out` |
| 2c | FY2025 spending adjustment to 5 places | B3; TAX-6, TAX-7 | `model/statute/2026-12-16/32-vsa-5401.txt` 183–188; `model/statute/2026-12-20/16-vsa-4031.txt` 11–12 | `scripts/tax/detail2.out`, `reproduce.out` |
| 2d | Rounding at each step (19 towns at ±0.0001) | TAX-7 | none | `scripts/tax/reproduce.out`, `detail.out`, `detail2.out` |
| 3 | Norwich: offset netted but no charge; interstate practice; FY2027 | B6; TAX-3 | `model/statute/2026-12-16/32-vsa-5401.txt` 167–175; `model/statute/2026-12-16/16-vsa-4001.txt` 82–84 | `intake/aoe-guidance/pr178-finance-evidence/`: Norwich FY2026 report (PDF page 5), Hartford FY2026 report (page 5), Canaan FY2026 report, AOE testimony (page 3), H.949 draft (page 5), FY27 cohort workbook (row 59); `warehouse/tax-rates/fy2026.yaml`, `fy2027.yaml`; `warehouse/aoe-edspend/fy2026.yaml` |

---

## Notes for James (delete before sending)

- **Every number in this letter was checked** on 2026-12-20 and again on 2026-12-21 against the output file named beside it. On 2026-12-23 the Norwich, Hartford, Canaan, Jay and Woodstock figures were re-read from the released reports in `intake/aoe-guidance/pr178-finance-evidence/` (PDF page 5; Jay page 3), and the Norwich FY2027 row, the May 18 "exempt" marking, the testimony quotation and the 36/6 town split were checked at source (`warehouse/aoe-weighting/fy2026.yaml`: 253 towns, 36 with two rows, 6 with three).
- **Derived, not printed on any form:** 1,857.34 = 18,294.97 − 511.63 − 15,926 (against the unrounded threshold, 15,926.46, it is 1,856.88); the netted rate 2.1344 = (18,294.97 + 1,857.34) ÷ 8,596 − 0.210.
- **The $1,933,909 figure is counterfactual only.** It is 2,368.97 × 816.35: the excess before any offset. It is not a figure the Agency has used, and the letter no longer says a bond exclusion of that size is needed. Net of the 511.63 offset, the amount over is 1,857.34 per pupil (about $1.52M in dollars).
- **The worksheet's line 5 caption says "÷ 9,893" (the FY2025 yield), but its percentages divide by $8,596.** The same caption appears on the Hartford and Jay forms. We read it as a caption error; the rate matches the $8,596 arithmetic.
- **Offsets explain nine of the ten residual towns.** Canaan: 258.09 ÷ 8,596 = 0.0300, the gap between published 2.0638 and the chain 2.0938. Mountain Views (Woodstock's union column): 686.57 ÷ 8,596 = 0.0799, the gap between published 2.0936 and the chain 2.1735, within 0.0001 of the published rate once the offset is applied. Hartford: spending net of its offset is under the threshold. TAX-3 in `docs/law-and-aoe-audit/tax-findings.md` is updated to say so, and the AOE letter's data request 2 now asks what the offsets are made of instead of asking for bond exclusions.
- **Stale note removed:** the instruction to capture Act 127 Secs. 24 and 29 before sending. The snapshot exists at `model/statute/2026-12-21/act-2022-127-secs-24-29.txt`, and the letter cites the act and page.
- **Owner decision 5 is kept:** the old point 2b(b), the Act 84 "under subsection (b)" cross-reference question, stays dropped. Point 2b still quotes the phrase, because the 80% phase-out and the rounding order turn on it.
- **Your calls (not changed in the letter):**
  - Point 1 says Act 127 itself wrote the unweighted reference. Recommended: keep both questions as they are and change nothing on the site until Counsel answers.
  - Point 1(c) asks Counsel about the last sentence of § 5402(e)(2)(C). Recommended: keep it. It is the reason the 213/198 question is asked as a rulemaking question.
- **Left out:** the per-pupil figures for Canaan and NEK Choice in FY2025 (B4). The unorganized towns' rate of 1.0000 is cited in the intro and 2c (16 V.S.A. § 4031 is on `main`, #177).
