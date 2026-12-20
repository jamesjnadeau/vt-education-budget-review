# Economics section: source reachability survey

Task 1 of the economics school-closures plan (`docs/superpowers/plans/2026-12-05-economics-school-closures.md`
on branch `feat/economics-section`, PR #107; the plan and analysis were not merged).
Probed **2026-12-05** from the build sandbox. Every row below was actually requested; where a
value is quoted it came back from the live source. Probe downloads are in
`/workspace/scratch/econ-probe/` (not committed). Census API URLs are recorded with
`key=REDACTED`; the key is read from `CENSUS_API_KEY` in `/workspace/.env` and never written down.

Test town throughout: **Plymouth town, Windsor County** (GEOID `5002756050`, county subdivision
`56050`, county `027`, ZIP/ZCTA `05056`).

## 0. What changes the plan (read this first)

1. **Tax Dept annual reports do not follow `<YEAR>AnnualReport.pdf` except for 2010, 2011, 2012 and
   2014.** The other years exist under irregular names (section 3.1). Usable text layer
   (`pdftotext -layout`) for **FY2010–FY2013 and FY2015–FY2020**. **FY2014 is image-only** and
   **FY2007–FY2009 are image-only scans** (no text layer, no `tesseract` in the sandbox). **FY2005–FY2006:
   no town table found** (the 2005–2006 Biennial Report has none). FY2007–FY2010 homestead rate and
   CLA are also in the AOE cost-effectiveness workbooks (section 3.3), which are text.
2. **Spending per equalized pupil by town exists for FY2007–FY2010 and FY2012–FY2018 only.**
   FY2011 was not found. FY2019 is published per *district* (Plymouth appears only inside Windsor
   Central MUSD 76A/76B), so Plymouth's town-alone spending series ends FY2018. FY2005–FY2006 not found.
3. **2000, 2010 and 2020 town-level age and seasonal-home tables are all available** through the
   Census API for all 255 Vermont county subdivisions in one request (key needed). The seasonal
   vacancy variable has a *different code each year*: `H005005` (2000), `H005006` (2010),
   `H5_006N` (2020).
4. **Town GEOIDs change when a town's name is respelled.** Ferrisburg→Ferrisburgh (`5000126275` →
   `5000126300`, between 2000 and 2010); Alburg→Alburgh (`5001300700`→`5001300860`) and
   Enosburg→Enosburgh (`5001123875`→`5001124050`) between the 2010 and 2020 decennial files
   (ACS switches in vintages 2012 and 2013). Essex Junction city is a new subdivision from ACS
   vintage 2023 and PEP 2025. A naive GEOID join silently drops these towns (Review Focus 3).
5. **ZIP Code Business Patterns totals files run 1994–2023** on www2.census.gov (the brief said up to
   2018). The CBP API serves `zip code` geography for 2019–2023; 2024 is not out (HTTP 404). ZBP's
   Vermont ZIP count drops from 302 (2016) to 285 (2017): the ZIP list changed, so check coverage per year.
6. **The ZCTA↔county-subdivision relationship file carries land-area overlap only, not population
   shares.** The 80 % rule has to use area share of the ZCTA (population weighting would need the
   block-level file).
7. **Vermont Dept of Labor does publish town-level covered employment and establishments**
   (QCEW by town, 2000–2026 Q2) as three Excel files. The skill note "town-level unverified" is now verified.
8. **Secretary of State bulk download is login-only** and its file layout is not publicly documented
   (section 6). Only the navigation path is documented.
9. **Two different "equalized rate" definitions exist** (PVR effective rate = billed rate × CLA of the
   report; AOE's own "Act 68 Homestead Equalized Tax Rate"; AOE's tax-rates page describes it as spending per pupil ÷ yield). They differ
   (Plymouth FY2013: 1.0874 vs 1.1786). Task 6/7 must pick one and say which.
10. ACS: latest vintage is **2024** (2020–2024); 2025 returns 404. The 2009 vintage has no Gini
    (`B19083` absent). Dollar variables are in each vintage's own inflation-adjusted dollars.

## 1. Summary table (spec "Measures and sources")

| Measure | Source | URL pattern | Years verified | Format | Town level? | Key/login |
|---|---|---|---|---|---|---|
| Population, age bands | Decennial 2000 SF1, 2010 SF1, 2020 DHC | `https://api.census.gov/data/<2000/dec/sf1\|2010/dec/sf1\|2020/dec/dhc>?get=NAME,<vars>&for=county%20subdivision:*&in=state:50&key=REDACTED` | 2000, 2010, 2020 | JSON array of arrays | **Yes** (255 rows each) | Census key |
| Yearly population | PEP county-subdivision (SUMLEV 061) | `https://www2.census.gov/programs-surveys/popest/datasets/...` (section 2) | 2000–2010, 2010–2020 intercensal; 2020–2025 vintage 2025 | CSV | **Yes** | none |
| Seasonal homes | 2000 SF1 `H005`, 2010 SF1 `H005`, 2020 DHC `H5`; ACS `B25004` | same API | 2000, 2010, 2020; ACS vintages 2009–2024 | JSON | **Yes** | Census key |
| Median HH income, poverty, Gini | 2000 SF3 `P053`,`P087`; ACS `B19013`,`B17001`,`B19083` | `https://api.census.gov/data/2000/dec/sf3`, `https://api.census.gov/data/<V>/acs/acs5` | SF3 1999 income; ACS vintages 2009–2024 (Gini 2010–2024) | JSON | **Yes** | Census key |
| Business starts/ends | SoS business registry bulk download | `https://bizfilings.vermont.gov` (login) | not probed (login) | undocumented | unknown (addresses) | **Login** |
| Employer establishments | ZIP Code Business Patterns totals | `https://www2.census.gov/programs-surveys/cbp/datasets/<YYYY>/zbp<YY>totals.zip`; API `https://api.census.gov/data/<2019..2023>/cbp?...&for=zip%20code:*` | 1994–2023 files; API 2018 (zbp) and 2019–2023 (cbp) | zip→CSV/TXT | **No** (ZIP only; needs crosswalk) | none for files; key for API |
| Covered employment, establishments | VT DOL QCEW by town | `https://labor.vermont.gov/sites/labor/files/documents/LMI/vtqcew_town_{a-g,h-r,s-w}.xlsx` | annual 2000–2025, quarterly to 2026 Q2 | xlsx | **Yes** | none (use `vt:fetch`) |
| Education tax rates, CLA, grand list | Tax Dept PVR annual reports | irregular (section 3.1) | FY2007–FY2020 files exist; text for FY2010–13, FY2015–20 | PDF | **Yes** | none (use `vt:fetch`) |
| Spending per equalized pupil | AOE cost-effectiveness + per-pupil workbooks | section 3.3 | FY2007–FY2010, FY2012–FY2018 (town); FY2019 (district) | xlsx | **Yes** (town school districts) | none (use `vt:fetch`) |
| ZIP→town crosswalk | Census 2020 ZCTA↔county subdivision | `https://www2.census.gov/geo/docs/maps-data/data/rel2020/zcta520/tab20_zcta520_cousub20_natl.txt` | 2020 geography | pipe-delimited text | **Yes** (area overlap) | none |
| Closure dates | town plans, AOE State Board | not part of this survey | | | | |

## 2. Census (api.census.gov and www2.census.gov)

