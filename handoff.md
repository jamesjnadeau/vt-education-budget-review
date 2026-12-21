# Handoff — 2026-11-27

Where the project stands and what to do next. Written for whoever picks this up cold, person
or agent. The [README](README.md) describes the system; this describes the moment. Earlier
versions (2026-10-22, 2026-11-22) are in git history.

## State in one paragraph

The pipeline is built and runs end to end: registry sync, validation, parameter tracking,
engine, site. The warehouse holds AOE's education spending, pupils and tax rates for every
town for FY2023–FY2026, ADM by resident district, Act 127 subgroup counts by town, and Census
land area. All twenty Act 170 groupings are transcribed. FY2025 parameters are 27/27
countersigned (`status: verified`, 2026-11-29; seven FY2025 golden fixtures). FY2026 parameters are 25/25 verified
and countersigned (`status: verified`, 2026-11-25; the two yields and the nonhomestead rate were
re-cited to 2025 Acts No. 24, Sec. 1 and re-signed 2026-12-21, audit item E7). FY2027 is 27/27 countersigned and
`status: verified` (2026-12-19; six FY2027 golden fixtures).
FY2028 has a draft file: yields and nonhomestead rate carried as the December 1 forecast,
all 25 entries countersigned 2026-12-19; the excess spending base is not on file
(`docs/fy2028-signoff-worksheet.md`).
The engine models the Act 127 tax-rate transition (2024 Acts No. 84, Sec. 3, as amended by
Act 183) and reproduces the Tax Department's published FY2026 district rate for 86 of the 97
districts that match one-to-one. Before the transition was modelled, it reproduced 51. Six
golden fixtures pass, and none is marked as a known disagreement.

## Done since the 2026-10-22 handoff

- **Act 127 transition committed** (`88c0748`). Parameters `tax.transition.phase_out_share`
  (0.8) and `tax.transition.rate_floor` (1.00) are in fy2025–fy2027 with citations, and the
  statute snapshots are in `model/statute/2026-10-22/`. Addison Central's `known_disagreement`
  block is gone. Champlain Valley, Mt. Abraham and Colchester fixtures were added. See
  [docs/act-127-transition.md](docs/act-127-transition.md).
- **Three-place rounding of the FY2026 decrease confirmed** (2026-11-27). The Tax Department
  rounds FY2025 decrease × 0.8 ÷ SA to three places. That is the reading that reproduces 86
  of 97. The literal reading of the amended text reproduces 57. It is a Department convention,
  not statute text, so record the source of the confirmation (letter, email or contact) in
  `docs/act-127-transition.md`.
- **FY2026 countersigned** (`c779964`, 2026-11-25). The corrected statewide adjustment of
  0.7236 is in, cited to `intake/tax-rates/fy2026/`.
- **CI on `main` is green.** The site type errors were fixed in `b270df4`, and the last two
  Validate runs on `main` (2026-11-26, 2026-11-27) passed.
- **Grouping combined totals** use AOE's stated education spending for members without a
  usable budget (`5727484`). Group 11 is still the exception (below).
- Resident journey pages (town, district, union, grouping), the grouping combiner page, and
  rate notes and source lines on the pages all landed on 2026-11-21 through 2026-11-25.

## Open findings, in the order they block things

1. **Countersign FY2027.** `fy2027.yaml` is 27/27 verified and still `status: draft`. The
   Act 73 contingency (did not fire; pre-repeal prekindergarten weight governs) and the
   yield-act figures ($9,401 / $12,960) were already settled; the statewide adjustment,
   0.7033, was entered 2026-11-27 from the Department's FY2027 rate table, now on file at
   `intake/tax-rates/fy2027/`. James countersigned 24 entries 2026-12-07 (none awaiting; see the Sign-off
   section of `docs/fy2027-signoff-worksheet.md`). Six FY2027 golden fixtures were added
   2026-12-19, and `tax.excess_spending_capital_reserve_multiplier` was re-cited to
   24 V.S.A. § 2804(b) and re-signed the same day, so `fy2027.yaml` is now
   `status: verified`. **Done.** (The rate tables for FY2020 to
   FY2027 are in `warehouse/tax-rates/`; `tax-rates:import` reads every year on file. The
   `/my/` pages show any of those years; the combiner and budget pages stay on FY2026.)
