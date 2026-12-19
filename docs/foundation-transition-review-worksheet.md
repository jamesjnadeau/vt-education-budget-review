# Foundation formula: transition and floor review worksheet

Prepared 2026-12-19 for James Nadeau. **Status: NOT SIGNED. Nothing here is verified until you tick it and say so.** Checked against `main` at `4471b4e`.

This sheet follows `docs/foundation-signoff-worksheet.md` (you signed it 2026-12-17). It covers the two review rows still open in `docs/follow-ups.md`:

- **T3** (line 109): the phase-in shares cite Act 170 Sec. 80(a) only; Sec. 82(a) also governs them and is not quoted.
- **Final review** (line 132): nobody had checked the engine's transition-gap modelling against Act 170 Secs. 80(c)(3) and 82(b), or the decision to leave out the floor, against the law text.

I changed no YAML, no engine code and no page. This sheet is the only file in the PR.

## Review log

**What I found (the parts that matter most).**

1. **The transition gap: the engine follows Secs. 80 and 82 line by line.** I found no place where `model/src/foundation-payment.ts` departs from the text, apart from things you have already signed: the R4 price approximation (FY2031–2033), the R8 stand-in for the FY2029 rate and the R10 spending stand-in. Section 2 has the line-by-line table and a worked example with Burlington's published figures. Three things are still open readings, not mismatches: one box stands for three different statewide rates (T3), which rate counts as the FY2029 rate "for the school district" (T4), and R2 worded more sharply (T5).
2. **The floor: the reason we recorded for leaving it out does not hold up, and the card's note about it points the wrong way for three of the five years.** The design says the floor was left out because "it needs the prior year's weighted membership under the new weights". The statute says the floor is 96.5% of the district's "actual weighted long-term membership the previous year". In FY2030 the previous year is FY2029, and FY2029's actual figure is worked out with today's weights. Today's weights give much larger totals than the new ones. With Burlington's real FY2026 figures standing in for FY2029, the floor would lift its weighted pupils from 5,142.53 to 6,728.01. Sec. 80 freezes the gap against the FY2030 payment, so a higher FY2030 payment makes the gap smaller for all four years. The FY2030 payment would be **$4.93 million higher**. FY2031 to FY2033 would be **$14.78 million, $9.85 million and $4.93 million lower**. The card's omissions list says the floor would make "the payment … higher for that district", and the card calls every year's payment "at least". Both are only safe for FY2030 under this reading. This is a question about the law (F1–F3), not an engine bug. Leaving the floor out is defensible, but the page's wording about it is not right as it stands.
3. **Sec. 82(a) agrees with the four phase-in values** (0.80, 0.60, 0.40, 0.20). Section 1 has the proposed quote and citation text. I did not edit the YAML.

**Sources.** Everything comes from files already in the repo, plus one act fetched for the floor question:

| Source | Used for |
|---|---|
| `intake/vt-legislature/2026-acts/ACT170 As Enacted.txt` (Act 170 of 2026, `pdftotext` of the enacted PDF) | Secs. 80–83, 86(6) |
| `model/statute/2026-11-29/16-vsa-4010.txt` | § 4010(d)(6), (e), (f), both versions |
| `model/statute/2026-12-16/16-vsa-4001.txt` | § 4001(12), (17) |
| `model/statute/2026-12-16/32-vsa-5402.txt` | § 5402(f)(1) |
| `model/statute/2026-11-29/act-2022-127-secs-8-30.txt` | Act 127 Sec. 8(b) (the floor suspended FY2025–2029) |
| **Act 73 of 2025 as enacted**, fetched 2026-12-19 with `npm run vt:fetch -- "https://legislature.vermont.gov/Documents/2026/Docs/ACTS/ACT073/ACT073%20As%20Enacted.pdf"` (HTTP 200, 526,491 bytes, SHA-256 `44f0e81743a7f7860b82d81d665edcedc0143902438577b17b0149210deb38f4`). **Not committed**: this PR is the worksheet only. Quotes give the PDF page. | Act 73 Secs. 35(e), 42(b), 70(f) |

**How I checked the quotes.** A script pulled every quote below from its line range, dropping blank lines and the PDF page furniture (the "VT LEG #…" footer, the "No. 170 Page N of 152" header and the year line), and joined the lines with single spaces. A second script then checked that each blockquote in this file appears in its source file after normalising curly quotes to straight quotes, every dash to "-", and runs of whitespace to one space. **All 18 blockquotes matched**, and the Sec. 82 text in the proposed YAML (section 1) equals lines 7008–7026 under the same check. Act 170's text keeps the line-break space in "2030– 2033" in Sec. 80(a), and so does the YAML. Where I shortened a quote (a section heading run in, or a history note cut off), I say so beside it. Line numbers are the file's own (`grep -n`), not taken from memory.

