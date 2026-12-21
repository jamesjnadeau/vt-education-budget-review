# Questions for the Department of Taxes and the Office of Legislative Counsel: the two-district town rate, rounding, and Norwich

> **DRAFT - not sent; for James Nadeau to review.**
> Nothing in this file has been sent to anyone. Names, addresses and contact details are placeholders.
> The notes for James at the end must be deleted before sending.

**To:** [Vermont Department of Taxes, Property Valuation and Review - name and address to fill in]; [Office of Legislative Counsel - name and address to fill in]
**Cc:** [optional: Agency of Education School Finance team]
**From:** James Nadeau, [title / affiliation], [email], [phone]
**Date:** [date sent]
**Subject:** Questions on homestead rates: the blend for towns in two districts (32 V.S.A. § 5402(e)(2)(C)), rounding conventions, and Norwich's FY2026 rate

---

Dear [names],

I run a public project that rebuilds Vermont's education tax rates from the State's published files and checks each step against the statutes. The project is at https://vermont-school-budgets.org/; its code and data are public at https://github.com/jamesjnadeau/vt-education-budget-review.

Using the Department's FY2026 and FY2027 rate tables and the Agency of Education's inputs, we can reproduce the published homestead rates closely. We reproduce 213 of 253 FY2026 town rates exactly. Of the other 40, 19 are off by ±$0.0001 (rounding, point 2d), one is Buels Gore, whose spending adjustment 16 V.S.A. § 4031(a) sets at one, and 10 are the member towns of two modified union districts. The last 10 are in four districts over the excess-spending threshold whose published rates carry less of the excess-spending penalty than the rule gives; we have asked the Agency of Education for the amounts it left out. Two things we can only match by following a practice that the statute text does not state. We would be grateful if the Department could confirm its practice, and if Legislative Counsel could say how the statute should be read. We may have misread the text. Last, we ask the Department one question about a single town, Norwich (point 3).

The figures come from scripts in our write-up (`docs/law-and-aoe-audit/` in the repository). Each figure names the file that holds the output.

## 1. Towns in two districts: weighted or unweighted membership in the blend?

- **What the law says.** 32 V.S.A. § 5402(e)(2)(C) sets the combined rate as "the weighted average of the rates determined under subdivisions (A) and (B) of this subdivision (2), with weighting based upon the ratio of union school long-term membership, as defined in 16 V.S.A. § 4001(7), from the member municipality to total long-term membership of the member municipality" (`model/statute/2026-12-16/32-vsa-5402.txt`, lines 141–147).
  - 16 V.S.A. § 4001(7) is long-term membership without weights: the two-year average of average daily membership, plus state-placed students (`model/statute/2026-12-16/16-vsa-4001.txt`, lines 96–101).
  - Weighted membership is a separate term: "'Weighted long-term membership' of a school district in any school year means the long-term membership adjusted pursuant to section 4010 of this title" (§ 4001(12), same file, lines 110–111).
- **What the Department appears to do.** The published FY2026 rates match when each town's two district rates are weighted by its **weighted** pupil count (LTWADM) in each district. Those counts come from the Agency of Education's FY2026 weighting file, town by district (`warehouse/aoe-weighting/fy2026.yaml`).
- **Size, as the audit scripts measured it.**
  - With weighted shares, 213 of 253 FY2026 town rates reproduce exactly. With unweighted long-term membership, as the text reads, 198 do. Fifteen towns match only with weighted shares (`docs/law-and-aoe-audit/scripts/tax/reproduce.out`, `detail.out`).
  - If the blend used § 4001(7) membership, 41 of the 42 towns split between districts would move (`blend.out`). The largest moves, per $100 of equalized value, are Holland −0.0299, Jay +0.0272, Morgan −0.0258 and Westfield +0.0178. On the bill, that is about −$38 per $100,000 of value in Holland and +$26 in Jay.
