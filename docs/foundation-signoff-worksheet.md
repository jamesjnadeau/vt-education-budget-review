# Foundation formula: sign-off worksheet

Prepared 2026-12-16 for James Nadeau. **Status: SIGNED 2026-12-17 (James Nadeau) on the 21 `foundation_formula.*` entries in `model/parameters/fy2030-foundation.yaml`, for the boxes ticked below.** Checked against `main` at `1859219` (wizard merged) on 2026-12-16.

This sheet was written before the parameter file existed; the file now holds exactly what the boxes describe, with the `verified_by` and `verified_date` fields written on 2026-12-17 after the owner said "sign off on what I ticked". A tick in this file means you read the quoted text. The readings R1–R10 and the Act 70(f)(1) start conditions rest on the owner's judgment, not on a quote.

## Review log

**What this covers.** The values, the statute text and the readings the foundation compare card and its phase-in slider rest on. It is the same kind of sheet as `fy2027-signoff-worksheet.md`, kept separate so regenerating that one never overwrites this.

**A finding under your existing signature.** `foundation.base_amount` in `model/parameters/fy2027.yaml` (signed 2026-08-01) carries $6,800 to $7,000 and cites § 4011(b). That is the **categorical base amount** (adult education and similar grants), and the quote is the pre-2029 text with the old price index. The foundation payment uses the **§ 4001(16) base amount, $15,033**. I did not touch the signed file. Section 2 has the replacement text and the choice for you.

**Three things that were wrong or out of date in my first reading, now fixed in the design.** (1) The start date is **July 1, 2029** (Act 170 Sec. 18), not 2028. (2) The supplemental-spending cap is **10%** in FY2030–2034, not 5% (Act 170 Sec. 81), and the definition now includes legacy school-building debt (Sec. 77). (3) FY2030–2033 are a **phase-in** (Secs. 80 and 82), so the first full formula year is FY2034.

**Snapshots fetched today** with `npm run vt:fetch` (legislature.vermont.gov; page text, navigation removed; each file holds both the in-force text and the "[Effective July 1, 2029 if contingency met]" text under bracketed marker lines):

| File | SHA-256 of the fetched page text |
|---|---|
| `model/statute/2026-12-16/16-vsa-4001.txt` | `0e1a14533113db82e2bc9b27207ee424dd49a684d9ddf38f243876946b44ec62` |
| `model/statute/2026-12-16/16-vsa-4011.txt` | `f5646f94f418017dc5e457392c1128e4088963568c1740edc453c5a10c043a0d` |
| `model/statute/2026-12-16/32-vsa-5401.txt` | `df72160678449b2ec49e991709c0765d76b66fa4f6dcbd2288a23dc267a56749` |
| `model/statute/2026-12-16/32-vsa-5402.txt` | `ff0818692257032a57a3e6f826ecc5afc6852bc500cd1aa03ac2d4c640048a51` |
| `model/statute/2026-11-29/16-vsa-4010.txt` (already on file; the newest snapshot of § 4010) | see the file header |
| `intake/vt-legislature/2026-acts/ACT170 As Enacted.txt` (Act 170 of 2026, retrieved 2026-11-22) | PDF: `d3f70eb8c88506f030d5b5d2069d126ef6643baabacb788ac562c3c295322925` |

Quotes below were pulled by script from the cited line ranges, so they match the files word for word. Act 170's text file is `pdftotext` output: where a sentence is an amendment, struck and inserted words print together. I rendered page 50 of the PDF to check the one that matters (Sec. 18; see section 1).

**Cross-checks I ran.** (a) The BEA numbers in section 5 were recomputed from the BEA workbook. (b) AOE's FY2027 LTWADM sheet total is 141,361.77 (`warehouse/aoe-weighting/fy2027.yaml`); times $15,033 is about $2.125 billion, times $6,800 about $0.961 billion. That sheet uses today's weights, so it only shows scale. I have not compared the larger figure with the Education Fund's size.

**What needs your read.** Section 1 (does the law start, and when), section 2 (the signed entry), section 3 (the values), section 4 (readings the statute leaves open), section 5 (the price series).

