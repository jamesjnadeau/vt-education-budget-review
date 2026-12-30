# Download Excel (Phase 1: `/model/` and `/model/foundation/`) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A "Download Excel" button on the Result and New formula steps saves a workbook with one sheet per step and live formulas that match the site when a number is changed.

**Architecture:** Pure code builds a workbook description (sheets, rows, cells, formulas with named references) from the same `ModelComputed` and boxes the page used. A resolver turns names into cell addresses, and a thin writer makes the `.xlsx`. Tests run the formulas in a formula engine and compare every cell with `computeModel` on the same boxes.

**Tech Stack:** TypeScript, Astro 7, vitest (node, no DOM), `write-excel-file` 4.1.24, and for tests `fast-formula-parser` 1.0.19 and `fflate` 0.8.4 (all MIT).

**Spec:** `docs/superpowers/specs/2026-12-29-excel-export-design.md` (approved 2026-12-29). Read it first.

**Not in this plan:** the combiner (spec Phase 2). Its plan is written after `2026-12-29-combiner-multiple-small-schools.md` is built and merged, because that changes its boxes.

## Refinements of the spec

These win where the two differ.

1. **The what-if link is plain text in a cell, not a clickable link.** Excel allows 255 characters of text inside a formula, share links run longer, and the library has no other link support.
2. **The test engine needs more help than the spec lists:** also `ROUND`, `ROUNDUP` (it gives 13,200,001 for `ROUNDUP(ROUND(12000000*1.1,6),0)`), `COUNT` and `COUNTA`. Task 3 has the full list.
3. **Round up to a dollar** is `ROUNDUP(ROUND(x,6),0)`. It matched the engine's `roundUpDollars` on all of about 199,000 amounts tried.
4. **The student-loss floor is off in every year the page can load** (2025 to 2028). Its rows are built and tested on a changed copy of the rules only. `prior-year-membership` is not in `SHARE_FIELDS`, so a test must fail if a loadable year ever turns the floor on (Task 5).
5. **A formula uses only cells on its own sheet.** A number from another sheet comes in through one "from sheet N" row.

## Global Constraints

- Branch `feat/excel-export`, cut from `docs/excel-export-design` so the spec and plan travel with the code. Commit per task; never push or open a PR until the owner says so.
- `AGENT.md` rules apply. Public words at about a 5th-grade level. No "savings", ranking or "better/worse" words.
- No engine value, label, explanation, tag or status changes. `math-baseline.test.ts` and the goldens pass unedited.
- `/combiner/`, both report pages and every CSV stay the same, except content-hash names of shared chunks. No new rule in `wizard.css` (`combiner.css` imports it).
- No internal ids (`ud/…`, `town/…`, `su/…`) in any cell except inside the what-if link.
- Text a reader typed is always a text cell, never a formula. Law numbers are always cells with a citation, never typed inside a formula.
- The workbook code and the library load on click. Import the library only from `write-excel-file/universal-single-thread` (no web worker).
- Analytics: `results_exported` with `format: 'xlsx'`, sent only after a file is made. Never a number, name or link.
- Exact button words: `Download Excel`. Exact sheet note: `#N/A means a yellow cell still needs a number.`
- "Done" = `npm run typecheck`, `npm run build:data`, `npx vitest run`, `npm run build:site`, `npm run check --workspace site`, then `npx vitest run site/` again with `site/dist` built. Report what each returned and what was not run.

## Review Focus

1. **A blank required yellow cell on one sheet, read on another.** A plain link turns it into 0. Every final number must be `#N/A` (Task 9).
2. **Typing 0 where an FY2026 load left a blank, or clearing a loaded 0.** Both count as a change and switch that part (Task 8).
3. **A school added in Excel in row 7 of a workbook downloaded with none.** It must earn its weight (Task 5).
4. **A school named `=1+1` or `@SUM(A1)`.** It must arrive as text (Task 2).
5. **Two clicks in a row, or a failed library load.** One file per finished click, and a plain message on failure, never a dead button (Task 10).

## File Structure

All new code is in `site/src/scripts/workbook/`:

| File | Responsibility |
|---|---|
| `types.ts` | `Cell`, `Sheet`, `Workbook`, `WorkbookInput` |
| `refs.ts` | Turns `{id}` in formulas into cell addresses |
| `write-xlsx.ts` | `Workbook` to an `.xlsx` Blob; the only file that imports the library |
| `nodes.ts` | Names every engine node of a run, so cells and tests can find it |
| `cells.ts` | Shared cell makers: entry, law, carry, result, changed-check |
| `sheets-students.ts`, `sheet-sparse.ts`, `sheets-tax.ts`, `sheet-compare.ts`, `sheet-start.ts` | One layout each |
| `build.ts` | `buildModelWorkbook`: picks and orders the sheets |
| `finished.ts` | Whether a step is finished, and the line that says what is missing |
| `evaluate.test-support.ts`, `starts.test-support.ts` | Test only: formula engine, and starting what-ifs |

