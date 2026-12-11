# Design: side-by-side comparison page for each merger group

Status: approved by the owner on 2026-12-08 ("I approve of the spec"). One question is still
open (see "Open for the owner").
Date: 2026-12-08, revised the same day after a builder check and two reviews against the repo.
Plan for stage 1: `docs/superpowers/plans/2026-12-08-group-comparison-page.md`.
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
- **Shows its work.** Every number carries its source. A number with no source we can name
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

1. Every one of the 18 committees gets a compare page. The two dissolved groups (6 and 16)
   keep their group page and get no compare page. Members are columns, measures are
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
  missing or unknown header. It never guesses. The existing enrollment parser
  (`parseFallEnrollment`) is more forgiving: it skips a row with a bad year or a bad count and
  drops a school-year whose rows disagree, without saying so. Today's file has no such rows
  (no blank or non-numeric count cells, no disagreeing duplicates). The compare importer may
  reuse the parser, but it must count what the parser skipped or dropped and fail if that
  count is not zero.
- **Exact duplicate rows before 2018.** In file years 2004-2017 some schools have the same
  fall row twice (for example 44 schools in 2016, 125 in 2007-2009). The counts in each pair
  are identical. The existing parser keeps one. Any new code must do the same and must never
  sum raw rows. File years 2018-2026 have no duplicates.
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
- **A school run jointly by two members.** Jay/Westfield Joint Elementary (PS374, 67 pupils in
  2025-26) is operated by `sd/jay-westfield-joint-elementary`, which is on no roster. Jay and
  Westfield are both members of group 12, and both are among the 18 lines with no open school
  under a plain `operated_by` match. It is the only case in the 2026 file (see "Roll-up rule").
- **Schools outside every committee.** Two operators with 2025-26 rows are on no roster, as
  expected: `town/norwich` (289 pupils) and `ud/rivendell-interstate` (344). Their rows
  belong to no page.
