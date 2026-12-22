# Federal files for the Foundation Formula gaps

Vermont-only rows from three federal data sets, pulled on 2026-12-21 to stand in for
AOE files we do not have (the counts AIR's formula report says it got from AOE). **Read
"What these cannot do" before using any of it.** Nothing here is wired into the engine,
the warehouse or the site. Parsers, schemas and a warehouse record are a separate step
(the import chain in the `vt-warehouse-source-import` skill); none of it is written yet.

Each CSV is the national file with the other states' rows removed. Header, column order
and every kept value are as the federal file has them. `extract_vermont.py` redoes the cut
(re-running it reproduces these files byte for byte); `crosscheck.py` prints every number in
the Findings section below. `extract_vermont.py` reads the download folder; `crosscheck.py` reads only files in the repo.

## What is here

| Folder | Source | Level | Year | Files |
|---|---|---|---|---|
| `ccd-2024-25/` | NCES Common Core of Data, final 1a (as of 2025-07-30) | school, LEA | 2024-25 | school directory, school lunch, school teacher FTE, LEA directory, LEA staff FTE by category |
| `crdc-2023-24/` | Office for Civil Rights, Civil Rights Data Collection, public-use (released Aug 2026) | school, LEA | 2023-24 | Enrollment (EL and IDEA counts), School Support (staff FTE), School Characteristics, LEA Characteristics |
| `idea-618-lea/` | OSEP, IDEA Part B child count by disability category, LEA level | LEA | 2023-24, 2024-25 | one file per year |
| `idea-618-state/` | OSEP, IDEA Part B child count and educational environments, state level | state | 2024-25 | one file; not suppressed |

LEA = local education agency (a school district or supervisory union that reports on its own).
IDEA = the federal special education law. Addresses, byte counts and hashes of both the cut
files and the national files they came from are in each folder's `provenance.yaml`.

## Which AIR input each one can fill

AIR's inputs are listed in the Technical Appendix, Exhibit A-1 of the December 2026 report.

| AIR input | Does this help? | Where | What is still missing |
|---|---|---|---|
| School enrollment and grade shares | Not needed: `intake/aoe-enrollment` already has AOE's school counts by grade. CCD only confirms them. | | |
| English learner counts, by school | Partly | `crdc-2023-24/SCH_Enrollment_VT.csv` (`TOT_ELENR_*`) | 132 of 295 schools carry `-9` (not reported) in both the male and the female EL cell, so a school with no EL students and a school that hid its count look the same. The repo's `aoe-adm-subgroups` already has EL by town and supervisory union, for 2024 to 2026. |
| Free or reduced-price lunch, by school | Partly | `ccd-2024-25/ccd_sch_033_*` | One total per school (free and reduced are not split). Direct certification is `Not reported` for all 288 schools. The repo already has the AOE count by town. |
| Special education counts by AIR weight group (low, medium, high, very high) | **Yes, by LEA and for the state, with a limit** | `idea-618-state/` (exact statewide); `idea-618-lea/` (by district) | AIR's groups are sets of disability types (Vol. IV Exhibit 12, p. 37), and IDEA reports by those same types. At LEA level 464 of 1,690 school-age category cells (27%) are hidden in 2024-25, 500 (30%) in 2023-24, so district group counts are lower bounds. Not by school. Dec. 1 child count, not AOE's March 2026 file. |
| Special education counts by Act 73 category (A, B, C) | Same limit | same | Act 73's A, B and C are also sets of disability types (Exhibit 12's last column). The report's Exhibit A-1 says "cost category" for the A and B-and-C counts; I did not check how AOE assigns a student to a category. |
| Special education share of enrollment, by school | Cross-check only | `crdc-2023-24/SCH_Enrollment_VT.csv` (`TOT_IDEAENR_*`) | One total per school, no cost category. |
| CTE counts by sending school, center and program | **No** | | No federal file at that grain that I found. None of the school-level files in the CRDC 2023-24 zip is about CTE (I read the zip's member list); Perkins data is state-level (from a search, not a file I opened). |
| School latitude and longitude | Not needed | | Already in `registry/entities/school.json`. |
| Staff by type, per school and LEA | **Yes, and AOE's own file is public** | `intake/aoe-staff-fte/fy2026/` (AOE, FY2020 to FY2026, with salary and benefits); federal copies here only as a cross-check | See "Staff". |
| Expenditures per student | Not needed | | `warehouse/aoe-edspend` has AOE's own. |

## Findings (from `crosscheck.py`, run on 2026-12-21)

- **The school lists line up.** CCD 2024-25 lists 306 Vermont schools, 304 open. The AOE
  dashboard's fall count for file year 2025 has 287 schools and 285 for 2026. The CCD
  `ST_SCHID` ends in the AOE school id (`VT-U146-PS106` -> `PS106`). Every one of the 287
  AOE ids matches a CCD school; 17 open CCD schools have no AOE row that year. CRDC joins to
  CCD by `COMBOKEY` = `NCESSCH`: 292 of 295 match (the three that do not are HORIZON, ONTOP SCHOOL and EARLY EDUCATION PROGRAM (EEP)). So one chain, CRDC -> CCD -> AOE id -> registry, covers
  almost every school. AIR's 2025 sample has 284 schools.
- **Enrollment totals agree.** CCD 2024-25 education-unit totals sum to 77,756; AOE's fall
  count (file year 2025, 287 schools) sums to 77,408, 0.4% lower. CRDC 2023-24 sums to 72,803
  (a different year and count date; not comparable to the other two).
- **The IDEA state file reproduces AIR's special education groups.** Vermont, 2024-25, ages
  5 to 21: 14,894 students. Grouping the 13 disability types the way Vol. IV Exhibit 12
  (p. 37) does gives low 58.0%, medium 11.9%, high 28.9%, very high 1.2%. AIR's Exhibit 13
  (p. 38) says 57.9, 12.0, 28.9 and 1.2. Two type names differ between the sources, and I
  matched them by meaning: AIR "Developmental Disability" = IDEA "Developmental delay";
  AIR "Deaf Hard of Hearing" = IDEA "Hearing impairment" (Deaf-blindness is its own type in
  both). The LEA files cover the same students but hide small cells, so their visible
  cells give 59.4, 11.8, 28.2 and 0.6 for 2024-25 (lower bounds, not estimates).
- **Special education share matches AIR.** CRDC 2023-24: 13,278 IDEA students of 72,803, or
  18.2%. AIR's Exhibit A-3 (2025) has category A 9.77% plus categories B and C 8.50% =
  18.3%. IDEA LEA files: 16,146 children aged 3-21 in 2023-24 (four LEA totals hidden) and
  16,354 in 2024-25 (none hidden).
- **English learners are 2.4%** of CRDC enrollment (1,760 of 72,803, with hidden cells left
  out). AIR's 2025 school-weighted mean is 3.28%. Different year and weighting; not a
  match to chase.
- **CCD staff is AOE's FTE report.** AOE FY2025 teachers (7,881.7) and guidance counselors
  (472.0) equal CCD 2024-25 LEA teachers and counselors exactly. Use the AOE file; keep
  the CCD copy only as a check. (`crosscheck.py` prints both; it needs `openpyxl` for this part.)
- **Teacher FTE does not agree between CCD school rows and CRDC.** Across the 290 schools with a value in
  both, CCD 2024-25 sums to 6,971 and CRDC 2023-24 to 8,613. The per-school ratio runs
  from 0.29 to 3.8 (median 1.26). They count different things (CRDC counts teachers
  preschool to grade 12 and certified or not; CCD counts what the state reports for its
  universe file) and different years. Do not mix them in one column.

## Staff

AOE posts its own staffing file, and it is better than any federal copy:
`intake/aoe-staff-fte/fy2026/edu-teacher-and-staff-fte-report-fy2020-fy2026.xlsx`
(AOE "Teacher and Staff FTE Report FY2020-FY2026", dated June 12, 2026; fetched with
`vt:fetch` from the document page's file name). AIR's Vol. I (p. 3) says AOE posts its staffing
data publicly, and this is that page's current file. `DATA1` has one row per school year,
school, staff category and function, with FTE, salary and benefits: 44,531 rows, 2020 to 2026
(FY2026 has 363 organizations in 56 supervisory unions or districts and about 60 staff
categories, including SPED Ungraded Teachers, Intensive Special Needs Teacher, Career and
Technical Education Teacher and Special Education Directors). This closes the staff gap and
adds one thing the federal files lack: **pay**. AIR priced special education and CTE staff
from average pay (Vol. I p. 4: "average compensation inclusive of salaries and benefits by
staff type"). It also gives CTE teacher FTE by school or center (FY2026: 260.8, FY2025:
267.6), though not CTE student counts.

The federal staff files agree with it to the decimal. CCD 2024-25 LEA staff FTE (`ccd_lea_059`,
major categories, 188 LEAs): teachers 7,881.7 and guidance counselors 472.0. AOE FY2025
(school year 2024-25), summed over `DATA1`: teachers (subclass "Teacher") 7,881.7 and guidance
counselors 472.0. The same numbers, so CCD's LEA staff file is AOE's own report passed
through. The other CCD categories (school staff 7,271.9; LEA staff 1,417.9; other staff
2,004.4; all staff 19,047.9) were not matched line by line. CRDC 2023-24 school FTE (295
schools) counts differently: teachers 8,637.9 (certified 8,293.7), counselors 470.6, nurses
285.8, psychologists 78.8, social workers 74.0.

## What these cannot do

- **Special education by school.** The IDEA files stop at the LEA. AIR's model ran at school
  level, and the 2025 weights were fit on AOE's March 2026 counts. A district-level
  calculator can use the LEA file with its limits; a school-level one cannot.
- **Hidden cells in the LEA file.** About 27% of category cells are hidden, mostly in the
  rarer types, so very-high-cost counts by district are mostly unknown. Each LEA row also
  has a visible total, so a hidden group has a range (total minus the visible cells), which
  nothing here computes yet.
- **CTE student counts.** Nothing federal at school or district grain. Only AOE has it. (AOE's
  staff file above does give CTE teacher FTE by school or center.)
- **Hidden cells.** IDEA `-8` is a small cell; `-9` is flagged for quality. CRDC `-9` and
  other negatives are not reported. None of them is zero. The repo's rule is to keep a hidden
  value hidden (see `registry/compare-suppression.yaml`).
- **Years differ.** CCD 2024-25, CRDC 2023-24, IDEA 2023-24 and 2024-25. AIR's base year is
  2025 for most inputs. Never add a count from one year to a count from another.
- **Not the source of record.** These files restate what Vermont reported to the federal
  government. For anything the site publishes as the State's figure, the AOE file wins. The
  draft letter in the sibling PR asks AOE for the files it sent AIR.

## What I did not check

- I did not recompute a figure the publishers print (for example NCES's own Vermont
  enrollment table). The agreement checks above are between files, not against a publisher's
  total.
- I read the NCES permission-to-reuse statement (information on `ies.ed.gov` and `nces.ed.gov`
  is public domain unless stated). I did not read the reuse terms for the CRDC site
  (`civilrightsdata.ed.gov` loads its download page with script) or for `data.ed.gov`.
- I did not open the CRDC files beyond the four kept here, and did not check the 2021-22
  CRDC file at all.
- I did not pull the EDFacts English learner file (FS141): its school-level release is not
  among the public files I found. The CCD LEA files I pulled (directory, membership, staff) carry no EL or IDEA counts.
- I did not look for Perkins school-level files beyond a search.

## Where the IDEA files went next

The two IDEA LEA files and the 2024-25 state file are imported into `warehouse/ed-idea-618/`
(`npm run idea618:import`), and `model/src/special-ed-groups.ts` sorts the 13 disability types
into AIR's four cost groups and turns each agency's hidden cells into a range. The AOE staff
file is in `warehouse/aoe-staff-fte/`, and `model/src/staff-pay.ts` averages its pay by
category. Neither is read by the formula engine yet. These CSVs are unchanged.