2. **Billed-rate rounding.** The Department divides by CLA ÷ SA rounded to four places, and
   the engine divides by the unrounded quotient. The fixtures allow one unit of error in the
   fourth place and say why. Two billed rates miss by slightly more and are left out of
   their fixtures with a comment: Williston (Champlain Valley) and Colchester. Now that the
   Department's three-place convention for the transition is confirmed, decide whether the
   engine should also follow its four-place convention here (then the fixtures can tighten to
   exact) or stay with the statute as written.
3. **Sec. 3(e) income percentage.** `incomeBasedRate` does not yet apply the transition
   decrease to households claiming the income adjustment.
4. **11 residual districts.** Listed with likely causes in
   [docs/act-127-transition.md](docs/act-127-transition.md): Norwich and Hartford (likely
   excluded spending), four possible Sec. 3(g) successors, Canaan, and four modified or
   high-school unions published *above* the chain. None has a fixture, and each needs a reason
   read from a document before it gets one.
5. **No membership fixture.** Every passing fixture starts from AOE's published weighted ADM.
   Reproducing that number from raw ADM and the § 4010 weights needs AOE's weighted long-term
   membership report with grade-band inputs, which is not on file.
6. **Group 11 still has no combined total.** `/groupings/11/` is the only grouping page that
   still shows "Combined total not computed". Act 170 lists "Essex North Supervisory Union"
   (`su/essex-north`) as a member. It is a supervisory union, not a district, so AOE states
   no spending for it. Its districts, Canaan and Northeast Kingdom Choice, are already
   members, so filling the gap from them would double-count. Decide whether to drop that
   member from the computation, treat it as a non-district, or leave it as a labelled gap.

## Housekeeping

- **Real-artifact tests skip on an unfetched LFS pointer** (`tools/src/lfs.ts`, `isFetched`).
  A fresh clone's `npm test` is clean without `git lfs pull`. CI still runs them: its LFS
  fetch fails the run if any intake spreadsheet is still a pointer.
- `npm run coverage` points at `tools/src/cli/coverage.ts`, which does not exist. Fix the
  script or remove it.
- **Dead collector source URLs.** Issue #71 is the single tracker; the twelve earlier
  weekly issues were closed into it on 2026-11-27. The real work is finding where each
  district moved its budget page, which unblocks budget collection. The weekly workflow
  comments on the oldest open `dead-link` issue instead of opening a new one, and uses one
  fixed PR branch (`liveness/weekly`).
- **The `Test` org ID in AOE's `independentSchools` and `organizations` endpoints is the
  project owner's own test record**, confirmed 2026-11-27. The sync's placeholder warning
  about it is expected and correct (`registry/placeholder.ts` skips it); it is not an
  upstream error and needs no report to AOE.
- **Registry-sync warnings that a supervisory union "is not present in this snapshot"** for
  `academy/*` (PA002-PA005), `techcenter/central-vermont-career-center` (TE004) and
  `state/woodside-juvenile-rehabilitation-center` (SC001) are expected, confirmed
  2026-11-27: the academies are private, career centers are technical education, and SC001
  is treated as an independent school for reporting. They have no supervisory union by
  design, so there is nothing to report to AOE. The warning is noise for these types.
- **SU099 (Department of Corrections) and HE001 (University of Vermont)** on AOE's
  supervisory-union endpoint are not part of financial calculations; they are records AOE
  uses for other purposes. Confirmed 2026-11-27. The sync's "deliberately not tracked"
  entries for them are correct and need no report to AOE.
- The VLC's redrawn Act 170 committee roster is still unobtained.
  `intake/vlc-act170/README.md` has the contact and the leads.
