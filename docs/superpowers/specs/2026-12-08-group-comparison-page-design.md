# Design: side-by-side comparison page for each merger group

Status: draft, awaiting owner approval. Revised 2026-12-08 after a builder check; owner decisions recorded below.
Revised again 2026-12-08 after a review against the repo: roll-up by school year, shared supervisory
unions, the pupil cross-check, cell states mapped to the four kinds of blank, and corrected facts.
Three points needed the owner's confirmation; the owner settled withheld values (Decision 4)
and the earlier year (Decision 5) on 2026-12-08, and one remains (see "Open for the owner").
Date: 2026-12-08
Branch: `site/group-compare`

## Why this exists

The Agency of Education (AOE) is buying a set of merger-planning tools. The request for
proposals (RFP, "District Improvement and Merger Tools", rev. 2026-08-10) asks a contractor
for quality rubrics, an equity index, a foundation-formula calculator, a budget tool, a
staffing tool and a scenario platform. AOE's 2026-10-23 memo to merger facilitators is reported
to say a partner is chosen and the tools are due late February or early March 2027. The merger
committees' final reports are due 2027-09-01.

**Source status.** Neither the RFP nor the memo is captured in `intake/` yet, and the news log
through 2026-10-25 records no award. The builder captures both with `npm run vt:fetch` (or records
that they cannot be found) before any page text mentions the state's tools. Until then this
paragraph is background for contributors, not a citable fact.

This site cannot and should not copy those tools. What it can be is the place a committee
member or a resident goes to see the facts for their own group, in plain words, with every
number traceable to its source and every gap labelled honestly. That is what the project
owner wants: **a better source of information and a better experience for merger committees
and residents than anyone else could build.** What a state vendor is unlikely to give them:

- **Independence.** We show the state's figures and say where our math differs.
- **Shows its work.** Every number carries its source. A number with no verified source
  stays blank. It is never guessed.
- **Plain language.** AGENT.md requires a 5th-grade reading level for everything public.
- **Local.** A group, its members and (later) a resident's own town, on one page.

Work order the owner chose: **A** (this document), then **C** (resident lens), then **B**
(what-if scenarios). C and B get their own design conversations. They are out of scope here.

## What A is

For each merger group the site already lists, a dedicated page at `/groupings/<n>/compare/`
that puts every member side by side on the measures AOE publishes in the **Vermont Education
Dashboard** (VED), plus the spending, enrollment and tax figures the site already holds. The
group's page links to it with a short summary. Members are the lines of the committee's roster
(`reassignment.committees[].roster[]`), the same list the group page already shows; the act's
original group lists differ for most groups and are not used here.

```
Group 7 — compare members                      [Print] [Download table (CSV)]
                              Member A    Member B    Member C    Whole group
Who goes here
  Pupils who live here           830         470         140        1,440
  Pupils in its own schools      812         455         133        1,400
    (count on Oct. 1, 2025)
  Same count, fall 2019          901         470         160        1,531
    (before the pandemic)
Staff                             (shared: Member B and C are in one supervisory union)
  Pupils per teacher            11.2       ⟵ 8.9, whole union ⟶     not totaled (why)
How students are doing
  Missed 10%+ of school days     18%         22%     withheld:     between 17.6%
                                                     0% to 8.3%    and 18.4%
Source line under every row (file, year) · "Not published by the state" rows marked
```

The staff and attendance rows are illustrations. They ship in later stages (see Decision 3).

## Goals

1. Every group the group page shows gets a compare page. Members are columns, measures are
   rows, a group column is shown only where it can be computed honestly.
2. Every cell traces to a named VED file and school year, or to an existing warehouse
   source. The source appears on the page.
3. Gaps are named, not hidden. Every empty cell is one of the states in "Cell states" below,
   each mapped to the four kinds of blank in `model/src/types.ts` (or marked as not a blank),
   and explained in plain words.
4. A committee member can print the page, send its link, and take the table into a
   spreadsheet.
