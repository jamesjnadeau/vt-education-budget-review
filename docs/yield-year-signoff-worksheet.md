# Yield act and fiscal-year labels: sign-off worksheet

Prepared 2026-12-07 for James Nadeau. **Update 2026-12-07: the two yield entries and `tax.nonhomestead_base_rate` were countersigned in `fy2027-signoff-worksheet.md` (commit `393a87b`); sections 3-5 below were not ticked and remain open.** A signature means you read the operative sentence yourself. Ticking a box below is a reading note; the record is `model/parameters/fy2027.yaml`. Tell me which boxes you stand behind and I will write `verified_by: James Nadeau` and the date on exactly those entries.

**Source read:** `ACT169 As Enacted.pdf`, fetched again on 2026-12-07 with `npm run vt:fetch` (143,023 bytes, SHA-256 `883ac714e3716259fe5857871f1972c2ed445a1e616ca7ac6180012b3536e3b6`, identical to the hash in the header of `model/statute/2026-11-28/act-2026-169-secs-1-2-6-7-16.txt`). I rendered page 1 and checked that Sec. 1 is all underlined (new text), with nothing struck.

## 1. What was wrong

| Where | Problem | Fix in this PR |
|---|---|---|
| `fy2027.yaml` `yield.property_dollar_equivalent` | Value 9401 was right. The citation was the § 5401(15) definition and said the amount was "not yet established for FY2027". `session_law: null`. | Re-cited to Act 169 Sec. 1(1). |
| `fy2027.yaml` `yield.income_dollar_equivalent` | Value 12960 was right. Same stale citation. | Re-cited to Act 169 Sec. 1(2). |
| Explainer `vt-2-how-your-rate-is-set.md` | "For 2025, the yield was $9,893." That is the fiscal year 2025 yield (bills in summer 2024). A reader will take "2025" as the calendar year, whose bills carried $8,596. Same for the $1.391 rate and the $10,110 income yield. | Now says "fiscal year 2025 (July 2024 to June 2025)". |
| `docs/parameter-verification.md`, `docs/act-127-transition-plan.md`, `docs/fy2027-readiness.md`, `docs/fy2027-signoff-worksheet.md` | Said the FY2027 yields were not set, or "verified". The older worksheet log gave the wrong snapshot lines (24-27; the right ones are 28-32). | Updated. |