**Engine runs.** The worked examples come from running the real `buildFoundation` (`model/src/foundation-payment.ts`) on the real `model/parameters/fy2030-foundation.yaml` and `fy2027.yaml`, with the BEA series in `warehouse/bea-deflator/state-local-deflator.yaml`, through a throwaway script (not committed). The current-law side reproduces the Burlington golden fixture: the engine's district rate is 1.679291 and its billed rate 1.548912, against the Tax Department's 1.6793 and 1.5489 (`model/goldens/town-burlington-fy2027.yaml`). I worked the floor figures in section 3 by hand from the same numbers, because the engine has no floor.

**Housekeeping I noticed but did not touch.** `model/parameters/fy2030-foundation.yaml` line 50 (`note:`) still says "All unverified and contingent". The header above it says all 21 entries were signed 2026-12-17. The note is under your signature block, so I left it alone.

**What needs your read.** Section 1 (4 entries and the citation choice), section 2 (T1–T5), section 3 (F1–F3).

## 1. Sec. 82(a) and the phase-in shares

### The law

> Sec. 82. HOMESTEAD PROPERTY TAX RATE; TRANSITION; FISCAL YEARS 2030–2033

`intake/vt-legislature/2026-acts/ACT170 As Enacted.txt` lines 7008–7010

> (a) Notwithstanding 32 V.S.A. § 5402, in each of fiscal years 2030–2033, the homestead property tax rate for a school district shall equal the homestead property tax rate imposed pursuant to 32 V.S.A. § 5402 plus a yearly adjustment equal to: (1) in fiscal year 2030, the transition gap multiplied by 0.80; (2) in fiscal year 2031, the transition gap multiplied by 0.60; (3) in fiscal year 2032, the transition gap multiplied by 0.40; and (4) in fiscal year 2033, the transition gap multiplied by 0.20.

`intake/vt-legislature/2026-acts/ACT170 As Enacted.txt` lines 7012–7026

Sec. 82(b), the rate-gap definition, is quoted in section 2.

### Which entries it bears on

The engine reads one key per year for both the payment and the rate. `foundation-payment.ts` line 284 reads `foundation_formula.phase_in.share.fyNNNN`. Line 289 multiplies it by the payment gap (Sec. 80) and line 348 by the rate gap (Sec. 82). So Sec. 82(a) governs the same four entries as Sec. 80(a). It bears on no other entry: the cap shares (Sec. 81), the weights and the base amount have nothing to do with the rate transition.

| Key (`model/parameters/fy2030-foundation.yaml`) | Value | Cited now | Sec. 82(a) says | Agree? |
|---|---|---|---|---|
| `foundation_formula.phase_in.share.fy2030` (line 658) | 0.8 | Sec. 80(a)(1) | (1) FY2030, × 0.80 | yes |
| `foundation_formula.phase_in.share.fy2031` (line 702) | 0.6 | Sec. 80(a)(2) | (2) FY2031, × 0.60 | yes |
| `foundation_formula.phase_in.share.fy2032` (line 746) | 0.4 | Sec. 80(a)(3) | (3) FY2032, × 0.40 | yes |
| `foundation_formula.phase_in.share.fy2033` (line 790) | 0.2 | Sec. 80(a)(4) | (4) FY2033, × 0.20 | yes |

Sec. 80(a) and Sec. 82(a) list the same four multipliers for the same four years, so one key per year can serve both. FY2034 has no share in either section, and the engine uses none (line 284).

- [X] **`phase_in.share.fy2030` = 0.8 agrees with Sec. 82(a)(1)**, and the same key may drive the rate adjustment.
- [X] **`phase_in.share.fy2031` = 0.6 agrees with Sec. 82(a)(2)**, and the same key may drive the rate adjustment.
- [X] **`phase_in.share.fy2032` = 0.4 agrees with Sec. 82(a)(3)**, and the same key may drive the rate adjustment.
- [X] **`phase_in.share.fy2033` = 0.2 agrees with Sec. 82(a)(4)**, and the same key may drive the rate adjustment.

_S1–S4 ticked 2026-12-19 by the session at James Nadeau's instruction in chat ("please tick s1 to s4 for me, I missed those, I meant to approve them")._

### Proposed text for the file (not applied)

For each of the four entries, the text after the existing Sec. 80 quote is the Sec. 82 heading and subsection (a), copied from the lines above. Here it is for FY2030; the other three are the same apart from the subdivision number in `statute` ((2), (3), (4)):

