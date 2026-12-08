# Design: side-by-side comparison page for each merger group

Status: draft, pending approval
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
  it cannot yet show the VED "full dataset" download URLs. Per AGENT.md the fix is to improve
  the tool (for example a `--links` option), not to fall back to a browser.
- Pipeline pattern: raw files into `intake/` (LFS-tracked spreadsheets), importers in
  `tools/` write `warehouse/`, `npm run build:data` writes `site/src/generated/`, pages read
  that. Follow it.
- Site checks: `cd site && npm run build && npm run check`, root `npm run typecheck`,
  `npx vitest run`.
- Astro 7 with Sätteri markdown; follow existing page and component conventions.

## What the repo and the VED give us

- **Same IDs (confirmed by the project owner).** The registry's `aoe_org_id` (school
  `PS001`, and so on) is the key the VED uses (`ORG_ID`, `OrganizationIdentifier`,
  `StateOrganizationID`). The builder verifies this on the real files and reports unmatched
  rows both ways, the same way the coverage dashboard does for budgets. AGENT.md quirk 1 shows
  AOE spells keys differently from endpoint to endpoint, so expect three spellings.
- **Roll-up path.** Each registry school has `operated_by` (its district) and
  `supervisory_union`. VED values come at school, SU/SD and state level. Committee members
  are `ud/...` districts, `town/...` districts and career-technical centers
  (`techcenter/...`). In the current committee list: 18 committees, 116 district lines,
  5 technical centers. The builder confirms how `town/...` members resolve to schools.
- **Technical centers** have no resident pupils. They get a labelled column or a note, not a
  column of empty cells.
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
- Suppressed (small-count) values reuse the suppressed-value representation, shown in plain
  words ("withheld to protect students"), never as zero or blank. A group total that depends
  on a withheld part is a range or "cannot be totaled", never a number from a made-up centre.
- A CSV of the table is offered (the RFP stresses exportable reports; committees work in
  spreadsheets). The CSV carries the source and school year on every row.
- Each page states what it is not (not the state's tool, not a recommendation) and links to
  the group page and to the AOE Dashboard.

## What is left to the builder

- Find the VED download URLs, extend `vt:fetch` as needed, record file name, date and
  sha256 in `intake/`.
- Importers, file layouts, and the exact school-to-member roll-up rules.
- Which years to show per measure, from what the files hold.
- The plain-language wording of each row, the page layout, and mobile and print styling.
- A coverage report (VED rows with no registry match, and registry schools with no VED row)
  kept beside the existing coverage dashboard.
- Tests, including a golden check that a group total equals the sum of its members' counts.

## Done means

- A compare page exists for every committee the group page lists, built from real VED files.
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
