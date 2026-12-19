# Make more districts combinable: implementation plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Raise the number of `/combiner/` districts that can be combined from 53 of 131 to 120 of 131 (then 120 of 122 once non-districts leave the list), using a State workbook already in `intake/`, and prove each step with a count check.

**Architecture:** The student counts are what block 76 of the 78 districts, not budgets. The fix is a second count source: AOE's FY2026 weighting workbook (`intake/aoe-weighting/fy2026/FY26 Weighting FINAL summary.xlsx`, already on file and hashed) holds every district's long-term grade counts, unsuppressed, in "Count" columns the importer skips today. Import those columns, give the engine a long-term-count input, and let `combiner-data.ts` use it. Two small code-only phases follow (drop non-districts, compute rates for towns two pooled districts share). No new documents are needed for any phase except two $0 spending rows.

**Tech Stack:** TypeScript (tools, model, site), vitest, Astro, YAML warehouse, `read-excel-file` via `tools/src/aoe/adm/xlsx.ts`.

**Spec:** none. This plan argues from PR #148's gap analysis (`git show origin/docs/aoe-rfp-gap-analysis:docs/aoe-rfp-gap-analysis.md`, row "Foundation Formula Calculator" and "Needs data first"), the `docs/follow-ups.md` section "From the combiner's lowest student counts", and the triage data below. The combiner's own specs are `docs/superpowers/specs/2026-12-17-combiner-wizard-design.md` and `2026-12-18-combiner-lower-limit-counts-design.md`.

**Data (commit with this plan):**
- `docs/superpowers/plans/data/combinable-districts-blocked.csv`: one row per blocked district (78): SU, groups, category, blocker kinds, hidden counts (year, band, zero floors), the towns whose cells AOE hid, why there are no counts, why there is no spending, the AOE FY2026 workbook's exact long-term counts, documents in `intake/`, issue #136 years, phase, route.
- `docs/superpowers/plans/data/combinable-districts-summary.json`: the counts in this plan, by category, blocker kind, phase, SU and group, plus the ready-district check against AOE's long-term ADM.

Every count below was produced by script from `npm run build:data` at `origin/main` `ce85cf2` (2026-12-19). How the data was made is in "Method" at the end; Task 1 turns it into a repo command.

## Today's count