```yaml
    citation:
      statute: "2026 Acts and Resolves No. 170, Secs. 80(a)(1) and 82(a)(1)"
      # session_law and source_url unchanged (same act, same PDF)
      quote: >-
        Sec. 80. EDUCATIONAL OPPORTUNITY PAYMENTS; TUITION; TRANSITION; FISCAL
        YEARS 2030–2033 (a) Notwithstanding 16 V.S.A. § 4001(17), in each of
        ... (existing Sec. 80(a) text unchanged) ...
        multiplied by 0.20. Sec. 82. HOMESTEAD PROPERTY TAX RATE; TRANSITION;
        FISCAL YEARS 2030–2033 (a) Notwithstanding 32 V.S.A. § 5402, in each of
        fiscal years 2030–2033, the homestead property tax rate for a school
        district shall equal the homestead property tax rate imposed pursuant to
        32 V.S.A. § 5402 plus a yearly adjustment equal to: (1) in fiscal year
        2030, the transition gap multiplied by 0.80; (2) in fiscal year 2031, the
        transition gap multiplied by 0.60; (3) in fiscal year 2032, the
        transition gap multiplied by 0.40; and (4) in fiscal year 2033, the
        transition gap multiplied by 0.20.
    structural_note: >-
      Sec. 80(a) adds the transition gap times this share to the educational
      opportunity payment. Sec. 82(a), quoted after it, adds the same share of
      the rate gap to the homestead rate (worksheet readings R2 and R3 ...
      rest unchanged)
```

Pick one:

- [ ] **A. Add the Sec. 82(a) quote only.** `statute` stays "Sec. 80(a)(N)".
- [X] **B. Add the quote and change `statute` to "Secs. 80(a)(N) and 82(a)(N)".** (recommended)

Why B: the same key sits under the rate row on the page ("Share of the gap kept this year", line 348). Its law chip and the `/methodology/` table print `citation.statute` (`site/src/scripts/wizard/formula.ts:170`, `site/src/scripts/model-tool.ts:632`). Today that row's chip names only the payment section. I tried B on a scratch copy of the file. `site/src/scripts/wizard/math-baseline.test.ts` still passed, so no hash needs re-pinning. `formula.test.ts` had one failure, a 5-second timeout in "names on each Needs line only boxes…", and it fails the same way on unchanged `main` in this sandbox. I reverted the scratch edit.

**What a tick here does not do.** The quote sits under your 2026-12-17 signature. Changing it is your call (`docs/parameter-verification.md`). When you say "sign off on what I ticked", the four entries get the new text and a new `verified_date`. Until then the file stays as it is.

## 2. The transition gap

### 2.1 The law

The payment (Sec. 80):

> (a) Notwithstanding 16 V.S.A. § 4001(17), in each of fiscal years 2030– 2033, the educational opportunity payment for a school district shall equal the educational opportunity payment for the school district as calculated pursuant to 16 V.S.A. § 4010(f) plus a yearly adjustment equal to: (1) in fiscal year 2030, the transition gap multiplied by 0.80; (2) in fiscal year 2031, the transition gap multiplied by 0.60; (3) in fiscal year 2032, the transition gap multiplied by 0.40; and (4) in fiscal year 2033, the transition gap multiplied by 0.20.

`intake/vt-legislature/2026-acts/ACT170 As Enacted.txt` lines 6913–6927

> (2) “Adjusted for inflation” means adjusting the school district’s education spending by the National Income and Product Accounts (NIPA) implicit price deflator for state and local government consumption expenditures and gross investment published by the U.S. Department of Commerce, Bureau of Economic Analysis, from fiscal year 2025 through fiscal year 2030 and rounding upward to the nearest whole dollar amount.

`intake/vt-legislature/2026-acts/ACT170 As Enacted.txt` lines 6956–6966

> (3) “Transition gap” means the amount, whether positive or negative, that results from subtracting the school district’s educational opportunity payment as calculated pursuant to 16 V.S.A. § 4010(f) for fiscal year 2030 from the school district’s education spending in fiscal year 2025, as adjusted for inflation. The school district’s education spending shall be adjusted for inflation on or before November 15 by the Secretary of Education.

`intake/vt-legislature/2026-acts/ACT170 As Enacted.txt` lines 6968–6978

The rate (Sec. 82; (a) is quoted in section 1):

> (b) As used in this section, “transition gap” means the amount, whether positive or negative, that results from subtracting the uniform homestead property tax rate for fiscal year 2030 were it calculated assuming no tax rate transition under this section from the homestead property tax rate for the school district in fiscal year 2029.

`intake/vt-legislature/2026-acts/ACT170 As Enacted.txt` lines 7028–7036

And the payment the gap is measured against:

> (f) Determination of educational opportunity payment. The Secretary shall determine each school district’s educational opportunity payment by multiplying the school district’s weighted long-term membership determined under subsection (d) of this section by the base amount.

`model/statute/2026-11-29/16-vsa-4010.txt` lines 204–206 (the "[Effective July 1, 2029 if contingency met]" version)

### 2.2 What the engine does, in plain words

Function `buildFoundation`, `model/src/foundation-payment.ts`. Everything is in **today's dollars**: the latest full fiscal year of the BEA series, FY2026 now (header comment, lines 1–26).

