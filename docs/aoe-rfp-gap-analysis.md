# AOE "District Improvement and Merger Tools" RFP vs. this project

Written 2026-12-18 against `origin/main` at `9631bf4` (PR #147). **Last refreshed 2026-12-30 against `origin/main` at `e295e85` (after #217).** This is a comparison only; no feature was built for this document.

Open PRs that touch this: #214 (Act 170 timeline page, which also puts the Statement of Work and AOE's merger memo in `intake/`), #178, #199 and #201 (draft letters, none sent), #126 (resident-first spec).

## What is left to do

SOW dates: Foundation Formula Calculator and equity index criteria 2027-01-15 (16 days out); staffing matrix and equity index tool 2027-02-28. AOE's memo says it expects to publish the tools in late February or March 2027, so the public may not see them on the SOW dates.

### Can be built now

| # | Work | What is there today | What is left | Closes |
|---|---|---|---|---|
| 1 | **Show each district alone beside the merged district, under the new formula** | `/combiner/` step 9 shows the merged district only: its rate under today's rules and under the new formula. The Result step does show each town's rate today and the change, under today's rules. | Run the foundation formula for each member district too, and show those payments beside the merged one. `site/src/scripts/combiner-foundation.ts` says it can't do this today. A reader has to open `/model/foundation/` once per district. | SOW Phase 2, 2.C: compare "existing district configurations and proposed merger scenarios" |
| 2 | **A how-to with a worked merger example** | Each tool has a short "About this tool" fold, and every step shows its math. | A user guide for `/combiner/` that walks through one real group and compares two ways to merge it. | SOW Phase 2, 3.C: "User instructions and worked examples demonstrating comparison of alternative merger configurations" |
| 3 | **Save and compare several merger choices** | Not started. A share link holds one choice. | Whole item. **Correction:** earlier versions said only the RFP's scenario platform needs this. The SOW also asks for comparison across choices (Phase 2, 3.C; Phase 3, 7.C). | SOW comparison items; RFP scenario platform |
| 4 | **Pupils per teacher on the compare pages** | The row says "No current figure". AOE's staff report for FY2020-FY2026 is in `warehouse/aoe-staff-fte/`. For FY2026, all 286 schools matched to our registry have teacher FTE above zero. | Join teacher FTE to enrollment and fill the row. Settle first: which staff categories count as teachers, and what to do with FTE booked to a supervisory union (about 834 of 7,790 teacher FTE is not on a matched school). | Equity index (resources); first piece of the staffing matrix |
| 5 | **Advanced classes and discipline from federal data** | Both rows say "No current figure". **New finding:** the federal Civil Rights Data Collection for 2023-24 covers 295 Vermont schools, and four of its files are already in `intake/`. The same download has Advanced Placement, dual enrollment, calculus, physics, suspension and expulsion files. | Import those files. Known limits: 123 schools have a reserve code, not a number, for out-of-school suspension, and the codes must be read before any total is shown. The data is two school years old. | Equity index (access, outcomes) |
| 6 | **Current-staffing view** | The staff data is imported. No page reads it. | A page or section showing staff by type for each district and for a merged group. Recommended ranges are the State's call. | Staffing matrix, SOW Phase 3, 5.C |
| 7 | **Excel download for `/combiner/`** | `/model/` and `/model/foundation/` have it (#217). `/combiner/` has print and CSV. | Phase 2 of the Excel design; its plan is not written yet. | Exportable reports |
| 8 | **Fix the tax-rate chart's year links** | One known accessibility fault, on every town page. The check lists it for the two town pages it covers. | Fix `RateHistory.astro`, then remove both entries from `scripts/a11y-known.json`. | Section 508 |

### Needs the owner

| Item | Why it matters |
|---|---|
| Check the table that sorts special education types into AIR's four cost groups (`model/src/special-ed-groups.ts`) against AIR Vol. IV, Exhibit 12 | #205 asked for this check "before anything uses it". #206 then put it to use: it sets the starting numbers on the public AIR card. It is still unsigned. |
| Open one Excel file from each page in real Excel | #217 merged with this check listed as open. I found no record that it was done. |
| Send the letters: #199 (equity data), #201 (AIR's data), #178 (audit questions) | Everything in the next table waits on an answer. |
| Rule on a score | The SOW asks the State's tool for an "equity score or comparable standardized assessment". README rule 3 forbids scores and ranks here. Unless that changes, the rubric and the scored index stay out of scope. |
| Rule on line-item budgets | In the RFP, not the SOW. `scenario.ts` uses published totals only. |

### Waiting on the State

| Item | Status on 2026-12-30 |
|---|---|
| FY2028 excess spending base | Not on file, so FY2028 rates stay blank until a reader types one. **Lead:** Colchester and Harwood both plan on an FY2028 threshold of $16,746, and Harwood's slides cite AOE. At 115.5%, only a base of $14,499 rounds to that. AOE's threshold page has no FY2028 figure in its text. Ask AOE or a district for the notice; do not enter a worked-out number. |
| Corrected student counts for FY2026 and FY2027 | AOE says early January, first to districts that sign a confidentiality agreement. When public, our FY2026 results need a re-check, because the combiner runs on AOE's FY2026 counts. |
| Current files for pupils who get extra help, and AOE's own course and discipline files | Asked for in #199. |
| The March 2026 special education counts AIR used | Asked for in #201. The AIR figure stays "at least" until then. |
| Whether the § 4010(e) floor reaches the foundation payment, and which prior year it uses | A question for the State, not an open owner decision (see corrections below). |
| The quality framework | Not published. The State Board committee's Dec 10 draft minutes favor a framework "without creating binding rules, scoring rubrics, or a checklist". The Board plans a February vote. |

### Corrections to earlier versions of this document

- **The § 4010(e) floor (F1/F2) was listed as an owner decision. It was already decided.** The owner ticked F1(a), F2(a) and F3(a) in `docs/foundation-transition-review-worksheet.md`: the floor applies, "previous year" means FY2029 as computed, and the floor stays out of the math with the wording fixed. #162 did the wording. What remains is a drafting question for the State. The audit README still shows an unticked "Decide F1/F2" box.
- **The four equity rows were called "blocked on AOE".** Only AOE's own files are. Pupils per teacher can come from data on file, and two more rows from the federal files (items 4 and 5).
- **The save-and-compare item was called "not in the SOW".** See item 3.
- **The scenario platform may still be coming.** It is not in the SOW, but the Secretary's October 21 report to the State Board says the contractor's work will support "an integrated scenario-planning platform".

### Settled, no action

- The site models the JFO/AIR formula, labelled "an estimate, not a State figure" (2026-12-21). It needs a vote by the Legislature.
- No separate foundation entry in the mode switch; small and sparse grants keep the "FY2025 dollars" label with no inflation adjustment (2026-12-21).
- Town projections average two methods; towns whose State count is a two-sided range get none (2026-12-26/27).

## What changed since 2026-12-27

| Gap on 2026-12-27 | Now | Done by |
|---|---|---|
| `/model/` took one small school | Takes up to 10, and suggests the loaded district's small schools | #215 |
| `/combiner/` took one small school | Takes up to 10, one list per member district. Nothing new shows today: the boxes appear only when a picked district has no State weights, and all 120 have them. | #216 |
| Exports were print and CSV only | Download Excel on `/model/` and `/model/foundation/`, with live formulas | #217 |
| State-side facts were from 2026-12-21 | News log and trackers through 2026-12-27 | #209, #213 |

Combiner coverage, re-run 2026-12-30: 120 listed, 120 ready, 0 blocked. The accessibility and validate workflows passed on `main` at `e295e85`.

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
| Foundation floor wording | Floor wording and Sec. 82(a) citations shipped; the owner ruled on F1–F3 in the worksheet, and whether the floor reaches the payment is now a question for the State. | #158, #162 |

**Still open from the audit:** B5/B6 and A1/A5 (data requests; draft letters #178).

**State side, as far as public documents show (2026-12-30):**
- No quality rubric or framework is published (SOW phase 1, due 2026-12-09; AOE's own goal was December). The Secretary's December 16 report still calls it "proposed". The law firm DRM's December 28 update found neither a final framework nor a merger finance tool.
- No State Foundation Formula Calculator found (due 2027-01-15). The Group 3 merger committee is waiting for it, per the Manchester Journal, December 22.
- AOE has said it selected a contractor. No public document I found names it.
- The JFO/AIR formula report is out. Vermont Public counts 64 districts gaining and 55 losing under it, with no district table in the report. JFO plans district-level modeling in January.
- JFO's December 18 report restates Act 73's $15,033 base in FY2025 dollars.

## What the state actually bought (SOW differs from the RFP)

| SOW phase | Due |
|---|---|
| 1. Educational Quality Rubric (for State Board) | 2026-12-09 |
| 2. Foundation Formula Calculator + Equity Index criteria | 2027-01-15 |
| 3. Staffing and Resource Matrix + Equity Index Tool | 2027-02-28 |
| 4. Training, office hours, testing, final package | Mar to 2027-05-31 |

The RFP's Strategic Budget Development Tool (Phase 2 Task 2) and Integrated Scenario Planning Platform (Phase 3 Task 1) are not in the SOW, though the Secretary's October 21 report still names a scenario-planning platform. Merger committees' final reports are due 2027-09-01.

## Requirement by requirement (as of 2026-12-30)

| RFP / SOW item | In the repo today | Still to implement |
|---|---|---|
| Quality rubrics (educational quality, fiscal sustainability) | Nothing. | Nothing buildable without an owner decision: README rule 3 and the compare-page spec forbid scores, ranks and verdicts. The State's own framework is not published yet, and the State Board committee is leaning away from a scoring rubric (Dec 10 draft minutes). |
| Equity index: access, outcomes, supports, resources; district and school profiles; disparities | `/groupings/<n>/compare/` sorts rows under the same four headings (the sort is ours). Loaded rows: pupils, enrollment, chronic absence, attendance, graduation, ELA and math goal, education spending, homestead rate. No score, by design. | **Changed since 12-18 (#196):** the 4 `not_loaded` rows (advanced courses, discipline, extra-help pupils, pupils per teacher) say there is no current public file; AOE's only files are from 2021. Pupils per teacher can come from the staff report on file, and advanced classes and discipline from federal 2023-24 files (items 4 and 5). Not published by the state, so shown as gaps: work-based learning, extracurriculars, mental health and MTSS. Not covered at all: CTE, early college and dual enrollment (the federal files have dual enrollment), early intervention, program availability. There are no school-level profiles and no student-group breakdowns. |
| Foundation Formula Calculator | `/model/foundation/` and step 8 of Funding & Taxes: the FY2030–2034 phase-in, a today's-dollars deflator, formula strips from the engine, and print and CSV. `/combiner/` pools any of the 120 listed districts. | **Shown as "at least":** the foundation payment reads "at least" for FY2030 and FY2034. FY2031–33 carry no direction word, because the § 4010(e) floor is left out and could lower those years (#162). **Not compared:** step 9 of `/combiner/` does not show each member district alone under the new formula (item 1). **No user guide** (item 2). **Not inflation-adjusted:** the small and sparse grants are labelled "FY2025 dollars" (#176) and the § 4019(d) adjustment is deliberately not applied (owner, 2026-12-21). **Changed in #196:** the AIR formula sits beside it, the yield box defaults to the FY2027 yield (a labelled what-if), and a later year with hidden counts loads FY2026. The owner dropped a separate foundation option in the mode switch. **Changed in #206, #208:** the AIR special-education boxes start from federal counts, and both tools can use our own town-level student projections to FY2034 (default stays today's counts; tax rates never use the projection). **Not modelled:** only whole districts pool (no closing or moving a school); district budgets are held the same while counts change; AIR's staff costs are not wired in. |
| Compare current and future, show assumptions | Yes. Assumption register, formula strips, shareable links. | None for the mechanics. |
| Exportable reports and visualizations | **Done:** printable reports and CSV for the combiner and foundation pages (#163); Excel with live formulas for `/model/` and `/model/foundation/` (#217). CSV and print on the compare pages and the LTWADM table. | Excel for `/combiner/`. A one-page summary a committee could drop into its final report, if wanted. |
| Strategic Budget Development Tool (RFP only) | `scenario.ts` applies one consolidation factor to published totals; per-SU budget documents. | Line-item staffing, programming, transportation and facilities models. These conflict with `scenario.ts`'s rule that merger math runs on published totals only. Needs a decision. |
| Staffing and Resource Matrix / workforce tool | Data only. AOE's staff FTE report FY2020-FY2026 is in `warehouse/aoe-staff-fte/` and `staff-pay.ts` averages pay by category; nothing on the site reads it. Class-size minimum and small/sparse rules are modelled. | A current-staffing view built from the FTE data; recommended staffing ranges (the state's call) and a current-vs-recommended comparison. Not checked: that AOE's 70-odd staff categories match AIR's staff types. |
| Integrated scenario platform (RFP only) | Finance (combiner, foundation) and facts (compare pages) are separate pages. | One scenario carrying quality, equity, staffing and finance; saving and comparing several configurations side by side (**still not built**); reporting templates. |
| Transparent, adaptable parameters | Dated parameter files with citations, sign-off and goldens; the engine refuses unverified inputs. FY2025–FY2027 verified. The audit's C1, D1, D2, D3, D4, E7 and C4 are fixed (E7 and C4 signed by the owner and merged in #192). | Open: the FY2028 excess-spending base (not on file; see the lead above). The AIR parameter file has all 14 parameters signed but stays `draft` by design; the special-ed type-to-group table (#205) is unsigned but in use on the AIR card (#206). |
| Section 508 | `aria-` attributes throughout. The axe-core check (#196) runs in CI on 17 built pages and has passed on `main`. Two violations are listed as known: one fault in the tax-rate chart's links, on the two town pages checked. It is on every town page. #212 makes CI run the built-page site tests instead of skipping them. | Fix that fault; pages outside the 17 are unchecked. A screen reader and print preview still need a human (`docs/follow-ups.md`). |
| Plain-language explanation per tool | AGENT.md 5th-grade rule, FAQ, methodology, explanations; new methodology pages for sparsity weights (#170). | Audit E2–E5 are fixed (#176, #172); E10 is fixed in #196. |
| Training, office hours, demos, state branding | None, and not site features. | Out of scope. |

## Not checked

- Who won the contract, and whether the State Board has acted on the framework since December 16.
- AOE's site was only sampled on 2026-12-30: its news feed, State Board, education transformation and excess spending threshold pages. Other State facts come from the news log, a law-firm update and search results.
- The $16,746 threshold: read in Colchester's December 15 budget slides; Harwood's was seen in a search result only. No AOE document was found for it.
- The federal files were counted by a throwaway script (rows for Vermont, reserve codes, values above zero). Nothing was imported, and the code meanings and data quality were not checked.
- Teacher FTE was counted from `warehouse/aoe-staff-fte/fy2026.yaml` lines marked "Teacher". It was not joined to enrollment.
- Run for this refresh: `npm run build:data` and `npm run combiner:coverage`. Not run: validate, typecheck, vitest, the site build. Workflow results are from `gh run list`.