- **Where the words came from.** The § 4001(7) reference is not left over from before Act 127. Act 127 of 2022 wrote it: Sec. 29 struck "equalized pupils" from § 5402(e)(2)(C) and put "long-term membership, as defined in 16 V.S.A. § 4001(7)" in its place (2022 Acts and Resolves No. 127, Sec. 29, as enacted, page 40; the section's history note lists it as "2021, No. 127 (Adj. Sess.), § 29, eff. July 1, 2024", `32-vsa-5402.txt`, line 181) (`model/statute/2026-12-21/act-2022-127-secs-24-29.txt`, lines 54–87). The same act repealed the definition of "equalized pupils", which was "the long-term weighted average daily membership multiplied by the ratio of the statewide long-term average daily membership to the statewide long-term weighted average daily membership" (Act 127, Sec. 24, former 16 V.S.A. § 4001(3); `model/statute/2026-12-21/act-2022-127-secs-24-29.txt`, lines 20–22). Because that ratio is one statewide number, a town's shares by equalized pupils were the same as its shares by weighted pupils. So the Department's practice gives the same shares as the blend did before Act 127, while the words Act 127 put in name the unweighted count.
- **Questions.**
  - (a) For the Department: does it weight the blend by each town's weighted long-term membership (LTWADM) in each district? If so, what authority or rule does it rely on?
  - (b) For Legislative Counsel: since Act 127, Sec. 29, replaced "equalized pupils" with "long-term membership, as defined in 16 V.S.A. § 4001(7)", should § 5402(e)(2)(C) be read as the unweighted count those words define, or is there a reading under which the blend still uses weighted long-term membership (§ 4001(12))?

## 2. Rounding the statute does not state

None of the steps below has a rounding rule in the statute. In each case one rounding reproduces the published rates much better than the exact arithmetic. We would like to record these as the Department's practice, not our guess.

### 2a. CLA ÷ statewide adjustment, rounded to 4 places

- **What the law says.** The Commissioner divides the rates "by the number resulting from dividing the municipality's most recent common level of appraisal by the statewide adjustment" (§ 5402(b)(1), `32-vsa-5402.txt`, lines 49–51). No rounding is stated.
- **What the Department did.** The FY2026 and FY2027 rate tables print CLA ÷ SA at 4 places. On every row, the printed figure equals CLA ÷ SA rounded to 4 places, with SA = 0.7236 (FY2026) and 0.7033 (FY2027) (`warehouse/tax-rates/fy2026.yaml`, `fy2027.yaml`; `docs/law-and-aoe-audit/scripts/tax/detail.out`).
- **Size, as the audit scripts measured it** (`detail.out`). Dividing the district rate by the rounded ratio reproduces the published homestead rate for 260 of 260 towns in both FY2026 and FY2027. The exact ratio reproduces 150 of 260 (FY2026) and 174 of 260 (FY2027). Nonhomestead rates show the same: 260 of 260 with rounding, 151 and 179 without. The differences are ±$0.0001 to $0.0002 per $100.
- **Question.** Does the Department round CLA ÷ SA to 4 places before dividing, as a fixed practice?

### 2b. Act 84 decrease, rounded to 3 places

- **What the law says.** As amended by Act 183 of 2024, Sec. 16, Act 84 Sec. 3(c) gives "$0.01 for every relative percent decrease calculated under subsection (b) of this section divided by the statewide adjustment, rounded to the nearest whole cent". In FY2026 a district receives "80 percent of the rate decrease it received under subsection (b) of this section" (`model/statute/2026-10-22/act-2024-183-secs-16-17-25.txt`, lines 31–51).
- **What the published rates fit.** The FY2026 decrease rounded to 3 places matches best. We tested five readings against 253 FY2026 town rates (`docs/law-and-aoe-audit/scripts/tax/reproduce.out`):

  | How the FY2026 decrease is rounded | Town rates matched |
  |---|---:|
  | 3 places | 213 |
  | 80% of (the decrease ÷ SA, rounded to whole cents): our literal reading | 147 |
  | 2 places | 141 |
  | not rounded | 139 |
  | 4 places | 132 |

- **Question.** For the Department (or the Agency of Education, if it computes the decrease): is the FY2026 decrease rounded to 3 places? Is FY2027 done the same way?

### 2c. FY2025 spending adjustment, rounded to 5 places

- **What the law says.** The spending adjustment is "the greater of one or a fraction" of per-pupil education spending (plus excess spending) over the property yield (32 V.S.A. § 5401(13)(A), `model/statute/2026-12-16/32-vsa-5401.txt`, lines 183–188). No rounding is stated.
- **What the published rates fit** (`docs/law-and-aoe-audit/scripts/tax/detail2.out`). For FY2025, using the Agency's printed per-pupil figures, rounding the adjustment to 5 places reproduces 209 of 211 single-district towns. Without rounding, 197 do. The two left are Ferdinand and Somerset, unorganized towns whose spending adjustment 16 V.S.A. § 4031(a) sets at one, so their rate is 1.0000 (`model/statute/2026-12-20/16-vsa-4031.txt`, lines 11–12). In FY2026, rounding to 5 places does not help (207 of 253, against 213 without it).
- **Question.** Did the Department round the FY2025 spending adjustment to 5 places? What rounding, if any, does it apply in FY2026 and FY2027?

### 2d. The rest of the chain

In FY2026, 19 towns still differ from the published rate by ±$0.0001 under the rules above (`docs/law-and-aoe-audit/scripts/tax/detail.out`, FY2026 block). Seventeen of them are towns split between districts; the other two are Burlington and South Burlington. Rounding each district rate to 4 places before the blend raises the match from 213 to 218 of 253, but no rule we tested matches them all (`detail2.out`; `docs/law-and-aoe-audit/tax-findings.md`, TAX-7). **Question:** could the Department tell us its rounding at each step: per-pupil spending, the spending adjustment, the district rate, and the blend weights?

## 3. Norwich's FY2026 rate carries no excess spending

- **What the published rate fits.** Norwich's FY2026 district rate is 1.9183 (`warehouse/tax-rates/fy2026.yaml`). The Agency of Education's figures give Norwich $18,294.97 of education spending per pupil ($14,935,099 ÷ 816.35 LTWADM, `warehouse/aoe-edspend/fy2026.yaml`). That divided by the $8,596 yield, less Norwich's 0.210 Act 84 decrease, is 1.9183, with no excess spending added. Yet $18,294.97 is $2,368.97 over the $15,926 threshold; with that excess added the rate would be 2.1939. FY2027 looks the same: the published 1.8682 equals the rate with no excess, on the district's own FY2027 spending figure (we do not yet have the Agency's).
- **Question.** What per-pupil figure (education spending plus excess spending) did the Department receive from the Agency of Education for Norwich when setting its FY2026 rate? We have asked the Agency, separately, what it left out of Norwich's excess-spending comparison and why.

## Closing

Thank you for your time. Our write-up, with every script and output, is at https://github.com/jamesjnadeau/vt-education-budget-review/tree/main/docs/law-and-aoe-audit. I am glad to send any file as an attachment or to talk by phone. If we have misread the statute or the tables, we will correct our public pages.

Sincerely,

[Signature]
James Nadeau
[title / affiliation]
[email] · [phone]

---

## Appendix: points, audit findings and evidence

All paths are in the repository. "Audit" means `docs/law-and-aoe-audit/README.md`; the tax appendix is `docs/law-and-aoe-audit/tax-findings.md`.

| # | Point | Audit IDs | Law (snapshot, lines) | Evidence files |
|---|---|---|---|---|
| 1 | Blend for towns in two districts: weighted vs unweighted | A6; TAX-2 | `model/statute/2026-12-16/32-vsa-5402.txt` 141–147, 181; `model/statute/2026-12-16/16-vsa-4001.txt` 96–101, 110–111; 2022 Acts No. 127, Secs. 24 and 29 (`model/statute/2026-12-21/act-2022-127-secs-24-29.txt`: Sec. 24 lines 16–52, Sec. 29 lines 54–87) | `scripts/tax/reproduce.out`, `detail.out`, `blend.out`; `warehouse/aoe-weighting/fy2026.yaml` |
| 2a | CLA ÷ SA to 4 places | B3, D2; TAX-1 | `32-vsa-5402.txt` 49–51 | `scripts/tax/detail.out`; `warehouse/tax-rates/fy2026.yaml`, `fy2027.yaml` |
| 2b | Act 84 decrease to 3 places | B3; TAX-7 | `model/statute/2026-10-22/act-2024-183-secs-16-17-25.txt` 31–51 | `scripts/tax/reproduce.out` |
| 2c | FY2025 spending adjustment to 5 places | B3; TAX-6, TAX-7 | `model/statute/2026-12-16/32-vsa-5401.txt` 183–188; `model/statute/2026-12-20/16-vsa-4031.txt` 11–12 | `scripts/tax/detail2.out`, `reproduce.out` |
| 2d | Rounding at each step (19 towns at ±0.0001) | TAX-7 | none | `scripts/tax/reproduce.out`, `detail.out`, `detail2.out` |
| 3 | Norwich's FY2026 rate with no excess spending | B6; TAX-3 | none | `warehouse/tax-rates/fy2026.yaml`, `fy2027.yaml`; `warehouse/aoe-edspend/fy2026.yaml`; `warehouse/aoe-weighting/fy2027.yaml`; `warehouse/aoe-act84/fy2025.yaml`; `model/parameters/fy2026.yaml`, `fy2027.yaml`; `docs/follow-ups.md` (Norwich questions) |

---

## Notes for James (delete before sending)

- **Every number in this letter was checked** on 2026-12-20 against the output file named beside it, and again on 2026-12-21 after `main` moved: `reproduce.out` (213, 198, 147, 141, 139, 132), `detail.out` (15 towns, 260/260, 150, 174, 151, 179, the SA values, the 17 split towns of 2d), `blend.out` (41 of 42, Holland, Jay, Morgan, Westfield; the per-$100,000 figures are its "billed" column) and `detail2.out` (209/211, 197/211, 207/253, 218/253).
- The count of 19 towns at ±0.0001 (2d) is not printed as a total anywhere; it was counted from the FY2026 block of `detail.out` (19 lines with a gap of ±0.0001) and matches TAX-7.
- The intro's split of the other 40 (19 rounding, Buels Gore, 10 modified-union towns, 10 in four districts over the threshold) is the residual table in `docs/act-127-transition.md` (§ "What is left, at town level"), which sums to 40. It no longer says "a likely cause for each": the four excess districts' amounts are not on file, and for Norwich the budgets on file do not support a bond exclusion of the size needed (`docs/follow-ups.md`, Norwich questions).
- **Act 127 Sec. 29 was read for this letter (2026-12-21), and it changed point 1.** The enacted PDF (`https://legislature.vermont.gov/Documents/2022/Docs/ACTS/ACT127/ACT127%20As%20Enacted.pdf`, sha256 `79e5a889…986c629`, the same file `model/statute/2026-11-29/act-2022-127-secs-8-30.txt` was cut from) was fetched with `npm run vt:fetch` and is now on file (#195): `intake/vt-legislature/2022-acts/`, snapshot `model/statute/2026-12-21/act-2022-127-secs-24-29.txt`. Page 40: the redline (read from the PDF's drawn lines with PyMuPDF; pdftotext shows struck and inserted words run together) has "equalized pupils" struck and "long-term membership, as defined in 16 V.S.A. § 4001(7)," underlined in (e)(2)(C). Sec. 24 repeals § 4001(3) "Equalized pupils". So the old "we suspect the cross-reference was simply not updated" was wrong and is gone. **Capture Secs. 24 and 29 as a statute snapshot before sending** (the letter cites them by act and page, not by a repository file).
- **Point 3, Norwich (added 2026-12-21, owner's decision 2).** The question is the Tax Department question from `docs/follow-ups.md` (Norwich questions), reworded only to fit the letter. Re-derived by script from repository files: 14,935,099 ÷ 816.35 = 18,294.97; threshold 13,497 × 1.18 = 15,926.46, published as $15,926; decrease 0.19 × 0.8 ÷ 0.7236 = 0.21006, 0.210 to 3 places; 18,294.97 ÷ 8,596 − 0.210 = 1.918312; with excess (18,294.97 + 2,368.97) ÷ 8,596 − 0.210 = 2.1939; FY2027 15,935,268 (district brochure) ÷ 834.92 = 19,085.98, ÷ 9,401 − 0.162 = 1.868207 against 1.8682. The AOE letter's data request 2 asks the matching AOE question, with the debt figures.
- **Dropped 2026-12-21 (owner's decision 5): the old point 2b(b)**, a question to Legislative Counsel about the cross-reference in amended Act 84 Sec. 3(c)(1)–(4). Each phase-out year gives "[80, 60, 40, 20] percent of the rate decrease it received under subsection (b) of this section", but subsection (b) produces a percentage, not a rate decrease, so it may mean subsection (c) (`model/statute/2026-10-22/act-2024-183-secs-16-17-25.txt`, lines 47–69; audit TAX-7). It can be raised later, in this letter or on its own. Point 2b still quotes the phrase, because the "literal reading" row of its table rests on it.
- **Left out:** the per-pupil figures for Canaan and NEK Choice in FY2025 (B4) and the excess-spending and threshold requests (in the AOE letter). The unorganized towns' rate of 1.0000 is no longer a gap: 16 V.S.A. § 4031 is on `main` (#177) and is now cited in the intro and 2c.
- **Your calls (not changed in the letter):**
  - Point 1 now says Act 127 itself wrote the unweighted reference. Recommended: keep both questions as they are and change nothing on the site until Counsel answers.
