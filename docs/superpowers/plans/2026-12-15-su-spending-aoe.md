# SU Spending Chart From AOE Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Fill FY2023–FY2026 on each SU page's education-spending chart from AOE's EdSpend records, so 52 SU pages get a chart instead of 22.

**Architecture:** A pure builder sums AOE district rows per SU per year (withholding years it cannot trust). A merge step combines that series with the existing own-budget series, AOE winning on a shared year. `build-data.ts` writes the merged result to the same `su-spending.json`; `SpendingHistory.astro` learns one new status, `aoe`.

**Tech Stack:** TypeScript (tsx, vitest), Astro 7, YAML warehouse files.

**Spec:** `docs/superpowers/specs/2026-12-15-su-spending-aoe-design.md` (read it first: findings, rules, calls to check).

## Global Constraints

- Work only in worktree `/workspace/scratch/wt-su-aoe-spending`, branch `site/su-spending-aoe`. Commit, do not push, until the owner says so (before any push, `gh pr view N --json state`).
- Public copy is written at about a 5th-grade level (`AGENT.md`) and gets a humanizer pass (`.claude/skills/humanizer/SKILL.md`; it may not add facts, and no copy may narrate how the page was built).
- A figure we lack is a gap, never 0 and never an estimate.
- Tests import siblings with the `.ts` extension; `noUncheckedIndexedAccess` is on (no bare `arr[0]` in tests).
- Pupil counts are never charted or merged: AOE's measure changes between FY2024 (equalized pupils) and FY2025 (LTWADM).
- Pinned numbers come from `/workspace/scratch/su-spending-pins.py`. If a re-run disagrees with a pin below, re-derive and tell the controller before changing a test.

## Review Focus

1. A member district stated as $0 in a year (`su/essex-north` and `su/windham-southwest`, FY2026): that SU-year is withheld, not shown as a low sum.
2. An SU whose member towns changed (`su/mt-abraham` loses Lincoln, `su/essex-westford` gains Essex Junction, both in FY2024): FY2023 is withheld. A district change inside the same towns (`su/lamoille-south`) is not a reason to withhold.
3. An SU with no AOE rows (`su/battenkill-valley`) or a missing year (`su/lincoln`, FY2023): no crash, no zero point, page unchanged where there is nothing to add.
4. Own record and AOE disagree (`su/hartford` FY2025 by 1.3%, `su/essex-westford` FY2026 by $1): AOE wins, and the build says so.
5. An AOE point drawn hollow by mistake because the component only knows `approved`/`actual` as settled.

---

### Task 1: AOE builder and merge (pure functions)

**Files:**
- Modify: `tools/src/su-spending.ts`
- Test: `tools/src/su-spending.test.ts`

**Interfaces:**
- Consumes: existing `SuSpendingPoint { fiscal_year: number; education_spending: number; status: string }` and `buildSuSpending(...)` (unchanged).
- Produces (all exported from `tools/src/su-spending.ts`):
  - `interface AoeDistrictRow { readonly entity: string | null; readonly su?: string | null; readonly education_spending?: number | null }`
  - `interface AoeSuRecord { readonly fiscal_year: number; readonly districts: ReadonlyArray<AoeDistrictRow> }`
  - `aoeSuSpending(records: ReadonlyArray<AoeSuRecord>): Record<string, SuSpendingPoint[]>`: key is the SU slug without `su/`, points oldest first, every `status` is `'aoe'`.
  - `interface SuSpendingDifference { readonly slug: string; readonly fiscal_year: number; readonly own: number; readonly own_status: string; readonly aoe: number }`
  - `mergeSuSpending(own: Record<string, SuSpendingPoint[]>, aoe: Record<string, SuSpendingPoint[]>): { series: Record<string, SuSpendingPoint[]>; differences: SuSpendingDifference[] }`: per slug and year, the AOE point replaces an own point; years only one side has are kept; slugs sorted, points oldest first; `differences` lists years where both existed and the figures differ, sorted by slug then year.

