# Secretary of State business registry: what the files hold (profiled 2026-12-05)

Task 8 of the economics plan. Every number below was counted from the eleven workbooks in
`/workspace/scratch/sos-download/` (Weekly Full Data Downloads created **2026-11-29**, retrieved 2026-12-05 from
`https://bizfilings.vermont.gov/bulk-download`; sha256 in `intake/business/sos/2026-11-29/provenance.yaml`).
The profile was written before the importer, and the importer's rules follow from it.

## 1. Shape of the workbooks

- Every workbook has **two sheets**: `Business Details` (one row per registration) and `Principal List`
  (people). Only `Business Details` is read; the importer never opens `Principal List`.
  (`readXlsxRows` now takes `{ sheet }` for this.)
- Dates are ISO strings (`2012-12-05`), not Excel serials. Blank cells are empty strings.
- **File names do not match contents.** `LimitedLiabilityPartnership.xlsx` holds *Domestic and Foreign Limited
  Partnership* rows (`BusinessType`), and `Partnerships.xlsx` holds *Domestic and Foreign Partnership* rows. So
  domestic versus foreign is decided by `BusinessType` starting with `Foreign`, never by the file name.
- Records (Business Details rows): Assumed Name 181,130; Domestic LLC 121,015; Domestic Business Corporation 54,172;
  Foreign Business Corporation 40,561; Foreign LLC 23,603; Domestic Nonprofit 20,572; Foreign Nonprofit 2,451;
  Partnerships 2,250; Limited Partnership 1,749; Domestic Mutual Benefit 65; Foreign Mutual Benefit 1.
- Vermont principal office (`PrincipalOfficeState == 'VT'`): LLC 112,713; Corporation 47,764; Nonprofit 18,101;
  Partnership 1,751 (domestic 1,726); Limited Partnership 1,055 (domestic 997); Mutual Benefit 62; Assumed Name 171,157.

## 2. Status values (exact strings present)

Domestic entity files: `Active - In Good Standing`, `Active - NOT In Good Standing`, `Active - Hold`,
`Active - Registered` (partnerships, assumed names), `Active - Expiration Pending`, and the inactive set
`Inactive - Administratively Terminated`, `Inactive - Administratively Dissolved`, `Inactive - Administratively Revoked`
(foreign LLC, limited partnership), `Inactive - Dissolved`, `Inactive - Judicially Terminated`, `Inactive - Expired`,
`Inactive - Cessated`, `Inactive - Merged`, `Inactive - Converted`, `Inactive - Domesticated`,
`Inactive - Redomisticated` (sic), `Inactive - Non-Sufficient Funds`, `Inactive - Withdrawn`, plain `Inactive`,
and bare `Dissolved`, `Terminated`, `Cancelled`, `Revoked`, `Cessated`, `Withdrawn`; one `Pending Withdrawal`.

Administrative means the status **starts with `Inactive - Administratively`** (Terminated, Dissolved, Revoked). In the
domestic entity files that is 28,245 LLCs, 25,941 corporations and 9,526 nonprofits (7,331 + 2,195). Bare `Revoked`
(about 90 records) is *not* counted as administrative: the file does not say who revoked it.

## 3. Which date field says "this ended"

`TerminationDate`, `TermDate`, `DissolvedDate` and `ExpirationDate` do **not** all mean "ended". Evidence:

- **`TermDate` is the stated lifetime, not an end.** Entities formed in 2012 carry `TermDate` 2062-12-05; 231 LLCs carry
  2099-05-05; values run from year 0001 to 9999. It is populated for `Active - In Good Standing` entities. It is never
  used as an end date. (The plan listed it among the termination fields; the data say otherwise.)
- **`TerminationDate` is populated for ACTIVE entities.** 11,286 `Active - In Good Standing` LLCs and 24,089
  `Active - NOT In Good Standing` LLCs have one, always in the past (never after 2026-11-29). It reads as the date a
  delinquent annual report put the entity on the path to administrative termination (for example `2024-04-01` with a last
  annual report of `2022-12-31`), not the date the entity stopped. So **a date on an active record is never counted as an
  end.** Only records whose status is an inactive one are ended.
