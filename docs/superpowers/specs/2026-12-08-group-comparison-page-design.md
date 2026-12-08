# Design: side-by-side comparison page for each merger group

Status: draft, pending approval. Three owner questions are open (see "Open questions"). Revised 2026-12-08 after a builder check.
Date: 2026-12-08
Branch: `site/group-compare`

## Why this exists

The Agency of Education (AOE) has bought a set of merger-planning tools. The request for
proposals (RFP, "District Improvement and Merger Tools", rev. 2026-08-10) asks a contractor
for quality rubrics, an equity index, a foundation-formula calculator, a budget tool, a
staffing tool and a scenario platform. AOE's 2026-10-23 memo to merger facilitators says a
partner is chosen and the tools are due late February or early March 2027. The merger
committees' final reports are due 2027-09-01.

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
group's page links to it with a short summary.

```
Group 7 — compare members                      [Print] [Download table (CSV)]
                          Member A    Member B    Member C    Whole group
Who goes here
  Pupils (2025-26)           812         455         133        1,400
  Pupils, 5 years ago        901         470         160        1,531
Access and opportunity
  Advanced courses offered   ...
Staff and resources
  Pupils per teacher         11.2        9.8         7.1        not totaled (why)
Outcomes
  Missed 10%+ of school      18%         22%         withheld   ...
Source line under every row (file, year) · "Not published by the state" rows marked
```

## Goals

1. Every group the group page shows gets a compare page. Members are columns, measures are
   rows, a group column is shown only where it can be computed honestly.
2. Every cell traces to a named VED file and school year, or to an existing warehouse
   source. The source appears on the page.
3. Gaps are named, not hidden. The four kinds of blank in `model/src/types.ts`, the
   suppressed-value design (2026-08-20), and a new "the state does not publish this"
   state are shown differently and explained in plain words.
4. A committee member can print the page, send its link, and take the table into a
   spreadsheet.
5. Re-running the pipeline with next year's VED files (the 2026-27 data arrives late
   December 2026 to January 2027) updates the pages with no code change.

## Non-goals

- No resident view (that is C) and no scenario modelling (that is B).
- We do not build the state's equity index and do not claim to. The RFP leaves its method to
  the vendor. We organise rows under its four published headings (access and opportunity,
  outcomes, supports, resources) because that is the state's likely vocabulary, and we say
  that the grouping is ours.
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
- **Nothing that looks official.** The page says it is not an AOE or State Board tool.
- **No blank that hides a reason.** A withheld small number is not shown as zero or as a
  missing figure.

## Constraints from the repo

- AGENT.md: all public text at a 5th-grade level, with a plain-words gloss the first time a
  legal or technical term appears (glossary links via `site/src/lib/glossary.ts`).
- AGENT.md: anything from `*.vermont.gov`, which includes `education.vermont.gov` and
  `datacollection.education.vermont.gov`, is fetched with `npm run vt:fetch`, not a browser
  or a general fetch tool. **Gap:** `vt:fetch` saves HTML as text and drops link targets, so
  it cannot show the "Download the full dataset" links on the eight other VED dashboard pages
  (each dashboard has its own page, for example `.../vermont-education-dashboard/ved-staff-information`).
  Per AGENT.md the fix is to improve the tool (for example a `--links` option), not to fall
  back to a browser. The staff file seen in search results is dated 2022 (`ved-staff-information-dataset-05-02-22`),
  so **how current each file is is unknown until fetched**; the builder reports each file's
  latest school year before building on it.
- Pipeline pattern: raw files into `intake/` (LFS-tracked spreadsheets), importers in
  `tools/` write `warehouse/`, `npm run build:data` writes `site/src/generated/`, pages read
  that. Follow it.
- Site checks: `cd site && npm run build && npm run check`, root `npm run typecheck`,
  `npx vitest run`.
- Astro 7 with Sätteri markdown; follow existing page and component conventions.

## What the repo and the VED give us