5. Re-running the pipeline with next year's VED files updates the pages with no code change.
   (The 2026-dated files on data.vermont.gov were refreshed 2026-11-20 to 2026-11-23; when the
   next school year lands is not stated anywhere we have captured.)

## Non-goals

- No resident view (that is C) and no scenario modelling (that is B).
- We do not build the state's equity index and do not claim to. The RFP leaves its method to
  the vendor. We sort rows under the four headings the RFP names (access and opportunity,
  outcomes, supports, resources) because that is the state's likely vocabulary, and we say
  that the sorting is ours. On the page each heading gets a plain label first, with the state's
  term in smaller type under it (see "Plain words").
- No data the Dashboard does not carry. Items the RFP lists that the VED lacks (work-based
  learning, extracurricular participation, access to mental-health support, whether a
  multi-tiered system of support is in place) appear as "the state does not publish this"
  rows, so a reader sees the gap and does not assume we missed it.
- No live fetching at page-view time. Data comes through the normal pipeline.

## Anti-goals (a failure even if it technically works)

- **No score, rank or colour verdict on a district**, and no "merge" or "don't merge"
  signal. Side by side, not better or worse.
- **No averaged ratios.** A group's pupils-per-teacher is never the mean of its members'
  ratios. It is computed from counts, or it is not shown.
- **No double counting.** A school or a supervisory union is counted once in a group total,
  however many member columns show it.
- **Nothing that looks official.** The page says it is not an AOE or State Board tool.
- **No blank that hides a reason.** A withheld small number is not shown as zero or as a
  missing figure.

## Constraints from the repo

- AGENT.md: all public text at a 5th-grade level, with a plain-words gloss the first time a
  legal or technical term appears (glossary links via `site/src/lib/glossary.ts`).
- AGENT.md: anything from `*.vermont.gov`, which includes `education.vermont.gov`,
  `data.vermont.gov` and `datacollection.education.vermont.gov`, is fetched with
  `npm run vt:fetch`, not a browser or a general fetch tool.
- **Finding the files.** Five of the nine VED datasets are on data.vermont.gov, and its search
  API can be read with `vt:fetch` today (JSON is saved raw):
  `npm run vt:fetch -- "https://data.vermont.gov/api/search/views.json?q=Vermont%20Education%20Dashboard" --out <dir>`.
  On 2026-12-08 it listed:

  | Dataset | data.vermont.gov ID | Rows last updated |
  |---|---|---|
  | Enrollment 2004-2026 | `3y6q-qqc7` | 2026-11-20 |
  | General Assessment 2026 | `5z63-tfni` | 2026-11-20 |
  | Chronic Absenteeism Download | `u4te-7p3s` | 2026-11-23 |
  | Student Information | `fjrz-5mmw` | 2026-11-23 |
  | Organization Information | `9uwi-evpg` | 2026-05-20 |

  (Also listed: General Assessment 2025 `c874-7tma` and Alternate Assessment 2025 `bcmk-98qw`.)
  Each dataset's metadata is at `https://data.vermont.gov/api/views/<id>.json`, and its CSV at
  `.../api/views/<id>/rows.csv?accessType=DOWNLOAD`, the URL the enrollment file came from.
  **Gap:** Staff Information, Student Characteristics, Course Enrollment and Exclusionary
  Discipline were not found there. They seem to be linked only from their own
  education.vermont.gov dashboard pages (for example `.../vermont-education-dashboard/ved-staff-information`),
  and `vt:fetch` saves HTML as text and drops link targets. Per AGENT.md the fix is to improve
  the tool (for example a `--links` option), not to fall back to a browser. The staff file seen
  in search results is dated 2022 (`ved-staff-information-dataset-05-02-22`), so **how current
  those four files are is unknown until fetched**; the builder reports each file's latest school
  year before building on it.
