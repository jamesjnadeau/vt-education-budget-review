# AIR recommended formula: sign-off worksheet

Signed 2026-12-21: the owner reviewed all 14 entries and told the agent to mark them verified. The agent wrote `verified: true`, `verified_by: James Nadeau` and `verified_date: 2026-12-21` on each entry in `model/parameters/fy2030-air-recommended.yaml` at his direction. All stay `is_law: false`; the file stays `status: draft`.

**The source.** Education Finance in Vermont: Refining the Act 73 Foundation Formula (American Institutes for Research, 2026), Legislature's PDF, fetched with `npm run vt:fetch` (sha256 `f86400953695ec519fc523dca79c14f48fd12004cf3b032075f41573918a9c06`). It is a recommendation to the Legislature, not law. The report is marked "all rights reserved", so this worksheet and the file carry only each row's short label and number.

**How it was signed.** For each row, open the PDF at the place named, check the number against the label, then set `verified: true`, `verified_by: James Nadeau` and `verified_date` on that entry in the YAML. Tick the box here.

## The 14 entries

| ☑ | Key | Value | Where in the report |
|---|---|---|---|
| ☑ | `air.base_amount` | $12,988 (2025 dollars) | Volume I, Exhibit 3 (page 13); Volume III, Exhibit 11 (page 32) |
| ☑ | `air.weights.economic_disadvantage` | 0.99 | Exhibit 3; Exhibit 11 |
| ☑ | `air.weights.sped_low_cost` | 0.65 | Exhibit 3; **Exhibit 11 shows 0.71** (reading 2) |
| ☑ | `air.weights.sped_medium_cost` | 0.89 | Exhibit 3; **Exhibit 11 shows 0.65** (reading 2) |
| ☑ | `air.weights.sped_high_cost` | 1.97 | Exhibit 3; Exhibit 11 |
| ☑ | `air.weights.sped_very_high_cost` | 4.92 | Exhibit 3; Exhibit 11 |
| ☑ | `air.weights.english_learner` | 1.40 | Exhibit 3; Exhibit 11 |
| ☑ | `air.weights.prekindergarten` | -0.54 | Exhibit 3; the note under it says AIR kept Act 73's weight (reading 3) |
| ☑ | `air.weights.grades_6_8` | 0.22 | Exhibit 3; Exhibit 11 |
| ☑ | `air.weights.grades_9_12` | 0.49 | Exhibit 3; Exhibit 11 |
| ☑ | `air.weights.cte_standard` | 0.54 | Exhibit 3; Executive Summary, Recommended Weights Model table (page 3) |
| ☑ | `air.weights.cte_high` | 0.98 | Exhibit 3; Executive Summary, same table |
| ☑ | `air.weights.school_scale` | 0.58 | Exhibit 3 ("First 50 of School Enrollment") |
| ☑ | `air.weights.su_scale` | 0.43 | Exhibit 3 ("First 150 of SU/SD Enrollment") |

Checked on 2026-12-21 against the text extracted from the PDF: each value above matches Exhibit 3 (read by eye, not by script). Exhibit 11's own weights reproduce its printed total ($10,622,833), and Exhibit 3's weights give $10,617,534, which the report never prints (`model/goldens/air/`).

## Readings you are asked to stand behind

1. **Payment only.** AIR gives funding, not a tax rate. The site shows a payment and no AIR tax rate. (Your decision 1.)
2. **The report disagrees with itself.** Exhibit 3 and the text of Volumes III and IV give 0.65 (low) and 0.89 (medium). Exhibit 11's worked example uses 0.71 and 0.65. The file uses Exhibit 3. A question for AIR, which you send if you choose; nothing is sent from here.
3. **Prekindergarten -0.54** is Act 73's weight, which AIR kept. The site labels it that way.
4. **The base in today's dollars.** AIR says the base should rise with inflation and names no index. The site restates it with the same BEA price series the foundation card uses, rounded up to a whole dollar, and says so.
5. **Poverty count.** AIR counted economic disadvantage with free or reduced-price lunch data. The site uses AOE's 185%-of-poverty count. Owner's reading, 2026-12-21: 185% of the poverty line is the reduced-price lunch line and 135% is the free-lunch line, so they are the same group. The site no longer calls this a difference.
6. **Grades and enrollment.** AIR's cost model used enrollment. The site applies the weights to AOE long-term counts. This is our reading.
7. **Scale counts.** School scale = the sum over a district's schools of the lesser of 50 and the school's fall enrollment. SU/SD scale = 150 x the district's count / its supervisory union's count. Both are our reading of Exhibit 11 (the example's 40 = 150 x 400 / 1,500); to confirm with AIR.
8. **Special education and CTE counts are typed by the reader.** Vermont does not collect special education severity data by district, and CTE counts by tier are not published by district. Until typed, the figure is an "at least" figure and the page says which inputs are left out.

## Questions for AIR (for you to send, if you choose)

- Which special education weights does the formula use for the low and medium tiers: Exhibit 3's or Exhibit 11's?
- Do the 18 districts that run no school get 0 on the school scale weight?
- How are gores and interstate members counted in the supervisory union total?
