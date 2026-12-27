# AOE "District Improvement and Merger Tools" RFP vs. this project

Written 2026-12-18 against `origin/main` at `9631bf4` (PR #147). Updated 2026-12-20, 2026-12-21, and **refreshed 2026-12-27 against `origin/main` at `52d9d68` (after #190–#212)**. #196, which the 12-21 version counted as built but unmerged, merged the same day, so everything it built is now on `main`. Still-open PRs that touch this: #199 and #201 (draft letters to AOE for equity data and the data AIR got), #178 (draft audit letters), #126 (resident-first spec). None of the letters has been sent. This is a read-only comparison; no feature was built for this document.

## What to work on next

SOW dates: Foundation Formula Calculator 2027-01-15 (19 days out), Equity Index Tool and staffing matrix 2027-02-28. Status as of 2026-12-27.

| # | Work | Status | What is left | Closes |
|---|---|---|---|---|
| 1 | **Foundation Formula Calculator** (due 2027-01-15) | **On `main`.** Act 73 foundation at `/model/foundation/` and step 8; the JFO/AIR formula beside it (`model/src/air-formula.ts`, goldens reproduce AIR's Exhibit 11); printable report and CSV for both; share links carry the AIR counts. Since 12-21: the AIR card's special-education boxes start from federal IDEA counts (#206, from #205), and both tools can run on our own student projections for 2030-2034 (#208, from #207). | The AIR figure is still \"at least\": the type-to-group table behind the special-ed counts is unsigned (#205), the counts are federal December counts, not the March 2026 AOE file AIR used (letter #201 asks for it), and staff costs are not wired in. `fy2030-air-recommended.yaml` stays `draft` by design (a recommendation, not law). Whether the § 4010(e) floor reaches the payment (F1/F2) is an owner decision. | Foundation Formula Calculator |
| 2 | **Equity data (4 Vermont Education Dashboard files)** | **Blocked on AOE.** Unchanged since 12-21: the state's files are 2021 snapshots or missing, the owner chose not to import them, and the four compare rows say \"No current figure\". | Owner sends the draft request (#199). Import when current files arrive. | Equity index: access, supports, resources |
| 3 | **Staffing and resource matrix** (due 2027-02-28) | **Data side started.** AOE's Teacher and Staff FTE report is in the warehouse for FY2020-FY2026 (FTE, salary, benefits by school and job; #202, #203) and `model/src/staff-pay.ts` computes average pay by category (#205). Nothing in the site reads the FTE data. | Decide what the matrix shows (the State's recommended ranges are the State's call, not ours). Then build a current-staffing view from the FTE data. Pupils-per-teacher on the compare pages is still `not_loaded`. | Staffing matrix |
| 4 | **Save and compare several merger configurations** | Not started. | Whole item. Only the RFP's scenario platform needs it; it is not in the SOW. | Integrated scenario platform |
| 5 | **Small leftovers** | Accessibility CI, E10, E7/C4, D4, #175 and the RFP papers are all done (see below). | Two known axe violations are listed in `scripts/a11y-known.json` (the tax-rate chart's year links on the Stowe and Ira town pages). The check covers 17 pages. Open from the audit: B5/B6 and A1/A5 (data requests, draft letters #178). | Section 508 |

Owner decisions that gate the rest (none is recorded as settled unless marked):
- Anything that scores or rates (quality rubric, equity score): README rule 3 forbids it.
- Line-item budget and staffing-range recommendations (RFP only; conflicts with `scenario.ts` using published totals).
- Whether the § 4010(e) floor reaches the foundation payment (F1/F2).
- **Settled:** the site models the JFO/AIR formula, labelled \"an estimate, not a State figure\" (2026-12-21). The report recommends a different base and weights from Act 73 ($12,988 base; economic disadvantage 0.99; English learner 1.40; no sparsity adjustment) and needs a Legislature vote in January.
- **Settled:** a separate foundation entry in the mode switch was dropped (2026-12-21); C3 keeps the \"FY2025 dollars\" label and does not apply the § 4019(d) adjustment (2026-12-21).
- **Settled 2026-12-26/27:** our town projection averages the aged-cohort and county-share methods; towns whose State count is a two-sided range get no projection.
- Whether to send the draft letters (#178, #199, #201). Nothing has been sent.

## What changed since 2026-12-21

| Gap or item on 2026-12-21 | Now | Done by |
|---|---|---|
| #196 (Foundation stand-in, accessibility CI, E10, RFP papers in `intake/`) built but not merged | **Merged 2026-12-21.** `intake/aoe-rfp/2026-08-rfp-8626-district-improvement-merger-tools/` holds the RFP and bidder Q&A; `.github/workflows/accessibility.yml` and `scripts/a11y-check.mjs` run axe-core on 17 built pages. The workflow has run on `main` and passed (2026-12-27). It passes with 2 known violations listed, not with 0. | #196 |
| Audit E7 and C4 unsigned | Signed by the owner and merged: FY2026 yields and the nonhomestead rate cite Act 24; small and sparse grant numbers are marked contingent. | #192 |
| What-if density box started blank or from the 2020 count | `/model/` and the foundation page start it from the State's own population density for the year, measured with lake water, as the combiner does. | #194, #197, #198, #200 |
| Small combiner leftovers | Hidden entries out of the report, density ceiling from its parameter, Act 84 source cited. | #193 |
| Audit repro counted Barton twice; stale 119/122 claims | Fixed. AOE's Jan 9 update and Act 127 captured. | #195 |
| No staff data | AOE's Teacher and Staff FTE report (FY2020-FY2026, 354 to 363 organizations a year) is in `warehouse/aoe-staff-fte/`. Federal CCD, CRDC and IDEA 618 files are in `intake/federal-gap-data/`. | #202, #203 |
| AIR card's special-education boxes started empty (every figure \"at least\" and missing special ed) | They start from federal IDEA counts in AIR's four cost groups, with a range where a small count is hidden; 128 of 131 districts have counts. | #205, #206 |
| Student counts were today's counts only | Our own town-by-town projection to FY2034 (statewide about 82,460 in FY2026 to about 71,350, down 13.5%; typical town miss on past years 4.8%, against 7.9% for \"no change\"). Combiner and foundation page can run on it; `/model/foundation/projections/` explains the method; town pages under `/my/` show a projection and range; the Modeling menu has \"Student Population Best Guess\"; grade bands (preschool, K-5, 6-8, 9-12) on town pages. | #207, #208, #210, #211 |
| Built-page tests were skipped in CI | CI now runs the site tests against the built site and fails on any skip. | #212 |
| Essex feedback | 2025 people figure, Essex Junction schools, \"Up next\" on explanations. | #204 |

Unchanged since 12-21: the four equity files (still blocked on AOE), the quality rubric (not buildable), the scenario platform (not started), and the line-item budget tool (needs a decision).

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

**Still open from the audit:** B5/B6 and A1/A5 (data requests; draft letters #178).

**State side, as far as public documents show (2026-12-21):**
- The Secretary's December 16 report to the State Board still calls the quality framework "proposed". It adds a drop of about 6% in reported poverty counts and promises a public district-level review.
- AOE has said it selected a contractor, but no public document names it.
- I found no published rubric (SOW phase 1, due 2026-12-09) and no state Foundation Formula Calculator yet (phase 2, due 2027-01-15).
- The JFO/AIR formula report is out (see the owner decisions above).
- Nothing newer than 2026-12-21 was checked for state-side facts. The 2026-12-27 weekly tracker (#209) shows merger-committee pages changed in 13 of 18 groups; that is not read here.

## What the state actually bought (SOW differs from the RFP)

| SOW phase | Due |
|---|---|
| 1. Educational Quality Rubric (for State Board) | 2026-12-09 |
| 2. Foundation Formula Calculator + Equity Index criteria | 2027-01-15 |
| 3. Staffing and Resource Matrix + Equity Index Tool | 2027-02-28 |
| 4. Training, office hours, testing, final package | Mar to 2027-05-31 |

The RFP's Strategic Budget Development Tool (Phase 2 Task 2) and Integrated Scenario Planning Platform (Phase 3 Task 1) are not in the SOW. Merger committees' final reports are due 2027-09-01.

## Requirement by requirement (as of 2026-12-27)

| RFP / SOW item | In the repo today | Still to implement |
|---|---|---|
| Quality rubrics (educational quality, fiscal sustainability) | Nothing. | Nothing buildable without an owner decision: README rule 3 and the compare-page spec forbid scores, ranks and verdicts. The State's own framework is not published yet. |
| Equity index: access, outcomes, supports, resources; district and school profiles; disparities | `/groupings/<n>/compare/` sorts rows under the same four headings (the sort is ours). Loaded rows: pupils, enrollment, chronic absence, attendance, graduation, ELA and math goal, education spending, homestead rate. No score, by design. | **Changed since 12-18 (#196):** the 4 `not_loaded` rows (advanced courses, discipline, extra-help pupils, pupils per teacher) now say there is no current public file; the state's only files are from 2021 (see item 2 above). Not published by the state, so shown as gaps: work-based learning, extracurriculars, mental health and MTSS. Not covered at all: CTE, early college and dual enrollment, early intervention, program availability. There are no school-level profiles and no student-group breakdowns. |
| Foundation Formula Calculator | `/model/foundation/` and step 8 of Funding & Taxes: the FY2030–2034 phase-in, a today's-dollars deflator, formula strips from the engine, and print and CSV. `/combiner/` pools any of the 120 listed districts. | **Shown as "at least":** the foundation card stays an "at least" figure; the audit (#171 C2) shows "at least" is unsafe for FY2031–33 if the § 4010(e) floor applies (F1/F2 owner decision). **Not inflation-adjusted:** the small and sparse grants are labelled "FY2025 dollars" (#176) and the § 4019(d) adjustment is deliberately not applied (owner, 2026-12-21). **Changed in #196:** the AIR formula sits beside it, the yield box defaults to the FY2027 yield (a labelled what-if), and a later year with hidden counts loads FY2026. The owner dropped a separate foundation option in the mode switch. **Changed in #206, #208:** the AIR special-education boxes start from federal counts, and both tools can use our own town-level student projections to FY2034 (default stays today's counts; tax rates never use the projection). **Not modelled:** only whole districts pool (no closing or moving a school); district budgets are held the same while counts change; AIR's staff costs are not wired in. |
| Compare current and future, show assumptions | Yes. Assumption register, formula strips, shareable links. | None for the mechanics. |
| Exportable reports and visualizations | **Done:** printable reports and CSV for the combiner and foundation pages (#163). CSV and print on the compare pages and the LTWADM table. | A one-page summary a committee could drop into its final report, if wanted beyond the printable report. |
| Strategic Budget Development Tool (RFP only) | `scenario.ts` applies one consolidation factor to published totals; per-SU budget documents. | Line-item staffing, programming, transportation and facilities models. These conflict with `scenario.ts`'s rule that merger math runs on published totals only. Needs a decision. |
| Staffing and Resource Matrix / workforce tool | Data only. AOE's staff FTE report FY2020-FY2026 is in `warehouse/aoe-staff-fte/` and `staff-pay.ts` averages pay by category; nothing on the site reads it. Class-size minimum and small/sparse rules are modelled. | A current-staffing view built from the FTE data; recommended staffing ranges (the state's call) and a current-vs-recommended comparison. Not checked: that AOE's 70-odd staff categories match AIR's staff types. |
| Integrated scenario platform (RFP only) | Finance (combiner, foundation) and facts (compare pages) are separate pages. | One scenario carrying quality, equity, staffing and finance; saving and comparing several configurations side by side (**still not built**); reporting templates. |
| Transparent, adaptable parameters | Dated parameter files with citations, sign-off and goldens; the engine refuses unverified inputs. FY2025–FY2027 verified. The audit's C1, D1, D2, D3, D4, E7 and C4 are fixed (E7 and C4 signed by the owner and merged in #192). | Open: the FY2028 excess-spending base (not on file). The AIR parameter file has all 14 parameters signed but stays `draft` by design; the special-ed type-to-group table (#205) is unsigned. |
| Section 508 | `aria-` attributes throughout. The axe-core check (#196) runs in CI on 17 built pages and has passed on `main`. Two violations are listed as known (tax-rate chart links on two town pages). #212 makes CI run the built-page site tests instead of skipping them. | Fix the two known violations; pages outside the 17 are unchecked. A screen reader and print preview still need a human (`docs/follow-ups.md`). |
| Plain-language explanation per tool | AGENT.md 5th-grade rule, FAQ, methodology, explanations; new methodology pages for sparsity weights (#170). | Audit E2–E5 are fixed (#176, #172); E10 is fixed in #196. |
| Training, office hours, demos, state branding | None, and not site features. | Out of scope. |

## Candidates, by what blocks them

1. **Buildable now:** a current-staffing view from the FTE data (if you decide what it should show); saving and comparing several merger configurations; the two known accessibility violations.
2. **Needs data first:** AOE's March 2026 special-education counts and AIR's staff types and rates (letter #201); current equity files (letter #199); the SY2022-23 poverty and EL counts (#171 A1, A5); AOE's per-district excess-spending bond exclusions and threshold worksheet (B5, B6); the VLC's redrawn rosters; AOE's published FY2028 excess-spending base.
3. **Needs an owner decision:** see "What to work on next".
4. **Not features:** training, office hours, project reports, state branding.

## Not checked

- Who won the contract, and whether the State Board has adopted the framework since December 16.
- Whether a state Foundation Formula Calculator has shipped (due 2027-01-15).
- Whether any of that changed after 2026-12-21; state-side facts are still from the 2026-12-21 news log.
- #196, #205-#212 numbers are from their PR bodies and the repo; I did not re-run their tests. The 2026-12-27 accessibility run on `main` is from `gh run list`, not its log.
- Nothing was built or tested for this document. Run for this refresh: `npm run build:data` and `npm run combiner:coverage` (listed 120, not listed 11, ready 120, blocked 0). Not run: validate, typecheck, vitest, the site build. The rest comes from `registry/compare-rows.yaml`, `scripts/a11y-check.mjs`, `scripts/a11y-known.json`, `.github/workflows/`, the parameter file headers and merged PR titles and bodies.
