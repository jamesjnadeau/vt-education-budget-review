# Stand in for the State's Foundation Formula Calculator by 2027-01-15 (design)

Status: **draft; owner answers recorded, awaiting approval.** Written 2026-12-21 against `origin/main` at `d329951`. Nothing here is built.

## Intent

The owner wants this site to **stand in for the State's tools by 2027-01-15**, using **data that is easy to gather**. The tool is the Foundation Formula Calculator in SOW phase 2, due that day (see `docs/aoe-rfp-gap-analysis.md`, PR #148). The owner picked approach C: calculator-first, plus the JFO/AIR recommended formula as a second formula beside Act 73's.

Why: a district or merger committee should be able to use this site on 2027-01-15 and get what the State's calculator would give them, or see why ours differs. If the State's calculator follows AIR's recommendation instead of Act 73, a stand-in built only on Act 73 gives different numbers.

## Goals

1. **A complete Foundation Formula Calculator for the districts we already cover.** Correction after the builder check: `/model/` already has the foundation card (step 8, `wizard/steps.ts:108-109`) and a `/model/foundation/` page with print and CSV; the combiner has it as step 9 (`combiner-steps.ts:99`), not as a mode. What is genuinely new: (a) foundation as a choice in the page's mode switch (`adjusted-mode.ts`), with today's-law nodes kept underneath for FY2030-33; (b) per-town rows for multi-town districts and AOE long-term counts for all 120 districts in every mode (the combiner has both, `/model/` does not). **The typed local yield stays** unless the owner picks a source: § 5401(23) defines it from the district with the lowest taxing capacity, and we hold grand lists only through FY2020.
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