Also: `site/src/scripts/report/excel-actions.ts` (the click), `site/src/styles/model-excel.css`, and small edits to `membership.ts`, `model-tool.ts`, `formula.ts`, `export-dom.ts`, `track.ts`, `ModelWizardPage.astro`, `docs/analytics.md`.

---

### Task 1: Setup, baseline, and the law's cutoffs as constants

**Files:** Modify `model/src/membership.ts` (`sparsityBand`, `smallSchoolTier`), `site/package.json`, `package-lock.json`. Test: `model/src/membership-cutoffs.test.ts`.

**Interfaces:** Produces, from `@vt-budget/model`:
```ts
export const SPARSITY_DENSITY_CUTOFFS = [36, 55, 100] as const;
export const SMALL_SCHOOL_ENROLLMENT_CUTOFFS = [100, 250] as const;
```

- [ ] **Step 1:** Make the worktree and run `npm ci --no-audit --no-fund`, then `npm run build:data`, `npm run typecheck`, `npx vitest run`. Write down the counts. Build the site and copy `site/dist` aside as the parity base.
- [ ] **Step 2: Test** that pins today's behaviour, run on untouched code first (the band assertions pass, the constant imports fail):
```ts
expect([35.9, 36, 54.9, 55, 99.9, 100].map(sparsityBand)).toEqual([
  'weights.sparsity.density_under_36', 'weights.sparsity.density_36_to_55', 'weights.sparsity.density_36_to_55',
  'weights.sparsity.density_55_to_100', 'weights.sparsity.density_55_to_100', null]);
expect([99.9, 100, 249.9, 250].map(smallSchoolTier)).toEqual([
  'weights.small_school.enrollment_under_100', 'weights.small_school.enrollment_100_to_250',
  'weights.small_school.enrollment_100_to_250', null]);
expect(SPARSITY_DENSITY_CUTOFFS).toEqual([36, 55, 100]);
expect(SMALL_SCHOOL_ENROLLMENT_CUTOFFS).toEqual([100, 250]);
```
- [ ] **Step 3:** Add the constants and make both functions read them. Run `npx vitest run model`: all pass.
- [ ] **Step 4:** Add to `site/package.json`: dependency `write-excel-file` `4.1.24`; devDependencies `fast-formula-parser` `1.0.19` and `fflate` `0.8.4` (exact versions). Run `npm install`, then check that `npm ci` works and `npm audit --omit=dev` adds nothing.
- [ ] **Step 5:** Commit.

### Task 2: Workbook description, references and writer

**Files:** Create `types.ts`, `refs.ts`, `write-xlsx.ts`; tests `refs.test.ts`, `write-xlsx.test.ts`.

**Interfaces:** Produces:
```ts
export type CellStyle = 'title' | 'heading' | 'column_head' | 'label' | 'entry' | 'law' | 'data' | 'result' | 'note' | 'warning';
export type CellFormat = 'text' | 'students' | 'dollars' | 'rate' | 'ratio' | 'weight' | 'plain';
export interface Cell {
  readonly style: CellStyle;
  readonly format?: CellFormat;          // default 'text'
  readonly id?: string;                  // unique in the workbook; what `{id}` in a formula names
  readonly value?: string | number | null; // an entry's or law number's value, or a formula's stored value
  readonly formula?: string;             // no leading "="; `{id}` references
  readonly nodes?: readonly string[];    // names from nodeIndex (Task 3) this cell stands for
}
export type Row = readonly (Cell | null)[];
export interface Sheet { readonly name: string; readonly widths: readonly number[]; readonly rows: readonly Row[] }
export interface Workbook { readonly sheets: readonly Sheet[] }
export function resolveRefs(draft: Workbook): Workbook;                 // refs.ts
export function addressOf(book: Workbook, id: string): { sheet: string; row: number; col: number }; // 1-based
export function toXlsx(book: Workbook): Promise<Blob>;                  // write-xlsx.ts, takes a RESOLVED workbook
```

- [ ] **Step 1: Tests for `resolveRefs`:** a same-sheet `{a}` becomes `B4`; another sheet's becomes `'4 Sparse areas'!B14`; `SUM({a}:{b})` becomes `SUM(B4:B9)`; an unknown id, a repeated id, a range over two sheets, and a sheet name over 31 characters each throw, naming the id or sheet.
- [ ] **Step 2: Tests for `toXlsx`:** unzip with `fflate`'s `unzipSync` and read the sheet XML:
  - a formula cell with `value: 6` has `<f>…</f><v>6</v>`; with no `value` it has `<f>` and no `<v>`; a text formula has `t="str"`;
  - an entry with `value: null` has its yellow style and no `<v>` (so `ISBLANK` is true in Excel);
  - school names `=1+1`, `@SUM(A1)`, `-5`, `+1` are shared strings with no `<f>`;
  - a name with `&`, `<` and `'` reads back the same through `read-excel-file/node`;
  - sheet names and order match.
- [ ] **Step 3:** FAIL. **Step 4:** Implement. Yellow entry fill `#fff2b3`; bold titles and headings; notes wrap. **Step 5:** PASS; commit.

### Task 3: Node names, the test engine, and the starting what-ifs