1. **Price change** (`priceRatioNode`, lines 145–169): BEA index for the latest full fiscal year ÷ index for FY2025. Each Vermont fiscal year is the average of its four quarters (signed R1).
2. **Base in today's dollars** (lines 204–209): $15,033 × price change, rounded up to a whole dollar (`restatedUp` / `roundUpDollars`, lines 126–142).
3. **Formula payment** (lines 212–242): base × (long-term membership − 0.54 × prek + 1.02 × poverty + 0.12 × English learners). This is the § 4010(f) payment, without special education or newcomer counts (signed R9).
4. **Payment gap** (lines 244–259): FY2025 spending (a card box) × price change, rounded up, **minus** the formula payment. It can be negative.
5. **Each year's payment** (lines 284–296): formula payment + that year's share × gap. FY2034 has no share, so the payment is the formula payment alone.
6. **Extra (supplemental) spending** (lines 306–326): spending above *that year's payment*, never below 0, capped at the cap share × base × long-term membership. The year's payment includes the share × gap (signed R5).
7. **Rate gap** (lines 275–279): the district's current equalized rate **minus** the statewide-rate box. The current rate is the page's own current-law rate: `rate.equalizedRate` from `townRate` (`model/src/tax.ts:554–575`, after any Act 84 decrease), passed in at `site/src/scripts/model-tool.ts:1093–1104`.
8. **Each year's rate** (lines 345–363): statewide box + extra part (extra spending ÷ long-term membership ÷ the yield box) + that year's share × rate gap. That sum is then divided by the town's CLA divisor. The same statewide box and the same rate gap are used in every year.

### 2.3 Worked example: Burlington

Real figures where the repo has them; each source is named. The engine's output is copied from the run.