## 1. Does the formula start, and when?

- [X] **The formula starts July 1, 2029 (FY2030), and only if the conditions in Act 73 Sec. 70(f)(1) are met.** Act 170 Sec. 18 changes "July 1, 2028" to "July 1, 2029". On the rendered page, 2028 is struck through and 2029 is underlined.

> (f)(1) The following sections enumerated in subdivision (2) of this subsection shall take effect on July 1, 2028 2029, provided that the new school

`intake/vt-legislature/2026-acts/ACT170 As Enacted.txt` lines 2403–2405 (the struck "following" and "2028" and the inserted "2029" print together in the text file; page 50 of the PDF shows which is which)

Sec. 18 goes on to list the conditions (page 51 of the PDF): the General Assembly has received the foundation formula report and the facilitator report on the merger committees, **and** legislation has been enacted that "expresses clear legislative intent" on CTE, special education funding, sparsity measures, secondary student weighting, geographic cost differences, a pre-K funding mechanism, and measures for legacy collective bargaining agreements and capital debt. None of that is checked on this site, and the card says "not law yet".

- [X] **Secs. 77 and 80–82 take effect July 1, 2029 under the same conditions.** Act 170 Sec. 86(6):

> (6) Sec. 24 (16 V.S.A. § 828(e)), Sec. 29 (16 V.S.A. § 4019), Secs. 58 and 59 (tax classifications), Sec. 64 (homestead definition), Sec. 74 (legacy debt aid), Sec. 76 (education payments), Sec. 77 (supplemental district spending definition), and Secs. 80–82 (foundation formula transitions) shall take effect on July 1, 2029, provided that the conditions under 2025 Acts and Resolves No. 73, Sec. 70(f)(1), as amended by this act, have been met.

`intake/vt-legislature/2026-acts/ACT170 As Enacted.txt` lines 7265–7275

## 2. The entry already under your signature

`foundation.base_amount` in `fy2027.yaml` (signed 2026-08-01). I have not edited it.

```yaml
  foundation.base_amount:
    value: null
    unit: usd_per_pupil
    description: base education amount per pupil
    applies_to: all school districts
    contingent: true
    range:
      low: 6800
      high: 7000
      central: null
      basis: >-
        The $6,800.00 statutory base (16 V.S.A. § 4011(b)) is the lower bound;
        the FY2027 amount is that base increased by the NEEP Cumulative Price
  ...
```

`model/parameters/fy2027.yaml` line 586. Its quote is the pre-2029 § 4011(b), and the note says no point value is asserted. For the foundation payment that is the wrong section and the wrong figure.

**Why a new prefix.** The new keys use `foundation_formula.` so they never share a name with the signed `foundation.*` keys, the synthetic example set or the stub that reads them. The page merges parameter files, and a shared name would overwrite a signed key with a different quantity.

**Replacement** (sections 3.1 and 3.2): `foundation_formula.base_amount` = 15033 from § 4001(16), and the $6,800 goes in a new key, `foundation_formula.categorical_base_amount`, so the old figure is not lost.

- [ ] **I agree: leave the signed entry alone and build the card on the new keys in `fy2030-foundation.yaml`.** (The old entry then stays in `fy2027.yaml`, marked superseded in `docs/parameter-verification.md`. Nothing reads it but the unused `foundation.ts` stub.)
- [ ] **Or: replace the signed entry in place.** This drops your 2026-08-01 signature on it, and the old value and signer go in a `structural_note`.
- [X] **Remove the signed entry and build the card on the new keys.**

**What I did, 2026-12-17.** Earlier today I replaced the entry in place and marked it signed (commit `8ff1e97`). You then unticked that and ticked "Remove the signed entry", so I followed the ticks: `foundation.base_amount` and `foundation.statewide_homestead_rate` are both removed from `fy2027.yaml`, with a comment there that points to commit `483a142` for the old text. Nothing in the repo reads either key except the unused `model/src/foundation.ts` stub and its synthetic test fixtures (`model/src/testing/synthetic.ts`), which do not load `fy2027.yaml`. No `verified_by` was written for any key.