- **Same IDs (the project owner says so; the one file on disk agrees).** The registry's
  `aoe_org_id` (`PS001`, interstate schools `PI001`-`PI005`) matches the enrollment file:
  all 285 school IDs in 2026 are in the registry, and each row's union ID agrees. 33 older
  school IDs in earlier years are not in the registry. The other eight datasets are unchecked.
  The enrollment file's headers are `School Identifier`, `Supervisory Union Identifier` and
  `School Year`, not the data dictionary's `ORG_ID` and `SY` (the dictionary says it is still
  under construction). So each importer keeps its own header map and fails loudly on an unknown
  header. It never guesses.
- **Roll-up path, with limits.** Registry schools have `operated_by` and `supervisory_union`,
  but 12 of 307 have no `operated_by` and 10 have no union (8 of the 12 are closed schools),
  and 21 schools are closed. Committee members are `ud/...` districts, `town/...` districts
  and career-technical centers. Of the 116 district lines, **18 have no open school at all**
  (for example Ira, Stratton, Winhall, Jay, Morgan, Holland, Granville-Hancock, NEK Choice;
  group 3 has 7 of 13 like this). A member is one column per roster line; two lines map to
  two registry records and are summed (West River, group 5; the two Lamoille North lines,
  group 15).
- **Technical centers**: 5 roster lines, 4 distinct centers (Southwest Vermont is on groups 3
  and 4). They have no resident pupils and no schools in the registry. They are not columns.
  A note under the table says so, on each page where one is a member.
- **Data on hand today:** `intake/aoe-enrollment/2026-dashboard/` holds the VED enrollment
  file for 2004-2026 (data.vermont.gov dataset 3y6q-qqc7), hashed, with an importer in
  `tools/src/small-sparse/enrollment.ts`. Use the `DC#06_FALL_ADM_Official` rows, the
  October 1 headcount (confirmed by James Nadeau, 2026-11-22). Count full-time and part-time
  kindergarten and grades 1-12. Leave out preschool, the adult columns and the file's
  "Non Preschool Total". File year N is school year N-1 to N.
- **VED datasets** (from AOE's data dictionary): Organizations, Staff Information (student
  to teacher ratio, teacher to administrator ratio, average teacher salary, emergency-license
  teachers), Enrollment by grade, Student Information (attendance, graduation, promotion,
  truancy), Student Characteristics (demographics, harassment and bullying, mobility,
  supports; has suppression flags), Chronic Absenteeism, Assessment, Course Enrollment,
  Exclusionary Discipline.
- **Already in the warehouse:** pupils (ADM), education spending, tax rates, subgroup
  counts, and the 18 committees' rosters with a spending combiner.

## Approaches considered

| Option | Trade-off |
|---|---|
| 1. A section on each group page | Least work, but the page is already long and is awkward to print or share. |
| **2. A dedicated compare page per group (chosen)** | Prints well, one link per committee. The page is linked from the group page. It builds the member-by-measure data layer that A, C and B all need. |
| 3. A "compare any districts" picker | Most flexible and closest to B, but it loses the "your committee" framing and is the most to build. |

Chosen by the project owner on 2026-12-08, with the order A then C then B.

## Calls the design makes (the owner can change any of these)

- Rows are grouped under the equity index's four headings, plus a "Who goes here" opener
  (enrollment trend) and a "Money" section (spending, tax rate from existing data).
- Show the latest school year and a trend where the VED has several years.
- Group column only where the underlying counts exist. If the VED publishes only a ratio,
  the row shows members and the state figure, and the group cell says why it is not totaled.
- Suppressed (small-count) values: the 2026-08-20 suppressed-value design is still a draft and
  nothing implements it (no `suppressed` status in `model/src/types.ts`, no schema field). This
  work does **not** touch the engine. It adds a display-only cell state set: a value;
  "withheld to protect students"; "the state does not publish this"; "no school here"; "not
  loaded yet". A group total that depends on a withheld part says "cannot be totaled", because
  the VED states no bound. A range appears only if AOE's notes state a rule. Engine-level band
  propagation is a separate, larger plan.
- "Verified" for VED figures means: it comes from an official file hashed in `intake/`
  through a tested importer, shown with its source and year, and cross-checked against figures
  we already hold where one exists (for example VED enrollment against the committees'
  published pupil totals). A named person signs off each measure's plain-words definition and
  roll-up rule only if the owner asks for that. It would slow the release.