### 2.1 API behaviour (confirmed)

- Request shape that works for all four decennial datasets and every ACS vintage:
  `https://api.census.gov/data/<DATASET>?get=NAME,<VAR1>,<VAR2>&for=county%20subdivision:*&in=state:50&key=REDACTED`
- The county does **not** have to be given: `in=state:50` alone returns all Vermont county
  subdivisions. Adding `%20county:*` returns the same rows. A single town needs
  `for=county%20subdivision:56050&in=state:50%20county:027`.
- Response: JSON array of arrays; row 0 is the header (`NAME`, requested variables, then
  `state`, `county`, `county subdivision`). **GEOID = state + county + county subdivision**
  (`50`+`027`+`56050`). All values are strings.
- Limit: 50 variables per request including `NAME` (a request with `NAME` + 49 sex-by-age cells worked).
- Variable lists come from `https://api.census.gov/data/<DATASET>/variables.json` (no key needed).
  ACS margin-of-error variables (`…M`) are **not** listed as their own keys in `variables.json`; they
  appear in each estimate's `attributes` (`B25004_006EA,B25004_006M,B25004_006MA`) and are
  requestable by name.
- Row counts: 255 county subdivisions in 2000, 2010, 2020 decennial and ACS vintages 2009–2022
  (2020 breakdown: 242 towns, 9 cities, 3 gores, 1 grant); 256 in ACS 2023/2024 (adds Essex Junction city).
  Gores and grants: Buels gore, Avery's gore, Warner's grant, Warren's gore.
- Not available: `2025/acs/acs5` (HTTP 404).

### 2.2 Decennial datasets

All four answer for the whole state in one request. Plymouth values were read back from the live API.

| Dataset | Variables requested | Plymouth result |
|---|---|---|
| `2000/dec/sf1` | `P001001, P012001, P012003, P012027, H001001, H005001, H005005` | 555, 555, 10, 12, 773, 522, **502** |
| `2000/dec/sf3` | `P001001, P053001, P087001, P087002` | 560, **43438**, 560, 30 |
| `2010/dec/sf1` | `P001001, P012001, P012003, P012027, H001001, H005001, H005006` | 619, 619, 4, 13, 864, 574, **536** |
| `2020/dec/dhc` | `P1_001N, P12_001N, P12_003N, P12_027N, H1_001N, H5_001N, H5_006N` | 641, 641, 15, 11, 829, 522, **491** |

Note SF3 total (560) differs from SF1 total (555): SF3 is the long-form sample universe. Use SF1 for
population and age; use SF3 only for income and poverty.

**Variable codes (read from each `variables.json`):**

| Need | 2000 SF1 | 2010 SF1 | 2020 DHC |
|---|---|---|---|
| Total population | `P001001` | `P001001` | `P1_001N` |
| Sex by age, total | `P012001` | `P012001` | `P12_001N` |
| Total housing units | `H001001` | `H001001` | `H1_001N` |
| Occupancy: occupied / vacant | `H003002` / `H003003` | `H003002` / `H003003` | `H3_002N` / `H3_003N` |
| Vacancy status, total vacant | `H005001` | `H005001` | `H5_001N` |
| **Vacant, for seasonal, recreational, or occasional use** | **`H005005`** | **`H005006`** | **`H5_006N`** |
| Other vacancy rows | `H005002` for rent, `003` for sale only, `004` rented/sold not occupied, `006` migrant, `007` other | `H005002` for rent, `003` rented not occupied, `004` for sale only, `005` sold not occupied, `007` migrant, `008` other | `H5_002N`…`H5_008N`, same order as 2010 |

The 2000 file has 7 vacancy cells (rented/sold are one row); 2010 and 2020 have 8. In 2010 and 2020 the
"rented or sold, not occupied" row is split in two, so the seasonal row moves from 005 to 006.

**Sex by age (P012 / P12): identical 49-cell layout in all three datasets** (labels compared cell by
cell: 2000 = 2010; 2020 `P12_nnnN` matches the same 49 labels). Codes are `P012001`–`P012049`
(2000, 2010) and `P12_001N`–`P12_049N` (2020). Cell *n* means:

| Cells | Meaning |
|---|---|
| 001 | total |
| 002 | male total; 003–025 male age groups |
| 026 | female total; 027–049 female age groups |

Male age cells: 003 under 5; 004 5–9; 005 10–14; 006 15–17; 007 18–19; 008 20; 009 21; 010 22–24;
011 25–29; 012 30–34; 013 35–39; 014 40–44; 015 45–49; 016 50–54; 017 55–59; 018 60–61; 019 62–64;
020 65–66; 021 67–69; 022 70–74; 023 75–79; 024 80–84; 025 85+. Female cells are the same groups at
**male cell + 24** (027–049).

Plan's fixed bands map exactly onto these cells (add male cell *n* and female cell *n*+24):

| Band | Male cells | Female cells |
|---|---|---|
| under 5 | 003 | 027 |
| 5–17 | 004–006 | 028–030 |
| 18–34 | 007–012 | 031–036 |
| 35–64 | 013–019 | 037–043 |
| 65+ | 020–025 | 044–049 |

Plymouth bands (under 5, 5–17, 18–34, 35–64, 65+), summed from the live 49-cell responses; each
sums to the total: **2000** 22, 78, 78, 268, 109 = 555; **2010** 17, 82, 74, 311, 135 = 619;
**2020** 26, 86, 81, 272, 176 = 641.

**2000 SF3 income and poverty:**

| Table | Code | Meaning |
|---|---|---|
| P053 | `P053001` | median household income in 1999 (Plymouth 43,438) |
| P087 | `P087001` | poverty universe (Plymouth 560) |
| P087 | `P087002` | income in 1999 below poverty level (Plymouth 30) |
| P052 | `P052001`–`P052017` | household income brackets, if needed |

(SF3 `H005` is *urban and rural*, not vacancy. Do not reuse the SF1 code there.)

**GEOID differences across the three decennial files** (255 each, but not the same 255):

| 2000 | 2010 | 2020 |
|---|---|---|
| `5000126275` Ferrisburg | `5000126300` Ferrisburgh | `5000126300` Ferrisburgh |
| `5001300700` Alburg | `5001300700` Alburg | `5001300860` Alburgh |
| `5001123875` Enosburg | `5001123875` Enosburg | `5001124050` Enosburgh |

The importer's `joinToRegistry` must have these three towns in its crosswalk, and `unjoined` must
report by name anything else. Within ACS, Alburgh appears from vintage 2012, Enosburgh from vintage 2013.

### 2.3 ACS 5-year (`<V>/acs/acs5`), vintages 2009–2024

`https://api.census.gov/data/<V>/acs/acs5?get=NAME,<vars>&for=county%20subdivision:*&in=state:50&key=REDACTED`

Every vintage from **2009 to 2024 answered with 255 rows (256 from 2023)**; 2025 is 404. A vintage
*V* covers years *V*−4…*V*.

| Measure | Estimate | Margin of error | Notes |
|---|---|---|---|
| Total population | `B01003_001E` | `B01003_001M` | |
| Median household income | `B19013_001E` | `B19013_001M` | dollars of the vintage's own year |
| Poverty universe | `B17001_001E` | `B17001_001M` | |
| Below poverty | `B17001_002E` | `B17001_002M` | |
| Gini index | `B19083_001E` | `B19083_001M` | **absent from vintage 2009**; float |
| Vacant units, total | `B25004_001E` | `B25004_001M` | |
| **Vacant, seasonal/recreational/occasional** | **`B25004_006E`** | **`B25004_006M`** | row 006 in all vintages 2009–2024 |
| Total housing units | `B25001_001E` | `B25001_001M` | |