`foundation.statewide_homestead_rate` (value 1, range 0.9–1.1, signed 2026-08-01, `fy2027.yaml` line 619) was built against the $6,800 figure. The card does not use it: its statewide part starts at today's base homestead rate and is labeled a what-if.

- [ ] **Leave it alone** (unused by the card), or
- [X] **Retire it** (your call; retiring drops the signature).

## 3. Values to sign

Proposed keys for `model/parameters/fy2030-foundation.yaml`. Each is `contingent: true`. "Phase 1" means the compare card uses it; the rest are listed so the file is complete and nothing is silently left out.

### 3.1 `foundation_formula.base_amount` = 15033 (usd_per_pupil, FY2025 dollars) — phase 1

- [X] **$15,033 per pupil, adjusted from FY2025 by the NIPA deflator, rounded up.** § 4001(16):

> [Subdivision (16) effective July 1, 2029 if contingency met.] (16) “Base amount” means a per pupil cost-factor amount of $15,033.00, which shall be adjusted for inflation annually on or before November 15 by the Secretary of Education. As used in this subdivision, “adjusted for inflation” means adjusting the base dollar amount by the National Income and Product Accounts (NIPA) implicit price deflator for state and local government consumption expenditures and gross investment published by the U.S. Department of Commerce, Bureau of Economic Analysis, from fiscal year 2025 through the fiscal year for which the amount is being determined, and rounding upward to the nearest whole dollar amount.

`model/statute/2026-12-16/16-vsa-4001.txt` lines 129–137

- [X] **Educational opportunity payment = base amount × weighted long-term membership.** § 4001(17) and § 4010(f):

> [Subdivision (17) effective July 1, 2029 if contingency met.] (17) “Educational opportunity payment” means the base amount multiplied by the school district’s weighted long-term membership as determined under section 4010 of this title.

`model/statute/2026-12-16/16-vsa-4001.txt` lines 138–140

> (f) Determination of educational opportunity payment. The Secretary shall determine each school district’s educational opportunity payment by multiplying the school district’s weighted long-term membership determined under subsection (d) of this section by the base amount.

`model/statute/2026-11-29/16-vsa-4010.txt` lines 204–206

The engine's price series restates the $15,033 to today's dollars (section 5), so the stored value is the statutory FY2025 figure.

### 3.2 `foundation_formula.categorical_base_amount` = 6800 — not used by the card

- [X] **$6,800, adjusted for inflation, is the categorical base.** § 4011(b) and the § 4001(13) definition:

> [Subsection (b) effective July 1, 2029 if contingency met; see also subsection (b) effective until contingency met, set out above.] (b) For each fiscal year, the categorical base amount shall be $6,800.00, which shall be adjusted for inflation annually on or before November 15 by the Secretary of Education. As used in this subsection, “adjusted for inflation” means adjusting the categorical base dollar amount by the National Income and Product Accounts (NIPA) implicit price deflator for state and local government consumption expenditures and gross investment published by the U.S. Department of Commerce, Bureau of Economic Analysis, from fiscal year 2005 through the fiscal year for which the amount is being determined, and rounding upward to the nearest whole dollar amount.

`model/statute/2026-12-16/16-vsa-4011.txt` lines 33–42

> (13) “Categorical base amount” means a number used to calculate categorical grants awarded under this title that is equal to $6,800.00 per equalized pupil, adjusted as required under section 4011 of this title. [Subdivision (14) repealed July 1, 2029 if contingency met.]

`model/statute/2026-12-16/16-vsa-4001.txt` lines 119–122

### 3.3 Weights, § 4010(d) (post-2029 text)

The card uses the prekindergarten weight, the poverty weight and the **lowest** English-learner weight (0.12). The rest are for the later mode. The page asks for no EL levels, newcomer or disability counts.

- [X] **`foundation_formula.weights.prekindergarten` = −0.54** (phase 1)

> (1) Prekindergarten weight. Each pupil included in long-term membership who is enrolled in prekindergarten shall receive an additional weighting amount of negative 0.54.

`model/statute/2026-11-29/16-vsa-4010.txt` lines 182–183

