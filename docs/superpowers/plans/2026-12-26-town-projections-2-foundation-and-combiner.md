# Town Projections, Phase 2: Foundation Page and Combiner. Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** On `/model/foundation/` and `/combiner/`, a reader can run FY2030 to FY2034 on projected student counts instead of today's, and see how sure we are.

**Architecture:** The build turns town growth into projected students per district. The page adds up the picked districts and gets one factor per year. The foundation engine takes that factor as an optional input. With no factor it builds exactly the nodes it builds today.

**Tech Stack:** TypeScript, vitest, Astro 7.

**Spec:** `docs/superpowers/specs/2026-12-26-town-enrollment-projections-design.md`

**Gate:** do not start until phase 1 has merged and its checks pass. Then re-read the merged `derived/town-projections/` file and `tools/src/projection/`; this plan names them by phase 1's Interfaces. **Branch:** `feat/town-projections-pages` from `origin/main`.

## Global Constraints

- "Today's counts" is the default. Old links decode to the identical state and every existing engine pin stays green, unedited.
- Projected counts feed the foundation card only. Today's rate, the Result step and the AIR card never read them.
- `/model/` (which shares `ModelWizardPage.astro` and `FoundationCard.astro`) builds byte-identical apart from hashes and timestamps.
- Public words: 5th-grade reading level, no "savings", always "our projection" or "our estimate", never the State's.
- A pool under 100 students today shows a range and no single number.
- The projection is never `verified` and never a parameter.

## Refinements of the spec

- **One factor scales every student count.** Total, prekindergarten, poverty and English learners all hold their share of today's students, so weighted students scale by the same factor. The engine takes one ratio per year.
- **The switch works for budget years 2025, 2026 and 2027 only,** and only with a district loaded. The factor is projected students divided by AOE's published count for the year loaded. Otherwise the switch is off and says why.
- **"At least" and "at most" come off while projections are on.** A projected count can miss either way, so the bounds no longer hold.
- **The budget stays the same** in today's dollars while students change. The page must say so, because it raises spending per student.

## Review Focus

1. A reader edits a student box after loading a district: the factor still applies to the edited count, and the line says "our projected change", not an AOE figure.
2. The year switches to one with no base count while projections are on: the page returns to today's counts and says why.
3. One picked district has no projection: the switch is off and names that district. It never treats it as no change.
4. A pool that crosses 100 students: the size class and the "range only" rule use today's count.
5. A link with projections on, opened as a report: report, CSV and page show the same numbers.

## File Structure

- Create `tools/src/projection/site-data.ts` (+ test); modify `tools/src/cli/build-data.ts` to write `site/src/generated/town-projections.json`.
- Modify `model/src/foundation-payment.ts`; create `model/src/foundation-projection.test.ts`.
- Create `site/src/scripts/student-projection.ts` (+ test): pooling, range, words. No DOM.
- Modify `foundation-card.ts`, `foundation-card-view.ts`, `FoundationCard.astro`, `ModelWizardPage.astro`, `CombinerWizardPage.astro`.
- Modify `combiner-foundation.ts`, `combiner-tool.ts`, `combiner-share.ts`, `report/combiner-rebuild.ts`, `report/combiner-report.ts`.
- Modify `model-compute.ts`, `model-tool.ts`, `share-link.ts`, `report/foundation-rebuild.ts`, `report/foundation-report.ts`, and both report pages.
- Create `site/src/pages/model/foundation/projections/index.astro`.

---

### Task 1: Projected students by district

**Interfaces — Produces:**
```ts
export interface TownProjectionsData {
  start: { fiscal_year: number; status: string }; years: number[];
  districts: Record<string, { base: Record<'2025' | '2026' | '2027', number | null>;   // AOE's published long-term count
                              students: Record<string, { mid: number; low: number; high: number }> }>;
  ranges: { below: number | null; by_years_ahead: number[] }[];
}
export function buildTownProjectionsData(inputs: { projections: unknown; fy2025: unknown; fy2026: unknown; fy2027: unknown }): TownProjectionsData;
```