- For `Inactive - Administratively ...` records the date is `TerminationDate` (fall back to `DissolvedDate`). For every
  other inactive status (`Dissolved`, `Terminated`, `Cancelled`, `Inactive - Dissolved`, ...) it is `DissolvedDate` (fall
  back to `TerminationDate`, then `ExpirationDate` where the file has that column). When both are present they differ in
  about half the cases (LLC: 2,329 records with both, 1,132 with termination year before dissolved year), which is why
  the choice follows the status.
- **Partnerships and Assumed Names** carry `ExpirationDate` on every record: the end of a registration term, not a
  closing. For `Inactive - Expired` it is the end date. For `Inactive - Cessated` the owner stopped earlier: 774 assumed
  names carry a `DissolvedDate`, which is used first (the brief said ExpirationDate; using it would date a cessation up to
  ten years late).
- A date is unusable if its year is before 1900 or it falls after the file's creation date (2026-11-29). 809 inactive assumed
  names have an `ExpirationDate` in the future (they stopped early, undated); a handful of LLCs have formation dates of
  2027 to 2995. Unusable dates are counted, not placed.
- **Merged / Converted / Domesticated / Redomisticated** are not counted as endings: the business carried on under another
  registration. They are counted separately (`continued_elsewhere`).

### Records that ended with no date at all

| File | Inactive, VT office | No usable end date | Main reason |
|---|---:|---:|---|
| Domestic LLC | 40,879 | 6,590 | 6,240 `Inactive - Administratively Terminated` |
| Domestic Business Corporation | 36,686 | 16,133 | 15,853 `Inactive - Administratively Terminated` |
| Domestic Nonprofit | 9,952 | 2,605 | 2,540 `Inactive - Administratively Terminated` |
| Partnerships | 1,008 | 619 | `Inactive - Expired` with no date (a few have `ExpirationDate`: see rule) |

Those undated administrative terminations are all old. Grouped by last annual report year, the corporations stop at **2006**,
the LLCs at **2008** and the nonprofits at **2007**; the dated ones begin in 2008 (corporations) and 2010 (LLCs,
nonprofits). The registry evidently only began stamping administrative termination dates around 2008-2010. **Before that
the administrative terminations exist as statuses but not as dates, so an "ended" count for 2007 or earlier misses most of
the closings.**

## 4. How far back is it trustworthy?

### Formations (`DateOfIncorporation`)

- **Survivor bias is not visible.** Terminated entities are kept (corporation end dates go back to 1961, assumed names to
  1979), and the undated old terminated entities still carry a formation date. So a formation count for a past year
  includes entities that later closed.
- **The registry started or restarted the series in a few places, visible as a sharp rise:**
  - **LLC: 0 to 2 per year until 1995, 140 in 1996, 405 in 1997**, then a smooth climb. Nothing before 1996 is a real
    count (the 1990-1995 entries are old records with odd dates).
  - **Partnerships: nothing before 1999** (82 in 1999). Limited partnerships: 17 in 1996 (2 earlier).
  - **Mutual benefit enterprises: 2014** onward (the legal form is new).
  - **Assumed names: 13, 14 and 24 in 1975-1977, 1,126 in 1978, 2,122 in 1979**: the series starts in 1978 (a partial year).
  - Corporations and nonprofits are steady back through the 1980s (1,690 and 248 in 1985).
- **Spikes on single days** (corporations 110 on 1987-05-01; assumed names 102 on 2017-06-07; LLCs 116 on 2026-06-30)
  look like batch entry; they do not change a year by more than a few percent.