- Pipeline pattern: raw files into `intake/`, importers in `tools/` write `warehouse/`,
  `npm run build:data` writes `site/src/generated/`, pages read that. Follow it. Note that
  `.gitattributes` sends spreadsheets (`.xlsx`, `.xls`) and PDFs to LFS but not `.csv`; the
  2.7 MB enrollment CSV is in plain git. VED CSVs follow that practice unless one is large
  enough that the owner wants an LFS rule added.
- Site checks: `cd site && npm run build && npm run check`, root `npm run typecheck`,
  `npx vitest run`.
- Astro 7 with Sätteri markdown; follow existing page and component conventions.

## What the repo and the VED give us

- **Same IDs (the project owner says so; the one file on disk agrees).** The registry's
  `aoe_org_id` (`PS001`, interstate schools `PI001`-`PI005`) matches the enrollment file:
  all 285 school IDs in 2026 are in the registry, and each row's supervisory union ID agrees
  with the registry's. 33 older school IDs in earlier years are not in the registry. The other
  eight datasets are unchecked. The enrollment file's headers are `School Identifier`,
  `Supervisory Union Identifier` and `School Year`. AOE's data dictionary is reported to name
  them `ORG_ID` and `SY` and to say it is still under construction; the dictionary is not
  captured in `intake/`. So each importer keeps its own header map and fails loudly on a
  missing or unknown header. It never guesses.
- **Roll-up path, with limits.** Registry schools have `operated_by` and `supervisory_union`,
  but 12 of 307 have no `operated_by` and 10 have no supervisory union (8 of the 12 are
  closed; the 4 open ones are interstate schools PI001-PI003 and PI005). 21 schools are closed.
  Committee members are `ud/...` districts, `town/...` districts and career-technical centers.
  Of the 116 district lines, **18 have no open school today** (for example Ira, Stratton,
  Winhall, Jay, Morgan, Holland, Granville-Hancock, NEK Choice; group 3 has 7 of its 13
  district lines like this). A member is one column per roster line; two lines map to two
  registry records and are summed (West River, group 5; the two Lamoille North lines,
  group 15).
- **"Open today" is not "had a school that year".** Seven schools closed on 2026-06-30 and
  still have 2025-26 enrollment rows: Readsboro Elementary (`town/readsboro`) and Marlboro
  Elementary (`town/marlboro`), both on the list of 18 above, plus Currier Memorial, Dorset,
  Manchester and Sunderland (Taconic and Green) and Shoreham (Addison Central). Their
  replacements (PS422-PS424 for Taconic and Green) first appear in the registry on 2026-07-29
  and have no 2025-26 row. So whether a member "has a school of its own" is decided per school
  year from the VED rows, never from today's open schools (see "Roll-up rule"). The registry's
  `effective_from` is mostly a first-observed date, so it cannot say when a school opened.
- **Shared supervisory unions.** In 14 of the 18 committees, two or more member lines share a
  supervisory union (committee 12 has 14 lines in North Country). Some unions span committees:
  Windham Southwest has members in groups 3 and 5. VED figures published only at the
  supervisory-union level therefore cannot be given to one member (see Decision 2).
- **Technical centers**: 5 roster lines, 4 distinct centers (Southwest Vermont is on groups 3
  and 4). They have no resident pupils and no schools in the registry. They are not columns.
  A note under the table says so, on each page where one is a member.
- **Data on hand today:** `intake/aoe-enrollment/2026-dashboard/` holds the VED enrollment
  file for 2004-2026 (data.vermont.gov dataset 3y6q-qqc7), hashed, with an importer in
  `tools/src/small-sparse/enrollment.ts`. Use the `DC#06_FALL_ADM_Official` rows, the
  October 1 headcount (confirmed by James Nadeau, 2026-11-22). Count full-time and part-time
  kindergarten and grades 1-12. Leave out preschool, the adult columns and the file's
  "Non Preschool Total". File year N is school year N-1 to N. The file holds 21 collection
  names: the fall count, the year-end count, and 19 others (for example "CTE Fall",
  "December Child Count", and one named "Glenn Bouchard"), each with 295 rows, all in file
  year 2018. The importer already reads the fall collection by name; the compare importer does
  the same, and the coverage report lists any collection name it has not seen before.
