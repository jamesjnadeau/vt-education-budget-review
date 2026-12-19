# Results export (CSV and a printable summary) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Let a merger study committee member take the results of `/combiner/` and `/model/foundation/` away from the site. They get a spreadsheet file (CSV) with every figure the page shows, and a printable one-page summary they can put in a committee report. "Save as PDF" in the browser's print window turns the summary into a PDF.

**Who uses it:** a member of an Act 73 / Act 170 merger study committee, or a board member or reporter helping one. They have built a group on `/combiner/`, or loaded their district on `/model/foundation/`. They need (a) the numbers in a spreadsheet to put beside their own figures, and (b) one page for the committee's final report that says where the numbers came from and what they leave out.

**Architecture:** Both exports are built in the browser, at the moment the visitor clicks, from the same objects the page has just drawn: the combiner's `CombinerResult`, picker towns, ticks and `CombinerFoundation`, and the foundation page's `FoundationResult` with its blank boxes. No value is worked out again. A pure module turns that state into one `ResultsExport` (a list of rows plus a "read this first" list). Two pure writers turn it into CSV text and into summary HTML. A small DOM layer downloads the CSV as a Blob and prints the summary through `window.print()` in a "summary only" print mode. The rule that an export never shows a number the page would not show is structural. A row's numeric `value` comes from the engine node and is kept only when the row's `shown_on_page` text, copied from the page's own formatters (`rateText`, `changeText`, `cardModel`, `formatValue`), holds a number.

**Tech Stack:** TypeScript, Astro, vitest (node environment, no DOM library), the engine's `formatValue` / `statusLabel` / `cardModel`, `Blob` + `URL.createObjectURL`, `window.print()`.