- Number of pages: one per committee, 18. Dissolved groups (6 and 16) get none. The link from
  the group page appears only when a committee exists. Group 14 has one district, so its
  group column is hidden and the page says so.
- Row definitions live in one data file: heading, plain-words label, source dataset, roll-up
  rule, allowed cell states. "State does not publish this" rows are entries with no source.
  Next year's update needs no page code.
- Years: all years are imported. A school attaches to a member only by the registry's current
  district link. The 33 unmatched old school IDs go in the coverage report (better, a person
  confirms each one's district and they are added as closed records through the registry
  corrections process). A year whose rows include an unmatched school in that union is marked
  "may leave out closed schools". "Five years ago" is 2020-21 (file year 2021), shown in the
  label.
- Money rows: spending from the same FY2026 figure as the group page, with its source line.
  Tax: the lowest-to-highest homestead rate across the member's towns, from the published rate
  table, labelled "varies by town". Never the engine's computed rate. FY2027 comes later,
  with the year shown. (`warehouse/tax-rates/` is per town and `district_rate` is mostly null.)
- CSV: one long-format file per group, built at build time into
  `site/public/data/groupings/<n>-compare.csv`. Columns: measure, member, value, cell state,
  school year, source file, file sha256, note. A print stylesheet scoped to this page prints
  the "what this is not" text and the source lines, one table per heading.
- Glossary: add any missing terms (supervisory union, ADM, chronic absence = missing 10% or
  more of school days) through `site/src/lib/glossary.ts`, glossed on first use.
- A CSV of the table is offered (the RFP stresses exportable reports; committees work in
  spreadsheets). The CSV carries the source and school year on every row.
- Each page states what it is not (not the state's tool, not a recommendation) and links to
  the group page and to the AOE Dashboard.

## Open questions for the owner (unanswered; defaults shown)

1. **What does the pupils row mean?** The group page shows AOE's pupil count by where
   students *live*. The VED counts pupils in a district's *own schools*. They differ, and 18
   district lines have no school. Default: two rows, "pupils who live here" (held) and
   "pupils in its own schools" (VED), and "no school of its own" for the 18.
2. **A district inside a larger union.** The VED publishes ratios and percentages by school
   and by union, not by district. 46 of 53 unions hold more than one district. Default: show
   the union's figure clearly labelled as the whole union's, plus an expandable list of its
   schools. A member figure is built only from counts, never by averaging schools' ratios.
3. **How the first release is staged.** Only enrollment is on disk. Default: Stage 1 is
   enrollment plus spending, pupils and tax rates already held. Each later VED dataset is
   added when its file is fetched and its latest year is known. Rows not yet loaded say so.
   "Done" then means the stage's real files, not all nine datasets.

## What is left to the builder

- Find the VED download URLs, extend `vt:fetch` as needed, record file name, date and
  sha256 in `intake/`.
- Importers, file layouts, and the exact school-to-member roll-up rules.
- Which years to show per measure, from what the files hold.
- The plain-language wording of each row, the page layout, and mobile and print styling.
- A coverage report (VED rows with no registry match, and registry open schools with no VED
  row; today 8 open schools have no 2026 enrollment row: PI001-PI003, PI005, PS422-PS425)
  published beside `site/src/pages/admin/coverage.astro`. That dashboard tracks budgets only,
  and `npm run coverage` points at a script that does not exist, so do not rely on it.
- Tests, including a golden check that a group total equals the sum of its members' counts.

## Done means

- A compare page exists for every committee (18), built from real VED files for the stage
  being released.
- Every number on the page links to its source and year. No unverified figure appears.
- The ID-match coverage report is published and any unmatched records are explained.
- `npm run typecheck`, `npx vitest run`, and `cd site && npm run build && npm run check`
  pass, and the final report says which of these were run and which were not.
- Page text is at a 5th-grade level and is read aloud once before merging.

## Risks

- VED ratios may not carry the counts behind them, so some group cells will say "not
  totaled". That is acceptable and honest, but it may disappoint.
- School-to-member mapping for `town/...` members may need registry corrections.
- The VED lags by a year, and the 2026-27 year arrives mid-winter. The page must show the
  year of each figure so a reader never mistakes old for current.