| Input | Value | Source |
|---|---|---|
| Long-term membership | 3,448.82 | AOE FY2026 LTWADM sheet, `warehouse/aoe-weighting/fy2026.yaml` (`lt_adm`) |
| Prekindergarten pupils | 390.04 | same row: prek weighted −210.62 ÷ −0.54 |
| Poverty count | 1,807.87 | same row (`poverty_count`) |
| English learners | 502.55 | same row (`el_count`) |
| FY2025 education spending | $94,424,438 | `warehouse/aoe-edspend/fy2025.yaml` (the card's prefill source) |
| Spending box (stand-in, R10) | $109,078,822 | FY2027 budget, `model/goldens/town-burlington-fy2027.yaml` |
| Current district rate (stand-in for FY2029, R8) | 1.679291 | engine, FY2027 chain; the Tax Department published 1.6793 |
| CLA divisor | 1.084175 | CLA 0.7625 ÷ FY2027 statewide adjustment |
| Statewide-rate box | 1.00 | the card's default: `tax.homestead_base_rate` in `fy2027.yaml` |
| Yield box | $9,401 | **a what-if I chose**: the FY2027 property yield. There is no supplemental yield in law yet. |
| BEA series | FY2025 → FY2026 = 1.033449 | `warehouse/bea-deflator/state-local-deflator.yaml` (released 2026-11-25) |

| Step | Engine result |
|---|---|
| Base today | $15,536 |
| Weighted pupils (new weights, lower bound) | 5,142.5334 |
| Formula payment | $79,894,398.90 |
| FY2025 spending in today's dollars (rounded up) | $97,582,811 |
| **Payment gap** | **$17,688,412.10** |
| Rate gap (1.679291 − 1.00) | 0.679291 |
| Cap (0.10 × $15,536 × 3,448.82) | $5,358,086.75 (the budget is over it every year) |

| Year | Share | Payment | Equalized rate | Billed rate |
|---|---|---|---|---|
| FY2030 | 0.8 | $94,045,128.58 | 1.7087 | 1.5760 |
| FY2031 | 0.6 | $90,507,446.16 | 1.5728 | 1.4507 |
| FY2032 | 0.4 | $86,969,763.74 | 1.4370 | 1.3254 |
| FY2033 | 0.2 | $83,432,081.32 | 1.3011 | 1.2001 |
| FY2034 | — | $79,894,398.90 | 1.1653 | 1.0748 |

Check by hand for FY2030: $79,894,398.90 + 0.8 × $17,688,412.10 = $94,045,128.58. Rate: 1.00 + 0.1653 (extra part: $5,358,086.75 ÷ 3,448.82 ÷ 9,401) + 0.8 × 0.679291 = 1.7087, and ÷ 1.084175 = 1.5760. Today's billed rate is 1.5489. FY2030 comes out higher than today because the capped extra part is added on top of 80% of the old rate gap. That is what Sec. 82(a) does under the signed R2 and R5. It is not an engine slip (see T5).

### 2.4 Line by line

| Law | Engine | Match? |
|---|---|---|
| Sec. 80(a): payment = the § 4010(f) payment + a yearly adjustment | line 294: `sum(formulaPayment, phaseInAmount)` | yes |
| Sec. 80(a)(1)–(4): 0.80, 0.60, 0.40, 0.20 for FY2030–2033 | line 284, one key per year (section 1) | yes |
| FY2034: no adjustment | line 293: the formula payment alone | yes |
| Sec. 80(c)(3): gap = FY2025 spending, adjusted for inflation, minus the FY2030 § 4010(f) payment | line 257: `difference(fy2025SpendingToday, formulaPayment)` | yes, in today's dollars (T1) |
| "whether positive or negative" | `difference` has no clamp; a negative gap lowers the payment | yes |
| Sec. 80(c)(2): spending adjusted "from fiscal year 2025 through fiscal year 2030", rounded up | line 252: `restatedUp`, FY2025 to the latest full year, rounded up | yes for FY2030 in today's dollars. FY2031–2033 keep the gap at today's prices: **signed R4 approximation** |
| One gap, measured once, used in all four years | one `gap` node (line 255), outside the year loop | yes |
| "education spending in fiscal year 2025" | the card's box, prefilled from AOE's FY2025 table | reading T2 |
| § 4010(f): weighted long-term membership × base amount | line 240 | yes, without special education or newcomers (signed R9) and without the floor (section 3) |
| Sec. 80(a) "Notwithstanding § 4001(17)": the adjusted payment is *the* payment | line 313: extra spending is measured above `payment` | yes (signed R5) |
| Sec. 80(b), (c)(1): tuition and the "adjusted base" | not modelled | out of scope; named on the card (old worksheet section 7) |
| Sec. 82(a): rate = the § 5402 rate + a yearly adjustment | line 354: statewide + extra part + share × rate gap | yes (signed R2; T5) |
| Sec. 82(b): gap = FY2029 district rate − uniform FY2030 rate (no Sec. 82 transition) | line 277: current equalized rate − statewide box | sign and order yes. The FY2029 rate is a stand-in (signed R8). Which rate counts: T4. The uniform rate: T3 |
| Sec. 82(b): one rate gap, set in FY2030 | one `rateGap` node (line 275), outside the loop | yes |
| Sec. 82(a), FY2031–2033: that year's § 5402 rate + share × the FY2030 gap | the same statewide box in every year | reading T3 |

### 2.5 Readings

**T1. The payment gap matches Sec. 80, apart from the R4 approximation you signed.** The engine restates FY2025 spending and the base by the same price change and rounds each up, as Sec. 80(c)(2) and § 4001(16) say. So in FY2030 the gap is the statute's FY2030 gap expressed in today's dollars. The only difference is R4: in FY2031–2033 the statute keeps the gap at FY2030 prices while the payment keeps rising, and the card does not shrink the gap.
- [X] I agree the engine's payment phase-in matches Sec. 80(a) and (c)(2)–(3), apart from R4.

**T2. "Education spending in fiscal year 2025" is AOE's published FY2025 education spending figure.** Act 170 does not define the term. The card fills the box from `warehouse/aoe-edspend/fy2025.yaml`. For Burlington that is $94,424,438, the same figure the FY2025 LTWADM sheet carries (`warehouse/aoe-weighting/fy2025.yaml`). The Secretary will set the real figure "on or before November 15" (Sec. 80(c)(3)), and later corrections to FY2025 could move it. Options: (a) accept AOE's published figure as the box's default, labeled as AOE's; (b) wait for the Secretary's figure. **Recommendation: (a).** It is the figure the State uses for FY2025 today, and the reader can change it.
- [X] (a) I accept AOE's published FY2025 education spending as the default.
- [ ] (b) Other (note).

**T3. One statewide-rate box stands for three rates the law keeps apart.** The engine uses the box (lines 262–268) for:
(i) Sec. 82(b)'s "uniform homestead property tax rate for fiscal year 2030 were it calculated assuming no tax rate transition under this section";
(ii) the rate actually "imposed pursuant to 32 V.S.A. § 5402" in FY2030; and
(iii) that rate in FY2031, 2032 and 2033.
They can differ. Statewide, the Sec. 82 adjustments raise homestead tax in some districts and lower it in others. So the rate the Legislature actually sets can differ from the no-transition rate in (i), and it can change from year to year. For one district on this page, the single box amounts to assuming the transition does not move the statewide rate and the rate stays the same each year.
Options:
(a) accept, and label it on the card as "the same statewide rate in every year";
(b) add a second box for the no-transition FY2030 rate (engine change);
(c) one statewide box per year (engine change).
**Recommendation: (a).** No source gives any of the three numbers. Two or five what-if boxes add inputs without adding facts.
- [X] (a) I accept one box, labeled.
- [ ] (b) or (c): I want separate boxes (note which).

**T4. The FY2029 rate "for the school district" is the district's equalized rate, before the town's CLA, and the adjustment is billed through the CLA divisor with the rest.** The engine takes the current equalized district rate (after any Act 84 decrease) and divides the whole sum by the town divisor (line 361). The statute does not say whether the Sec. 82 adjustment is divided by the CLA. A union district has one district rate but a different billed rate in each member town, so only the equalized rate is "for the school district". With one CLA box, reading the FY2029 rate as the billed rate instead gives the same answer: everything is divided by the same divisor. The two readings part only when a town's CLA changes between FY2029 and FY2030. The card has one CLA box for both years.
Options:
(a) accept: equalized rate, adjustment divided by the CLA;
(b) the billed FY2029 rate, with the adjustment added after the CLA (engine change, and it needs a second CLA box).
**Recommendation: (a).**
- [A] (a) I accept.
- [ ] (b) Other (note).

**T5. R2, worded more sharply: the supplemental tax is part of "the homestead property tax rate imposed pursuant to 32 V.S.A. § 5402".** You signed R2 ("the adjustment applies to the total rate"). Because the adjustment is simply added, the real choice is a different one. Either Sec. 82(a)'s rate is the statewide rate plus the § 5402(f) supplemental tax plus the adjustment (what the engine does), or Sec. 82(a)'s "shall equal … notwithstanding § 5402" replaces the supplemental tax in FY2030–2033, leaving statewide + adjustment only. § 5402(f) itself:

> (f)(1) A supplemental district spending tax is imposed on all homestead and nonhomestead property in each member municipality of a school district that approves spending pursuant to a budget presented to the voters of a school district under 16 V.S.A. § 563.

`model/statute/2026-12-16/32-vsa-5402.txt` lines 150–152 (first sentence of (f)(1))

The tax is "imposed" under § 5402, so it is part of "the homestead property tax rate imposed pursuant to 32 V.S.A. § 5402". That supports the engine. Burlington FY2030 under the other reading: 1.00 + 0.8 × 0.679291 = 1.5434 equalized, 1.4236 billed, against the engine's 1.7087 and 1.5760.
- [X] I confirm R2 in this form: the supplemental tax stays in FY2030–2033, and the adjustment is added on top.

## 3. The floor (hold harmless)

### 3.1 Every provision I found

**The floor itself** (16 V.S.A. § 4010(e), the version that starts with the formula; Act 73 Sec. 35 carried it over unchanged):

> (e) Hold harmless. A district’s weighted long-term membership shall in no case be less than 96 and one-half percent of its actual weighted long-term membership the previous year prior to making any adjustment under this subsection

`model/statute/2026-11-29/16-vsa-4010.txt` lines 201–203 (the snapshot drops the final period). The same words are in Act 73 Sec. 35, PDF page 76:

> (e) Hold harmless. A district’s weighted long-term membership shall in no case be less than 96 and one-half percent of its actual weighted long-term membership the previous year prior to making any adjustment under this subsection.

Act 73 of 2025 as enacted (fetched; see Sources), page 76

**How weighted membership and the payment are defined** (the payment cites subsection (d), not (e)):

> (6) A school district’s weighted long-term membership shall equal long-term membership plus the cumulation of the weights assigned by the Secretary under this subsection

`model/statute/2026-11-29/16-vsa-4010.txt` lines 199–200 (§ 4010(d)(6))

> (f) Determination of educational opportunity payment. The Secretary shall determine each school district’s educational opportunity payment by multiplying the school district’s weighted long-term membership determined under subsection (d) of this section by the base amount.

`model/statute/2026-11-29/16-vsa-4010.txt` lines 204–206

> (12) “Weighted long-term membership” of a school district in any school year means the long-term membership adjusted pursuant to section 4010 of this title.

`model/statute/2026-12-16/16-vsa-4001.txt` lines 110–111

> [Subdivision (17) effective July 1, 2029 if contingency met.] (17) “Educational opportunity payment” means the base amount multiplied by the school district’s weighted long-term membership as determined under section 4010 of this title.

`model/statute/2026-12-16/16-vsa-4001.txt` lines 138–140 (history note after the sentence cut off)

**Why it is off now and on from FY2030:**

> [Subsection (e) not in effect July 1, 2024-June 30, 2029.] (e) Hold harmless. A district’s weighted long-term membership shall in no case be less than 96 and one-half percent of its actual weighted long-term membership the previous year prior to making any adjustment under this subsection.

`model/statute/2026-11-29/16-vsa-4010.txt` lines 102–105 (the version in force until the contingency is met)

> (b) Suspension of hold harmless provision. Notwithstanding any provision of law to the contrary, the hold harmless provision under 16 V.S.A. § 4010(e) is suspended during fiscal years 2025–2029.

`model/statute/2026-11-29/act-2022-127-secs-8-30.txt` lines 19–21 (2022 Acts No. 127, Sec. 8(b))

> (b) 2022 Acts and Resolves No. 127, Sec. 8 (suspension of excess spending penalty, hold harmless provision, and ballot language requirement) is repealed.

Act 73 of 2025 as enacted, page 87 (Sec. 42(b)). It takes effect with "Secs. 34–43 (transition to cost-factor foundation formula)" under Act 73 Sec. 70(f) (page 146). Act 170 Sec. 18 moved that date to July 1, 2029 (old worksheet, section 1). So from FY2030 the floor applies every year, FY2030 included.

**Act 170.** I searched the whole act text for "hold harmless", "hold-harmless", "96 and one-half", "in no case", "not less than", "no less than", "minimum", "floor" and "shall not be less". None of the hits is about the foundation payment or the transition: they cover CESA articles, loan limits, class-size minimums, merger committee size, a three-year review and floor space. Act 170 adds no floor of its own. Sec. 81 is a ceiling on extra spending, not a floor. The nearest thing is a report, which is not a rule:

> On or before December 15, 2027, the Department of Taxes, in consultation with the Joint Fiscal Office and the Agency of Education, shall submit a written report to the House Committee on Ways and Means and the Senate Committee on Finance with recommendations and an implementation plan to ensure that homestead education property tax rates do not increase as part of the transition to the new foundation formula.

`intake/vt-legislature/2026-acts/ACT170 As Enacted.txt` lines 7049–7059 (Sec. 83)

**Act 73's repealed transition sections** (Secs. 45b, 46a and 48a, repealed by Act 170 Sec. 79): I searched their text (PDF pages 91–92, 96 and 105–106) for the same words and found none.

### 3.2 What the engine leaves out, and the reason on record

- The engine applies no floor. `foundation-payment.ts` has no 96.5% step, and `fy2030-foundation.yaml` has no key for it.
- The reason on record: "Hold-harmless left out (it needs the prior year's weighted membership under the new weights)" (`docs/superpowers/specs/2026-12-16-foundation-compare-design.md` line 463). The old worksheet says the same (`docs/foundation-signoff-worksheet.md` line 296, section 7, which you did not sign as a reading).
- What the card tells the reader (`site/src/scripts/foundation-card.ts` lines 229–232): "the floor that protects a district whose students fell by a lot: the payment would be higher for that district", direction `at_least`. The payment line is labeled "at least" in every year (line 374).

### 3.3 Is leaving it out consistent with the law, for what the page shows?

In FY2031–2034, with the page's inputs, the floor never applies. The card uses the same pupil counts in every year, and a district's weighted pupils are never below 96.5% of the same number. FY2030 is different, and so is the effect of FY2030 on the later years:

1. **FY2030's "previous year" is FY2029.** "Actual weighted long-term membership the previous year" is FY2029's figure as worked out that year, under the § 4010 weights in force then (today's weights: grade 6–8 and 9–12 weights, a higher English-learner weight, sparsity and small-school weights). The new weights drop most of those, so the new total is usually much smaller. Burlington, using AOE's FY2026 sheet as a stand-in for FY2029: old weighted membership **6,972.03**, 96.5% of it **6,728.01**, and the engine's new figure **5,142.53**. The floor would add **1,585.48** weighted pupils, or **$24,631,948** at $15,536. Special education counts (left out, R9) would close some of that, by an amount I cannot check.
2. **Sec. 80 freezes the gap against the FY2030 payment.** If the floor raises the FY2030 § 4010(f) payment by Δ, the gap falls by Δ for all four years. FY2031 has no floor (with unchanged counts), so the later payments fall:

| Year | Engine (no floor) | With the FY2030 floor (F1 + F2 readings) | Difference |
|---|---|---|---|
| FY2030 | $94,045,128.58 | $98,971,518.21 | +$4,926,389.63 (+0.2 Δ) |
| FY2031 | $90,507,446.16 | $75,728,277.27 | −$14,779,168.89 (−0.6 Δ) |
| FY2032 | $86,969,763.74 | $77,116,984.48 | −$9,852,779.26 (−0.4 Δ) |
| FY2033 | $83,432,081.32 | $78,505,691.69 | −$4,926,389.63 (−0.2 Δ) |
| FY2034 | $79,894,398.90 | $79,894,398.90 | 0 |

(Computed by hand from the engine's figures above: floored FY2030 payment = $15,536 × 6,728.01 = $104,526,347.05; gap = $97,582,811 − that = −$6,943,536.05.)

So, under the plain reading, leaving the floor out does not make the payment "at least" in FY2031–2033. There it makes the payment too high. A smaller extra-spending figure follows, and so does a lower rate. The card's note is right only for FY2030, and only for a district whose students fell. Under F2's other reading (FY2029 recomputed with the new weights), the floor bites only after a real drop in pupils, and the card's note is close to right. It is still wrong in direction for FY2031–2033, because the same frozen-gap arithmetic applies.

These results look odd: a floor that lowers three years of payments. The Legislature may not have meant that, and the Sec. 83 report or the Secretary's practice may settle it. That is why these are readings for you, not engine fixes.

### 3.4 Readings

**F1. The floor reaches the § 4010(f) payment, even though (f) says "weighted long-term membership determined under subsection (d)".** § 4001(12) defines weighted long-term membership as membership "adjusted pursuant to section 4010", and § 4001(17) defines the payment through "section 4010". Both cover the whole section, (e) included. If (f) excluded the floor, (e) would do nothing for the payment.
Options:
(a) the floor applies to the payment;
(b) it does not (then leaving it out is exactly right and F2–F3 fall away).
**Recommendation: (a)**, but flag it as a drafting gap: (f)'s "(d)" was added by Act 73 Sec. 35.
- [X] (a) The floor applies to the § 4010(f) payment. but flag it as a drafting gap: (f)'s "(d)" was added by Act 73 Sec. 35.
- [ ] (b) It does not.

**F2. In FY2030, "actual weighted long-term membership the previous year" means FY2029's figure under the weights in force in FY2029.**
Options:
(a) FY2029 as actually computed, with today's weights. This is the plain meaning of "actual". The floor then binds widely in FY2030.
(b) FY2029 recomputed with the new weights. This is the reason on record for leaving the floor out. The statute does not say it.
**Recommendation: (a) as the reading of the words**, with a note that the State's practice is unknown.
- [X] (a) FY2029 as actually computed. make note of this as this might not be what was intended
- [ ] (b) FY2029 recomputed with the new weights.

**F3. What the page should do.**
Options:
(a) keep the floor out, and fix the wording: the omission line should say the floor could raise the FY2030 payment and lower FY2031–2033, and the FY2031–2033 payment lines should stop saying "at least" (or say "could be lower if the floor applies in FY2030"). This is a site copy change, not engine.
(b) model the floor (engine change; see section 5);
(c) leave everything as it is.
**Recommendation: (a).** The page has no FY2029 figure, F1 and F2 are open, and a stand-in would move four years of numbers by tens of millions for a large district. Fixing the words keeps the page honest without guessing.
- [X] (a) Keep it out; fix the omission line and the "at least" labels.
- [ ] (b) Model the floor.
- [ ] (c) Leave as is.

## 4. What changes if you tick everything (the recommended options)

- **`fy2030-foundation.yaml`**, once you say "sign off on what I ticked": the four `phase_in.share` entries get the Sec. 82(a) quote, `statute` naming both sections (option B) and a new `verified_date`. No value changes. `status` stays `draft`, as you decided 2026-12-19. I would also offer to fix the stale `note:` line (line 50), with your go-ahead.
- **`docs/follow-ups.md`**: the T3 row (line 109) and the Final review row (line 132) are marked done. A new row records the F3(a) copy change and the T3(a) label.
- **Site copy (a separate small PR)**: the card's floor omission line and the FY2031–2033 payment direction (F3a); a "same statewide rate in every year" label (T3a).
- **No engine change and no computed number changes.** T1, T2, T4 and T5 confirm what the engine already does.

## 5. What would need an engine change (not made)

- **Modelling the floor (F3b):** a new signed parameter for 96.5% (§ 4010(e)); a box or stand-in for FY2029 weighted membership (the page's current-law weighted membership is the natural labeled stand-in, as R8 is for the rate); a "greater of" step on weighted pupils in FY2030 only; and the FY2030 floored payment feeding the gap for FY2030–2033. Tests would need to pin the frozen-gap effect above.
- **T3 (b) or (c):** a second statewide-rate box for the no-transition FY2030 rate, or one box per year.
- **T4 (b):** add the adjustment after the CLA, with a second CLA box for FY2029.
- **T5's other reading:** drop the supplemental part in FY2030–2033.
- **R4 (already signed as an approximation):** shrinking the gap for price growth after FY2030 would need a price forecast.

## 6. What I could not check

- **FY2029's actual weighted membership** (it does not exist yet). The floor figures use AOE's FY2026 sheet as a stand-in.
- **Special education counts** by category, for Burlington or statewide. So I cannot say whether the floor still binds once special education is counted, only that it binds on the engine's lower-bound figure.
- **How the Secretary or the Sec. 83 report will treat** the FY2030 floor, the uniform rate, or the FY2025 figure.
- **The FY2025 meaning of "education spending"** (16 V.S.A. § 4001(6) as it read for FY2025): not snapshotted. T2 rests on AOE's published table.
- **Act 73's printed redlines.** I quoted § 4010(f) from the codified snapshot and did not render Act 73 page 76 to see which words are struck. The codified text is unambiguous on "(d)".
- **The Act 84 rate floor** (`tax.transition.rate_floor`). It is inside the current-law rate the engine uses as the FY2029 stand-in (R8). Act 84 is 2024 law, outside Acts 73 and 170, and I did not re-read it.
- **The full test suite.** I ran only `math-baseline.test.ts` (passed) and `formula.test.ts` (one timeout that also fails on unchanged `main`), against a scratch edit I reverted. This PR changes docs only, and CI's Validate is the check.

## 7. How to sign

1. Tick the boxes you have read and agree with. Where there are options, tick one. Add a note beside any you don't agree with.
2. A tick is a reading note, not a signature. Only when you say "sign off on what I ticked" do I edit the four `phase_in.share` entries as section 1 shows and write your name and the date on them. Readings T1–T5 and F1–F3 are recorded in this file and in `docs/follow-ups.md`. They are not YAML entries.
3. Nothing in section 3 changes a number unless you pick F3(b), and that would be its own engine PR, test-first.

Boxes at generation: 21 to tick, 0 ticked.