- **Fetching State sites from the container.** On 2026-11-27, `curl` reached
  `tax.vermont.gov` when given a browser User-Agent; the default one gets a 403. Earlier
  sessions saw the outbound proxy's certificate chain rejected by `npm run vt:fetch`'s pinned
  chain, and that is untested since. `git lfs` is not installed in the image; a user-level
  binary in `~/.local/bin` works, and without it a new intake spreadsheet would be committed
  as a plain blob.

## Group compare pages, stage 1 (2026-12-09, branch `site/group-compare`, not pushed)

**Shipped.** A compare page for each of the 18 committees (`/groupings/<n>/compare/`; groups 6
and 16 have no committee, so no page), one CSV each (`site/public/data/groupings/<n>-compare.csv`),
and a coverage report at `/admin/compare-coverage/`. Code: `tools/src/compare/*`,
`registry/compare-rows.yaml`, `registry/joint-districts.yaml`, `site/src/lib/compare.ts`, and
the pages `site/src/pages/groupings/[number]/compare.astro`, `admin/compare-coverage.astro`.
Rebuild: `npm run build:data`, then `cd site && npm run build && npm run check`.

**Stage 2 needs (see the stage 2 section below for what is loaded).** Seven rows were `not_loaded` when stage 1 shipped: Course
Enrollment, Chronic Absenteeism, Student Information (graduation), Exclusionary Discipline,
Student Characteristics, Staff Information (pupils per teacher), Assessment (the spec moves it
to stage 3). The spec's "Stage 2 findings" says how to show them. The stage 2 plan it names is
committed (`docs/superpowers/plans/2026-12-09-group-comparison-stage-2.md`).

**Open for the owner.**
- (a) Isle La Motte Elementary (PS148) has no district. It counts in the group 19 total only.
- (b) Stowe Middle/High (PS287) has no district. The SBE final report (2018-11-28) and the
  Lamoille South UUSD Articles say the forming districts "shall cease all educational
  operations on July 1, 2019". So Lamoille South UUSD ran it in 2019-20, not the Stowe School
  District. No correction written; the registry has no Lamoille South UUSD district.
  Evidence: `intake/closed-schools-2020/ps287-stowe-middle-high/`.
- (c) Fixed with cited documents: PS035 Black River to Ludlow-Mount Holly UUSD (a 2017 State
  Board item plus a 2020 news article) and PS002 Addison Central to Addison Northwest UUSD
  (one newspaper sentence). Both are thin; a town report or minutes would be stronger.
- (d) Eight tax cells are blank: four members with no town list, four with a town the tax
  table lists under another name. `TAX_NAME_ALIASES` (`tools/src/combiner-data.ts`) would fill
  three: Bennington ID (group 4), Bradford ID (group 10), Barton ID (group 12). Mount Mansfield
  (group 13, "Underhill Town") would stay blank. You said no aliases, so none were added.
- (e) Tax rows are FY2026; spending is FY2025 to FY2027 per member. The spec said show FY2027
  rates beside FY2027 spending. The plan kept FY2026 (`warehouse/tax-rates/fy2027.yaml` exists).
- (f) The spec disagrees with itself: its group-cell table says a rate with no counts is "not
  totaled"; its brief and line ~412 say a low-to-high range. The page shows the range.
- (g) FY2027 spending may be a warned budget. Done in fix round F1: the spending source label now says
  the budget's status in plain words (see (k) below).
- (h) With no usable earlier year, the "same count" row has no reason code. Not reached today.
- (i) The page shows a source label and a year under each figure, but not the file path or a link
  per figure. The spec's Done list says "links to its source and year". The file path and sha256 are
  in the CSV only. Decide if the page should show them.
- (j) The spec's "full series ... in an expandable trend under the row" is not shipped. The CSV
  has only 2025-26 and the comparison year.
