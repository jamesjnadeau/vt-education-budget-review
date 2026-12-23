# Excess-spending and threshold evidence (draft letters, PR #178)

State documents the draft letters in `docs/letters/` cite for excess spending, the
excess-spending threshold and Norwich. All were fetched with `npm run vt:fetch` on
2026-12-23 and are kept under the names they were released with. URLs, hashes and
sizes are in `provenance.yaml`. Each `.txt` is `pdftotext -layout` output of the PDF
beside it. 2017 Act 49 is in `intake/vt-legislature/2017-acts/`.

## FY2026 final cash flow reports (Agency of Education)

Read "Calculation of Homestead Tax Rate", lines 1–4 (PDF page 5; Jay page 3). Some
captions on the form still say "Suspended FY2025"; the data rows are FY2026.

| File | Spending per LTW pupil (line 1) | Net offsets per LTW pupil for excess spending (line 2) | Over threshold (line 3) | Used for the rate (line 4) |
|---|---|---|---|---|
| `Norwich  FY2026 Final Cash Flow Rpt.pdf` | 18,294.97 | 511.63 | – | 18,294.97 |
| `Hartford  FY2026 Final Cash Flow Rpt.pdf` | 16,035.34 | 1,398.03 | – | 16,035.34 |
| `Woodstock  FY2026 Final Cash Flow Rpt.pdf` (Mountain Views union column) | 17,352.06 | 686.57 | 739.49 | 18,091.55 |
| `Canaan  FY2026 Final Cash Flow Rpt.pdf` | 16,962.32 | 258.09 | 778.23 | 17,740.55 |
| `Hartland  FY2026 Final Cash Flow Rpt.pdf` | 17,507.96 | – | 1,581.96 | 19,089.92 |
| `Jay  FY2026 Final Cash Flow Rpt.pdf` (local district column) | 17,123.47 | – | 1,197.47 | 18,320.94 |

The FY2026 threshold is $15,926. Norwich after its offset: 18,294.97 − 511.63 −
15,926 = $1,857.34 per pupil still over, yet line 3 is blank. Jay's page also says
how a town in more than one district gets its rate: "A rate is calculated for each
budget and pro-rated, based on the number of LTW pupils that belong to each
district", and line 7 gives the shares (59.29%, 27.06%, 13.65%).

Every figure in the table was read from the PDFs' text (line 4 = line 1 + line 3 on
each form). The forms' line 5 divides by "9,893", the FY2025 yield, in its caption
only; the percentages printed are on the FY2026 yield, $8,596.

## Interstate districts and Norwich

- `W~Ted Gates~Agency of Education Testimony on the Yield Bill~4-30-2026.pdf`
  (AOE to House Ways and Means), page 3: "The Agency defers to lesislative counsel
  for a legal interpretation of this, but we can confirm that historically the Agency
  has not applied excess spending to the interstate districts." Page 2 says the only
  current exemption is principal and interest on bonds approved before July 1, 2024.
- `H.949-Excess-Spending-Threshold-Analysis-for-Committee-of-Conference-as-of-5.18.26.pdf`
  (JFO draft, preliminary FY2027 data), PDF page 5: Norwich, $15,935,268 estimated
  spending, $0 exclusions, 835 LTWADM, $19,086 per LTWADM, excess "exempt".
  Rivendell Interstate is also marked exempt.
- `edu-fy27-cohort-spending-by-school-type.xlsx` (AOE), sheet `SpendData FY27rpt`,
  row 59 (Norwich, T145): 834.92 LTW ADM, $19,085.98 per LTW ADM, equalized rate
  1.8682.

## The threshold

- `edu-buisness-manager-training-2024.pdf` (AOE and Tax webinar, December 12, 2024),
  slide 17: FY2025 statewide average 13,168 × 102.5% inflation = 13,497 (rounded) ×
  118% = 15,926 (rounded). (The "buisness" spelling is the Agency's.)
- `W~Julia Richter~Excess Spending Adjustment~5-13-2026.pdf` (JFO), slide 6: FY2025
  average $13,168; FY2027 average increased by inflation $13,958. 13,958 × 118% =
  16,470.44, so $16,470. Slide 16: the pre-July-2024 bond exemption "only adjusts the
  amount over the threshold".

## What these do not settle

None of these is a statute or a legal opinion. The testimony describes a practice and
defers on the law; the JFO tables are drafts. What the $511.63, $1,398.03, $686.57 and
$258.09 offsets are made of is not stated in any of them.