- **Four closed schools with no district in the registry have fall 2019 counts.** All four
  closed on 2020-06-30, have no `operated_by`, and together hold 613 pupils in file year 2020,
  the comparison year. The owner stated on 2026-12-08 where each belonged, from first-hand
  knowledge ("I can vouch for those school changes, I watched them happen"). That is the
  basis for the design. The registry's corrections file accepts only a retrieved URL, a cited
  document or a derived artifact as evidence, so the builder still finds a public document
  for each before writing a correction:

  | School | Fall 2019 pupils | Owner says it was part of | Member column it joins |
  |---|---|---|---|
  | Stowe Middle/High (PS287) | 427 | Lamoille South Unified Union School District | Stowe School District, group 15 (owner confirmed) |
  | Black River (PS035) | 105 | Two Rivers Supervisory Union | Ludlow-Mount Holly, group 3 (owner confirmed) |
  | Addison Central School (PS002) | 61 | Addison Northwest School District | Addison Northwest, group 1 |
  | Isle La Motte Elementary (PS148) | 20 | Grand Isle Supervisory Union | not settled, group 19 |

  Notes on the last column. Lamoille South Unified Union is not in the registry today; Stowe
  is now its own district (`town/stowe`) and runs the schools that replaced this one (PS419,
  PS420), so Stowe is the column. For Black River and Isle La Motte the owner named
  the supervisory union, not the district. Two Rivers has members in two groups
  (Ludlow-Mount Holly in group 3, Green Mountain in group 7), so the union alone does not
  place Black River; Ludlow-Mount Holly is the column because it is the district that holds
  Ludlow. The owner confirmed both columns on 2026-12-08. Grand Isle Supervisory Union has
  three members, all in group 19 (Alburgh, Champlain Islands, South Hero), and nothing here
  says which one ran Isle La Motte; that needs the owner's
  word before it is used (see "Open for the owner"). Until a school has a district it is
  in no member column. It counts in a group's total only when every member of its supervisory
  union (from the file's own row; the registry holds a union for only one of the four) is in
  that one group. That holds for Isle La Motte, so its 20 pupils count in group 19's fall 2019
  total and in no member column until its district is settled.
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
  Three special cases:
  - **A joint school.** When a school's operator is not a member but is a joint district of
    two or more members of the same group, the school is shown once, in one cell spanning
    those members' columns and labelled with the school's name ("shared school"). It counts
    once in the group total. Those members do not say "no school of its own". The link from a
    joint district to its member districts is written down in a small reviewed map, since the
    registry does not carry it (`sd/jay-westfield-joint-elementary` has no `member_towns`).
  - **A school with no operator.** It joins a member only through a registry correction
    (`registry/corrections.yaml`, with evidence). Until then it is in no member column. It
    counts in a group's total only when every member of its supervisory union is in that one
    group; otherwise it is left out of the totals too. Either way, any cell and year it
    could affect is marked "may leave out closed
    schools". The same mark covers the 33 school IDs that are not in the registry at all.
  - **A school whose operator is on no committee** goes in the coverage report and on no page.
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

  The group column has its own states. Each one always carries its reason:

  | Group cell (page wording) | Kind of blank | When |
  |---|---|---|
  | a total, or a range | not a blank | Counts exist for every part, or every withheld part has a range. |
  | "not totaled" | cannot be told (`not_computable`) | The state publishes only a ratio or rate with no counts behind it, or a supervisory union in the row has schools outside this group. |
  | "cannot be totaled" | cannot be told (`not_computable`) | A part is withheld and no range can be built for it. |
  | hidden | not a blank | The group has one member (group 14). |

  A note on a cell is not a state: "includes schools in group N", "shared school", "whole
  union" and "may leave out closed schools" sit beside a value and do not replace it.
- **Withheld values: show a range whenever one can be built (owner decision 4).** The
  2026-08-20 draft holds that a withheld small count is a value with a range, not a blank,
  and records AOE's rule from the header of `AAA FY27 LTWADM Public.xlsx`: suppressed when
  student data is 11 or fewer. This page follows that draft for display only. Every withheld
  cell gets the narrowest range the published figures support. How a range is built, and the
  limits on it, were a reviewer's proposal for carrying out that decision, accepted when
  the owner approved this document:
  1. **A stated rule, and what it applies to.** The rule counts as stated for a file when the
     file, its data.vermont.gov metadata, its notes, or an AOE document that says it covers
     the Dashboard (captured in `intake/`) states it. The LTWADM rule is not borrowed for a
     VED file that states none. The record for each file says, in the source's own words,
     which of these the rule hides:
     - **the count itself** when it is small (the number of pupils with the thing measured).
       Then the withheld count runs from 0 (or 1 where the file publishes true zeros as
       zeros) up to the rule's cap.
     - **any figure for a small group** (the rule is about how many pupils are in the group,
       the denominator). Then a withheld rate could be anything, so no range is built from
       the rule. What the page can say is the group's size: "fewer than 12 students in this
       group".
     - **a second, larger number, hidden so the small one cannot be worked out.** If the
       file's notes say it does this, or two or more cells are withheld inside one published
       total, the cap does not apply to those cells and no range is built from the rule.

     If the source does not say which, no range is built from the rule.
  2. **A published total that contains it.** A withheld count can be no larger than the
     published count it is part of (a subgroup within a school's published enrollment, a
     grade within a school total). Where a rule gives a cap, the upper end is the smaller of
     the cap and that total. On its own, "between 0 and the whole total" says nothing and is
     not shown (see the second limit).
  3. **Counts to percentages and ratios.** Only when the rule caps the count: a withheld
     percentage or ratio gets a range from the ranges of its count and its denominator,
     taking the lowest and highest the corners allow (never a midpoint). With a cap of 11 on
     the count and 60 pupils, a withheld rate shows as "0% to 18%".

  Two limits keep this honest and keep AOE's protection in place:
  - **No undoing the protection.** A range never uses a lower bound worked out by taking the
    other published parts away from a total. That would rebuild a number AOE withheld on
    purpose to protect students. Lower ends come only from a stated rule.
  - **No range that says nothing.** A range that spans everything possible (0% to 100%, or 0
    to the whole of the total that contains it) is not shown, for counts and rates alike. The
    cell says "withheld to protect students" and why there is no range.

  Each range shows its reason in plain words, for example "withheld to protect students:
  between 0 and 11 (the state hides counts of 11 or fewer)" or "between 0 and 8 (cannot be
  more than the 8 pupils in this grade)". The page shows the two ends only; it never shows a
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
  they are added as closed records through the registry corrections process). A member cell
  and year that an unmatched school, or a school with no operator, could affect is marked
  "may leave out closed schools". In the comparison year (file year 2020) every school ID is
  in the registry; the four schools with no operator are the ones that matter there.