- [ ] **Step 1: Write the failing tests** in `su-spending.test.ts` (new `describe('aoeSuSpending')` and `describe('mergeSuSpending')`; helper `row(entity, su, education_spending)`):
  - `sums the districts of one SU per year`: FY2025 rows `ud/a` 100 and `town/b` 50, both `su/x`, plus `ud/c` 7 in `su/y` -> `{ x: [{ fiscal_year: 2025, education_spending: 150, status: 'aoe' }], y: [... 7 ...] }`.
  - `withholds a year when a member row is $0, null or has no entity`: three separate cases, each leaves that year out while the SU's other years stay.
  - `withholds a year whose district set differs from the latest year's`: FY2023 rows `{ud/a}`, FY2024 rows `{ud/a, town/b}` -> only FY2024 present.
  - `skips rows with no su` and `returns {} for no records`.
  - merge: `AOE replaces an own figure for the same year and reports the difference` (own approved 10, aoe 12 -> series point `{…12, 'aoe'}`, differences `[{ slug:'a', fiscal_year:2025, own:10, own_status:'approved', aoe:12 }]`); `keeps an own figure for a year AOE lacks`; `reports nothing when the figures are equal`; `an SU only one side has is kept`.
- [ ] **Step 2: Run** `npx vitest run tools/src/su-spending.test.ts`. Expected: new tests FAIL (`aoeSuSpending` / `mergeSuSpending` not exported); the four existing tests still pass.
- [ ] **Step 3: Implement** `aoeSuSpending` and `mergeSuSpending` in `tools/src/su-spending.ts` with the signatures above. Group rows by `(su, year)`; the "latest year" for the district-set rule is the SU's own latest AOE year; compare entity sets, not counts. Update the file's header comment to say the module now has two sources.
- [ ] **Step 4: Run** the same command. Expected: all tests PASS.
- [ ] **Step 5: Commit** `git add tools/src/su-spending.ts tools/src/su-spending.test.ts && git commit -m "tools: sum AOE education spending per SU and merge it with SU budget records"`

---

### Task 2: Wire into build-data and pin against the real records

**Files:**
- Modify: `tools/src/cli/build-data.ts` (the `su-spending.json` write, now at line ~503; `edspendRecords` is already read at line ~246 and is in scope)
- Create: `tools/src/su-spending.real.test.ts` (reads the real AOE files; must NOT skip when they are absent)

**Interfaces:**
- Consumes: Task 1's `aoeSuSpending`, `mergeSuSpending`; `edspendRecords` (parsed `warehouse/aoe-edspend/fy*.yaml`, each with `fiscal_year` and `districts[]` carrying `su`).
- Produces: `site/src/generated/su-spending.json` in the same shape as today (slug -> points), now including `status: 'aoe'` points.

- [ ] **Step 1: Write the failing real-data test.** Read `fy2023..fy2026.yaml` from `join(PATHS.warehouse, 'aoe-edspend')`, call `aoeSuSpending`, assert:
  - `addison-central` equals `[{2023, 34563318}, {2024, 36997236}, {2025, 40041512}, {2026, 41372610}]` all `status: 'aoe'`.
  - `hartford` FY2025 = `29849518`.
  - `essex-north` and `windham-southwest` have no FY2026 point; `lamoille-south` has FY2023–FY2026; `mt-abraham` and `essex-westford` have no FY2023 point; `lincoln` has no FY2023 point and has FY2024–FY2026.
  - exactly 52 keys, and `battenkill-valley` is not one of them.
  - no point has `education_spending <= 0`.
- [ ] **Step 2: Run** `npx vitest run tools/src/su-spending.real.test.ts`. Expected: FAIL only if Task 1 is missing; with Task 1 in place it should PASS immediately (it pins the builder, not new code). If a pin fails, re-run `/workspace/scratch/su-spending-pins.py` and report before editing.
- [ ] **Step 3: Change `build-data.ts`**: build `aoe = aoeSuSpending(edspendRecords)`, `{ series, differences } = mergeSuSpending(buildSuSpending(budgets…), aoe)`, write `series` to `su-spending.json`, and `console.log` one line per difference (`su-spending: <slug> FY<year>: own <n> (<status>) vs AOE <n>; using AOE`) plus a count line. Keep the existing cast pattern for `budgets`.
- [ ] **Step 4: Verify the output.** Run `npm run build:data`, then `python3` over `site/src/generated/su-spending.json`. Expected: 52 slugs; points-per-SU counts `{3: 2, 4: 31, 5: 19}` (the two with 3 are `essex-north` and `windham-southwest`; `lamoille-south` has 4); `addison-central` is the four AOE points plus `{2027, 42576137, 'warned'}`; the build log shows exactly two differences (`essex-westford` 2026, `hartford` 2025).
- [ ] **Step 5: Commit** `git add tools/src/cli/build-data.ts tools/src/su-spending.real.test.ts && git commit -m "tools: chart AOE education spending for every SU with AOE rows"`

