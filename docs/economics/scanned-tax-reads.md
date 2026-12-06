# Scanned Tax Department reports: what was read, and how

FY2007, FY2008, FY2009 and FY2014 Tax Department annual reports are page scans with no text layer
(Plan Task 6, "Tax Department over AOE"). Their town tables were read from page images. The
importer is `npm run tax-history:import`; its input for these years is
`intake/tax-rates-history/fy<YYYY>/read-by-eye.yaml`; its output is `warehouse/tax-rates-history/fy<YYYY>.yaml`.
Tests: `tools/src/tax-rates/history-scanned.test.ts`.

## Two kinds of row (`read_method` in the warehouse)

| `read_method` | Who | Rule |
|---|---|---|
| `hand_read_twice` (also `read_by_eye: true`) | the 19 approved case and comparison towns | Cropped row image read twice from two separately cut images (deskewed; one from the despeckled page, one from the raw page; different town groupings). Kept only where both reads agree on every digit **and** the report's own arithmetic holds. |
| `ocr_machine_verified` | other towns | Two tesseract runs with different preprocessing give identical values in every field, and the same arithmetic holds. No person read these. |

Every other town is absent from `towns` and listed under `not_published` (`field: tax_rates`, `scope: towns`).
Nothing is filled from AOE.

The arithmetic (`checkRow` in `history-parse.ts`, plus the effective-rate check):
taxes / rate summed over homestead and nonresidential = education grand list (within 0.5%);
grand list / CLA = equalized grand list; billed rate x CLA = the Department's printed effective rate (within 0.0005).

The two raw reads of the 19 towns are in `docs/economics/scanned-tax-reads/fy<YYYY>-read1.txt` and `-read2.txt`;
the tests re-check that they agree, pass the arithmetic, and equal the warehouse.

## Statewide base rates (read from the report pages)

| FY | Homestead / nonresidential | Where | Sentence |
|---|---|---|---|
| 2007 | 0.95 / 1.44 | PDF p109 | "For the tax year 2006, the base education rate of $0.95 ... $1.44" |
| 2008 | 0.87 / 1.36 | PDF p111 | "For the tax year 2007, ... $0.87 ... $1.36" |
| 2009 | 0.87 / 1.36 | PDF p112 | "For the tax year 2008, ... $0.87 ... $1.36" |
| 2014 | 0.94 / 1.44 | PDF p75 | "The FY14 base rates were $0.94 and $1.44" |

All four match the OCR text. The FY2014 page also carries a table (FY07 0.95/1.44, FY08 0.87/1.36, FY09 0.87/1.36,
FY10 0.86/1.35), which agrees. A report's number is the year after its title: the "2006 Taxes and Tax Rates" page is FY2007.

## Coverage of the 19 towns

`H` = hand read twice, reads agree, arithmetic holds. `gap` = read, then rejected. No town-year is a plain unread gap.
Where an OCR row also existed for a hand-read town (30 town-years), it equalled the hand read in every checked field.

| Town (county) | FY2007 | FY2008 | FY2009 | FY2014 |
|---|---|---|---|---|
| Plymouth (Windsor) | H | H | H | H |
| Morgan (Orleans) | H | H | H | H |
| Granville (Addison) | H | H | H | H |
| Hancock (Addison) | H | H | H | H |
| Grafton (Windham) | H | H | H | H |
| Windham (Windham) | H | H | H | H |
| Cavendish (Windsor) | H | H | H | H |
| Ludlow (Windsor) | H | H | H | H (note) |
| Rochester (Windsor) | H | H | H | H |
| Sutton (Caledonia) | H | H | H | H |
| Walden (Caledonia) | H | H | H | **gap** |
| Irasburg (Orleans) | H | H | H | H |
| Waterville (Lamoille) | H | H | H | H |
| Franklin (Franklin) | H | H | H | H |
| Tinmouth (Rutland) | H | H | H | H |
| Whiting (Addison) | H | H | H | H |
| Stockbridge (Windsor) | H | H | H | H |
| Middletown Springs (Rutland) | H | H | H | H |
| Bethel (Windsor) | H | H | H | H |

75 of 76 town-years accepted. No disagreement between the two reads in any field of any row.

## The two rows with something to say

- **Walden FY2014 (gap).** Homestead taxes 502,734 / 1.5503 + nonresidential taxes 706,686 / 1.7049 = about 738,800,
  but the printed education grand list is 866,203 (14.7% short; Walden is not starred as a TIF town). Digits confirmed three
  times, the last at native resolution. Rates, CLA and equalized list agree with each other, but with one figure in the row
  unexplained no value is accepted. The AOE FY2014 workbook prints "NO BUDGET" for Walden's district, which may explain a
  provisional row (not confirmed). The row is listed in `not_published` with this reason.
- **Ludlow FY2014 (accepted, note on the row).** Printed effective homestead rate 1.642 is 0.0007 above billed 1.6592 x CLA 0.9892 = 1.6413.
  Ludlow's FY2012 and FY2013 text-layer rows have the same 0.0006-0.0007 gap, so it is the Department's own rounding. The billed
  rate is pinned exactly by taxes / rates = grand list.

## Year-over-year check (jumps over 25%, 19 towns, FY2007-FY2020)