- [ ] **Step 1: Failing tests.** For each FY2026 district, `students[y].mid` is the sum over its town rows of `lt_adm × growth[y].mid`; `low` and `high` use the birth cases. A synthetic district with rows of 100 and 50 students and growth 0.9 and 1.1 gives 145. A district with any row in `not_projected` is left out of `districts`, unless that row has 0 students. On real files: every district in `combiner.json`'s `districts` is present or listed in the test by name with its reason.
- [ ] **Step 2:** They fail. **Step 3:** Implement. Bases: FY2025 `lt_adm`, FY2026 sum of row `lt_adm`, FY2027 `two_year_adm`.
- [ ] **Step 4:** `npm run build:data` writes the file; every other generated file is unchanged apart from timestamps.
- [ ] **Step 5:** Commit `feat(data): projected students by district for the site`.

### Task 2: A yearly factor in the engine

**Files:** `model/src/foundation-payment.ts`, `model/src/foundation-projection.test.ts`.

**Interfaces — Produces:**
```ts
// FoundationInputs gains:
/** Projected students over today's, by year. Left out: every year uses today's counts and the tree is unchanged. */
studentFactor?: Readonly<Record<FoundationYear, CalcNode>>;
// FoundationYearResult gains:
longTermMembership: CalcNode; weightedMembership: CalcNode; formulaPayment: CalcNode;
```

- [ ] **Step 1: Failing tests** on the snapshot test's example inputs (1,000 students, 1,177 weighted, FY2025 spending 12,000,000), with factors 2030: 0.95, 2031: 0.94, 2032: 0.93, 2033: 0.92, 2034: 0.90:

```ts
expect(r.years[2030].formulaPayment.value).toBeCloseTo(12_299_650, 2);
expect(r.gap.value).toBeCloseTo(900_350, 2);                       // FY2030's payment, Act 170 Sec. 80
expect(r.years[2030].payment.value).toBeCloseTo(13_019_930, 2);
expect(r.years[2031].payment.value).toBeCloseTo(12_710_390, 2);    // its own payment, FY2030's gap
expect(r.years[2034].payment.value).toBeCloseTo(11_652_300, 2);
expect(r.years[2034].cap.value).toBeCloseTo(990_000, 2);
expect(r.years[2034].longTermMembership.value).toBeCloseTo(900, 9);
```
Also: extra spending per student divides by that year's students; a factor node built with `estimate` gives status `estimated`, not `unverified`; with no factor, `foundation-snapshot.test.ts` passes unedited, node count included.

- [ ] **Step 2:** They fail.
- [ ] **Step 3: Implement.** Without `studentFactor`, reuse today's shared nodes for every year. With it, each year gets product nodes for students, weighted students and formula payment. `gap` reads FY2030's formula payment. Top-level `weightedMembership` and `formulaPayment` stay FY2034's. New tags `compare.projected_students`, `compare.projected_weighted`; grep for tests that list every tag key or strip label and extend them.
- [ ] **Step 4:** `npx vitest run model site/src/scripts` passes. **Step 5:** Commit `feat(model): foundation years can use projected students`.

### Task 3: Pooling, range and words

**Interfaces — Produces** `site/src/scripts/student-projection.ts`:
```ts
export type ProjectionOffer =
  | { ok: true; factor: Record<FoundationYear, number>; low: Record<FoundationYear, number>; high: Record<FoundationYear, number> }
  | { ok: false; reason: string };
export function offerProjection(data: TownProjectionsData | null, districts: readonly string[], budgetYear: number | null, labelOf: (slug: string) => string): ProjectionOffer;
export function studentsLine(offer: Extract<ProjectionOffer, { ok: true }>, year: FoundationYear, todayStudents: number): { main: string; range: string };
```

- [ ] **Step 1: Failing tests.** Two districts (base 1,000 and 500; 2034 students 900 and 480) give factor 0.92. Range: `low = lowBirths/base × (1 - p)`, `high = highBirths/base × (1 + p)`, where `p` is the cell for the pool's **base** size and `year - start.fiscal_year` years ahead (2034 → 6). Words, exact:

```ts
// 100 students or more today
main:  'Students in 2034: about 1,380 (1,500 today)'
range: 'Likely between 1,250 and 1,510. In past tests, about 4 out of 5 landed in a range this wide.'
// under 100 today
main:  'Students in 2034: likely between 52 and 98 (75 today)'
range: 'This is too few students for one number. Small groups are hard to project.'
```
Counts of 100 or more round to the nearest 10, smaller ones to 1. Refusals: no district loaded → `'Load a district first to use our projection.'`; a year with no base → `'Our projection works with budget years 2025 to 2027.'`; a district with none → `'We have no projection for {name}.'`

