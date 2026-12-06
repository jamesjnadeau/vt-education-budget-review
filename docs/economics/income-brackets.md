# Household income brackets (2000 SF3 P052, ACS B19001)

Why: a combined case (Granville-Hancock) has no median to sum. The brackets sum across towns; the
median is interpolated from the sums (`tools/src/census/income-median.ts`,
`combinedMedianFromBrackets`; `sumMargins` for the margin of a sum). Spec: "Added after approval".

Import: `npm run econ:census -- --brackets` (also part of the no-flag run); rebuild without the
network with `--from-intake`. Output `warehouse/census/income-brackets-town.yaml`, schema
`schemas/econ-income-brackets-1.0.schema.json`, raw responses under `intake/census/econ-brackets-*/`.

## Variables and bounds

2000 SF3: `P052001` total households, `P052002`–`P052017` the 16 brackets ("Household income in 1999").
ACS 5-year: `B19001_001` total, `B19001_002`–`017` the 16 brackets, `E` and `M` columns, every vintage
2009–2024 (2025 is HTTP 404).

| # | Label | lower | upper (continuous) |
|---|---|---|---|
| 1 | Less than $10,000 | 0 | 10,000 |
| 2 | $10,000 to $14,999 | 10,000 | 15,000 |
| 3 | $15,000 to $19,999 | 15,000 | 20,000 |
| 4 | $20,000 to $24,999 | 20,000 | 25,000 |
| 5 | $25,000 to $29,999 | 25,000 | 30,000 |
| 6 | $30,000 to $34,999 | 30,000 | 35,000 |
| 7 | $35,000 to $39,999 | 35,000 | 40,000 |
| 8 | $40,000 to $44,999 | 40,000 | 45,000 |
| 9 | $45,000 to $49,999 | 45,000 | 50,000 |
| 10 | $50,000 to $59,999 | 50,000 | 60,000 |
| 11 | $60,000 to $74,999 | 60,000 | 75,000 |
| 12 | $75,000 to $99,999 | 75,000 | 100,000 |
| 13 | $100,000 to $124,999 | 100,000 | 125,000 |
| 14 | $125,000 to $149,999 | 125,000 | 150,000 |
| 15 | $150,000 to $199,999 | 150,000 | 200,000 |
| 16 | $200,000 or more | 200,000 | open (none) |

**The bounds did not change.** The `variables.json` labels of `B19001_002E`–`017E` were compared
for all 16 vintages (2009–2024) and against 2000 SF3 `P052002`–`017`: the same 16 brackets in
every one. Only the label punctuation changes (a colon after "Total" from vintage 2019).

**The dollars do change.** 2000 SF3 is in 1999 dollars. Each ACS vintage is "in <vintage year>
inflation-adjusted dollars" (the last year of its 5-year window). A $200,000+ household in 2000 is
not the same income as in 2024, and the warehouse does not adjust. Combine brackets only within
one period; a combined series across vintages is a series of separate medians.

## Result of the import (2026-12-05)

- 255 towns joined; Warren's gore is unjoined in every period, as in the other Census imports.
- B19001 has no sentinel values in any vintage (0 blank estimates, 0 null margins in 69,122 cells).
  The importer still handles them (tested).
- Each row's 16 brackets add up to its total (checked per row; the importer refuses one that does not).
- 68 town-vintages have no households (gores, grants, Averill): no median, `null`. No town-vintage
  has its median in the open $200,000+ bracket.

## How close is the interpolated median to the published one?

Linear interpolation assumes households spread evenly inside a bracket. Measured on the imported
data against `P053001` (2000) and `B19013_001E` (ACS), towns with a published median:

| Set | Towns | Median error | 90th pct | Worst |
|---|---|---|---|---|
| 2000, all | 250 | 0.50% | 2.2% | Whiting 6.2% (153 households) |
| ACS, all vintages | 3,953 | 1.28% | 4.6% | Buels gore 2010 20% (6 households) |
| ACS, 1,000+ households | 1,168 | 1.05% | 3.8% | Georgia 2022 10.3% (published 97,232, interpolated 87,194) |
| ACS, 3,000+ households | 272 | 0.75% | 2.8% | Barre town 2022 6.5% |

- Plymouth 2000: published 43,438, interpolated 42,656 (−1.8%).
- The six-town spot check in `income-median.test.ts` (Burlington, Colchester, Brattleboro,
  Montpelier 2024; Rutland city, Middlebury 2012): worst case Montpelier 2024, 2.6%.
- Where a case is one town, use the published median. The interpolation is for combined cases.
  Even then the error is largest for the wide $75,000–$99,999 bracket.

Granville-Hancock combined (interpolated from summed brackets): 2000 $32,794; 2012 $48,158;
2019 $57,391; 2024 $71,061. Each lies between the two towns' own interpolated medians. The margin
on the combined household count (`sumMargins`) is about ±38 to ±105 households on 200 to 400, so a
combined median is a rough figure and the page should say so. The margin of the median itself is
not given by the brackets; it is not computed here.