Every jump with a hand-read year at an end had both reads agree and the arithmetic hold, so none is a misread:
Plymouth FY2013 to FY2014 (+28% billed and effective homestead); Morgan FY2008 to FY2009 (billed -48%, but CLA 46.5% to 101.6%, effective +13%);
Granville FY2008 to FY2009 effective +31%; Hancock FY2008 to FY2009 equalized list +31%; Tinmouth FY2007 to FY2008 +27%;
Bethel FY2007 to FY2008 billed -39% (CLA 64% to 104%, effective flat); Windham FY2013 to FY2014 effective +26%;
Sutton FY2013 to FY2014 effective -39% (the printed CLA falls from 162.08% to 121.17%; equalized list 616,350 to 829,420, +35%, near FY2012's 796,880) and FY2014 to FY2015 +31% (CLA 112.5%).
Jumps with a scanned year at one end (Plymouth FY2009 to FY2010 billed -28%, but CLA 73.13% to 95.74% and effective only -6%; Hancock FY2009 to FY2010 effective +43%, from 0.9891 read twice to 1.417 printed in FY2010; Sutton FY2009 to FY2010 billed -42%; Tinmouth FY2009 to FY2010 billed -48%) have a double-read, arithmetic-checked scanned side. The text-layer side is the printed text and was not re-read. Jumps with text-layer years at both ends (Plymouth FY2011 to FY2012 and FY2012 to FY2013, Granville FY2010 to FY2011 and FY2017 to FY2018, Rochester FY2012 to FY2013, Hancock FY2012 to FY2013) are outside this task, except Plymouth FY2012 and FY2013, re-read below.

### Plymouth

- **FY2009:** effective homestead 1.2161 (billed 1.6629, CLA 73.13%); FY2008 1.1826, FY2010 1.1451. Neighbours in FY2009: Stockbridge 1.1201,
  Rochester 1.2215, Ludlow 1.2494, Barnard 1.3640, Bethel 1.4076, Cavendish 1.4328. Inside the range; no jump.
- **FY2013:** 1.0874 effective (billed 1.0608, CLA 102.50%), from the text layer. The PDF page image was re-read for FY2012 and FY2013
  and matches the text layer. FY2013 is -27% on FY2012 (1.4812) and +28% to FY2014 (1.3954). The odd year is FY2012: Plymouth's printed CLA there is
  118.74%, against 100.33% (FY2011) and 102.50% (FY2013), and its FY2012 equalized list dips to 2,544,340 before returning to 2,748,860.
  FY2013's 1.0874 is close to FY2011's 0.998 and to what the CLA predicts. Plymouth FY2012 deserves a note on the chart (a one-year CLA swing in the
  Department's own table), not a re-read.

## Spending per equalized pupil for the 19 towns (AOE only)

AOE workbooks exist for FY2007-FY2010, FY2012-FY2018 and (partly, as a cohort file by district) FY2019. None was found for FY2011 or FY2020
(`docs/economics/sources-reachability.md`). A JFO map of FY11 spending exists
(ljfo.vermont.gov `Education-Spending-Per-Equalized-Pupil-SU.pdf`) but it is a map, not a table; it was not used.

- **Have FY2007-FY2010 and FY2012-FY2018 (11 years):** Plymouth, Granville, Hancock, Cavendish, Ludlow, Rochester, Sutton, Stockbridge, Middletown Springs, Bethel.
- **Plus FY2019 (12 years):** Morgan, Grafton, Windham, Irasburg, Franklin (they have a town-district row in the FY19 cohort file).
- **Fewer:** Walden 10 (FY2014 prints NO BUDGET; no FY2019), Waterville 10 (none FY2018, FY2019), Tinmouth 9 and Whiting 9 (none FY2017-FY2019: their pupils sit in a union district).
- **No year for any of the 19:** FY2011, FY2020.
- Plymouth has no FY2019 row (its pupils are in Windsor Central MUSD); this is already in the FY2019 file's `not_published`.

## How the scanned years were read (lessons)

- Pages are skewed 0.2-0.9 degrees. Row crops from an unrotated page slice a neighbouring line through the numbers. Deskew each page first (pick the
  rotation that maximises the row-projection variance), then locate rows by tesseract word position and crop with a 14 px margin above and 18 px below.
- The image viewer downscales anything wider than about 1,500 px by half, which blurs digits. Cut each image to 1,500 px or less (scale the 2,330 px
  row to 0.62-0.64) and keep 5 towns per image; the arithmetic then catches the occasional misread.
- Rutland's rate table runs onto a second page that has a title but no "Town Name" header, so a header-based row finder misses Tinmouth there (FY2014 p87).
  Default the header position when no header is found. Tesseract also reads names as "Morgari" or "Irasburg" as "lrasburg": allow an edit distance of 2 on names of 5+ letters.
- A town name can appear more than once on a county page (a village or fire district beside the town); match on the county page and read the name on the row you cut.
- A row can pass the grand-list and effective-rate checks and still fail taxes / rates = grand list (Walden FY2014). Treat that as a gap, not a typo to fix.
- OCR and hand-read scripts are in `/workspace/scratch/econ-hist/scripts/` (not committed): `ocr_tables.py` (page layout), `deskew_all.py`, `hand_crop.py`,
  `chk.py` (arithmetic), `cmp.py` (compare two reads), `build_rbe.py` (writes `read-by-eye.yaml`).