- **AIR report read:** Volume I (exec summary) and Volume III's application section (pp. 30-34, Exhibits 11-13), from the Legislature's PDF fetched with `npm run vt:fetch` (385 pages, sha256 `f8640095...`, saved outside the repo at `/workspace/scratch/air/`). Volumes II, IV-VIII and the Technical Appendix were not read by me; the appendix (A-H) is in this PDF (builder check, `air.txt` line 10899 onward).
- **The formula is simple.** Funding = base ($12,988, 2025 dollars) x (1 + the weighted shares): economic disadvantage 0.99; special education 0.65 / 0.89 / 1.97 / 4.92 (low, medium, high, very high cost); English learner 1.40; prekindergarten -0.54; grades 6-8 0.22; grades 9-12 0.49; CTE standard 0.54 and high 0.98; scale 0.58 for the first 50 pupils of each school and 0.43 for the first 150 of each SU/SD. Source: Exhibit 3 (Volume I). No sparsity weight. Weights are additive.
- **The report disagrees with itself.** Exhibit 3 gives special education low 0.65 and medium 0.89. Exhibit 11, the worked example, uses 0.71 for low and 0.65 for medium. The design uses Exhibit 3 (it matches the text of Volumes III and IV, which give 0.65 for low-cost disabilities) and records the mismatch as a question for AIR.
- **Inputs AIR needs per district:** economically disadvantaged count; special education counts in four cost tiers; English learners; prekindergarten, grade 6-8 and grade 9-12 enrollment; CTE FTE in two tiers; each school's enrollment; the SU/SD's enrollment. Counted by the builder check (script reproduced the statewide LTWADM 142,564.12), of the 120 listed districts: economic disadvantage (AOE's 185%-poverty count; AIR used lunch counts) 120; English learners 120; PK, grades 6-8 and 9-12 (AOE long-term counts) 120 each; each school's enrollment 100 (18 districts run no school, 2 fail the join); SU/SD total 110; **special education in four cost tiers 0** (Vermont does not collect severity data; AIR got its counts from AOE directly); **CTE FTE in two tiers 0**. **Every input: 0 of 120.** So the AIR formula can never show a full district total from data we hold; it shows an "at least" figure (special education and CTE left out, a true lower limit because those weights are positive) and the reader can type the missing counts. This is the C-lite design from the start, not a fallback.
- **Reuse terms:** every volume says "Copyright 2026 American Institutes for Research. All rights reserved." Weights and the base are numbers in a public report. Copying its tables or text is not. The design cites and links; it copies no exhibit.
- **The four equity files:** Course Enrollment, Exclusionary Discipline, Student Characteristics and Staff Information are **not on `data.vermont.gov`** (catalog search for each name returned only other jurisdictions' datasets). The dashboard page is reachable with `vt:fetch` but the tool drops link targets, so the file links are not visible. Staff Information is one of the VED dashboards (its columns, per AOE's wiki: SY, ORG_ID, Staff_Group, Staff_Label, Staff_SU_SD, Staff_School, Staff_State; it covers student-to-teacher ratio, teacher-to-administrator ratio, average teacher salary and emergency-licence teachers), so the staff data comes with the VED files, not from a separate source. A web search found that AOE's Data Collection wiki describes a **"full dataset" zip of all the VED dashboards' files** (comma-delimited). AOE's merger memo also lists a separate **Teacher and Staff FTE Report FY2020-FY2026** outside the VED; it is a possible extra source for staffing counts, not the plan's source. Neither link has been fetched. How current each file is, is unknown until fetched.

## Constraints

- AGENT.md: anything on `*.vermont.gov` is fetched with `npm run vt:fetch`; `--links` does not exist yet and is a small tool change.
- Engine inputs come from dated parameter files with citations; the engine refuses unverified inputs. AIR's weights would be a **new parameter file**, `is_law: false`, citing the report. The engine shows no number from an entry without `verified: true` (`node.ts:198-203`), so someone has to sign the entries; only a person signs (owner question 4). The page labels it "recommended, not law."
- The 5th-grade-reading and no-"savings" rules apply to site copy (AGENT.md). A humanizer pass on public text.
- `site/src/generated/combiner.json` is read by `/model/`, `/model/foundation/` (and its report), `/su/`, `/my/`, `/combiner/` and its report; anything that changes it must be diffed on all four.
- Per-entry `node_modules` in each worktree; run `npm run build:data` before vitest.

## Approaches considered

- **A. Calculator-first, Act 73 only.** Smallest. Rejected: a stand-in with only one formula is wrong if the State follows AIR.
- **B. All six items in parallel.** Rejected: saved configurations have no spec and would compete with the calculator for review time before 01-15.
- **C. A plus AIR's recommended formula as a second formula (the owner's pick).** Most useful, and the riskiest: it depends on how many AIR inputs we hold by district. If the count is poor, the fallback is C-lite: ship the AIR formula as a calculator where the reader types the counts we lack, and say which are typed.

## The design

Phased, each phase its own branch and PR from `origin/main`; phase 1 first.

1. **Foundation in the mode switch on `/model/`** (see goal 1 for what is new; the yield box stays unless the owner picks a source). Reuses `foundation-params.ts`, `foundation-card.ts` and the combiner's foundation code.
2. **AIR formula in the engine.** A new engine function and parameter file (`model/parameters/air-recommended.yaml`, draft), goldens in their own folder `model/goldens/air/` with their own runner (a golden at the top of `model/goldens/` is fed to the membership engine). One reproduces Exhibit 11 using Exhibit 11's own weights (the builder check says it totals $10,622,833 only with 0.71 and 0.65; to be recomputed before the plan). A second records the Exhibit 3 result as hand-worked, not a reproduction. The page shows Act 73 and AIR side by side for one district as "at least" figures, with typed boxes for special education and CTE. Payment only; no AIR tax rate (see owner questions). The file is named `fyNNNN-air-recommended.yaml` with `is_law: false`, and `/methodology/` must not list it under "Numbers from the law".
3. **Equity data.** `vt:fetch --links`; fetch the dashboard "full dataset" zip and the Teacher and Staff FTE Report; import the files that parse cleanly into `warehouse/`; fill the matching compare rows. Stop at the first file that needs a browser or a request to AOE.
4. **Leftovers:** C3, E10, a CI accessibility check, capture of the RFP papers into `intake/`.