- **The earlier year (owner decision 5: use fall 2019 when possible, avoid fall 2020).** The
  owner's decision covers the fall count. The rest of this bullet is a reviewer's proposal
  for other measures and for missing years, accepted when the owner approved this document:
  - **Counts taken in the fall** (enrollment): fall 2019, file year 2020, school year
    2019-20. The enrollment file has it (292 schools in the fall count).
  - **Measures counted over the whole school year or in the spring** (attendance, chronic
    absence, assessments, discipline, graduation): school year 2018-19. Schools closed their
    buildings in March 2020, so 2019-20 full-year and spring figures are pandemic-affected
    even though the fall 2019 count is not. The builder confirms what each file holds for
    2019-20 (some may have no spring 2020 data at all) and records it in the row definition.
  - **If that year is missing** for a measure, use the nearest earlier year the file has, as
    long as it is within three years of the anchor. If none, use the nearest year from
    2021-22 on and say in the label that it is after the pandemic.
  - **2020-21 is the last resort.** It is the comparison year only when a measure has no
    other earlier year, and then the label says it was a pandemic year. If there is no
    earlier year at all, the row says so. In every other case 2020-21 stays in the full
    series (CSV and expandable trend) with the same note.

  The label always names the year, for example "Same count, fall 2019 (before the pandemic)".
  The full series the file holds (file years 2004-2026 for enrollment) is in the CSV and in
  an expandable trend under the row.
- Money rows: spending from the same FY2026 figure as the group page, with its source line.
  Tax: the lowest-to-highest FY2026 homestead rate across the member's towns, from the
  published rate table (`warehouse/tax-rates/fy2026.yaml`), labelled "varies by town". Never
  the engine's computed rate. The FY2027 table is already in the warehouse; FY2027 rates are
  shown when FY2027 spending is, so the two rows always share a year, and the year is shown.
  A member's towns come from the registry: the town itself for a `town/...` member, and
  `member_towns` for a `ud/...` member. Four `ud/...` members have an empty `member_towns`
  today (West River A, Lamoille North A, Hazen Union, North Country Union Junior High). The
  builder fills these through the registry, not by guessing; until then the tax cell for
  that member says "not loaded yet".
- CSV (the RFP stresses exportable reports; committees work in spreadsheets): one
  long-format file per group, built at build time into
  `site/public/data/groupings/<n>-compare.csv`. Columns: measure, member, value, value low,
  value high, range reason, cell state, school year, source file, file sha256, note. A value
  fills `value` only; a range leaves `value` empty and fills the low, high and reason
  columns. A print stylesheet scoped to this page prints
  the "what this is not" text and the source lines, one table per heading.
- Glossary: `supervisoryUnion` and `adm` already exist in `site/src/lib/glossary.ts`; link
  them on first use. Add chronic absence (missing 10% or more of school days) and any other
  term a new row needs.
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

## Decisions the owner made (2026-12-08)

Decisions 1 to 3 are the owner accepting the design's defaults. Decisions 4 to 6 are the
owner's own statements. Where a reviewer added detail the owner has not confirmed, the text says so.

1. **The pupils row has two parts.** "Pupils who live here" and
   "pupils in its own schools" (VED enrollment). "Pupils who live here" is the figure printed
   beside each district on the facilitators' committee list (`adm_as_published`), the same
   number the group page shows, and its source line names that list and its date. It is not
   taken from AOE's files here. A district with no school of its own in that
   year gets "no school of its own that year, so there is nothing to count here", never a
   blank or zero. The group page's weighted-ADM figure keeps the name it has there. The two
   counts measure different things and are never checked against each other.
