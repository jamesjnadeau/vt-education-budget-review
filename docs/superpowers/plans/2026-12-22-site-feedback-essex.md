# Site feedback round (Essex / Essex Junction) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Fix the four things a reader found: people figure on town pages, hero copy, no "Up next" after explanations, and Essex Junction schools filed under Essex Town.

**Architecture:** `site/src/lib/journey.ts` switches its people series to the Census July 2025 estimate and also returns the 2020 count plus an optional note. `JourneyStats.astro` renders the second line and note. Explanations get a next-article card built from the existing `sortExplanations`. The school-to-town join is re-run with a vintage that knows the new city.

**Tech Stack:** Astro 7, TypeScript, vitest, tsx tools; YAML warehouse.

**Spec:** `docs/superpowers/specs/2026-12-22-site-feedback-essex-design.md`

## Global Constraints

- Public text at about a 5th-grade reading level, gloss load-bearing terms on first use (AGENT.md). Read AGENT.md before writing copy or fetching anything.
- Fetches from `*.vermont.gov` only via `npm run vt:fetch -- <url> --out <dir>`.
- Branch from `origin/main`; commit per task; do not push; before any push to an existing PR run `gh pr view N --json state`.
- No change to tax or budget math. Combiner density code already reads both population series: leave it alone.
- "Done" = `cd site && npm run build && npm run check`, root `npm run typecheck`, `npx vitest run` all run and reported, with anything not run named. Run `npm install` first (worktree has no `node_modules`) and `npm run build:data` before site tests (`site/src/generated` is not in git).

## Refinements of the spec (found while planning)

- **Small-and-sparse cause is confirmed:** `derived/school-municipality/vt-school-municipality.yaml` was made with Census geocoder vintage `Census2020_Census2020`, where Essex Junction does not exist. All 8 schools in the two Essex towns (Albert D. Lawton, Essex Elementary, Essex High, Essex Middle, Founders Memorial, Hiawatha, Summit Street, Thomas Fleming) come out as `town/essex-town`. Task 5 re-runs it; which of the 8 move is whatever the new vintage says (do not hand-assign).
- **Only Essex Town needs the "not comparable" note.** By script over `warehouse/census/vt-town-land-and-population.yaml` (256 towns): Essex Junction is the only town with no 2020 count and none lacks a 2025 estimate. Towns where 2025 differs from 2020 by over 15%: Essex Town (22,094 to 11,346), Newport Town (1,526 to 2,583), and three tiny places (Glastenbury 9 to 7, Ferdinand 16 to 19, Somerset 6 to 4). Newport Town is a different, unexplained jump: do **not** put the Essex note on it; tell the owner (Task 6).
- The 2020 line is shown only when every town in the total has a 2020 count and none carries a note.

## Review Focus

- Essex Junction (no 2020 count): headline shows 10,921; no 2020 line; note shown; no "not published".
- A district/union/grouping that contains Essex Town: 2025 total shown; 2020 line hidden (its 2020 total double counts the old village).
- A town with no 2025 estimate (none today): blank with a plain reason, not a bare "not published". Pinned with a fixture.
- State and county "avg per town" comparators use the 2025 series, so Essex Town is not compared with a 2020 average.
- Last explanation has no dangling "Up next".

---

### Task 1: People series in `journey.ts`

**Files:**
- Modify: `site/src/lib/journey.ts` (`CombinerJson` ~line 150, `peopleOf` line 244, `peopleTotal` 255, shares ~411, `TownPage`/`GroupPage`, comparator comment line 69)
- Test: `site/src/lib/journey.test.ts` (fixtures lines 25–64, 254–302), `site/src/lib/journey.real.test.ts`

**Interfaces:**
- Produces: `CombinerJson.towns[x].population_2025: number | null`; `TownPage.people2020: Figure<number>` and `TownPage.peopleNote: string | null`; `GroupPage.people2020: Figure<number>`; `export const SPLIT_TOWN_NOTES: Record<string, string>` mapping town slug to note text.
- `TownPage.people` and `GroupPage.people` now mean the 2025 estimate.