---

### Task 3: Show AOE points on the SU page

**Files:**
- Modify: `site/src/components/SpendingHistory.astro`, `site/src/pages/su/[slug].astro` (the comment above `spendingPoints`)

**Interfaces:**
- Consumes: points with `status` in `proposed | warned | approved | actual | aoe`.
- Produces: `aoe` is a settled status: filled dot, tooltip and `aria-label` read `FY2023: $34,563,318 (AOE figure)` rather than `… (aoe budget)`.

- [ ] **Step 1: Edit `SpendingHistory.astro`.** Treat `aoe` like `approved`/`actual` for the filled dot and for `unsettled`; word the tooltip and `aria-label` as above for `aoe` points. Update the caption: keep the first sentence about what education spending is; add a sentence naming the years that are AOE figures (`Filled dots for FY2023, FY2024… are the figures the Agency of Education (AOE) published.`) only when there are any; keep the hollow-dot and no-figure sentences. Drop "from this union's budget documents". Run the humanizer pass on the new sentences.
- [ ] **Step 2: Edit the `[slug].astro` comment** so it says spending comes from AOE's published figures and this SU's own budget documents.
- [ ] **Step 3: Build and check.** From the worktree (set up first per the vt-budget-site-editing skill, "Building in a fresh worktree"): `npm run build:data` at the root, then `cd site && npm run build && npm run check` (use `timeout=300`). Expected: 0 check errors. Then, over `site/dist/su/*/index.html`:
  - `grep -l '<figure class="spending-history'` count is 52.
  - `su/addison-central/index.html` has 5 `spending-history-dot` circles, only 1 with `is-unsettled` (FY2027), and contains `$34,563,318 (AOE figure)`.
  - `su/hartford` shows `$29,849,518` for FY2025.
  - `su/essex-north` caption contains `No figure is on file for FY2026`; `su/mt-abraham` caption names FY2023; `su/lamoille-south` shows FY2023 with 4 dots.
  - `su/battenkill-valley` has no `<figure class="spending-history`.
- [ ] **Step 4: Look at it.** Serve `dist/` per "Previewing a build" and screenshot `/su/addison-central/` at 1280 and 390 px; confirm the chart and caption read correctly and `document.documentElement.scrollWidth <= window.innerWidth`.
- [ ] **Step 5: Commit** `git add site/src/components/SpendingHistory.astro "site/src/pages/su/[slug].astro" && git commit -m "site: show AOE education spending on SU pages from FY2023"`

---

### Task 4: Full checks and notes

**Files:**
- Modify: `/opt/data/profiles/dev/skills/software-development/vt-budget-site-editing/SKILL.md` (the "/su/ pages" section: spending now merges AOE EdSpend; say what Task 2's build log reports)

- [ ] **Step 1: Run the repo's checks and record each exit code**: `npm run typecheck`, `npx vitest run` (from the repo root; rerun `tools/src/changelog-git.test.ts` alone if it times out), `npm run validate -- --no-hashes`, and the site `build` and `check` from Task 3. Run the sequence in a logged background script if it exceeds 600 s.
- [ ] **Step 2: Patch the skill's "/su/ pages" paragraph** with the merge rules (AOE wins; withheld years; the two known differences).
- [ ] **Step 3: Report**: what changed, each check's result and any not run (hash validation; the live site is not updated until merge), the branch with unpushed commits, and the five "calls to check" from the spec.

---

## Self-review notes

- Spec coverage: rules 1–3 are Task 1 (+ pins in Task 2); rule 4 and the caption are Task 3; rule 5 (own FY2027 kept) is the Task 2 `addison-central` check; "Out of scope" has no task by design.
- Names used across tasks: `aoeSuSpending`, `mergeSuSpending`, `SuSpendingDifference`, status `'aoe'`.
- Pins re-derived with `/workspace/scratch/su-spending-pins.py` on the same files the code reads (52 slugs; 3/28/21 split; two differences).