Because the quoted text changed, **the 2026-08-01 signatures on the two FY2027 yield entries are dropped** (the old text and signer are kept in each entry's `structural_note`). `status: draft` on the file is unchanged.

## 2. Check the values against the Act

Open `model/statute/2026-11-28/act-2026-169-secs-1-2-6-7-16.txt` (lines 27-35) or page 1 of the PDF.

- [ ] **`yield.property_dollar_equivalent` = 9401.** Sec. 1(1): "For fiscal year 2027 only: (1) Pursuant to 32 V.S.A. § 5402b(b), the property dollar equivalent yield shall be $9,401.00." Snapshot lines 28-30.
- [ ] **`yield.income_dollar_equivalent` = 12960.** Sec. 1(2): "...the income dollar equivalent yield shall be $12,960.00." Snapshot lines 28, 31-32.
- [ ] **`tax.nonhomestead_base_rate` = 1.643** (already re-cited earlier; listed because it is in the same section). Sec. 1(3): "...the nonhomestead property tax rate shall be $1.643 per $100.00 of equalized education property value." Snapshot lines 33-35.
- [ ] **In force for FY2027.** Sec. 16(a): Sec. 1 takes effect July 1, 2026. Snapshot lines 97-100. The Governor signed June 18, 2026 (line 115).

How the engine uses them: `model/src/tax.ts` divides per-pupil spending by `yield.property_dollar_equivalent` (the spending adjustment, floored at 1), and divides income-based spending by `yield.income_dollar_equivalent`. A wrong yield moves every district's homestead rate.

## 3. Check that FY labels mean the right year

These are the rules the site and the model already follow. Confirm they match your understanding.

| FY | Runs | Grand list / taxable year | Bills | Yield act | Property yield | Income yield | Nonhomestead rate | Param file |
|---|---|---|---|---|---|---|---|---|
| FY2025 | Jul 1, 2024 – Jun 30, 2025 | 2024 | summer 2024 | 2024 Acts No. 183 Sec. 2 | $9,893 | $10,110 | $1.391 | `fy2025.yaml` |
| FY2026 | Jul 1, 2025 – Jun 30, 2026 | 2025 | summer 2025 | 2025 Acts No. 24 Sec. 1 | $8,596 | $12,172 | $1.703 | `fy2026.yaml` |
| FY2027 | Jul 1, 2026 – Jun 30, 2027 | 2026 | summer 2026 | 2026 Acts No. 169 Sec. 1 | $9,401 | $12,960 | $1.643 | `fy2027.yaml` |

- [ ] **Each yield act sets one fiscal year only.** Each Sec. 1 says "for fiscal year N only". The files are keyed by `fiscal_year`, and the model and combiner pick parameters by that key, so no year borrows another year's yield.
- [ ] **FY N = taxable year N−1.** Act 169 Sec. 3 amends 32 V.S.A. § 6061(14) to say the statewide education tax rate is "used to calculate taxes assessed in the municipal fiscal year that began in the taxable year". Taxable year 2026 (April 1, 2026 grand list) is the municipal fiscal year beginning July 2026, which is FY2027. PDF page 2; extracted text lines 72-87. This matches `site/src/lib/years.ts`.
- [ ] **Sec. 3 does not change our rate chain.** It edits the circuit-breaker definitions in chapter 154 (adds "the statewide adjustment of the taxable year" to the statewide education tax rate definition). It is effective July 1, 2026 (Sec. 16(a)), and `tax.statewide_adjustment` for FY2027 still comes from the Tax Department's table (0.7033).
- [ ] **Sec. 2, 6, 7 and 15 start in FY2028.** Sec. 16(c), (d), (f): effective July 1, 2027, apply to fiscal year 2028 and after. They do not touch FY2027. (`docs/excess-spending-threshold.md` already covers this.)

## 4. FY2026 yield entries: same gap, left alone for your decision

`fy2026.yaml` is `status: verified`, and both yield entries carry your 2026-08-01 signature. They have the right values (8596, 12172) but the same stale citation (`session_law: null`, "has not been transcribed here"). I did not edit text under your signature. The replacement I would put in, from `model/statute/2026-11-28/act-2025-024-secs-1-3.txt` lines 20-24:

- `yield.property_dollar_equivalent` quote: "For fiscal year 2026 only: (1) Pursuant to 32 V.S.A. § 5402b(b), the property dollar equivalent yield shall be $8,596.00." `session_law: "2025 Acts and Resolves No. 24 (H.491), Sec. 1(1), eff. July 1, 2025 (Sec. 3)"`.
- `yield.income_dollar_equivalent` quote: "...the income dollar equivalent yield shall be $12,172.00." `session_law: "... Sec. 1(2) ..."`.

Applying it would drop two signatures on a `verified` file, so FY2026 would then need a re-sign before its status is clean.

- [ ] Apply the FY2026 re-cite in a follow-up (you re-sign the two entries), or
- [ ] Leave FY2026 as is.

**Done 2026-12-21 (not ticked here):** James Nadeau ticked the re-cite in `docs/audit-signoff-worksheet.md` (E7.1-E7.3) and signed it in chat ("Yes, sign all 7 as me"). Both yields and `tax.nonhomestead_base_rate` now quote 2025 Acts No. 24, Sec. 1 and carry his 2026-12-21 signature; the file stayed `status: verified` because they were re-cited and re-signed in one commit.

## 5. Public text

Read the changed lines in `site/src/content/explanations/vt-2-how-your-rate-is-set.md` (lines 49, 65, 81, 175).

- [ ] The "fiscal year 2025 (July 2024 to June 2025)" wording is plain enough and correct.

Not changed, for you to judge:

- Line 133 says "In 2025 they raised every claimant's credit by 13 percent". I did not check which fiscal or claim year that credit change applies to, so I left it.
- The page still has no FY2027 yield. It tells readers to "check the current year's numbers". Adding one sentence about $9,401 for FY2027 is easy if you want it.

## 6. Checks run

See the PR body for the command results.

## 7. How to sign

Say "I sign off on the FY2027 yields" (or name the boxes). I then set `verified_by: James Nadeau` and `verified_date` on those entries only, replace "awaiting" in the worksheet, and update `handoff.md`. The file stays `status: draft` until every awaiting entry in `fy2027.yaml` is signed and the golden fixtures pass.
