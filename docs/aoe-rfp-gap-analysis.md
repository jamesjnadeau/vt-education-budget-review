# AOE "District Improvement and Merger Tools" RFP vs. this project

Written 2026-12-18 against `origin/main` at `9631bf4` (PR #147). Updated 2026-12-20 (to `8787bef`) and again **2026-12-21 against `origin/main` at `351ba75`** (after #149–#189). Open PRs that touch this are counted as in progress, not shipped: #191 (sparse test population), #175 (spec for #184, now stale), #178 (draft letters), #126 (resident-first spec). This is a read-only comparison: the counts below come from scripts and the repo files, and no feature was built for this document.

## What to work on next

Ordered by how much each item closes the gap to the SOW, and by whether anything blocks it. SOW dates: Foundation Formula Calculator 2027-01-15, Equity Index Tool and staffing matrix 2027-02-28.

| # | Work | Closes (RFP / SOW item) | Blocked on | Size |
|---|---|---|---|---|
| 1 | **Load the four missing Vermont Education Dashboard files** (Course Enrollment, Exclusionary Discipline, Student Characteristics, Staff Information) and fill the 4 `not_loaded` compare rows. Needs a `vt:fetch --links` option to reach the page links. | Equity index: access, supports, resources; the staffing matrix's data (SOW phase 3) | Nothing. | Medium |
| 2 | **Save and compare several merger configurations side by side.** | Integrated scenario platform; "compare current and future" | Nothing. | Medium |
| 3 | **Foundation as a selectable mode in the main tool**, so the reader no longer types the local yield. | Foundation Formula Calculator (SOW phase 2, due 2027-01-15) | Nothing for the mode. Whether to model AIR's recommended weights beside Act 73's is an owner decision (see below). | Medium |
| 4 | **Automated accessibility check in CI** (axe or pa11y on the built site). | Section 508 | Nothing. | Small |
| 5 | **Small fixes from the audit:** E10 (the LTWADM page links the Dec 11 calculator, which AOE has replaced five times), C3 (apply the § 4019(d) inflation adjustment; today the grants are only labelled), merge #191, close or retarget #175 (its work shipped in #184). | Transparent parameters; plain-language pages | #191 is the owner's ruling; the rest nothing. | Small |
| 6 | **Capture the RFP, bidders' deck, facilitator memo and SOW in `intake/`** with `npm run vt:fetch`, so this document's sources are on file. | Provenance | Nothing. | Small |

Owner decisions that gate the rest (none is recorded as settled):
- Anything that scores or rates (quality rubric, equity score): README rule 3 forbids it.
- Line-item budget and staffing-range recommendations (RFP only; conflicts with `scenario.ts` using published totals).
- Whether the § 4010(e) floor reaches the foundation payment (F1/F2).
- **New:** the JFO/AIR foundation-formula report (December 2026) recommends a different base and weights from Act 73 ($12,988 base; economic disadvantage 0.99; English learner 1.40; no sparsity adjustment) and models the 18 Act 170 groupings (about $27M, 1.3%). It needs a Legislature vote in January. Whether this site models it is an owner call. Source: the 2026-12-21 news log; only Volume I and the executive summary were read there.
- Whether to send the audit findings to AOE (draft letters, #178).

## What changed since 2026-12-18

| Gap on 2026-12-18 | Now | Done by |
|---|---|---|
| 78 of 131 districts could not be combined | **All 120 listed districts are ready** (`npm run build:data` then `npm run combiner:coverage`: listed 120, ready 120, blocked 0; re-run 2026-12-21). The 11 places with no school budget are not listed, and the page says why. | #155, #160, #161, #164 |
| Group 11 had no combined total | Group 11 runs. Towns served by two districts get the pooled rate when every serving district is picked. | #161, #164, #166 |
| No CSV/PDF export from the combiner and foundation pages | Printable reports and CSV for both; the report says when a town is also billed by another district. | #163, #188 |
| FY2027 parameter file draft | FY2027 is `status: verified`. FY2028 is a signed draft. FY2030 foundation stays draft until the formula starts (owner decision 2026-12-19). | #151, #159 |
| Combiner "rate today" and "change" blank | **Shipped.** Each district carries the State's own FY2026 weighted amounts; rate today and change show for every town a district serves alone; towns that differ from the published rate carry a note. | #167–#170, #172 |
| Our numbers never checked against the law | **Audit merged** (#171). Fixed since: C1 (the combiner's pooled Act 84 decrease starts at the members' largest) and E5 in #172; D1, D2, D3 (`/model/` shows AOE's pupil count and the Tax Department's rounded billed rate, with the Tax rate beside ours) in #184, #189; E2–E4, E1, E8, E9 in #176, #177; six wrong rate notes removed and the rest derived in #180, #182. | #171, #172, #176, #177, #180, #182, #184, #189 |
| AOE's FY2028 LTWADM calculator not in the repo | All six versions (Dec 11–18) are in `intake/`; the newest is imported. | #174 |
| Foundation floor wording | Floor wording and Sec. 82(a) citations shipped; whether the § 4010(e) floor reaches the payment is still open (F1/F2). | #158, #162 |

**Still open from the audit:** C3 (grants labelled, adjustment not applied), E10 (stale calculator link), E7 and C4 (sign-off worksheet merged in #183, nothing signed), D4 (owner ruled 2026-12-21; the change is open as #191), B5/B6 and A1/A5 (data requests; draft letters #178).

**State side, as far as public documents show (2026-12-21):**
- The Secretary's December 16 report to the State Board still calls the quality framework "proposed". It adds a drop of about 6% in reported poverty counts and promises a public district-level review.
- AOE has said it selected a contractor, but no public document names it.
- I found no published rubric (SOW phase 1, due 2026-12-09) and no state Foundation Formula Calculator yet (phase 2, due 2027-01-15).
- The JFO/AIR formula report is out (see the owner decisions above).

## What the state actually bought (SOW differs from the RFP)

| SOW phase | Due |
|---|---|
| 1. Educational Quality Rubric (for State Board) | 2026-12-09 |
| 2. Foundation Formula Calculator + Equity Index criteria | 2027-01-15 |
| 3. Staffing and Resource Matrix + Equity Index Tool | 2027-02-28 |
| 4. Training, office hours, testing, final package | Mar to 2027-05-31 |

The RFP's Strategic Budget Development Tool (Phase 2 Task 2) and Integrated Scenario Planning Platform (Phase 3 Task 1) are not in the SOW. Merger committees' final reports are due 2027-09-01.

## Requirement by requirement (as of 2026-12-21)

| RFP / SOW item | In the repo today | Still to implement |
|---|---|---|
| Quality rubrics (educational quality, fiscal sustainability) | Nothing. | Nothing buildable without an owner decision: README rule 3 and the compare-page spec forbid scores, ranks and verdicts. The State's own framework is not published yet. |
| Equity index: access, outcomes, supports, resources; district and school profiles; disparities | `/groupings/<n>/compare/` sorts rows under the same four headings (the sort is ours). Loaded rows: pupils, enrollment, chronic absence, attendance, graduation, ELA and math goal, education spending, homestead rate. No score, by design. | **Unchanged.** Still `not_loaded` (4 rows in `registry/compare-rows.yaml`): advanced courses, discipline, extra-help pupils and pupils per teacher. Not published by the state, so shown as gaps: work-based learning, extracurriculars, mental health and MTSS. Not covered at all: CTE, early college and dual enrollment, early intervention, program availability. There are no school-level profiles and no student-group breakdowns. |
| Foundation Formula Calculator | `/model/foundation/` and step 8 of Funding & Taxes: the FY2030–2034 phase-in, a today's-dollars deflator, formula strips from the engine, and print and CSV. `/combiner/` pools any of the 120 listed districts. | **Shown as "at least":** the foundation card stays an "at least" figure; the audit (#171 C2) shows "at least" is unsafe for FY2031–33 if the § 4010(e) floor applies (F1/F2 owner decision). **Not inflation-adjusted:** the small and sparse grants are labelled "FY2025 dollars" (#176) but the § 4019(d) adjustment is not applied (#171 C3). **Not built:** foundation is not yet a selectable mode in the main tool, and the reader still types the local yield. **Not modelled:** enrollment change is typed in, not projected, and only whole districts pool (no closing or moving a school). |
| Compare current and future, show assumptions | Yes. Assumption register, formula strips, shareable links. | None for the mechanics. |
| Exportable reports and visualizations | **Done:** printable reports and CSV for the combiner and foundation pages (#163). CSV and print on the compare pages and the LTWADM table. | A one-page summary a committee could drop into its final report, if wanted beyond the printable report. |
| Strategic Budget Development Tool (RFP only) | `scenario.ts` applies one consolidation factor to published totals; per-SU budget documents. | Line-item staffing, programming, transportation and facilities models. These conflict with `scenario.ts`'s rule that merger math runs on published totals only. Needs a decision. |
| Staffing and Resource Matrix / workforce tool | Nothing. Class-size minimum and small/sparse rules are modelled. | Staff FTE data, recommended staffing ranges (the state's call) and a current-vs-recommended comparison. |
| Integrated scenario platform (RFP only) | Finance (combiner, foundation) and facts (compare pages) are separate pages. | One scenario carrying quality, equity, staffing and finance; saving and comparing several configurations side by side (**still not built**); reporting templates. |
| Transparent, adaptable parameters | Dated parameter files with citations, sign-off and goldens; the engine refuses unverified inputs. FY2025–FY2027 verified. The audit's C1, D1, D2, D3 are fixed. | Open: C3 (inflation adjustment), E7 and C4 (worksheet merged, nothing signed), D4 (#191), the FY2028 excess-spending base (not on file). |
| Section 508 | `aria-` attributes throughout; no automated accessibility check in `.github/workflows` (6 workflows, none runs axe, pa11y or Lighthouse). | **Unchanged.** Automated accessibility check in CI. |
| Plain-language explanation per tool | AGENT.md 5th-grade rule, FAQ, methodology, explanations; new methodology pages for sparsity weights (#170). | Audit E2–E5 are fixed (#176, #172); E10 (stale calculator link) is open. |
| Training, office hours, demos, state branding | None, and not site features. | Out of scope. |

## Candidates, by what blocks them

1. **Buildable now:** the table at the top of this file (items 1 to 6).
2. **Needs data first:** the SY2022-23 poverty and EL counts (#171 A1, A5); AOE's per-district excess-spending bond exclusions and threshold worksheet (B5, B6); the VLC's redrawn rosters; AOE's published FY2028 excess-spending base.
3. **Needs an owner decision:** see "What to work on next".
4. **Not features:** training, office hours, project reports, state branding.

## Not checked

- Who won the contract, and whether the State Board has adopted the framework since December 16.
- Whether a state Foundation Formula Calculator has shipped (due 2027-01-15).
- Nothing was built or tested for this document. Run for the 2026-12-21 update: `npm run build:data` and `npm run combiner:coverage` only (not validate, typecheck, vitest, or the site build). State-side facts come from the 2026-12-21 news log, not a fresh fetch. The figures are from `npm run combiner:coverage`, `registry/compare-rows.yaml`, the parameter file headers, `.github/workflows/` and the merged PR titles and bodies.