2. **A district inside a larger union** shows the union's figure, clearly labelled as the whole
   union's, plus an expandable list of its schools. A member figure is built only from counts
   (numerator and denominator), never by averaging schools' ratios. Where the member is the
   whole union, the union figure is the member figure and says so.
   *Clarified after review (accepted when the owner approved this document):* "union" here means the **supervisory union**,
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
4. **Withheld values get a range whenever possible** (owner: "try to show a range whenever
   possible"). "Cannot be totaled" is the last resort, used only when some part has no range.
5. **The earlier year** (owner: "use the fall 2019 comparison when possible and avoid fall
   2020").
6. **Where four closed schools belonged** (owner): Stowe Middle/High was part of Lamoille South
   Unified Union School District; Black River was part of Two Rivers Supervisory Union;
   Addison Central School was part of Addison Northwest School District; Isle La Motte was
   part of Grand Isle Supervisory Union. The owner vouches for these from first-hand
   knowledge (2026-12-08). A public document for each is still needed for the registry.
   The owner also confirmed the member columns for two of them: Stowe Middle/High's pupils go
   under Stowe School District (group 15) and Black River's under Ludlow-Mount Holly (group 3).
   Addison Central School goes under Addison Northwest (group 1).

## Stage 2 findings and decisions (2026-12-09)

Four dashboard files were fetched and read on 2026-12-09 (chronic absence, student information,
assessment 2026, organizations). What they changed:

7. **Assessment waits for stage 3** (owner). It has one year per file, no 2018-19 file was
   found, and the 2026 file is 98 MB.
8. **No ranges for chronic absence.** The owner said yes to building ranges from the pattern
   seen in a file when the state states no rule. The chronic absence file states no rule, and
   its pattern does not support a range. Published counts are 0 or 12 and up, but a hidden
   school row does not mean a count of 1 to 11: in 123 union-years with one hidden school and
   a published union total, the gap between the union total and its published schools was 12
   or more in 74. So a hidden figure here says "withheld to protect students" and no more.
   A range is still built whenever a later file supports one.
9. **Chronic absence is shown twice.** By district, built from each school's counts, and
   withheld when any of the district's schools is hidden (47 of the 100 districts with a
   school in 2025-26). And by supervisory union, from the state's own union rows (43 of 50
   published), in one cell across the districts that share the union (Decision 2).
10. **Attendance and graduation are shown by supervisory union.** The file gives percents
    only, with a union percent on every school row. Each school's own percent is listed under
    the union's. Group cells say "not totaled", because percents cannot be added up.
11. **Truancy and promotion are left out.** They are mostly withheld or empty.

Plan for stage 2: `docs/superpowers/plans/2026-12-09-group-comparison-stage-2.md`.

## Stage 3 decisions: state test results (2026-12-09)

12. **What is shown** (owner). Pupils at or above the state's "proficient" line, all students,
    in English language arts and in math, with grades 3 to 9 added together from counts.
    Science, the other score bands and the 25 student groups are left out.
13. **The comparison year is 2023-24** (owner). The state changed tests in 2023, from Smarter
    Balanced to the Vermont Comprehensive Assessment Program, and its FAQ says "The proficiency
    rates in 2022 and 2023 are not directly comparable", so 2018-19 cannot be used. 2022-23,
    the new test's first year, is almost all withheld (5 of 52 unions usable). 2023-24 is the
    earliest year with usable figures (41 of 52).
14. **The full files are not kept** (owner). They are 20 MB to 98 MB each. For each one the
    repo records the address, size and sha256 of the download and keeps a small extract (all
    students, English and math, percent proficient and number tested). A command rebuilds the
    extract from a fresh download and checks the hash. This is the one dataset whose raw file
    is not in `intake/`.