Plymouth by vintage (read from the live API; estimate ±margin of error):

| Vintage | Years | B01003 pop | B19013 median HH income | B17001_002 below poverty of universe | B19083 Gini | B25004_006 seasonal | B25001 housing units |
|---|---|---|---|---|---|---|---|
| 2009 | 2005–2009 | 488 ±122 | 43,750 ±14,818 | 28 ±22 of 488 | not in vintage | 609 ±72 | 862 |
| 2010 | 2006–2010 | 473 ±83 | 58,333 ±15,978 | 25 ±20 of 473 | 0.407 ±0.049 | 587 ±67 | 840 ±69 |
| 2011 | 2007–2011 | 540 ±110 | 60,208 ±11,393 | 28 ±20 of 540 | 0.3883 ±0.0531 | 622 ±83 | 938 ±78 |
| 2012 | 2008–2012 | 495 ±100 | 60,833 ±13,646 | 33 ±21 of 495 | 0.3967 ±0.0552 | 582 ±86 | 894 ±86 |
| 2013 | 2009–2013 | 497 ±96 | 62,604 ±14,324 | 29 ±18 of 497 | 0.3848 ±0.0542 | 534 ±78 | 869 ±88 |
| 2014 | 2010–2014 | 471 ±91 | 58,173 ±11,340 | 31 ±23 of 471 | 0.4035 ±0.0587 | 549 ±67 | 863 ±84 |
| 2015 | 2011–2015 | 462 ±97 | 51,500 ±18,545 | 50 ±33 of 460 | 0.4561 ±0.0756 | 563 ±68 | 865 ±76 |
| 2016 | 2012–2016 | 475 ±94 | 55,313 ±17,556 | 52 ±32 of 472 | 0.5022 ±0.0680 | 538 ±66 | 844 ±78 |
| 2017 | 2013–2017 | 494 ±89 | 56,250 ±17,028 | 55 ±28 of 492 | 0.4999 ±0.0774 | 600 ±69 | 901 ±71 |
| 2018 | 2014–2018 | 476 ±91 | 58,750 ±20,308 | 55 ±26 of 474 | 0.5241 ±0.0892 | 599 ±75 | 893 ±79 |
| 2019 | 2015–2019 | 536 ±97 | 59,034 ±6,702 | 51 ±31 of 534 | 0.4963 ±0.0886 | 593 ±78 | 914 ±93 |
| 2020 | 2016–2020 | 487 ±97 | 65,417 ±13,338 | 39 ±22 of 487 | 0.4328 ±0.0879 | 564 ±63 | 832 ±75 |
| 2021 | 2017–2021 | 402 ±92 | 60,714 ±6,604 | 37 ±25 of 402 | 0.4444 ±0.0648 | 515 ±72 | 707 ±76 |
| 2022 | 2018–2022 | 616 ±139 | 68,616 ±7,494 | 15 ±10 of 616 | 0.4117 ±0.0409 | 567 ±77 | 835 ±79 |
| 2023 | 2019–2023 | 528 ±117 | 82,500 ±23,517 | 21 ±15 of 528 | 0.3185 ±0.0465 | 576 ±72 | 823 ±69 |
| 2024 | 2020–2024 | 533 ±122 | 87,614 ±8,132 | 15 ±10 of 533 | 0.3516 ±0.0869 | 579 ±77 | 820 ±83 |

(2023 vintage: 528 ±117 population, which matches the 528 the skill notes quote against the 641 decennial count.)

**Sentinels and nulls actually seen** (Task 4 must handle). In the variables requested above, the
only suppressed cells were `B19013_001E = -666666666` paired with `B19013_001M = -222222222`, for
5 to 12 Vermont subdivisions per vintage (8 in 2009; 12 in 2020; 9 in 2024). Vintage 2015 also
returned JSON `null` in 2 estimate cells and the same 2 MOE cells of `B19013`. No sentinel appeared
in `B01003`, `B17001`, `B19083` or `B25004`/`B25001`. `-999999999` and `-888888888` did not
appear in this request set but stay in the plan's list.

### 2.4 PEP county-subdivision files (www2.census.gov, no key)

Base: `https://www2.census.gov/programs-surveys/popest/datasets/`. All confirmed `HTTP/2 200` with `curl -sI`.

| File | Path under base | Bytes (Content-Length) | Last-Modified | Content |
|---|---|---|---|---|
| **2000–2010 intercensal** | `2000-2010/intercensal/cities/sub-est00int.csv` | 9,015,719 | 24 Aug 2016 | national file (no per-state split), all states |
| 2000–2010 postcensal vintage 2010 (not intercensal) | `2000-2010/intercensal/cities/sub-est2010-alt.csv` | 9,896,467 | 19 Dec 2017 | July-1 estimates + `POPESTIMATE042010` |
| **2010–2020 intercensal** | `2010-2020/intercensal/cities/sub-est2020int.csv` | 9,346,716 | 07 Nov 2024 | national, all states |
| 2010–2020 vintage 2020 (not intercensal) | `2010-2020/cities/SUB-EST2020_50.csv` (Vermont), `SUB-EST2020_ALL.csv` | 53,915 / 10,185,581 | 27 Jul 2021 | postcensal |
| 2020–2025 vintage 2025 | `2020-2025/cities/totals/sub-est2025_50.csv` (Vermont), `sub-est2025.csv` | 38,420 / 7,464,556 | 14 May 2026 | already used by `intake/census/pep2025/` |
| 2020–2024 vintage 2024 | `2020-2024/cities/totals/sub-est2024_50.csv` | 36,405 | 15 May 2025 | superseded |

Columns:

- `sub-est00int.csv`: `SUMLEV,STATE,COUNTY,PLACE,COUSUB,NAME,STNAME,ESTIMATESBASE2000,POPESTIMATE2000…POPESTIMATE2009,CENSUS2010POP,POPESTIMATE2010`
- `sub-est2020int.csv`: `SUMLEV,STATE,COUNTY,PLACE,COUSUB,CONCIT,PRIMGEO_FLAG,FUNCSTAT,NAME,STNAME,ESTIMATESBASE2010,POPESTIMATE2010…POPESTIMATE2019,CENSUS2020POP` (no `POPESTIMATE2020`; use `CENSUS2020POP`)
- `sub-est2025_50.csv`: `…,ESTIMATESBASE2020,POPESTIMATE2020…POPESTIMATE2025`

Files are plain CSV (some have CRLF line ends; strip `\r`). Vermont county subdivisions
are `SUMLEV=061`, `STATE=50`; GEOID = `STATE`+`COUNTY`+`COUSUB` (`COUNTY` is 3 digits).
Row counts for `SUMLEV 061` in Vermont: **255** (00int), **255** (2020int), **256** (2025).
Name respellings follow the same pattern as the decennial files: `sub-est00int.csv` has
`Enosburg town`/`Alburg town` (`01123875`/`01300700`) and already `Ferrisburgh town`; `sub-est2020int.csv`
has `Enosburgh town` (`01124050`) and `Alburgh town` (`01300860`).