`origin/main` `ce85cf2` (after #149, #150, #151, #152, #153): **131 districts; 53 can be combined, 78 cannot; 30 of the 78 run only with the "lowest counts" switch on.** Unchanged since the 2026-12-17 spec: none of the merged PRs since touched counts or EdSpend.

### How "combinable" is decided

1. `tools/src/cli/build-data.ts` builds `resolved` inputs: spending from AOE EdSpend only (`prefillSpending`, `tools/src/edspend-prefill.ts`; a stated $0 is dropped), and grade counts from `buildPrefillAdm` (`tools/src/adm-town-sums.ts`): a district budget record's `adm` bands first, then the exact sum of AOE's town-of-residence counts over `townsFor(entity)` (registry `member_towns` for a union district; the town itself for a town district with no `operated_by`). A band is withheld when any contributing town cell is suppressed.
2. `buildCombinerData` (`tools/src/combiner-data.ts`) lists every district-like registry entity (a `ud/`, or a `town/` with no `operated_by`, still open or with figures) plus EdSpend districts and group members. It writes `blockers`: "No published education spending." when FY2026 EdSpend has no positive figure; "No average daily membership…" when there is no count row at all; one sentence per withheld or unavailable band in the two latest years up to FY2026 (2025 and 2026, i.e. SY24 and SY25); "No member towns…".
3. A district with no blockers can be combined. `lower_limit_ok` marks the ones whose only blockers are withheld bands with a lower limit above 0 (PR #149's switch).
4. The engine (`model/src/combine.ts` `runCombiner`) adds two more refusals that are not in `blockers`: a town served by more than one district gets no rate ("rate blends more than one district", line ~386), and blank pooled counts (State-placed, poverty, English learners) blank the pooled per-pupil figure until a visitor types them.

### The 78 blocked districts, by category

| Category | Count | What blocks it | Phase |
|---|---|---|---|
| A. Hidden counts, every hidden count has a lower limit above 0 | 30 | withheld town cells | 1 |
| B. Hidden counts, at least one with a lower limit of 0 | 15 | withheld town cells; 61 hidden counts (district, year, grade group) with a lower limit of 0; 9 of the 15 are single-town districts | 1 |
| C. No counts at all | 22 | `townsFor()` returns no towns: 18 town districts the registry lists as `operated_by` a union (11 under North Country UHS), 4 union districts with empty `member_towns` | 1 |
| E. Hidden counts and $0 spending | 2 | `town/ferdinand`, `town/somerset`: EdSpend FY2026 states $0 with pupils | 1 (counts) + 3 (spending) |
| F. Not a taxing district | 9 | no EdSpend row in any year and no AOE weighting row: 6 unorganized towns and gores (Averill, Avery's Gore, Lewis, Warner's Grant, Warren's Grant, Glastenbury), Orford NH, Dresden interstate (Hanover NH), Fairfield (EdSpend FY2026 lists it under Maple Run) | 2 |

By blocker kind: withheld only 45; no counts only 22; no counts and no spending 9; withheld and no spending 2. No district has an "is not available" or "no member towns" blocker.

By SU (blocked count): North Country 13 (12 C), Essex North 7 (5 F), Windham Central 6, Southwest Vermont 4, Windham Southwest 4, Lamoille North 3, Orleans Southwest 3, Bennington-Rutland 3; 29 other SUs have 1 or 2. Full table: `by_su` in the summary JSON.

### What each source can fill (checked)

| Source | Fills | Evidence |
|---|---|---|
| **AOE FY2026 weighting workbook, already in `intake/`** | counts for all 69 blocked districts that are real districts (A, B, C, E) | 122 districts, 301 member rows. Columns 9, 11, 13 are "Count" (prek, 6-8, 9-12; long-term, two-year average) beside the weighted columns 10, 12, 14 the importer reads; count × FY2026 weight equals the weighted figure in all 301 rows (probe below). Column 8 is "LT ADM 2-yr avg ADM plus SPS". K-5 = LT ADM − the three is never negative (minimum 0). AOE's LTWADM error (press release 2026-12-11) was in poverty and EL averaging only; the grade averaging was correct. |
| District budgets in `intake/` and `warehouse/` | nothing for counts | 0 of 91 warehouse budget records has any grade band; their `lines_flagged` say the AOE three-prior-years form prints one weighted pupil count, not bands. The follow-ups line "the district's own budget may list the counts" is answered no for every record on file; PDFs without a record were not opened. |
| AOE EdSpend (FY2023–FY2026) | spending for every real district except the two $0 rows | Spending is not what blocks the 69. |
| AOE three-prior-years form in FY2027 budgets | FY2026 spending, if needed | Not needed while the combiner stays on FY2026 and EdSpend covers it (OWNER O6). |
| AOE ADM files (`intake/aoe-adm`, FY2020–FY2024) | nothing | K-6 / 7-12 bands, not the Act 127 bands; years before the window. |
| AOE FY2027 LTWADM workbook | not used | District totals only (two-year ADM, grade weight as one figure), 7 suppressed rows; FY2027 is not the combiner's year. |
| Issue #136's 15 documents | nothing for the combiner | They are FY2023–FY2026 budget pieces for 12 SUs. None holds grade bands, and FY2026 spending already comes from EdSpend. Keep #136 as coverage-dashboard work. |

### Group 11 (no combined total)

The gap analysis read `origin/main` at `9631bf4` without building. Today:
- `/groupings/11/` does show a combined total: $97,915,112 of AOE-stated FY2026 spending for all six members (checked in a local `site/dist` build at `ce85cf2`).
- `/combiner/` pools only 3 of the 6 (Caledonia Cooperative, Canaan, St. Johnsbury); 4 with the switch on. Out: Kingdom East (A: hidden prek, 6-8 and 9-12 counts from Lunenburg, Newark, Sheffield, Sutton, Wheelock), NEK Choice (B: 10 of its towns hide a cell, Brunswick, Granby and Victory are below the reporting floor, and 3 hidden counts have a lower limit of 0), Stannard (C: the registry lists it as operated by Orleans Southwest, so `townsFor()` gives no towns).
- With the counts typed in, the 3-member run computes (probe: per pupil $21,132, 5 of 5 town rates). With them blank, the pooled per pupil is blank, as for every group.
- After Phase 1 all six can be combined. Stannard's town rate stays "not computable" even then: Stannard is also served by `ud/mountain-view-union-elementary-94`, which sits in group 15 (one of the 4 shared towns Phase 3 cannot help).

### What Phase 1 moves, by group

| Group | Members | Ready today | With lowest counts | After Phase 1 | Still out |
|---|---|---|---|---|---|
| 1 | 3 | 1 | 3 | 3 | — |
| 2 | 8 | 3 | 6 | 8 | — |
| 3 | 13 | 2 | 6 | 12 | Somerset ($0 spending) |
| 4 | 4 | 2 | 3 | 4 | — |
| 5 | 7 | 3 | 4 | 7 | — |
| 7 | 6 | 3 | 4 | 6 | — |
| 8 | 6 | 3 | 5 | 6 | — |
| 9 | 8 | 5 | 6 | 8 | — |
| 10 | 7 | 5 | 7 | 7 | — |
| 11 | 6 | 3 | 4 | 6 | — |
| 12 | 16 | 1 | 3 | 16 | — |
| 13 | 3 | 1 | 3 | 3 | — |
| 14 | 1 | 1 | 1 | 1 | — |
| 15 | 9 | 3 | 6 | 9 | — |
| 17 | 7 | 7 | 7 | 7 | — |
| 18 | 3 | 3 | 3 | 3 | — |
| 19 | 5 | 4 | 5 | 5 | — |
| 20 | 6 | 3 | 6 | 6 | — |

Group 12 is mostly North Country town districts that share their towns with North Country UHS and the junior high: they become combinable in Phase 1, but their town rates need Phase 3.

## Phases, by districts unblocked per hour

```
Phase 0  coverage check (Task 1)                       0 districts, proves every later count
Phase 1  AOE FY2026 weighting counts (Tasks 2-5)       +67 ready (53 -> 120 of 131); 2 more get counts
           source already in intake/; re-import + code; about a day
Phase 2  drop non-districts (Task 6)                   9 leave the list (131 -> 122); an hour
Phase 3  rates for towns shared by pooled districts    0 to the count; 40 of 44 shared towns get a
           (Task 7)                                      pooled rate when every serving district is picked
Phase 4  Ferdinand, Somerset $0 spending               +2 if the owner rules (O4) or AOE answers
```

Phase 1 is first because it moves 67 districts from a file already hashed in `intake/`. Phase 2 moves no district into "ready" but takes 9 permanent blanks off the denominator. Phase 3 changes no count but is what makes the Phase 1 districts useful (29 of the 69 list a town served by more than one district; so do 4 of today's 53). Phase 4 needs an answer from outside.

## Global Constraints

- Raw artifacts in `intake/` are never edited; the workbook's sha256 is checked against `intake/aoe-weighting/fy2026/provenance.yaml` before parsing (already done by `weighting-import.ts`).
- Warehouse files are written only by `npm run weighting:import`; never hand-edit `warehouse/aoe-weighting/fy2026.yaml`.
- Nothing is fetched. If a later task needs a `*.vermont.gov` file, it uses `npm run vt:fetch -- <url> --out <dir>` (AGENT.md).
- No count is solved from bounds; no suppressed cell is filled. The workbook's counts are AOE's own district figures, used as published, labelled with their source.
- Site copy follows AGENT.md's 5th-grade rule. No "savings".
- `combiner.json` keeps `fiscal_year: 2026` (OWNER O6).
- Tests that pin today's data are updated only with the number the coverage command prints, in the same commit, with the before/after in the commit message.

## Review Focus

1. A union high school whose town-of-residence sum carries K-5 pupils (North Country UHS shows K-5 1,004.52 today, on lowest counts): after Phase 1 its K-5 must be 0 and 9-12 679.02. Pinned in Task 4.
2. A member whose AOE LT ADM already includes State-placed students: the engine must not ask for, or add, State-placed students again for that member. Pinned in Task 4.
3. A pool mixing a long-term member and a two-year member (only reachable under O1 option b): pooled long-term membership is the sum of each member's own long-term figure. Pinned in Task 4 if O1(b) is chosen.
4. A district in the combiner list with no AOE weighting row (the 9 F entries until Phase 2): it keeps its "no count" blocker; nothing is borrowed from a town.
5. The lowest-counts switch with no district left to use it: the page must not show an empty "can use lowest counts" list or a broken step-1 hint (OWNER O7).

---

### Task 1: A combiner coverage command (Phase 0)

**Files:**
- Create: `tools/src/combiner-coverage.ts`, `tools/src/combiner-coverage.test.ts`, `tools/src/cli/combiner-coverage.ts`
- Modify: `package.json` (script `"combiner:coverage": "tsx tools/src/cli/combiner-coverage.ts"`)

**Interfaces:**
- Produces: `type BlockerKind = 'no_spending' | 'no_counts' | 'withheld' | 'unavailable' | 'no_towns' | 'other'`; `blockerKind(sentence: string): BlockerKind` (prefix/suffix rules of `combiner-data.ts`'s sentences); `interface CombinerCoverage { districts: number; ready: number; blocked: number; lower_limit_ok: number; by_kinds: Record<string, number>; blocked_slugs: string[] }`; `combinerCoverage(data: CombinerData): CombinerCoverage` (key of `by_kinds` is the sorted kinds joined by `+`).

- [ ] **Step 1: Write the failing tests** in `tools/src/combiner-coverage.test.ts`: `blockerKind('No published education spending.') === 'no_spending'`; `blockerKind('Average daily membership for grades 6 through 8 in 2025 is withheld by the state.') === 'withheld'`; `'… in 2026 is not available.'` → `'unavailable'`; `'No average daily membership (students counted) is available.'` → `'no_counts'` (not `'unavailable'`: it starts with "No average daily"); a three-district fixture (ready; withheld only; no counts + no spending) gives `{ districts: 3, ready: 1, blocked: 2, by_kinds: { withheld: 1, 'no_counts+no_spending': 1 } }`. Real-data test (skip when `site/src/generated/combiner.json` is missing, same skip text as `combiner-lower-limit-data.test.ts`): `combinerCoverage(real)` gives districts 131, ready 53, blocked 78, lower_limit_ok 30, by_kinds `{ withheld: 45, no_counts: 22, 'no_counts+no_spending': 9, 'no_spending+withheld': 2 }`.
- [ ] **Step 2: Run** `npx vitest run tools/src/combiner-coverage.test.ts`. Expected: FAIL (module missing).
- [ ] **Step 3: Implement** the two functions; the CLI reads `site/src/generated/combiner.json` (fail with "run npm run build:data first" when missing), prints the coverage as JSON, and with `--csv <path>` writes one row per blocked district (slug, label, su, kinds, blockers joined by ` | `).
- [ ] **Step 4: Run** the test and `npm run combiner:coverage`. Expected: PASS; prints `"ready": 53`.
- [ ] **Step 5: Commit** `feat(tools): combiner coverage command and pinned counts`.

The real-data test is the one every later task updates: it is the proof that the count moved.

### Task 2: Import the grade Count columns of the FY2026 weighting workbook (Phase 1)

**Files:**
- Modify: `tools/src/aoe/weighting/parse.ts` (`WeightingRow`, `parseFy26Sheet`), `tools/src/aoe/weighting/record.ts` (`Fy26MemberRow`, `buildFy26`), `schemas/weighting-1.0.schema.json` (FY26 member row), `tools/src/aoe/weighting/parse.test.ts`, `tools/src/aoe/weighting/record.test.ts`
- Regenerate: `warehouse/aoe-weighting/fy2026.yaml` with `npm run weighting:import`

**Interfaces:**
- Produces: `WeightingRow.grade_counts?: { prek: number; middle: number; secondary: number }` (FY26 only, columns 9, 11, 13); `Fy26MemberRow.grade_counts: { prek: number; middle: number; secondary: number }` (required in the FY26 record and schema).

- [ ] **Step 1: Write the failing tests.** `parse.test.ts`: `it("reads the grade Count columns: T031 in U061 has prek 67.73, middle 98.55, secondary 144.76")`; `it("every FY26 member row's count times its FY2026 weight equals its weighted figure within 0.02 (301 rows)")` with weights -0.54, 0.36, 0.39; extend the header check list with `[11, 9, "ADM"]`, `[11, 11, "ADM"]`, `[11, 13, "ADM"]` and the strict-numeric test to a text cell in column 9. `record.test.ts`: `it('carries grade_counts on every FY26 member row, and Mount Abraham (U061) sums to prek 143.23, middle 239.12, secondary 344.6')` (U061's four member rows: T031, T127, T138, T196; re-derive with the same parser if the file differs).
- [ ] **Step 2: Run** `npx vitest run tools/src/aoe/weighting`. Expected: FAIL on the new tests.
- [ ] **Step 3: Implement**: read `n(9)`, `n(11)`, `n(13)` into `grade_counts` beside `grade_weighted`; carry it into the record; add `grade_counts` (object of three numbers, `additionalProperties: false`, minimum 0) to the FY26 member row in the schema.
- [ ] **Step 4: Run** `npm run weighting:import -- --check`, then `npm run weighting:import`; `git diff --stat warehouse/aoe-weighting/` must show only `fy2026.yaml`, and `git diff warehouse/aoe-weighting/fy2026.yaml | grep '^-' | grep -v '^---'` must print nothing (lines added only). Then the weighting tests, `npm run validate` (0 errors) and `npx vitest run tools/src/ltwadm-correction.test.ts tools/src/ltwadm-gate.test.ts` (readers of this record). Expected: PASS.
- [ ] **Step 5: Commit** `feat(weighting): keep the FY2026 grade Count columns (prek, 6-8, 9-12)`.

### Task 3: District long-term grade counts from the record

**Files:**
- Create: `tools/src/combiner-long-term.ts`, `tools/src/combiner-long-term.test.ts`

**Interfaces:**
- Consumes: `Fy26District` with `rows[].grade_counts` (Task 2); `loadWeighting(2026)` (`tools/src/aoe/weighting/record.ts`).
- Produces: `interface LongTermBands { prekindergarten: number; kindergarten_through_5: number; grades_6_through_8: number; grades_9_through_12: number }`; `interface LongTermCounts { bands: LongTermBands; lt_adm: number; fiscal_year: 2026; source: string; includes_state_placed: true }`; `districtLongTermCounts(d: Fy26District, sourcePath: string): LongTermCounts`. Sums the member rows; K-5 = Σ lt_adm − Σ three counts, every value rounded to 2 places; throws naming the district when K-5 < −0.005.

- [ ] **Step 1: Write the failing tests** against the real record (skip when the record lacks `grade_counts`): `ud/north-country-union-high` gives prek 0, K-5 0, 6-8 0, 9-12 679.02; `town/derby` gives 67.63, 272.56, 45.5, 0; `town/stannard` 0, 0, 3, 4.25; `ud/northeast-kingdom-choice` 17.92, 121.5, 74.99, 97.75; `ud/kingdom-east-64` 125.06, 675.05, 377.1, 555.8; `ud/mount-anthony-union-high-14` 0, 0, 472.16, 885.74; for every one of the 122 districts the four bands sum to its `lt_adm` within 0.01. A fixture row with counts above its `lt_adm` throws `/K-5 below 0/`.
- [ ] **Step 2: Run** `npx vitest run tools/src/combiner-long-term.test.ts`. Expected: FAIL.
- [ ] **Step 3: Implement** `districtLongTermCounts`.
- [ ] **Step 4: Run** the test. Expected: PASS.
- [ ] **Step 5: Commit** `feat(tools): district long-term grade counts from the FY2026 weighting record`.

### Task 4: The engine takes long-term counts

Engine code shared with `/model/`. First pin today's outputs.

**Files:**
- Modify: `model/src/membership.ts` (`MembershipInput`, `bandLongTermMembership`, the State-placed node, `combineMembership`), `model/src/combine.ts` (pool-window reasons, ~lines 209-224)
- Test: `model/src/membership-long-term.test.ts` (new), `model/src/combine.test.ts`

**Interfaces:**
- Produces: `MembershipInput.long_term?: { readonly bands: LongTermBands; readonly source: string; readonly includes_state_placed: boolean } | null` (re-export `LongTermBands` from `model/src/index.ts`; Task 3 imports the type from `@vt-budget/model`, so move the interface there in this task and re-point Task 3's import).

- [ ] **Step 1: Snapshot first.** Write `model/src/membership-long-term.test.ts` › `describe('today, before long-term input')` with inline snapshots of `computeWeightedMembership` and `runCombiner` over three existing fixtures (pick from `model/src/combine.test.ts`), generated from the untouched code. Commit it alone: `test(model): snapshot membership and combiner outputs before the long-term input`.
- [ ] **Step 2: Write the failing tests**: `it('a member with long_term bands gives the same weighted membership as one whose two window years both equal those bands')`; `it('uses no adm_years when long_term is given, and names the source on each band node')`; `it('sets State-placed to 0 with a note when includes_state_placed is true, and needs no State-placed entry')`; `it('pools long-term members by summing their bands')`; North Country UHS pin: a member built from Task 3's figures has K-5 membership 0 and 9-12 679.02. If OWNER O1 picks (b), add `it('pools a long-term member with a two-year member: the sum of each long-term figure')`.
- [ ] **Step 3: Run** `npx vitest run model/src/membership-long-term.test.ts`. Expected: new tests FAIL, snapshots PASS.
- [ ] **Step 4: Implement**: in `bandLongTermMembership`, return an `input` node of `long_term.bands[band]` (source `long_term.source`) when `long_term` is set; the State-placed input becomes 0 with a note when `includes_state_placed`; `combineMembership` sums `long_term` bands when every member has them (or, under O1(b), each member's own long-term node); `runCombiner` skips the per-year "has no average daily membership for FY…" and withheld-band reasons for a member with `long_term`.
- [ ] **Step 5: Run** `npx vitest run model`. Expected: PASS, snapshots unchanged.
- [ ] **Step 6: Commit** `feat(model): long-term grade counts as a membership input`.

### Task 5: The combiner uses the AOE counts

**Files:**
- Modify: `tools/src/combiner-data.ts` (`CombinerInputs`, `CombinerDistrict`, `buildCombinerData`), `tools/src/cli/build-data.ts` (pass `loadWeighting(2026)`), `site/src/scripts/combiner-view.ts` (`toMember`, `isUsable`, `admScale`), `tools/src/combiner-data.test.ts`, `tools/src/combiner-coverage.test.ts`, the pinned site tests listed below

**Interfaces:**
- Consumes: `districtLongTermCounts` (Task 3), `MembershipInput.long_term` (Task 4).
- Produces: `CombinerInputs.weightingFy26?: Fy26Record`; `CombinerDistrict.adm_long_term: LongTermCounts | null`.

- [ ] **Step 1: Write the failing tests** in `tools/src/combiner-data.test.ts`: `it('gives a district with a weighting row its long-term counts and no count blockers')` (fixture district with a withheld band and a weighting row: `blockers` keeps only the spending sentence when spending is missing, else `[]`; `lower_limit_ok` false); `it('keeps the no-count blocker for a district with no weighting row')`; under O1(a) `it('uses the weighting counts for a district whose town sums were complete too')`. Update the real-data test of Task 1 to districts 131, ready 120, blocked 11, lower_limit_ok 0, by_kinds `{ 'no_counts+no_spending': 9, no_spending: 2 }`.
- [ ] **Step 2: Run** `npx vitest run tools/src/combiner-data.test.ts tools/src/combiner-coverage.test.ts`. Expected: FAIL.
- [ ] **Step 3: Implement**: per O1, set `adm_long_term` from the weighting row and drop the count blockers; keep `adm_years` for display. `toMember` passes `long_term` when `adm_long_term` is set (source text: "Agency of Education FY2026 weighting workbook, long-term counts"). Copy on the page that says where counts come from changes in `combiner-view.ts` (`ADM_SOURCE`) and any "the State withheld" note for these districts; keep it at a 5th-grade level ("the State's own count for this district").
- [ ] **Step 4: Run** `npm run build:data && npm run combiner:coverage`. Expected: `"ready": 120`, `"blocked": 11`.
- [ ] **Step 5: Update the pinned tests honestly.** Run `npx vitest run`, list every failure, and sort each into one of three:
  - count pins → replace with the coverage command's number: `site/src/scripts/combiner-lower-limit-data.test.ts:43-47` (131 / 53 / 30 → 131 / 120 / 0) and `:66-80` (group string → recompute with the same filter; the "two or more" count stays 17, because group 14 has one member); `site/src/scripts/combiner-mode-flow.test.ts:85-87` and `site/src/scripts/combiner-lower-limit.test.ts:867-870` (78 / 48 → 11 / 11); `site/src/scripts/combiner-groups.test.ts:343-350` (53 / 131 / 78 → 120 / 131 / 11).
  - hash pins → `site/src/scripts/combiner-default-mode.test.ts` (13 sha256 values, plus row counts 53 / 131 and admScale students 6111.09 and 1259.16 for groups 13 and 3): first update the readable asserts from a printed run, check each moved the way Phase 1 predicts (more ready, fewer left out, students now AOE's long-term counts), then re-derive the hashes. Never change a hash without its readable assert beside it.
  - tests that need a real lower-limit district (`combiner-mode-flow.test.ts:39,68,79`, `combiner-lower-limit-copy.test.ts:208`, `combiner-lower-limit-direction.test.ts`): none is left in FY2026 data. Move them to synthetic `CombinerData` fixtures (the copy test already builds districts with `district(slug, …)`), or retire them with the switch (OWNER O7). Do not delete a test without saying so in the commit.
  - Anything else that fails is a behaviour change: fix the code, not the test.
- [ ] **Step 6: Run** the full checks (below). Expected: all pass; record the new vitest count.
- [ ] **Step 7: Commit** `feat(combiner): use AOE's FY2026 long-term counts (53 -> 120 of 131 combinable)`, with the coverage output before and after in the message.

### Task 6: Drop entries that are not taxing districts (Phase 2, after OWNER O3)

**Files:** Modify `tools/src/combiner-data.ts` (the slug collection, ~lines 260-276), `tools/src/combiner-data.test.ts`, `tools/src/combiner-coverage.test.ts`, `site/src/scripts/foundation-data.test.ts:128`, and the count pins touched in Task 5.

- [ ] **Step 1: Write the failing tests**: `it('leaves out a town with no EdSpend row in any year and no weighting row (an unorganized town)')`; `it('keeps a town that is a study-group member even without EdSpend')`; real data: the 9 slugs in category F of the CSV are absent; coverage 122 / 120 / 2, by_kinds `{ no_spending: 2 }`.
- [ ] **Step 2: Run**; expected FAIL.
- [ ] **Step 3: Implement**: a `town/` entity is a combiner district only if EdSpend lists it in any year, the FY2026 weighting record lists it, or a grouping names it. A union district needs the same or a registry `ud` type with an open date (keep Dresden out under O3(a); it has no Vermont spending).
- [ ] **Step 4: Run** `npm run build:data && npm run combiner:coverage` (expect 122 / 120 / 2), then the full checks; update count pins as in Task 5.
- [ ] **Step 5: Commit** `fix(combiner): list only taxing districts (131 -> 122)`.

### Task 7: Rates for towns that the pool covers completely (Phase 3, after OWNER O5)

**Files:** Modify `model/src/combine.ts` (~lines 370-400), `model/src/combine.test.ts`; site copy in `site/src/scripts/combiner-view.ts` if the blank-rate text changes.

- [ ] **Step 1: Write the failing tests**: `it('gives a town served by two districts a pooled rate when both are in the pool, and no rate today')` (row: `today: null`, `pooled` computed, `notComputable` null, a note that today's rate blends two districts); `it('still refuses a town when one serving district is outside the pool')`.
- [ ] **Step 2: Run**; expected FAIL.
- [ ] **Step 3: Implement**: when every district in `servedBy` is a member, compute `pooled` from the pooled per-pupil figure; keep `today` and `delta` null.
- [ ] **Step 4: Run** `npx vitest run model site/src/scripts`; update any combiner hash pins as in Task 5 Step 5. Expected: PASS.
- [ ] **Step 5: Commit** `feat(combiner): pooled rate for a town every serving district joins`.

Phase 4 (Ferdinand, Somerset) has no code task until O4 is ruled. If the owner picks "$0 is a value", the change is one line in `latestSpending` (`v >= 0` for a district AOE lists with pupils) plus a test; if "ask AOE", nothing changes until the answer is filed in `intake/` with provenance.

## Checks (run after Tasks 2, 4, 5, 6 and 7)

```bash
export PATH=$HOME/.local/bin:/var/lib/pn/.local/bin:$PATH
npm run build:data
npm run combiner:coverage
npm run typecheck
npx vitest run
npm run validate
cd site && npm run build && npm run check
```

Also: `git diff --stat origin/main -- intake/` must be empty for every task (no raw artifact changes).

## OWNER questions

- **O1. Use AOE's FY2026 weighting workbook counts in the combiner?** (a) Yes, for every district, in place of the town-of-residence sums. (b) Only where the town sums leave a district blocked. (c) No: keep published town sums and the lowest-counts switch. **Recommend (a).** AOE assigns each student to the district that pays for them, so a union high school gets only its own grades. The town sums do not: North Country UHS carries K-5 1,004.52 on lowest counts today, and 4 of the 53 "ready" districts are more than 10% off AOE's own long-term ADM (Mount Anthony UHS 0.21×, Bellows Falls UHS 1.96×, Westminster 1.44×, Maple Run 0.86× because the registry's `member_towns` leaves out Fairfield). 48 of the 53 agree within 2%. (b) mixes two sources in one pool and needs Review Focus item 3.
- **O2. Engine shape for long-term counts.** (a) A `long_term` input (Task 4). (b) No engine change: write the long-term bands into both window years. **Recommend (a).** (b) would show a FY2025 and a FY2026 count that AOE never published.
- **O3. The 9 entries with no school district spending** (6 unorganized towns and gores, Orford NH, Dresden interstate, Fairfield). (a) Drop them (131 → 122). (b) Keep them with a separate "no school district of its own" reason. (c) Leave as is. **Recommend (a)**, with Fairfield noted under Maple Run.
- **O4. Ferdinand and Somerset: AOE EdSpend FY2026 states $0 with pupils.** (a) Keep them out and ask AOE what the $0 means. (b) Treat $0 as the figure. (c) Use the FY2025 figure (AOE's FY2025 weighting file: $132,129 and $17,600), labelled. **Recommend (a).** Somerset is in group 3.
- **O5. Towns served by two districts that are both in the pool.** (a) Show the pooled rate, keep today's rate blank (Task 7). (b) Keep refusing. **Recommend (a):** 40 of the 44 shared towns have all their districts in one study group.
- **O6. Fiscal year.** (a) Stay on FY2026. (b) Move to FY2027. **Recommend (a).** EdSpend has no FY2027; only 22 FY2027 budget records carry spending, all filed under an SU; FY2027 counts (SY26) are preliminary. Budget-form (three-prior-years) figures are acceptable as a labelled source when a later plan moves the year, with EdSpend preferred where both exist.
- **O7. The lowest-counts switch (#149) after Phase 1.** Under O1(a) no FY2026 district needs it. (a) Hide the switch when no district can use it, keep the code. (b) Remove it. (c) Leave it showing. **Recommend (a).**
- **O8. Records requests.** Only one question is needed: AOE on the two $0 rows (O4). The grade counts need none under O1. **Recommend** one email to AOE school finance, filed in `intake/` with provenance when answered.

## Risks and what I could not check

- The weighting workbook's counts were checked against their own weighted columns (301 of 301 rows) and against the town sums of the 53 ready districts (48 within 2%). They were not checked against an independent AOE grade-band ADM report; none is on file.
- "LT ADM … plus SPS": State-placed students are inside the long-term figure, so K-5 = LT ADM − the three includes them. That matches how AOE weights (K-5 has no weight), but the K-5 figure is then not a pure K-5 count. The page copy must say "students" not "K-5 students" where it matters.
- The workbook is FY2026 only. A later year needs AOE's next weighting workbook; FY2027's LTWADM file has only totals and 7 suppressed rows.
- Engine change in Task 4 touches code `/model/` also runs. The snapshot test in Task 4 Step 1 is the guard.
- Pinned tests: about a dozen site test files read `combiner.json`; I listed the ones whose numbers I found by grep. Others (`combiner-foundation`, `combiner-plain-math`, `combiner-result`, `combiner-strips`, `combiner-view`, `district-inputs`, `journey.real`, `rate-copy`) may move with the counts; Task 5 Step 5 sorts them.
- Not opened: budget PDFs in `intake/` that have no warehouse record. Grade bands there are possible but would not beat AOE's own counts.
- The registry's `member_towns` gaps (Mount Anthony UHS lists only North Bennington; four union districts list none; Maple Run lacks Fairfield) come from the AOE API sync and also affect `/su/` pages' resident sums. Not fixed here; O1(a) takes the combiner off them.
- The combiner still blanks the pooled per-pupil figure until a visitor types State-placed, poverty and English-learner counts. The weighting workbook also has district poverty and EL counts (single-year, as AOE administered them). Using them is a separate decision, not in this plan.
- No repo checks were run for this plan (docs and data only). `npm run build:data` and one site build were run locally to read the data; the vitest suite was not.

## Method (how the data files were made)

From the worktree root after `npm run build:data`:
1. For each `combiner.json` district, classify each blocker sentence by its prefix or suffix (Task 1's rules), and read hidden counts from `adm_years` over the two latest years up to 2026.
2. Join: registry (`site/src/generated/registry.json`: type, `operated_by`, `member_towns`), EdSpend FY2023–FY2026 rows and `discrepancies`, the three `warehouse/aoe-weighting` records, every `warehouse/su-*/fy*-*.yaml` (spending, non-null `adm` bands), `intake/su-*/fy*/provenance.yaml`, `adm-subgroups.json` (towns with a suppressed cell or a row below the reporting floor), groupings, and issue #136's table.
3. Category F = no EdSpend row in any year and no row in any AOE weighting record.
4. Exact long-term counts: sum columns 8, 9, 11, 13 of the workbook's `FY26 Final v02` sheet over member rows (column 8 > 0), grouped by district id (column 2), mapped to entities by the FY2026 record's `aoe_org_id`.
5. Group 11 run: `planCombiner` then `runCombiner` with the FY2026 parameter file, page defaults (factor 1, density 60, statewide average from the file), counts blank and then 0.