**Spec:** this plan is the spec. The gap comes from the "Exportable reports and visualizations" row of `docs/aoe-rfp-gap-analysis.md` (open PR #148, branch `docs/aoe-rfp-gap-analysis`). Today the site has a print stylesheet on `/combiner/` and `/model/`, and CSV download plus print on the group compare pages and the LTWADM table. Missing: "CSV/PDF export of combiner and foundation results; a summary report a committee could drop into its final report." The "Design decisions" section below holds what a separate spec would.

Branch: `plan/results-export` (this plan). Implementation branch: `site/results-export`, cut from `origin/main` after the owner answers the `OWNER:` questions.

**Overlap:** open draft PR #154 (`plan/combiner-foundation-exports`, `docs/superpowers/plans/2026-12-19-combiner-foundation-exports.md`) plans the same feature from the same base (`ce85cf2`). This plan is a second take for comparison, not a stack on it. Build only one of them. The main differences: ticked towns only (Q1); buttons on the Result and compare steps rather than below the wizard; the page's own `statusLabel` words rather than new status words; a `cardNodes` map shared with `cardModel`; and a structural no-hidden-number rule with an invariant test.

---

## What the code does today (read before Task 1)

- **Existing CSVs are made when the site is built, not in the browser.** `/ltwadm-error/fy2026-town-rates.csv` comes from the endpoint `site/src/pages/ltwadm-error/fy2026-town-rates.csv.ts`, which calls `ltwadmCsv()` in `site/src/lib/ltwadm-csv.ts`. The group compare CSVs (`site/public/data/groupings/<n>-compare.csv`, generated) come from `tools/src/compare/csv.ts` (`COMPARE_CSV_HEADER`, long format: one line per figure, with `value`, `value_low`, `value_high`, `cell_state` and `note` columns). Each page just links the file with `<a download>`. There are two CSV quoting helpers, `csvField` in `site/src/lib/ltwadm-csv.ts` and a private `field` in `tools/src/compare/csv.ts`. Neither page has a client-side download. Combiner and foundation results depend on what the visitor types, so they must be built in the browser.
- **Print today.** The group compare page has a `Print` button (`#compare-print`, `window.print()`) and a `beforeprint` handler that opens every `<details>` (`site/src/pages/groupings/[number]/compare.astro:233-246`). `CombinerWizardPage.astro` and `ModelWizardPage.astro` open `details.notice-more` on `beforeprint`. `wizard.css`'s `@media print` block prints every wizard step one after another. `combiner.css` hides the pickers and keeps the open tab (pinned by `site/src/scripts/combiner-print.test.ts`). `model-page.ts` redraws the math boxes unnarrowed on `beforeprint`. So Ctrl+P prints the whole wizard, many pages long. There is no one-page summary.
- **Combiner (`site/src/scripts/combiner-tool.ts`).** It keeps these as closure state: `source: StripSource` (`{kind:'ran', result, noTown}`, `{kind:'plan', plan}` or `{kind:'missing', message}`), `towns: CombinerPickerTown[]`, `ticks: Set<string>`, `openTown`, `found: CombinerFoundation | null`, `mode: CountMode`, `picked` and `pressed`. The Result table (`renderTowns`) shows `resultTableView(outcome.towns, towns, ticks).rows`: the ticked towns, plus every town that cannot be shown, with its reason. Its columns are Town, District today, Rate today (only when `anyToday`), Rate if combined (`rateText`), Change (`changeText`, only when `anyToday`) and Common level of appraisal. A rate cell shows the bare number, with **no status chip**. With the lowest-counts switch on, only the notice above the table (`lowerNotice`) says the rates use lower limits. `renderSummary` shows the facts list and the members table (`valueWithStatus`: the number plus a `statusLabel` chip when status is not `ok`). `renderRegister` shows assumptions, `blockerList` and caveats. Step 9 (`drawStep9`, `drawCompareTowns`) shows the card for the open town and one row per ticked town (`compareRows` → `FoundationTownRow` texts from `cardModel`). `rowMath` also shows "Published rate (not comparable)".
- **Foundation page (`/model/foundation/` = `ModelWizardPage.astro` with `page="foundation_best_guess"`, glue in `site/src/scripts/wizard/model-page.ts`).** It keeps `last: ModelResult` (`compare: FoundationResult | null`), the slider (`#foundation-year`), `blank` and the mode select (`#parameter-mode`: labels like `Live: FY2026 (verified)` from `liveLabel`, or `Example (not real Vermont law)`). The card is `cardModel(compare, year, blank, { example })`. That model is text only (`CardModel.lines[].text`, `todayText`, `foundationText`, `strip`, `topLine`, `omissions`, `dollarsNote`, `notLawNote`). While any node under any year's roots is `unverified`, or the price series is missing, every figure is `—` (`blocked: 'unverified' | 'no_series'`). This page has **no share link**: the share button sits on the Result step, which this page drops. The "What the new-formula card assumes" list is three `<li>` lines written into `ModelWizardPage.astro`.
- **Statuses.** `statusLabel(node)` (`site/src/scripts/model-tool.ts:351`) gives `computed`, `lower limit estimate`, `estimated (from suggestion)`, `estimated (from range)`, `blocked: parameter unverified`, `blocked: figure not published`, `undetermined: the State has not decided`, `not computable from public data` and `contingent on legislation`. An `estimated` or `contingent` node carries a value. The other blocked kinds carry `null`.
- **Citations.** `collectParameters(node)` (`model/src/node.ts:758`) lists the parameters under a node, each with a `citation` (`statute`, `session_law`, `verified`, `verified_date`, `verified_by`). `/model/` draws them in `#citations` (`renderCitations`). The combiner shows them only inside each math walkthrough.
- **Analytics.** `site/src/lib/track.ts` is the one typed door (`EventMap`, `EVENT_NAME_SET`). `site/src/lib/track.test.ts` requires a row for every event in `docs/analytics.md`, and `site/src/lib/track-guardrail.test.ts` scans for typed values. See the `vt-site-analytics-events` skill.

**Measured on the real data** (throwaway probe `/workspace/scratch/results-export-probe.test.ts`. To run it, copy it into `site/src/scripts/`, run `npx vitest run <file> --silent=false`, then delete the copy). FY2026, factor 1, every Act 170 group that can run:
- Published counts: 14 groups run. In **all 14**, no town has a rate today (`anyToday` false), so the Rate today and Change columns never appear in this build.
- Lowest counts on: 17 groups run. In 15 of them, every pooled rate that is worked out has status `lower limit estimate` (groups 17 and 18: `computed`). The page shows these rates with no chip. The largest is group 2: 6 districts, **21 towns**.
- The town rates rest on 16 distinct parameters. `fy2026.yaml` is `status: verified` and countersigned (James Nadeau). `fy2030-foundation.yaml` is `status: draft`, with all 21 entries `verified: true` (signed 2026-12-17), so the card shows numbers in live modes.

## Design decisions

1. **PDF means the browser's print window.** No PDF library. The summary prints from the page in a summary-only print mode. Help text tells the visitor to pick "Save as PDF". No new dependency, and the summary uses the page's own fonts and words.
2. **Long-format CSV, like the group compare CSV.** One line per figure, so one file holds district facts, town rates, five years of the new formula, assumptions and sources without empty columns. The 12 columns, in order:

   | Column | Holds |
   |---|---|
   | `section` | the page heading the figure sits under (exact words below) |
   | `measure` | the page's own label for the figure |
   | `place` | town or district name, `All of them combined`, or empty |
   | `year` | as the page says it: `FY2026` for today's law, `2030` to `2034` for the new formula |
   | `value` | the number, at the page's rounding, with no `$` and no commas. Empty when the page shows no number |
   | `value_low`, `value_high` | only when the page shows a range (`(range $a–$b)`) |
   | `unit` | plain words (`UNIT_WORDS`) |
   | `shown_on_page` | the page's text for the figure, word for word (`$1.2345`, `not worked out`, `—`, `$0.05 more`) |
   | `status` | `statusLabel` words; on a blocked card, `blocked: parameter unverified` or `blocked: price series missing` |
   | `direction` | the card's words: `at least`, `at most`, `an assumption`, or empty |
   | `note` | why there is no number (the engine's reason with names in place of slugs, or the card's `needs`), or the line's extra words |

3. **The no-hidden-number rule.** `value`, `value_low` and `value_high` are filled only when `shown_on_page` holds a digit, or is `no change`. The helper that makes a row enforces this, and an invariant test runs it over every fixture. Nothing is exported that the page never draws. That covers the "Published rate (not comparable)" line (the page tells readers not to compare it) and the math walkthrough's middle steps.
4. **Status is said even where the page only says it once.** A lower-limit rate gets `lower limit estimate` on its own row, because a spreadsheet row travels without the notice above the table. That is words, not a number, so rule 3 holds.
5. **Rows follow what the page shows.** Combiner town rows are `resultTableView(...).rows`: the ticked towns plus the towns with a reason. They are not all towns (`OWNER:` Q1). Rate today and Change rows appear only when some shown town has a rate today, as the columns do. The new-formula rows cover all five years. Each year's text is `cardModel` for that year, so every number in the file is one the card shows at some slider position.
6. **The summary is a print mode, not a second page.** The "Print a summary" button fills a hidden host at the top of `<main>` and sets `html[data-print="summary"]`. Then it calls `window.print()` and clears both on `afterprint`. Ctrl+P without the button still prints the full page as today. The summary shows the slider's year and points to the CSV for the other years.
7. **File names** (ASCII, with the local calendar date): `vt-combine-districts-fy2026-2026-12-19.csv` and `vt-foundation-best-guess-fy2026-2026-12-19.csv` (`example` in place of `fy2026` in example mode). While the summary prints, `document.title` is set to `Combine districts summary, FY2026, 2026-12-19` or `Foundation formula best guess summary, FY2026, 2026-12-19`, which most browsers offer as the PDF's file name.
8. **The CSV starts with a UTF-8 byte order mark.** The page's words use `’`, `—` and `−`, and Excel shows them garbled without the mark. The LTWADM CSV stays as it is (no mark; byte-identical).
9. **Spreadsheet-formula guard.** A text field that starts with `=`, `+`, `-`, `@`, a tab or a carriage return gets a leading `'` (`csvText`). This matters for typed text (the small school name) and for the page's `+$0.05 (goes up)` change words. Numbers in `value` are never guarded.
10. **Only `/model/foundation/` and `/combiner/` get it.** `ModelWizardPage.astro` renders the export block only when `page === 'foundation_best_guess'`, so `/model/`'s HTML stays byte-identical (`OWNER:` Q5).

### Section names (CSV `section` column, in this order)

Combiner: `About this file`, `The combined district`, `Each district alone`, `Each town’s home tax rate`, `How the new formula would work`, `Left out of these numbers`, `What we assumed`, `What is missing`, `Also keep in mind`, `What you entered`, `Laws and sources`.

Foundation: `About this file`, `How the new formula would work`, `Left out of these numbers`, `What the new-formula card assumes`, `What you entered`, `Laws and sources`.

### What each section holds

- **About this file** (no `value`; the words sit in `shown_on_page`):
  - Combiner rows: `Page` (`Combine districts`), `Made on` (date), `Link to these choices` (`shareCombinerUrl`), `School year` (`FY2026`), the page's sign-off sentence (`COMBINER_SIGN_OFF`) and mismatch warning (`COMBINER_MISMATCH`) word for word, `Student counts` (the `lowerNotice` text and share line, only when it is drawn), `Districts left out` (`leftOutLine`, only when drawn), `Towns shown` (`shownTownsText`, or `All N towns`).
  - Foundation rows: `Page`, `Made on`, `Which numbers` (the mode select's label), `District` (name and budget year, or `None: the numbers were typed in`), `Not law yet` (`NOT_LAW_NOTE`), the card's `topLine` when blocked, `dollarsNote`, `phaseInNote`, `rateUnitNote`.
- **The combined district** (combiner): the `renderSummary` facts, in its order: `Districts`, `Towns`, the students fact (`studentsFactLabel` and its `at least` words), `Students counted for the rate…`, `Weighted students`, `Education spending`, `Spending per weighted student`.
- **Each district alone** (combiner): for each member, then `All of them combined`: `Students counted for the rate`, `Weighted students`, `Spending per weighted student`.
- **Each town’s home tax rate** (combiner): for each shown town: `District today` (text only), `Rate today` (only when `anyToday`), `Rate if combined`, `Change` (only when `anyToday`), `Common level of appraisal`.
- **How the new formula would work**:
  - Combiner, for each year 2030–2034: the three district-wide lines (`payment`, `extra_spending`, `limit`) from `foundation.district`, with place `All of them combined`. Then, for each ticked town in `compareRows` order: `statewide_part`, `extra_part`, `COMBINER_CARD_LABELS.todayRate`, `COMBINER_CARD_LABELS.foundationRate` and the `compare` line.
  - Foundation, for each year: the six card lines, then `Your rate as billed today` and `Your rate under the new formula, an assumption`. Place is the district's name, or `Your district`.
- **Left out of these numbers**: `OMISSION_FACTS`, with each one's direction words.
- **What the new-formula card assumes** (foundation): `CARD_ASSUMPTIONS` (the three lines now in `ModelWizardPage.astro`).
- **What we assumed / What is missing / Also keep in mind** (combiner): `outcome.assumptions` (label; value at `formatValue` rounding; rationale in `note`), `blockerList(...)` (one row each, or one row `Nothing. Every number above was worked out.`), and `outcome.caveats` (through `plainText`).
- **What you entered**: one row per box, with its label from the page's maps (`COMBINER_MAPS.boxLabel` / `MODEL_MAPS.boxLabel`), the box's text in `shown_on_page` (guarded), and `blank` for an empty box. The combiner adds `estimate from the page` in `note` for a box filled by a ticked suggestion (`povertyEstimate`, `elEstimate`).
- **Laws and sources**: each parameter under the exported roots, once, sorted by key. `measure` is the parameter's `description`, `shown_on_page` is `citation.statute`, `note` is `citation.session_law`, and `status` is `checked <verified_date>` or `not checked yet`. Then data sources: each member's `spending_source` (combiner), each shown town's `cla_source` (combiner), and the BEA credit that `dollarsNote` names.

### Plain-language copy (exact strings, in `results-export-copy.ts`)

- CSV button: `Download these numbers (spreadsheet file, CSV)`
- Print button: `Print a summary`
- Help under both: `The summary puts the main numbers on one page, with what they leave out. To save it as a PDF, pick “Save as PDF” in the print window. The spreadsheet file has every number on this page.`
- Why the buttons are off (combiner, from `source`): `too_few` → `MIN_DISTRICTS_MESSAGE` (`Pick at least two districts that can be combined.`); `input` → `Some boxes need fixing first. The steps above say which.`; `missing` → the page's own message.
- Why the buttons are off (foundation, no card): `The new-formula card is not showing yet, so there is nothing to save.`
- Summary titles: `Combine districts: summary` and `Foundation Formula Best Guess: summary`. Summary first line: `Made on <date>. Numbers for <FY2026 | the example>.` Summary last line: `This is not a tax bill. It shows what this page worked out from the figures listed.`

## Global Constraints

- AGENT.md: every word a visitor reads, including the summary and the CSV's words, is at about a 5th-grade reading level. Load-bearing terms keep their gloss. The four kinds of blank stay distinct.
- README rule 3: no score, rank, verdict, "best" or "saving". Up and down are said the same way. Tests reuse `RANK_WORDS` (`/saving|\bbest\b|\brank|\bscor(e|ing)\b/i`) from `combiner-copy.test.ts` and the `BANNED` list from `foundation-card.test.ts`.
- The engine rule: no number from an unverified parameter. The export reads node values only through the no-hidden-number helper (decision 3). It never reads `Parameter.value` for a row's `value`.
- Nothing a visitor types reaches PostHog. The new event carries only `format` and `page`.
- `/model/` HTML is byte-identical. `/ltwadm-error/fy2026-town-rates.csv` is byte-identical.
- The repo compiles with `exactOptionalPropertyTypes`.
- Checks, in order: `npm run build:data`, `npm run typecheck`, `npx vitest run`, `npm run validate`, `cd site && npm run build && npm run check`.
- Worktree: per-entry `node_modules` symlinks with `@vt-budget/*` pointing at this worktree (`vt-worktree-setup-and-parity` skill). Run `npm run build:data` before vitest, because a fresh worktree has no `site/src/generated/*.json`.

## Review Focus

1. **A lower-limit run.** The table shows `$1.2345` with no chip. Every exported pooled rate must say `lower limit estimate`, and the summary's read-first box must carry the lower-limit notice. (Task 5, `marks every pooled rate as a lower limit estimate when the switch is on`.)
2. **A blocked card** (one unverified foundation entry, or no price series). The card shows `—` everywhere, so the export must hold no digit in the new-formula rows and must carry the top line. (Task 4, `exports no digit from a card blocked by one unverified number`.)
3. **Text that a spreadsheet would run as a formula**: a small school typed as `=HYPERLINK("x")`, and the page's own `+$0.05 (goes up)`. (Task 1, `csvText`; Task 4, `guards a typed box that starts like a formula`.)
4. **A change that rounds to nothing**: `-0.00001` per $100 shows `no change`. The value must be `0.0000`, never `-0.0000`. (Task 1, `csvNumber writes 0.0000, not -0.0000`.)
5. **Ctrl+P after using the button**, or a browser that never fires `afterprint`. A normal print must not come out as the summary. (Task 8, `a print the button did not start prints the whole page`.)

---

## File structure

| File | Status | Responsibility |
|---|---|---|
| `site/src/lib/csv.ts` | create | `csvField` (moved), `csvText`, `csvNumber`, `csvDocument` |
| `site/src/lib/ltwadm-csv.ts` | modify | import and re-export `csvField` from `./csv.ts` |
| `site/src/scripts/foundation-fixtures.ts` | create | test fixtures moved out of `foundation-card.test.ts` (not a `.test.ts`) |
| `site/src/scripts/foundation-card.ts` | modify | export `cardNodes()`; `cardModel` reads its nodes through it |
| `site/src/scripts/results-export-copy.ts` | create | every exported or summary string, and the section names |
| `site/src/scripts/results-export.ts` | create | `ExportRow`, `ResultsExport`, `nodeRow`, `textRow`, `cardRows`, `lawRows`, `enteredRows`, `exportCsv`, `exportFileName`, `localDate` |
| `site/src/scripts/foundation-export.ts` | create | `foundationExport()` |
| `site/src/scripts/combiner-export.fixtures.ts` | create | a small `CombinerData` and a run helper |
| `site/src/scripts/combiner-export.ts` | create | `combinerExport()`, `combinerExportWhy()` |
| `site/src/scripts/results-summary.ts` | create | `summaryMarkup()` (HTML string, every text escaped) |
| `site/src/scripts/results-export-dom.ts` | create | `downloadCsv()`, `printSummary()`, `setExportState()` over structural types |
| `site/src/components/ResultsExportTools.astro` | create | the two buttons and the why line |
| `site/src/components/ResultsSummaryHost.astro` | create | the hidden summary host |
| `site/src/styles/results-export.css` | create | the buttons' layout; the `html[data-print='summary']` print rules |
| `site/src/components/CombinerWizardPage.astro` | modify | host at the top of `<Base>`; tools on Result (after `.share-tools`) and at the end of the compare panel |
| `site/src/components/ModelWizardPage.astro` | modify | host and tools only when `page === 'foundation_best_guess'` |
| `site/src/scripts/combiner-tool.ts` | modify | wire the buttons (click → build → download / print → track) |
| `site/src/scripts/wizard/model-page.ts` | modify | the same for the foundation page |
| `site/src/lib/track.ts`, `docs/analytics.md` | modify | `results_exported` |

---

### Task 1: Shared CSV helpers

**Files:**
- Create: `site/src/lib/csv.ts`, `site/src/lib/csv.test.ts`
- Modify: `site/src/lib/ltwadm-csv.ts` (remove the `csvField` body; add `import { csvField } from './csv.ts'` and `export { csvField }`)

**Interfaces:**
- Produces:
  - `csvField(v: string | number | null | undefined): string` (body moved word for word)
  - `csvText(text: string): string`
  - `csvNumber(value: number | null, unit: Unit): string`
  - `csvDocument(columns: readonly string[], rows: ReadonlyArray<ReadonlyArray<string>>): string`

- [ ] **Step 1: Write the failing tests** in `site/src/lib/csv.test.ts`:
  - `csvNumber writes the digits formatValue shows, with no $ or commas`: for each unit in `['usd','usd_per_pupil','rate_per_100','pupils','fte','ratio','count','persons_per_square_mile']` and each value in `[0, 1.23456, 1234567.5, 12.345, 0.98765, 13497]`, expect `csvNumber(v, u)` to equal `formatValue(v, u).replace(/[$,]/g, '')`. Also pin `csvNumber(1.23456, 'rate_per_100') === '1.2346'` and `csvNumber(1234567.5, 'usd') === '1234568'`.
  - `csvNumber writes 0.0000, not -0.0000`: `csvNumber(-0.00001, 'rate_per_100') === '0.0000'`; `csvNumber(-0.4, 'usd') === '0'`.
  - `csvNumber leaves null and non-finite values empty`: `null`, `NaN` and `Infinity` → `''`.
  - `csvText puts an apostrophe before text a spreadsheet would run as a formula`: `'=SUM(A1)'` → `"'=SUM(A1)"`; `'+$0.05 (goes up)'` → `"'+$0.05 (goes up)"`; `'-2'` → `"'-2"`; `'@x'` → `"'@x"`; `'\tx'` → `"'\tx"`; `'Barre'` and `'−$0.05 (goes down)'` (U+2212) unchanged.
  - `csvDocument starts with a byte order mark, quotes fields and ends with a newline`: `csvDocument(['a','b'], [['x,y', '1']])` → `'\uFEFFa,b\n"x,y",1\n'`.
- [ ] **Step 2: Run** `npx vitest run site/src/lib/csv.test.ts`. Expected: FAIL, the module is missing.
- [ ] **Step 3: Implement** `site/src/lib/csv.ts`. `csvNumber` uses `Intl.NumberFormat('en-US', { ...the same digit options formatValue uses for that unit..., useGrouping: false })` and drops a leading `-` when every digit of the result is 0 (Intl writes `-0` and `-0.0000`). Keep the per-unit digit table in one `const` beside a comment that points to `model/src/node.ts:43-56`. The equality test is what keeps the two in step. Move `csvField` and re-export it from `ltwadm-csv.ts`.
- [ ] **Step 4: Run** `npx vitest run site/src/lib/csv.test.ts site/src/lib/ltwadm-csv.test.ts`. Expected: PASS. The `csvField` tests in `ltwadm-csv.test.ts` pass with no edit.
- [ ] **Step 5: Commit** `git add site/src/lib/csv.ts site/src/lib/csv.test.ts site/src/lib/ltwadm-csv.ts && git commit -m "site: shared CSV helpers (csvField moved, csvText, csvNumber, csvDocument)"`

### Task 2: One map from card lines to engine nodes

**Files:**
- Create: `site/src/scripts/foundation-fixtures.ts`. Move these from `site/src/scripts/foundation-card.test.ts` unchanged and export them: `pageParameters`, `Scenario`, `build`, `withUnverified`, `realWithUnverified`, `NOTHING_BLANK`, `FOUNDATION_FILE`.
- Modify: `site/src/scripts/foundation-card.test.ts` (import the moved names; no test body changes), `site/src/scripts/foundation-card.ts`
- Test: `site/src/scripts/foundation-card.test.ts` (one new `describe`)

**Interfaces:**
- Produces: `export interface CardNodes { lines: Record<CardLine['id'], CalcNode>; today: CalcNode | undefined; foundation: CalcNode }` and `export function cardNodes(result: FoundationResult, year: FoundationYear): CardNodes`. The map is `payment → y.payment`, `extra_spending → y.supplemental`, `limit → y.cap`, `statewide_part → y.statewidePartBilled`, `extra_part → y.extraPartBilled`, `compare → y.difference`, `today → y.difference.inputs[1]`, `foundation → y.billedRate`. Also `export const CARD_LINE_UNITS: Record<CardLine['id'], Unit>` (`usd` for the first three, `rate_per_100` for the rest).

- [ ] **Step 1: Move the fixtures.** Run `npx vitest run site/src/scripts/foundation-card.test.ts` and record the test count. It must equal the count from before the move.
- [ ] **Step 2: Write the failing test** `cardNodes: each line's text is its node's value` (pinned scenario `build()`, every year). For each line, expect `line.text` to start with `formatValue(nodes.lines[line.id].value, CARD_LINE_UNITS[line.id])`, except `compare`, whose text is `differenceWords`. Also expect `model.todayText` to start with `formatValue(nodes.today!.value, 'rate_per_100')` and `model.foundationText` with `formatValue(nodes.foundation.value, 'rate_per_100')`.
- [ ] **Step 3: Run it.** Expected: FAIL, `cardNodes` is not exported.
- [ ] **Step 4: Implement `cardNodes`**, and make `cardModel` read `y.payment` … `y.difference.inputs[1]` through it. No output may change.
- [ ] **Step 5: Run** `npx vitest run site/src/scripts/foundation-card.test.ts site/src/scripts/foundation-card-options.test.ts site/src/scripts/combiner-foundation.test.ts site/src/scripts/combiner-result.test.ts site/src/scripts/foundation-wire.test.ts`. Expected: PASS, with counts equal to before plus the new test.
- [ ] **Step 6: Commit** `git commit -m "site: cardNodes, one map from card lines to engine nodes; fixtures moved"`

### Task 3: The export model, its copy, and the CSV writer

**Files:**
- Create: `site/src/scripts/results-export-copy.ts`, `site/src/scripts/results-export.ts`, `site/src/scripts/results-export.test.ts`

**Interfaces:**
- Consumes: Task 1 (`csvNumber`, `csvText`, `csvDocument`), Task 2 (`cardNodes`, `CARD_LINE_UNITS`), `cardModel`, `DASH`, `DIRECTION_WORDS`, `statusLabel`, `collectParameters`.
- Produces (`results-export-copy.ts`):
  - `EXPORT_WORDS` with the exact strings under "Plain-language copy" and "What each section holds", keyed `csvButton`, `printButton`, `help`, `whyInput`, `whyNoCard`, `estimateNote` (`estimate from the page`), `nothingMissing` (`Nothing. Every number above was worked out.`), `typedIn` (`None: the numbers were typed in`), `spreadsheetYears` (`The spreadsheet file has 2030 to 2034.`), `footer`
  - `SECTION`, a frozen object of the section names above, keyed `about`, `district`, `members`, `towns`, `newFormula`, `leftOut`, `assumed`, `missing`, `keepInMind`, `entered`, `laws`, `cardAssumes`
  - `COMBINER_SIGN_OFF` and `COMBINER_MISMATCH` (word for word from the Result panel of `CombinerWizardPage.astro`)
  - `CARD_ASSUMPTIONS: readonly string[]` (the three `<li>` texts from `ModelWizardPage.astro`, with `today's` spelled as the page source spells it)
  - `UNIT_WORDS: Record<Unit, string>`: `usd` `dollars`, `usd_per_pupil` `dollars per student`, `rate_per_100` `dollars for each $100 of home value`, `pupils` `students`, `fte` `full-time students`, `ratio` `ratio`, `multiplier` `multiplier`, `count` `count`, `persons_per_square_mile` `people per square mile`, `miles` `miles`, `minutes` `minutes`, `years` `years`, `none` `''`
- Produces (`results-export.ts`):
  - `export type ExportPage = 'combiner' | 'foundation_best_guess'`
  - `export interface ExportRow { section: string; measure: string; place: string; year: string; value: string; low: string; high: string; unit: string; shown: string; status: string; direction: string; note: string }`
  - `export interface ResultsExport { page: ExportPage; title: string; madeOn: string; fiscalYear: number | null; readFirst: string[]; rows: ExportRow[] }`
  - `export const RESULTS_CSV_COLUMNS` (the 12 names in decision 2's order)
  - `showsNumber(shown: string): boolean`: true when `shown` has a digit or is `no change`
  - `nodeRow(at: Pick<ExportRow, 'section' | 'measure' | 'place' | 'year'>, node: CalcNode, shown: string, unit?: Unit): ExportRow`: `value`, `low` and `high` are filled only when `showsNumber(shown)`. `low` and `high` only when the node's range has `low !== high`. `status` is `statusLabel(node)`.
  - `textRow(at, shown: string, note?: string): ExportRow` (no value)
  - `cardRows(model: CardModel, nodes: CardNodes, at: { section: string; place: string; ids: readonly CardLine['id'][]; rates: boolean; labels: { today: string; foundation: string } }): ExportRow[]`. A blocked card gives each row `status` `blocked: parameter unverified` or `blocked: price series missing`, and `note` = `model.topLine`.
  - `lawRows(roots: readonly CalcNode[], section: string): ExportRow[]` (deduped by `key`, sorted)
  - `enteredRows(entered: ReadonlyArray<{ label: string; value: string | null; note?: string }>, section: string): ExportRow[]` (a `null` value is skipped, because that box is hidden; `''` is `blank`)
  - `exportCsv(exp: ResultsExport): string` (every text field through `csvText`, then `csvDocument`)
  - `exportFileName(page: ExportPage, fiscalYear: number | null, madeOn: string): string`
  - `summaryTitle(page: ExportPage, fiscalYear: number | null, madeOn: string): string`
  - `localDate(d: Date): string`

- [ ] **Step 1: Write the failing tests** in `results-export.test.ts`:
  - `RESULTS_CSV_COLUMNS lists the 12 columns in order`: `toEqual(['section','measure','place','year','value','value_low','value_high','unit','shown_on_page','status','direction','note'])`.
  - `nodeRow leaves the value empty when the page shows no number`: a hand-made `CalcNode` with `value: 1.5`, `status: 'ok'` and shown `'not worked out'` → `value === ''`, `status === 'computed'`.
  - `nodeRow says lower limit estimate for a node built on a lower limit`: `input(ctx, 'x', 40, 'pupils', { estimate: { how: 'lowest', lowerLimit: true } })` with shown `'40.0'` → `status === 'lower limit estimate'`, `value === '40.0'` (`pupils` keeps one decimal, as `formatValue` does).
  - `nodeRow writes a range only when the page shows one`: range `{low: 2, high: 2}` → `low === ''`. Range `{low: 1, high: 3}`, unit `usd`, shown `'$2 (range $1–$3)'` → `low === '1'`, `high === '3'`.
  - `cardRows gives dashes, no value and the top line on a card blocked by one unverified number`: `cardModel(build({ foundationSet: withUnverified('foundation.base_amount') }), 2034, NOTHING_BLANK)`. Every row has `value === ''`, `shown === '—'`, `status === 'blocked: parameter unverified'` and `note === 'These numbers are not checked yet.'`. Use `withUnverified` with a key the example set has, checked by `exampleFoundationParameters().parameters.has(key)` in the test.
  - `cardRows says the card's direction words`: the payment row has `direction === 'at least'`.
  - `exportFileName names the page, the year and the day`: `('combiner', 2026, '2026-12-19')` → `'vt-combine-districts-fy2026-2026-12-19.csv'`; `('foundation_best_guess', null, '2026-12-19')` → `'vt-foundation-best-guess-example-2026-12-19.csv'`.
  - `localDate uses the local calendar day`: `localDate(new Date(2026, 11, 19, 23, 59)) === '2026-12-19'`, and `new Date(2026, 0, 5)` → `'2026-01-05'`.
  - `exportCsv writes the header, one line per row, and guards text`: a two-row export whose `shown` is `'+$0.05 (goes up)'` → the line holds `'+$0.05 (goes up)` and its `value` is not guarded.
  - `the copy pins match the pages`: read `site/src/components/CombinerWizardPage.astro` with whitespace collapsed, and expect it to contain `COMBINER_SIGN_OFF` and `COMBINER_MISMATCH`. Read `ModelWizardPage.astro` the same way and expect each `CARD_ASSUMPTIONS` line inside an `<li>`.
  - `the copy uses no banned or ranking word`: every string in `EXPORT_WORDS`, `SECTION` and `UNIT_WORDS` fails `RANK_WORDS` and the `BANNED` list.
- [ ] **Step 2: Run** `npx vitest run site/src/scripts/results-export.test.ts`. Expected: FAIL.
- [ ] **Step 3: Implement** both modules.
- [ ] **Step 4: Run the same command.** Expected: PASS.
- [ ] **Step 5: Commit** `git commit -m "site: results export model, copy and CSV writer"`

### Task 4: The foundation page's export

**Files:**
- Create: `site/src/scripts/foundation-export.ts`, `site/src/scripts/foundation-export.test.ts`

**Interfaces:**
- Consumes: Task 3, `cardModel`, `OMISSION_FACTS`, `NOT_LAW_NOTE`, `FOUNDATION_YEARS`.
- Produces: `export interface FoundationExportInput { result: FoundationResult; blank: ReadonlySet<string>; example: boolean; modeLabel: string; district: { name: string; budgetYear: string } | null; entered: ReadonlyArray<{ label: string; value: string | null }>; madeOn: string; pageUrl: string; fiscalYear: number | null }` and `export function foundationExport(input: FoundationExportInput): ResultsExport`. `readFirst` is `[NOT_LAW_NOTE, topLine?]`.

- [ ] **Step 1: Write the failing tests** (fixtures from Task 2):
  - `has eight rows for each of the five years in the new-formula section`: `rows.filter(r => r.section === SECTION.newFormula)` has length 40, and the years in order are `2030`×8 … `2034`×8.
  - `every value has a number beside it on the page`: over `build()`, `build({ boxes: { fy2025Spending: null, statewideRate: null, supplementalYield: null } })` with those three boxes blank, `build({ series: null })`, `build({ foundationSet: withUnverified(<key>) })`, and the example option. For every row, `row.value === '' || showsNumber(row.shown)`, and the same for `low` and `high`. It is one way only: a text row such as `Made on 2026-12-19` shows digits and has no value.
  - `exports no digit from a card blocked by one unverified number`: every new-formula row's `shown + value + low + high` fails `/\d/`, and `readFirst` contains `'These numbers are not checked yet.'`.
  - `says what the card leaves out, in order, with its direction words`: the `leftOut` rows' `shown` equal `OMISSION_FACTS.map(o => o.text)`, and their `direction` equal `DIRECTION_WORDS[o.direction]`.
  - `lists each law once with its statute and the day it was checked`: with `build({ foundationSet: loadParameterFile(FOUNDATION_FILE) })`, the `laws` rows' measures are unique and every status is `checked 2026-12-17`.
  - `guards a typed box that starts like a formula`: entered `{ label: 'Small school name', value: '=HYPERLINK("x")' }` → `exportCsv` holds `'=HYPERLINK(""x"")` inside quotes.
  - `names the district, or says the numbers were typed in`: `district: null` → `About this file` row `District` with shown `None: the numbers were typed in`.
- [ ] **Step 2: Run** `npx vitest run site/src/scripts/foundation-export.test.ts`. Expected: FAIL.
- [ ] **Step 3: Implement `foundationExport`.** For each year, call `cardModel(result, year, blank, { example })` and `cardNodes(result, year)`, then `cardRows(..., { ids: all six, rates: true, labels: MODEL_CARD_LABELS })`. Laws come from `lawRows(FOUNDATION_YEARS.flatMap(y => result.rootsFor(y)))`.
- [ ] **Step 4: Run it.** Expected: PASS.
- [ ] **Step 5: Commit** `git commit -m "site: foundation page export rows"`

### Task 5: The combiner's export

**Files:**
- Create: `site/src/scripts/combiner-export.fixtures.ts`, `site/src/scripts/combiner-export.ts`, `site/src/scripts/combiner-export.test.ts`

**Interfaces:**
- Consumes: Task 3, `resultTableView`, `rateText`, `changeText`, `nameOf`, `plainText`, `blockerList`, `admScale`, `studentsFactLabel`, `lowerNotice`, `shownTownsText`, `compareRows`, `COMBINER_CARD_LABELS`, `COMBINER_CARD_OPTIONS`, `cardModel`, `cardNodes`.
- Produces:
  - `export interface CombinerExportInput { data: CombinerData; result: CombinerResult; mode: CountMode; picks: readonly string[]; leftOut: string | null; towns: readonly CombinerPickerTown[]; ticks: ReadonlySet<string>; foundation: CombinerFoundation | null; blank: ReadonlySet<string>; entered: ReadonlyArray<{ label: string; value: string | null; note?: string }>; shareUrl: string; madeOn: string }`
  - `export function combinerExport(input: CombinerExportInput): ResultsExport`
  - `export function combinerExportWhy(source: StripSource): string | null` (null when `source.kind === 'ran'`)
  - Fixtures: `EXPORT_DATA: CombinerData`, with two usable districts (`ud/ready`, `ud/ready-2`), one that can run only on lower limits (`ud/low40`), and a town taxed by two districts (`town/blend`, listed by `ud/ready` and `ud/ready-2`). Each town has `cla: 1` and `published_homestead_rate: 1.5`. Also `exportRun(over?: { lowerLimits?: boolean; districts?: string[] }): { result; towns; foundation }` (through `planCombiner` → `runCombiner` → `pickerTowns` → `foundationForTowns`, with `{ fy2025Spending: 15_000_000, statewideRate: 1.0, supplementalYield: 10_000 }` and `exampleDeflator()`). Model it on `combiner-lower-limit.test.ts:55-160`. Check that the `blend` town gets a reason from the engine, and if it does not, pick a shape that does.

- [ ] **Step 1: Write the failing tests**:
  - `town rows follow the Result table: ticked towns and every town with a reason, in result order`: the measures of `towns` rows for `Rate if combined` list `resultTableView(result.towns, towns, ticks).rows` by name. Unticking `town/ready-2` drops its rows. `town/blend` keeps its row.
  - `writes no Rate today or Change row when no town shown has a rate today`.
  - `a town that cannot be worked out has no value, says not worked out, and gives the reason in names`: the `town/blend` row has `value === ''` and `shown === 'not worked out'`, and its `note` fails `/\b(ud|town)\//`.
  - `marks every pooled rate as a lower limit estimate when the switch is on`: `exportRun({ lowerLimits: true, districts: ['ud/ready', 'ud/low40'] })`. Every `Rate if combined` row with a value has `status === 'lower limit estimate'`, and `readFirst` contains `resultNotice(result.lowerLimits)`.
  - `never exports the published rate`: no row's `measure` matches `/published/i`, and no row's `value` is `'1.5'` or `'1.5000'`.
  - `every value has a number beside it on the page`: the Task 4 invariant, over the published run, the lower-limit run, a run with the `combiner-fyield` box blank, and one with no foundation (`foundation: null`, giving no new-formula rows).
  - `new-formula rows: three district lines and five per ticked town, for each year`: `rows.filter(section === newFormula).length === 5 * (3 + 5 * ticked)`.
  - `reads first what the Result step warns`: `readFirst[0] === COMBINER_MISMATCH` and `readFirst[1] === COMBINER_SIGN_OFF`.
  - `combinerExportWhy says why there is nothing to export`: `too_few` → `MIN_DISTRICTS_MESSAGE`; `input` → `EXPORT_WORDS.whyInput`; `missing` → its message; `ran` → `null`.
  - `uses no ranking word in any string`: every string in the export fails `RANK_WORDS`.
- [ ] **Step 2: Run** `npx vitest run site/src/scripts/combiner-export.test.ts`. Expected: FAIL.
- [ ] **Step 3: Implement `combinerExport`.** Each table's rows use the page's own text function for `shown` (`rateText(row.pooled)` with node `row.pooled.billedRate`; `changeText(row)`; `formatValue(row.cla, 'ratio')` or `none on file`). The district facts use `formatValue(node.value, node.unit)`.
- [ ] **Step 4: Run it.** Expected: PASS.
- [ ] **Step 5: Commit** `git commit -m "site: combiner export rows"`

### Task 6: The printable summary

**Files:**
- Create: `site/src/scripts/results-summary.ts`, `site/src/scripts/results-summary.test.ts`

**Interfaces:**
- Consumes: `ResultsExport`, `SECTION`, `EXPORT_WORDS`, `esc` (`wizard/math-view.ts`).
- Produces: `export function summaryMarkup(exp: ResultsExport, focusYear: FoundationYear): string`. In order it draws: an `<h1>` title and the made-on line; a read-first box (`exp.readFirst`); for the combiner, the districts' names and three facts (students counted, weighted students, spending per weighted student, combined); the town table (Town | District today | Rate if combined | Common level of appraisal, plus Rate today and Change when present), where a rate whose status is not `computed` reads `"<shown> (<status>)"`; the new-formula lines and per-town table for `focusYear` only, with the line `The spreadsheet file has 2030 to 2034.`; `What we assumed` as `label: shown` lines; `What is missing`; `Left out of these numbers`; `Laws and sources` as one compact list; the footer line.

- [ ] **Step 1: Write the failing tests** (exports from the Task 4 and 5 fixtures):
  - `escapes every text`: a district named `<b>X</b>` appears as `&lt;b&gt;X&lt;/b&gt;`.
  - `puts the read-first box before any number`: the index of the read-first box is lower than the index of the first `/\$\d/`.
  - `shows only the slider's year of the new formula`: with `focusYear` 2032, the markup contains no `>2030<`, `>2031<`, `>2033<` or `>2034<` cell, and contains `2032`.
  - `says the status beside a rate that is not plainly computed`: in the lower-limit run, `/\$\d\.\d{4} \(lower limit estimate\)/`.
  - `holds no number that is not in the export`: every `/\$?[\d,]+(\.\d+)?/` token in the markup's text (tags stripped) appears in `exp.title`, `exp.madeOn`, `exp.readFirst`, some row's `shown` or `year`, or the fixed line `The spreadsheet file has 2030 to 2034.`.
  - `uses no banned or ranking word`.
- [ ] **Step 2: Run** `npx vitest run site/src/scripts/results-summary.test.ts`. Expected: FAIL.
- [ ] **Step 3: Implement `summaryMarkup`** with semantic tables (`<th scope>`), the same classes for both pages, and no inline style.
- [ ] **Step 4: Run it.** Expected: PASS.
- [ ] **Step 5: Commit** `git commit -m "site: printable results summary"`

### Task 7: Analytics event

**Files:**
- Modify: `site/src/lib/track.ts` (`EventMap.results_exported: { format: 'csv' | 'summary' }`, `EVENT_NAME_SET`), `docs/analytics.md` (section 1 table row: ``| `results_exported` | `format` (`csv` or `summary`), `page` | The reader downloads the spreadsheet file or prints the summary on the combiner or the foundation page. Every click counts. |``)
- Test: `site/src/lib/track.test.ts` (no edit: its `it.each` over `EVENT_NAMES` checks the doc row), `site/src/lib/track-guardrail.test.ts` (no edit)

- [ ] **Step 1: Add the key to `EventMap` only.** Run `npm run typecheck`. Expected: FAIL (the `EVENT_NAME_SET` property is missing).
- [ ] **Step 2: Add it to `EVENT_NAME_SET`.** Run `npx vitest run site/src/lib/track.test.ts`. Expected: FAIL, `has a table row for results_exported`.
- [ ] **Step 3: Add the doc row.** Run it again. Expected: PASS.
- [ ] **Step 4: Commit** `git commit -m "site: results_exported event"`

### Task 8: DOM glue, markup and print rules

**Files:**
- Create: `site/src/scripts/results-export-dom.ts`, `site/src/scripts/results-export-dom.test.ts`, `site/src/components/ResultsExportTools.astro`, `site/src/components/ResultsSummaryHost.astro`, `site/src/styles/results-export.css`, `site/src/scripts/results-export-print.test.ts`

**Interfaces:**
- Produces:
  - `downloadCsv(text: string, fileName: string, deps: { createUrl(b: Blob): string; revokeUrl(u: string): void; doc: { createElement(tag: 'a'): { href: string; download: string; click(): void; remove(): void }; body: { append(n: unknown): void } } }): void`
  - `printSummary(markup: string, title: string, doc: SummaryDoc, win: { print(): void; addEventListener(type: 'beforeprint' | 'afterprint', fn: () => void): void }): void`, where `SummaryDoc = { title: string; documentElement: { dataset: Record<string, string | undefined> }; getElementById(id: 'results-summary'): { innerHTML: string; hidden: boolean } | null }`. It sets `armed = true`, fills the host, unhides it, sets `dataset.print = 'summary'`, swaps the title, and calls `win.print()`. On `afterprint` it puts everything back. A `beforeprint` that arrives while not armed clears summary mode first.
  - `setExportState(root: ParentNode, why: string | null): void`: every `[data-results-export] button` gets `disabled = why !== null`, and every `[data-export-why]` gets `textContent = why ?? ''` and `hidden = why === null`.
  - Markup: `<div class="results-export" data-results-export><button type="button" data-export="csv">…</button> <button type="button" data-export="summary">…</button><p class="field-help">help</p><p class="field-help" data-export-why hidden></p></div>`. Host: `<section id="results-summary" class="results-summary" aria-hidden="true" hidden></section>`.
- [ ] **Step 1: Write the failing tests** (`results-export-dom.test.ts`, fakes only):
  - `downloadCsv makes a CSV blob, clicks a link named for the file, and lets the URL go`: the Blob has type `text/csv;charset=utf-8`, and `await blob.text()` equals `text`. The anchor's `download === fileName`, `click` was called once, and `revokeUrl` received the URL.
  - `printSummary fills the host, prints, then puts the page back`: during `print()`, `dataset.print === 'summary'`, `host.hidden === false` and the title is swapped. After firing `afterprint`, all three are restored and `host.innerHTML === ''`.
  - `a print the button did not start prints the whole page`: call `printSummary` without firing `afterprint`, then fire `beforeprint` a second time with no button press. Expected: `dataset.print` is undefined and `host.hidden === true`.
  - `setExportState turns the buttons off and says why`.
- [ ] **Step 2: Write the failing CSS test** `results-export-print.test.ts` (read the CSS as text, like `combiner-print.test.ts`):
  - `shows the summary only in summary print mode`: inside `@media print`, `html[data-print='summary'] main > :not(#results-summary)` and the site header, nav, skip link, suggest-edit and footer are `display: none`. Outside `html[data-print='summary']`, no rule shows `#results-summary`.
  - `keeps the export buttons off paper`: `.results-export` is `display: none` in print.
  - `is loaded only by the components that use it`: `ResultsExportTools.astro` imports `../styles/results-export.css`, and `ModelWizardPage.astro` does not import it directly.
- [ ] **Step 3: Run** `npx vitest run site/src/scripts/results-export-dom.test.ts site/src/scripts/results-export-print.test.ts`. Expected: FAIL.
- [ ] **Step 4: Implement** the module, both components and the CSS. Summary print styles: base font size 10.5pt, tables full width, `break-inside: avoid` on rows, `break-after: avoid` on headings.
- [ ] **Step 5: Run it.** Expected: PASS.
- [ ] **Step 6: Commit** `git commit -m "site: results export DOM glue, markup and summary print mode"`

### Task 9: Wire both pages

**Files:**
- Modify: `site/src/components/CombinerWizardPage.astro`, `site/src/components/ModelWizardPage.astro`, `site/src/scripts/combiner-tool.ts`, `site/src/scripts/wizard/model-page.ts`
- Test: `site/src/scripts/combiner-page-source.test.ts` (new `it`s), `site/src/scripts/wizard/model-page-source.test.ts` (new `it`s), `site/src/scripts/wizard/built-model-pages.test.ts` (new `it`s)

**Interfaces:**
- Consumes: everything above.
- Combiner: the host is the first child inside `<Base>`. There is one `<ResultsExportTools />` right after the Result panel's `.share-tools` and one at the end of the compare panel. In `combiner-tool.ts`, one delegated `click` listener on `root` for `[data-export]` builds `combinerExport({...})` from the closure state at that moment (`blank` = `blankBoxes(COMBINER_STEP_SET.allBoxes, valueOf, () => true)`; `entered` = `COMBINER_STEP_SET.allBoxes` through the island's own `valueOf`, labelled by `maps.boxLabel` (`maps` is the island's `makeCombinerMaps` result, line 818), with `note: EXPORT_WORDS.estimateNote` on `combiner-poverty` / `combiner-el` when `readState().povertyEstimate` / `elEstimate` is true; `shareUrl` from `shareCombinerUrl`; `madeOn` from `localDate(new Date())`). For `csv` it calls `downloadCsv(exportCsv(exp), exportFileName(...), …)`. For `summary` it calls `printSummary(summaryMarkup(exp, yearFromSlider(slider?.value ?? '')), summaryTitle(...), document, window)`. Then it calls `track('results_exported', { format }, { page: 'combiner' })`. `setExportState(root, combinerExportWhy(source))` runs at the end of `setNoRun` and `setRan`, the only two places that set `source`. (`renderResult` has early returns, so its end is not reached on every path.)
- Foundation: host and tools are inside `{page === 'foundation_best_guess' && …}`, with the tools at the end of the compare panel after `<FoundationCard />`. In `model-page.ts`, inside `mount()`, the same delegated listener runs only when `root.querySelector('[data-results-export]')` exists. It builds `foundationExport({...})` from `last.compare`, `blankBoxes(set.allBoxes, valueOf, applies)`, `parseMode(...).kind === 'example'`, the mode select's selected option text, `#load-entity` and `#load-year` selected texts (or `null` when empty), `set.allBoxes` labelled by `MODEL_MAPS.boxLabel`, and `location.origin + location.pathname`. It tracks with `{ page: 'foundation_best_guess' }`. `setExportState` runs in `drawCard` (why `null`) and `onClear` (`EXPORT_WORDS.whyNoCard`).

- [ ] **Step 1: Write the failing source pins:**
  - Combiner: `has the export tools on Result and on the new formula step, and the summary host once`: `panels(src).get('result')` and `.get('compare')` each contain `<ResultsExportTools`, and `src` contains exactly one `<ResultsSummaryHost`.
  - Combiner: `tracks an export by format with the combiner page`: `combiner-tool.ts` contains `track('results_exported', { format }, { page: 'combiner' })` exactly once.
  - Combiner: `sets the export state wherever the source changes`: the bodies of `setNoRun` and `setRan` (brace-matched, as the analytics skill describes) each contain `setExportState(root, combinerExportWhy(source))`.
  - Model: `renders the export only on the foundation page`: in `ModelWizardPage.astro`, both components sit inside a `page === 'foundation_best_guess'` guard.
  - Model: `tracks an export with the foundation page`: `model-page.ts` contains `track('results_exported', { format }, { page: 'foundation_best_guess' })`.
  - Built pages (skip until built): `/model/foundation/` has `data-results-export` and `id="results-summary"`; `/model/` has neither.
- [ ] **Step 2: Run them.** Expected: FAIL.
- [ ] **Step 3: Wire the pages.**
- [ ] **Step 4: Run** `npx vitest run site/src/scripts`. Expected: PASS. The old `combiner-page-source`, `combiner-copy`, `combiner-print`, `model-page-source` and `built-model-pages` tests pass with no edits.
- [ ] **Step 5: Commit** `git commit -m "site: export buttons on the combiner and foundation pages"`

### Task 10: Parity, browser walk, docs

**Files:**
- Modify: `docs/follow-ups.md` (a `## Results export` section: Item / Where / Options, with the open `OWNER:` items still unanswered), `site/src/pages/faq/…` only if the owner asks (not by default)

- [ ] **Step 1: Run the full chain:** `npm run build:data && npm run typecheck && npx vitest run && npm run validate && (cd site && npm run build && npm run check)`. Expected: all pass. Record the vitest count beside main's.
- [ ] **Step 2: Parity against main.** Make a detached worktree of `origin/main` (symlink `node_modules`), then `npm run build:data` and `cd site && npm run build` there. Then:
  - `sha256sum` of `dist/ltwadm-error/fy2026-town-rates.csv` must match on both sides.
  - `dist/model/index.html` must be identical after `sed -E 's/_astro\/[^"]+/_astro\/X/g'` on both sides (a shared CSS bundle name may change; say so if it does).
  - List every other changed HTML file. Expected: only `combiner/index.html` and `model/foundation/index.html`.
- [ ] **Step 3: Browser walk** (`astro preview` or `dist` served; stub `window.posthog` per the analytics skill: `new_tab('about:blank')`, `Page.addScriptToEvaluateOnNewDocument`, then `goto_url`). Allow downloads with `cdp('Browser.setDownloadBehavior', behavior='allow', downloadPath='/workspace/scratch/results-export-dl')`.
  - Combiner, group 11 (lowest counts off): on Result, click CSV. The file is named `vt-combine-districts-fy2026-<today>.csv`, starts with a BOM, has 12 columns, and every `Rate if combined` value matches the table cell. Turn lowest counts on and export again: `lower limit estimate` is on every pooled rate.
  - Combiner: stub `window.print = () => { window.__printed = document.documentElement.dataset.print }`. Click Print a summary, then `cdp('Emulation.setEmulatedMedia', media='print')` and take a screenshot. Only the summary shows, on one page for group 11, and `__printed === 'summary'`. Dispatch `afterprint`, clear the emulation, and take a screenshot: the page is back.
  - Foundation: load a district on Live FY2026 and go to the last step. Click CSV: 40 new-formula rows, and the slider year's lines match the card. Move the slider to 2031 and print: the summary shows 2031.
  - Both pages: `window.__ph` holds `results_exported` with only `format` and `page`, and no typed number (type `12345` into a box and search `JSON.stringify(window.__ph)` for it).
  - 390 px width: the buttons wrap and nothing overflows.
- [ ] **Step 4: Commit** the follow-ups section, rerun typecheck and vitest, and open the PR (`vt-open-pull-request` skill).

---

## Risks

- **One page is a target, not a promise.** Group 2 on lowest counts has 21 towns, and its summary will run onto a second page. The CSS keeps rows whole and headings with their tables, but it does not shrink type below 10.5pt (`OWNER:` Q6).
- **`afterprint` timing.** Some browsers fire `afterprint` before the print dialog closes, or never fire it (mobile Safari). The `beforeprint` "not armed" guard (Review Focus 5) covers a later Ctrl+P. On a phone the summary may not print as one page.
- **The `csvNumber` digit table copies `formatValue`'s options.** The Task 1 equality test catches drift, but only for the units it lists. A new `Unit` needs a row added there, and `UNIT_WORDS`'s `Record<Unit, string>` type forces the word.
- **`cardModel` refactor (Task 2).** It touches the card both pages draw. The 65 existing card tests (50 in `foundation-card.test.ts`, 15 in `foundation-card-options.test.ts`) are the proof that nothing moved, so run them before and after.
- **Large file in the browser.** 21 towns × 5 years × 5 rows plus the rest is under 1,000 lines, so it is fine.
- **The sign-off sentence is stale.** The Result notice says "A person has not yet signed off on that check", but `fy2026.yaml` is countersigned (handoff: 2026-11-25). The export copies the page word for word, so it repeats the stale words until the owner changes the page (`OWNER:` Q2). `combiner-page-source.test.ts` pins that sentence as owner-only.
- **Shared CSS on `/model/`.** Astro may put `results-export.css` into a bundle that `/model/` also loads, even though `/model/` never renders the component. Task 10 step 2 states the HTML check with asset names masked.
- **No share link on `/model/foundation/`.** The foundation summary can name the district and every box, but cannot link back to the same choices (`OWNER:` Q4).

## Open questions for the owner

- **OWNER: Q1.** Should the combiner's CSV and summary list only the towns ticked in "Which towns do you want to see?" (this plan: yes, so they match the table), or every town in the group?
- **OWNER: Q2.** The Result step says "A person has not yet signed off on that check" about the FY2026 numbers, but `fy2026.yaml` was countersigned on 2026-11-25. The export copies the page. Do you want to change that sentence (only you may)? If so, the export follows automatically.
- **OWNER: Q3.** Is a new PostHog event `results_exported` (`format`: `csv` or `summary`, plus `page`) OK? It is ids only. Without it, nobody can tell whether anyone uses the export.
- **OWNER: Q4.** `/model/foundation/` has no "Copy shareable link" (it lives on the Result step the page drops; already a follow-up, `docs/follow-ups.md:138`, and `built-model-pages.test.ts:142` / `model-page-source.test.ts:105` pin its absence), so its summary cannot link back to the choices. Add a share link to that page as separate work, or leave it?
- **OWNER: Q5.** Add the same buttons to `/model/` (Funding & Taxes) later? This plan keeps `/model/` unchanged.
- **OWNER: Q6.** For long groups (up to 21 towns), is a summary that runs onto a second page OK, or should it cap the town table (for example, the first 10 towns plus "the rest are in the spreadsheet file")?
- **OWNER: Q7.** Should the foundation export also list today's-law figures from the earlier steps (weighted students, spending per weighted student)? This plan exports only the new-formula card, what it leaves out, and the boxes.
- **OWNER: Q8.** Long format (one line per figure, like the group compare CSV) or a wide table (one line per town)? Long format holds everything in one file. Wide is easier to read for the town rates alone.

## Self-review

| Requirement | Task |
|---|---|
| CSV for `/combiner/` | 3, 5, 8, 9 |
| CSV for `/model/foundation/` | 3, 4, 8, 9 |
| Printable one-page summary for both | 6, 8, 9 |
| PDF route | decision 1; help copy (Task 3); browser walk (Task 10) |
| Estimates and lower limits shown | `nodeRow` status (3); lower-limit test (5); summary status words (6) |
| Blocked / not computable values never shown as numbers | decision 3; invariant tests (4, 5); blocked card test (3, 4) |
| Unverified parameters | card blocked rows (3, 4); law rows `not checked yet` (3) |
| Sources and citations | `lawRows` (3, 4); data sources (5) |
| Parameter year and status | About rows: mode label (4), `School year` and sign-off sentence (5) |
| File names | `exportFileName` (3) |
| Reuse of existing code | `csvField` moved (1); `cardModel` / `cardNodes` (2); page formatters (5) |
| Plain-language copy | Task 3 copy module and reading-level tests |
| Analytics | Task 7 |
| `/model/` unchanged | Task 9 built-page test; Task 10 parity |