- **VED datasets** (from AOE's data dictionary): Organizations, Staff Information (student
  to teacher ratio, teacher to administrator ratio, average teacher salary, emergency-license
  teachers), Enrollment by grade, Student Information (attendance, graduation, promotion,
  truancy), Student Characteristics (demographics, harassment and bullying, mobility,
  supports; has suppression flags), Chronic Absenteeism, Assessment, Course Enrollment,
  Exclusionary Discipline.
- **Already in the warehouse:** pupils (ADM), education spending, subgroup counts, the 18
  committees' rosters with a spending combiner, and per-town tax rates for FY2020-FY2027
  (`warehouse/tax-rates/`; `homestead_rate` is filled for every town in FY2020-FY2026 and blank
  only for Barre City and Barre Town in FY2027; `district_rate` is null for FY2020-FY2024 and
  filled for FY2025-FY2027, except those two FY2027 towns).

## Approaches considered

| Option | Trade-off |
|---|---|
| 1. A section on each group page | Least work, but the page is already long and is awkward to print or share. |
| **2. A dedicated compare page per group (chosen)** | Prints well, one link per committee. The page is linked from the group page. It builds the member-by-measure data layer that A, C and B all need. |
| 3. A "compare any districts" picker | Most flexible and closest to B, but it loses the "your committee" framing and is the most to build. |

Chosen by the project owner on 2026-12-08, with the order A then C then B.

## Calls the design makes (the owner can change any of these)

- Rows are grouped under the four headings the RFP names, plus a "Who goes here" opener
  (enrollment trend) and a "Money" section (spending, tax rate from existing data).
- Show the latest school year and a trend where the VED has several years.
- Group column only where the underlying counts exist. If the VED publishes only a ratio,
  the row shows members and the state figure, and the group cell says why it is not totaled.
- **Roll-up rule.** For each school year, a school's row attaches to a member through that
  school's registry record (`operated_by`), whether the school is open or closed today. A
  member "has no school of its own" in a year only when no row in that year attaches to it.
  A group total is the sum over the distinct schools (or, for union-level figures, the
  distinct supervisory unions) behind the group's columns, never the sum of the columns.
- **Cell states.** This work does not touch the engine (`model/src/types.ts` has no
  `suppressed` status and the 2026-08-20 design is still a draft). It adds a display-only set
  of cell states. Each one maps to the site's four kinds of blank, as the site already words
  them for readers (`site/src/lib/blank-copy.test.ts`: not published, cannot be told, not
  checked yet, not decided yet), or says it is not a blank:

  | Cell state (page wording) | Kind of blank | Why |
  |---|---|---|
  | a value | not a blank | |
  | "no school of its own that year, so there is nothing to count here" | not a blank | A true fact about the member, not a gap. Never shown as 0 or empty. |
  | "the state does not publish this" | cannot be told (`not_computable`) | The measure does not exist in public data for anyone. Nobody failed to publish it. |
  | "not published for this school" | not published (`missing_input`) | The dataset exists but has no row or a blank for this school or year. |
  | "not loaded yet" | not checked yet (`unverified`) | Our outstanding work: the file is not fetched or not imported. |
  | "withheld to protect students: between 0 and 11" | not a blank (a bounded value) | See "Withheld values". The range is dropped only when none can be built. |

  "Not decided yet" (`undetermined`) has no use on this page today. A page that needs it
  later uses the existing wording.
