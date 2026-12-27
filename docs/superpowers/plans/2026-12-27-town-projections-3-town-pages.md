# Town Projections, Phase 3: Town Pages. Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans. Native build, then one independent whole-branch review (owner's choice for phase 1, kept).

**Goal:** Each `/my/` town page says how many public school students may live there through FY2034, with a likely range.

**Architecture:** `build-data` writes a second small file, projected students by town, from the committed projection. A pure function turns one town's entry into words and rows; an Astro component prints them at build time. No script runs in the reader's browser.

**Tech Stack:** TypeScript, Astro, vitest.

**Spec:** `docs/superpowers/specs/2026-12-26-town-enrollment-projections-design.md`, phase 3. Branch: `feat/town-projections-town-pages`, from `origin/main` at `c38f668`.

## Global Constraints

- Public words at a 5th-grade level; "our" projection, never the State's.
- A town under 100 students gets a range and no single number.
- Never reveal or tighten a count AOE withheld.
- Today's figures on the page do not change.

## Refinements of the spec

- **On the FY2026 and FY2027 pages only.** A projection from FY2026 makes no sense on a FY2020 page.
- **Hidden counts.** 78 FY2026 pages (81 for FY2027) show a range such as "3 to 30" because AOE withheld part of the count. AOE's calculator prints a two-year average for the same towns. The projection rests on that published figure, but those pages do not print it as "today". **Corrected after review:** today's number is FY2026's, the average of the counts on the FY2025 and FY2026 pages. It is printed only when both of those and the page's own count are exact. Checking the page's own year alone let 10 FY2027 pages print a figure the FY2026 page hides.
- **Counts shown only as a range with two ends: no projection** (owner decision, 2026-12-27). The FY2029 range would narrow the State's (Norton's "4 to 40" became "8 to 9"). It applies when any of a town's FY2025 to FY2027 pages shows such a range, because the starting figure bears on all three: 24 towns, the same on both pages. That leaves 229 pages a year with a projection.
- **Under 11 students: no projection** (Brunswick, Buels Gore, Ferdinand, Granby, Somerset, Victory). Eleven is the State's own line for hiding a count.
- **Places projected together** (Essex Town and Essex Junction; Barton and Orleans; Bennington and North Bennington; Newbury and Wells River) say so, since they share one rate of change.
- **The size class is the town's own FY2026 count**, so a one-town district reads the same here as on the Foundation page.
- `/town/<slug>/` pages are left alone; they link to the `/my/` page.

## Review Focus

1. A town whose count is hidden on the page: no "today" number anywhere in the block.
2. A town just over 100 students that falls below it: one number still shows, by today's size.
3. A projected number that rounds to today's: "about the same", not "down".
4. A town with no count, and one under 11: a plain reason, not an empty table.
5. A one-town district: this page and the Foundation page give the same numbers.

### Task 1: Projected students by town

**Files:** `tools/src/projection/town-data.ts`, `town-data.test.ts`; `tools/src/cli/build-data.ts`.

**Produces:** `site/src/generated/town-outlook.json`: `{ from_year, years, too_few_below, towns: { 'town/x': { students, with, by_year: { '2029': { mid, low, high } } } } }`. `low` and `high` are the births case times the past miss for the town's size.

- [x] Failing tests: every projected town with 11 or more students and no other; town figures in a unit add up to the unit's; low < mid < high; Stowe FY2034 equals the district file's figure. Implement. Commit.

### Task 2: The words and the block

**Files:** `site/src/lib/town-outlook.ts`, `town-outlook.test.ts`; `site/src/components/TownOutlook.astro`; `site/src/pages/my/[year]/town/[slug].astro`; `site/src/pages/model/foundation/projections.astro` (a link to find your town); `scripts/a11y-check.mjs`.

**Produces:** `townOutlook(data, slug, name, countShown): TownOutlook`, either `{ kind: 'none', reason }` or `{ kind: 'projected', lead, notes, rows }`.

- [x] Failing tests for each Review Focus line, on real data, and on every built page. Implement. Commit.

### Task 3: Checks

- [x] Full checks; pages compared with `main` (only `/my/2026/town/*`, `/my/2027/town/*` and the explainer may differ); browser walk at 1280 and 390 px; independent review; follow-ups.