- [ ] **Step 1: Failing tests** in `journey.test.ts`: add `population_2025` to every fixture town (values differ from 2020, e.g. `town/shared-a` 100 to 110). Tests: `people is the 2025 estimate`; `people2020 is blank for a town with no 2020 count and people is still a value`; `a town with no 2025 estimate gets a blank people with reason "The Census has no July 2025 estimate for this place."`; `state and county people comparators average 2025 values`; `group people2020 is blank when any member has no 2020 count or has a note`; `SPLIT_TOWN_NOTES has town/essex-town and town/essex-junction`.
- [ ] **Step 2:** `cd site && npx vitest run src/lib/journey.test.ts` fails.
- [ ] **Step 3: Implement.** `peopleOf` reads `population_2025`; add `people2020Of` reading `population_2020`. `SPLIT_TOWN_NOTES` values (5th grade, final wording to the builder): Essex Junction became its own city in 2022; the 2020 count for Essex Town included it. Per-town note is set when the slug is in the map. Group `people2020` is a value only if all members have a 2020 count and no member is in the map.
- [ ] **Step 4:** Update the comment on `Comparators.people` to "July 2025". In `journey.real.test.ts` add `Essex Junction people is 10921 and Essex Town is 11346` read from the real generated data.
- [ ] **Step 5:** `npm run build:data` then `npx vitest run src/lib` passes. Commit `feat: town pages use the Census 2025 estimate for people`.

### Task 2: Render the second line, note and labels

**Files:**
- Modify: `site/src/components/JourneyStats.astro` (props ~line 27; people article ~line 145; `blankTag`), `site/src/pages/my/[year]/town/[slug].astro:141`, `union/[slug].astro:72`, `district/[slug].astro:73`, `grouping/[number].astro:85`
- Test: `site/src/lib/journey-scale.test.ts` or a new `site/src/components/journey-stats.test.ts` if the repo renders components in tests (check how `rate-copy.test.ts` reads pages; page-as-text tests are the pattern)

**Interfaces:** Consumes Task 1's `people2020`, `peopleNote`. `JourneyStats` gains optional props `people2020?: Figure<number>`, `peopleNote?: string | null`.

- [ ] **Step 1: Failing tests** (page-text style): town page source passes `peopleLabel="People (Census estimate, July 2025)"`; group pages pass `"People, combined (Census estimate, July 2025)"`; no page source still contains `(2020 Census)` as a people label.
- [ ] **Step 2:** Run, fail.
- [ ] **Step 3: Implement.** Under the figure render, when `people2020.kind === 'value'`, `<p class="journey-stat-compare">` "2020 Census count: N". When `peopleNote`, a `<p class="journey-stat-help">` with the note. Pass the props on all four pages. Reword the `missing_input` blank tag only for the people article if "not published" shows; keep other figures' tags unchanged.
- [ ] **Step 4:** Also change the town-page card titles "Census share of ..." (town page lines 95–107) to "Share of people in ...", since they now carry the 2025 estimate; the card renders both donuts when both exist.
- [ ] **Step 5:** Tests pass; `cd site && npm run build`; open built `dist/my/2026/town/essex-junction/index.html` and `.../essex-town/` and confirm by grep: 10,921 / 11,346, the note, no "not published". Commit.

### Task 3: Hero copy

**Files:** Modify `site/src/pages/index.astro:29-30`. Test: add to an existing page-text test (e.g. `site/src/lib/seo.test.ts` pattern) `home hero does not say "You do not need to know anything first"`.

- [ ] Failing test, then replace the sentence so the hero reads "Not sure how Vermont pays for schools, or what a tax rate is? These short pieces explain it one step at a time." Run test; commit.

### Task 4: "Up next" on explanations