- (k) The budget status now appears in the spending source label: approved, warned ("the budget
  voters were asked to vote on; we have not checked the result"), proposed, or year-end spending.
  State-stated (AOE) figures keep their label. 18 cells are warned, 1 approved, 97 are AOE-stated.
- (l) 10 of 17 groups show "not totaled" for spending because their members' figures are for
  different fiscal years.
- (m) Only groups 12 and 14 were read aloud by a person. The other 16 pages use the same strings.
  The 390px and print layouts were not checked by anyone independently.

**Departures from the plan** (all in the ledger): spending cells carry their own source; the
CSV `note` carries the reason in words; a group cell can say "includes a school with no
district yet"; each page links the AOE dashboard; `site/tsconfig.json` `include` was edited;
Task 8 fixed two schools, not three.

## Group compare pages, stage 2 (2026-12-09, branch `site/group-compare-stage-2`, not pushed)

**Added.** Seven rows replace two of stage 1's `not_loaded` rows (Chronic Absenteeism and
Student Information). The compare pages now show, for the 18 groups:

- Missed 10% or more of school days: 2025-26 and 2018-19, by district, built from each school's
  counts. Plus 2025-26 by supervisory union, from the state's own union rows, in one cell across
  the districts that share the union.
- Share of school days in school (attendance) and finished high school in four years
  (graduation): 2025-26 and 2018-19, by supervisory union, with each school's own percent listed
  under it. Group cells say "not totaled", because percents are not added up.
- The page and the CSV carry a source file and a year for each figure. Files:
  `intake/aoe-ved/2026-chronic-absenteeism/` and `intake/aoe-ved/2026-student-information/`
  (each with `provenance.yaml`, `README.md`, `rows.csv`); `registry/compare-suppression.yaml`
  records what each file says about withheld values; `registry/compare-rows.yaml` holds the rows.
  Code: `tools/src/compare/{chronic-read,student-info-read,unions,measure-rows}.ts`, wired through
  `build.ts`, `rollup.ts`, `csv.ts`, `tools/src/cli/build-data.ts`; wording in
  `site/src/lib/compare.ts`; display in `groupings/[number]/compare.astro` and
  `admin/compare-coverage.astro`.
- Still `not_loaded` (no current public file; see "Still not loaded" below): Course Enrollment,
  Exclusionary Discipline, Student Characteristics, Staff Information (Assessment was loaded in stage 3). Truancy and promotion are left out on purpose (mostly withheld).

**Withheld chronic absence, and why no ranges.** In `site/src/generated/group-compare.json`, the
2025-26 district row has 116 member cells in the 18 groups: 53 `value`, 47 `withheld`, 16
`no_school`. So 47 of the 100 districts that have a school that year are withheld (a district is
withheld when any one of its schools is hidden). For 2018-19 the same row has 48 `value`, 51
`withheld`, 15 `no_school`, 2 `not_published`. At group level the 2025-26 district row has 1
`value` (group 11), 1 `hidden` (group 14) and 16 `cannot_be_totaled`.
The file's own note says it is "heavily suppressed" and gives no rule. It publishes counts of 0
or 12 and up, never 1 to 11, but a hidden school row does not mean 1 to 11: in 123 union-years
with one hidden school and a published union total, the gap between the union total and its
published schools was 12 or more in 74. A range from that pattern would be wrong, so a hidden
figure says it is withheld and no more. A hidden figure is also never worked back out from a
union total minus its schools, or from a count and a percent. The Student Information file has
percents only, so there is nothing to bound there either. `registry/compare-suppression.yaml`
holds this. Add a range only when a later file states a rule or its pattern supports one.

**Stage 3 (assessment) needs.** The decisions are in the spec ("Stage 3 decisions") and the plan
is `docs/superpowers/plans/2026-12-09-group-comparison-stage-3.md`. In short: the Assessment
2026 file is 98 MB and its raw copy is not kept (address, size and sha256 are recorded, with a
small extract and a command that rebuilds it); English and math, all students, "proficient" and
above, grades 3 to 9 added from counts; comparison year 2023-24. The 2023-24 figures are a
narrow range (that file gives percents to two decimal places), by supervisory union only, with
no school figures; 2025-26 is shown both by district (from school counts) and by supervisory
union. (Written before stage 3 was built; the stage 3 section below says what was built.) It needs `registry/compare-suppression.yaml`
to get an Assessment entry, and a reader that stops on a pattern it has not seen, as the two
readers above do.

