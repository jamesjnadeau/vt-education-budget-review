# Make every listed district combinable: implementation plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Status: P0-P3 done.** P0 #160, P1 #161, P2 #164 merged; P3 is the PR from branch `model/combiner-shared-towns` (see "P3 findings"). Open items are in `docs/follow-ups.md`.

**Goal:** Take `/combiner/` from 53 of 131 districts combinable to 120 of 120 listed districts combinable, in four PRs (P0–P3), using AOE's FY2026 weighting workbook that is already hashed in `intake/`, and prove each step with one coverage command.

**Architecture:** Student counts, not budgets, block 76 of the 78 districts. AOE's FY2026 weighting workbook holds every district's long-term grade counts, unhidden, in "Count" columns the importer skips today. P1 imports them, gives the engine a long-term count input that takes AOE's already-averaged counts as they are, and points the combiner at them for every district. P2 takes 11 places that have no school budget of their own off the list. P3 lets a town served by two districts get a pooled rate when every district serving it is in the pool.

**Tech Stack:** TypeScript (tools, model, site), vitest, Astro, YAML warehouse, `read-excel-file` via `tools/src/aoe/adm/xlsx.ts`.

**Spec:** none. The plan argues from the owner's rulings of 2026-12-19 (copied in full under "Decisions"), PR #148's gap analysis (`git show origin/docs/aoe-rfp-gap-analysis:docs/aoe-rfp-gap-analysis.md`), the `docs/follow-ups.md` section "From the combiner's lowest student counts", and the combiner specs `docs/superpowers/specs/2026-12-17-combiner-wizard-design.md` and `2026-12-18-combiner-lower-limit-counts-design.md`.

**Data (committed with this plan):**
- `docs/superpowers/plans/data/combinable-districts-blocked.csv`: one row per blocked district (78): SU, groups, category, blocker kinds, hidden counts, why there are no counts or no spending, the AOE FY2026 workbook's long-term counts, documents in `intake/`, phase, route.
- `docs/superpowers/plans/data/combinable-districts-summary.json`: the counts below, by category, blocker kind, phase, SU and group, plus the check of today's 53 against AOE's long-term ADM.

Both were updated for the rulings: the projected end state moved from 122 listed to 120, Ferdinand and Somerset moved from "P1 counts, then spending" to "P2 not listed", and the route text now cites the Q numbers below. Today's counts (131 / 53 / 78 / 30) did not change.

## Decisions (owner rulings, 2026-12-19; these replace the earlier open questions)

- **Q27.** Use AOE's FY2026 weighting workbook long-term grade counts (Count columns already in `intake/`, skipped by the importer) for EVERY district, not only blocked ones. This also corrects the 4 ready districts whose counts are off (Mount Anthony UHS 0.21×, Bellows Falls UHS 1.96×, Westminster 1.44×, Maple Run 0.86×).
- **Q28.** Drop the 9 non-taxing places (6 unorganized towns and gores, Orford NH, Dresden interstate, Fairfield) from the combiner's list, with a line on the page saying why they are not listed.
- **Q29.** Ferdinand and Somerset stay out. Owner: very few full-time residents, and they lost their town organization long ago. No records request to AOE.
- **Q30.** When every district serving a town is in the pool, show the town's pooled rate and leave "rate today" blank with a note saying why (40 of 44 shared towns).
- **Q31.** Stay on FY2026. Moving the year is a later, separate plan.
- **Q32.** Ferdinand and Somerset join the dropped list under the same "why these aren't listed" line: 11 dropped, the combiner's total becomes 120 (not 122). (Somerset disincorporated 1937; Ferdinand never organized.)
- **Q33.** Engine: add a new long-term count input and feed AOE's already-averaged counts straight in. Do NOT copy one count into both years of the two-year window (that would show yearly counts AOE never published).
- **Q34.** The "lowest counts" switch is hidden when nothing uses it; it returns automatically if a later year lacks AOE counts.
- **Q35.** The Check step and the town table name where each district's counts come from ("AOE FY2026 weighting file").
- **Q36.** Add a short `/changelog/` entry saying the 4 corrected districts' pooled results moved, and why.
- **Q37.** One PR per phase. P0: a coverage command reporting how many districts can be combined, with a test pinning the number. P1: AOE counts + the new engine input (53 → about 120 combinable). P2: drop the 11 (131 → 120 listed). P3: pooled rates for towns served by two districts when all serving districts are pooled. The old P4 (Ferdinand/Somerset $0 spending) is gone: they are dropped in P2. Tests pinning today's counts (131 / 53 / 30, 78 / 48, combiner-default-mode hashes) are updated in the PR that moves them, saying why.
- **Q38.** Rewrite this plan with these decisions; keep the PR a draft for review.

Expected end state after P2: 67 unblocked by P1 + 11 dropped = all 78; so 120 of 120 listed districts combinable. P0's command verifies this at each phase; nothing here is assumed.

## Refinements this plan makes (read before reviewing)

Found by reading the code as it is at `origin/main` `ce85cf2`:

