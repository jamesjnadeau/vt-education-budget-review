# AOE "District Improvement and Merger Tools" RFP vs. this project

Written 2026-12-18 against `origin/main` at `9631bf4` (PR #147). **Updated 2026-12-20** against `origin/main` at `8787bef` (after #149–#170, #173 and #174). Open PRs #171 (the law and AOE audit) and #172 (combiner rate today, a draft) are counted as in progress, not shipped. This is a read-only comparison: the counts below come from scripts and the repo files, and no feature was built for this document.

## What changed since 2026-12-18

| Gap on 2026-12-18 | Now | Done by |
|---|---|---|
| 78 of 131 districts could not be combined | **All 120 listed districts are ready** (`npm run combiner:coverage`: listed 120, ready 120, blocked 0). The 11 places with no school budget are not listed, and the page says why. | #155 plan, #160, #161 (State's own student counts), #164 |
| Group 11 had no combined total | Group 11 runs with all its members. Towns served by two districts get the pooled rate when every serving district is picked (40 of 42 such towns). | #161, #164, #166 |
| No CSV/PDF export from the combiner and foundation pages | Printable report pages and CSV downloads for both. | #154 plan, #163 |
| FY2027 parameter file still draft; FY2030 file draft | FY2027 is `status: verified`, with six golden fixtures. FY2028 is a signed draft. FY2030 foundation **stays draft until the formula starts**; that is an owner decision (2026-12-19), not missing work. | #151, #159 |
| Combiner "rate today" and "change" columns blank | Plan merged (#167). P0 and P1 merged: the State's 2025 town population file, water area, and the density box starting from it (#168, #169, #170). **P2 is open as draft #172**: each district carries the State's own FY2026 weighted amounts, so "rate today" and "change" show for every town a district serves alone. | #167–#170, #172 (open) |
| Foundation floor wording | Floor wording and Sec. 82(a) citations are on the phase-in shares. A review worksheet for the transition and floor is merged; whether the § 4010(e) floor reaches the payment is still open (follow-ups F1/F2). | #158, #162 |
| Our numbers never checked against the law end to end | **New:** a step-by-step audit of the engine against the statute and AOE's published files (#171, open). It found AOE departures (one-year counts, land + water, unfinished-year small-school enrollment, Newport Town above the cap, Act 84 decreases built on the wrong count) and engine issues of our own (below). | #171 (open) |
| AOE's FY2028 LTWADM calculator not in the repo | All six versions (Dec 11–18) are in `intake/`, and the newest is imported to `warehouse/aoe-weighting/fy2028.yaml`. | #174 |

**State side, as far as public documents show (2026-12-20):**
- The Secretary's December 16 report to the State Board still calls the quality framework "proposed".
- AOE has said it selected a contractor, but no public document names it.
- I found no published rubric (SOW phase 1, due 2026-12-09) and no state Foundation Formula Calculator yet (phase 2, due 2027-01-15).

## What the state actually bought (SOW differs from the RFP)

| SOW phase | Due |
|---|---|
| 1. Educational Quality Rubric (for State Board) | 2026-12-09 |
| 2. Foundation Formula Calculator + Equity Index criteria | 2027-01-15 |
| 3. Staffing and Resource Matrix + Equity Index Tool | 2027-02-28 |
| 4. Training, office hours, testing, final package | Mar to 2027-05-31 |

The RFP's Strategic Budget Development Tool (Phase 2 Task 2) and Integrated Scenario Planning Platform (Phase 3 Task 1) are not in the SOW. Merger committees' final reports are due 2027-09-01.

## Requirement by requirement (as of 2026-12-20)

| RFP / SOW item | In the repo today | Still to implement |
|---|---|---|
| Quality rubrics (educational quality, fiscal sustainability) | Nothing. | Nothing buildable without an owner decision: README rule 3 and the compare-page spec forbid scores, ranks and verdicts. The State's own framework is not published yet. |
| Equity index: access, outcomes, supports, resources; district and school profiles; disparities | `/groupings/<n>/compare/` sorts rows under the same four headings (the sort is ours). Loaded rows: pupils, enrollment, chronic absence, attendance, graduation, ELA and math goal, education spending, homestead rate. No score, by design. | **Unchanged.** Still `not_loaded` (4 rows in `registry/compare-rows.yaml`): advanced courses, discipline, extra-help pupils and pupils per teacher. Not published by the state, so shown as gaps: work-based learning, extracurriculars, mental health and MTSS. Not covered at all: CTE, early college and dual enrollment, early intervention, program availability. There are no school-level profiles and no student-group breakdowns. |
| Foundation Formula Calculator | `/model/foundation/` and step 8 of Funding & Taxes: the FY2030–2034 phase-in, a today's-dollars deflator, formula strips from the engine, and print and CSV. `/combiner/` pools any of the 120 listed districts. | **Rate today and change on the combiner:** #172 (draft) finishes it. **Shown as "at least":** the foundation card stays an "at least" figure; the audit (#171 C2) shows "at least" is unsafe for FY2031–33 if the § 4010(e) floor applies (F1/F2 owner decision). **Not inflation-adjusted:** the small and sparse grants lack the § 4019(d) inflation adjustment (#171 C3). **Not built:** foundation is not yet a selectable mode in the main tool, and the reader still types the local yield. **Not modelled:** enrollment change is typed in, not projected, and only whole districts pool (no closing or moving a school). |
| Compare current and future, show assumptions | Yes. Assumption register, formula strips, shareable links. | None for the mechanics. |
| Exportable reports and visualizations | **Done:** printable reports and CSV for the combiner and foundation pages (#163). CSV and print on the compare pages and the LTWADM table. | A one-page summary a committee could drop into its final report, if wanted beyond the printable report. |
| Strategic Budget Development Tool (RFP only) | `scenario.ts` applies one consolidation factor to published totals; per-SU budget documents. | Line-item staffing, programming, transportation and facilities models. These conflict with `scenario.ts`'s rule that merger math runs on published totals only. Needs a decision. |
| Staffing and Resource Matrix / workforce tool | Nothing. Class-size minimum and small/sparse rules are modelled. | Staff FTE data, recommended staffing ranges (the state's call) and a current-vs-recommended comparison. |
| Integrated scenario platform (RFP only) | Finance (combiner, foundation) and facts (compare pages) are separate pages. | One scenario carrying quality, equity, staffing and finance; saving and comparing several configurations side by side (**still not built**); reporting templates. |
| Transparent, adaptable parameters | Dated parameter files with citations, sign-off and goldens; the engine refuses unverified inputs. FY2025–FY2027 verified. | **New, from the audit (#171):** <br>• The combiner gives a merged district an Act 84 decrease of 0, though Act 183 Sec. 17 gives it the largest decrease of its members (C1). This matters more once #172 shows "change". <br>• `/model/` divides by its own pupil count, not AOE's (D1). <br>• Billed rates skip the Department's 4-place CLA ÷ SA rounding (D2). |
| Section 508 | `aria-` attributes throughout; no automated accessibility check in `.github/workflows` (6 workflows, none runs axe, pa11y or Lighthouse). | **Unchanged.** Automated accessibility check in CI. |
| Plain-language explanation per tool | AGENT.md 5th-grade rule, FAQ, methodology, explanations; new methodology pages for sparsity weights (#170). | **From the audit:** fix the stale or unsupported public sentences (#171 E2–E5, E10). |
| Training, office hours, demos, state branding | None, and not site features. | Out of scope. |

## Candidates, by what blocks them

1. **Buildable now:**
   - Review and merge #172.
   - Fix the combiner's Act 84 merger decrease (#171 C1).
   - Default `/model/` to AOE's published pupil count (D1).
   - Fix the stale public sentences (#171 E2–E5, E10).
   - Inflation-adjust the small and sparse grants or label them (C3).
   - Save and compare several merger configurations.
   - Add an accessibility check to CI.
2. **Needs data first:**
   - The Staff Information, Student Characteristics, Course Enrollment and Exclusionary Discipline files from the Vermont Education Dashboard (the page links need a `vt:fetch --links` option).
   - AOE's per-district excess-spending bond exclusions and threshold worksheet (#171 B5, B6).
   - The SY2022-23 poverty and EL counts (#171 A1, A5).
   - The VLC's redrawn rosters.
   - The RFP, bidders' deck, facilitator memo and SOW are still not in `intake/`.
3. **Needs an owner decision:**
   - Anything that scores or rates (rubric, equity score).
   - Line-item budget and staffing recommendations.
   - Whether the § 4010(e) floor reaches the foundation payment (F1/F2).
   - Whether to raise the audit findings with AOE (draft email exists).
4. **Not features:** training, office hours, project reports, state branding.

## Not checked

- Who won the contract, and whether the State Board has adopted the framework since December 16.
- Whether a state Foundation Formula Calculator has shipped (due 2027-01-15).
- Nothing was built or tested for this document. The figures are from `npm run combiner:coverage`, `registry/compare-rows.yaml`, the parameter file headers, `.github/workflows/` and the merged PR titles and bodies.