15. **2023-24 is shown as a narrow range, and only by supervisory union.** The 2024 file gives
    percents to two decimal places, so the count behind each one is known only to within a few
    pupils. The page shows the lowest and highest the rate could be (for example 39.8% to
    40.6%) and says why. This is a range from rounding, not from a withheld value. School
    figures for 2023-24 are not used in stage 3: a district built from several schools would be
    a wider range than a union's. (Correction 2026-12-09: this decision first said 26 of 1,300
    school percents match no whole count. Checked against the committed extract, all 1,300 match
    at least one whole count, as do all 1,876 union percents. Every 2024 percent fits a
    cut-off count; the reader still allows a count that cuts off or rounds to the percent, so a
    range can be a few pupils wider than cut-off alone would give. Owner to confirm which rule.)

Plan for stage 3: `docs/superpowers/plans/2026-12-09-group-comparison-stage-3.md`.

## Open for the owner

Still open:

1. Under Decision 6, which Grand Isle district ran Isle La Motte: Alburgh, Champlain Islands
   or South Hero.

Accepted when the owner approved this document on 2026-12-08. Each was a reviewer's proposal
written into the design, and the owner approved the design as written without answering them
one by one:

- Decision 2 as clarified: one spanning cell per shared supervisory union.
- A school run jointly by two members (Jay/Westfield) is shown the same way: one spanning
  cell, counted once.
- How a range is built under Decision 4: the three steps, recording what a file's rule
  applies to, never working a withheld number back out, and not showing a range that spans
  everything possible.
- Under Decision 5: 2018-19 as the comparison year for whole-year and spring measures, the
  fallback order, and 2020-21 only as a labelled last resort.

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
  in the latest year (today 7); schools with rows but no operator (4 in file year 2020); rows
  whose operator is on no committee (today Norwich and Rivendell, both expected); rows the
  parser skipped or dropped; and collection names the importer has not seen before. The
  coverage dashboard tracks budgets only, and `npm run coverage` points at
  `tools/src/cli/coverage.ts`, which does not exist, so do not rely on it.
- Tests, including a golden check that a group total equals the sum over its distinct schools
  (not the sum of its columns), a test that a shared supervisory union is counted once, and a
  test that a school closed after the latest year still counts in that year. Range tests: a
  group range is the sum of its parts' low ends and high ends; a percentage range comes from
  the corners of its count and denominator; a fixture where taking the published parts away
  from a total would reveal a withheld count still shows only the rule's range; a 0%-to-100%
  range and a 0-to-whole-total range are not shown; a rule recorded as applying to group size,
  or with no stated target, builds no range. Year tests: a row picks 2020-21 only when it has
  no other earlier year; a fall count picks fall 2019; a full-year measure picks 2018-19; a
  measure missing its anchor year falls back in the stated order and its label says which
  year it used. Roll-up tests: Jay/Westfield's school shows once across both columns and
  counts once in group 12; a school with no operator is in no member column, counts in a
  group total only when its whole supervisory union is in that group, and the mark appears;
  a year with duplicate rows (2016) gives the same
  total as its distinct rows.
- Record the four closed schools' districts through `registry/corrections.yaml` with evidence
  (three are settled; Isle La Motte waits on the owner), and write the joint-district map.
- For each VED file, record in `intake/` whether it states a suppression rule, where (file,
  metadata, notes, or an AOE document that says it covers the Dashboard), its exact words, and
  what it applies to (the count, the group's size, or a second hidden number), so the importer
  reads the rule from the record and never assumes one.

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
- Ranges may be rarer than hoped. A file that states no rule, or a rule about group size,
  gives no range, and those cells say only "withheld to protect students". Some ranges that
  are shown will be wide.
- The fall 2019 row is only as good as the registry's record of schools closed since. Four
  such schools (613 pupils) have no district today.
- Supervisory-union-level figures cannot be split between members. Where most members share
  one union (committee 12), the page may show few member-level differences for those rows.
- School-to-member mapping for `town/...` members may need registry corrections. Older closed
  schools may have belonged to a district that no longer exists; the current-link rule puts
  them under today's district.
- The VED lags by a year. The page must show the year of each figure so a reader never
  mistakes old for current.