**Files:**
- Modify: `site/src/lib/explanations.ts`; `site/src/pages/explanations/[slug].astro`
- Create: `site/src/components/ExplanationNext.astro` (copy `JourneyNext.astro`'s look through the same CSS classes; do not duplicate its style block: extract it only if trivial, else import-free copy is acceptable and noted)
- Test: `site/src/lib/explanations.test.ts` (create or extend)

**Interfaces:** Produces `export function nextExplanation<T extends { id: string; data: { order: number; pubDate: Date } }>(entries: T[], id: string): T | null` using `sortExplanations`; null for the last. Consumes: `getCollection('explanations')` (5 entries: vt-1 to vt-5).

- [ ] **Step 1: Failing tests:** `nextExplanation` returns vt-2 after vt-1; returns null after the last; returns null for an unknown id; honours `order` over `pubDate`.
- [ ] **Step 2–3:** Implement helper and component (eyebrow "Up next", title, subtitle). For the last article, render a card to `${base}/my/` ("Find your town") instead.
- [ ] **Step 4:** Build; confirm each `dist/explanations/vt-N-*/index.html` links to the next and the last links to `/my/`. Commit.

### Task 5: Essex Junction schools on the small-and-sparse page

**Files:** `tools/src/cli/` school-municipality command (`npm run school:municipality`; find its source with `grep -rn school:municipality package.json`); `derived/school-municipality/*`; `tools/src/small-sparse/build.ts:228-267`; test: its existing tests plus a new assertion.

- [ ] **Step 1:** Read the command and the Census geocoder's available vintages (`geocoding.geo.census.gov`, not a vermont.gov host). Pick the benchmark/vintage whose County Subdivisions layer has "Essex Junction city" (try `Current_Current`; confirm the answer for one Junction coordinate, e.g. 44.49748478, -73.10859083, before a full run).
- [ ] **Step 2:** Failing test: `school/essex-high-school` and the other seven resolve per the new run; at minimum, after the run at least one of the 8 is `town/essex-junction`, and the geoid join to `warehouse/census/vt-town-land-and-population.yaml` finds every municipality.
- [ ] **Step 3:** Re-run the command; keep provenance (vintage, run id) updated by the tool. If the run changes any school outside the two Essex towns, list them in the commit message and stop for the owner.
- [ ] **Step 4:** `npm run build:data`, `npx vitest run` (small-sparse and combiner tests may re-pin: Essex Westford SU density and the "whole-town figures" list in `docs/follow-ups.md:389` are known readers; re-pin only values that truly move, and report each). Build and check `dist/small-sparse/index.html` shows Essex Junction for the moved schools. Commit.
- [ ] **Fallback:** if the geocoder has no vintage that includes the city, add an explicit, tested override list (school slug to `town/essex-junction`) in the build, sourced to the City's own school-location facts, and say so on the page. Ask the owner before taking this path.

### Task 6: Whole-branch checks and notes

- [ ] Run `npm run typecheck`, `npx vitest run`, `cd site && npm run build && npm run check`. Report exact results and anything not run.
- [ ] Add one line to `docs/follow-ups.md`: Newport Town 2020 count 1,526 vs 2025 estimate 2,583 is unexplained; check against the Census files before showing any note.
- [ ] Start the built site (`python3 -m http.server 4100 --bind 0.0.0.0` in `site/dist`) and give the owner the preview URL for the two Essex pages.
- [ ] End the report with branches that have unpushed commits.

## Self-review: spec coverage

| Spec line | Task |
|---|---|
| Main people figure is 2025 estimate, labeled | 1, 2 |
| 2020 as small second line | 2 |
| Note on Essex pages | 1 (`SPLIT_TOWN_NOTES`), 2 |
| Plain reason where no figure | 1 (fixture test), 2 |
| Comparators, percentile, share cards use same series | 1, 2 step 4 |
| District/union/grouping use 2025, 2020 only if all members have it | 1, 2 |
| Hero sentence removed | 3 |
| Up next on every explanation, last points to Find your town | 4 |
| Essex Junction schools not under Essex Town | 5 |
| Other towns needing the note, from data | Refinements (computed); Newport Town to owner, Task 6 |