**Files:** Create `nodes.ts`, `evaluate.test-support.ts`, `starts.test-support.ts`; tests `nodes.test.ts`, `evaluate.test.ts`.

**Interfaces:** Produces:
```ts
// nodes.ts
export function nodeIndex(computed: ModelComputed): Map<string, CalcNode>;
export function isWorkedOut(ctx: EngineContext, node: CalcNode): boolean; // op not input/parameter, and hint not 'rule_check'
export function lawNode(parameters: ParameterSet, key: string, unit: Unit): CalcNode | null; // null when the set lacks the key
// types.ts
export interface WorkbookInput {
  readonly page: PageId;
  readonly mode: Mode;
  readonly computed: ModelComputed;
  readonly scenario: Scenario;                              // box texts by DOM id
  readonly estimates: ReadonlyMap<string, InputEstimate>;
  readonly filled: ReadonlySet<string>;
  readonly stateLoad: StateLoad | null;                     // only when in effect
  readonly districtName: string | null;
  readonly yearStatus: string;
  readonly link: string;
  readonly madeOn: string;                                  // YYYY-MM-DD
  readonly includeCompare: boolean;
}
// evaluate.test-support.ts
export type Evaluated = number | string | boolean | null;   // errors are strings such as '#N/A'
export function evaluate(book: Workbook, changes?: Readonly<Record<string, string | number | null>>): (id: string) => Evaluated;
// starts.test-support.ts
export interface Start { readonly name: string; readonly input: WorkbookInput; rerun(changes: Record<string, string>): ModelComputed }
export function starts(): Start[];
```