**Checks run (2026-12-09, no fetch, on HEAD 340a542 plus this file).** `npm run validate`: 0
errors, 1 warning (parameters-unverified, existing). `npm run typecheck`: exit 0. `npx vitest
run`: 150 files, 2234 passed, 15 skipped. `npm run build:data`: exit 0. `cd site && npm run
build`: 3830 pages built. `npm run check`: 0 errors, 0 warnings, 13 hints. On the built pages
of all 18 groups, each of the seven rows has no empty cell and a source line with a file link
and a year (126 rows checked, 0 failures). Not done: a read-aloud of the new wording, and the
390px and print layouts.

**Open questions for the owner.**
- **I1. Six schools sit under a union id whose 2018-19 figure left them out.** The page places a
  school by today's district, and the state's 2018-19 union row was for the union it was in then.
  Cabot (group 10) and Twinfield (group 20) are listed under Caledonia Central (SU009, 94.3%);
  they were in SU041. Arlington Memorial and Fisher (group 4) are listed under Southwest Vermont
  (SU005, 92.97%); they were in SU060. Sheldon (group 17) is listed under Franklin Northeast
  (SU020); it was in SU021. Lincoln Community School (group 9) is listed under Lincoln (SU070,
  "not published"); it was in SU001. The code does what the brief says. A reader may take the
  union percent to include those schools.
- **I2. Some 2018-19 attendance figures are hard to believe.** Mount Mansfield (SU012, group 13)
  is 100% for the union and for all nine of its schools; its 2019-20 school figures are about 0.94 to 0.98 (the union is 0.958).
  Montpelier Roxbury (group 20) is 63%, with schools at 40% and 45%. Eleven school rates are
  exactly 100% (Cabot and Twinfield among them). They are shown as the file gives them. Decide
  whether to show them, add a note, or hide them.
- **I3. Holland (group 12).** Its 2018-19 chronic absence cell says "No school of its own that
  year", but the group cell counts Holland Elementary, placed by today's registry. The same
  placement occurs for Underhill ID (group 13), Stowe Middle/High (group 15) and Isle La Motte
  (group 19); those cells do not say anything false.
