# Printable report pages and CSV export for /combiner/ and /model/foundation/: Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A merger study committee member who has worked a what-if on `/combiner/` or `/model/foundation/` can (1) download every figure as one CSV file, (2) open a printable report page, `/combiner/report/` or `/model/foundation/report/`, that rebuilds the same what-if from its link and prints on US Letter, and (3) copy a link that reopens it.

**Architecture:** Each report page is a static Astro page that loads the same generated JSON as its wizard page, decodes the share-link params from `location.search`, rebuilds the scenario with the same pure code the wizard uses (`planCombiner` → `runCombiner` → `foundationForTowns`; a `computeModel` lifted out of `model-tool.ts`'s `recompute()`), and draws a report from one `ReportModel`. The CSV is drawn from the same `ReportModel` type, built from the live page's own objects at click time. A number reaches either output only when the page's own text shows a number for that figure. No engine change, no server, no PDF library: "Save as PDF" in the browser's print window makes the PDF.

**Tech Stack:** TypeScript, Astro 7 (static output), vitest (node environment, no DOM), the `model` and `site` npm workspaces.

**Spec:** this plan. The owner's rulings are in `/workspace/scratch/pr154-decisions.md` (settled 2026-12-19) and copied in full under "Decisions" below, so this file stands alone. The gap comes from the "Exportable reports and visualizations" row of `docs/aoe-rfp-gap-analysis.md` (PR #148). Parts of the sibling plan PR #156 (`docs/superpowers/plans/2026-12-19-results-export.md`, branch `plan/results-export`) are folded in where the owner said so (Q3, Q9, Q10, Q11, Q12); #156 is closed by the parent.

**Branch for the build:** `feat/report-pages-and-csv`, cut from `origin/main` after this plan merges. Worktree `/workspace/scratch/wt-exports`. `node_modules` per entry (a real directory of links, never a whole-folder symlink; `node_modules/@vt-budget/{model,site,tools}` → this worktree's `model`, `site`, `tools`), then `npm run build:data`.

---

## Decisions (copied from `/workspace/scratch/pr154-decisions.md`)

Round 1
- Q0. These are #154's questions. #155 (the 78 districts) gets its own round later.
- Q1. **A custom-built printable report page** (not a "print a summary" mode of the live page, not just shorter print CSS).
- Q2. CSV: one long file, one line per figure, section column (12 columns, like the group compare CSV).
- Q3. CSV lists every town in the result; the printed report lists only the ticked towns, with "Showing N of M towns".
- Q4. **Buttons go in the Result step** (combiner Result step; foundation page's last step). `/model/` is out of scope.
- Q5. Foundation share link goes in the CSV and the report; a "Copy shareable link" button on /model/foundation/ is a later, separate PR.
- Q6. One PostHog event `results_exported` (format, page only).
- Q7. UTF-8 BOM on these two new CSV downloads only; LTWADM and compare CSVs stay byte-identical.
- Q8. New plain status words for the exports only; the math box's STATUS_LABEL is unchanged (math-baseline hash must not move).
- Q9. Carry over #156's test: a number goes into an export only when the page's own text shows a number for that figure, across every tree-matrix / test scenario.
- Q10. Neutralise typed text that starts like a spreadsheet formula (`=`, `+`, `-`, `@`) in the CSV.
- Q11. Long groups (group 2, 21 towns) may run onto a second printed page; don't cap the table.
- Q12. Exports tag each lower-limit row ("lower limit estimate"). Tagging the on-page town table is a follow-up, not this plan.
- Q13. Close #156 once its parts are folded into #154.
- Q14. The stale Result-step sentence ("A person has not yet signed off on that check"; FY2026 was countersigned 2026-11-25) is fixed in its own small PR, not in this plan.

Round 2 (report page)
- Q15. Two new pages, `/combiner/report/` and `/model/foundation/report/`. Each rebuilds the scenario from the same URL params the share link uses and recomputes in the browser with the same engine.
- Q16. Wire the foundation page's choices into the URL now (reuse `site/src/scripts/share-link.ts` fields), because the report needs them; still no "Copy shareable link" button. Update the two tests that pin the absence of a share link on that page, and say so.
- Q17. Result step gets three buttons: "Open printable report" (new tab), "Download CSV", "Copy link".
- Q18. If the combiner link (`site/src/scripts/combiner-share.ts`) does not already carry the ticked towns, add a short URL param for them; old links without it show every town.
- Q19. Report contents, in order: (1) title, date made, tax year and its status (e.g. "FY2028: estimates, not law yet"); (2) districts combined; (3) headline result (pooled rate; foundation figure on the foundation report); (4) town table, ticked towns only, each figure with its status word (estimate / lower limit / blocked + reason); (5) what you typed, kept apart from State figures; (6) State figures and the laws they come from; (7) what this leaves out (caveats, assumptions); (8) sources; (9) link back that reopens the scenario.
- Q20. US Letter portrait, plain black on white, small site name + URL header, page numbers footer, no logo; aim for one page, long groups may run to page 2; an on-page "Print or save as PDF" button hidden in print.
- Q21. Both report pages `noindex`.
- Q22. Analytics: the one `results_exported` event with format `csv` | `report` | `print` and page. `report` fires when the report opens; `print` when its print button is pressed.
- Q23. The report always prints the data build date and the parameter file's status, and says "worked out on today's data" when the year's status differs from what the link was made under. No freezing of old numbers.
- Q24. The Q14 fix runs now in parallel.

### How this plan reads three of them

- **Q17 on the foundation page.** Q5 and Q16 keep "Copy shareable link" off `/model/foundation/` for now, so its last step gets two buttons ("Open printable report", "Download CSV"). The combiner's third button is the "Copy shareable link" button already on its Result step (`CombinerWizardPage.astro:415-418`); it keeps its id and words (the combiner page-source pins list `combiner-share`), and its link now carries the ticked towns (Q18).
- **Q19 (2) and (4) on the foundation report.** That page has one district and one town, so (2) is "District loaded" (or "No district loaded") and (4) is the new-formula card's lines for 2030 to 2034, one row per line, each with its status word.
- **Q19 on the combiner's new-formula step.** Q19 lists no new-formula section for the combiner report. The CSV carries all five years of step 9; the report's "What this leaves out" says so when step 9 ran.

## Facts established from the code (on `origin/main` at `ce85cf2`)

1. **The combiner link does not carry the ticked towns.** `CombinerShareState` (`site/src/scripts/combiner-share.ts:22-56`) has year, districts, the ten text boxes, two estimate flags, the three step 9 boxes and `lowerLimits`; the URL params are `y`, `d`, the `TEXT_FIELDS` params, `poverty_est`, `el_est`, `lower`, `frate`, `fyield`, `fy2025` (`:84-113`). Ticks live only in the island: `let ticks = new Set<string>()` (`combiner-tool.ts:833`), carried over on each run by `carryTicks` (`combiner-strips.ts:187-190`; `combiner-tool.ts:874-881`), where a town new to the list starts ticked and a town with a reason is never ticked (`wizard/town-picker.ts:24-27`). The share button encodes `readState()` only (`combiner-tool.ts:1507-1524`). Every town slug in `site/src/generated/combiner.json` starts `town/` (260 of 260), none holds a comma, the longest is 23 characters. **So Q18 applies:** a new `t` param (Task 3).
2. **`/model/foundation/` already reads a share link; it just cannot make one.** The page runs the same island as `/model/` (`ModelWizardPage.astro:670-689`): on load `decodeScenario(location.search)` fills the boxes and `est` / `est_low` become estimates (`model-tool.ts:1547-1569`), then `applyYearPrefills()` fills a blank statewide average and statewide rate (`:1128-1170`). A link is made only by the `#share-link` click handler (`model-tool.ts:1518-1540`: `shareUrl(base, readScenario(), new Set(estimates.keys()), lowerLimitIds)`), and that button sits in the Result panel (`ModelWizardPage.astro:532-535`), which this page drops (`DROPPED.foundation_best_guess = ['result']`, `wizard/page-steps.ts:36-39`). `readScenario()` (`model-tool.ts:711-720`) reads every `SHARE_FIELDS` id (`share-link.ts:39-67`), the card's three boxes included, so a link is complete except for `prior-year-membership`, which is read only while `membership.hold_harmless_applies` is true (`model-tool.ts:935-937`) and that is `false` in all four main files (fy2025 to fy2028). The estimate flags exist only in the island's private `estimates` map (`model-tool.ts:851`, set at `:1226`, `:1303`, `:1565`, `:1568`), not in the DOM. **So Q16 needs a small seam on `ModelTool`** (Task 6).
3. **The two tests that pin "no share link" on that page:** `site/src/scripts/wizard/built-model-pages.test.ts:141-145` (`it('has no shareable link and no look-ahead line')`: the built page has no `share-link` or `share-status` id and no "Want to look ahead?") and `site/src/scripts/wizard/model-page-source.test.ts:100-106` (the Result holder holds `summary`, `blockers`, `walkthrough`, no look-ahead line, and `not.toContain('share-link')`, with the comment "No shareable link on a page without Result (docs/follow-ups.md)"). How they change is in Task 7: names and comments say "no Copy shareable link **button**"; every existing assertion stays; one positive assertion is added.
4. **How the wizard pages get their data, which the report pages copy.** Generated JSON is imported in the component's frontmatter and handed to the island through `define:vars` window globals: the combiner imports `combiner.json`, `parameters.json`, `resolved-adm.json` (only `fy2025Slice` of it) and `deflator.json` (only `trimDeflator(…, 2025)`) (`CombinerWizardPage.astro:20-23,36-40,489-494`) and starts `initCombinerTool(window.__VT_PARAMETERS__, window.__VT_COMBINER__, { spending, series })` (`:511-518`). The model page imports `parameters`, `resolved-adm`, `combiner`, `aoe-counts`, `deflator` (`ModelWizardPage.astro:14-18,647-653`). `parameters.json` is a list of six raw sets, each with `file`, `fiscal_year`, `status`, `unverified_count`, `note`, `parameters`, `inputs`.
5. **The combiner page's starting values, which a rebuild must repeat.** On load: `DEFAULTS = { factor: '1', act84: '0' }` fill blank boxes (`combiner-tool.ts:187,1446-1450`); then the link (`applyState`, `:751-777`); then a blank statewide average gets `nextStatewideAverage(publishedStatewideAverage(set), value, null)` and a blank statewide rate gets `nextStatewideAverage(baseRate, value, null)` (`:1483-1494`). On every draw, untouched boxes follow the picks: density from `combinedDensity(ready, data)?.density2020` (`:644-650`), a ticked estimate box from `combinedSubgroupEstimate(ready, data, kind).sum` (`:679-695`), the FY2025 box from `fy2025Fill(touched, combinerFy2025(ready, spending), n)` (`:796-800`). Step 9 is `foundationForTowns(result, { boxes: combinerBoxValues(read, baseRate), series })` (`:994-996`).
6. **The foundation page's math is one closure.** `recompute()` (`model-tool.ts:891-1119`) picks the parameter set from the mode, builds the context, membership, spending, `townRate` and `buildFoundation`, then draws. It reads boxes through `numberField` / `textField` (`:693-705`) and `estimates`. `site/src/scripts/wizard/tree-matrix.ts` already mirrors that block for tests (its header says so) and `treeMatrix()` is the scenario list `math-baseline.test.ts` walks.
7. **`/model/` and `/model/foundation/` share one script file and one CSS file.** In a built `dist` (`/workspace/scratch/wt-act169-labels/site/dist`, today): both pages load `/_astro/ModelWizardPage.astro_astro_type_script_index_0_lang.D1XPp4BI.js` and `/_astro/ModelWizardPage.BqP4F6jt.css`. Any edit to a module that script imports renames the file, and `/model/index.html` names it. See OWNER Q1.
8. **noindex.** `Base.astro` prints `<meta name="robots" content="noindex">` when `!indexing.index || !origin` (`Base.astro:25,30,76`), from `indexingFor(path)` in `site/src/lib/indexing.mjs:40-56`, which `astro.config.mjs` also uses to filter the sitemap. Adding the two paths there marks both pages noindex and keeps them out of the sitemap.
9. **Print CSS today.** `styles/wizard.css:872` prints every step and hides the bar, foot, cards and tabs; `styles/combiner.css:143` (pinned by `combiner-print.test.ts`) and `styles/foundation-card.css:187` add page rules; the compare page's scoped `@media print` hides the site chrome with `:global(.site-header), :global(.site-nav), :global(.skip-link), :global(.suggest-edit)` (`pages/groupings/[number]/compare.astro:414-421`). No file uses `@page` yet.
10. **Where the buttons go.** Combiner Result step: `CombinerWizardPage.astro:380-430`; the `.share-tools` row with `#combiner-share` is `:415-418`, under the town table (`#combiner-towns`, `:413`). Foundation last step: the compare panel `ModelWizardPage.astro:552-562`, after `<FoundationCard />` (`:560`), inside `{hasStep('compare') && …}`, which `/model/` renders too.
11. **Data build date and parameter status in the browser (Q23).** No generated file the wizard pages load carries a build date: `combiner.json` has none and `parameters.json` has none. `coverage.json`'s `generated` is the `npm run build:data` day as `YYYY-MM-DD` (`tools/src/coverage.ts:214`, from `today` at `tools/src/cli/build-data.ts:134,198`). The report pages import it in frontmatter and pass the one string through `define:vars`. Parameter status is already in the browser: each raw set's `status` and `unverified_count`; `liveLabel` (`model-tool.ts:185-194`, private) turns them into "N numbers not checked yet" / "verified" / "draft". Today: fy2025, fy2026, fy2027 `verified`; fy2028 `draft` (0 unverified); fy2030-foundation `draft` (0 unverified); fy2030-small-sparse `draft` (2 unverified).
12. **Real-data counts** (re-run today with #156's probe, `/workspace/scratch/results-export-probe.test.ts`, FY2026, factor 1): published counts, 14 groups run and in **14 of 14** no town has a rate today, so "Rate today" and "Change" never show. Lowest counts on, 17 groups run; in **15 of 17** every worked-out pooled rate is a lower limit estimate (groups 17 and 18: worked out). The longest is **group 2 with lowest counts on: 6 districts, 21 towns**. The town rates rest on 16 distinct parameters.

## Out of scope

- A "Copy shareable link" button on `/model/foundation/` (Q5; a later PR, which closes `docs/follow-ups.md:138`).
- Tagging lower limits on the live combiner town table (Q12 follow-up).
- The stale Result-step sentence (Q14; its own PR, running now). The report never copies that sentence: it prints the parameter file's status instead.
- Any export on `/model/` (Q4).
- Freezing old numbers (Q23): a report always works the numbers out on today's data.

## Global Constraints

- No file under `model/` changes. No engine value, label, id, status or explanation changes.
- `site/dist/ltwadm-error/fy2026-town-rates.csv` and every `site/dist/data/groupings/*-compare.csv` are byte-identical to `main`.
- `site/dist/model/index.html` is byte-identical to `main` except the one hashed name of the shared script file (fact 7; OWNER Q1). Its CSS file name must not change: no CSS reaches `ModelWizardPage.astro`'s imports.
- Every other built page except `combiner/index.html` and `model/foundation/index.html` (and the two new report pages) is byte-identical after masking `_astro/` file names.
- These tests pass with **no edit**: `site/src/scripts/wizard/math-baseline.test.ts` (`BASELINE`), `site/src/scripts/combiner-default-mode.test.ts`, `model/src/combine-parity.test.ts`, `model/src/goldens.test.ts`, `site/src/scripts/combiner-print.test.ts`, `site/src/lib/ltwadm-csv.test.ts`, `tools/src/compare/csv.test.ts`, `site/src/scripts/combiner-page-source.test.ts`, `site/src/scripts/combiner-share.test.ts`, `site/src/scripts/share-link.test.ts`, `site/src/scripts/model-tool.live-sets.test.ts`, `site/src/scripts/foundation-card.test.ts`, `site/src/scripts/foundation-card-options.test.ts`, `site/src/scripts/wizard/event-page.test.ts`, `site/src/scripts/wizard/model-page-tracking.test.ts`, `site/src/scripts/wizard/district-reset.test.ts`, `site/src/scripts/combiner-tracking.test.ts`, `site/src/lib/track.test.ts`, `site/src/lib/track-guardrail.test.ts`, `site/src/lib/indexing.test.ts`. New cases go in new test files. **The only allowed edits to existing tests** are the two named in Task 7 (Q16).
- `STATUS_LABEL` and `statusLabel` (`wizard/status.ts`, `model-tool.ts:351`) do not change (Q8).
- No `savings`, rank, score, "best", "better", "worse", grade or colour for direction (README rule 3). Up and down are said the same way.
- Public words (buttons, report text, CSV `item` / `status` / `from` / `why_blank` / `note` words this plan writes) at about a 5th-grade level (AGENT.md). Engine sentences reach the reader through `plainText`, as on the page. The four kinds of blank stay distinct.
- No slug (`town/…`, `ud/…`, `su/…`) in any CSV field or report text.
- Analytics: ids and enums only. No value, URL or file text in any event property.
- vitest runs in `node` with no DOM: every decision lives in a pure function; DOM glue stays thin and is checked in a real browser (Task 12).
- The repo compiles with `exactOptionalPropertyTypes`.
- Checks: `npm run build:data`, `npm run typecheck`, `npx vitest run`, `npm run validate`, `cd site && npm run build && npm run check`.

## Review Focus

1. **A lower-limit run** (lowest counts on, 15 of 17 groups). The page's table shows a bare rate with no chip; every exported pooled rate must say "lower limit estimate", in the CSV and in the report's town table. Pinned in Task 9 (`tags every lower-limit rate in the CSV and the report`).
2. **A blocked card** (one foundation entry `verified: false` in a copied set, or no price series). The card shows `—`; no new-formula line may carry a digit, and each says why. Pinned in Tasks 9 and 10 (`exports no digit from a blocked card`).
3. **Typed text a spreadsheet would run**: a small school typed as `=HYPERLINK("x")`, the page's own `+$0.05 (goes up)`. Pinned in Task 1 (`csvText`) and Task 9.
4. **A link opened after the year's status changed** (made under `draft`, opened under `verified`): the report must say "worked out on today's data" and print both statuses. Pinned in Task 2 (`statusChange`) and Task 11.
5. **A link that cannot run** (one district, an unknown slug, a bad year, no `mode`): the report page says why in plain words, links back, draws no numbers and sends no `report` event. Pinned in Tasks 5, 6 and 11.

---

## File structure

| File | Status | Responsibility |
|---|---|---|
| `site/src/lib/csv.ts` | create | `csvField` (moved), `csvText` (formula guard), `csvNumber`, `csvDocument` (BOM) |
| `site/src/lib/ltwadm-csv.ts` | modify | import and re-export `csvField` |
| `site/src/scripts/report/report-model.ts` | create | `ReportModel`, `ReportLine`, words, `nodeLine` (the Q9 rule), `reportCsv`, `reportFilename`, `localDate`, year-status words and token |
| `site/src/scripts/report/report-links.ts` | create | report URLs and the report-only params `ps`, `district`, `filled` |
| `site/src/scripts/combiner-share.ts` | modify | optional `towns`, the `t` param |
| `site/src/scripts/report/combiner-rebuild.ts` | create | `openedCombinerState`, `rebuildCombiner` |
| `site/src/scripts/model-compute.ts` | create | `computeModel` (lifted from `recompute()`), `parametersFor` |
| `site/src/scripts/model-tool.ts` | modify | `recompute()` calls `computeModel`; `ModelTool.exportState()`; origin log |
| `site/src/scripts/report/foundation-rebuild.ts` | create | `openedFoundation`, `rebuildFoundation` |
| `site/src/scripts/report/combiner-report.ts` | create | `combinerReport()` |
| `site/src/scripts/report/foundation-report.ts` | create | `foundationReport()`, `cardNumbers()` |
| `site/src/scripts/report/report-markup.ts` | create | `reportMarkup()` (the report page body, every text escaped) |
| `site/src/scripts/report/export-dom.ts` | create | `downloadCsv`, `openReport`, over structural types |
| `site/src/scripts/report/report-page.ts` | create | report page glue: draw, print button, events |
| `site/src/scripts/report/foundation-actions.ts` | create | the foundation page's two buttons (loaded by dynamic `import()` on that page only) |
| `site/src/components/ResultsActions.astro` | create | the buttons' markup; imports `results-actions.css` |
| `site/src/styles/results-actions.css`, `site/src/styles/report.css` | create | button row; report page and its `@media print` / `@page` |
| `site/src/pages/combiner/report/index.astro`, `site/src/pages/model/foundation/report/index.astro` | create | the report pages |
| `site/src/components/CombinerWizardPage.astro`, `site/src/scripts/combiner-tool.ts` | modify | buttons on Result; ticks into the link and out of it |
| `site/src/components/ModelWizardPage.astro`, `site/src/pages/model/foundation/index.astro` | modify | a `results-actions` slot in the compare panel, filled only by the foundation page |
| `site/src/lib/indexing.mjs` | modify | the two report paths: noindex, not in the sitemap |
| `site/src/lib/track.ts`, `docs/analytics.md` | modify | `results_exported` |

---

### Task 1: Baseline and shared CSV helpers

**Files:**
- Create: `site/src/lib/csv.ts`, `site/src/lib/csv.test.ts`
- Modify: `site/src/lib/ltwadm-csv.ts:39-44` (move the `csvField` body; `import { csvField } from './csv.ts'; export { csvField };`)

**Interfaces:**
- Produces: `csvField(v: string | number | null | undefined): string` (moved word for word); `csvText(text: string): string`; `csvNumber(value: number | null, unit: Unit): string`; `csvDocument(columns: readonly string[], rows: ReadonlyArray<ReadonlyArray<string>>): string`; `BOM = '\uFEFF'`.

- [ ] **Step 1: Baseline.** `export PATH=$HOME/.local/bin:/var/lib/pn/.local/bin:$PATH`; `npm run build:data`, `npm run typecheck`, `npx vitest run`, `npm run validate`, `cd site && npm run build && npm run check`. Ledger the counts beside the plan-time run (on `ce85cf2`: 254 files passed, 1 skipped; 4,841 tests passed, 43 skipped). Copy `site/dist` to `/workspace/scratch/dist-exports-base`.
- [ ] **Step 2: Failing tests** in `csv.test.ts`:
  - `csvNumber writes the digits formatValue shows, with no $ or commas`: for each unit in `['usd','usd_per_pupil','rate_per_100','pupils','fte','ratio','multiplier','count','persons_per_square_mile','years']` and value in `[0, 1.23456, 1234567.5, 12.345, 0.98765, 13497, -0.75]`, `csvNumber(v, u) === formatValue(v, u).replace(/[$,]/g, '')` (with `-0…` normalised, next case). Pins: `csvNumber(1.23456, 'rate_per_100') === '1.2346'`, `csvNumber(1234567.5, 'usd') === '1234568'`.
  - `csvNumber writes 0.0000, not -0.0000`: `(-0.00001, 'rate_per_100')` → `'0.0000'`; `(-0.4, 'usd')` → `'0'`.
  - `csvNumber leaves null and non-finite values empty`: `null`, `NaN`, `Infinity` → `''`.
  - `csvText puts an apostrophe before text a spreadsheet would run`: `'=SUM(A1)'` → `"'=SUM(A1)"`; `'+$0.05 (goes up)'` → `"'+$0.05 (goes up)"`; `'-2'` → `"'-2"`; `'@x'` → `"'@x"`; `'\tx'` → `"'\tx"`; `'\rx'` → `"'\rx"`; `'Barre'` and `'−$0.05 (goes down)'` (U+2212) unchanged.
  - `csvDocument starts with a byte order mark, quotes fields and ends with a newline`: `csvDocument(['a','b'], [['x,y','1']]) === '\uFEFFa,b\n"x,y",1\n'`; `csvDocument(['a'], []) === '\uFEFFa\n'`.
  - `csvField` cases copied from `ltwadm-csv.test.ts:48-55`, plus `csvField('a\rb') === '"a\rb"'`.
- [ ] **Step 3:** `npx vitest run site/src/lib/csv.test.ts`: FAIL (no module).
- [ ] **Step 4: Implement.** `csvNumber` uses `Intl.NumberFormat('en-US', { …the digit options formatValue uses for that unit…, useGrouping: false })` with the per-unit table in one `const` beside a comment pointing at `model/src/node.ts:58-80`; the equality test keeps them in step. Drop a leading `-` when every digit is 0. `csvText` guards a first character in `= + - @ \t \r`. `csvDocument` = `BOM` + header + rows through `csvField`, `\n` between, trailing `\n`. Move `csvField`; `ltwadmCsv` keeps its own loop (no BOM, no guard).
- [ ] **Step 5:** `npx vitest run site/src/lib` PASS, `ltwadm-csv.test.ts` unedited. `cd site && npm run build`, then `cmp dist/ltwadm-error/fy2026-town-rates.csv /workspace/scratch/dist-exports-base/ltwadm-error/fy2026-town-rates.csv` prints nothing.
- [ ] **Step 6: Commit** `site: shared CSV helpers (csvField moved, formula guard, BOM)`.

### Task 2: The report model, its words and the CSV writer

**Files:**
- Create: `site/src/scripts/report/report-model.ts`, `site/src/scripts/report/report-model.test.ts`

**Interfaces:**
- Consumes: Task 1; `CalcNode`, `NodeStatus`, `Unit`, `formatValue` from `@vt-budget/model`; `RawParameterSet`.
- Produces:
  - `type ReportPage = 'combiner' | 'foundation_best_guess'`
  - `type ReportSection = 'about' | 'headline' | 'town' | 'new_formula' | 'typed' | 'state' | 'law' | 'leaves_out' | 'source'` (Q19 order; the CSV writes lines in this order)
  - `type InputOrigin = 'typed' | 'state' | 'estimate' | 'lower_limit' | 'start'`
  - `interface ReportLine { section: ReportSection; item: string; district: string; town: string; year: number | null; value: string; unit: string; status: string; from: string; whyBlank: string; note: string; source: string; shown: string; ticked: boolean }` (`shown` is the page's own text for the figure and `ticked` marks a town line the report shows; neither is a CSV column)
  - `interface ReportModel { page: ReportPage; title: string; madeOn: string; fiscalYear: number | null; yearStatus: string; foundationStatus: string | null; dataBuilt: string; statusNote: string | null; picked: string[]; shownTowns: string | null; link: string; lines: ReportLine[] }`
  - `REPORT_CSV_COLUMNS = ['section','item','district','town','year','value','unit','status','from','why_blank','note','source']` (12, Q2)
  - `UNIT_WORDS: Record<Unit, string>` (`usd` "dollars", `usd_per_pupil` "dollars per student", `rate_per_100` "dollars for each $100 of home value", `pupils` "students", `fte` "full-time students", `persons_per_square_mile` "people per square mile", `ratio` "ratio", `multiplier` "multiplier", `count` "count", `years` "years", `miles` "miles", `minutes` "minutes", `none` "")
  - `REPORT_STATUS_WORDS: Record<NodeStatus, string>` (Q8): `ok` "worked out", `estimated` "estimate", `contingent` "not law yet", `unverified` "blocked: not checked yet", `missing_input` "blocked: not published", `undetermined` "blocked: the State has not decided", `not_computable` "blocked: cannot be worked out from public data"; `LOWER_LIMIT_WORDS = 'lower limit estimate'` (Q12); `CARD_BLOCKED_WORDS = { unverified: 'blocked: not checked yet', no_series: 'blocked: price data missing' }`
  - `FROM_WORDS: Record<InputOrigin, string>`: `typed` "typed in (by you, or in the link)", `state` "State figure", `estimate` "estimate from the State's counts", `lower_limit` "lower limit estimate from the State's counts", `start` "where the page starts"
  - `reportStatusWord(node: CalcNode): string` (`LOWER_LIMIT_WORDS` when `status === 'estimated'` and a blocker has `kind === 'lower_limit_input'`, else `REPORT_STATUS_WORDS[node.status]`)
  - `showsNumber(shown: string): boolean` (true when `shown` holds a digit or is `no change`)
  - `nodeLine(at: Pick<ReportLine, 'section' | 'item' | 'district' | 'town' | 'year' | 'source'>, node: CalcNode, shown: string, whyBlank: string, note?: string): ReportLine` (`value = showsNumber(shown) ? csvNumber(node.value, node.unit) : ''`; throws `/blank with no reason/` when `value === ''` and `whyBlank.trim() === ''`)
  - `textLine(at, words: string): ReportLine` (no value; words go in `note`)
  - `yearStatusWords(set: Pick<RawParameterSet, 'status' | 'unverified_count'>): string`: `n > 0` → "N numbers not checked yet" ("1 number…"), `verified` → "checked against the law by a person", else "estimates, not law yet"
  - `statusToken(set): string`: `u<N>` when N > 0, `v` when verified, `d` otherwise
  - `statusChange(linkToken: string | null, set): string | null`: null when the token is absent or equal; else `"This link was made when the FY<y> numbers were “<old words>”. They are now “<new words>”. These numbers were worked out on today's data."` (Q23)
  - `localDate(now: Date): string` (`YYYY-MM-DD`, local calendar); `madeOnText(now: Date): string` (`December 19, 2026`)
  - `reportFilename(page: ReportPage, fiscalYear: number | null, madeOn: string): string` (`combiner-fy2026-2026-12-19.csv`, `foundation-best-guess-fy2027-2026-12-19.csv`, `foundation-best-guess-example-2026-12-19.csv`)
  - `reportCsv(model: ReportModel): string` (lines sorted by `ReportSection` order, stable; every text field through `csvText`; `value` and `year` not guarded; then `csvDocument`)

- [ ] **Step 1: Failing tests** in `report-model.test.ts`:
  - `REPORT_CSV_COLUMNS lists the 12 columns in order` (`toEqual` the list above).
  - `nodeLine leaves the value empty when the page shows no number`: a hand-made node `value: 1.5`, `status: 'ok'`, shown `'not worked out'`, whyBlank `'the State has not published it'` → `value === ''`.
  - `nodeLine throws on a blank with no reason`.
  - `reportStatusWord says lower limit estimate for a node built on a lower limit`: `input(ctx, 'x', 40, 'pupils', { estimate: { how: 'lowest', lowerLimit: true } })` → `'lower limit estimate'`; the same without `lowerLimit` → `'estimate'`.
  - `yearStatusWords`: `{status:'draft', unverified_count:0}` → "estimates, not law yet"; `{status:'verified'}` → "checked against the law by a person"; `unverified_count: 2` → "2 numbers not checked yet"; `1` → "1 number not checked yet".
  - `statusChange`: `(null, verified)` → null; `('v', verified)` → null; `('d', verified set for FY2028)` contains "worked out on today's data" and both word sets.
  - `localDate(new Date(2026, 11, 19, 23, 30)) === '2026-12-19'`; `localDate(new Date(2026, 0, 5, 0, 1)) === '2026-01-05'`.
  - `reportFilename` for the three cases above.
  - `reportCsv writes the BOM, the header, one line per figure, in section order, and guards text`: a model with a `leaves_out` line before an `about` line writes `about` first; a line with `note` `'+$0.05 (goes up)'` writes `'+$0.05 (goes up)`; a line with `value` `'-0.0500'` is not guarded; `year: null` is an empty field.
  - `the words use no banned or ranking word`: every value of `REPORT_STATUS_WORDS`, `FROM_WORDS`, `UNIT_WORDS`, `CARD_BLOCKED_WORDS` fails `/saving|\bbest\b|\brank|\bscor(e|ing)\b|better|worse|parameter|computable|contingent/i`.
  - `Object.keys(REPORT_STATUS_WORDS)` has 7 keys.
- [ ] **Step 2:** `npx vitest run site/src/scripts/report/report-model.test.ts`: FAIL.
- [ ] **Step 3: Implement** as the Interfaces say.
- [ ] **Step 4:** PASS; `npm run typecheck` clean.
- [ ] **Step 5: Commit** `site: report model, export-only status words and CSV writer`.

### Task 3: The ticked towns in the combiner link (Q18)

**Files:**
- Modify: `site/src/scripts/combiner-share.ts` (state, params, encode, decode)
- Create: `site/src/scripts/combiner-share-towns.test.ts`

**Interfaces:**
- Produces:
  - `CombinerShareState.towns?: string[]` (full town slugs, `town/…`; optional and set only when the link carries `t`, so every old link decodes to exactly the object it always did)
  - `TOWNS_PARAM = 't'`: town slugs without `town/`, comma-joined, in result order. In `COMBINER_PARAMS` right after `d`, so URL order is `y, d, t, …`.
  - `linkTowns(ticks: ReadonlySet<string>, towns: readonly PickerTown[]): string[] | undefined`: `undefined` when the ticks equal `initialTicks(towns)` (every town that can be shown), so a link of the default view is byte-identical to today's; otherwise the ticked slugs in list order.
  - `linkTicks(linked: readonly string[] | undefined, towns: readonly PickerTown[]): Set<string>`: `undefined` → `initialTicks(towns)` (old links show every town, Q18); otherwise the linked slugs that are tickable; if none is, `initialTicks(towns)`.

- [ ] **Step 1: Failing tests** (`combiner-share-towns.test.ts`):
  - `an old link decodes as before`: `decodeCombiner('?y=2026&d=town/burlington,town/winooski', KNOWN).state` has no `towns` key (`'towns' in state === false`).
  - `encodes the ticked towns short, after d`: `encodeCombiner({ …base, towns: ['town/fairfax', 'town/georgia'] })` → params keys start `['y','d','t']` and `t === 'fairfax,georgia'`.
  - `decodes t back to slugs, skipping blanks`: `?t=fairfax,,georgia%20` → `['town/fairfax','town/georgia']`; `?t=` → no `towns` key.
  - `writes no t for the default view`: `linkTowns(initialTicks(TOWNS), TOWNS) === undefined`.
  - `linkTicks`: `undefined` → every tickable town; `['town/a']` → `{town/a}`; a town with a reason or unknown slug is dropped; all dropped → every tickable town.
  - `combinerLinkFields('?y=2026&d=ud/a&t=x')` → `['y','d','t']`.
- [ ] **Step 2:** FAIL. **Step 3:** Implement. **Step 4:** `npx vitest run site/src/scripts/combiner-share-towns.test.ts site/src/scripts/combiner-share.test.ts` PASS, the old file unedited.
- [ ] **Step 5: Commit** `site: combiner links carry the ticked towns (t), old links show every town`.

### Task 4: Report URLs and their report-only params

**Files:**
- Create: `site/src/scripts/report/report-links.ts`, `site/src/scripts/report/report-links.test.ts`

**Interfaces:**
- Consumes: `encodeCombiner` (Task 3), `encodeScenario`, `decodeEstimated`, `ESTIMATED_PARAM`, `LOWER_LIMIT_PARAM` (`share-link.ts`, unchanged), `statusToken` (Task 2).
- Produces:
  - `REPORT_PARAMS = { status: 'ps', district: 'district', filled: 'filled' } as const`. Neither share decoder knows them, and both ignore unknown params (`combiner-share.ts:8-9`, `share-link.ts:17-18`), so a report link pasted onto a wizard page opens as a share link.
  - `combinerReportUrl(base: string, state: CombinerShareInput, token: string): string` (`base` ends `/combiner/report/`; the share query, then `ps`)
  - `foundationReportUrl(base: string, scenario: Scenario, estimated: ReadonlySet<string>, lowerLimits: ReadonlySet<string>, extra: { token: string; district: string | null; filled: ReadonlySet<string> }): string` (`filled` written as share param names, like `est`; `district` the loaded slug)
  - `backLink(reportUrl: string): string` (drops `ps`, `district`, `filled`; swaps `/report/` off the path)
  - `decodeReportExtras(query: string): { token: string | null; district: string | null; filled: Set<string> }` (`filled` back to DOM ids through `SHARE_FIELDS`, unknown names dropped)

- [ ] **Step 1: Failing tests:** a round trip for each URL; `backLink('https://x/combiner/report/?y=2026&d=a,b&t=c&ps=v') === 'https://x/combiner/?y=2026&d=a,b&t=c'`; the foundation back link has no `#`, no `ps`, `district` or `filled`, and still carries `est` / `est_low`; `decodeScenario(foundationReportUrl(…))` equals the scenario (the report-only params are ignored); `decodeReportExtras('?filled=econ,nope')` → `filled` = `{'econ'}`.
- [ ] **Step 2:** FAIL. **Step 3:** Implement. **Step 4:** PASS. **Step 5: Commit** `site: report links and their report-only params`.

### Task 5: Rebuild a combiner scenario from its link

**Files:**
- Create: `site/src/scripts/report/combiner-rebuild.ts`, `site/src/scripts/report/combiner-rebuild.test.ts`, `site/src/scripts/report/fixtures.ts` (a small `CombinerData` like `combiner-view.test.ts:70`'s `DATA`, with densities and counts so one town is ticked and one has a reason)

**Interfaces:**
- Consumes: `decodeCombiner`, `linkTicks` (Task 3); `planCombiner`, `combinedDensity`, `combinedSubgroupEstimate` (`combiner-view.ts`); `fy2025Fill`, `combinerBoxValues` (`combiner-result.ts`); `combinerFy2025`; `nextStatewideAverage`; `publishedStatewideAverage`, `homesteadBaseRate`, `toParameterSet`; `foundationOrNull`, `foundationSetOf`; `runCombiner`; `pickerTowns` (`combiner-strips.ts`); `foundationForTowns`.
- Produces:
  - `interface CombinerStarts { publishedAverage: number | null; baseRate: number | null; spending: PrefillSpending }`
  - `openedCombinerState(linked: CombinerShareState, data: CombinerData, starts: CombinerStarts): CombinerShareState`: the boxes as the page holds them after opening that link with no further typing, in the page's load order (fact 5): `DEFAULTS` into blank `factor` / `act84`; the link; a blank `avg` → `nextStatewideAverage(publishedAverage, '', null)?.field`; a blank `frate` → the same with `baseRate`; a blank `density` → `String(combinedDensity(ready, data)?.density2020 ?? '')`; `poverty` / `el` with their estimate flag → `String(combinedSubgroupEstimate(ready, data, kind)?.sum ?? '')`; a blank `fy2025` → `fy2025Fill(false, combinerFy2025(ready, spending), ready.length).value ?? ''`.
  - `type CombinerRebuild = { kind: 'ran'; state: CombinerShareState; plan: ReadyPlan; result: CombinerResult; towns: CombinerPickerTown[]; ticks: Set<string>; foundation: CombinerFoundation | null; notes: { unknown: string[]; ignoredYear: string | null } } | { kind: 'none'; message: string; notes: … }`
  - `rebuildCombiner(query: string, inputs: { data: CombinerData; sets: RawParameterSet[]; spending: PrefillSpending; series: DeflatorRecord | null }): CombinerRebuild` (`none` carries `MIN_DISTRICTS_MESSAGE` for `too_few`, the first problem's text for `input`, "No law numbers are on file for this year." when the set is missing)

- [ ] **Step 1: Failing tests:**
  - `fills what the page fills, and keeps what the link carries`: for a link with only `y` and `d`, each filled box equals the named helper's own output (`combinedDensity(…)`, `nextStatewideAverage(…)`, `fy2025Fill(…)`), `factor === '1'`, `act84 === '0'`; for a link that carries every box, `openedCombinerState` returns those values untouched.
  - `the rebuild of a page's link is the page's run`: for the fixture state `s` (picks, a typed factor, the poverty estimate on, `lowerLimits` on and off): `rebuildCombiner('?' + encodeCombiner(s), …)` gives `result.towns` and every `townTrees[i].pooled.billedRate.value` equal to `runCombiner(params, planCombiner(openedCombinerState(s, …), data).members, …)`.
  - On real data (`ctx.skip` when `site/src/generated/combiner.json` is missing, as `combiner-default-mode.test.ts:13-17` does): `rebuildCombiner('?y=2026&d=<group members>&lower=1')` is `ran` for exactly the 17 groups the probe found, and `towns.length === 21` for group 2; with published counts, 14 run.
  - `ticks follow t, and every town without it`: `t` naming one tickable town → `ticks.size === 1`; no `t` → every tickable town.
  - `says why a link cannot run`: one district → `none` with `MIN_DISTRICTS_MESSAGE`; `?y=1999&d=…` → `notes.ignoredYear === '1999'`; an unknown slug lands in `notes.unknown`.
- [ ] **Step 2:** FAIL. **Step 3:** Implement. **Step 4:** PASS; `combiner-view.test.ts`, `combiner-default-mode.test.ts` unedited and green.
- [ ] **Step 5: Commit** `site: rebuild a combiner what-if from its link`.

### Task 6: Lift the foundation page's math into `computeModel`, and give the page an export seam

**Files:**
- Create: `site/src/scripts/model-compute.ts`, `site/src/scripts/model-compute.test.ts`, `site/src/scripts/report/foundation-rebuild.ts`, `site/src/scripts/report/foundation-rebuild.test.ts`
- Modify: `site/src/scripts/model-tool.ts` (`recompute()` at `:891-1119` calls `computeModel` and keeps every DOM line; `ModelTool` gains `exportState()`; a local origin log)

**Interfaces:**
- Produces (`model-compute.ts`):
  - `type BoxReader = (id: string) => string | null` (the island passes `(id) => (document.getElementById(id) as HTMLInputElement | null)?.value ?? null`)
  - `parametersFor(mode: Mode, sets: readonly RawParameterSet[]): ParameterSet` (the selection at `model-tool.ts:903-913`, moved)
  - `interface ModelComputed { parameters: ParameterSet; adjusted: boolean; useExample: boolean; floorApplies: boolean; membership: MembershipResult; perPupil: CalcNode; rate: TownRateResult; result: ModelResult }`
  - `computeModel(read: BoxReader, options: { mode: Mode; parameters: ParameterSet; foundation: FoundationData; estimates: ReadonlyMap<string, InputEstimate> }): ModelComputed | null` (null when `shouldClearCard(parameters)`); `numberField` / `textField` parsing moves in as `boxNumber(read(id))`-style helpers with the same rules (`model-tool.ts:693-705`); `bandEstimates` moves in.
- Produces (`model-tool.ts`):
  - `ModelTool.exportState(): FoundationExportState | null` where `interface FoundationExportState { scenario: Scenario; estimated: Set<string>; lowerLimits: Set<string>; filled: Set<string>; district: string | null; mode: Mode; result: ModelResult }` (null before the first result). `scenario` is `readScenario()`; `estimated` / `lowerLimits` split `estimates` as the share handler does (`:1520-1523`); `district` is `#load-entity`'s value or null.
  - The origin log: a `Map<string, 'prefill' | 'suggestion' | 'typed'>` in `initModelTool`. Every `hooks.onFieldSet?.(id, s)` call (`:1141`, `:1163`, `:1239`, `:1301`, `:1334`, `:1351`, `:1368`, `:1389`) becomes `fieldSet(id, s)`, which records and then calls the hook (so the tracker sees exactly what it sees today); a trusted `input` event on `#scenario-form` or the card's three boxes records `typed`. `filled` = the ids whose last record is `prefill`.
- Produces (`foundation-rebuild.ts`):
  - `openedFoundation(query: string, sets: readonly RawParameterSet[], foundation: FoundationData): { mode: Mode; scenario: Scenario; estimates: Map<string, InputEstimate> }`: `decodeScenario`; mode = the link's `mode` when it is one of the page's options (`liveModeOptions(liveSets(sets))` values or `example`), else `defaultLiveYear(sets)` (`model-tool.ts:830`); estimates exactly as `:1564-1569`; then the two year prefills into blank boxes (`statewide-avg` from `publishedStatewideAverage`, `foundation-rate` from `yearBaseRate`, both through `nextStatewideAverage(…, value, null)`).
  - `rebuildFoundation(query, inputs: { sets; foundation }): { kind: 'ran'; …opened; computed: ModelComputed; extras: ReturnType<typeof decodeReportExtras> } | { kind: 'none'; message: string }`

- [ ] **Step 1: Failing tests** (`model-compute.test.ts`):
  - `computeModel builds what the tree matrix builds, scenario by scenario`: for every `treeMatrix()` scenario, a reader over its `boxes` (a test helper `readerFor(boxes)` mapping `'prek-1'` → `boxes.earlier.prek` … `'statewide-avg'` → `boxes.statewideAverage`, and the card boxes to `foundation.boxes`) and its `parameters` give a `result.roots` whose deep signature (`key`, `value`, `status`, `unit`, child count, walked) equals the scenario's `roots`, and the same for `compare.rootsFor(y)` for every year when `compare` is set.
  - `computeModel returns null with no parameter file`.
- [ ] **Step 2:** FAIL. **Step 3:** Create `model-compute.ts` by moving code; make `recompute()` call it. **Step 4:** PASS; `math-baseline.test.ts`, `model-tool.live-sets.test.ts`, `foundation-card*.test.ts`, `wizard/district-reset.test.ts`, `wizard/model-page-tracking.test.ts`, `excess-spending-copy.test.ts` unedited and green.
- [ ] **Step 5: Failing tests** (`foundation-rebuild.test.ts`): a link with no `mode` opens on `defaultLiveYear`; `mode=example` opens the example; `mode=2099` falls back; a blank `statewide-avg` gets the published figure and a carried one stays; `est=econ` gives `estimates.get('econ').how === 'a suggestion carried in the shared link'` and `est_low=el` gives `lowerLimit: true`; for three `treeMatrix()` FY2026/FY2027 scenarios turned into a link (`encodeScenario` of the reader's values with `parameter-mode`), `rebuildFoundation(...).computed.result.billed.value` equals the scenario's billed rate.
- [ ] **Step 6:** FAIL, implement, PASS. **Step 7: Commit** `site: computeModel lifted out of recompute (no output change); foundation rebuild from a link; export seam`.

### Task 7: The two share-link pins on `/model/foundation/` (Q16)

**Files:**
- Modify: `site/src/scripts/wizard/built-model-pages.test.ts:141-145`, `site/src/scripts/wizard/model-page-source.test.ts:100-106`

These are the only edits to existing tests in this plan.

- [ ] **Step 1:** `built-model-pages.test.ts`: rename `it('has no shareable link and no look-ahead line')` to `it('has no Copy shareable link button and no look-ahead line (the button is a later PR)')`. Keep its three assertions. Add one: `expect(ids(fresh)).toContain('foundation-report-open')` (the report button from Task 8 carries the page's link).
- [ ] **Step 2:** `model-page-source.test.ts`: change the comment `// No shareable link on a page without Result (docs/follow-ups.md).` to `// No Copy shareable link button on a page without Result: the report button carries the link (Q16); the button itself is a later PR (docs/follow-ups.md).` Keep `expect(h.text).not.toContain('share-link')` and every other line.
- [ ] **Step 3:** Run both files after Task 8 is built: PASS. Commit with Task 8.

### Task 8: The buttons on both pages (Q4, Q17)

**Files:**
- Create: `site/src/components/ResultsActions.astro`, `site/src/styles/results-actions.css`, `site/src/scripts/report/export-dom.ts`, `site/src/scripts/report/export-dom.test.ts`, `site/src/scripts/report/foundation-actions.ts`, `site/src/scripts/report/actions-wiring.test.ts`
- Modify: `site/src/components/CombinerWizardPage.astro:415-418`, `site/src/scripts/combiner-tool.ts` (`setRan` `:874-881`, share handler `:1507-1524`, the load block `:1456-1458`), `site/src/components/ModelWizardPage.astro` (compare panel `:552-562`; its `<script>` `:670-689`), `site/src/pages/model/foundation/index.astro`

**Interfaces:**
- Produces:
  - `ACTION_WORDS = { report: 'Open printable report', csv: 'Download CSV', help: 'The report opens in a new tab, ready to print or save as a PDF. The CSV file opens in a spreadsheet, like Excel or Google Sheets.', noResult: 'Fill in the steps first. There is nothing to save yet.' }`
  - `ResultsActions.astro` props `{ idPrefix: 'combiner' | 'foundation' }`: `<div class="results-actions" data-results-actions>` with `<button type="button" id="${idPrefix}-report-open">`, `<button type="button" id="${idPrefix}-csv">`, a `field-help` line and a `role="status"` line `${idPrefix}-actions-status`. It imports `../styles/results-actions.css` (the row's layout, and `display: none` in print).
  - `downloadCsv(text: string, fileName: string, deps: { createUrl(b: Blob): string; revokeUrl(u: string): void; doc: { createElement(tag: 'a'): { href: string; download: string; click(): void; remove(): void }; body: { append(n: unknown): void } } }): void` (Blob type `text/csv;charset=utf-8`)
  - `openReport(url: string, win: { open(url: string, target: string, features: string): unknown }): void` (`win.open(url, '_blank', 'noopener')`)
  - `attachFoundationActions(root: HTMLElement, tool: ModelTool): void` (in `foundation-actions.ts`)
- Combiner: inside the existing `.share-tools` row, before `#combiner-share`, render `<ResultsActions idPrefix="combiner" />`'s two buttons (the copy button stays as is). In `combiner-tool.ts`: keep `decoded.state.towns` from the load block and, on the first `setRan` after a link, set `ticks = linkTicks(decoded towns, listed)` instead of `carryTicks`; the share handler encodes `{ ...readState(), towns: linkTowns(ticks, towns) }`; the report button opens `combinerReportUrl(origin + base + '/combiner/report/', { ...readState(), towns: linkTowns(ticks, towns) }, statusToken(parameterSet))`; the CSV button builds `combinerReport(…)` (Task 9) from the island's live `source`, `towns`, `ticks`, `found`, `readState()` and calls `downloadCsv(reportCsv(model), reportFilename('combiner', 2026, localDate(now)), …)`, then `track('results_exported', { format: 'csv' }, { page: 'combiner' })`. With `source.kind !== 'ran'` both buttons write `ACTION_WORDS.noResult` into the status line and do nothing else.
- Foundation: `ModelWizardPage.astro` gets `{Astro.slots.has('results-actions') && <slot name="results-actions" />}` right after `<FoundationCard />`, written so `/model/`'s HTML gains no byte (check in step 4). `pages/model/foundation/index.astro` fills it with `<ResultsActions slot="results-actions" idPrefix="foundation" />`, so the row's CSS belongs to that page alone and `ModelWizardPage`'s CSS file keeps its name. The shared `<script>` adds one line after `initModelTool`: `if (root?.dataset.page === 'foundation_best_guess') void import('../scripts/report/foundation-actions.ts').then((m) => m.attachFoundationActions(root, tool));` (a separate chunk; `/model/` never loads it). `attachFoundationActions` reads `tool.exportState()` on click; the report button opens `foundationReportUrl(origin + base + '/model/foundation/report/', …)`; the CSV button builds `foundationReport(…)` (Task 10) from the live state and tracks `{ format: 'csv' }, { page: 'foundation_best_guess' }`.

- [ ] **Step 1: Failing tests** (`export-dom.test.ts`, fakes only): `downloadCsv makes a CSV blob, clicks a link named for the file, and lets the URL go` (`await blob.text() === text`, `download === fileName`, `click` once, `revokeUrl` got the URL); `openReport opens a new tab with noopener`.
- [ ] **Step 2: Failing wiring pins** (`actions-wiring.test.ts`, source text, brace-matched bodies per the analytics skill): the combiner Result panel holds `combiner-report-open`, `combiner-csv` and still `combiner-share`, all inside `.share-tools`; `combiner-tool.ts`'s share handler body calls `linkTowns(ticks, towns)`; `setRan`'s body calls `linkTicks(`; `track('results_exported', { format: 'csv' }, { page: 'combiner' })` appears once; `ModelWizardPage.astro` has `<slot name="results-actions"` once, inside the compare panel and inside an `Astro.slots.has('results-actions')` guard, and does not import `ResultsActions` or `results-actions.css`; `pages/model/foundation/index.astro` passes `slot="results-actions"`; `foundation-actions.ts` calls `tool.exportState()` and tracks `{ page: 'foundation_best_guess' }`.
- [ ] **Step 3:** FAIL. **Step 4: Implement.** Build the site; `diff` `dist/model/index.html` against the baseline after replacing the one `ModelWizardPage.astro_astro_type_script_index_0_lang.*.js` name on both sides: no difference. If the slot adds whitespace, move the expression onto the `<FoundationCard />` line until it does not.
- [ ] **Step 5:** PASS, plus Task 7's two edited tests, `combiner-page-source.test.ts` (nine panels, ids once, the old ids) and `combiner-tracking.test.ts` unedited.
- [ ] **Step 6: Commit** `site: report and CSV buttons on the combiner Result step and the foundation page's last step; Q16 pins reworded`.

### Task 9: The combiner's report model

**Files:**
- Create: `site/src/scripts/report/combiner-report.ts`, `site/src/scripts/report/combiner-report.test.ts`
- Modify: `site/src/scripts/combiner-view.ts:135-136` (export `ADM_SOURCE`, `SPENDING_SOURCE`; nothing else)

**Interfaces:**
- Consumes: Tasks 2, 3, 5; `rateText`, `changeText`, `plainText`, `nameOf`, `blockerList` (`combiner-view.ts:518-571`); `resultRows`, `shownTownsText`, `leftOutLine`, `compareRows` (`combiner-result.ts`); `resultNotice` (`combiner-lower-limit.ts:103`); `cardModel`, `DIRECTION_WORDS`, `NOT_LAW_NOTE`, `OMISSION_FACTS`; `makeCombinerMaps`, `COMBINER_STEP_SET`; `collectParameters`.
- Produces:
  - `combinerOrigins(state: CombinerShareState, opened: CombinerShareState): Record<string, InputOrigin | null>` by box id: equal to the opened start value of a box the page fills → `start` (`factor`, `act84`) or `state` (`avg`, `frate`, `fy2025`, `density`); `poverty` / `el` with the flag → `estimate`, or `lower_limit` when `lowerLimits` is on and the estimate is a lower limit; any other non-blank → `typed`; blank → null.
  - `interface CombinerReportInput { state: CombinerShareState; data: CombinerData; result: CombinerResult; towns: readonly CombinerPickerTown[]; ticks: ReadonlySet<string>; foundation: CombinerFoundation | null; set: RawParameterSet; foundationSet: RawParameterSet | null; starts: CombinerStarts; link: string; dataBuilt: string; linkToken: string | null; now: Date }`
  - `combinerReport(input: CombinerReportInput): ReportModel`. Lines:
    - `about`: "What this is" (a what-if, not a forecast and not a tax bill); "Made on"; "Tax year" (`year` 2026, `status` = `yearStatusWords(set)`); "Data built on" (`dataBuilt`); "New formula rules" when step 9 ran (`yearStatusWords(foundationSet)`); "Districts combined" (names, `; `-joined); each `leftOutLine` district; "Towns shown" (`shownTownsText`, or "All N towns"); the lower-limit notice (`resultNotice(result.lowerLimits)`) when drawn; "Link to this what-if"; `statusNote` when `statusChange` gives one.
    - `headline`: combined spending per weighted student (`result.pooled.perPupil`, shown `formatValue`) and the pooled equalized rate (`townTrees[0].pooled.equalizedRate`, the Result math box's "equalized rate of the district (before a town's appraisal ratio)", `combiner-steps.ts:152`).
    - `town`: for **every** row of `result.towns`, in result order (Q3): "Rate today" and "Change" only when some row has a rate today (as the table does), "Rate if combined" (shown `rateText(row.pooled)`, node `row.pooled.billedRate`), "Common level of appraisal"; `ticked` = the row is in `resultRows(result.towns, towns, ticks)`; `status` through `reportStatusWord` (so every lower-limit rate says "lower limit estimate", Q12); a row with no rate has `whyBlank` = `plainText(row.notComputable, data)`.
    - `new_formula` (when step 9 ran): for each year 2030–2034, the three district lines once, then per town the `compareRows` rate lines; while `cardModel(...).blocked !== 'none'` every value is empty, `status` is `CARD_BLOCKED_WORDS[blocked]` and `whyBlank` is the card's `topLine`.
    - `typed` and `state`: every box in `COMBINER_STEP_SET.boxOrder`, split by `combinerOrigins` (`typed` → `typed`; `state`, `estimate`, `lower_limit`, `start` → `state`), labels from `makeCombinerMaps(...).boxLabel`; text boxes (`school`) go through `csvText` in the CSV.
    - `law`: `collectParameters` over every root used, one line per key: description, value, `status` "checked by a person on YYYY-MM-DD" or "not checked yet" (+ "not law yet" when contingent), `source` = `citation.statute`.
    - `leaves_out`: `result.assumptions`, `blockerList(...)` (or "Nothing is missing."), `result.caveats` (through `plainText`), `OMISSION_FACTS` with direction words when step 9 ran, and "The new formula for 2030 to 2034 is in the CSV file." when it ran.
    - `source`: `ADM_SOURCE`, `SPENDING_SOURCE`, the CLA table (from the towns' `cla_source`), the Census when the density box holds the Census figure, AOE town counts when an estimate box is used, the BEA credit when step 9 ran.
  - The "Published rate (not comparable)" line is never exported.

- [ ] **Step 1: Failing tests** (fixture runs from Task 5, plus real data with `ctx.skip`):
  - `town lines cover every town; the report flags only the ticked ones` (Q3): `lines.filter(section === 'town' && item === 'Rate if combined')` names every row of `result.towns`; `ticked` matches `resultRows(…)`; unticking one town flips only its flag.
  - `writes no Rate today or Change line when no town has a rate today` (fact 12).
  - `a town that cannot be worked out has no value and gives the reason in names`: `value === ''`, `shown === rateText(null)`, `whyBlank` fails `/(?<![\w-])(town|ud|su)\/[a-z0-9-]+/`.
  - `tags every lower-limit rate in the CSV and the report` (Q12, Review Focus 1): with `lowerLimits: true`, every "Rate if combined" line with a value has `status === 'lower limit estimate'`, and `about` holds `resultNotice(...)`. On real data, group 2 with `lower=1`: 21 town lines per item, all worked-out rates tagged.
  - `every value has a number beside it on the page` (Q9): over the published run, the lower-limit run, a run with `fyield` blank, a run with no foundation set, and the blocked-card run (one foundation entry `verified: false` in a copy): for every line, `value === '' || showsNumber(shown)`.
  - `exports no digit from a blocked card` (Review Focus 2): every `new_formula` line's `value` is `''` and `status` is `blocked: not checked yet`.
  - `never exports the published rate`: no `item` matches `/published/i`; no `value` equals `'1.5000'` (the fixture's published rate).
  - `guards a typed school name that starts like a formula`: `school: '=HYPERLINK("x")'` → the CSV holds `"'=HYPERLINK(""x"")"`.
  - `origins`: `factor '1'` → `start`; `'0.95'` → `typed`; `avg` equal to the published figure → `state`; `poverty` with the flag → `estimate`, with `lowerLimits` and a lower-limit estimate → `lower_limit`.
  - `no slug and no ranking word anywhere`: every field fails the slug regex and `RANK_WORDS` from `combiner-copy.test.ts`.
  - `law lines are unique by key and each source is a statute`.
- [ ] **Step 2:** FAIL. **Step 3:** Implement. **Step 4:** PASS. **Step 5: Commit** `site: the combiner's report model`.

### Task 10: The foundation page's report model

**Files:**
- Create: `site/src/scripts/report/foundation-report.ts`, `site/src/scripts/report/foundation-report.test.ts`

**Interfaces:**
- Consumes: Tasks 2, 4, 6; `cardModel`, `CardLine`, `DIRECTION_WORDS`, `NOT_LAW_NOTE`, `OMISSION_FACTS`, `MODEL_CARD_LABELS`; `stepSetFor('foundation_best_guess')`, `MODEL_MAPS`; `defaultAssumptions`; `collectBlockers`; `blankBoxes`.
- Produces:
  - `cardNumbers(result: FoundationResult, year: FoundationYear): Record<CardLine['id'], CalcNode>` (`payment` → `y.payment`, `extra_spending` → `y.supplemental`, `limit` → `y.cap`, `statewide_part` → `y.statewidePartBilled`, `extra_part` → `y.extraPartBilled`, `compare` → `y.difference`; `foundation-payment.ts:72`)
  - `interface FoundationReportInput { computed: ModelComputed; mode: Mode; set: RawParameterSet | null; foundationSet: RawParameterSet | null; scenario: Scenario; estimates: ReadonlyMap<string, InputEstimate>; filled: ReadonlySet<string>; district: string | null; districtName: string | null; link: string; dataBuilt: string; linkToken: string | null; now: Date }`
  - `foundationReport(input: FoundationReportInput): ReportModel`. Lines: `about` (what this is; made on; "Tax year" FY + `yearStatusWords(set)`, or "Example numbers, not real Vermont law"; data built on; "New formula rules" + "not law yet"; "District loaded" name or "No district loaded"; link; `statusNote`); `headline`: for each year the card's `strip` (`paymentText`, `rateText`) as two lines; `town`: for each year 2030–2034 the six card lines (shown `CardLine.text`, node from `cardNumbers`, `note` = direction words), then "Your rate today as billed" (`todayText`) and "Your rate under the new formula" (`foundationText`); `typed` / `state`: every box of `stepSetFor('foundation_best_guess').boxOrder`, `est` → estimate, `est_low` → lower limit estimate, `filled` → State figure, other non-blank → typed, blank → "left blank"; `law` (every year's roots); `leaves_out` (`defaultAssumptions()`, the three card assumptions on the page, blockers, `OMISSION_FACTS`, `NOT_LAW_NOTE`); `source` (the district load's sources, read from `model-tool.ts:1185-1420` in step 1, the statewide average's citation, the BEA credit).

- [ ] **Step 1: Read** `model-tool.ts:1185-1420` and write the source texts the district load uses in the test file's header comment; `source` lines use those words.
- [ ] **Step 2: Failing tests:**
  - `cardNumbers pairs each card line with the node it prints`: on `treeMatrix()`'s foundation scenarios, every year, each line's `text` starts with `formatValue(node.value, unit)` (the line's unit), except `compare`.
  - `every value has a number beside it on the page` (Q9): over **every** `treeMatrix()` scenario that has `compare`, plus each with one foundation entry `verified: false` (a copy) and with `series: null`: for every line, `value === '' || showsNumber(shown)`.
  - `exports no digit from a blocked card` (Review Focus 2): with a blocked card, every `town` and `headline` line's `value` is `''`, `status` is the `CARD_BLOCKED_WORDS` word and `whyBlank` is `topLine`.
  - `eight lines per year in the town section` (6 card lines + 2 rates) → 40.
  - `boxes split by where they came from`: `filled` `{statewide-avg}` → that box under `state`; `est` box → "estimate from the State's counts"; `est_low` box → "lower limit estimate from the State's counts"; a typed box → `typed`; a blank box → `whyBlank` "left blank".
  - `the tax year says its status`: FY2028 → "estimates, not law yet"; FY2027 → "checked against the law by a person".
  - `the link opens the page, not the report`: `link` ends `/model/foundation/?…`, no `#`, no `ps`.
- [ ] **Step 3:** FAIL. **Step 4:** Implement. **Step 5:** PASS. **Step 6: Commit** `site: the foundation page's report model`.

### Task 11: The two report pages (Q15, Q19, Q20, Q21, Q22, Q23)

**Files:**
- Create: `site/src/scripts/report/report-markup.ts`, `site/src/scripts/report/report-markup.test.ts`, `site/src/scripts/report/report-page.ts`, `site/src/scripts/report/report-page.test.ts`, `site/src/styles/report.css`, `site/src/pages/combiner/report/index.astro`, `site/src/pages/model/foundation/report/index.astro`, `site/src/lib/indexing-report.test.ts`, `site/src/scripts/report/report-pages-source.test.ts`
- Modify: `site/src/lib/indexing.mjs:40-56`, `site/src/lib/track.ts`, `docs/analytics.md`

**Interfaces:**
- Produces:
  - `REPORT_HEADINGS` (Q19 order): "What this is", "Districts combined" (foundation: "District"), "The result", "Town by town" (foundation: "The new formula, year by year"), "Numbers you typed", "Numbers from the State, and the laws behind them", "What this leaves out", "Where the numbers come from", "Open this what-if again"
  - `PRINT_WORDS = { print: 'Print or save as PDF', working: 'Working out the numbers…', noScript: 'This report needs JavaScript to work out the numbers.', back: 'Go back to the page' }`
  - `reportMarkup(model: ReportModel): string`: the nine sections in order; (1) title, "Made on …", "FY2026: checked against the law by a person", "Data built on …", the `statusNote`; (4) only `ticked` town lines, with `shownTowns` above the table, one row per town and one column per item, each cell `"<shown> (<status>)"` when status is not "worked out", a blank cell `—` with a numbered note under the table giving `whyBlank`; no row cap (Q11); (5) and (6) as two tables; (9) the link as visible text and as a link. Every interpolated value through `esc` (`wizard/math-view.ts`).
  - `drawReport(root: { innerHTML: string }, outcome: { kind: 'ran'; model: ReportModel } | { kind: 'none'; message: string; back: string }, send: (format: 'report') => void): void` (sends `report` once, only for `ran`)
  - `indexingFor('/combiner/report/')` and `('/model/foundation/report/')` → `{ index: false, canonicalPath: <same>, sitemap: false }`
  - `EventMap.results_exported: { format: 'csv' | 'report' | 'print' }` in `track.ts` and `EVENT_NAME_SET`; `docs/analytics.md` row: `` | `results_exported` | `format` (`csv`, `report` or `print`), `page` (`combiner` or `foundation_best_guess`) | `csv`: the reader downloads the CSV on the wizard page. `report`: a report page opens and draws a report. `print`: the reader presses "Print or save as PDF" on a report page. No numbers, no link, no file text. | ``
- Each page: `Base` with title "Combine districts: printable report | Vermont School Budgets" (foundation: "Foundation Formula Best Guess: printable report | …"); frontmatter imports the same JSON as its wizard page (fact 4; the foundation page passes only `resolved-adm.json`'s `labels` map, which the district picker names its options from through `pickerGroups(slugs, labels)`, `model-tool.ts:1320,1449` and `adm-prefill.ts:303`; `districtName` is the picker's option text for the linked slug) plus `coverage.json` for `dataBuilt = coverage.generated` (fact 11), passed through `define:vars`; markup: a small `<p class="report-site-line">Vermont School Budgets · {host}{path}</p>` (screen only), the print button, `<div id="report-body" aria-live="polite">{PRINT_WORDS.working}</div>`, `<noscript>`; a `<script>` that runs `rebuildCombiner` / `rebuildFoundation`, then `combinerReport` / `foundationReport`, then `drawReport` with `track('results_exported', { format: 'report' }, { page })`; the print button calls `track('results_exported', { format: 'print' }, { page })` then `window.print()`.
- `report.css`: plain black on white; `@page { size: letter portrait; margin: 0.6in 0.6in 0.75in; @top-left { content: "Vermont School Budgets · <host><path>"; font-size: 8pt } @bottom-right { content: "Page " counter(page) " of " counter(pages); font-size: 8pt } }`, with the header text written by the page into an inline `<style>` at build time (it names the page's own path); in `@media print`: `.site-header, .site-nav, .skip-link, .suggest-edit, .site-footer, .report-print, .report-site-line { display: none !important }`, tables `width: 100%`, rows `break-inside: avoid`, headings `break-after: avoid`, base size 10.5pt, no colour.

- [ ] **Step 1: Failing tests:**
  - `report-markup.test.ts`: the nine headings once each in `REPORT_HEADINGS` order; the town table holds only `ticked` lines and says "Showing 2 of 3 towns"; a lower-limit cell reads `/\$\d\.\d{4} \(lower limit estimate\)/`; a blank cell is `—` with note `1.` under the table; a 21-town model draws 21 rows (Q11); the link appears as visible text (`>https://…<`); `<script` and `"><img` in an item are escaped; `holds no number that is not in the model` (every number token in the text, tags stripped, appears in some line's `shown`, `year`, or in `madeOn`, `dataBuilt`, `link`, `statusNote`, `shownTowns`); no text matches `RANK_WORDS`; the Q14 sentence "has not yet signed off" never appears.
  - `report-page.test.ts`: `drawReport` sends `report` once for `ran` and never for `none`; `none` draws the message and a link back, and no digit.
  - `indexing-report.test.ts`: the two paths are `index: false`, `sitemap: false`; `/combiner/` and `/model/foundation/` stay `index: true`.
  - `report-pages-source.test.ts`: each page passes only `combiner`/`foundation_best_guess` as `page` to `track(` (`results_exported` with `report` and `print`), imports `report.css`, contains no `posthog`; `report.css` has `size: letter portrait`, `counter(page)`, and hides `.report-print` in print; the built pages (skip until built) carry `<meta name="robots" content="noindex">` even with `SITE_URL` set.
  - `track.test.ts` passes once the doc row exists (no edit to it).
- [ ] **Step 2:** FAIL. **Step 3:** Implement (indexing first, then the event, then markup, glue, pages). **Step 4:** PASS; `npm run typecheck`; `cd site && npm run build && npm run check`.
- [ ] **Step 5: Commit** `site: printable report pages for the combiner and the foundation page (noindex), results_exported event`.

### Task 12: Full checks, built-site comparison, browser walk, follow-ups

**Files:**
- Modify: `docs/follow-ups.md` (a "Report pages and CSV export" section: Item / Where / Options, with the Q12 table tag, the foundation copy-link button, `OWNER:` on anything still open)

- [ ] **Step 1: Full chain:** `npm run build:data && npm run typecheck && npx vitest run && npm run validate && (cd site && npm run build && npm run check)`. Expected: all pass; test files and tests = baseline + the new files; no new skips.
- [ ] **Step 2: Built-site comparison against main.** `git worktree add --detach /workspace/scratch/wt-exports-base origin/main`, per-entry `node_modules` links, `npm run build:data`, `cd site && npm run build`. Then, never printing raw diffs:
  - `cmp` `dist/ltwadm-error/fy2026-town-rates.csv` and every `dist/data/groupings/*-compare.csv`: identical.
  - `dist/model/index.html`: identical after replacing the one `ModelWizardPage.astro_astro_type_script_index_0_lang.*.js` name on both sides; its CSS `<link>` names identical.
  - `diff -rq` the two `dist` trees with `_astro/` names masked (`sed -E 's#/_astro/[^"]+#/_astro/X#g'`) and ISO timestamps stripped: changed HTML is only `combiner/index.html` and `model/foundation/index.html`; new are `combiner/report/index.html` and `model/foundation/report/index.html`; nothing else. `sitemap-*.xml` (only with `SITE_URL`) lists neither report page.
- [ ] **Step 3: Browser walk** (`npx astro preview` from `site/`; posthog stub per the analytics skill: `new_tab('about:blank')`, `Page.addScriptToEvaluateOnNewDocument`, then `goto_url`; `cdp('Browser.setDownloadBehavior', behavior='allow', downloadPath='/workspace/scratch/exports-dl')`):
  - Combiner, group 11, published counts: on Result, untick one town; "Download CSV": file `combiner-fy2026-<today>.csv`, starts with the BOM, header = `REPORT_CSV_COLUMNS`, every town of the group present (Q3), every "Rate if combined" value equals the table cell, no slug. "Copy shareable link" now carries `t`; open it in a fresh tab: the same town stays unticked. "Open printable report": a new tab at `/combiner/report/?…&ps=v`; its town table shows only the ticked towns with "Showing N of M towns", and each rate equals the Result table's.
  - Turn lowest counts on, group 2: the report shows 21 towns (all ticked) and every worked-out rate says "(lower limit estimate)"; print emulation (`cdp('Emulation.setEmulatedMedia', media='print')`) screenshot: black on white, no site chrome, no print button; `Page.printToPDF` with `displayHeaderFooter: false` and `preferCSSPageSize: true` gives Letter pages with the header line and "Page 1 of 2".
  - Hand-edit a report link to `ps=d`: the report says "worked out on today's data". Open `/combiner/report/?d=ud/nope`: a plain message, a link back, no numbers, no `report` event.
  - Foundation: Live FY2027, load a district, type one box, last step. "Download CSV": 40 town lines, the slider year's lines equal the card. "Open printable report": "District loaded" names the district; the typed box is under "Numbers you typed", the prefilled boxes under "Numbers from the State"; the five-year strip equals the card's. Its "Open this what-if again" link reopens `/model/foundation/` with the same boxes.
  - `/model/`: no report buttons; the network panel shows no `foundation-actions` chunk.
  - Events: `window.__ph` holds `results_exported` with only `format` and `page`, for `csv`, `report` and `print`; type `12345` into a box and confirm it appears nowhere in `JSON.stringify(window.__ph)`.
  - 390 px width: the buttons wrap; nothing overflows on either report page.
- [ ] **Step 4: Commit** `docs: follow-ups for report pages and CSV export`; rerun typecheck and vitest so the PR's counts belong to HEAD; open the PR (`vt-open-pull-request` skill).

---

## Pinned tests (must not change)

`site/src/scripts/wizard/math-baseline.test.ts` (`BASELINE`), `site/src/scripts/combiner-default-mode.test.ts`, `model/src/combine-parity.test.ts`, `model/src/goldens.test.ts`, `site/src/scripts/combiner-print.test.ts`, `site/src/lib/ltwadm-csv.test.ts`, `tools/src/compare/csv.test.ts`, `site/src/scripts/combiner-page-source.test.ts`, `site/src/scripts/combiner-share.test.ts`, `site/src/scripts/share-link.test.ts`, `site/src/scripts/model-tool.live-sets.test.ts`, `site/src/scripts/foundation-card.test.ts`, `site/src/scripts/foundation-card-options.test.ts`, `site/src/scripts/wizard/event-page.test.ts`, `site/src/scripts/wizard/model-page-tracking.test.ts`, `site/src/scripts/wizard/district-reset.test.ts`, `site/src/scripts/combiner-tracking.test.ts`, `site/src/lib/track.test.ts`, `site/src/lib/track-guardrail.test.ts`, `site/src/lib/indexing.test.ts`. The only allowed edits are `built-model-pages.test.ts:141-145` and `model-page-source.test.ts:100-106` (Task 7). If any other goes red, stop and report; do not re-pin.

## Risks and what I could not check

- **Not built or run for this plan.** The research read `origin/main` at `ce85cf2`, ran the #156 probe (fact 12) and `npx vitest run` (254 files passed, 1 skipped; 4,841 tests passed, 43 skipped); no site build. Conditional slots, the dynamic `import()` chunk and `@page` margin boxes are checked only in Tasks 8 and 12.
- **Two copies of the starting values.** `openedCombinerState` repeats the combiner island's load and fill rules (fact 5) instead of the island calling it, so the island stays as it is. Task 5 pins each fill to the island's own helper, and the walk compares page and report figure by figure. A later change to a fill rule must change both; a comment in each place names the other.
- **`computeModel` is a move inside a 1,574-line island.** `math-baseline` walks `treeMatrix()`, not the island, so it does not prove the move; Task 6's matrix-equality test, the unchanged `live-sets` and card tests, the `/model/` HTML check and the browser walk do.
- **`@page` margin boxes** (the header line and "Page N of M") print in Chromium-based browsers. Firefox and Safari may ignore them and print their own header and footer instead; the report stays readable.
- **`afterprint` is not used,** so the iOS Safari issue the old plan had is gone; the print button only calls `window.print()`.
- **A report link made today and opened after a data rebuild shows new numbers** (Q23 says so); the status sentence covers a status change, not a changed figure with the same status.
- **Group 2 with lowest counts** (21 towns) runs onto a second page (Q11).
- **PostHog `before_send` strips the query string** from URL properties (`components/posthog.astro`), so report links (which carry typed values) do not reach PostHog.

## OWNER questions (new)

1. **OWNER: `/model/` "byte-identical".** `/model/` and `/model/foundation/` load one shared script file (fact 7). The foundation page's estimate flags live only inside `model-tool.ts` (fact 2), so that file must change, and the shared script's hashed file name in `/model/index.html` changes with it. Everything else in that page stays byte-identical (CSS name included).
   (A) Accept that one changed file name. (B) Strict bytes: give `/model/foundation/` its own copy of the island script, so `/model/`'s file is untouched (a second 1,500-line bundle to keep in step).
   **Recommend A.** The page's text, markup and behaviour do not change, and the tests that pin `/model/` stay unedited.
2. **OWNER: three report-only link params.** The report links add `ps` (the year's status when the link was made, for Q23), and on the foundation report `district` (the loaded district, for Q19 (2)) and `filled` (the boxes the page filled from State data, for Q19 (5)). The share-link formats are unchanged and both pages ignore these params.
   (A) Yes. (B) Leave out `district` and `filled`: the foundation report then says "No district named" and lists every box under one heading "Numbers in the boxes", with estimates marked.
   **Recommend A.** Without them the foundation report cannot keep typed numbers apart from State figures, which Q19 asks for.

## Self-review

| Decision | Task |
|---|---|
| Q1, Q15 report pages, rebuilt from the link | 5, 6, 11 |
| Q2 12-column long CSV | 2 |
| Q3 CSV every town, report ticked only | 9 (`ticked`), 11 |
| Q4, Q17 buttons on Result / last step | 8 |
| Q5, Q16 foundation link in CSV and report; no copy button; two pins | 4, 6, 7, 8 |
| Q6, Q22 one event, three formats | 8, 11 |
| Q7 BOM on these two only; LTWADM / compare unchanged | 1, 12 |
| Q8 export-only status words | 2 |
| Q9 only numbers the page shows | 2 (`nodeLine`), 9, 10, 11 |
| Q10 formula guard | 1, 9 |
| Q11 no cap | 11, 12 |
| Q12 lower-limit tags in exports | 2, 9, 11 |
| Q18 ticked towns in the link | 3, 8 |
| Q19 contents and order | 2 (`ReportSection`), 9, 10, 11 |
| Q20 Letter, header, page numbers, print button | 11, 12 |
| Q21 noindex | 11 |
| Q23 build date, status, "worked out on today's data" | 2, 4, 11 |
| Q13, Q14, Q24 | parent's actions; out of scope here |