- [X] **`foundation_formula.weights.poverty_185_fpl` = 1.02** (phase 1; today's weight is 1.03)

> (2) Economic disadvantage weight. Each pupil included in long-term membership whose family is at or below 185 percent of FPL shall receive an additional weighting amount of 1.02.

`model/statute/2026-11-29/16-vsa-4010.txt` lines 184–185

- [X] **`foundation_formula.weights.english_learner.level_1` = 2.11, `level_2_3` = 1.41, `level_4` = 1.20, `level_5_6` = 0.12** (phase 1 uses 0.12 only, as a floor)

> (3) EL proficiency weights. Each EL pupil included in long-term membership shall receive an additional weighting amount, based on the EL pupil’s English language proficiency level, of: (A) 2.11, if assessed as Level 1; (B) 1.41, if assessed as Level 2 or 3; (C) 1.20, if assessed as Level 4; or (D) 0.12, if assessed as Level 5 or 6.

`model/statute/2026-11-29/16-vsa-4010.txt` lines 186–191

- [X] **`foundation_formula.weights.english_learner.newcomer_slife` = 0.42** (added on top of the level weight; later mode)

> (4) EL Newcomer/SLIFE weight. Each EL pupil included in long-term membership who is a Newcomer or SLIFE shall receive an additional weighting amount of 0.42.

`model/statute/2026-11-29/16-vsa-4010.txt` lines 192–193

- [X] **`foundation_formula.weights.special_education.category_a` = 0.79, `category_b` = 1.89, `category_c` = 2.49** (later mode)

> (5) Special education weights. Each child with a disability included in long-term membership shall receive an additional weighting amount, based on the categorization of the child’s disability, of: (A) 0.79, if the disability is identified as Category A; (B) 1.89, if the disability is identified as Category B; or (C) 2.49, if the disability is identified as Category C.

`model/statute/2026-11-29/16-vsa-4010.txt` lines 194–198

- [X] **Weighted long-term membership = long-term membership plus these weights; no grade 6–8, grade 9–12, sparsity or small-school weights.** § 4010(d)(6); the list above has no others:

> (6) A school district’s weighted long-term membership shall equal long-term membership plus the cumulation of the weights assigned by the Secretary under this subsection

`model/statute/2026-11-29/16-vsa-4010.txt` lines 199–200

### 3.4 Supplemental spending cap — phase 1 (`foundation_formula.supplemental_cap_share`, by fiscal year)

- [X] **0.10 for FY2030–2034, then 0.09, 0.08, 0.07, 0.06 for FY2035–2038** (Act 170 Sec. 81); the statute's 5% applies from FY2039. The card uses 0.10.

> Sec. 81. SUPPLEMENTAL DISTRICT SPENDING; CAP; TRANSITION; FISCAL YEARS 2030–2038 Notwithstanding 32 V.S.A. § 5401(22), in each of fiscal years 2030–2038, the voters of a school district other than an interstate school district shall not approve spending in excess of the following percentage of the product of the base amount, as defined in 16 V.S.A. § 4001(16), and the school district’s long-term membership, as defined in 16 V.S.A. § 4001(7): (1) in fiscal years 2030–2034, 10 percent; (2) in fiscal year 2035, 9 percent; (3) in fiscal year 2036, 8 percent; (4) in fiscal year 2037, 7 percent; and (5) in fiscal year 2038, 6 percent.

`intake/vt-legislature/2026-acts/ACT170 As Enacted.txt` lines 6980–7007

- [X] **What counts as supplemental spending.** § 5401(22) as Act 170 Sec. 77 amended it (adds legacy-debt service; construction is outside the cap). The cap formula is in the same sentence:

> (22) “Supplemental district spending” means the spending that the voters of a school district approve in excess of the school district’s educational opportunity payment, as defined in 16 V.S.A. § 4001(17), for the fiscal year, plus the annual debt service costs on any legacy school construction debt not covered by legacy debt aid pursuant to 16 V.S.A. § 4033, provided that the voters of a school district other than an interstate school district shall not approve spending in excess of five percent of the product of the base amount, as defined in 16 V.S.A. § 4001(16), and the school district’s long-term membership, as defined in 16 V.S.A. § 4001(7). The cap on supplemental district spending shall not apply to school construction expenditures.

`model/statute/2026-12-16/32-vsa-5401.txt` lines 239–245

> Sec. 77. 32 V.S.A. § 5401(22) is amended to read: (22) “Supplemental district spending” means the spending that the voters of a school district approve in excess of the school district’s educational opportunity payment, as defined in 16 V.S.A. § 4001(17), for the fiscal year, plus the annual debt service costs on any legacy school construction debt not covered by legacy debt aid pursuant to 16 V.S.A. § 4033, provided that the voters of a school district other than an interstate school district shall not approve spending in excess of five percent of the product of the base amount, as defined in 16 V.S.A. § 4001(16), and the school district’s long-term membership, as defined in 16 V.S.A. § 4001(7). The cap on supplemental district spending shall not apply to school construction expenditures.

`intake/vt-legislature/2026-acts/ACT170 As Enacted.txt` lines 6486–6514

### 3.5 Phase-in shares — phase 1 (`foundation_formula.phase_in.share`, by fiscal year)

- [X] **0.80, 0.60, 0.40, 0.20 for FY2030–2033, then none.** Sec. 80(a) for the payment, Sec. 82(a) for the rate:

> Sec. 80. EDUCATIONAL OPPORTUNITY PAYMENTS; TUITION; TRANSITION; FISCAL YEARS 2030–2033 (a) Notwithstanding 16 V.S.A. § 4001(17), in each of fiscal years 2030– 2033, the educational opportunity payment for a school district shall equal the educational opportunity payment for the school district as calculated pursuant to 16 V.S.A. § 4010(f) plus a yearly adjustment equal to: (1) in fiscal year 2030, the transition gap multiplied by 0.80; (2) in fiscal year 2031, the transition gap multiplied by 0.60; (3) in fiscal year 2032, the transition gap multiplied by 0.40; and (4) in fiscal year 2033, the transition gap multiplied by 0.20. (b) Notwithstanding 16 V.S.A. § 823(a), in each of fiscal years 2030–2033, a school district shall pay as tuition to a receiving school for each resident student attending the receiving school an amount equal to the adjusted base multiplied by the sum of one and any weights applicable to the resident student under section 16 V.S.A. § 4010. (c) As used in this section: (1) “Adjusted base” means the quotient resulting from dividing the school district’s educational opportunity payment, as adjusted by the yearly adjustment, by the school district’s weighted long-term membership as defined in 16 V.S.A. § 4001. (2) “Adjusted for inflation” means adjusting the school district’s education spending by the National Income and Product Accounts (NIPA) implicit price deflator for state and local government consumption expenditures and gross investment published by the U.S. Department of Commerce, Bureau of Economic Analysis, from fiscal year 2025 through fiscal year 2030 and rounding upward to the nearest whole dollar amount. (3) “Transition gap” means the amount, whether positive or negative, that results from subtracting the school district’s educational opportunity payment as calculated pursuant to 16 V.S.A. § 4010(f) for fiscal year 2030 from the school district’s education spending in fiscal year 2025, as adjusted for inflation. The school district’s education spending shall be adjusted for inflation on or before November 15 by the Secretary of Education.

`intake/vt-legislature/2026-acts/ACT170 As Enacted.txt` lines 6909–6979

> Sec. 82. HOMESTEAD PROPERTY TAX RATE; TRANSITION; FISCAL YEARS 2030–2033 (a) Notwithstanding 32 V.S.A. § 5402, in each of fiscal years 2030–2033, the homestead property tax rate for a school district shall equal the homestead property tax rate imposed pursuant to 32 V.S.A. § 5402 plus a yearly adjustment equal to: (1) in fiscal year 2030, the transition gap multiplied by 0.80; (2) in fiscal year 2031, the transition gap multiplied by 0.60; (3) in fiscal year 2032, the transition gap multiplied by 0.40; and (4) in fiscal year 2033, the transition gap multiplied by 0.20. (b) As used in this section, “transition gap” means the amount, whether positive or negative, that results from subtracting the uniform homestead property tax rate for fiscal year 2030 were it calculated assuming no tax rate transition under this section from the homestead property tax rate for the school district in fiscal year 2029.

`intake/vt-legislature/2026-acts/ACT170 As Enacted.txt` lines 7008–7037

### 3.6 How the bill is built (structure, no number)

- [X] **Statewide rate is set by act each year; if the Legislature does not act it is 110% of last year's.** § 5402(a):

> [Subsection (a) effective July 1, 2029 if contingency met; see also subsection (a) effective until contingency met, set out above.] (a) A statewide education tax is imposed on all nonhomestead and homestead property at a rate sufficient to cover expenditures from the Education Fund other than supplemental district spending, after accounting for forecasted non-property tax revenues and any funds unreserved in the Education Fund following the process under 16 V.S.A. § 4032(c). It is the intention of the General Assembly that the statewide education tax rate under this section shall be adopted for each fiscal year by act of the General Assembly. If the General Assembly fails to adopt a statewide education tax rate for a fiscal year, the statewide education tax rate for the fiscal year shall equal the product of 110 percent and the statewide education tax rate for the preceding fiscal year. The statewide education tax rate shall be adjusted for homestead property and each general class of nonhomestead property provided under section 4152a of this title as follows:

`model/statute/2026-12-16/32-vsa-5402.txt` lines 22–33

- [X] **The statewide rate is billed divided by (CLA ÷ statewide adjustment).** § 5402(b)(1), the same divisor the engine uses today:

> [Subsection (b) effective July 1, 2029 if contingency met; see also subsection (b) effective until contingency met, set out above.] (b) The statewide education tax shall be calculated as follows: (1) The Commissioner of Taxes shall determine for each municipality the education tax rates under subsection (a) of this section divided by the number resulting from dividing the municipality’s most recent common level of appraisal by the statewide adjustment. The legislative body in each municipality shall then bill each property taxpayer at the applicable rate determined by the Commissioner under this subdivision, multiplied by the education property tax grand list value of the property, properly classified as homestead or nonhomestead property and without regard to any other tax classification of the property not authorized under this chapter. Statewide education property tax bills shall show the tax due and the calculation of the rate determined under subsection (a) of this section, divided by the number resulting from dividing the municipality’s most recent common level of appraisal by the statewide adjustment, multiplied by the current grand list value of the property to be taxed. Statewide education property tax bills shall also include language provided by the Commissioner pursuant to subsection 5405(g) of this title.

`model/statute/2026-12-16/32-vsa-5402.txt` lines 77–92

- [X] **A second, supplemental district spending tax is billed in the same way.** § 5402(f)(1), and the yield definition in § 5401(23):

> (f)(1) A supplemental district spending tax is imposed on all homestead and nonhomestead property in each member municipality of a school district that approves spending pursuant to a budget presented to the voters of a school district under 16 V.S.A. § 563. The Commissioner of Taxes shall determine the supplemental district spending tax rate for each school district by dividing the school district’s per pupil supplemental district spending as certified by the Secretary of Education by the supplemental district spending yield. The legislative body in each member municipality shall then bill each property taxpayer at the rate determined by the Commissioner under this subsection, divided by the number resulting from dividing the municipality’s most recent common level of appraisal by the statewide adjustment and multiplied by the current grand list value of the property to be taxed. The bill shall show the tax due and the calculation of the rate.

`model/statute/2026-12-16/32-vsa-5402.txt` lines 150–160

> (23) “Supplemental district spending yield” means the amount of property tax revenue per long-term membership as defined in 16 V.S.A. § 4001(7) that would be raised in the school district with the lowest taxing capacity using a supplemental district spending tax rate of $1.00 per $100.00 of equalized education property value multiplied by the statewide adjustment.

`model/statute/2026-12-16/32-vsa-5401.txt` lines 246–249

The yield is per long-term membership in the lowest-capacity district. We have no data for it, so the card shows the supplemental part in dollars and shows its rate only when the reader types a yield.

## 4. Readings only you can sign

The statute does not say these. Each is my reading, the effect if it is wrong, and a box. Readings 1–7 are about the law. Readings 8–10 are modeling choices the page labels as such.

**R1. How a fiscal year's price index is formed.** § 4001(16) says "from fiscal year 2025 through the fiscal year for which the amount is being determined". I read a Vermont fiscal year (July to June) as the average of its four quarters of BEA's series. Alternatives: BEA's calendar-year value (133.31 for 2025, against 132.00075 for FY2025), or federal fiscal years. If wrong: the base is off by about 1%.
- [X] I accept the July–June four-quarter average.


**R2. The Sec. 82 rate adjustment rides on the district's total rate.** Sec. 82(a) adds the adjustment to "the homestead property tax rate imposed pursuant to 32 V.S.A. § 5402". § 5402(f) is part of § 5402, so I add it to the statewide part plus the supplemental part. If the adjustment applies to the statewide part only, FY2030–2033 rates change by the supplemental part's share of the blend.
- [X] I accept: the adjustment applies to the total rate.

**R3. "Uniform homestead property tax rate" in Sec. 82(b) is the statewide part alone.** The gap is the district's FY2029 rate minus that uniform rate. If it included supplemental taxes, the gap shrinks.
- [X] I accept.

**R4. Sec. 80 freezes the payment gap at FY2030 prices.** Sec. 80(c)(2)–(3) restate FY2025 spending "from fiscal year 2025 through fiscal year 2030" and set the gap once, against the FY2030 formula payment, then multiply by 0.60, 0.40, 0.20 in FY2031–2033. The formula payment itself rises with prices each year, but the gap does not. The card works in today's dollars and does not shrink the gap for price growth after FY2030. That overstates the payment when the gap is positive and understates it when negative. At 4.08% a year (the last five years' pace), the error is 2.4% of the gap in FY2031, 3.1% in FY2032 and 2.3% in FY2033. The card says so.
- [X] I accept this approximation.