Plymouth (`COUNTY 027`, `COUSUB 56050`):

| File | Values |
|---|---|
| `sub-est00int.csv` | base 558; 2000 560, 2001 568, 2002 576, 2003 583, 2004 590, 2005 594, 2006 599, 2007 604, 2008 609, 2009 614; census 2010 619; 2010 619 |
| `sub-est2020int.csv` | base 2010 619; 2010 620, 2011 624, 2012 622, 2013 626, 2014 627, 2015 630, 2016 632, 2017 635, 2018 639, 2019 638; census 2020 640 |
| `sub-est2025_50.csv` | base 2020 637; 2020 637, 2021 643, 2022 638, 2023 644, 2024 646, 2025 649 |

Overlap years: 2010 is in `sub-est00int` (619) and `sub-est2020int` (620): the plan's "later file wins"
gives 620. 2020 is in `sub-est2020int` as `CENSUS2020POP` (640) and in `sub-est2025` (637); neither
equals the decennial 641 that the API returns. Label every PEP year as modelled.

## 3. Vermont Department of Taxes annual reports and education spending per pupil

All fetched with `npm run vt:fetch -- <url> --out /workspace/scratch/econ-probe/tax` (or `.../aoe`).
`vt:fetch` saves `%20` in names as `_`.

### 3.1 Which years exist

The index page `https://tax.vermont.gov/pvr-annual-report` (fetched with `vt:fetch`) lists one "Property
Valuation and Review Annual Report" per publication year **2007 through 2026**, each with a
"Supplemental Data" page (`https://tax.vermont.gov/research-and-reports/pvr-annual-report/supplemental-data-<YYYY>`
pages for 2006–2019 turned up in search; only 2016 was fetched; the `<YYYY>` there is the *tax year*, one less than the report year).
`vt:fetch` saves page text only, so **the PDF links on that page could not be read**; the file names below were
taken from web search results and each was then fetched successfully.

**Report year = fiscal year of the rates it shows.** The `2010` report is "Property Tax
Administration – 2009 Tax Year", its tables are headed "2009 Taxes and Tax Rates", and Plymouth's
homestead rate in it (1.1960) equals the AOE FY2010 "Actual Homestead Tax Rate" (1.196). So *file year = FY = tax year + 1*.

The brief's pattern `https://tax.vermont.gov/sites/tax/files/documents/<YEAR>AnnualReport.pdf` returned
**200 only for 2010, 2011, 2012, 2014**, and **404 for 2004–2009, 2013, 2015–2019**. The other years use irregular names
(all under `https://tax.vermont.gov/sites/tax/files/documents/`; all 200):

| FY | File name (URL path after `.../documents/`) | Bytes | sha256 (first 16) | PDF pages | Text layer |
|---|---|---|---|---|---|
| 2005–2006 | `2005-2006_Biennial.pdf` (Biennial Report) | 1,310,246 | `3bbe46c4d37b154a` | 44 | yes, **no town tables** (0 hits for Plymouth) |
| 2007 | `2007%20Annual%20Report.pdf` | 6,129,308 | `7cd7886e5d0c273f` | 156 | **no (scan)** |
| 2008 | `2008%20Annual%20Report.pdf` (cover: "2008 Annual Report") | 5,903,627 | `7bcf7f77e4f6d625` | 156 | **no (scan)** |
| 2009 | `2009%20Annual%20Report.pdf` | 6,186,891 | `5aa21cf7bf4d59a7` | 158 | **no (scan)** |
| 2010 | `2010AnnualReport.pdf` | 1,569,924 | `4451d70b4558e4d2` | 109 | yes |
| 2011 | `2011AnnualReport.pdf` | 1,149,314 | `5778ed393ca29213` | 100 | yes |
| 2012 | `2012AnnualReport.pdf` | 1,128,000 | `54d0c788ce88688d` | 110 | yes |
| 2013 | `2013AnnualReport_Rev20130118.pdf` | 1,794,717 | `95d62c91f06194dc` | 118 | yes |
| 2014 | `2014AnnualReport.pdf` | 17,726,291 | `29068e0ec50a2a3c` | 114 | **tables are images**; `pdftotext` returns only page numbers |
| 2015 | `WEB-PVR-Annual-Report-Based-on-2014-Grand-List.pdf` (a `…List_0.pdf` variant also appears in search; not fetched) | 7,472,305 | `f7abc69f455a53c3` | 112 | yes |
| 2016 | `WEB2016PVRAnnualReportBasedon2015GrandList.pdf` | 3,811,883 | `677c74c307879e57` | 119 | yes |
| 2017 | `2017AnnualReportBasedon2016GrandList-FINAL.pdf` | 3,413,979 | `c14d9c9ddf133049` | 118 | yes |
| 2018 | `2018AnnualReportBasedon2017Grand%20List.pdf` | 3,241,221 | `80a18276d6845207` | 93 | yes |
| 2019 | `PVR-Annual%20Report-2018%20Grand-List-Data.pdf` | 3,207,135 | `386b69aeebd224f7` | 96 | yes |
| 2020 | `PVR%20Annual%20Report%202019.pdf` | 1,850,734 | `47d31ad1db13e2f6` | 97 | yes (FY2020 is already in `warehouse/tax-rates/`) |

The sha256 prefixes above are of the files as fetched; the importer recomputes full hashes when it writes `intake/`. FY2007–FY2009 are matched to a fiscal year by file name and the index page only (the scans were not read; only the 2008 cover was viewed).

**FY2005 and FY2006:** no town-level report found. The 2005–2006 Biennial Report has no town tables and the
index starts at the 2007 report. Treat FY2005–FY2006 as "not obtained".

**Image-only years (FY2007–FY2009, FY2014):** `pdftotext -layout` yields nothing useful and the
sandbox has no `tesseract`/OCR. For FY2014 I rendered the Windsor pages with `pdftoppm` and read them by eye
(values in 3.2, marked *read from image*). Options for Task 6: OCR the PDFs on a machine that has it; or take
the same figures from the "Supplemental Data" Excel files (e.g. `COD_CLA_EEGL_Rev_062510.xls`, 52,224 bytes,
200, sheet title "2009 Education Grand List, CLA and COD"; `10a%20AnnualRpt_TaxesAndRates_FD2017.pdf`,
200); their names are irregular and only discoverable from the per-year supplemental pages (links not
readable via `vt:fetch`). For FY2007–FY2010, AOE's workbooks (3.3) carry the actual homestead rate and CLA as text.

### 3.2 Where the tables are and what the columns are

Each report has the same tables for every county (alphabetical, Windsor last). Page numbers below are
**PDF page numbers** (1-based, as `pdftotext` splits them on form feed), for Windsor County, where Plymouth is.

