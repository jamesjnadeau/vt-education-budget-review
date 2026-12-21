# AOE "District Improvement and Merger Tools" RFP vs. this project

Written 2026-12-18 against `origin/main` at `9631bf4` (PR #147). Updated 2026-12-20 (to `8787bef`), then 2026-12-21 against `origin/main` at `351ba75` (after #149–#189), and a **status pass later on 2026-12-21 that adds what draft PR #196 (`spec/stand-in-by-jan-15`) has built** (not yet on main). Open PRs that touch this are counted as in progress, not shipped: #196 (the stand-in work, below), #199 (draft letter to AOE for current equity data), #191 (sparse test population), #175 (spec for #184, now stale), #178 (draft letters), #126 (resident-first spec). This is a read-only comparison: the counts below come from scripts and the repo files, and no feature was built for this document.

## What to work on next

SOW dates: Foundation Formula Calculator 2027-01-15, Equity Index Tool and staffing matrix 2027-02-28. Status as of 2026-12-21, after the work in draft PR #196:

| # | Work | Status | What is left | Closes |
|---|---|---|---|---|
| 1 | **Foundation Formula Calculator** (due 2027-01-15) | **Built in #196, not merged.** Act 73 foundation was already at `/model/foundation/` and step 8. #196 adds the JFO/AIR recommended formula beside it (`model/src/air-formula.ts`, goldens reproduce AIR's Exhibit 11 at $10,622,833; all 14 parameters signed by the owner), an AIR card on both pages, AIR counts in share links, the printable report and CSV, a labelled FY2027 yield default, and FY2026 as the fallback load when a later year's counts are hidden (71 of 120 districts). | Take #196 out of draft and merge. The AIR figure is "at least": 0 of 120 districts have every AIR input. The owner dropped a separate foundation entry in the mode switch. | Foundation Formula Calculator |
| 2 | **Equity data (4 Vermont Education Dashboard files)** | **Blocked on AOE.** `vt:fetch --links` now works. The files are 2021 snapshots (Staff Information to school year 2021, Exclusionary Discipline 2018 to 2021, Student Characteristics posted 2021) and Course Enrollment has no file. Owner chose not to import them. The four compare rows now say "No current figure. The state has not posted a current public file for this." | Owner sends the draft request (#199). Import when current files arrive. | Equity index: access, supports, resources; staffing matrix data |
| 3 | **Accessibility check in CI** | **Built in #196.** axe-core on 14 built pages (WCAG 2.0/2.1 A and AA); it found 6 violations, all fixed; new workflow `accessibility.yml`. Not yet run on GitHub. | Watch the first CI run. Pages not in the 14 are not checked. | Section 508 |
| 4 | **Audit leftovers** | E10 fixed in #196 (the page links the Dec 18 calculator and AOE's folder; a test fails when a newer one is imported). C3: owner ruled to keep the "FY2025 dollars" label and not apply the adjustment. | Merge #191 (owner's ruling); close or retarget #175. | Transparent parameters |
| 5 | **RFP papers on file** | **Done in #196.** RFP 8626 as revised 2026-08-10 and AOE's 2026-08-25 bidder Q&A are in `intake/aoe-rfp/` with sha256. No bidders' deck, facilitator memo or separate SOW was found; the RFP's scope section stands in for the SOW. | If a deck or memo exists, the owner supplies it. | Provenance |
| 6 | **Save and compare several merger configurations side by side.** | Not started. | Whole item. Only needed for the RFP's scenario platform, which is not in the SOW. | Integrated scenario platform |

Owner decisions that gate the rest (none is recorded as settled):
- Anything that scores or rates (quality rubric, equity score): README rule 3 forbids it.
- Line-item budget and staffing-range recommendations (RFP only; conflicts with `scenario.ts` using published totals).
- Whether the § 4010(e) floor reaches the foundation payment (F1/F2).
- **Settled 2026-12-21: the site models it** (card beside Act 73, labelled "an estimate, not a State figure"). The JFO/AIR foundation-formula report (December 2026) recommends a different base and weights from Act 73 ($12,988 base; economic disadvantage 0.99; English learner 1.40; no sparsity adjustment) and models the 18 Act 170 groupings (about $27M, 1.3%). It needs a Legislature vote in January. Whether this site models it is an owner call. Source: the 2026-12-21 news log; only Volume I and the executive summary were read there.
- Whether to send the audit findings and the equity-data request to AOE (draft letters #178 and #199; nothing has been sent).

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

**Still open from the audit:** E7 and C4 (sign-off worksheet merged in #183, nothing signed), D4 (owner ruled 2026-12-21; the change is open as #191), B5/B6 and A1/A5 (data requests; draft letters #178).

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
| Equity index: access, outcomes, supports, resources; district and school profiles; disparities | `/groupings/<n>/compare/` sorts rows under the same four headings (the sort is ours). Loaded rows: pupils, enrollment, chronic absence, attendance, graduation, ELA and math goal, education spending, homestead rate. No score, by design. | **Changed in #196:** the 4 `not_loaded` rows (advanced courses, discipline, extra-help pupils, pupils per teacher) now say there is no current public file; the state's only files are from 2021 (see item 2 above). Not published by the state, so shown as gaps: work-based learning, extracurriculars, mental health and MTSS. Not covered at all: CTE, early college and dual enrollment, early intervention, program availability. There are no school-level profiles and no student-group breakdowns. |
| Foundation Formula Calculator | `/model/foundation/` and step 8 of Funding & Taxes: the FY2030–2034 phase-in, a today's-dollars deflator, formula strips from the engine, and print and CSV. `/combiner/` pools any of the 120 listed districts. | **Shown as "at least":** the foundation card stays an "at least" figure; the audit (#171 C2) shows "at least" is unsafe for FY2031–33 if the § 4010(e) floor applies (F1/F2 owner decision). **Not inflation-adjusted:** the small and sparse grants are labelled "FY2025 dollars" (#176) and the § 4019(d) adjustment is deliberately not applied (owner, 2026-12-21). **Changed in #196:** the AIR formula sits beside it, the yield box defaults to the FY2027 yield (a labelled what-if), and a later year with hidden counts loads FY2026. The owner dropped a separate foundation option in the mode switch. **Not modelled:** enrollment change is typed in, not projected, and only whole districts pool (no closing or moving a school). |
| Compare current and future, show assumptions | Yes. Assumption register, formula strips, shareable links. | None for the mechanics. |
| Exportable reports and visualizations | **Done:** printable reports and CSV for the combiner and foundation pages (#163). CSV and print on the compare pages and the LTWADM table. | A one-page summary a committee could drop into its final report, if wanted beyond the printable report. |
| Strategic Budget Development Tool (RFP only) | `scenario.ts` applies one consolidation factor to published totals; per-SU budget documents. | Line-item staffing, programming, transportation and facilities models. These conflict with `scenario.ts`'s rule that merger math runs on published totals only. Needs a decision. |
| Staffing and Resource Matrix / workforce tool | Nothing. Class-size minimum and small/sparse rules are modelled. | Staff FTE data, recommended staffing ranges (the state's call) and a current-vs-recommended comparison. |
| Integrated scenario platform (RFP only) | Finance (combiner, foundation) and facts (compare pages) are separate pages. | One scenario carrying quality, equity, staffing and finance; saving and comparing several configurations side by side (**still not built**); reporting templates. |
| Transparent, adaptable parameters | Dated parameter files with citations, sign-off and goldens; the engine refuses unverified inputs. FY2025–FY2027 verified. The audit's C1, D1, D2, D3 are fixed. | Open: E7 and C4 (worksheet merged, nothing signed), D4 (#191), the FY2028 excess-spending base (not on file). |
| Section 508 | `aria-` attributes throughout. #196 adds an axe-core check in CI (14 pages, 0 violations after 6 fixes). | Merge #196; the first CI run is unverified. |
| Plain-language explanation per tool | AGENT.md 5th-grade rule, FAQ, methodology, explanations; new methodology pages for sparsity weights (#170). | Audit E2–E5 are fixed (#176, #172); E10 is fixed in #196. |
| Training, office hours, demos, state branding | None, and not site features. | Out of scope. |

## Candidates, by what blocks them

1. **Buildable now:** merge #196; item 6 above.
2. **Needs data first:** the SY2022-23 poverty and EL counts (#171 A1, A5); AOE's per-district excess-spending bond exclusions and threshold worksheet (B5, B6); the VLC's redrawn rosters; AOE's published FY2028 excess-spending base.
3. **Needs an owner decision:** see "What to work on next".
4. **Not features:** training, office hours, project reports, state branding.

## Not checked

- Who won the contract, and whether the State Board has adopted the framework since December 16.
- Whether a state Foundation Formula Calculator has shipped (due 2027-01-15).
- The numbers in #196's rows are from its own branch: full vitest 5,783 passed, typecheck and `astro check` clean, the axe run 0 violations. The first GitHub run of the new accessibility workflow has not happened.
- Nothing was built or tested for this document. Run for the 2026-12-21 update: `npm run build:data` and `npm run combiner:coverage` only (not validate, typecheck, vitest, or the site build). State-side facts come from the 2026-12-21 news log, not a fresh fetch. The figures are from `npm run combiner:coverage`, `registry/compare-rows.yaml`, the parameter file headers, `.github/workflows/` and the merged PR titles and bodies.