Phases 3 and 4 do not depend on phase 2.

## Left to the builder

- Counting which AIR inputs exist per district (ours and AOE's), and the C-lite fallback if too few.
- File names, page layout of the side-by-side view, and the test list.
- The AIR engine goes in a new file, following `model/src/foundation-payment.ts` (a pure builder, a parameter-key prefix, a set joined by `mergeParameterSets`, nodes tagged to a step). `model/src/foundation.ts` no longer exists (deleted in #177). Pinned tests that move with a new step or slot: `tags.test.ts` (`STEP_KEYS`), `wizard/steps.test.ts`, both tag-coverage tests, `parameter-sets.test.ts` (`SUFFIX_LABEL`).
- Scale counts (my call, a reading to confirm with AIR): school scale uses the first 50 pupils of each school the district runs, on AOE's fall count; SU/SD scale is 150 x the district's count / the SU's count (matches Exhibit 11's 40 = 150 x 400 / 1,500).
- Label every departure from AIR's inputs: 185%-poverty count instead of lunch counts; the BEA price ratio the card already uses to move the base forward (AIR names no index); PK -0.54 is Act 73's weight, kept by AIR.
- Our Act 73 card leaves out special-education weights A/B/C and sparsity and small-school weights, and uses the lowest English learner weight; AIR's own Act 73 comparison included them. Label the difference on the page.

## Open questions for the owner

Each has a recommendation; "defaults" accepts them all.

1. **AIR column: payment only, or a tax rate too?** AIR gives funding only; a rate would run AIR's payment through Act 73's rate steps. Recommend payment only.
2. **Yield source for the foundation mode.** Work out § 5401(23) (needs grand lists we lack) or keep the typed box with a labelled what-if default (the FY2027 property yield, $9,401). Recommend the typed box with that default.
3. **Goal 1 scope.** Given step 8 and `/model/foundation/` exist, is the new work the mode-switch option, per-town rows and AOE counts for all 120 districts? Recommend yes.
4. **Who signs the AIR entries?** The engine shows nothing from unsigned entries. Recommend you sign after a worksheet that quotes each AIR line.
5. **Special education tiers.** Typed by the reader only (recommended), or split AOE's SU-level counts across districts.
6. **Same page, labelled "recommended, not law"** (recommended), or its own page.
7. **Citing AIR's weights without copying tables** under "all rights reserved." Recommend yes; ask AIR if you want permission.
8. **Ask AIR** about the Exhibit 3 vs Exhibit 11 weights, the 18 districts with no school, and how gores and interstate members count in SU totals.

## Owner decisions (2026-12-21, "defaults": all recommendations accepted)

1. AIR column shows payment only, no tax rate.
2. Yield stays a typed box, with a labelled what-if default (FY2027 property yield, $9,401).
3. Goal 1 is the narrowed scope: foundation in the mode switch, per-town rows, AOE counts for all 120 districts.
4. The owner signs the AIR entries after a worksheet quoting each AIR line. Until signed, the AIR column shows nothing.
5. Special education tiers are typed by the reader only.
6. AIR sits on the same page, labelled "recommended, not law."
7. AIR's weights and base are cited; no tables are copied.
8. Questions for AIR (Exhibit 3 vs 11 weights, 18 districts with no school, gores and interstate members in SU totals) go to the owner to send; nothing is sent by us.

## Builder-check status

Run 2026-12-21 (deep reviewer). Its wrong-claim list is applied above; two items are carried as the reviewer's figures to recompute before the plan: the Exhibit 11 totals, and the 100-of-120 school and 110-of-120 SU counts.
