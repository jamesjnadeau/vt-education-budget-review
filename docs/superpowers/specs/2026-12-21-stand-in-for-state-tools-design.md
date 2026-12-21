# Stand in for the State's Foundation Formula Calculator by 2027-01-15 (design)

Status: **draft, not approved.** Written 2026-12-21 against `origin/main` at `d329951`. Nothing here is built.

## Intent

The owner wants this site to **stand in for the State's tools by 2027-01-15**, using **data that is easy to gather**. The tool is the Foundation Formula Calculator in SOW phase 2, due that day (see `docs/aoe-rfp-gap-analysis.md`, PR #148). The owner picked approach C: calculator-first, plus the JFO/AIR recommended formula as a second formula beside Act 73's.

Why: a district or merger committee should be able to use this site on 2027-01-15 and get what the State's calculator would give them, or see why ours differs. If the State's calculator follows AIR's recommendation instead of Act 73, a stand-in built only on Act 73 gives different numbers.

## Goals

1. **A complete Foundation Formula Calculator for the districts we already cover.** `/model/` can run the foundation formula as a selectable mode, with no typed local yield. The combiner already has a foundation mode over all 120 listed districts (`site/src/scripts/combiner-foundation.ts`); `/model/` does not.
2. **The AIR recommended formula, run beside Act 73's** for the same district, in the same page, with each formula's inputs and parameter file cited. The reader sees both and which inputs each used.
3. **Equity criteria data, only as far as it downloads easily.** Fill the `not_loaded` rows in `registry/compare-rows.yaml` for files we can fetch; stop at any file that fights us.
4. Leftovers that bear on the calculator's credibility: audit C3 (inflation adjustment on the small and sparse grants), E10 (stale calculator link on `/ltwadm-error/`), and a CI accessibility check (Section 508).

## Non-goals and anti-goals

- No quality rubric, equity score, rank or verdict (README rule 3). The State's rubric is not published.
- No saved side-by-side configurations before 2027-01-15 (RFP scenario platform). That is a later phase.
- No line-item budget or staffing recommendation.
- Anti-goal: presenting AIR's weights as law, or as the State's calculator. They are a recommendation that needs a Legislature vote in January.
- Anti-goal: a stand-in whose numbers silently differ from the State's. Where an input is missing, the page says so and shows a lower or upper bound, as the foundation card does now.

## What the recon found