**Node names.** Walk `result.roots`, plus `result.compare.rootsFor(year)` for each of `FOUNDATION_YEARS`.
- Ordinary node: its tag key, `spend.per_pupil`.
- `compare.*` node: `compare.payment@2031`, one name per year whose roots reach it.
- Small school enrollment and weight: `sparse.small_school.weight#3`, with the row read from the enrollment's slot. The placeholder the engine makes when people per square mile is blank keeps the plain key.
- Law numbers have no tag and get no name. `lawNode` calls `parameterNode` on a fresh `createContext(parameters)`, so estimated numbers (FY2028's yield and statewide adjustment) give their central value.

**Test engine.** Load `fast-formula-parser` with `createRequire`. Work cells out in dependency order, one parser call at a time: a call made inside another corrupts it. Supply these functions: `MAX`, `MIN`, `SUM`, `AVERAGE`, `COUNT`, `COUNTA` (skip blanks; the first four return the first error they meet, the counts do not), `TRIM` (blank gives `""`), and `ROUND`, `ROUNDUP` (`Math.round(x * 10**n) / 10**n`, and away from zero). A working example of the trap and the overrides: `/workspace/scratch/wt-excel-recon/site/src/scripts/wizard/zz-schooltable.test.ts`, if it still exists.

- [ ] **Step 1: Tests for `evaluate`** on a small two-sheet book:
```ts
'IF(ISBLANK({a}),NA(),{a}*2)' with a blank        -> '#N/A'
'SUM({x}:{y})' where x is '#N/A'                  -> '#N/A'
'IF({flag}="yes",{bad},{good})', bad '#N/A', flag 'no' -> good's value
'ROUNDUP(ROUND(12000000*1.1,6),0)'               -> 13200000
'IF(AND(ISBLANK({a})=ISBLANK({b}),{a}={b}),"no","yes")': blank/blank 'no', blank/0 'yes', 0/blank 'yes', 5/5 'no'
```
- [ ] **Step 2: Tests for `nodeIndex`:** over every `treeMatrix()` scenario with a compare tree and every start, each node reached from the roots that has a tag has a name, and no name stands for two nodes with different values.
- [ ] **Step 3: `starts()`**, built with `computeModel` and real `site/src/generated` data (read with `readFileSync`, never imported):
  - example; FY2025; FY2026; FY2026 adjusted; FY2027; FY2028; FY2027 on projected students (`factor` 0.98, 0.97, 0.96, 0.95, 0.94);
  - FY2026 with State figures, plain and adjusted, for `town/milton`, `town/brighton` and `ud/kingdom-east-64`.
  - Typed starts use: grades 40/200/100/120 (older) and 42/205/98/124 (newer), State-placed 2, low-income 120 (older 115), English learners 10 (older 8), 40 people per square mile, spending 12,000,000, appraisal 0.85, State average 14,000, Act 84 0.05, FY2025 spending 11,000,000, rate 1, yield 9,000. A State start uses `districtLoadValues`, then these numbers for any box still blank **outside** `STATE_PART_BOXES`.
  - Assert that every start is finished for both Result and New formula. If a named district has no State figures, pick another with small schools and say so in the commit.
- [ ] **Step 4:** Implement; PASS; commit.

### How Tasks 4 to 8 read

Each task lists the cells of a sheet. `{id}` is a cell id. An id not on the sheet comes in through a carry row (`cells.ts`), labelled "… (from sheet N)".

`cells.ts` produces:
```ts
export function entryRow(input: WorkbookInput, box: string): Row;       // id `box.<box>`; note: estimate, lower limit, State's files, or nothing
export function lawRow(input: WorkbookInput, key: string, unit: Unit): Row; // id `law.<key>`; note: citation, plus "estimate" / "not law yet"
export function carryRow(earlier: readonly Sheet[], toSheet: string, fromId: string, how: 'number' | 'required_entry' | 'optional_entry'): Row; // id `<toSheet>:<fromId>`; label and stored value copied from the source cell
export function resultRow(input: WorkbookInput, index: ReadonlyMap<string, CalcNode>, spec: { id: string; formula: string; nodes: string[]; how: string }): Row;
```
- `required_entry` carries `IF(ISBLANK(x),NA(),x)`. `number` and `optional_entry` carry `x`.
- `need(a, b)[expr]` below means `IF(OR(ISBLANK({a}),ISBLANK({b})),NA(),expr)`, or `IF(ISBLANK({a}),NA(),expr)` for one.
- Every sheet maker below takes `(input, index, earlier)`, where `earlier: readonly Sheet[]` is the unresolved sheets already built, in order. `carryRow` throws when the source id is not in them.
- `resultRow` stores the value of the first of its nodes found in the index. With none found it stores nothing, unless the table gives a stored value.
- Labels: `SHORT_NAME` for results and `BOX_LABEL` for entries, first letter capitalised.
- `how` is a short sentence in plain words, such as "Spending ÷ weighted students".
- An entry the year or mode does not read (`boxApplies`) gets no row.
- A law number with no value becomes the formula `NA()` with its reason as the note.

**The check each task runs** (`checkCells(start, book, changes)` in `starts.test-support.ts`, made in Task 4): evaluate the book with the changes, rerun `computeModel` with the same changes, and for every cell with `nodes`, take the first name present in the new index. The node's value and the cell must match to 1 part in 10^9; a node with no value must match a blank entry or a string starting with `#`. Return the mismatches as `cell id, site, workbook`, and expect `[]`.

### Task 4: Students and Weights sheets

**Files:** Create `cells.ts`, `sheets-students.ts` (`studentsSheet`, `weightsSheet`, each `(input, index, earlier): Sheet`), `build.ts` (`buildModelWorkbook(input: WorkbookInput): Workbook`, resolved; sheets are added task by task). Test: `sheets-students.test.ts`. No State figures yet: `stateLoad` is null in this task's starts.

Sheet names: `${stepSetFor(page).numberOf(step.id)} ${step.bar}`, so "2 Students", "3 Weights".

**Students.** Entries: the 8 grade boxes in one unbroken column block (older year, then newer), then `state-placed`.

| id and node(s) | formula |
|---|---|
| `students.entered` | `IF(COUNT(<the 8>)<8,NA(),SUM(<the 8>))` |
| `students.band.X` (also `students.band_mean.X`), X = prek, k5, g68, g912 | need(both years)[`AVERAGE(older,newer)`] |
| `students.total` | need(state-placed)[`SUM(<the 4 bands>)+{box.state-placed}`] |

Entry cells carry their input nodes: `students.adm.X.earlier` and `students.adm_average.X.earlier`, the same for `later`, and `students.state_placed`.

**Weights.** Entries: `econ`, `el`, and in adjusted mode `econ-prior`, `el-prior`. Law: the four `weights.grade.*`, `weights.poverty_185_fpl`, `weights.english_learner`.

| id and node | formula |
|---|---|
| `weights.grade.X` | `{students.band.X}*{law…}` |
| `weights.grade_total` | `SUM` of the four |
| `weights.poverty_count`, `weights.english_count` (adjusted only) | need(both)[`AVERAGE`] |
| `weights.poverty`, `weights.english` | need(entry)[entry × law], or in adjusted mode count × law |

- [ ] **Step 1: Tests:** `checkCells` returns `[]` for every start without State figures, unchanged and with each of this task's boxes set in turn to blank, 0 and its value + 7. Also: in every formula the only typed numbers are 0, the 8 in `COUNT(…)<8`, and the places in `ROUND`/`ROUNDUP`; only carry rows hold `!`. Write this as one shared check, `formulaRules(book)`, that Tasks 5 to 9 also run.
- [ ] **Step 2:** FAIL. **Step 3:** Implement. **Step 4:** PASS; commit.

### Task 5: Sparse areas sheet, with the ten small-school rows

**Files:** Create `sheet-sparse.ts` (`sparseSheet(input, index, earlier): Sheet`); test `sheet-sparse.test.ts`.

Entries: `density`; ten rows of `small-school-name-n` and `small-school-enrollment-n` (ids from `rowId`), always all ten. Law: three `weights.sparsity.*`, the small-school ceiling and two weights. Cutoffs: law-styled cells `cut.density.1..3`, `cut.school.1..2` from Task 1's constants, citing 16 V.S.A. § 4010(d)(4) and (d)(5).

| id and node(s) | formula |
|---|---|
| `sparse.pick` | need(density)[`IF(d<{cut.density.1},w1,IF(d<{cut.density.2},w2,IF(d<{cut.density.3},w3,0)))`] |
| `sparse.weight` | `{students.total}*{sparse.pick}` |
| `school.count` | need(density)[`IF(d<={ceiling},"yes","no")`] |
| `school.weight.n` | `IF({school.count}="no",0,IF(OR(TRIM(name)="",ISBLANK(enrollment)),0,IF(enrollment<{cut.school.1},w1,IF(enrollment<{cut.school.2},w2,0))))` |
| `school.extra.n` (`sparse.small_school.weight#n`) | `enrollment*{school.weight.n}` |
| `school.total` (`sparse.small_school.weight`, the plain key) | `SUM` of the ten |
| `weights.demographic_total` | poverty + English + sparse + school total |
| `weights.all_total` | grade total + demographic total |
| `sparse.weighted_total` (also `sparse.before_floor`) | `{students.total}+{weights.all_total}` |

- When `computed.floorApplies`: `sparse.before_floor` is its own row, then entry `prior-year-membership`, `sparse.floor` = need(entry)[entry × `membership.hold_harmless_floor`], and `sparse.weighted_total` = `MAX` of the two.
- Stored values the index lacks: `sparse.pick`, `school.count`, each `school.weight.n`, 0 for an empty row's extra, and the school total. Work them out in one small typed helper, `schoolTable(density, rows, law)`, in this file.
- Row note for a name with no enrollment: `needs an enrollment to count`. A ticked suggestion's note is the estimate's own `how`.
- Names are written trimmed; a name of only spaces is written blank.

- [ ] **Step 1: Tests:** `checkCells` returns `[]` for:
  - each start at 35.9, 36, 54.9, 55, 55.1, 99.9, 100 people per square mile, and blank;
  - enrollments 99, 100, 249, 249.5, 250, 0 and blank, in rows 1, 3 and 10;
  - rows 1 and 3 filled with row 2 blank; an enrollment with no name; the same name twice; **row 7 added to a workbook downloaded with no schools**;
  - the example mode at 50 and 50.1 people (its ceiling is 50, not 55).

  Also: blank density with no school gives `#N/A` in `school.total` and `sparse.weighted_total`; every stored value equals the evaluated one; a changed copy of FY2025 with `membership.hold_harmless_applies` true passes with last year's count above, below and blank; and `liveSets` has no year with that switch on (message: "add prior-year-membership to SHARE_FIELDS, then remove this test").
- [ ] **Step 2:** FAIL. **Step 3:** Implement. **Step 4:** PASS; commit.

### Task 6: Spending, State figure and Result sheets

**Files:** Create `sheets-tax.ts` (`spendingSheet`, `stateSheet`, `resultSheet`, each `(input, index, earlier): Sheet`, and `billedRow(input, index, toSheet): Row`); test `sheets-tax.test.ts`.

**Spending.** `spend.per_pupil` = need(spending)[`{box.spending}/{sparse.weighted_total}`]. `spend.cla_ratio` = need(cla)[`ROUND({box.cla}/{law.tax.statewide_adjustment},4)`].

**State figure.**

| id and node | formula |
|---|---|
| `state.threshold` | need(statewide-avg)[`ROUND(avg*ratio,0)`]; no `ROUND` when the node has no `state_rounded_dollar` hint (FY2028) |
| `state.capital_reserve_counted` | `{box.capital-reserve}*{multiplier}` |
| `state.net_adjustment` | counted − `{box.bond-exclusion}` |
| `state.per_pupil_adjustment` | net ÷ `{sparse.weighted_total}` |
| `state.compared` | `{spend.per_pupil}` + adjustment |
| `state.excess` | `MAX(0,{state.compared}-{state.threshold})` |
| `state.plus_excess`, `state.vs_yield` | per pupil + excess; that ÷ yield |
| `state.adjustment` | `MAX({state.vs_yield},{floor})` |
| `state.equalized` | `ROUND({base rate}*{state.adjustment},4)` |
| `state.act84_phased` | need(act84-decrease)[entry × phase-out share] |
| `state.act84_decrease` | `ROUND({state.act84_phased}/{statewide adjustment},3)` |
| `state.act84_after`, `state.act84_floor` | equalized − decrease; `MAX` with the rate floor |

- The two old-money entries may be blank. When both are, store 0 for the first three rows and the per-pupil figure for `state.compared`.
- When `tax.excess_spending_suspended` is true (FY2025), the average, threshold, old-money and compared rows are left out. `state.excess` is a data cell of 0 (it still lists its node) with the note `This rule is paused this year, so nothing is added.`
- With no `tax.transition.phase_out_share` (the example), the four Act 84 rows are left out.
- Export `finalRateId(input): 'state.act84_floor' | 'state.equalized'`.

**Result.** Carry rows for weighted students, spending per weighted student, the final equalized rate and the appraisal ratio, then `result.billed` = rate ÷ ratio (`billedRow`).

- [ ] **Step 1: Tests:** `checkCells` returns `[]` for each start unchanged and with each of this task's boxes set to blank, 0, ×1.1 and ×3 (spending ×3 must put at least one start above the excess line: assert it). Old money: only one filled, both filled. Appraisal 0 gives a `#` error where the site has no number.
- [ ] **Step 2:** FAIL. **Step 3:** Implement. **Step 4:** PASS; commit.

### Task 7: New formula sheet

**Files:** Create `sheet-compare.ts` (`compareSheet(input, index, earlier): Sheet`); test `sheet-compare.test.ts`.

Columns: name, 2030 to 2034, note. Ids and nodes end in `@year`. Single-value rows sit in the 2030 column with ids that have no year; list all five years' node names on them.

Entries: `fy2025-spending`, `foundation-rate`, `foundation-yield`. Data: `compare.price_ratio`. Law: base amount, three `foundation_formula.weights.*` (English learners use `level_5_6`), and by year `phase_in.share.fyN` (none in 2034) and `supplemental_cap_share.fyN`.

| id and node | formula |
|---|---|
| `result.billed` | on `/model/foundation/` `billedRow` at the top of the math; on `/model/` a carry |
| `compare.base_today` | `ROUNDUP(ROUND(base*ratio,6),0)` |
| `compare.prek_weighted`, `poverty_weighted`, `english_weighted` | count × weight. Counts: pre-K band; the two entries (required carry), or in adjusted mode the two averages |
| `compare.weighted_membership` | `{students.total}` + the three |
| `compare.fy2025_spending_today` | need(entry)[`ROUNDUP(ROUND(entry*ratio,6),0)`] |
| `compare.rate_used` (`compare.statewide_rate`) | `IF(ISBLANK(entry),{law.tax.homestead_base_rate},entry)` |
| `compare.yield_used` (`compare.supplemental_yield`) | `IF(OR(ISBLANK(entry),entry<=0),NA(),entry)` |
| `compare.rate_gap` | today's equalized rate − rate used |
| `compare.statewide_part_billed` | rate used ÷ appraisal ratio |
| `compare.formula_payment@y` | base today × weighted students |
| `compare.gap@y`, 2030 to 2033 | FY2025 spending today − `{compare.formula_payment@2030}` |
| `compare.phase_in_amount@y` | share × gap |
| `compare.payment@y` | formula payment + share amount; 2034: formula payment |
| `compare.cap_per_pupil@y`, `compare.cap@y` | cap share × base today; that × students |
| `compare.excess@y` | `MAX(0,{spending}-{payment})` |
| `compare.supplemental@y` | `MIN(excess,cap)` |
| `compare.supplemental_per_pupil@y` | supplemental ÷ students |
| `compare.extra_part_equalized@y`, `extra_part_billed@y` | that ÷ yield used; that ÷ appraisal ratio |
| `compare.rate_phase_in@y`, 2030 to 2033 | share × rate gap |
| `compare.equalized_rate@y` | rate used + extra part + rate phase-in |
| `compare.billed_rate@y`, `compare.difference@y` | ÷ appraisal ratio; − today's billed rate |

- **On projected students** (`result.projection` set): a data row `compare.student_factor@y` noted `This site's projection, not the State's`; rows `compare.projected_students@y` and `compare.projected_weighted@y`; payment, cap and per-pupil rows use these. The `compare.*_2030@y` nodes belong to the matching 2030 cells.
- First line under the title: `This is not law yet.`
- When `result.compare` is null the sheet is not built.

- [ ] **Step 1: Tests:** `checkCells` returns `[]` on both pages for each start, unchanged and with these boxes set to blank, 0, ×1.1 and ×3: the three entries, `spending`, `cla`, `econ`, `el`, `prek-2`, `density`. Plus yield −5. Assert three known edges: blank FY2025 spending gives `#N/A` in 2030 to 2033 and a number in 2034; blank yield gives `#N/A` in all five; blank statewide rate changes nothing when the box held the base rate.
- [ ] **Step 2:** FAIL. **Step 3:** Implement. **Step 4:** PASS; commit.

### Task 8: FY2026 districts with the State's own figures

**Files:** Modify `cells.ts`, `sheets-students.ts`, `sheet-sparse.ts`; test `state-figures.test.ts`.

With `input.stateLoad` set, the entry rows for `STATE_PART_BOXES` (not schools) gain columns "As loaded" and "Changed?", ids `loaded.<box>` and `changed.<box>`:
- `changed.<box>` = `IF(AND(ISBLANK(now)=ISBLANK(loaded),now=loaded),"no","yes")`.
- `changed.state-placed` = `IF({box.state-placed}=0,"no","yes")`; no "As loaded" cell.
- `changed.counts` = `IF(COUNTIF(<the 9>,"yes")>0,"yes","no")`, on Students.
- `changed.schools` = `IF(COUNTA(<the 20 school cells>)>0,"yes","no")`, on Sparse areas.

Each part gets three rows, `state.<id>` (data, from `stateLoad.parts`), `worked.<id>` (the Task 4 or 5 formula) and `<id>` ("used here"), which later formulas read:

| Part | Used here is worked out when |
|---|---|
| four grade bands; pre-K, 6–8 and 9–12 weight amounts | `changed.counts` is yes |
| `weights.poverty`; `weights.english` (plain mode only) | `changed.econ`; `changed.el` |
| `sparse.weight` | `changed.counts` or `changed.density` |
| `school.total` | `changed.density` or `changed.schools` |

- `students.total` = the four bands used + `IF({changed.counts}="yes",need(state-placed)[entry],0)`.
- `worked.sparse.weight` multiplies `students.total` **as used**, not the typed counts.
- "Used here" cells list both node names (`weights.grade.g68` and `weights.grade.g68.published`).
- A part the State left null has no State row and is always worked out. `includes_state_placed` false: throw, naming the district (all 122 are true today).
- `students.entered` is left out. The note on worked-out rows is `Used only if you change a number that feeds it.`; they store no value.
- Kindergarten to grade 5 has no State amount for its weight: it stays worked out from the band used.

- [ ] **Step 1: Tests:** for the six State starts, `checkCells` returns `[]` unchanged and for each box in `STATE_PART_BOXES` set to blank, 0 and value + 7. A name goes in with an enrollment, alone, and an enrollment alone. Then in pairs: density with a grade box, density with a school, low-income with a grade box. Named cases: 0 typed into a grade box that loaded blank switches the counts; clearing a loaded 0 for English learners gives `#N/A`; typing the loaded number back returns to the State's amount; one school listed replaces the State's whole small-school amount.
- [ ] **Step 2:** A slower test over **every** district `stateLoadFor` accepts (122), plain and adjusted, unchanged: `sparse.weighted_total` matches. Give it a 120 s limit.
- [ ] **Step 3:** FAIL. **Step 4:** Implement. **Step 5:** PASS; commit.

### Task 9: Start sheet, assembly, and the whole-workbook tests

**Files:** Create `sheet-start.ts` (`startSheet(input): Sheet`); finish `build.ts`; test `build.test.ts`.

Sheet order: `stepSetFor(page).steps`; "Result" only where the page has it; New formula only when `includeCompare`. Start holds, in order: the page's name; district name, or `No district loaded`; tax year (`Fiscal year 2027`, with `, adjusted option` where it applies) and `yearStatus`; the date in words (`dayWords`); the link as text, labelled `To open this what-if on the site, copy this link into your browser`; the colour key; the `#N/A` note; `Each year has its own rules, so this workbook is for one tax year. To try another year, go back to the site.` In example mode a warning cell: `These are made-up numbers. They are not Vermont law.` When New formula is left out: `The New formula sheet is not here because that step was not filled in.`

- [ ] **Step 1: Tests:**
  - **Nothing is lost:** for every start and both pages, each `isWorkedOut` node in `nodeIndex` is in some cell's `nodes`.
  - **Blank never becomes 0:** for every start, clear each box in turn. Wherever the site has no billed rate or no 2030 to 2034 rate, the workbook's cell is a `#` error, and the reverse.
  - **Stored equals evaluated** for every formula cell with a stored value.
  - Every `box.*` id is in `SHARE_FIELDS`, except `prior-year-membership`.
  - No cell text matches `/\b(ud|town|su)\//` except the link cell. No visible text matches `/saving|better|worse/i`.
  - Exact sheet names: `/model/` `['1 Start','2 Students','3 Weights','4 Sparse areas','5 Spending','6 State figure','7 Result','8 New formula']`; `/model/foundation/` `['1 Start','2 Students','3 Weights','4 Sparse areas','5 Spending','6 State figure','7 New formula']`.
  - `toXlsx` of each start reads back with `read-excel-file/node`, same sheets.
- [ ] **Step 2:** FAIL. **Step 3:** Implement. **Step 4:** PASS. If the clearing test is slow, re-evaluate only cells downstream of the change; do not drop cases. Commit.

### Task 10: The click: finished check, message, file, analytics

**Files:** Create `finished.ts`, `site/src/scripts/report/excel-actions.ts`; modify `model-tool.ts` (`FoundationExportState`), `wizard/formula.ts`, `report/export-dom.ts`, `lib/track.ts`, `docs/analytics.md`. Tests: `finished.test.ts`, `report/excel-actions.test.ts`, additions to `export-dom.test.ts`.

**Interfaces:**
```ts
// model-tool.ts: FoundationExportState gains
stateLoad: StateLoad | null;   // stateLoadInEffect(stateLoad, mode, computed.parameters)
// formula.ts: export the existing private logic (blankBoxesUnder + needsFor) as
export function needsLine(ctx: EngineContext, n: CalcNode, step: StepKey, blankBoxes: ReadonlySet<string>, set: StepSet, maps?: FormulaMaps): string | null;
// finished.ts
export type ExcelStep = 'result' | 'compare';
export function missingFor(step: ExcelStep, page: PageId, computed: ModelComputed, scenario: Scenario): string | null; // null = finished
// export-dom.ts: downloadCsv keeps its behaviour and calls this
export function downloadBlob(blob: Blob, fileName: string, deps: DownloadDeps): void;
// excel-actions.ts
export function excelFilename(page: PageId, mode: Mode, madeOn: string): string;
export function attachExcelActions(root: HTMLElement, tool: ModelTool): void;
export function onExcelClick(step: ExcelStep, deps: ExcelDeps): Promise<void>; // ExcelDeps: exportState, build, write, download, say, track, now
```
- Result is finished when `result.billed` has a value. New formula is finished when `billedRate` has one in all five years; the line comes from the first year without one.
- Message: `Education spending is blank. Fill it in, then download.` for one box; `A, b and c are blank. Fill them in, then download.` for more. No blank box: the engine's reason alone. `exportState()` null: `ACTION_WORDS.noResult`.
- The Result button includes New formula only if it is finished too.
- On click: say `Making your workbook…`, disable the button, import `build.ts` and `write-xlsx.ts`, build, write, download, clear the line, enable. Any error: `Something went wrong and the file was not made. Please try again.`, enabled again, no analytics event.
- File names: `funding-taxes-fy2027-2026-12-29.xlsx`, `foundation-best-guess-fy2026-adjusted-2026-12-29.xlsx`, `funding-taxes-example-2026-12-29.xlsx`.

- [ ] **Step 1: Tests** with fake deps: one blank box, three blank boxes, a yield of 0 (engine's reason), all finished; Result finished with New formula not (`includeCompare` false); a second click while the first runs does nothing; a rejected `write` shows the message and sends no event; success sends exactly one `results_exported` `{ format: 'xlsx' }` with the page id. `downloadCsv`'s existing tests pass unedited. The three file names above.
- [ ] **Step 2:** FAIL. **Step 3:** Implement; add `'xlsx'` to `EventMap.results_exported` and update the event's row in `docs/analytics.md` (format, and page `funding_taxes`). **Step 4:** PASS, plus `npm run typecheck`; commit.

### Task 11: The button on both pages

**Files:** Modify `site/src/components/ModelWizardPage.astro` (Result and compare panels, and the page script); create `site/src/styles/model-excel.css`. Tests: new `report/excel-button-source.test.ts`; `wizard/built-model-pages.test.ts` gains assertions.

Markup, in each of the two panels in place of the bare `<h2>`:
```astro
<div class="excel-head">
  <h2 tabindex="-1">{step('result').title}</h2>
  <button type="button" id="excel-result" class="excel-button" data-excel="result" aria-describedby="excel-result-status">Download Excel</button>
</div>
<p id="excel-result-status" class="excel-status" role="status"></p>
```
The compare panel uses `excel-compare` and `data-excel="compare"`.

- `.excel-head`: heading left, button right, wrapping to the next line on a phone; keep the heading's margin (`.wizard-panel > h2` no longer matches). `.excel-button` looks like a link button in resting and hover states: reset `global.css`'s dark `button:hover`. Hide button and status line in print.
- Page script, for both pages, beside the existing foundation-only line, which stays exactly as it is: `if (root) void import('../scripts/report/excel-actions.ts').then((m) => m.attachExcelActions(root, tool));`. That file must not statically import `workbook/build.ts` or `write-xlsx.ts`.
- Do not use `ResultsActions` or `results-actions.css` here (`actions-wiring.test.ts` forbids both).

- [ ] **Step 1: Tests:** source text: both panels hold one button and one status line; the page imports `model-excel.css`; `wizard.css` and `CombinerWizardPage.astro` have no `excel`; `excel-actions.ts` has no static import of the two files. Built pages: `/model/` has both ids once; `/model/foundation/` has `excel-compare` once and no `excel-result`; `/combiner/` has neither; focus still finds the panel's `h2`.
- [ ] **Step 2:** FAIL. **Step 3:** Implement. **Step 4:** Build the site; PASS; commit.

### Task 12: Prove it and report

- [ ] **Step 1:** Run every check in Global Constraints. Compare `site/dist` with the Task 1 base (skill `vt-worktree-setup-and-parity`): only the two model pages, `/changelog/` and content-hash names may differ.
- [ ] **Step 2:** In a real browser on the built site, at 1280 and 390 px: both pages; blank form (message names boxes, no file); finished form from both buttons; a loaded FY2026 district with a ticked school; example mode; a changed box after a first download gives a new file. Check no sideways scroll, no button in print, no console errors, and that the library's chunk loads only on click.
- [ ] **Step 3:** Save the downloaded files from Step 2, read them back, and compare the billed rate with the page.
- [ ] **Step 4:** Run `scripts/a11y-check.mjs` on both pages.
- [ ] **Step 5:** Put two files for the owner in `/opt/data/profiles/dev/workspace/scratch/excel-samples/`: one per page, one of them an FY2026 district with State figures. Write a five-line checklist: it opens with no repair warning; numbers show before "Enable Editing"; change spending; change people per square mile from under 36 to over 100; clear a yellow cell. Give the site's answer for each change. **Only the owner can run this, and it must pass before merge.**
- [ ] **Step 6:** Mark the spec "Phase 1 built". Add to `docs/follow-ups.md`: the combiner phase, and anything skipped. Commit. Report results, what was not run, and branches with unpushed commits.