- **Departures from the plan.**
  - Task 4 reader: the real file's 2004-2006 rows have a null `SupervisoryUnionIdentifier` and a
    union percent (309 PS and 1 PI rows in 2004, 310 PS and 1 PI in 2005 and 2006; the same for attendance and for four-year graduation). The plan's rule would throw on them.
    The reader keeps them as school rows with no union value; a null id after 2006 still throws.
    So 2004-06 never appear in the years list.
  - Task 6, a school with 0 absent and 0 not absent (0/0): it has no rate and is `not_published`.
    A district whose counts sum to 0 is `not_published`; a group total that holds one is
    `not_totaled`; a 0/0 union row is `cannot_be_totaled`. In the real data this is PS036
    (group 10) and PS057 (group 15) in 2018-19. The page wording for it ("Not published") is
    loose, since it means no pupils were counted.
  - Task 6, `orderColumns` in `site/src/lib/compare.ts` was rewritten: the old search put Jay and
    Westfield apart inside North Country's 14-member union cell and the build failed on group
    12. The new one keeps nested shared cells next to each other. `site/tsconfig.json` `include`
    was edited again.
  - Minor, in the ledger: the CSV matches rows by position; the 0-pupil school check infers a
    0-pupil school; three or more groups are joined differently on the page and in the CSV; the
    union-row CSV line carries member district names; wording added outside the brief ("See its
    supervisory union", "...for this school.", "...all of the schools in this group").

## Group compare pages, stage 3 (2026-12-09, branch `site/group-compare-stage-3`, not pushed)

**Added.** Six rows replace the last `not_loaded` Assessment row: share of pupils at or above the
state's "proficient" line, all students, grades 3 to 9 added as counts. English/reading and math, each
by district for 2025-26, by supervisory union for 2025-26, and by supervisory union for 2023-24
(basis `after_pandemic`; 2018-19 is not used because the test changed in 2023). Code:
`tools/src/compare/{assessment-extract,assessment-read,assessment-rows}.ts`,
`tools/src/cli/assessment-extract.ts`; rows in `registry/compare-rows.yaml`; wording in
`site/src/lib/compare.ts` (`rowCellText`).

**The full state files are not kept** (owner's decision, spec decision 14). `warehouse/aoe-assessment/`
holds a small extract per file year and `sources.json` (address, size, sha256 of each download).
The full files were saved outside the repo in `/workspace/scratch/assessment/`; that folder may be
gone, and the hashes in `sources.json` are the record. To check or rebuild an extract:
fetch the file with `npm run vt:fetch -- <url> --out <dir>` and run
`npm run compare:assessment-extract -- --year <y> --file <path> --url <url> --page <page>`
(commands in `warehouse/aoe-assessment/README.md`). It stops if the hash differs from `sources.json`.
Downloads: 2026 `rows.csv` 98,264,493 bytes sha256 263406663117...; 2024 `Assessment 2024.zip` (the
state's name; `vt:fetch` saved it as `Assessment_2024.zip`, the name in `sources.json` `download.name`)
20,280,442 bytes sha256 57ba53f7d7b8.... The 2024 sheet has 645,000 rows: the extractor runs with
`--stack-size=50000` (~22 s, 1.4 GB). `npm run build:data` and the tests read only the extracts.
`npm run validate` skips `warehouse/aoe-assessment/sources.json` (not a budget record).

**Numbers.** 2025-26 district rows (English): 58 member cells `value`, 42 `withheld`, 16 **Owner's decisions (2026-12-09, after the whole-branch review).**
- *Rounding rule for 2023-24: it stays cut off **or** rounded.* Every 2024 percent fits a count that
  is cut off to two places (cut-off alone matches all 3,150 usable figures; rounding alone misses
  692), but the reader keeps the plan's rule, so ranges can be a few pupils wider than cut-off alone
  (North Country English: 491 to 501 of 1,235; 496 to 501 on cut-off alone). The words no longer
  say "rounds": the page note is "The state's file for that year gives percents to only two decimal
  places, like 0.43 for 43%, so we show the lowest and highest they could be"; the CSV note is "the
  state's file gives percents to two decimal places (like 0.43 for 43%)" and its `range_reason` is
  "two decimal places in the state's file". The note id stays `rounded_in_source`.
- *Both fingerprints.* `SourceRef` has an optional `extract_sha256`, set only on the six test rows.
  Their `sha256` stays the full download's. The page line prints the label (with the full file's
  fingerprint) as text, then links "the part we use" to the extract with the extract's own
  fingerprint. The CSV has a 12th column, `extract_sha256`, at the end: on test lines it is the
  extract's hash (`file_sha256` is the full download's); on every other line it is empty.
- *Source line.* It names the school year, the state's dataset page (`document_page`) and the file
  by the state's name for it, taken from the last part of `source_url` (`Assessment 2024.zip`,
  `rows.csv`); `sources.json` is unchanged. E.g. "Source: Vermont Education Dashboard: Assessment
  2023-24 (Agency of Education), https://education.vermont.gov/document/vermont-education-dashboard-2024-dataset-assessment;
  full file Assessment 2024.zip, file fingerprint (sha256) 57ba53f7d7b8…; the part we use, file
  fingerprint (sha256) 94ee27706a6b…."