**R5. Supplemental spending in FY2030–2033 is measured above the payment including the phase-in adjustment.** Sec. 80(a) starts "Notwithstanding 16 V.S.A. § 4001(17)", so the payment in § 5401(22)'s phrase "in excess of the school district's educational opportunity payment" includes the adjustment. If instead it is the formula payment alone, supplemental spending is larger in the early years.
- [X] I accept.

**R6. A merged district's FY2025 spending is the sum of the old districts' figures.** You decided this today. The statute does not define it (I searched Act 170 for "predecessor" and similar words and found nothing). A supervisory-union load sums its member districts. I sum only when every old district has a FY2025 figure above $0 and the new district is made of whole old districts; otherwise the box stays blank with a note.
- [X] I accept.

**R7. How the State will index a target year.** § 4001(16) and Sec. 80(c)(3) have the Secretary adjust "on or before November 15". A fiscal year's four quarters are not all published by then, so the State must use a lag or a forecast. The card sidesteps this by working in today's dollars (the latest full fiscal year, FY2026 now). The base the State actually pays will be a nominal figure in that year's prices.
- [X] I understand the card does not predict the State's indexing.

**R8 (modeling choice). The FY2029 rate is not known, so today's rate under today's rules stands in for it.** Labeled on the card.
- [X] I accept.