- **Withheld values: show a range whenever one can be built (owner decision 4).** The
  2026-08-20 draft holds that a withheld small count is a value with a range, not a blank,
  and records AOE's rule from the header of `AAA FY27 LTWADM Public.xlsx`: suppressed when
  student data is 11 or fewer. This page follows that draft for display only. Every withheld
  cell gets the narrowest range the published figures support, built from these, in order:
  1. **A stated rule.** The rule counts as stated for a file when the file, its
     data.vermont.gov metadata, its notes, or an AOE document that says it covers the
     Dashboard (captured in `intake/`) states it. The lower end is 0, or 1 where the file
     publishes true zeros as zeros. The LTWADM rule is not borrowed for a VED file that
     states none.
  2. **A published total that contains it.** A withheld count can be no larger than the
     published count it is part of (a subgroup within a school's published enrollment, a
     grade within a school total). The upper end is the smaller of the rule's cap and that
     total. With no stated rule, the range is 0 to that total.
  3. **Counts to percentages and ratios.** A withheld percentage or ratio gets a range from
     the ranges of its count and its denominator, taking the lowest and highest the corners
     allow (never a midpoint). With a rule of 11 or fewer and 60 pupils, a withheld rate shows
     as "0% to 18%".

  Two limits keep this honest and keep AOE's protection in place:
  - **No undoing the protection.** A range never uses a lower bound worked out by taking the
    other published parts away from a total. That would rebuild a number AOE withheld on
    purpose to protect students. Lower ends come only from a stated rule.
  - **No empty range.** A range that says nothing (0% to 100%) is not shown; the cell says
    "withheld to protect students" and why there is no range.

  Each range shows its reason in plain words, for example "withheld to protect students:
  between 0 and 11 (the state hides counts of 11 or fewer)" or "between 0 and 40 (cannot be
  more than the school's 40 pupils)". The page shows the two ends only; it never shows a
  middle value or "about". A group total that includes withheld parts adds the low ends and
  the high ends ("between 1,389 and 1,422"), and the group cell names how many parts are
  withheld. A total says "cannot be totaled" only when some part has no range at all. Engine-
  level band propagation is a separate, larger plan.
- **"Sourced" (not "verified").** On this site "verified" means a named person checked a
  figure against its source and signed it. VED figures on this page are **sourced** instead:
  each comes from an official file hashed in `intake/` through a tested importer, shown with
  its source and year. A named person signs off each measure's plain-words definition and
  roll-up rule only if the owner asks for that. It would slow the release. The page never
  calls a sourced figure "verified".
- **Checks on the numbers.** No figure we already hold measures the same thing as VED
  enrollment. The committees' published pupil totals count pupils by **where they live**
  (ADM); VED enrollment counts them by **the school they attend**, so the two differ by
  design (2025-26: Taconic and Green 1,599 vs 840 in its own schools; Winhall 200 vs no school;
  Barstow 265 vs 165). They are not compared against each other. The checks are internal:
  each school's counted grades add up to the file's own total minus preschool and adult
  columns; every 2026 row lands on exactly one registry school; and a group total equals the
  sum over its distinct schools.
- Number of pages: one per committee, 18. Dissolved groups (6 and 16) get none. The link from
  the group page appears only when a committee exists. Group 14 has one district, so its
  group column is hidden and the page says so.
- Row definitions live in one data file: heading, plain-words label, source dataset, roll-up
  rule, allowed cell states. "State does not publish this" rows are entries with no source.
  Next year's update needs no page code.
- **Years.** All years are imported. The 33 unmatched old
  school IDs go in the coverage report (better, a person confirms each one's district and
  they are added as closed records through the registry corrections process). A year whose
  rows include an unmatched school in that supervisory union is marked "may leave out closed
  schools".
- **The earlier year (owner decision 5).** The earlier-year row compares with the last
  year before the pandemic, and never with 2020-21:
  - **Counts taken in the fall** (enrollment): fall 2019, file year 2020, school year
    2019-20. The enrollment file has it (292 schools in the fall count).
  - **Measures counted over the whole school year or in the spring** (attendance, chronic
    absence, assessments, discipline, graduation): school year 2018-19. Schools closed their
    buildings in March 2020, so 2019-20 full-year and spring figures are pandemic-affected
    even though the fall 2019 count is not. The builder confirms what each file holds for
    2019-20 (some may have no spring 2020 data at all) and records it in the row definition.
  - **If that year is missing** for a measure, use the nearest earlier year the file has, as
    long as it is within three years of the anchor. If none, use the nearest year from
    2021-22 on and say in the label that it is after the pandemic. If none of these exist,
    the row has no earlier year and says so.
  - **2020-21 is never the comparison year**, for any measure. It stays in the full series
    (CSV and expandable trend) with a note that it was a pandemic year.

  The label always names the year, for example "Same count, fall 2019 (before the pandemic)".
  The full series from file year 2016 is in the CSV and in an expandable trend under the row.
- Money rows: spending from the same FY2026 figure as the group page, with its source line.
  Tax: the lowest-to-highest FY2026 homestead rate across the member's towns, from the
  published rate table (`warehouse/tax-rates/fy2026.yaml`), labelled "varies by town". Never
  the engine's computed rate. The FY2027 table is already in the warehouse; FY2027 rates are
  shown when FY2027 spending is, so the two rows always share a year, and the year is shown.
- CSV: one long-format file per group, built at build time into
  `site/public/data/groupings/<n>-compare.csv`. Columns: measure, member, value, value low,
  value high, range reason, cell state, school year, source file, file sha256, note. A value
  fills `value` only; a range leaves `value` empty and fills the low, high and reason
  columns. A print stylesheet scoped to this page prints
  the "what this is not" text and the source lines, one table per heading.
- Glossary: `supervisoryUnion` and `adm` already exist in `site/src/lib/glossary.ts`; link
  them on first use. Add chronic absence (missing 10% or more of school days) and any other
  term a new row needs.
- A CSV of the table is offered (the RFP stresses exportable reports; committees work in
  spreadsheets). The CSV carries the source and school year on every row.
- Each page states what it is not (not the state's tool, not a recommendation) and links to
  the group page and to the AOE Dashboard.

## Plain words

Headings and rows use everyday words first. The state's term, where there is one, sits under
the heading in smaller type so a reader can match it to AOE's documents. Starting wording,
to be read aloud before merging:

| Page heading | State's term under it |
|---|---|
| Who goes here | (none) |
| Chances to learn | Access and opportunity |
| How students are doing | Outcomes |
| Help for students | Supports |
| Staff | Resources |
| Money | (none) |

Row wording follows the same rule, for example "Sent home or out of class for discipline"
(state's term: exclusionary discipline), "Missed 10% or more of school days" (chronic absence).

## Decisions the owner made (2026-12-08, "defaults")

1. **The pupils row has two parts.** "Pupils who live here" (AOE's count, already held) and
   "pupils in its own schools" (VED enrollment). A district with no school of its own in that
   year gets "no school of its own that year, so there is nothing to count here", never a
   blank or zero. The group page's weighted-ADM figure keeps the name it has there. The two
   counts measure different things and are never checked against each other.
2. **A district inside a larger union** shows the union's figure, clearly labelled as the whole
   union's, plus an expandable list of its schools. A member figure is built only from counts
   (numerator and denominator), never by averaging schools' ratios. Where the member is the
   whole union, the union figure is the member figure and says so.
   *Clarified after review (owner to confirm):* "union" here means the **supervisory union**,
   for measures the VED publishes only at that level. Where several members share a
   supervisory union, the figure is shown **once**, in one cell spanning those members'
   columns and labelled with the union's name, not repeated in each column. A union with
   schools outside this group says "includes schools in group N". The group column counts each
   supervisory union once, and only when all of that union's schools are in the group;
   otherwise the group cell says why it is not totaled. Measures published per school are
   built per member from that member's own schools, as in the roll-up rule.
3. **The release is staged.** Stage 1: VED enrollment plus the spending, pupil and tax data
   already held. Each later VED dataset is added when its file is fetched and its latest school
   year is known. Rows not yet loaded say "not loaded yet". "Done" means the real files for the
   stage being released, not all nine datasets at once. Pupils per teacher comes from Staff
   Information, one of the four files not on data.vermont.gov, so it is not in Stage 1.
4. **Withheld values get a range whenever one can be built** (owner, 2026-12-08: "try to show
   a range whenever possible"). See "Withheld values" for how a range is built and its two
   limits. "Cannot be totaled" is the last resort, used only when some part has no range.
5. **Compare with fall 2019 when possible, and never with fall 2020** (owner, 2026-12-08).
   See "The earlier year" for full-year measures and the fallback order.

## Open for the owner

1. Decision 2 as clarified: one spanning cell per shared supervisory union.

## What is left to the builder

- Capture the RFP and the 2026-10-23 memo with `vt:fetch` into `intake/`, or record that they
  cannot be found, before any page text mentions the state's tools.
- Fetch the five data.vermont.gov datasets through the search and metadata API above. Extend
  `vt:fetch` (for example `--links`) for the four that are only linked from
  education.vermont.gov pages. Record file name, date and sha256 in `intake/`.
- Importers, file layouts, and the exact school-to-member roll-up, following the roll-up rule.
  Each importer reads collections and headers from an accept-list and fails on anything new.
- Which years to show per measure, from what the files hold.
- The plain-language wording of each row, the page layout, and mobile and print styling.
- A coverage report published beside `site/src/pages/admin/coverage.astro`: VED rows with no
  registry match; registry open schools with no VED row (today 8 have no 2026 enrollment row:
  PI001-PI003, PI005, PS422-PS425; PS425 is in Fairfax); closed schools that still have rows
  in the latest year (today 7); and collection names the importer has not seen before. The
  coverage dashboard tracks budgets only, and `npm run coverage` points at
  `tools/src/cli/coverage.ts`, which does not exist, so do not rely on it.
- Tests, including a golden check that a group total equals the sum over its distinct schools
  (not the sum of its columns), a test that a shared supervisory union is counted once, and a
  test that a school closed after the latest year still counts in that year. Range tests: a
  group range is the sum of its parts' low ends and high ends; a percentage range comes from
  the corners of its count and denominator; a fixture where taking the published parts away
  from a total would reveal a withheld count still shows only the rule's range; a 0%-to-100%
  range is not shown. Year tests: no row ever picks 2020-21 as its earlier year; a fall count
  picks fall 2019; a full-year measure picks 2018-19; a measure missing its anchor year falls
  back in the stated order and its label says which year it used.
- For each VED file, record in `intake/` whether it states a suppression rule and where (file,
  metadata, notes, or an AOE document that says it covers the Dashboard), so the importer reads
  the rule from the record and never assumes one.

## Done means

- A compare page exists for every committee (18), built from real VED files for the stage
  being released.
- Every number on the page links to its source and year. No figure without a source appears.
- The ID-match coverage report is published and any unmatched records are explained.
- `npm run typecheck`, `npx vitest run`, and `cd site && npm run build && npm run check`
  pass, and the final report says which of these were run and which were not.
- Page text is at a 5th-grade level and is read aloud once before merging.

## Risks

- VED ratios may not carry the counts behind them, so some group cells will say "not
  totaled". That is acceptable and honest, but it may disappoint.
- Some ranges will be wide (a withheld count with no stated rule runs from 0 to the school's
  whole enrollment). They are still shown, with their reason, so a reader can see how little
  the state's files allow us to say.
- Supervisory-union-level figures cannot be split between members. Where most members share
  one union (committee 12), the page may show few member-level differences for those rows.
- School-to-member mapping for `town/...` members may need registry corrections. Older closed
  schools may have belonged to a district that no longer exists; the current-link rule puts
  them under today's district.
- The VED lags by a year. The page must show the year of each figure so a reader never
  mistakes old for current.