| Table | Columns, in order | What it gives |
|---|---|---|
| "*Taxes and Tax Rates*" (title is "<tax year> Taxes and Tax Rates") | Education Homestead Taxes; Education Non-Residential Taxes; Municipal Taxes; **Education Homestead Tax Rate**; **Education Non-Residential Tax Rate**; Municipal / Local Agr Tax Rate (a 7th "Local Agreement" column appears from FY2017) | **town homestead rate and nonresidential rate** as billed |
| "*Equalized Education Grand List — Effective January 1, <year>*" | Total Taxable (parcel count); Education Grand List; **Education CLA**; COD; **Total Equalized Education Grand List** | **CLA** and **equalized grand list** |
| "*Effective Tax Rates*" (county tables) | School Estimated Homestead; School Estimated Residential/Non-Residential; Local Agreement; Municipal | rate × CLA (not the billed rate) |
| Ranking tables ("Total (Estimated) Effective Tax Rates for Homestead / Non-Residential Properties, Low to High") | town and total effective rate, two towns per row | in the text layer for FY2011–FY2013, FY2015, FY2016 |

Plymouth rows (the town is the only Plymouth in Vermont, so a name match inside the Windsor page is safe).
CLA is a percent as printed; grand-list figures are as printed (dollars of "grand list", 1 % of value; the
parser should not rescale).

| FY | Report | Rates page | EEGL page | Homestead rate | Non-res rate | Municipal rate | Parcels | Education grand list | CLA | COD | Equalized education grand list |
|---|---|---|---|---|---|---|---|---|---|---|---|
| 2010 | 2010 | 91 | 43 | 1.1960 | 1.4182 | 0.1900 | 1,142 | 3,071,012 | 95.74 | 9.05 | 3,207,810 |
| 2011 | 2011 | 90 | 42 | 0.9945 | 1.4101 | 0.2300 | 1,146 | 3,044,139 | 100.33 | 14.13 | 3,034,240 |
| 2012 | 2012 | 85 | 48 | 1.2474 | 1.3555 | 0.3000 | 1,160 | 3,021,019 | 118.74 | 16.19 | 2,544,340 |
| 2013 | 2013 (Rev) | 93 | 44 | 1.0608 | 1.2421 | 0.3900 | 1,177 | 2,817,508 | 102.50 | 11.07 | 2,748,860 |
| 2014 | 2014 | 90 *read from image* | 42 *read from image* | 1.3588 | 1.4049 | 0.4000 | 1,173 | 2,787,805 | 102.70 | 10.36 | 2,714,460 |
| 2015 | …2014-Grand-List | 88 | 47 | 1.7671 | 1.4752 | 0.3700 | 1,166 | 2,692,727 | 100.42 | 17.52 | 2,681,520 |
| 2016 | …2015GrandList | 92 | 50 | 1.7155 | 1.5286 | 0.4100 | 1,165 | 2,680,364 | 105.56 | 20.00 | 2,539,120 |
| 2017 | …2016GrandList | 91 | 50 | 1.8082 | 1.5784 | 0.4900 | 1,173 | 2,468,314 | 98.96 | 9.29 | 2,494,200 |
| 2018 | …2017Grand List | 91 | 50 | 1.7969 | 1.5511 | 0.4030 | 1,173 | 2,468,509 | 100.89 | 9.71 | 2,446,690 |
| 2019 | …2018 Grand-List-Data | 93 | 52 | 1.6744 | 1.5661 | 0.4700 | 1,177 | 2,428,763 | 101.22 | 11.55 | 2,399,390 |
| 2020 | …2019 | 94 | 52 | 1.6572 | 1.6359 | 0.5200 | 1,176 | 2,337,177 | 99.18 | 7.96 | 2,356,410 |

FY2017 and later "Taxes and Tax Rates" rows end in an extra Local Agreement column (0, or 0.0078 in FY2020).
Cross-check: FY2020 rates agree with `warehouse/tax-rates/` by construction of the same source (not diffed here).
The 2018 report's "Effective Tax Rates" county table did not return a Plymouth row in the text layer; the
FY2016 and earlier reports did (page numbers: FY2010 107, FY2012 101, FY2013 109, FY2015 102, FY2016 106, FY2017 105).

Parser warnings seen in the text layer: (a) Plymouth's FY2014 homestead rate (1.3588) → FY2015 (1.7671)
is a real jump, not a column swap: the FY2015 page header order is Homestead then Non-Residential; check header
order per year anyway. (b) `1,864 .15`-style split numbers occur in the FY2015 property-tax-credit table;
irrelevant for rates but a naive number regex will break there. (c) County pages sometimes split across
two PDF pages (Wells / West Haven, Wallingford fire districts); sub-municipal rows (villages, fire
districts) sit under towns with zeros in the education columns and must be skipped.

### 3.3 Spending per equalized pupil by town

**Not in the Tax Dept reports.** It is published by the Agency of Education (AOE), also fetchable
with `vt:fetch`. Index pages: `https://education.vermont.gov/accountability-data/financial-reports/per-pupil-spending`
(lists reports FY2012 to FY2027) and `.../cost-effectiveness` (lists FY2007, 2008, 2009, 2010, 2014). Base URL for
files: `https://education.vermont.gov/sites/aoe/files/documents/`

| FY | File | Sheet / columns | Town row? |
|---|---|---|---|
| 2007 | `edu-data-cost-effectiveness-comparison-fy2007.xlsx` (93,352 B) | sheet `Fin Data`: LEA ID; School District; FY Ed Spending per EqPup; Equalized Homestead Tax Rate; CLA from PV&R; Actual Homestead Tax Rate | yes (`T156 Plymouth`) |
| 2008 | `…-fy2008.xlsx` (92,996 B) | same | yes |
| 2009 | `…-fy2009.xlsx` (101,618 B) | same | yes |
| 2010 | `…-fy2010.xlsx` (443,911 B) | same | yes |
| 2011 | **not found** (no `…fy2011` file on either index page; `…fy2011.xlsx` 404) | | gap |
| 2012 | `edu-data-per-pupil-spending-fy2012.xlsx` (511,682 B) | sheet `New SpendData12rpt`: District Name; LEA; County; Grades Operated; Town District's Entire Equalized Pupils; FY Equalized Pupils; FY Budgets per Equalized Pupil; Group Rank; State Rank of Budgets; **FY Education Spending per Equalized Pupil** (header typo "Spanding"); State Rank; Act 68 Homestead Equalized Tax Rate; Size Detail | yes |
| 2013–2017 | `edu-data-per-pupil-spending-fy2013.xlsx` … `fy2017.xlsx` (58,264; 530,200; 63,527; 103,157; 103,328 B) | same columns | yes |
| 2018 | `edu-data-per-pupil-spending-fy2018.xlsx` (50,587 B) | same, without the "Town District's Entire…" column | yes |
| 2019 | `FY19%20Cohort%20School%20Spending%20by%20School%20Type%20v2%20Web.xlsx` (55,165 B) (`edu-data-per-pupil-spending-fy2019.xlsx` is 404) | same layout, but **column headers still say "FY 2018"**, and rows are districts: Plymouth is gone; `Windsor Central MUSD 76A` (U076A, PK-6) and `76B` (U076B, 7-12) | **no (district-level)** |
| 2005, 2006 | `…cost-effectiveness-comparison-fy2005/2006.xlsx` 404; nothing else found | | gap |

Header-label bugs to expect: FY2015's budget column is headed "FY 2014 Budgets per Equalized Pupil"; the FY2019
file is headed FY 2018. Take the year from the file/report name, not the header text. The workbook has
two sheets: a printout summary and the data sheet. A multi-section layout puts group sub-headings
("Do not operate a school, tuition all students", etc.) inside the data sheet, so rows are keyed by `LEA` (`T156` = Plymouth).