- **AIR report read:** Volume I (exec summary) and Volume III's application section (pp. 30-34, Exhibits 11-13), from the Legislature's PDF fetched with `npm run vt:fetch` (385 pages, sha256 `f8640095...`, saved outside the repo at `/workspace/scratch/air/`). Volumes II, IV-VIII and the Technical Appendix were not read. The Technical Appendix is listed in the report but is not in this PDF.
- **The formula is simple.** Funding = base ($12,988, 2025 dollars) x (1 + the weighted shares): economic disadvantage 0.99; special education 0.65 / 0.89 / 1.97 / 4.92 (low, medium, high, very high cost); English learner 1.40; prekindergarten -0.54; grades 6-8 0.22; grades 9-12 0.49; CTE standard 0.54 and high 0.98; scale 0.58 for the first 50 pupils of each school and 0.43 for the first 150 of each SU/SD. Source: Exhibit 3 (Volume I). No sparsity weight. Weights are additive.
- **The report disagrees with itself.** Exhibit 3 gives special education low 0.65 and medium 0.89. Exhibit 11, the worked example, uses 0.71 for low and 0.65 for medium. The design uses Exhibit 3 (it matches Volume III's text, "0.65 for the low-cost category") and records the mismatch as a question for AIR.
- **Inputs AIR needs per district:** economically disadvantaged count; special education counts in four cost tiers; English learners; prekindergarten, grade 6-8 and grade 9-12 enrollment; CTE FTE in two tiers; each school's enrollment; the SU/SD's enrollment. Which of these exist in our warehouse, and which AOE publishes by district, is **not counted yet**. That count decides the feasibility of goal 2 (builder check below).
- **Reuse terms:** every volume says "Copyright 2026 American Institutes for Research. All rights reserved." Weights and the base are numbers in a public report. Copying its tables or text is not. The design cites and links; it copies no exhibit.
- **The four equity files:** Course Enrollment, Exclusionary Discipline, Student Characteristics and Staff Information are **not on `data.vermont.gov`** (catalog search for each name returned only other jurisdictions' datasets). The dashboard page is reachable with `vt:fetch` but the tool drops link targets, so the file links are not visible. Staff Information is one of the VED dashboards (its columns, per AOE's wiki: SY, ORG_ID, Staff_Group, Staff_Label, Staff_SU_SD, Staff_School, Staff_State; it covers student-to-teacher ratio, teacher-to-administrator ratio, average teacher salary and emergency-licence teachers), so the staff data comes with the VED files, not from a separate source. A web search found that AOE's Data Collection wiki describes a **"full dataset" zip of all the VED dashboards' files** (comma-delimited). AOE's merger memo also lists a separate **Teacher and Staff FTE Report FY2020-FY2026** outside the VED; it is a possible extra source for staffing counts, not the plan's source. Neither link has been fetched. How current each file is, is unknown until fetched.

## Constraints

- AGENT.md: anything on `*.vermont.gov` is fetched with `npm run vt:fetch`; `--links` does not exist yet and is a small tool change.
- Engine inputs come from dated parameter files with citations; the engine refuses unverified inputs. AIR's weights would be a **new parameter file** that stays `status: draft` (nobody has signed it, and it is not law). The page labels it "recommended, not law."
- The 5th-grade-reading and no-"savings" rules apply to site copy (AGENT.md). A humanizer pass on public text.
- `site/src/generated/combiner.json` is read by `/model/`, `/su/`, `/my/` and `/combiner/`; anything that changes it must be diffed on all four.
- Per-entry `node_modules` in each worktree; run `npm run build:data` before vitest.

## Approaches considered

- **A. Calculator-first, Act 73 only.** Smallest. Rejected: a stand-in with only one formula is wrong if the State follows AIR.
- **B. All six items in parallel.** Rejected: saved configurations have no spec and would compete with the calculator for review time before 01-15.
- **C. A plus AIR's recommended formula as a second formula (the owner's pick).** Most useful, and the riskiest: it depends on how many AIR inputs we hold by district. If the count is poor, the fallback is C-lite: ship the AIR formula as a calculator where the reader types the counts we lack, and say which are typed.

## The design

Phased, each phase its own branch and PR from `origin/main`; phase 1 first.

1. **Foundation as a mode on `/model/`.** The reader picks "Foundation formula (FY2030 start)" next to today's formula; the typed local yield goes away in that mode. Reuses `foundation-params.ts`, `foundation-card.ts` and the combiner's foundation code; the builder lists what `/model/` still lacks.
2. **AIR formula in the engine.** A new engine function and parameter file (`model/parameters/air-recommended.yaml`, draft), a golden fixture reproducing the report's own example district (Exhibit 3 weights, Exhibit 11 shape), and a district input form. The page shows Act 73 and AIR side by side for one district; district totals are only shown where every input is on file.
3. **Equity data.** `vt:fetch --links`; fetch the dashboard "full dataset" zip and the Teacher and Staff FTE Report; import the files that parse cleanly into `warehouse/`; fill the matching compare rows. Stop at the first file that needs a browser or a request to AOE.
4. **Leftovers:** C3, E10, a CI accessibility check, capture of the RFP papers into `intake/`.

Phases 3 and 4 do not depend on phase 2.

## Left to the builder

- Counting which AIR inputs exist per district (ours and AOE's), and the C-lite fallback if too few.
- File names, page layout of the side-by-side view, and the test list.
- Whether the AIR engine lives in `model/src/foundation.ts` or a new file.

## Open questions for the owner

1. Should AIR's formula be shown as "recommended, not law," in the same page as Act 73's, or on its own page? (Recommend the same page, labelled.)
2. Is citing AIR's weights and base, with no copied tables, acceptable given "all rights reserved"? (Recommend yes; ask AIR if the owner wants permission.)
3. If AIR inputs are mostly missing by district, ship C-lite (reader types the counts) before 01-15, or hold the AIR formula back? (Recommend C-lite.)