**R9 (modeling choice). English learners are counted at the lowest weight (0.12) because the page asks for no levels, and special education and newcomer counts are left out.** The payment reads "at least". Labeled on the card.
- [X] I accept.

**R10 (modeling choice). The spending box is the district's budget in today's dollars and stands in for the amount compared with the payment.** The statute's "education spending" definition is repealed at the switch. Labeled on the card.
- [X] I accept.

## 5. The price series (values to check against BEA)

The series § 4001(16) names is the "NIPA implicit price deflator for state and local government consumption expenditures and gross investment". It is BEA National Income and Product Accounts **Table 1.1.9, line 26 "State and local"** (series code A829RD), index 2017 = 100, quarterly. I used BEA's own workbook, `https://apps.bea.gov/national/Release/XLS/Survey/Section1All_xls.xlsx`, sheet `T10109-Q` (published 2026-11-25; SHA-256 of the file I downloaded `008f9eddb59cba97aea260db0faeeb22eaacc54cc09f842c075b0e593d18b1d4`; not saved in the repo yet). BEA says its site content "is in the public domain and may be used or reproduced without specific permission" (`https://www.bea.gov/help/faq/147`) and asks for the credit "Source: U.S. Bureau of Economic Analysis".

| Fiscal year | Quarters | Values | Average |
|---|---|---|---|
| FY2025 | 2024Q3, 2024Q4, 2025Q1, 2025Q2 | 131.290, 131.758, 132.525, 132.430 | **132.00075** |
| FY2026 | 2025Q3, 2025Q4, 2026Q1, 2026Q2 | 133.690, 134.578, 136.278, 141.118 | **136.416** |
| FY2027 | 2026Q3 only so far | 142.997 | not complete |

