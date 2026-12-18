# AOE "District Improvement and Merger Tools" RFP vs. this project

Written 2026-12-18. Project state read from `origin/main` (fetched 2026-12-18 14:11 -0500, head `9631bf4`, PR #147), not from the checked-out `feat/economics-section` branch. Read-only comparison: no build, test or validate run.

## Sources

- RFP, rev. 8/10/26: https://www.vermontbusinessregistry.com/bidAttachments/75032/VT%20AOE%20District%20Imp%20Merger%20Tools%20RFP%20rev%208-10-26.pdf (via web_extract; not a vermont.gov host)
- Bidders' conference deck, Act 170 facilitator memo (2026-10-23), and the contract's Attachment A (Statement of Work): fetched with `npm run vt:fetch` on 2026-12-18 and read with pdftotext. None of the four documents is in `intake/` yet; capturing them (with provenance) is a follow-up. The compare-page spec (`docs/superpowers/specs/2026-12-08-group-comparison-page-design.md`) already says the RFP is not captured.

## What the state actually bought (SOW differs from the RFP)

| SOW phase | Due |
|---|---|
| 1. Educational Quality Rubric (for State Board) | 2026-12-09 |
| 2. Foundation Formula Calculator + Equity Index criteria | 2027-01-15 |
| 3. Staffing and Resource Matrix + Equity Index Tool | 2027-02-28 |
| 4. Training, office hours, testing, final package | Mar to 2027-05-31 |

The RFP's Strategic Budget Development Tool (Phase 2 Task 2) and Integrated Scenario Planning Platform (Phase 3 Task 1) are not listed in the SOW I fetched. Merger committees' final reports are due 2027-09-01.

## Requirement by requirement

| RFP / SOW item | In the repo today | Still to implement |
|---|---|---|
| Quality rubrics (educational quality, fiscal sustainability) | Nothing. | Nothing buildable without an owner decision: README rule 3 and the compare-page spec forbid scores, ranks and verdicts. |
| Equity index: access, outcomes, supports, resources; district and school profiles; disparities across schools and student groups | `/groupings/<n>/compare/` sorts rows under the same four headings (spec says the sort is ours). Loaded rows: pupils, enrollment, chronic absence, attendance, graduation, ELA and math goal, education spending, homestead rate. No score by design. | Rows still `not_loaded`: advanced courses (Course Enrollment), discipline (Exclusionary Discipline), extra-help pupils (Student Characteristics), pupils per teacher (Staff Information). Not published by the state, so shown as gaps: work-based learning, extracurriculars, mental health, MTSS. Not covered at all: CTE, early college/dual enrollment, early intervention access, program availability. Profiles are by merger group member (district or SU), not school; no student-group breakdowns of outcomes. |
| Foundation Formula Calculator | Strongest match. `/model/foundation/` plus step 8 of Funding & Taxes: FY2030-2034 phase-in, today's-dollars deflator, formula strips from the engine. `/combiner/` pools districts and compares each town's rate today vs. pooled. | Foundation card is an "at least" figure and lists what it leaves out. `fy2030-foundation.yaml` has `status: draft`; FY2027 is also draft. Selectable foundation mode inside the main tool (phase 2 of the foundation-compare design) not built. Reader must type the local yield. Enrollment and demographic change are typed in, not projected. Only pooling of whole districts; no closing or moving a school. 78 of 131 districts could not be combined as of the 2026-12-17 spec (missing budget data). Group 11 has no combined total. VLC's redrawn 18-committee roster not obtained. |
| Compare current and future, show assumptions | Yes. Assumption register and formula strips; shareable links. | None for the mechanics. |
| Exportable reports and visualizations | Print stylesheet on `/combiner/` and `/model/`; CSV download and print on compare pages and the LTWADM table. | CSV/PDF export of combiner and foundation results; a summary report a committee could drop into its final report. |
| Strategic Budget Development Tool (RFP only) | `scenario.ts` single consolidation factor on published totals; per-SU budget documents (16 added in #138). | Line-item staffing, programming, transportation, facilities models. Conflicts with `scenario.ts`'s own rule that merger math runs on published totals only, because districts slice budgets differently. Needs a decision. |
| Staffing and Resource Matrix / workforce tool | Nothing. Class-size minimum and small/sparse rules are modeled. | Staff FTE data (research ticket T5 on unmerged PR #126), recommended staffing ranges (the state's call, not ours), current-vs-recommended comparison. |
| Integrated scenario platform (RFP only) | Finance (combiner, foundation) and facts (compare pages) are separate pages. | One scenario carrying quality, equity, staffing and finance; save and compare several configurations; transition priorities; reporting templates; bright-spot mapping; state-level view. |
| Transparent, adaptable parameters | Yes: dated parameter files with citations, sign-off, goldens; refusal to compute from unverified inputs. | Countersign FY2027 and FY2030 files. |
| Section 508 | `aria-` attributes in 51 files. No axe, pa11y or Lighthouse step in `.github/workflows`; no conformance statement. | Automated accessibility check in CI. Applies to the state's deliverables; for us it is good practice. |
| Plain-language explanation per tool | AGENT.md 5th-grade rule, FAQ, methodology, explanations section. | Per-tool "what it answers / how to read it / limits" for any new tool. |
| Training, office hours, recorded demos, state brand/logo | None, and not site features. | Out of scope. Spec also says nothing may look official. |

## Candidates, by what blocks them

1. **Buildable now:** CSV/print export from the combiner and foundation pages; save and compare several merger configurations side by side; group 11 combined total; countersign FY2027 and FY2030 parameter files.
2. **Needs data first:** Staff Information, Student Characteristics, Course Enrollment and Exclusionary Discipline files from the Vermont Education Dashboard (not on data.vermont.gov per the compare spec; the page links need a `vt:fetch --links` option); the VLC's redrawn rosters; budget data for the 78 districts that cannot yet be combined.
3. **Needs an owner decision:** anything that scores or rates (rubric, equity score); line-item budget and staffing recommendations.
4. **Not features:** training, office hours, project reports, state branding.

## Not checked

- Whether AOE has published the Dec 9 rubric, or who won the contract.
- Whether any state tool already shipped.
- Nothing was built, tested or validated.