Plymouth, from those files (AOE education spending per equalized pupil; the tax columns are as published by AOE):

| FY | Ed spending per equalized pupil | Equalized pupils | Budget per equalized pupil | AOE equalized homestead rate | AOE CLA | Actual homestead rate |
|---|---|---|---|---|---|---|
| 2007 | 11,677.97 | n/a | n/a | 1.5135 | 0.8806 | 1.7187 |
| 2008 | 11,485.05 | n/a | n/a | 1.2916 | 0.8114 | 1.5918 |
| 2009 | 11,658.43 | n/a | n/a | 1.2354 | 0.7429 | 1.6629 |
| 2010 | 11,311.17 | n/a | n/a | 1.1385 | 0.9519 | 1.196 |
| 2012 | 12,290.92 | 53.11 | 14,416.04 | 1.2515 | n/a | n/a |
| 2013 | 11,551.16 | 51.25 | 13,552.39 | 1.1786 | n/a | n/a |
| 2014 | 13,558.98 | 49.46 | 15,661.02 | 1.3928 | n/a | n/a |
| 2015 | 17,194.39 | 47.73 | 20,478.88 | 1.8148 | n/a | n/a |
| 2016 | 16,459.75 | 53.87 | 18,128.46 | 1.7227 | n/a | n/a |
| 2017 | 17,059.55 | 52.48 | 19,307.07 | 1.7585 | n/a | n/a |
| 2018 | 18,066.83 | 48.17 | 21,368.47 | 1.7782 | n/a | n/a |

The FY2012–FY2018 "Act 68 Homestead Equalized Tax Rate" is AOE's own equalized rate, not the PVR figure.
They disagree: FY2012 AOE 1.2515 vs PVR "effective" 1.4812; FY2013 AOE 1.1786 vs PVR 1.0874. The FY2010 AOE CLA
(0.9519) also differs from the PVR report's CLA for the same year (95.74). I did not establish why (likely
different CLA vintages). The design's "billed rate × CLA ÷ statewide base" can be built from the PVR table;
AOE's own equalized rate can be used directly. Choose one and name it on the method page.

AOE's tax-rates page now describes the calculation per **weighted** pupil; the files above are per
**equalized** pupil. Check the definition before extending the series past FY2019 or joining it to
`warehouse/tax-rates/`.

## 4. ZIP Code Business Patterns and the ZIP→town crosswalk

### 4.1 ZBP "totals" files

`https://www2.census.gov/programs-surveys/cbp/datasets/<YYYY>/zbp<YY>totals.zip` — all 30 years **1994–2023 returned
HTTP 200** (`curl -sI`), each a zip holding one `zbp<YY>totals.txt` (comma-separated, quoted, CRLF). I downloaded
all 30 and read them. 2024 is not published (no `2024/` data folder; CBP API 2024 → 404).

Columns by era (header names are lower-case except in the 2000 file): 1994–2006 `zip,name,empflag,emp,qp1,ap,est`;
2007–2009 adds `emp_nf,qp1_nf,ap_nf` noise flags; 2010–2016 adds `city,stabbr,cty_name`; 2017 has all of
these; 2018–2023 drop `empflag`. `est` (establishment count) is present in every year. **Vermont rows:** older
files have no state column, so identify Vermont by ZIP prefix `05` plus `, VT` in `name` (1994–2009), or `stabbr=VT` (2010+).
Employment can be withheld (Plymouth 2012 and 2014 show `emp` 0 with a flag).

Plymouth, ZIP 05056 (`est` = establishments, `emp` = employees, March pay period):

| Year | File | Inner file | Cols | Vermont ZIPs | 05056 est | 05056 emp |
|---|---|---|---|---|---|---|
| 1994 | `zbp94totals.zip` | zbp94totals.txt | 7 | 306 | 11 | 113 |
| 1995 | `zbp95totals.zip` | zbp95totals.txt | 7 | 310 | 11 | 113 |
| 1996 | `zbp96totals.zip` | zbp96totals.txt | 7 | 313 | 13 | 138 |
| 1997 | `zbp97totals.zip` | zbp97totals.txt | 7 | 312 | 15 | 192 |
| 1998 | `zbp98totals.zip` | zbp98totals.txt | 7 | 308 | 17 | 148 |
| 1999 | `zbp99totals.zip` | zbp99totals.txt | 7 | 307 | 16 | 150 |
| 2000 | `zbp00totals.zip` | zbp00totals.txt | 7 | 307 | 13 | 160 |
| 2001 | `zbp01totals.zip` | zbp01totals.txt | 7 | 307 | 14 | 164 |
| 2002 | `zbp02totals.zip` | zbp02totals.txt | 7 | 307 | 16 | 195 |
| 2003 | `zbp03totals.zip` | zbp03totals.txt | 7 | 307 | 18 | 250 |
| 2004 | `zbp04totals.zip` | zbp04totals.txt | 7 | 306 | 17 | 269 |
| 2005 | `zbp05totals.zip` | zbp05totals.txt | 7 | 306 | 19 | 227 |
| 2006 | `zbp06totals.zip` | zbp06totals.txt | 7 | 305 | 19 | 219 |
| 2007 | `zbp07totals.zip` | zbp07totals.txt | 10 | 305 | 18 | 208 |
| 2008 | `zbp08totals.zip` | zbp08totals.txt | 10 | 305 | 18 | 214 |
| 2009 | `zbp09totals.zip` | zbp09totals.txt | 10 | 305 | 20 | 184 |
| 2010 | `zbp10totals.zip` | zbp10totals.txt | 13 | 305 | 19 | 167 |
| 2011 | `zbp11totals.zip` | zbp11totals.txt | 13 | 305 | 16 | 154 |
| 2012 | `zbp12totals.zip` | zbp12totals.txt | 13 | 304 | 17 | 0 |
| 2013 | `zbp13totals.zip` | zbp13totals.txt | 13 | 304 | 17 | 162 |
| 2014 | `zbp14totals.zip` | zbp14totals.txt | 13 | 305 | 17 | 0 |
| 2015 | `zbp15totals.zip` | zbp15totals.txt | 13 | 304 | 18 | 139 |
| 2016 | `zbp16totals.zip` | zbp16totals.txt | 13 | 302 | 17 | 99 |
| 2017 | `zbp17totals.zip` | zbp17totals.txt | 13 | 285 | 17 | 159 |
| 2018 | `zbp18totals.zip` | zbp18totals.txt | 12 | 285 | 17 | 153 |
| 2019 | `zbp19totals.zip` | zbp19totals.txt | 12 | 285 | 16 | 149 |
| 2020 | `zbp20totals.zip` | zbp20totals.txt | 12 | 286 | 15 | 134 |
| 2021 | `zbp21totals.zip` | zbp21totals.txt | 12 | 285 | 14 | 138 |
| 2022 | `zbp22totals.zip` | zbp22totals.txt | 12 | 281 | 15 | 146 |
| 2023 | `zbp23totals.zip` | zbp23totals.txt | 12 | 283 | 19 | 175 |

The Vermont ZIP count falls from 302 (2016) to 285 (2017) and ends at 283 (2023): the ZIP list shrank in 2017
(reason not established). Counts are net establishments, not births
or deaths. 1994–1997 are SIC-based, 1998 onward NAICS; the "all industries" total is comparable.

### 4.2 CBP API for ZIPs, years after 2018