FY2026 ÷ FY2025 = 1.03345. $15,033 × 1.03345 = $15,535.83, **rounded up to $15,536** in FY2026 dollars.

To check: open BEA's interactive table for NIPA Table 1.1.9 (or the workbook above), read line 26, and compare the nine quarterly values.

- [X] **This is the series § 4001(16) names.**
- [X] **The FY2025 and FY2026 averages above are right.**
- [X] **$15,033 becomes $15,536 in FY2026 dollars.**

BEA revises its quarters. The numbers above will move in later releases, and FY2027's first published quarter is already well above FY2026's average. The site stores the release date with the series.

## 6. Law that may change again

Read these so the card's "not law yet" line makes sense. None of them is modeled.

- Act 170 Sec. 83: the Department of Taxes must report by December 15, 2027 on how to ensure homestead rates "do not increase as part of the transition to the new foundation formula". The phase-in could change.

> Sec. 83. HOMESTEAD PROPERTY TAX RATE; TRANSITION; REPORT On or before December 15, 2027, the Department of Taxes, in consultation with the Joint Fiscal Office and the Agency of Education, shall submit a written report to the House Committee on Ways and Means and the Senate Committee on Finance with recommendations and an implementation plan to ensure that homestead education property tax rates do not increase as part of the transition to the new foundation formula.