- [ ] **Step 2:** They fail. **Step 3:** Implement. **Step 4:** Pass. **Step 5:** Commit `feat(site): pool district projections`.

### Task 4: The card

**Interfaces — Produces:** `CardOptions.projection?: { main: string; range: string }`; a `student-source` slot in `FoundationCard.astro` before the year slider (empty by default); a `StudentSource.astro` component with radios `name="student-source"`, values `today` and `projected`, and prop `idPrefix`.

- [ ] **Step 1: Failing tests.** With `projection` set: payment, extra-spending and limit lines have `direction: null`, labels without "at least" or "at most", and the note `'This uses our projection, so the real number could be higher or lower.'`; the budget note reads `'We assume your budget stays the same in those dollars, even as the number of students changes.'`; the model carries both student lines. Without it, every existing card test passes unedited.
- [ ] **Step 2:** They fail. **Step 3:** Implement. The fixed paragraph "The 2030 and 2034 payments are at least this much…" gets a data attribute and is hidden while projections are on. The combiner's label set gets its own versions of the new strings ("the combined district's budget").
- [ ] **Step 4:** `/model/` output is unchanged (parity script). **Step 5:** Commit `feat(site): foundation card can show projected students`.

### Task 5: Combiner

- [ ] **Step 1: Failing tests.** `CombinerShareState.projected?: true` encodes as `proj=1` after `lower`, is absent when off, and opens the link at the new-formula step's rules like the other compare fields. `foundationForTowns(result, { boxes, series, studentFactor })` passes the factor to every build. A rebuilt report from a `proj=1` link has the same payment, limit and rates as the page's own build for a two-district pool, in all five years. CSV gains rows for projected students, low and high, only when on.
- [ ] **Step 2:** They fail.
- [ ] **Step 3: Wire it.** The switch redraws through `buildStep9`. Changing the picked districts re-runs `offerProjection`; if it refuses, select `today`, disable `projected`, and show the reason in a `role="status"` line. `/combiner/report/` loads the new JSON.
- [ ] **Step 4:** Tests pass, old-link tests unedited. **Step 5:** Commit `feat(combiner): run the new formula on projected students`.

### Task 6: Foundation page

- [ ] **Step 1: Failing tests.** Share field `student-source` ↔ `proj` (`1` only when on). `computeModel` takes `studentFactor` in its options and changes only `compare`: every other root is identical with and without it. The report rebuild matches the page for one loaded district, for budget years 2026 and 2027.
- [ ] **Step 2:** They fail.
- [ ] **Step 3: Wire it.** The component goes in only when `page="foundation_best_guess"`. Loading, clearing or changing the district, the budget year or example mode re-runs `offerProjection`, with the same fallback as Task 5.
- [ ] **Step 4:** Tests pass. **Step 5:** Commit `feat(foundation): run the new formula on projected students`.

### Task 7: How we worked this out

- [ ] **Step 1:** Create `/model/foundation/projections/`, linked from both switches as "How we worked this out". Sections: what it is; where the counts come from (births, State counts); the steps; how far off it was before (tables built from the derived file, never typed); what it leaves out (new homes, school closings, school choice, single schools); that the starting counts are preliminary; that the State is choosing its own model.
- [ ] **Step 2:** A built-page test: every number in a table equals the derived file; the words "preliminary" and "our" appear; the page is in the sitemap and passes `npm run a11y`.
- [ ] **Step 3:** Humanizer pass on all new copy in Tasks 3 to 7. **Step 4:** Commit `feat(site): explain the student projections`.

### Task 8: Whole-branch checks

- [ ] **Step 1:** `npm run validate`, `npm run typecheck`, `npx vitest run`, `npm run build:data`, `cd site && npm run build && npm run check`. Record counts against the baseline.
- [ ] **Step 2:** Parity against a build of `origin/main`: only `/combiner/`, `/model/foundation/`, their reports, the new page, the sitemap and `/changelog/` differ.
- [ ] **Step 3:** Browser walk at desktop and 390 px: each page with projections off, on, then with a refusal; print view; a copied link reopened; one pool under 100 students.
- [ ] **Step 4:** Update `docs/aoe-rfp-gap-analysis.md` if PR #148 has merged; otherwise note it for that PR. Do not push until the owner says so.