`https://api.census.gov/data/<YYYY>/cbp?get=NAME,ESTAB,EMP&for=zip%20code:*&NAICS2017=00&key=REDACTED`
(`for=zip%20code:` and `for=zipcode:` both accepted). Confirmed for single ZIP 05056: 2019 → 16 estab / 149 emp;
2023 → 19 / 175 (same as the files). The older **`<YYYY>/zbp`** API dataset exists only up to 2018
(2018 → 17 / 153). `2024/cbp` → 404. The static zip files already cover 2019–2023, so the API is optional.
(I probed single-ZIP queries; I did not pull a full `zip code:*` list.)

### 4.3 ZCTA ↔ county-subdivision relationship file (2020)

- URL: `https://www2.census.gov/geo/docs/maps-data/data/rel2020/zcta520/tab20_zcta520_cousub20_natl.txt`
  (`HTTP/2 200`, 16,262,349 bytes, last modified 09 Dec 2021). Sibling files in the folder:
  `…_county20_natl.txt`, `…_place20_natl.txt`, `…_tabblock20_natl.txt`, `…_tract20_natl.txt`, `tab20_zcta510_zcta520_natl.txt`.
  `tab20_zcta520_cousub20.txt` without `_natl` is 404.
- Format: pipe-delimited text with a UTF-8 BOM (strip it from the first header name), all states.
- Columns: `OID_ZCTA5_20|GEOID_ZCTA5_20|NAMELSAD_ZCTA5_20|AREALAND_ZCTA5_20|AREAWATER_ZCTA5_20|MTFCC_ZCTA5_20|CLASSFP_ZCTA5_20|FUNCSTAT_ZCTA5_20|OID_COUSUB_20|GEOID_COUSUB_20|NAMELSAD_COUSUB_20|AREALAND_COUSUB_20|AREAWATER_COUSUB_20|MTFCC_COUSUB_20|CLASSFP_COUSUB_20|FUNCSTAT_COUSUB_20|AREALAND_PART|AREAWATER_PART`
- **Overlap is land area only** (`AREALAND_PART` m²). There is no population or housing share column, so the plan's
  "ZIPs ≥ 80 % inside one town" has to be area share: `AREALAND_PART / AREALAND_ZCTA5_20`.
  Population weighting would need the block file `tab20_zcta520_tabblock20_natl.txt` joined to 2020 block counts.
- Vermont rows: 646 (GEOID_COUSUB starts `50`). Uses 2020 subdivision GEOIDs (Alburgh `5001300860` is present).
- Plymouth (`5002756050`) overlaps four ZCTAs:

| ZCTA | Part inside Plymouth (m²) | ZCTA land (m²) | Share of ZCTA inside Plymouth | Share of Plymouth's land |
|---|---|---|---|---|
| 05056 | 104,735,313 | 104,735,313 | **100 %** | 83.7 % |
| 05035 | 5,117,851 | 105,678,129 | 4.8 % | 4.1 % |
| 05149 | 15,260,027 | 109,898,284 | 13.9 % | 12.2 % |
| 05758 | 1,689 | 63,849,424 | ~0 % | ~0 % |

Plymouth town land is 125,114,880 m². So only ZIP 05056 passes the 80 % test for Plymouth.