`intake/vt-legislature/2026-acts/ACT170 As Enacted.txt` lines 7038–7060

- Act 170 Sec. 84: the homestead exemption structure proposal moves to December 15, 2027.

> Sec. 84. 2025 Acts and Resolves No. 73, Sec. 53(b) is amended to read: (b) On or before December 15, 2026 2027, the Department of Taxes, in consultation with the Joint Fiscal Office, shall submit a proposal to the House Committee on Ways and Means and the Senate Committee on Finance designing a homestead exemption structure that minimizes the:

`intake/vt-legislature/2026-acts/ACT170 As Enacted.txt` lines 7061–7072

- § 4010(h): weights and the base amount are to be reviewed and updated at least every fifth year.
- The Act 73 Sec. 70(f)(1) conditions in section 1.
- [X] I have read this and the card's "not law yet" wording is right.

## 7. Not in this sign-off, and why

- Special education and newcomer counts (phase 2; the page has no such boxes).
- The hold-harmless floor (it needs last year's weighted membership under the new weights).
- Tuition under Sec. 80(b) (the card does not model tuition).
- The small and sparse school grants (§ 4019; they have their own worksheet).
- Legacy debt, construction costs and the income-based homestead exemption (named on the card as left out).
- A value for the statewide rate and for the supplemental yield: there is none in law. The reader types or accepts a labeled what-if value.

## 8. How to sign

1. Tick the boxes you have read and agree with. Add a note beside any you do not.
2. Tell me "I've countersigned" or "sign off on what I ticked". Only then do I write `verified_by: James Nadeau` and the date, on exactly the entries you ticked. Everything else stays "awaiting".
3. Entries still unsigned keep the compare card blank in the live modes. Example mode uses synthetic values and shows numbers.
4. A box ticked now is a reading note, not a signature, until you say so.

Boxes at generation: 35 to tick, 0 ticked.