- *Why a district and its whole supervisory union differ (2025-26).* A property of the state's
  file, not of our code. The file has a row per supervisory union (school id `null`, school value
  `***`) whose figures are the union figures printed on its schools' rows. A union's "Number of
  Students Tested" is never below the sum over its schools' rows: of 476 (union, test) pairs with
  no hidden school, 259 are equal and 217 are higher (941 pupils in all, up to 60 for one test).
  Where no union row is hidden, the union rows add up to the state total (e.g. English grade 9:
  5,503 = 5,503) while the 276 school rows add up to 4,861 with one school hidden. All 276 schools in the file are in the
  extract and the registry, and no union shows two figures. So the extra pupils are on no school's
  row; the file does not say who they are. Of 32 district-and-whole-union pairs with a figure on
  both rows, 26 differ at one decimal, each because the union counts 2 to 17 more pupils (e.g.
  Saint Johnsbury English 166/356 vs 167/365). The page now says, under the test-result note: "The
  state's figure for a supervisory union counts some pupils who are not listed under any of the
  union's schools, so a district and its union can show different test results."
- *Still open:* three unions' own rows in the 2025-26 file also have grade 9 pupils that none of
  their schools' rows have (Kingdom East 278, Bennington Rutland 310, Saint Johnsbury 212, English
  and math added). The union figure is taken from the schools' rows, so it leaves grade 9 out for
  these three, while the union row's note says "Grades 3 to 9".
- *Spec correction (earlier).* Decision 15 said 26 of 1,300 school percents match no whole count. Not
  true of the committed extract (all 1,300, and all 1,876 union percents, match). The spec, plan and
  `registry/compare-suppression.yaml` were corrected. 26 school figures do have 0 tested and 0 percent;
  the reader returns 0 of 0 and the rows never divide by it.

**Checks run (2026-12-09, no fetch, on a9ac01a plus this file).** `npm run validate`: 0 errors, 1
warning (parameters-unverified, existing). `npm run typecheck`: exit 0. `npx vitest run`: 153 files,
2350 passed, 15 skipped. `npm run build:data`: exit 0. `cd site && npm run build`: 3830 pages built.
`npm run check`: 0 errors, 0 warnings, 13 hints. `ls site/dist/groupings/*/compare/index.html | wc -l`:
18. On the built pages: 108 test source lines (6 per page), each with both fingerprints and no
`Assessment_2024`; 71 range cells carry the two-decimal note and none says "rounds"; the new
sentence is on all 18 pages; the 18 CSVs have 1,038 lines for the six rows, each with an
`extract_sha256`. The whole-branch review (`c0c0f37..92db283`) recomputed every district, union and
group cell from the extracts and the registry with 0 mismatches, found no blob over 1 MB and no
full state file in any commit, and `model/` unchanged.

hanged from the plan's table:* the rounding note reads "The state's file for that year rounds
  its numbers, so we show the lowest and highest they could be" ("this year's" could be misread).

**Still not loaded:** Course Enrollment, Exclusionary Discipline, Student Characteristics, Staff
Information. `vt:fetch --links` now exists and found the files (2026-12-21), and the answer is that
there are no current public files: Staff Information is `StaffInformation.xlsx` (school years 2004 to
2021), Exclusionary Discipline is `ExclusionIncidentType.zip` (2018 to 2021, posted 12-30-21), Student
Characteristics is `Student_Characteristics_2021_05_11.zip` (posted 11-05-21; not opened), and Course
Enrollment's dataset page has no file. The owner decided (2026-12-21) not to import 2021 snapshots. The
compare pages say "No current figure. The state has not posted a current public file for this." A
draft request to AOE is PR #199 (`docs/letters/2026-12-aoe-equity-data-request.md`, not sent). Import
work resumes when AOE sends or posts current files.

## How to check this handoff's claims

Results as of 2026-11-27 on `fix/typecheck-test-files`, without `git lfs pull`:

```bash
npm run typecheck                             # clean
npx vitest run model/src/goldens.test.ts     # 42 passed, 0 expected fail
npm test                                      # 1278 passed, 33 skipped, 0 failed (before build:data)
npm run validate                              # 0 errors, 22 warnings (LFS pointers)
npm run params                                # FY2025 27/27, FY2026 25/25, FY2027 25/25 verified; FY2028 25/25 signed, draft
gh run list --branch main --workflow validate.yml -L 3   # latest: success
```