Caveat: ZBP uses **ZIP codes**, the relationship file uses **ZCTAs** (Census's area approximations of ZIPs).
They match for ordinary delivery ZIPs such as 05056 (both exist) but not for PO-box-only or unique ZIPs. List
the ZIPs with no ZCTA match, and the ZIPs below 80 %, in the importer output.

## 5. Vermont Department of Labor: town-level covered employment

**Yes, it is published at town level.** (Evidence: three files, opened and read.)

- Landing: `https://labor.vermont.gov/economic-data` ("a new home for Vermont economic and labor market
  information"). The old host `https://vtlmi.labor.vermont.gov/` returned **HTTP 503** to `vt:fetch` on every
  attempt this session, so I could not read it.
- Document pages (fetched with `vt:fetch`): `https://labor.vermont.gov/document/vtqcewtowna-g`, `…/vtqcewtownh-r`,
  `…/vtqcewtowns-w`, `…/vtqcewcounty` ("VTQCEW_Town_A-G", "…H-R", "…S-W", "VTQCEW_County"; dated Tue
  17 Nov 2026). The page text does not print the download link, so the file URLs were found by trying likely names:
  - `https://labor.vermont.gov/sites/labor/files/documents/LMI/vtqcew_town_a-g.xlsx` (21,961,208 bytes)
  - `https://labor.vermont.gov/sites/labor/files/documents/LMI/vtqcew_town_h-r.xlsx` (22,563,305 bytes; sha256 `f791d4ffa9fdcc9e…`)
  - `https://labor.vermont.gov/sites/labor/files/documents/LMI/vtqcew_town_s-w.xlsx` (19,483,220 bytes)
  - `https://labor.vermont.gov/sites/labor/files/documents/LMI/vtqcew_county.xlsx` (21,381,108 bytes)
  (`…/documents/vtqcew_town_h-r.xlsx` and `…/doc_library/…` are 404.)
- One sheet per file (`Vt QCEW Town H-R`, and so on). Header, identical in all three town files:
  `publication_date, period_type, yr, qtr, preliminary, area_type, area, ownership, sum_level, industry_code, industry, establishment, month1_employment, month2_employment, month3_employment, average_employment, average_wage, total_wage`.
  `publication_date` is an Excel serial number.
- Content: `area_type` is always `City/Town`; `area` is e.g. `Plymouth town`, `Burlington city`;
  `period_type` is `Quarter` or `Annual`; **annual rows for every year 2000–2025** (checked for Plymouth, Andover, Ludlow),
  quarterly rows through **2026 Q2** (`preliminary` flag); ownerships `Total Covered, Private, All Government,
  Federal/State/Local Government`; `industry_code` `10` = all industries (`sum_level` 0 or 1), then NAICS
  sector/subsector detail. Rows: 254,634 (A–G), 261,042 (H–R), 225,244 (S–W).
- Coverage: **248 distinct areas** across the three files (84 in H–R), including 11 cities and an
  `Unknown or Undefined` bucket; that is fewer than the 255 Census subdivisions, so some gores, grants and tiny towns
  are not published (disclosure suppression is the likely reason; not confirmed). Match to the registry by name
  ("`<Name> town`", "`<Name> city`"); `Essex Junction city` is separate from `Essex town`.
- Plymouth example (annual, `industry_code` 10): 2000: total covered **23 establishments**, 192 average employment,
  average wage 24,618; private 19 / 169. Q2 2026 (preliminary): total covered 31 / 220. These differ from ZBP
  (13 establishments in 2000) because QCEW counts every employer covered by Vermont unemployment insurance,
  including government and non-employer-sized registrations; use one definition per chart.
- Related, not town-level: `vtqcewsize_estab<YYYY>q1.xls` (size of establishment, statewide/county/labor-market area);
  `https://labor.vermont.gov/sites/labor/files/documents/LMI/profile2026.pdf`.

Consequence for the design: "add DOL covered employment only if published at town level" is satisfied.
The importer could add an establishments and average-employment series per town, 2000–2025 annual.

## 6. Secretary of State business registry bulk download (documented only; not accessed)

What the public record says:

- **SoS testimony to House Energy and Digital, 29 Apr 2025** (L. Hibbert, "Transparency and Accessibility of SOS
  Data", fetched with `vt:fetch` from `legislature.vermont.gov`): *"Business Services: Our data is all available to the public,
  without cost. … users can conduct a public search of our records without creating a user profile. In addition to individual records,
  users can download a full data set through a 'bulk data download,' which is updated on a weekly basis."*
  The 17 Feb 2026 Senate Institutions presentation repeats: "A user can do a 'bulk download' currently";
  data feeds "in development".
  URL: `https://legislature.vermont.gov/Documents/2026/Workgroups/House%20Energy%20and%20Digital/Data/W~Lauren%20Hibbert~Transparency%20and%20Accessibility%20of%20SOS%20Data~4-29-2025.pdf`.
- **Where the download is.** In a Jan 2021 public-records reply (MuckRock request 107096, Deputy Secretary of State
  C. Winters) the path is: log in to `https://bizfilings.vermont.gov` → *Main Menu > VT SEC OF STATE ONLINE
  SERVICES > "Bulk Database Download"* → pick a "Business/Registration Type" → "Download" → follow prompts. That reply was about the Data
  Broker registry, whose file came back as Excel. Whether the business-entity bulk file uses the same menu is
  inferred, not confirmed.
- **Login needed: yes** by that path (the public search page needs no account, per the 2025 testimony, which conflicts with the
  2021 reply for the *download*). `https://bizfilings.vermont.gov/` and `/login` are a JavaScript app: `vt:fetch` returned only the 26-byte title
  "Business Services Division". The public pages `https://sos.vermont.gov/business-services` and
  `…/business-services/business-filings` have no mention of the download.
- **File format and fields: not publicly documented.** Nothing I could reach lists columns or encoding. The
  business-starts importer must be written against a real file once the user's saved login is used
  (`browser_vault`, per the plan). Fields the design needs (principal-office address/town, formation date,
  termination date, status, entity type, registered-agent flag) are unconfirmed.
- Third-party summaries disagree (one lists Vermont as no bulk download, another as free weekly with login). Rely on the
  SoS statements above.
- I did **not** log in, create an account or enter credentials. (One slip: I read the public `bizfilings.vermont.gov/login`
  page text once through a generic fetch tool before re-running it through `vt:fetch`; no form was submitted and the
  result is not used here beyond "it is a login/register page".)

## 7. What each later task can take from this file

| Task | Take from |
|---|---|
| 3 (decennial importer) | 2.1, 2.2: URLs, the 49-cell layout, band maps, per-year seasonal codes, GEOID differences |
| 4 (ACS importer) | 2.3: vintages 2009–2024, `B…E`/`B…M` codes, Gini absent in 2009, sentinel list |
| 5 (PEP history) | 2.4: file names, columns, overlap years, `CENSUS2020POP` |
| 6 (tax history + spending) | 3.1–3.3: file names per FY, page numbers, column order, gaps (FY2005–06, FY2011 spending, FY2019+ town spending), image-only years |
| 8 (business import) | 4 (ZBP + crosswalk), 6 (SoS login), 5 (DOL town QCEW, new optional series) |

## 8. How to reproduce the probes

```bash
set -a; . /workspace/.env; set +a            # exposes CENSUS_API_KEY; never echo it
curl -s "https://api.census.gov/data/2020/dec/dhc?get=NAME,P1_001N&for=county%20subdivision:56050&in=state:50%20county:027&key=$CENSUS_API_KEY"
curl -s "https://api.census.gov/data/2020/dec/dhc?get=NAME,P1_001N,H5_006N&for=county%20subdivision:*&in=state:50&key=$CENSUS_API_KEY"
curl -sI https://www2.census.gov/programs-surveys/popest/datasets/2000-2010/intercensal/cities/sub-est00int.csv
npm run vt:fetch -- "https://tax.vermont.gov/sites/tax/files/documents/2010AnnualReport.pdf" --out /workspace/scratch/econ-probe/tax
pdftotext -layout /workspace/scratch/econ-probe/tax/2010AnnualReport.pdf 2010.txt   # split pages on form feed
npm run vt:fetch -- "https://education.vermont.gov/sites/aoe/files/documents/edu-data-per-pupil-spending-fy2012.xlsx" --out /workspace/scratch/econ-probe/aoe
npm run vt:fetch -- https://labor.vermont.gov/sites/labor/files/documents/LMI/vtqcew_town_h-r.xlsx --out /workspace/scratch/econ-probe/dol
```


## 6a. Secretary of State bulk download: what the files look like (added 2026-12-05)

Signed in through the user's saved vault login. `https://bizfilings.vermont.gov/bulk-download` ("Data Download" in the
menu) lists *Weekly Full Data Downloads*, rebuilt every Sunday after 4 am EST (these were created 2026-11-29). Each row's
button POSTs to `https://api.bizfilings.vermont.gov/api/DataSales/bulkdownloadfile/<category>` and the page saves the
response as `<category>.xlsx`. Eleven business files were downloaded to `/workspace/scratch/sos-download/` (about 110 MB,
all valid zip/xlsx, sizes match; sha256 in `MANIFEST.json` there): Domestic and Foreign LLC, Domestic and Foreign Business
Corporation, Domestic and Foreign Nonprofit Corporation, Domestic and Foreign Mutual Benefit Enterprise, Partnerships,
Limited Liability Partnership, Assumed Name. UCC, lien, debtor and data-broker files were not downloaded.

Columns (entity files): RecordNumber, FileNo, BusinessType, BusinessName, NaicsCodes, PrincipalOfficeAddress1/2/City/State/
ZipCode, MailingAddress1/2/City/State/ZipCode, ForeignJurisdictionState, RegisteredAgent, AgentAddress1/2/City/State/Zip,
DateOfIncorporation, BusinessStatus, LastAnnualReportDate, TerminationDate, FiscalYearMonth, TermDate, DissolvedDate,
SubType. Assumed Name has no agent columns and adds ExpirationDate. Dates are ISO strings.

Things the importer must handle:
- Inactive records go back decades (assumed names from 1979, a foreign corporation from 2003), so closures are in the file.
  How far back coverage is complete is not yet known; check the count of formations per year before trusting early years.
- `BusinessStatus` includes values such as "Active - In Good Standing", "Inactive - Expired" and "Inactive - Administratively
  ..." (cut off in the first look): administrative dissolutions are the missed-annual-report closures the design warns about.
- For Foreign entities, `DateOfIncorporation` is the home-state date (a Verizon record shows 1903), not when it registered in
  Vermont, and the principal office is usually out of state. Foreign files are not a clean measure of Vermont starts; the
  Foreign files should count only for a Vermont principal-office town, and the formation date needs a caveat or exclusion.
- Assumed Name records are trade names, which is where sole proprietors appear. This partly closes the "sole proprietors never
  register" gap in the design. Registration date is `DateOfIncorporation`, the end is `ExpirationDate`.
- Data quality: zip codes with a letter O instead of a zero ("O5482"), city names in mixed case or misspelled, village names
  in place of town names. The town match needs the village-to-town map and ZIP as a second key.
- Raw files are not committed. They are xlsx (Git LFS in this repo) and about 110 MB; Task 8 should commit only aggregated
  counts and record the source hashes from `MANIFEST.json`, unless the user asks for the raw files to be kept.