1. **P2 keeps the 11 district records in `combiner.json` and marks them `not_listed`.** It does not delete them. `/model/` (`planDistrictInputs`), `/su/` and `/my/` read `combiner.json` (`districts[...].towns`, `towns[...]`), so deleting records or town rows would change those pages (Averill's `/my/` page would lose its county and population). The combiner's own lists skip `not_listed` districts; "131 districts" stays the record count and "120 listed" is the page's count.
2. **The `/changelog/` entry is P1's squash-merge title.** `/changelog/` is built from first-parent git history (`tools/src/changelog.ts`): a commit that touches `warehouse/` or `model/src/` is listed under its title, clipped at 140 characters, with no body shown. P1 touches both, so its PR title is the entry (text in Task 1.7).
3. **AOE's long-term figure already includes State-placed students** (workbook column 8 is headed "LT ADM 2-yr avg ADM plus SPS"). The engine must not add State-placed students again for a member fed AOE counts, and the page should not ask for them (OWNER-1).
4. **Dropping Fairfield and Dresden changes two town rows.** Fairfield's town is served by `town/fairfield` and `ud/maple-run-57`; Norwich's by `town/norwich` and `ud/dresden-interstate-union-school`. Once the not-listed district is left out of the engine's `town_districts`, each town has one district and gets a rate in P2 (OWNER-3). So after P2 there are 42 shared towns among listed districts, not 44; 40 of the 42 have every serving district in one study group (Stannard and Windham do not).
5. **Somerset is in study group 3.** P2 keeps it in the group's member list as a "not listed" pick, so Group 3 still says 13 members, as `/groupings/3/` does (Q40).
6. **Existing pins to reuse, not rebuild:** `model/src/combine-parity.test.ts` already snapshots six `runCombiner` scenarios (`model/src/__snapshots__/combine-parity.*.txt`). P1 must keep all six byte-identical. P3 changes only `sharedTown`.

## Counts, re-verified for this rewrite

Every number below was recomputed by a throwaway script after `npm run build:data` at `origin/main` `ce85cf2` (2026-12-19). The scripts read `site/src/generated/combiner.json`, `warehouse/aoe-weighting/fy2026.yaml` and the workbook's `FY26 Final v02` sheet. They were not committed. P0's command replaces them.

| Count | Value | How |
|---|---|---|
| Districts in `combiner.json` | 131 | `Object.values(districts).length` |
| Ready (no blockers) / blocked / lower-limit flagged | 53 / 78 / 30 | `blockers.length === 0`; `lower_limit_ok` |
| Districts in the FY2026 weighting record | 122 (301 member rows) | the record's `districts` |
| Listed districts in the record / not in it | 122 / 9 | not in it: Averill, Avery's Gore, Fairfield, Glastenbury, Lewis, Orford NH, Warner's Grant, Warren's Grant, Dresden |
| Ready districts in the record | 53 of 53 | every ready district has AOE counts |
| Blocked districts in the record | 69 | 67 + Ferdinand + Somerset |
| Blocked by "No published education spending." | 11 | the 9 above + Ferdinand, Somerset (EdSpend FY2026 states $0) |
| After P1: ready / blocked | 120 / 11 | in the record → only the spending blocker is kept |
| Districts P1 unblocks | 67 | 78 − 11 |
| After P2: listed / ready | 120 / 120 | the 11 still blocked after P1 are exactly the 11 not listed |
| 67 + 11 | 78 | equals today's blocked count |
| Workbook count × FY2026 weight = weighted column | 301 of 301 rows (within 0.02) | the importer's own reader |
| Districts with K-5 = LT ADM − the three counts below 0 | 0 (minimum 0) | 122 districts |
| Shared towns (served by more than one district) | 44 today; 42 after P2 | `towns[].districts.length > 1`, then without not-listed districts |
| Shared towns with every serving district in one study group | 40 of 44; 40 of 42 after P2 | not covered today: Fairfield, Norwich, Stannard, Windham |
| Today's 53 against AOE's LT ADM | 48 within 2%; Wolcott 2.1% (0.979×); 4 off by more than 10% | two-year town-sum average ÷ AOE LT ADM |
| Group 13 / Group 3 students after P1 (`admScale` over all members) | 8,382.85 / 3,262.21 | sum of AOE LT ADM; today 6,111.09 / 1,259.16 |
| Study-group members ready after P1 | `1:3 2:8 3:12 4:4 5:7 7:6 8:6 9:8 10:7 11:6 12:16 13:3 14:1 15:9 17:7 18:3 19:5 20:6` | Somerset is group 3's one blocked member |

## Phases

```
P0  coverage command (tools only)          counts nothing new; pins 131 / 53 / 78 / 30
P1  AOE counts + engine long-term input    53 -> 120 ready of 131; 11 blocked; switch hidden
P2  11 not listed                          120 of 120 listed ready; 0 blocked
P3  pooled rates for shared towns          counts unchanged; 40 of 42 shared towns can get a
                                           pooled rate from one study group
```

Each phase is its own branch from `origin/main` and its own draft PR. **Gate:** do not start a phase until the one before it has merged and its checks pass on `main`; then re-read the files it names, because this plan cites line numbers at `ce85cf2`.

## Global Constraints

- Raw artifacts in `intake/` are never edited. `weighting-import.ts` already checks the workbook's sha256 against `intake/aoe-weighting/fy2026/provenance.yaml` (`9507aad1…ce24a`, 162,149 bytes, retrieved 2026-12-12 by James Nadeau). No new provenance entry is needed. `git diff --stat origin/main -- intake/` must print nothing in every phase.
- `warehouse/aoe-weighting/*.yaml` is written only by `npm run weighting:import`; never hand-edited.
- Nothing is fetched. Anything from `*.vermont.gov` would go through `npm run vt:fetch` (AGENT.md); no phase needs it.
- No count is solved from bounds and no hidden cell is filled. AOE's counts are used as published, labelled "AOE FY2026 weighting file".
- Public text: AGENT.md's 5th-grade rule; no scores, ranks or verdicts; no "savings". Gloss "AOE" as "the Agency of Education (AOE)" the first time a step uses it.
- `COMBINER_FISCAL_YEAR` stays 2026 (Q31).
- A test that pins today's data changes only in the PR that moves it. Its new number comes from the coverage command or a printed run, never from this plan alone. The commit message gives the old and new number and the reason.
- Worktree setup for each phase: `git worktree add /workspace/scratch/wt-<branch> -b <branch> origin/main`. Then make a real `node_modules` directory of links to `/workspace/scratch/wt-fy2028-yields/node_modules/*` (and `.bin`), except `@vt-budget`, plus `node_modules/@vt-budget/{model,site,tools} -> ../../{model,site,tools}`. `site/node_modules` may be a symlink to `/workspace/scratch/wt-fy2028-yields/site/node_modules`. Use `PATH=$HOME/.local/bin:/var/lib/pn/.local/bin:$PATH`.

## Review Focus

1. **A union high school.** Town sums give North Country UHS K-5 pupils; AOE gives K-5 0 and 9-12 679.02. Pinned in Task 1.3.
2. **State-placed students counted twice.** A member fed AOE counts must add 0 State-placed students, and must not make the pool ask for them. Pinned in Task 1.4.
3. **A pool that mixes AOE counts and yearly counts.** This cannot happen with FY2026 data after P1, but can in a later year (Q34). The pooled figure must be blank with a named reason, never a sum of two kinds of count. Pinned in Task 1.4.
4. **Old share links.** A link with the lowest-counts switch on, or one that names a not-listed district such as `town/fairfield`, must open cleanly: the switch is ignored while hidden, and the district shows as left out with the not-listed reason. Pinned in Tasks 1.6 and 2.2.
5. **A shared town where one serving district is not picked.** It must still refuse ("rate blends more than one district"). Only a town whose serving districts are all in the pool gets a pooled rate. Pinned in Task 3.1.

## Checks (every phase, after its last commit)

```bash
export PATH=$HOME/.local/bin:/var/lib/pn/.local/bin:$PATH
npm run build:data
npm run combiner:coverage        # from P0 on
npm run typecheck
npx vitest run
npm run validate
cd site && npm run build && npm run check
```

Record the vitest file and test counts. Each phase PR states them next to `main`'s counts.

### Built-site comparison (every phase)

1. Build a baseline from the merge-base: `git worktree add --detach /workspace/scratch/wt-155-base origin/main`. Link `node_modules` the same way, then run `npm run build:data && (cd site && npm run build)`.
2. Run `diff -rq /workspace/scratch/wt-155-base/site/dist site/dist`. Re-diff each changed file with ISO timestamps removed by `sed -E 's/[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9:.]+Z//g'`. Never print a raw dist diff: one line of embedded JSON floods the screen.
3. `/model/` pages embed `combiner.json` in an inline script (`combinerData`, `ModelWizardPage.astro:44`). Compare them after replacing the string assigned to `combinerData` with `""` in both trees, using a throwaway script. Apart from that string they must be identical.
4. Also compare `site/src/generated/aoe-counts.json` and `ltwadm-correction.json` byte for byte. Both read the weighting record.

Pages allowed to differ, by phase:

| Phase | May differ | Must not differ (all else) |
|---|---|---|
| P0 | nothing | every page |
| P1 | `/combiner/`; `/model/` only in the `combinerData` string; `/changelog/` (the branch's own commits) | `/su/*`, `/my/*`, `/groupings/*`, `/town/*`, `/ltwadm-error/`, `/methodology/`, and the two generated files in step 4 |
| P2 | `/combiner/`; `/model/` only in the `combinerData` string | everything else, `/changelog/` included (P2 touches no tagged path) |
| P3 | `/combiner/`; `/changelog/` | `/model/` byte-identical, with no `combinerData` change (P3 changes engine code `/model/` runs) |

---

## P0: the coverage command

Branch `tools/combiner-coverage`. Goal: one command that says how many districts can be combined, with a test pinning today's number. No data or page changes.

**Files:** Create `tools/src/combiner-coverage.ts`, `tools/src/combiner-coverage.test.ts` and `tools/src/cli/combiner-coverage.ts`. Modify `package.json`: add the script `"combiner:coverage": "tsx tools/src/cli/combiner-coverage.ts"`.

**Interfaces (produces):**
- `type BlockerKind = 'no_spending' | 'no_counts' | 'withheld' | 'unavailable' | 'no_towns' | 'other'`
- `blockerKind(sentence: string): BlockerKind`. Reads the sentences `combiner-data.ts` writes: `'No published education spending.'`, `'No average daily membership (students counted) is available.'`, `'… is withheld by the state.'`, `'… is not available.'` and `'No member towns are listed for it.'`.
- `interface CombinerCoverage { districts: number; listed: number; ready: number; blocked: number; lower_limit_ok: number; by_kinds: Record<string, number>; blocked_slugs: string[]; shared_towns: number; shared_towns_one_group: number }`. `by_kinds` keys are the sorted kinds joined by `+`. Ready and blocked count listed districts only; in P0, listed = districts.
- `combinerCoverage(data: CombinerData): CombinerCoverage`

### Task 0.1: coverage module, test and CLI

- [ ] **Step 1: Write the failing tests** in `tools/src/combiner-coverage.test.ts`:
  - `it('names each blocker sentence by kind')`. Expect `'No published education spending.'` → `no_spending`, `'Average daily membership for grades 6 through 8 in 2025 is withheld by the state.'` → `withheld`, `'Average daily membership for prekindergarten in 2026 is not available.'` → `unavailable`, `'No average daily membership (students counted) is available.'` → `no_counts` (not `unavailable`), `'No member towns are listed for it.'` → `no_towns`.
  - `it('counts a three-district fixture')`. Districts: one ready; one withheld only; one no counts + no spending. Expect `{ districts: 3, listed: 3, ready: 1, blocked: 2, by_kinds: { withheld: 1, 'no_counts+no_spending': 1 } }`.
  - `it('counts shared towns and those one study group covers')`. Fixture: two towns each served by two districts, one group holding one pair. Expect `shared_towns: 2, shared_towns_one_group: 1`.
  - `it('pins the FY2026 build: 131 districts, 53 ready, 78 blocked, 30 on lowest counts')`. Real data; skip when `site/src/generated/combiner.json` is missing, with the skip text of `combiner-lower-limit-data.test.ts`. Expect `districts: 131, listed: 131, ready: 53, blocked: 78, lower_limit_ok: 30`, `by_kinds: { withheld: 45, no_counts: 22, 'no_counts+no_spending': 9, 'no_spending+withheld': 2 }`, `shared_towns: 44, shared_towns_one_group: 40`.
- [ ] **Step 2: Run** `npx vitest run tools/src/combiner-coverage.test.ts`. Expected: FAIL (module missing).
- [ ] **Step 3: Implement** both functions. The CLI reads `site/src/generated/combiner.json`; when the file is missing it exits 1 with "run npm run build:data first". It prints the coverage as JSON. With `--csv <path>` it writes one row per blocked district (`slug,label,su,kinds,blockers`, with blockers joined by ` | `).
- [ ] **Step 4: Run** the test, then `npm run build:data && npm run combiner:coverage`. Expected: PASS, and the output includes `"ready": 53` and `"blocked": 78`.
- [ ] **Step 5: Commit** `feat(tools): combiner coverage command, pinned at 53 of 131`.

### Task 0.2: checks and PR

- [ ] Run the Checks. The built-site comparison must show no page changes.
- [ ] Draft PR titled `Combiner coverage command (53 of 131 can be combined today)`. The body gives the command's output, and states that later phases update the real-data pin.

---

## P1: AOE counts and the engine's long-term input

Branch `data/combiner-aoe-counts`. Goal: every district in the FY2026 weighting record is pooled on AOE's own long-term counts (Q27, Q33). The switch hides itself when nothing uses it (Q34). The Check step and the town table name the source (Q35). The squash title is the `/changelog/` entry (Q36). Expected: 120 of 131 ready, 11 blocked, 0 on lowest counts, 122 with AOE counts.

### Task 1.1: move the switch's real-data tests to a frozen fixture (before any data changes)

After P1 no FY2026 district needs the switch. The tests of how the switch behaves would then have nothing to run on, so freeze today's inputs first.

**Files:** Create `site/src/scripts/fixtures/combiner-lower-limit.fixture.json`. Modify `site/src/scripts/combiner-mode-flow.test.ts` (the tests at lines 37, 65, 77, 91, 134 and 148), `site/src/scripts/combiner-lower-limit-direction.test.ts` (all of it) and `site/src/scripts/combiner-lower-limit-copy.test.ts:197-215`.

- [ ] **Step 1:** Cut the fixture from today's `site/src/generated/combiner.json` at `ce85cf2`. Keep every district with `lower_limit_ok`, plus `town/alburgh` (the direction test's partner), the members of groups 13 and 17, every town those districts list, their SUs, and groupings 13 and 17. Write how it was cut, and the source SHA, in a comment at the top of each test that loads it.
- [ ] **Step 2:** Point the listed tests at the fixture with the same loader shape. Keep every assertion and number unchanged: 30 flagged districts, Alburgh, "3 of 3 can run, 2 with lowest counts", "4 counts in 2 districts, About 13 of every 100". The two blocked-count tests (`combiner-mode-flow.test.ts:85` and `combiner-lower-limit.test.ts:867`) stay on real data, because they pin today's count.
- [ ] **Step 3: Run** `npx vitest run site/src/scripts`. Expected: PASS, with the same test count as before.
- [ ] **Step 4: Commit** `test(site): run the lowest-counts switch tests on a frozen FY2026 fixture`.

### Task 1.2: import the grade Count columns

**Files:** Modify `tools/src/aoe/weighting/parse.ts` (`WeightingRow`, `parseFy26Sheet` header list and member row), `tools/src/aoe/weighting/record.ts` (`Fy26MemberRow`, `buildFy26`), `schemas/weighting-1.0.schema.json` (the FY26 member row), `tools/src/aoe/weighting/parse.test.ts` and `tools/src/aoe/weighting/record.test.ts`. Regenerate `warehouse/aoe-weighting/fy2026.yaml`.

**Interfaces (produces):** `WeightingRow.grade_counts?: { prek: number; middle: number; secondary: number }`, set on FY26 rows only (columns 9, 11, 13). `Fy26MemberRow.grade_counts: { prek: number; middle: number; secondary: number }`, required in the record and schema (object of three numbers, minimum 0, `additionalProperties: false`).

- [ ] **Step 1: Write the failing tests.**
  - `parse.test.ts` › `it("reads the grade Count columns: T031 in U061 has prek 67.73, middle 98.55, secondary 144.76")`.
  - `parse.test.ts` › `it("every FY26 member row's count times its FY2026 weight equals its weighted figure within 0.02 (301 rows)")`, with weights −0.54, 0.36 and 0.39.
  - Add `[10, 11, "Count"]`, `[10, 13, "Count"]` and `[10, 8, "plus SPS"]` to the header list. Extend the strict-numeric test with a text cell in column 11.
  - `record.test.ts` › `it('carries grade_counts on every FY26 member row; U061 sums to prek 143.23, middle 239.12, secondary 344.6')`.
- [ ] **Step 2: Run** `npx vitest run tools/src/aoe/weighting`. Expected: FAIL on the new tests.
- [ ] **Step 3: Implement.** Read `n(9)`, `n(11)` and `n(13)` into `grade_counts` beside `grade_weighted`, carry the field into the record, and add it to the schema.
- [ ] **Step 4: Run** `npm run weighting:import -- --check`, then `npm run weighting:import`. The import rewrites all three records with today's `extracted_date`. Check that `fy2025.yaml` and `fy2027.yaml` differ only in that line, then restore them with `git checkout warehouse/aoe-weighting/fy2025.yaml warehouse/aoe-weighting/fy2027.yaml`. Then `git diff warehouse/aoe-weighting/fy2026.yaml | grep '^-[^-]'` must print only the old `extracted_date` line. Then run the weighting tests, `npm run validate` (0 errors) and `npx vitest run tools/src/ltwadm-correction.test.ts tools/src/ltwadm-gate.test.ts tools/src/aoe-counts-data.test.ts`. Expected: PASS.
- [ ] **Step 5: Commit** `feat(weighting): keep the FY2026 grade Count columns (prek, 6-8, 9-12)`.

### Task 1.3: district long-term counts from the record

**Files:** Create `tools/src/combiner-long-term.ts` and `tools/src/combiner-long-term.test.ts`.

**Interfaces:**
- Consumes `Fy26District.rows[].grade_counts` (Task 1.2), `loadWeighting(2026)`, and `LongTermBands` from `@vt-budget/model` (Task 1.4 defines it; do Task 1.4 Step 1's type export first if working out of order).
- Produces `export const AOE_COUNT_SOURCE = 'AOE FY2026 weighting file'`, `interface LongTermCounts { bands: LongTermBands; total: number; fiscal_year: 2026; source: typeof AOE_COUNT_SOURCE; includes_state_placed: true }` and `districtLongTermCounts(d: Fy26District): LongTermCounts`. The function sums the member rows and sets K-5 = Σ `lt_adm` − Σ the three counts, every value rounded to 2 places. It throws, naming the district, when K-5 < −0.005.

- [ ] **Step 1: Write the failing tests** against the real record (skip when it lacks `grade_counts`). Expected bands (prek, K-5, 6-8, 9-12):
  - `ud/north-country-union-high`: 0, 0, 0, 679.02
  - `town/derby`: 67.63, 272.56, 45.5, 0
  - `town/stannard`: 0, 0, 3, 4.25
  - `ud/northeast-kingdom-choice`: 17.92, 121.5, 74.99, 97.75
  - `ud/kingdom-east-64`: 125.06, 675.05, 377.1, 555.8
  - `ud/mount-anthony-union-high-14`: 0, 0, 472.16, 885.74
  - `ud/maple-run-57`: 218.84, 947.31, 537.37, 687.04

  Then `it('for all 122 districts the four bands sum to total within 0.01, and no K-5 is below 0')`, and a fixture whose counts exceed its `lt_adm`, which throws `/K-5 below 0/`.
- [ ] **Step 2: Run** `npx vitest run tools/src/combiner-long-term.test.ts`. Expected: FAIL.
- [ ] **Step 3: Implement** `districtLongTermCounts`.
- [ ] **Step 4: Run** the test. Expected: PASS.
- [ ] **Step 5: Commit** `feat(tools): district long-term grade counts from the FY2026 weighting record`.

### Task 1.4: the engine's long-term count input (Q33)

This is engine code that `/model/` also runs. The guard is `model/src/combine-parity.test.ts`: its six scenarios and `model/src/__snapshots__/combine-parity.*.txt` must stay byte-identical.

**Files:** Modify `model/src/membership.ts` and `model/src/combine.ts`. Create `model/src/membership-long-term.test.ts`. Modify `model/src/combine.test.ts`.

**Interfaces (produces):**
- `export interface LongTermBands { readonly prekindergarten: number; readonly kindergarten_through_5: number; readonly grades_6_through_8: number; readonly grades_9_through_12: number }`, exported from `membership.ts` and so from `@vt-budget/model`.
- `MembershipInput.long_term?: { readonly bands: LongTermBands; readonly source: string; readonly includes_state_placed: boolean } | null`
- `MembershipResult.fromLongTermCounts?: true`, set only when `long_term` was used.

Where it plugs in:
- `bandLongTermMembership` (`membership.ts:186`). When `data.long_term` is set, return one `input` node `Long-term membership, ${label}` with value `long_term.bands[band]` and source `long_term.source`, tagged `{ step: 'students', key: 'students.band.${short}' }` (the key today's averaged node has, so the page's maps still find it). Add the rule-window node the same way, so the parameter's verification status still flows. `adm_years` is not read.
- State-placed node (`membership.ts:283`). When `long_term.includes_state_placed`, the value is 0 with the note `'State-placed students are already in the Agency of Education’s long-term count for this district, so none are added here.'`
- `enteredHeadcountBothYears` (`membership.ts:477`). When `long_term` is set, this is an `input` with value null and the note `'AOE published this district’s two-year average, not each year’s count.'`, and `fromLongTermCounts` is true. It is a display node only; no total reads it.
- `combineMembership` (`membership.ts:616`). When every part has `long_term`, compute with `long_term` = band-wise sum and `includes_state_placed` = every part's. When some parts have it and some do not, return the blank result with the reason `'Some of these districts have the State’s long-term counts and some have yearly counts. This page does not add the two kinds together.'`
- `runCombiner` (`combine.ts:218-224`). Skip the per-year "has no average daily membership for FY…" and withheld-band reasons for a member with `long_term`. In the COUNTS loop (`combine.ts:227-257`), a member whose `long_term.includes_state_placed` does not count as missing `state_placed_fte`. In `memberMembershipReasons` (`combine.ts:543-547`), skip the window and withheld checks for such a member.

- [ ] **Step 1: Write the failing tests** in `model/src/membership-long-term.test.ts`:
  - `it('a member with long_term bands gives the same weighted membership as one whose two window years both equal those bands and has 0 State-placed')`
  - `it('reads no adm_years when long_term is given, and names long_term.source on each band node')`
  - `it('adds 0 State-placed students, with a note, when includes_state_placed is true')`
  - `it('marks enteredHeadcountBothYears blank with a note, and sets fromLongTermCounts')`
  - `it('pools long-term members by summing their bands')`
  - `it('blanks a pool that mixes long-term and yearly members, and says why')`
  - `it('North Country UHS on AOE counts: K-5 membership 0, grades 9-12 679.02')`

  In `combine.test.ts`: `it('runCombiner does not ask for State-placed students when every member has AOE counts that include them')` (pooled `reasons` has no State-placed sentence, and `perPupil` computes when poverty, EL and density are given).
- [ ] **Step 2: Run** `npx vitest run model/src/membership-long-term.test.ts model/src/combine.test.ts`. Expected: the new tests FAIL.
- [ ] **Step 3: Implement** as above.
- [ ] **Step 4: Run** `npx vitest run model`. Expected: PASS, with `combine-parity` snapshots unchanged (`git status model/src/__snapshots__` clean).
- [ ] **Step 5: Commit** `feat(model): long-term grade counts as a membership input`.

### Task 1.5: the combiner data uses AOE counts for every district

**Files:** Modify `tools/src/combiner-data.ts` (`CombinerInputs`, `CombinerDistrict`, `buildCombinerData`), `tools/src/cli/build-data.ts:426` (pass `weightingFy26: loadWeighting(2026)`), `tools/src/combiner-data.test.ts`, `tools/src/combiner-coverage.ts` and `tools/src/combiner-coverage.test.ts`.

**Interfaces (produces):** `CombinerInputs.weightingFy26?: Fy26Record`. `CombinerDistrict.adm_long_term: LongTermCounts | null`. `CombinerCoverage.long_term: number` (listed districts with `adm_long_term`).

- [ ] **Step 1: Write the failing tests** in `combiner-data.test.ts`:
  - `it('gives a district with a weighting row its AOE long-term counts and no count blockers')`. A fixture district with a withheld band and a weighting row: `blockers` is `[]`, or only the spending sentence when spending is missing; `lower_limit_ok` is false.
  - `it('uses the AOE counts even when the town sums were complete')` (Q27)
  - `it('keeps the no-count blocker for a district with no weighting row')`
  - `it('keeps adm_years for display')`

  Update the real-data pin in `combiner-coverage.test.ts`, renamed `'pins the FY2026 build: 131 districts, 120 ready, 11 blocked, none on lowest counts'`. Old: `ready 53, blocked 78, lower_limit_ok 30`, `by_kinds { withheld: 45, no_counts: 22, 'no_counts+no_spending': 9, 'no_spending+withheld': 2 }`. New: `ready 120, blocked 11, lower_limit_ok 0`, `by_kinds { 'no_counts+no_spending': 9, no_spending: 2 }`, `long_term 122`. `shared_towns` stays 44 / 40.
- [ ] **Step 2: Run** `npx vitest run tools/src/combiner-data.test.ts tools/src/combiner-coverage.test.ts`. Expected: FAIL.
- [ ] **Step 3: Implement.** Map weighting districts by `entity`. When a district has a row, set `adm_long_term = districtLongTermCounts(row)` and skip `admBlockers`. Otherwise keep today's path.
- [ ] **Step 4: Run** `npm run build:data && npm run combiner:coverage`. Expected: `"ready": 120`, `"blocked": 11`, `"lower_limit_ok": 0`, `"long_term": 122`.
- [ ] **Step 5: Commit** `feat(combiner): AOE FY2026 long-term counts for every district in the weighting file`.

### Task 1.6: the page uses them, names the source and hides the unused switch

**Files:**
- Modify `site/src/scripts/combiner-view.ts`: `CombinerDistrict.adm_long_term?`, `toMember`, `admScale`, `admScaleText`, `planCombiner`, `townDistricts` unchanged.
- Modify `site/src/scripts/combiner-groups.ts`: `studentsNote`, and add `countSourceLine`.
- Modify `site/src/scripts/combiner-lower-limit.ts`: add `lowerLimitAvailable` and `effectiveMode`.
- Modify `site/src/scripts/combiner-tool.ts`: switch visibility, the State-placed fieldset, the town table source line.
- Modify `site/src/components/CombinerWizardPage.astro`: the group chooser help at lines 131-137, which names Slate Valley.
- Modify `site/src/scripts/combiner-steps.ts`: the `students.ask` State-placed sentence.
- Update the tests and pins listed below.

**Interfaces (produces):**
- `toMember` passes `long_term: { bands, source: AOE_COUNT_SOURCE, includes_state_placed: true }` and `adm_years: []` when `adm_long_term` is set.
- `admScale` uses `adm_long_term.total` when it is set (complete).
- `countSourceLine(slugs: readonly string[], data: CombinerData): string | null`. When every slug has AOE counts it returns `'Student counts come from the AOE FY2026 weighting file.'`. Otherwise it names each group of districts with its source, and town-sum counts are called "the State’s counts by town, added up". It returns null for no slugs.
- `lowerLimitAvailable(data: CombinerData): boolean`, true when any district has blockers and `lower_limit_ok`.
- `effectiveMode(state: { lowerLimits?: boolean }, data: CombinerData): CountMode`, which is `'published'` whenever `lowerLimitAvailable(data)` is false. `planCombiner` and the island use it in place of `modeOf`.

Page copy (exact):
- `studentsNote(2026)`: "Student counts are the State’s long-term counts for FY2026. Each one is the average daily membership (the number of students who live in a district and are enrolled in school) over two school years, with State-placed students already in it. They come from the Agency of Education (AOE) FY2026 weighting file."
- The Check step shows `countSourceLine(ready, data)` under the student list. The town table shows the same line under its rate warning.
- The State-placed fieldset is hidden when every ready pick has AOE counts. In its place: "State-placed students are already in these counts, so there is no box for them here." (OWNER-1)
- `students.ask` drops "have their own box. If you know how many there are, add them." and ends with "State-placed students (the law counts them on their own) are already in the State’s long-term counts."
- Group chooser: replace "Some groups have districts that can't be combined yet, because the State withheld some of their student counts. For example, Slate Valley's union district can't be combined yet for that reason." with "If a district in a group can't be combined, the page says why."
- `admScaleText` for a complete AOE scale: "For scale: the districts you picked have about N students in all (the State’s long-term count for FY2026, from the AOE FY2026 weighting file)."
- Switch: the label and help at `CombinerWizardPage.astro:125-126` are hidden (`hidden` on a wrapper) when `lowerLimitAvailable(data)` is false. The step status lines and the link note never show then.

- [ ] **Step 1: Write the failing tests.**
  - `combiner-view.test.ts` › `it('passes AOE long-term counts to the engine and no adm_years')`
  - `combiner-view.test.ts` › `it('admScale uses the AOE total and calls it complete')`
  - `combiner-groups.test.ts` › `it('countSourceLine names the AOE FY2026 weighting file for an all-AOE pick, and both sources for a mixed pick')`
  - `combiner-lower-limit.test.ts` › `it('lowerLimitAvailable is false on data where no district is flagged, and true when one is')` (synthetic data)
  - `combiner-lower-limit.test.ts` › `it('effectiveMode ignores a link’s lowerLimits when the switch is unavailable')`
  - `combiner-page-source.test.ts` › `it('wraps the switch so the island can hide it')`
  - `combiner-page-source.test.ts` › `it('no longer names Slate Valley as blocked')`
  - `combiner-steps.test.ts`: update the pinned `students.ask` text.
- [ ] **Step 2: Run** `npx vitest run site/src/scripts`. Expected: the new tests FAIL, plus the pins below.
- [ ] **Step 3: Implement** as above.
- [ ] **Step 4: Update the pins that P1 moves** (each commit message names the old and new numbers and says "AOE long-term counts, Q27"):

  | Test | Old | New |
  |---|---|---|
  | `combiner-lower-limit-data.test.ts:43-48` | 131 / 53 / 30 | 131 / 120 / 0 (rename: "120 with no blockers and none flagged") |
  | `combiner-lower-limit-data.test.ts:68-80` | `1:3 2:6 3:6 4:3 5:4 7:4 8:5 9:6 10:7 11:4 12:3 13:3 14:1 15:6 17:7 18:3 19:5 20:6` | `1:3 2:8 3:12 4:4 5:7 7:6 8:6 9:8 10:7 11:6 12:16 13:3 14:1 15:9 17:7 18:3 19:5 20:6`; groups with 2 or more stay 17 |
  | `combiner-mode-flow.test.ts:85-88` | 78 off / 48 on | 11 / 11 |
  | `combiner-lower-limit.test.ts:867-871` | 78 / 78 / 48 | 11 / 11 / 11 |
  | `combiner-groups.test.ts:343-350` | 53 / 131 / 78 | 120 / 131 / 11 |
  | `combiner-default-mode.test.ts` | rows 53 / 131; `groupRows[0].number` 17; Group 13 ready 1, left out 2, towns 6, `too_few`; Group 3 ready 2, left out 11, towns 3; leftOutLine "the 2 districts"; admScale 6111.09 / 1259.16, `complete: false` | rows 120 / 131; `groupRows[0].number` 1; Group 13 ready 3, left out 0, towns 16, `ready`; Group 3 ready 12, left out 1, towns 24; "the 12 districts … not all 13 in Group 3"; admScale 8382.85 / 3262.21, `complete: true` |

  For `combiner-default-mode.test.ts`, change the readable asserts first, from a printed run. Check that each moved the way this table says. Only then re-derive the sha256 values beside them. Never change a hash without its readable assert beside it.

  Then run `npx vitest run` and sort every other failure. A count or hash that moved because of the counts gets the same treatment. Anything else is a behaviour change: fix the code, not the test.
- [ ] **Step 5: Run** the full Checks. Expected: all pass. Record the vitest counts.
- [ ] **Step 6: Commit** `feat(combiner): pool every district on AOE's FY2026 long-term counts (53 -> 120 of 131)`, with the coverage output before and after in the message.

### Task 1.7: compare, walk and open the PR

- [ ] Built-site comparison as in the P1 row above. `/su/*`, `/my/*`, `/groupings/*`, `/town/*`, `aoe-counts.json` and `ltwadm-correction.json` must be identical.
- [ ] Browser walk (`cd site && npm run preview`):
  1. Step 1 shows no lowest-counts switch.
  2. Group 12 shows "16 of 16 can run". On Check, North Country Union High has about 679 students, and the line "Student counts come from the AOE FY2026 weighting file." is under the list.
  3. The State-placed box is replaced by its line.
  4. Group 11 runs with all 6 members. Enter poverty and EL counts: the pooled per-pupil figure computes.
  5. The town table shows the source line.
  6. Open a link with `lowerLimits` on: no switch, no "lowest counts" status line.
  7. `/model/` for one district runs as before.
- [ ] PR title. This becomes the squash subject and the `/changelog/` entry (Q36); keep it to 140 characters or fewer: `Combiner uses the State's own student counts for every district; results move for Mount Anthony, Bellows Falls, Westminster and Maple Run`. The body says the other 49 of today's 53 move by about 2% or less (48 within 2%, Wolcott 2.1%). It gives the coverage before and after, and says which pins moved and why.

---

## P2: 11 places are not listed

Branch `site/combiner-not-listed`. Goal: the combiner lists 120 districts, and a line says why 11 places are not listed (Q28, Q29, Q32). Expected: listed 120, ready 120, blocked 0, not listed 11.

### Task 2.1: mark the 11 in the data

**Files:** Create `tools/src/combiner-not-listed.ts`. Modify `tools/src/combiner-data.ts` (`CombinerData.not_listed`, `buildCombinerData`), `tools/src/combiner-data.test.ts`, `tools/src/combiner-coverage.ts` and `tools/src/combiner-coverage.test.ts`.

**Interfaces (produces):**
- `type NotListedWhy = 'no_town_government' | 'part_of_another_district' | 'out_of_state' | 'interstate'`
- `export const NOT_LISTED: ReadonlyArray<{ entity: string; why: NotListedWhy; part_of?: string }>`:
  - `no_town_government`: `town/averill`, `town/averys-gore`, `town/ferdinand`, `town/glastenbury`, `town/lewis`, `town/somerset`, `town/warners-grant`, `town/warrens-grant`
  - `part_of_another_district`: `town/fairfield`, with `part_of: 'ud/maple-run-57'`
  - `out_of_state`: `town/orford-nh`
  - `interstate`: `ud/dresden-interstate-union-school`
- `CombinerData.not_listed: Array<{ entity: string; why: NotListedWhy; part_of?: string }>`. The district records stay in `districts` (Refinement 1).
- `CombinerCoverage.not_listed: number`. `listed` = districts − not_listed. `ready`, `blocked`, `by_kinds` and `long_term` count listed districts only.

- [ ] **Step 1: Write the failing tests:**
  - `it('marks the 11 not-listed places and keeps their district records')`
  - `it('never marks a district with positive FY2026 EdSpend spending')`. This is a guard against a later EdSpend year; it runs on the real data.
  - Update the real-data pin, renamed `'pins the FY2026 build: 120 listed, all 120 ready, 11 not listed'`. Old: `listed 131, ready 120, blocked 11, by_kinds { 'no_counts+no_spending': 9, no_spending: 2 }, long_term 122`. New: `districts 131, listed 120, ready 120, blocked 0, not_listed 11, by_kinds {}, long_term 120`, and shared towns `42 / 40` (Fairfield and Norwich now have one listed district each).
- [ ] **Step 2: Run** `npx vitest run tools/src/combiner-data.test.ts tools/src/combiner-coverage.test.ts`. Expected: FAIL.
- [ ] **Step 3: Implement.** Throw when a `NOT_LISTED` slug is not a district in the data.
- [ ] **Step 4: Run** `npm run build:data && npm run combiner:coverage`. Expected: `"listed": 120`, `"ready": 120`, `"blocked": 0`, `"not_listed": 11`. This is the end-state check from the Decisions.
- [ ] **Step 5: Commit** `feat(combiner): mark 11 places with no school budget of their own as not listed (131 -> 120)`.

### Task 2.2: the page leaves them out and says why

**Files:**
- Modify `site/src/scripts/combiner-view.ts`: `CombinerData.not_listed?`, `isListed`, `isUsable`, `townDistricts`, `nameOf` fallback, `blockedReason`.
- Modify `site/src/scripts/combiner-groups.ts`: `districtRows`, `suRows`, `blockedCount`, and add `notListedLine`.
- Modify `site/src/scripts/combiner-tool.ts`: hide the "Also show" box at 0.
- Modify `site/src/components/CombinerWizardPage.astro`: a `<p id="combiner-not-listed" class="field-help">` under step 2's picker help.
- Update the tests and pins listed below.

**Interfaces (produces):**
- `isListed(slug: string, data: CombinerData): boolean`
- `isUsable` is false for a not-listed district.
- `townDistricts(data)` leaves not-listed districts out of every town (Refinement 4).
- `districtRows` and `suRows` skip not-listed districts. `groupRows` keeps every group member, so Group 3's total stays 13 (Q40).
- `notListedLine(data: CombinerData): string | null`
- `NOT_LISTED_REASON = 'It is not listed: it has no school district budget of its own.'` This is the left-out reason for a picked not-listed slug, from a group or an old link.

Page copy, `notListedLine` (names from `nameOf`; pin the printed output in the test): "Not listed: 11 places that have no school district budget of their own. {8 names} have no town government. Fairfield’s schools are part of Maple Run. Orford is a town in New Hampshire. Dresden is a school district that Norwich shares with Hanover, New Hampshire; Norwich’s own budget covers its part." The "Also show the N districts that can't be combined yet" box and its help are hidden while `blockedCount(data, mode)` is 0.

- [ ] **Step 1: Write the failing tests:**
  - `combiner-groups.test.ts` › `it('districtRows and suRows leave out not-listed districts; groupRows keeps Group 3 at 13 with 12 ready')`
  - `combiner-groups.test.ts` › `it('notListedLine names all 11 and why')`
  - `combiner-view.test.ts` › `it('townDistricts drops not-listed districts, so Fairfield is served by Maple Run alone and Norwich by Norwich')`
  - `combiner-view.test.ts` › `it('a link that picks town/fairfield shows it left out with the not-listed reason')`
  - `combiner-page-source.test.ts` › `it('has the not-listed line holder on step 2')`
- [ ] **Step 2: Run** `npx vitest run site/src/scripts`. Expected: FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Update the pins that P2 moves** (each commit message says "11 not listed, Q28/Q32"):

  | Test | Old (after P1) | New |
  |---|---|---|
  | `combiner-mode-flow.test.ts:85-88` | 11 / 11 | 0 / 0 |
  | `combiner-lower-limit.test.ts:867-871` | 11 / 11 / 11 | 0 / 0 / 0 |
  | `combiner-groups.test.ts:343-350` | 120 / 131 / 11 | 120 / 120 / 0 |
  | `combiner-default-mode.test.ts` | rows shown 131 | rows shown 120. Re-derive the `districtRows` (shown), `suRows`, Group 3 `checkSummary` (Somerset's reason changes) and every `planCombiner` hash (`town_districts` changes); readable asserts first |
  | `combiner-lower-limit-data.test.ts:43-48`, `foundation-data.test.ts:128` | 131 | unchanged: the records stay |

- [ ] **Step 5: Run** the full Checks. **Commit** `feat(combiner): list 120 districts and say why 11 places are not listed`.

### Task 2.3: compare, walk and open the PR

- [ ] Built-site comparison as in the P2 row. `/my/` pages for Averill, Ferdinand, Somerset and Glastenbury must be identical (their town rows stay).
- [ ] Browser walk:
  1. Step 2 lists 120 districts, shows the not-listed line, and has no "Also show" box.
  2. Essex North's SU card lists 2 districts.
  3. Group 3 reads "12 of 13 can run", and Check names Somerset with the not-listed reason.
  4. Pick Maple Run plus a neighbour: Fairfield's town row gets a rate.
  5. An old link naming `town/fairfield` opens, with Fairfield left out.
- [ ] PR title `Combiner: list 120 districts; say why 11 places with no school budget are not listed`.

### P2 findings (recorded when P2 was built)

**Q41, Norwich and Dresden: Norwich's FY2026 EdSpend figure covers its share of Dresden.** So Norwich gets a rate in P2, as Fairfield does. The evidence, all from files already in the repo:

1. `warehouse/aoe-edspend/fy2026.yaml` (from AOE's `EdSpend_LTWADM_FY26_FY25_FY24_FY23.xlsx`, tab FY26, row 493): `town/norwich` has 816.35 pupils (LTWADM), $14,935,099 education spending, $18,294.97 per pupil. Dresden (`ud/dresden-interstate-union-school`) has no row in the file at all.
2. `warehouse/aoe-weighting/fy2026.yaml`: `town/norwich`'s one member row counts 121.28 middle-grade (6-8) and 200 high-school (9-12) students, LTWADM 816.35. Norwich's own school (Marion Cross) runs pre-K to grade 6, so AOE counts Norwich's Dresden students (grades 7-12, Richmond Middle and Hanover High) in Norwich's district. Dresden has no row here either.
3. Norwich's FY2027 voter brochure (`intake/su-school-administrative-unit-70/fy2027/89589_Norwich_final-fromRCBrayshaw.pdf`, p. 1, Article 5 note): the proposed budget "will result in per-pupil education spending of $19,082, which is 4.30% higher than per-pupil education spending for the current year. [Note: ... this includes the Dresden base assessment amount.]" $19,082 ÷ 1.043 = $18,295.30, which is AOE's FY2026 figure ($18,294.97) to within 33 cents. The same page says Norwich's LTWADM rises "from 816.35", AOE's FY2026 pupil count.
4. The brochure's FY2027 totals add Norwich's own budget and its Dresden assessment before offsetting revenues ("total education spending after offsetting revenues is $15,935,268 or 7.14%"); $15,935,268 ÷ 1.0714 = $14,873,313, within 0.4% of AOE's FY2026 $14,935,099.

So the town of Norwich pays school tax through one district on AOE's books, `town/norwich`, whose spending and pupils already include its Dresden share. Leaving Dresden out of the engine's town lists does not drop any Norwich spending.

**Other notes.**
- `notListedLine` takes every name from `nameOf`, as this plan asks, so the printed line says "part of Maple Run Unified Union School District #57" (the picker's name for it) rather than the shorter "Maple Run" in the draft copy above, and "Warren Gore" for `town/warrens-grant` (the Tax Department's row name, through `TAX_NAME_ALIASES`). The test pins the printed line.
- A supervisory union's "Use these" button picks its listed districts only, so `pickOrigin` and the left-out line compare against a union's listed districts too (Essex North: 2). A study group keeps every member (Q40).
- `combiner-result.test.ts`'s group 17 table tests used Fairfield as the one town taxed by two districts. They now run on the same build with no not-listed marks (every record is unchanged), with their assertions as they were, and a new test pins the real build (Fairfield gets a rate; 15 towns with a tree, was 14).

---

## P3: pooled rates for towns served by two districts

Branch `model/combiner-shared-towns`. Goal (Q30): when every district serving a town is in the pool, the town gets a pooled rate. "Rate today" stays blank, with a note saying why. Counts do not change (120 / 120 / 0). 42 shared towns remain, and for 40 of them one study group holds every serving district.

### Task 3.1: the engine computes a pooled rate for a fully pooled shared town

**Files:** Modify `model/src/combine.ts` (`CombinerTownRow`, the `townTrees` type, the town loop at lines 380-400), `model/src/combine.test.ts:344-361` and `model/src/combine-parity.test.ts` (the `sharedTown` inline snapshot), and regenerate `model/src/__snapshots__/combine-parity.sharedTown.txt`.

**Interfaces (produces):**
- `CombinerTownRow.todayNote?: string`, set only on a fully pooled shared town.
- `townTrees[].today: TownRateResult | null`. The site reads only `.town` and `.pooled` (`combiner-strips.ts`, `combiner-foundation.ts`).
- `export const SHARED_TOWN_TODAY_NOTE = 'Rate today is blank: this town pays school tax to more than one district today, so its rate mixes their rates. The rate if combined is for one district.'`

- [ ] **Step 1: Write the failing tests.** Rewrite `it('a town two members both list is treated as taxed by more than one district')` as `it('a town every serving district joins gets a pooled rate, no rate today, and a note')`. Old: `pooled` null, `notComputable` contains "blends more than one district". New: `pooled` not null, `today` null, `delta` and `direction` null, `notComputable` null, `todayNote` equal to `SHARED_TOWN_TODAY_NOTE`. Keep `it('multi-district town: a rate that blends districts is not computed')` (line 328) unchanged: `ud/other-union` is not in that pool, so the town still refuses. Add `it('a fully pooled shared town has a pooled tree in townTrees with today null')`.
- [ ] **Step 2: Run** `npx vitest run model/src/combine.test.ts`. Expected: FAIL.
- [ ] **Step 3: Implement.** When every slug in `servedBy` is a member, build `pooled` with `townRate(ctx, pooledPerPupil, town, …)` as for any town, push `{ town, today: null, pooled }` to `townTrees`, and set the row as in the test. Otherwise keep today's refusal.
- [ ] **Step 4: Run** `npx vitest run model`. Only `sharedTown` in `combine-parity` changes. Update its inline snapshot and `combine-parity.sharedTown.txt` from the printed run, and check that the diff is the shared town's row and tree only. The other five snapshots stay byte-identical.
- [ ] **Step 5: Commit** `feat(model): pooled rate for a town every serving district joins (Q30)`.

### Task 3.2: the town table shows it

**Files:** Modify `site/src/scripts/combiner-result.ts` (add `districtTodayText` and `sharedTodayLine`), `site/src/scripts/combiner-tool.ts` (`renderTowns`, lines 1318-1410) and `site/src/scripts/combiner-result.test.ts`.

**Interfaces (produces):**
- `districtTodayText(row: CombinerTownRow, data: CombinerData): string`. For a row with `todayNote` it joins every listed serving district's name with " and "; otherwise it gives the one district's name.
- `sharedTodayLine(rows: readonly CombinerTownRow[], data: CombinerData): string | null`. It returns "Rate today is left blank for {towns}. Today each of these towns pays school tax to more than one district." when any shown row has `todayNote`.

When the "Rate today" column shows (`anyToday`), a row with `todayNote` puts a "Why" fold holding the note in that cell.

- [ ] **Step 1: Write the failing tests:**
  - `it('districtTodayText names both districts for a shared town')`
  - `it('sharedTodayLine lists the shared towns, and is null when there are none')`
- [ ] **Step 2–4:** Run (FAIL), implement, then run `npx vitest run site/src/scripts`. Re-derive any combiner result hash that moved because a group holds a shared town, with readable asserts first, and say why in the commit.
- [ ] **Step 5: Run** the full Checks. **Commit** `feat(combiner): show pooled rates for towns served by two districts`.

### Task 3.3: compare, walk and open the PR

- [ ] Built-site comparison as in the P3 row. `/model/` must be byte-identical, with no `combinerData` change.
- [ ] Browser walk:
  1. Group 12: the North Country towns that the town districts share with North Country UHS show a pooled rate. District today names both districts, and the shared-town line is above the table.
  2. Group 11 alone: Stannard still says the rate blends two districts. Add Mountain View Union Elementary: Stannard gets a pooled rate.
  3. Step 9's card lists the shared towns (it reads only the pooled tree).
- [ ] PR title `Combiner: pooled rates for towns served by two districts when both are combined`. This is also its `/changelog/` entry, because it touches `model/src/`.

### P3 findings (recorded when P3 was built)

- **Counts, re-counted on the build at `bd7b23a`:** 42 towns are served by more than one listed district (as P2 left it). 40 of them get a pooled rate from one study group: Group 4 (5 towns), 5 (4), 7 (4), 12 (18), 15 (9). Stannard and Windham still refuse in their groups; Group 11 plus Mountain View Union Elementary gives Stannard a rate. Every one of the 42 gets a rate when its whole supervisory union is picked. Pinned in `combiner-result.test.ts`. The coverage command is unchanged (120 / 120 / 0, shared towns 42 / 40).
- **No town has a rate today in any FY2026 pool** (no member gets its own density), so the "Rate today" column never shows on the site. The shared-town note reaches the visitor through the line above the table; the Rate today "Why" fold and the report's Rate today / Change reasons are built and tested but not reachable on today's data (`docs/follow-ups.md`).
- **Engine:** the pooled trees of such towns are built after every other town's, so no other node's id moves; `combine-parity.sharedTown.txt` only gains town/shared's pooled tree (23 lines). The blend caveat no longer names a fully pooled town, so it drops out of the `sharedTown` inline snapshot.
- **Pinned tests moved by Q30 beyond the plan's list:** tests whose premise was a refused shared town (`combine.test.ts` tree test, `combine-tags.test.ts`, `combiner-foundation.test.ts`, `combiner-strips.test.ts`, and the Windham Northeast "no town can be shown" blocks) now keep the refusal with a district outside the pool, assertions unchanged; the commit message lists each.
- **Report and CSV (#163):** a fully pooled shared town's lines name all its districts; the page's line above the table is a town-section line that the printed report shows as a sentence above the town table; a shared town's Rate today (when that column exists) has status "left blank: more than one district today" with the note as its reason.

---

## Owner decisions on the plan's new questions (2026-12-19)

- **Q39 (OWNER-1): yes, (a).** Hide the State-placed box when every pick has AOE counts (AOE's long-term counts already include State-placed students); same rule as Q34.
- **Q40 (Q40): yes, (a).** Somerset stays in Group 3 as a not-listed member, so the combiner says "12 of 13 can run", matching `/groupings/3/`.
- **Q41 (OWNER-3): yes, (a), with a check.** After P2, Fairfield (under Maple Run) and Norwich are one-district towns and get rates. Before any Norwich rate ships, P2 must trace whether Norwich's FY2026 EdSpend figure covers its share of the Dresden interstate district, and record the finding; if it does not, Norwich stays refused and the PR says why.

No open owner questions remain.

## Risks and what was not checked

- The workbook's counts were checked against its own weighted columns (301 of 301) and against today's 53 town sums (48 within 2%). They were not checked against an independent AOE grade-band report; none is on file.
- Because State-placed students sit inside AOE's long-term figure, K-5 = LT ADM − the three counts includes them. K-5 carries no weight in FY2026, so the weighted total matches AOE's. The page calls them "students", not "K-5 students".
- The workbook is FY2026 only. A later year needs AOE's next weighting workbook; until then the old path, and the switch, return by themselves (Q34).
- Q41 relies on Norwich's EdSpend row covering its Dresden share. Traced in P2 (see "P2 findings"): it does, so Norwich gets a rate.
- The combiner still blanks the pooled per-pupil figure until a visitor enters poverty and English-learner counts. The workbook has district poverty and EL counts too (single-year, as AOE administered them). Using them is a separate decision, not in this plan.
- Pinned site tests were found by grep. Others that read `combiner.json` (`combiner-foundation`, `combiner-plain-math`, `combiner-result`, `combiner-strips`, `combiner-view`, `district-inputs`, `journey.real`, `rate-copy`) may move; each phase's Step 4 sorts them.
- No repo checks were run for this plan (docs and data only). `npm run build:data` was run locally to re-count; the vitest suite was not.

## Method (how the data files were made)

From a worktree root after `npm run build:data`:
1. For each `combiner.json` district, sort each blocker sentence by its kind (Task 0.1's rules), and read hidden counts from `adm_years` over the two latest years up to 2026.
2. Join: the registry (`type`, `operated_by`, `member_towns`); EdSpend FY2023–FY2026 rows and `discrepancies`; the three `warehouse/aoe-weighting` records; every `warehouse/su-*/fy*-*.yaml`; `intake/su-*/fy*/provenance.yaml`; `adm-subgroups.json`; groupings; and issue #136's table.
3. Category F = no EdSpend row in any year and no row in any AOE weighting record. Ferdinand and Somerset (EdSpend FY2026 states $0) join them in P2 under Q29 and Q32.
4. Long-term counts: sum columns 8, 9, 11 and 13 of the workbook's `FY26 Final v02` sheet over member rows (column 8 > 0), grouped by district id (column 2), and map them to entities by the FY2026 record's `aoe_org_id`.
5. The rulings' update to the CSV and summary changed only the `phase`, `fill_tier` and `routes` columns and the `projected` / `by_phase` / `by_fill_tier` blocks.