- **2026 is a partial year** (file dated 2026-11-29): not shown.
- **Addresses missing from December 2024.** Assumed names made from December 2024 carry no address at all: 84 of 169
  Vermont-state records in 2024-12, 278 of 280 in 2025-01, 2,658 of 2,661 in 2025 and every one of the 3,297 in 2026. The
  state says `VT` and city, address and ZIP are blank. They can be counted statewide but never placed in a town, so
  **assumed-name formations by town end at 2023** (2024's December is blank, 2.9% of the year). General partnerships do the
  same: 68 of the 76 partnerships formed in 2025 have no state or city, which is why Vermont partnership formations seem to
  fall to 8 in 2025 (39 in 2024, about 60 a year before). Partnerships are under 1% of the entity group, so the entity series
  keeps 2025 and says so. LLCs, corporations and nonprofits are unaffected (blank city: 1 of 8,147 LLCs in 2025).
- `DateOfIncorporation` is blank or unusable for very few Vermont-office records (LLC 6 blank + 21 after 2026-11-29;
  corporations 10; nonprofits 38 + 1; assumed names 17 + 5 before 1900).

**Coverage the importer uses for formations**

| Group | First year | Last year | Why |
|---|---:|---:|---|
| entity (LLC, corporation, nonprofit, partnership, limited partnership, mutual benefit) | **1999** | 2025 | The latest onset among the forms that make up the group (partnerships, 1999). Starting earlier would mix a different set of entity types in the early years. |
| assumed name | **1979** | **2023** | 1978 is a partial first year. Last year: see "Addresses missing from December 2024" below. |

### Ends

- **Administrative terminations are dated only from 2008 (corporations) and 2010 (LLCs, nonprofits).** Before that the series
  shows only voluntary dissolutions and is not comparable with later years.
- **They were paused and resumed.** Administrative terminations are almost absent 2020-2022 (corporations 14, 2, 0; LLCs
  31, 1, 4) and surge in 2025 (LLC 2,593) and 2026 (LLC 4,127). Total dated ends: 1,412 (2020) and 1,275 (2021), against
  3,931 (2019) and 4,702 (2025). There is also a dip in 2012 (administrative 249 against 1,178 in 2011). Read an "ended" count
  with `ended_administrative` beside it; do not read a jump as a town getting poorer.
- **Assumed names** end by expiry. The term was 10 years and became 5 (term lengths in the file: 10 years 78,255 records,
  5 years 65,060), so 2009-2013 shows about 7,000 expiries a year against about 3,500 before and after: two cohorts expiring
  together. The first expiry date in volume is 1988 (1978 + 10), so ended coverage begins **1989**. Only about 8% of expired
  names reappear later under the same name and town, so most expiries are not renewals.

**Coverage the importer uses for ends**

| Group | First year | Last year |
|---|---:|---:|
| entity | **2010** | 2025 |
| assumed name | **1989** | **2024** |

Assumed-name endings stop at 2024 because 2025 is up 50% on 2024 (5,976 against 4,032) with 1.7% of the records lacking an
address. The jump may be real; it is not explained, so it is not trusted yet.

## 5. Foreign files

`DateOfIncorporation` is the home-state date (a Verizon record shows 1903), and 92% of the 67,571 Foreign records (counting the
foreign partnerships inside `Partnerships.xlsx` and `LimitedLiabilityPartnership.xlsx`) have a principal office outside
Vermont. Of those that do have a Vermont one (2,282 foreign corporations, 2,435 foreign LLCs, 336 foreign nonprofits, 1
mutual benefit, 25 foreign partnerships and 58 foreign limited partnerships), **51% to 68% of the ended registrations have no
usable end date** (corporations 68%, LLCs 51%, nonprofits 60%). **The Foreign records are therefore
left out of both series.** They are listed under `excluded_files` in the warehouse with the reason; their counts are
reported there so a reader can see what was set aside.

## 6. Placing a record in a town

- `PrincipalOfficeState` must be `VT`. Blank state (LLC 1,051; corporations 4,403; nonprofits 1,846; assumed names 923;
  partnerships 200) is **not** guessed from the city or ZIP.
- 6,076 assumed names say `VT` and have nothing else (blank city, address and ZIP): a placeholder, counted unplaced.
  Nearly all are the December 2024 onward records described above.
- 85% of Vermont-office LLC cities match a town name exactly. The rest are post-office villages and hamlets
  (Morrisville, Essex Jct, Manchester Ctr, White River Junction, Enosburg Falls, Bellows Falls, Quechee, ...), abbreviations,
  and typos. 2,368 distinct city strings fail an exact match, 64,538 records. The importer resolves them with a village-to-town
  list (`registry/village-to-town.yaml`), then the ZIP code (a letter O in place of a zero is fixed: `O5482` is `05482`;
  ZIP+4 is cut to five), then a one-letter spelling fix. Anything else is unplaced with a reason.
- There was no village-to-town map in `registry/` to reuse; this task adds `registry/village-to-town.yaml` (237 names).
  Names where the sources disagree (Bomoseen, East St. Johnsbury, West Bolton) are left out on purpose.
  A name goes to the town the place is in, not the town its ZIP mostly covers: a ZIP-majority placement was wrong for
  North Bennington, Orleans, East Hardwick, Derby Line, West Burke, East Barre, West Hartford and others.
- **Result** (all domestic records, not only those with a Vermont office): entity 180,317 placed of 198,868 (138,314 by city
  name, 27,469 by the village list, 13,516 city-or-town names settled by ZIP, 716 by ZIP alone, 302 by a one-letter spelling
  fix); unplaced 18,551: 10,003 principal office outside Vermont, 7,501 with the state blank, 720 city is not a Vermont
  town, 289 ambiguous city/town, 23 blank city with a ZIP in no one town, 15 with no address. Assumed names: 163,183 placed of
  181,130; unplaced 17,947: 9,049 outside Vermont, 6,076 with nothing but `VT`, 978 ambiguous, 919 not a town, 923 state blank.
- The most common spellings still unmatched are Bomoseen (402), East St. Johnsbury (39), West Bolton (25), South Chittenden
  (18), Riverton (17): listed in the warehouse as `unmatched_cities`.
- Four names are ambiguous between a city and a town: Rutland, Barre, St. Albans, Newport. They are placed by ZIP when the
  ZIP lies mostly in one of the two; otherwise they are unplaced as `ambiguous_city` (never guessed).

## 7. Statewide counts by year

Vermont principal office; Foreign records excluded; 2026 is partial (marked *). Ended = the rule in section 3.

### Formations per year, Vermont principal office, domestic entities (Assumed names: all)

| Year | LLC | Corp | Nonprofit | Partnership | LP/LLP | Mutual benefit | **Entity total** | Assumed name |
|---|---:|---:|---:|---:|---:|---:|---:|---:|
| 1990 | 1 | 1608 | 361 | 0 | 0 | 0 | **1970** | 4207 |
| 1991 | 1 | 1440 | 325 | 0 | 0 | 0 | **1766** | 3642 |
| 1992 | 0 | 1557 | 355 | 0 | 0 | 0 | **1912** | 3849 |
| 1993 | 0 | 1595 | 342 | 0 | 1 | 0 | **1938** | 4202 |
| 1994 | 0 | 1256 | 268 | 0 | 0 | 0 | **1524** | 4191 |
| 1995 | 2 | 1157 | 196 | 0 | 1 | 0 | **1356** | 4659 |
| 1996 | 140 | 1134 | 217 | 0 | 17 | 0 | **1508** | 3881 |
| 1997 | 405 | 953 | 205 | 0 | 57 | 0 | **1620** | 3804 |
| 1998 | 497 | 830 | 279 | 0 | 53 | 0 | **1659** | 3788 |
| 1999 | 681 | 942 | 264 | 82 | 46 | 0 | **2015** | 3979 |
| 2000 | 811 | 921 | 292 | 91 | 44 | 0 | **2159** | 3958 |
| 2001 | 1012 | 918 | 324 | 64 | 47 | 0 | **2365** | 3668 |
| 2002 | 1334 | 933 | 270 | 67 | 36 | 0 | **2640** | 4169 |
| 2003 | 1642 | 955 | 322 | 84 | 40 | 0 | **3043** | 4410 |
| 2004 | 2039 | 981 | 295 | 73 | 32 | 0 | **3420** | 4079 |
| 2005 | 2449 | 953 | 382 | 64 | 33 | 0 | **3881** | 3946 |
| 2006 | 2551 | 831 | 382 | 60 | 33 | 0 | **3857** | 4114 |
| 2007 | 2709 | 799 | 348 | 58 | 68 | 0 | **3982** | 3861 |
| 2008 | 2636 | 604 | 384 | 50 | 32 | 0 | **3706** | 3451 |
| 2009 | 2476 | 566 | 369 | 59 | 26 | 0 | **3496** | 3367 |
| 2010 | 2530 | 554 | 370 | 50 | 32 | 0 | **3536** | 3475 |
| 2011 | 2588 | 493 | 340 | 44 | 30 | 0 | **3495** | 3522 |
| 2012 | 2895 | 411 | 361 | 44 | 30 | 0 | **3741** | 3558 |
| 2013 | 2962 | 412 | 345 | 59 | 18 | 0 | **3796** | 3203 |
| 2014 | 3531 | 390 | 332 | 79 | 28 | 3 | **4363** | 3664 |
| 2015 | 3966 | 425 | 391 | 99 | 20 | 7 | **4908** | 3976 |
| 2016 | 4170 | 406 | 414 | 88 | 21 | 6 | **5105** | 3885 |
| 2017 | 4402 | 366 | 400 | 71 | 24 | 3 | **5266** | 3743 |
| 2018 | 4961 | 380 | 406 | 75 | 27 | 1 | **5850** | 3889 |
| 2019 | 5210 | 346 | 406 | 59 | 21 | 5 | **6047** | 3702 |
| 2020 | 6116 | 323 | 383 | 76 | 24 | 6 | **6928** | 3590 |
| 2021 | 7706 | 365 | 439 | 63 | 30 | 3 | **8606** | 3273 |
| 2022 | 8183 | 384 | 436 | 61 | 23 | 4 | **9091** | 3401 |
| 2023 | 8252 | 370 | 401 | 50 | 30 | 7 | **9110** | 3399 |
| 2024 | 7719 | 322 | 375 | 39 | 20 | 6 | **8481** | 2947 |
| 2025 | 8147 | 259 | 373 | 8 | 23 | 4 | **8814** | 2661 |
| 2026* | 7962 | 245 | 376 | 9 | 25 | 7 | **8624** | 3297 |

### Ended per year (rule below), Vermont principal office, domestic entities

| Year | LLC | Corp | Nonprofit | Partnership | LP/LLP | **Entity total** | of which administrative | Assumed name |
|---|---:|---:|---:|---:|---:|---:|---:|---:|
| 1990 | 0 | 792 | 83 | 0 | 0 | **875** | 195 | 2065 |
| 1991 | 0 | 481 | 60 | 0 | 0 | **541** | 167 | 1598 |
| 1992 | 0 | 368 | 63 | 0 | 0 | **431** | 136 | 1721 |
| 1993 | 0 | 379 | 62 | 0 | 0 | **441** | 131 | 2181 |
| 1994 | 0 | 603 | 55 | 0 | 0 | **658** | 140 | 2539 |
| 1995 | 0 | 386 | 47 | 0 | 0 | **433** | 61 | 2911 |
| 1996 | 1 | 344 | 28 | 0 | 0 | **373** | 5 | 3133 |
| 1997 | 10 | 336 | 31 | 0 | 1 | **378** | 5 | 3361 |
| 1998 | 11 | 346 | 59 | 0 | 1 | **417** | 10 | 3648 |
| 1999 | 28 | 355 | 25 | 0 | 0 | **408** | 3 | 3843 |
| 2000 | 55 | 330 | 34 | 0 | 3 | **422** | 8 | 3532 |
| 2001 | 57 | 392 | 26 | 0 | 1 | **476** | 7 | 3075 |
| 2002 | 103 | 351 | 42 | 0 | 3 | **499** | 27 | 3222 |
| 2003 | 93 | 292 | 44 | 0 | 2 | **431** | 17 | 3540 |
| 2004 | 146 | 388 | 66 | 1 | 4 | **605** | 37 | 3597 |
| 2005 | 215 | 442 | 53 | 2 | 7 | **719** | 87 | 3919 |
| 2006 | 234 | 434 | 79 | 3 | 2 | **752** | 91 | 3716 |
| 2007 | 312 | 443 | 82 | 4 | 5 | **846** | 138 | 3572 |
| 2008 | 364 | 885 | 93 | 1 | 11 | **1354** | 581 | 3709 |
| 2009 | 352 | 827 | 82 | 3 | 3 | **1267** | 508 | 6407 |
| 2010 | 1041 | 838 | 248 | 6 | 8 | **2141** | 1324 | 7292 |
| 2011 | 990 | 786 | 199 | 10 | 2 | **1987** | 1178 | 6946 |
| 2012 | 513 | 386 | 217 | 15 | 6 | **1137** | 249 | 7423 |
| 2013 | 1580 | 847 | 266 | 21 | 7 | **2721** | 1720 | 7592 |
| 2014 | 2254 | 799 | 496 | 28 | 8 | **3585** | 2807 | 4458 |
| 2015 | 1751 | 680 | 249 | 38 | 11 | **2729** | 1781 | 3874 |
| 2016 | 2314 | 714 | 406 | 27 | 6 | **3467** | 2286 | 3696 |
| 2017 | 2299 | 665 | 250 | 37 | 37 | **3289** | 2063 | 3497 |
| 2018 | 2730 | 746 | 314 | 32 | 5 | **3830** | 2770 | 3364 |
| 2019 | 2935 | 684 | 265 | 33 | 8 | **3931** | 2810 | 3396 |
| 2020 | 829 | 280 | 272 | 17 | 14 | **1412** | 245 | 3991 |
| 2021 | 792 | 208 | 244 | 17 | 13 | **1275** | 172 | 4912 |
| 2022 | 1025 | 256 | 93 | 18 | 6 | **1400** | 7 | 4490 |
| 2023 | 939 | 234 | 861 | 36 | 8 | **2078** | 768 | 3745 |
| 2024 | 933 | 197 | 466 | 5 | 5 | **1609** | 378 | 4032 |
| 2025 | 3743 | 199 | 489 | 256 | 14 | **4702** | 3000 | 5976 |
| 2026* | 5629 | 595 | 666 | 148 | 8 | **7048** | 5147 | 3543 |

## 8. Sanity check: the five case towns, 2000-2025

From `warehouse/business/sos-town.yaml`. Entity = formed / ended (of which administrative); Assumed name = formed / ended. A blank means the year is outside that measure's coverage (entity ended before 2010). Granville and Hancock are one case (`joined_with`); add them for the case area.

| Year | Plymouth entity | Plymouth assumed | Morgan entity | Morgan assumed | Granville entity | Granville assumed | Hancock entity | Hancock assumed | Guildhall entity | Guildhall assumed |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| 2000 | 2 / – | 4 / 1 | 2 / – | 4 / 2 | 0 / – | 4 / 1 | 1 / – | 5 / 1 | 1 / – | 0 / 1 |
| 2001 | 3 / – | 2 / 4 | 0 / – | 0 / 2 | 0 / – | 1 / 0 | 1 / – | 5 / 0 | 0 / – | 2 / 0 |
| 2002 | 1 / – | 4 / 4 | 6 / – | 3 / 1 | 2 / – | 3 / 3 | 1 / – | 2 / 0 | 0 / – | 1 / 0 |
| 2003 | 3 / – | 2 / 6 | 2 / – | 5 / 0 | 0 / – | 4 / 1 | 1 / – | 3 / 0 | 1 / – | 1 / 2 |
| 2004 | 3 / – | 3 / 5 | 1 / – | 1 / 1 | 4 / – | 1 / 5 | 1 / – | 1 / 2 | 2 / – | 1 / 0 |
| 2005 | 4 / – | 4 / 3 | 2 / – | 5 / 3 | 3 / – | 1 / 3 | 0 / – | 2 / 4 | 3 / – | 1 / 1 |
| 2006 | 6 / – | 4 / 7 | 3 / – | 2 / 1 | 0 / – | 4 / 0 | 0 / – | 1 / 2 | 0 / – | 2 / 1 |
| 2007 | 4 / – | 6 / 2 | 1 / – | 2 / 3 | 2 / – | 4 / 3 | 1 / – | 3 / 1 | 1 / – | 2 / 0 |
| 2008 | 6 / – | 2 / 8 | 3 / – | 3 / 2 | 1 / – | 3 / 0 | 5 / – | 2 / 2 | 2 / – | 4 / 0 |
| 2009 | 10 / – | 4 / 5 | 4 / – | 1 / 0 | 3 / – | 0 / 2 | 3 / – | 3 / 2 | 0 / – | 3 / 0 |
| 2010 | 5 / 3 (3) | 1 / 7 | 3 / 1 (1) | 3 / 12 | 4 / 0 (0) | 1 / 4 | 0 / 2 (1) | 1 / 2 | 0 / 1 (0) | 4 / 3 |
| 2011 | 3 / 6 (3) | 1 / 5 | 2 / 1 (1) | 2 / 2 | 0 / 0 (0) | 5 / 4 | 2 / 0 (0) | 2 / 4 | 0 / 0 (0) | 0 / 4 |
| 2012 | 3 / 1 (0) | 5 / 10 | 0 / 1 (1) | 1 / 4 | 1 / 0 (0) | 1 / 5 | 0 / 1 (0) | 1 / 5 | 0 / 0 (0) | 2 / 2 |
| 2013 | 4 / 3 (1) | 2 / 5 | 2 / 1 (1) | 0 / 9 | 2 / 2 (1) | 3 / 6 | 4 / 1 (1) | 1 / 4 | 2 / 0 (0) | 1 / 5 |
| 2014 | 3 / 5 (4) | 7 / 3 | 1 / 4 (3) | 3 / 2 | 2 / 3 (3) | 3 / 3 | 1 / 1 (1) | 1 / 1 | 0 / 0 (0) | 2 / 2 |
| 2015 | 13 / 3 (1) | 7 / 4 | 3 / 1 (0) | 5 / 2 | 2 / 1 (1) | 2 / 1 | 2 / 2 (2) | 5 / 4 | 2 / 0 (0) | 0 / 3 |
| 2016 | 6 / 5 (4) | 3 / 5 | 4 / 1 (1) | 1 / 3 | 2 / 1 (0) | 3 / 7 | 2 / 1 (0) | 2 / 2 | 1 / 1 (1) | 1 / 1 |
| 2017 | 1 / 3 (3) | 6 / 3 | 6 / 1 (0) | 8 / 1 | 5 / 1 (0) | 3 / 1 | 4 / 2 (0) | 1 / 1 | 0 / 1 (0) | 0 / 1 |
| 2018 | 6 / 4 (3) | 5 / 1 | 4 / 4 (3) | 0 / 1 | 4 / 6 (3) | 6 / 2 | 2 / 5 (4) | 1 / 2 | 2 / 1 (1) | 1 / 0 |
| 2019 | 9 / 2 (2) | 4 / 3 | 3 / 0 (0) | 5 / 1 | 2 / 0 (0) | 3 / 2 | 4 / 2 (2) | 4 / 0 | 1 / 1 (0) | 0 / 3 |
| 2020 | 10 / 1 (0) | 1 / 6 | 3 / 2 (0) | 5 / 4 | 1 / 1 (0) | 1 / 3 | 5 / 2 (0) | 6 / 6 | 0 / 1 (0) | 1 / 0 |
| 2021 | 15 / 1 (0) | 2 / 4 | 5 / 1 (0) | 3 / 3 | 7 / 0 (0) | 6 / 4 | 6 / 0 (0) | 2 / 2 | 3 / 0 (0) | 2 / 1 |
| 2022 | 13 / 2 (0) | 6 / 7 | 8 / 0 (0) | 4 / 4 | 3 / 0 (0) | 0 / 4 | 5 / 0 (0) | 2 / 2 | 2 / 0 (0) | 0 / 2 |
| 2023 | 8 / 3 (0) | 2 / 9 | 4 / 2 (1) | 6 / 1 | 8 / 1 (0) | 4 / 4 | 5 / 2 (1) | 3 / 3 | 2 / 0 (0) | 2 / 1 |
| 2024 | 10 / 4 (1) | 5 / 6 | 13 / 0 (0) | 3 / 5 | 13 / 1 (0) | 3 / 4 | 8 / 1 (0) | 3 / 4 | 5 / 1 (0) | 1 / 1 |
| 2025 | 14 / 4 (3) | 0 / 7 | 9 / 1 (1) | 0 / 7 | 6 / 5 (3) | 0 / 3 | 6 / 1 (0) | 0 / 8 | 2 / 1 (0) | 0 / 1 |

Totals: **Plymouth** entity formed 2000-2025 165, entity ended 2010-2025 50, assumed names formed 92, ended 130; **Morgan** entity formed 2000-2025 94, entity ended 2010-2025 21, assumed names formed 75, ended 76; **Granville** entity formed 2000-2025 77, entity ended 2010-2025 22, assumed names formed 69, ended 75; **Hancock** entity formed 2000-2025 70, entity ended 2010-2025 23, assumed names formed 62, ended 64; **Guildhall** entity formed 2000-2025 32, entity ended 2010-2025 8, assumed names formed 34, ended 35.
