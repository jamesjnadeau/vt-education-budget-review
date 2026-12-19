# CSV export and a printable committee summary for /combiner/ and /model/foundation/: Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A merger study committee member can download the numbers on `/combiner/` and `/model/foundation/` as a CSV, and print a short summary of the same what-if that can go straight into a committee report, with every blank explained and a link back to the exact scenario.

**Architecture:** One pure report model per page (`ReportModel`), built from what the page already computed (`CombinerResult` and the step 9 foundation builds; `ModelResult` and the foundation card). The CSV (`reportCsv`) and the printed summary (`reportMarkup`) are both drawn from that one model, so they cannot disagree with each other or with the page. Downloads are made in the browser (a `Blob` and an `<a download>`); the summary prints through the browser's own print-to-PDF. No engine change, no server, no PDF library.

**Tech Stack:** TypeScript, Astro 7, vitest (node environment, no DOM), the `model`, `site` npm workspaces.

**Spec:** none written yet. This plan's "Design" section is the spec. It answers one row of the AOE RFP gap analysis (PR #148, `docs/aoe-rfp-gap-analysis.md` on branch `docs/aoe-rfp-gap-analysis`, row "Exportable reports and visualizations", listed under "Buildable now"). The owner rules on the `OWNER:` questions below before Task 2 starts; a ruling that differs from a recommendation is written into the Design section first.

**Branch for the build:** `feat/combiner-foundation-exports`, cut from `origin/main` after this plan merges. Worktree `/workspace/scratch/wt-exports`. Set up `node_modules` per entry (never a whole-folder symlink: `@vt-budget/*` must point at this worktree's `model`, `site`, `tools`), then `npm run build:data`.

---

## What exists today (read before changing anything)

- **CSV downloads are built at build time, not in the browser.**
  - LTWADM table: `site/src/pages/ltwadm-error/fy2026-town-rates.csv.ts` (`GET`) calls `ltwadmCsv` in `site/src/lib/ltwadm-csv.ts`. Columns are `LTWADM_CSV_COLUMNS`; the field quoter is the exported `csvField(v: string | number | null | undefined)` (`ltwadm-csv.ts:40`): null is an empty field, a field with `"`, `,`, CR or LF is quoted with doubled quotes. Rates are written `toFixed(4)`; "a figure we do not have is an empty field, never 0"; the reason goes in a `note` column. Lines end `\n`, with a trailing newline, no BOM. The page links it with `<a ... download>` and the words "Download this table as a spreadsheet file (CSV)" (`pages/ltwadm-error/index.astro:150-151`).
  - Compare pages: `tools/src/compare/csv.ts` (`compareCsv`, `COMPARE_CSV_HEADER`, private `field()`, `REASON_WORDS: Record<ReasonCode, string>` so the compiler forces a reason for every blank code), written by `tools/src/cli/build-data.ts:345` to `data/groupings/<n>-compare.csv`. Sources are columns (`source_file`, `file_sha256`), not a header block. The page shows `PAGE_WORDS.print` "Print" and `PAGE_WORDS.download` "Download table (CSV)" (`site/src/lib/compare.ts:43-44`; `pages/groupings/[number]/compare.astro:117-118`), and its print button opens every `details` on `beforeprint` (`compare.astro:233-246`).
  - A third private quoter lives in `tools/src/registry/corrections-report.ts:279`. `tools/` cannot import `site/`, so this plan reuses only the site's `csvField`.
- **Nothing on `/combiner/` or `/model/foundation/` can be prebuilt:** both results depend on what the reader picks and types. So these two downloads must be made in the browser.
- **`/combiner/`** (`site/src/components/CombinerWizardPage.astro`, island `site/src/scripts/combiner-tool.ts`, nine steps in `COMBINER_STEPS`, `combiner-steps.ts`): `planCombiner` (`combiner-view.ts:307`) turns the share state into members, then `runCombiner` (`model/src/combine.ts:196`) returns `CombinerResult`: `towns: CombinerTownRow[]` (`today`, `pooled`, `delta`, `direction`, `cla`, `notComputable`), `pooled` and `members` (membership, spending, per-pupil, `reasons`), `assumptions`, `caveats`, `lowerLimits`, `townTrees`, `ctx`. The page draws the Result table in `renderTowns` (`combiner-tool.ts:1316`; columns Town, District today, Rate today and Change only when some row has a rate today, Rate if combined, Common level of appraisal) and "What we assumed / What is missing / Also keep in mind" in `renderRegister` (`combiner-tool.ts:1412`). Words: `rateText`, `changeText` (signed, "goes up"/"goes down", no colour), `blockerList`, `plainText` (slugs to names), `resultStatus` (`combiner-view.ts:518-571`). Step 9 runs `foundationForTowns` and `foundationTownRows` (`combiner-foundation.ts:123,176`) through `cardModel`.
  - **In this build no district has its own population density** (`toMember` sets `persons_per_square_mile: null`, `combiner-view.ts:198-226`; all 131 districts in `site/src/generated/combiner.json` have none), so no town gets a "rate today" and no change is shown. Every "Rate today" and "Change" cell in the export will be blank with the engine's reason. That is correct, not a bug.
  - Sources the combiner names: `ADM_SOURCE` and `SPENDING_SOURCE` (`combiner-view.ts:135-136`, private), each town's `cla_source` (the Tax Department FY2026 rate table row), the Census density, AOE town-level counts for the estimate boxes, the BEA price series on step 9.
  - The combiner runs FY2026 only (`SUPPORTED_YEARS`, `combiner-share.ts:116`); `model/parameters/fy2026.yaml` is `status: verified`, 0 unverified.
- **`/model/foundation/`** (`pages/model/foundation/index.astro` → `ModelWizardPage.astro` with `page="foundation_best_guess"`, island `initModelTool` in `site/src/scripts/model-tool.ts`): the `/model/` steps without Result (`DROPPED` in `wizard/page-steps.ts`). Each `recompute()` gives `ModelResult` (`model-tool.ts:742`: `roots`, `billed`, `compare: FoundationResult | null`). The last step is the foundation card: `cardModel(result, year, blank, options)` (`foundation-card.ts:303`) gives six `CardLine`s per year (`payment`→`y.payment`, `extra_spending`→`y.supplemental`, `limit`→`y.cap`, `statewide_part`→`y.statewidePartBilled`, `extra_part`→`y.extraPartBilled`, `compare`→`y.difference`), each with a `direction` (`at_least`/`at_most`/`assumption`) and a `needs` reason, plus a `blocked` state (`unverified` or `no_series`) under which **every line is a dash**. The card's text only; numbers come from the `FoundationYearResult` nodes (`model/src/foundation-payment.ts:72`).
  - The year picker labels each live year with `liveLabel` (`model-tool.ts:185`, private): "N numbers not checked yet", "verified", or "draft". It opens on `defaultLiveYear` (FY2027 today: FY2028 has no yield yet). The card reads `model/parameters/fy2030-foundation.yaml`: `status: draft`, all 21 entries `verified: true` (signed 2026-12-17) and `contingent: true`, so the card shows numbers labelled "not law yet".
  - **This page has no "Copy shareable link" button.** The button sits in the Result panel (`ModelWizardPage.astro:532-535`), which this page drops; `built-model-pages.test.ts:141` and `model-page-source.test.ts:100-105` pin its absence, and `docs/follow-ups.md:138` records why (a `/model/?…` link moved to `/model/foundation/` fills the boxes, but `#step-N` names a different step). A link with no hash works: `decodeScenario` fills the boxes and `openingStep` opens at the last step.
  - Which boxes were filled by the page is not kept as state: `initModelTool` only calls `hooks.onFieldSet(id, 'suggestion' | 'prefill')` (`model-tool.ts:1141-1389`) and keeps `estimates: Map<string, InputEstimate>` (`model-tool.ts:851`) for estimate and lower-limit boxes.
- **Print today:** `styles/wizard.css:872` prints every step in a row and hides the step bar, Back/Next, cards, tabs; `styles/combiner.css:143` (combiner only, pinned by `combiner-print.test.ts`) hides the pick lists and keeps the tray, Result table and card; `styles/foundation-card.css:187` hides the slider. Both pages open every `details.notice-more` on `beforeprint`. So Ctrl+P already prints the whole wizard, which is long and full of boxes. There is no short summary.
- **Share links:** `shareCombinerUrl(base, state)` (`combiner-share.ts:299`) and `shareUrl(base, scenario, estimated, lowerLimits)` (`share-link.ts:128`). Only non-blank values are encoded. The combiner's ticked towns are not in the link.
- **Analytics:** one typed door, `track()` in `site/src/lib/track.ts`; adding an `EventMap` key without `EVENT_NAME_SET` fails typecheck, and `track.test.ts` fails without a row in `docs/analytics.md`; `track-guardrail.test.ts` scans `track(` calls for typed values. `scenario_link_shared` is the nearest existing event. PostHog's `before_send` strips query strings from URL properties (`components/posthog.astro`).
- **Statuses:** the engine's seven `NodeStatus` values (`model/src/types.ts:131`); `wizard/status.ts` `STATUS_LABEL` words ("blocked: parameter unverified", "estimated (from range)") are not 5th-grade, and they feed the math-box markup pinned by `math-baseline.test.ts`, so this plan does not touch them.

## Design

### Who and what

A member of a merger study committee has worked a what-if on one of the two pages. They want (1) the numbers in a spreadsheet and (2) one or two printed pages they can paste into the committee's report, saying what was picked, which numbers they typed and which came from the State, what came out, what is missing and why, what was assumed, and where every number comes from.

### Non-goals

- No score, rank, grade, colour verdict, "best" option or "savings" (README rule 3; compare spec `docs/superpowers/specs/2026-12-08-group-comparison-page-design.md:98`). A change up and a change down are written the same way.
- No server, no stored reports, no accounts. Nothing leaves the reader's browser except the existing analytics event names (Task 9).
- No PDF library: the browser's "Save as PDF" in the print dialog makes the PDF. A library would add weight to two already-heavy pages and would draw text the site does not control.
- No change to any number, label or step the pages show today, to the engine (`model/`), or to Ctrl+P printing of the whole page.
- No export on `/model/` (Funding & Taxes) in this plan, though it shares `ModelWizardPage.astro` (see OWNER Q4).

### The CSV (both pages): one long file, one header row

File names: `combiner-fy2026-2026-12-19.csv` and `foundation-best-guess-fy2027-2026-12-19.csv`: page, `fy` + the tax year, the reader's **local** date. UTF-8, `\n` line ends, trailing newline, a BOM only if the owner rules so (OWNER Q7).

`REPORT_CSV_COLUMNS`, in this order:

| Column | Holds |
|---|---|
| `section` | One of `about`, `input`, `result`, `new_formula`, `assumption`, `missing`, `keep_in_mind`, `law`, `source` (a spreadsheet filter). |
| `item` | The plain name of the line (the page's own words: box labels from `FormulaMaps.boxLabel`, row names from `FormulaMaps.shortName`, card labels from `CardLine.label`). |
| `district` | The district a line belongs to (a member's spending, a town's district today); empty otherwise. |
| `town` | The town a line belongs to; empty otherwise. |
| `year` | The fiscal year of the line, as a number (`2026`; `2030`…`2034` on `new_formula` lines); empty on `about` text lines and `source` lines. |
| `value` | A plain number, no `$`, no commas, a leading `-` for a fall. Empty when there is no figure. Results use the page's own precision (`DISPLAY_DIGITS`, mirroring `formatValue`: dollars 0 places, rates per $100 4 places, ratios and multipliers 4, students/FTE/density 1, counts and years 0). Inputs are the number the page used (`Number(text)`), so `1e3` is written `1000`. `-0.0000` is written `0.0000`. |
| `unit` | Words from `UNIT_WORDS: Record<Unit, string>` (`dollars`, `dollars per student`, `dollars per $100 of home value`, `students`, `full-time students`, `people per square mile`, `ratio`, `multiplier`, `count`, `years`, `miles`, `minutes`, `` for `none`). |
| `status` | Words from `REPORT_STATUS_WORDS: Record<NodeStatus, string>`: `ok` "worked out", `estimated` "estimate", `contingent` "not law yet", `unverified` "not checked yet", `missing_input` "not published", `undetermined` "the State has not decided yet", `not_computable` "cannot be worked out from public data". An input box filled with a lower limit says "lowest number the State's counts allow". A rate resting on a lower limit says "estimate", as the page's chip does (`docs/follow-ups.md:268`), and its `note` carries `resultNotice`'s direction sentence. |
| `from` | `input` lines only, from `FROM_WORDS: Record<InputOrigin, string>`: `typed` "typed by you", `state` "State figure", `estimate` "page estimate from State counts", `lower_limit` "lowest number the State's counts allow", `start` "page start value", `link` "from the link you opened". |
| `why_blank` | Required whenever `value` is empty on an `input`, `result` or `new_formula` line: the engine's reason (`notComputable`, `reasons`, through `plainText`), the card's `needs` or `topLine`, or "left blank" for an empty box. Never empty with an empty value. |
| `note` | Direction words (`DIRECTION_WORDS`: "at least", "at most", "an assumption"), "goes up"/"goes down"/"no change", "not law yet", an assumption's rationale, a caveat. Text lines (`about`, `missing`, `keep_in_mind`) put their words here. |
| `source` | Where the line comes from: a source text, a law citation, or "this page's math". |

Lines, in this order:

1. `about`: "What this is" (a what-if from the site, not a forecast, not a tax bill); "Made on" (local date); "Link to this what-if" (the share URL); "Tax year rules" (`year` = tax year, `status` = `yearStatusText(set)`: "checked by a person", "draft", or "N numbers not checked yet"); "New formula rules" when the card ran (`year` 2030, `yearStatusText` of the foundation set plus "not law yet"); combiner only: "Districts combined" (names, `; `-joined) and one "District left out" line each with its reason (`leftOut`); foundation only: "District loaded" (name) or "No district loaded"; "What this file does not do" ("It does not score, rank or pick a best choice. A rate going up and a rate going down are shown the same way.").
2. `input`: every box on the page, in step order (`COMBINER_STEP_SET.boxOrder`; `stepSetFor('foundation_best_guess').boxOrder`), blank boxes included (value empty, `why_blank` "left blank").
3. `result`:
   - Combiner, district lines: each member's education spending and spending per weighted student (`district` = member), then the combined spending, combined weighted students, combined spending per weighted student (`district` = "Combined district").
   - Combiner, town lines: for **every** row of `result.towns` in result order (OWNER Q3): "Rate today", "Rate if combined", "Change", "Common level of appraisal", each with `district` = the district today and `town`.
   - Foundation: each of `ModelResult.roots` (named by `shortName` through its tag), then "Rate today as billed" (`billed`).
4. `new_formula` (when the card ran), for each year 2030 to 2034: the six card lines with `value` from their node, then "Rate under the new formula". Combiner: the three district-wide lines once per year (from `foundation.district`), then per town "Rate if combined, new formula" and "Change from the rate if combined". While `cardModel(...).blocked !== 'none'`, every value is empty and `why_blank` is the card's `topLine`.
5. `assumption`: combiner `result.assumptions`; foundation `defaultAssumptions()` plus the three card assumptions listed on the page (`ModelWizardPage.astro` "What the new-formula card assumes").
6. `missing`: combiner `blockerList`; foundation the blockers the page lists (`collectBlockers(billed)` through the same plain words as `renderBlockers`).
7. `keep_in_mind`: combiner `result.caveats` (through `plainText`); `NOT_LAW_NOTE` and `OMISSION_FACTS` when the card ran; foundation the page's "will not tell you your tax bill" line.
8. `law`: `collectParameters` over every root used (each town's two rate trees, the pooled per-pupil node, every foundation year's roots), one line per key: `item` = parameter description, `value`, `unit`, `status` "checked by a person on YYYY-MM-DD" or "not checked yet" (plus "not law yet" when `contingent`), `source` = `citation.statute`.
9. `source`: the data sources, each once: combiner `ADM_SOURCE`, `SPENDING_SOURCE + ', FY2026'`, the CLA table (from the towns' `cla_source`), the Census when the density box holds the Census figure, AOE town-level counts when an estimate box is used, the BEA credit when the card ran (`dollarsNote`'s "Source:" part); foundation the sources its district load used (confirm in Task 5 step 1 against `model-tool.ts:1185-1420`), the statewide average's citation (`set.inputs`), the BEA credit.

### Where each input came from

- Combiner (`combinerOrigins`, compare-to-start; no event plumbing): `factor` "1" and `act84` "0" are `start` (`DEFAULTS`, `combiner-tool.ts:187`); `avg` equal to `publishedStatewideAverage` is `state`; `frate` equal to the base homestead rate is `state`; `fy2025` equal to `fy2025Sum()` is `state`; `density` equal to `combinedDensity(state.districts, data)?.density2020` is `state`; `poverty`/`el` with `povertyEstimate`/`elEstimate` are `estimate` (`lower_limit` when `lowerLimits` is on and the estimate is a lower limit); anything else non-blank is `typed`. A value opened from a link and never changed is still compared to its start; if it differs it is `link`, not `typed` (the page cannot know who typed it).
- Foundation (`createOriginLog`, fed by events): `onFieldSet(id, 'prefill')` → `state`, `onFieldSet(id, 'suggestion')` → `estimate` (or `lower_limit` when `estimates.get(id)?.lowerLimit`), a typed `input` event → `typed`, a box emptied → removed, the shared-link `applyState` → `link`. The last writer wins.

### The printed summary

A "Print a summary" button builds a `<section class="report-summary">` from `reportMarkup(model)`, appends it as a direct child of `<body>`, sets `document.documentElement.dataset.print = 'summary'`, and calls `window.print()`; `afterprint` removes the flag and the section. Under that flag `report.css` hides every other child of `<body>` (the page content sits inside wrapper `div`s, so a `main > …` rule would not reach it). Ctrl+P without the button prints exactly what it prints today. The summary has these headings and nothing else, at a 5th-grade level:

1. **What this is**: page name, "Made on <date>", "This is a what-if. It is not a forecast and not a tax bill.", the link as visible text (it must survive on paper), the tax year and its status words, and "The new formula is not law yet." when the card ran.
2. **What was picked**: districts combined and left out (combiner) or the district loaded (foundation).
3. **Numbers you typed** and **Numbers from the State**: two short tables (box, number, where from), split by `from`; estimates and lower limits go under "Numbers from the State" with their words.
4. **What came out**: combiner, the Result table's columns for the ticked towns (the page's `resultRows`), with "Showing N of M towns" (`shownTownsText`) and each blank cell's reason as a numbered note under the table; then the step 9 town table for the year on the slider. Foundation, the rate today and the card for the year on the slider, then the five-year strip.
5. **What is missing**, 6. **What we assumed**, 7. **Keep in mind**, 8. **Where the numbers come from** (sources, then laws), 9. **What this does not do** (no score, no rank, no best choice; up and down shown the same way).

### Buttons and words

One `ReportTools` block per page (OWNER Q4): a button "Download the numbers (CSV)", a button "Print a summary", and one plain line: "The file and the summary list every number, where it came from, and why any number is blank." The block is `hidden` until the page has a result (`source.kind === 'ran'` on the combiner; a `ModelResult` on the foundation page) and is hidden again when the result clears.

## Global Constraints

- No file under `model/` changes. No engine value, label, id, status or explanation changes.
- These tests pass with **no edit**: `site/src/scripts/wizard/math-baseline.test.ts` (`BASELINE` hash), `site/src/scripts/combiner-default-mode.test.ts` (sha pins of plan outputs), `model/src/combine-parity.test.ts`, `model/src/goldens.test.ts`, `site/src/scripts/combiner-print.test.ts`, `site/src/lib/ltwadm-csv.test.ts`, `site/src/scripts/wizard/built-model-pages.test.ts`, `site/src/scripts/wizard/model-page-source.test.ts`, `site/src/scripts/combiner-page-source.test.ts`. New cases go in new test files. (If the owner picks "add a share button" in Q5, the two `share-link` absence pins are the only allowed edits, named in that task.)
- `site/dist/ltwadm-error/fy2026-town-rates.csv` and every `site/dist/data/groupings/*-compare.csv` are byte-identical before and after.
- No `savings`, no rank, no score, no "better"/"worse", no colour for direction (README rule 3). A test scans the CSV and the summary markup, with the fixed "does not do" sentence (`DOES_NOT`, Task 3) removed, for `/saving|rank|score|best|better|worse/i`.
- Public text (button labels, summary headings and sentences, CSV `item`/`status`/`from`/`note` words written by this plan) at about a 5th-grade level (AGENT.md). Engine sentences reach the reader through `plainText`, as on the page.
- Never invent a number: an empty `value` always has a `why_blank`; a blocked card writes no number from any node.
- No slug (`town/…`, `ud/…`, `su/…`) in any CSV field or summary text: every engine sentence goes through `plainText`.
- Analytics: ids and enums only; no value, no URL, no file text in any event property.
- vitest runs in `node` with no DOM: every decision lives in a pure function; DOM glue stays a few lines and is checked in a real browser (Task 10).
- The repo compiles with `exactOptionalPropertyTypes`.

## Review Focus

1. **A download after 7 p.m. in Vermont** must carry that day's date, not tomorrow's (`toISOString()` is UTC). Pinned in Task 2 with `new Date(2026, 11, 19, 23, 30)`.
2. **The card blocked** (a foundation entry set `verified: false` in a copied set, or no price series): every `new_formula` value is empty with the card's `topLine`, and no number from a node appears anywhere in the CSV or the summary. Pinned in Task 5 (and the combiner's step 9 in Task 4).
3. **A small negative change rounds to zero**: a `delta` of `-0.00004` per $100 is written `0.0000`, never `-0.0000`; its `note` still follows the engine's `direction` ("goes down"), because the page's `changeText` says the same. Pinned in Task 2 (`csvNumber`) and Task 4 (a row with `delta` of `-0.00004`).
4. **Engine sentences with slugs** (`town/fairfax`, `ud/…`) in `notComputable`, `reasons`, `caveats` and assumption rationales: none survives into the CSV or the summary. Pinned in Task 4 on real `combiner.json` (skip when absent) and a fixture.
5. **Nothing to export** (fewer than two districts, a box that needs fixing, no parameter set): the builder returns `null`, the block stays hidden, and no empty CSV is ever offered. Pinned in Tasks 4, 5 and 7.

---

### Task 1: Baseline, and one shared CSV field quoter

**Files:**
- Create: `site/src/lib/csv.ts`, `site/src/lib/csv.test.ts`
- Modify: `site/src/lib/ltwadm-csv.ts:39-44` (move `csvField` out; keep `export { csvField } from './csv.ts';`)

**Interfaces:**
- Produces: `csvField(v: string | number | null | undefined): string` (moved, unchanged) and `csvText(header: readonly string[], rows: ReadonlyArray<ReadonlyArray<string | number | null>>): string` (header line, one line per row through `csvField`, `\n` between, trailing `\n`).

- [ ] **Step 1: Baseline.** In the worktree: `export PATH=$HOME/.local/bin:/var/lib/pn/.local/bin:$PATH`, `npm run build:data`, `npm run typecheck`, `npx vitest run`, `npm run validate`, `cd site && npm run build && npm run check`. Ledger the counts (at plan time, on `ce85cf2` without a site build: 254 files passed, 1 skipped; 4,841 tests passed, 43 skipped). Copy `site/dist` to `/workspace/scratch/dist-exports-base`.
- [ ] **Step 2: Failing test** `csv.test.ts`: `csvText(['a','b'], [['x,y', null], [1.5, 'say "hi"']])` is `'a,b\n"x,y",\n1.5,"say ""hi"""\n'`; `csvText(['a'], [])` is `'a\n'`; `csvField` cases copied from `ltwadm-csv.test.ts:48-55` plus `csvField('a\rb')` is `'"a\rb"'`.
- [ ] **Step 3:** `npx vitest run site/src/lib/csv.test.ts`: FAIL (no module).
- [ ] **Step 4:** Create `csv.ts`; move `csvField`; re-export it from `ltwadm-csv.ts`; `ltwadmCsv` keeps its own loop (no output change).
- [ ] **Step 5:** `npx vitest run site/src/lib` passes with `ltwadm-csv.test.ts` unedited. Rebuild the site; `cmp site/dist/ltwadm-error/fy2026-town-rates.csv /workspace/scratch/dist-exports-base/ltwadm-error/fy2026-town-rates.csv` prints nothing.
- [ ] **Step 6: Commit** `site: one shared CSV field quoter (no output change)`.

### Task 2: The report model, its words, and the CSV writer

**Files:**
- Create: `site/src/scripts/report/report-model.ts`, `site/src/scripts/report/report-model.test.ts`

**Interfaces:**
- Consumes: `csvText`, `csvField` (Task 1); `NodeStatus`, `Unit`, `CalcNode` from `@vt-budget/model`.
- Produces:
  - `type ReportSection = 'about' | 'input' | 'result' | 'new_formula' | 'assumption' | 'missing' | 'keep_in_mind' | 'law' | 'source'`
  - `type InputOrigin = 'typed' | 'state' | 'estimate' | 'lower_limit' | 'start' | 'link'`
  - `interface ReportLine { section: ReportSection; item: string; district: string; town: string; year: number | null; value: string; unit: string; status: string; from: string; whyBlank: string; note: string; source: string }`
  - `interface ReportModel { page: 'combiner' | 'foundation_best_guess'; title: string; madeOn: string; link: string; fiscalYear: number; lines: ReportLine[]; summary: SummaryParts }` (`SummaryParts` is defined in Task 3; declare it here as the type Task 3 fills: `{ picked: string[]; shownTowns: string | null; resultTable: SummaryTable; cardTable: SummaryTable | null; notes: string[] }` with `SummaryTable = { head: string[]; rows: string[][] }`).
  - `REPORT_CSV_COLUMNS` (the 12 names in the Design table, in order), `UNIT_WORDS: Record<Unit, string>`, `REPORT_STATUS_WORDS: Record<NodeStatus, string>`, `FROM_WORDS: Record<InputOrigin, string>`, `LOWER_LIMIT_WORDS = "lowest number the State's counts allow"`, `DISPLAY_DIGITS: Record<Unit, number>`.
  - `csvNumber(value: number | null, unit: Unit): string`; `localDate(now: Date): string`; `reportFilename(page: ReportModel['page'], fiscalYear: number, madeOn: string): string`; `nodeLine(node: CalcNode, base: Pick<ReportLine, 'section' | 'item' | 'district' | 'town' | 'year' | 'source'>, whyBlank: string, note?: string): ReportLine`; `reportCsv(model: ReportModel): string`.

- [ ] **Step 1: Failing tests:**
  - `csvNumber`: `(1.23456, 'rate_per_100')` → `'1.2346'`; `(-0.00004, 'rate_per_100')` → `'0.0000'`; `(12345.6, 'usd')` → `'12346'`; and, so the CSV always matches the page, for each unit assert that `Number(csvNumber(v, u))` equals `Number(formatValue(v, u).replace(/[$,]/g, ''))` for `v` in `[0, 1.5, 18.55, 12345.678, -0.75]`; `(null, 'usd')` → `''`; `(NaN, 'usd')` → `''`.
  - `localDate(new Date(2026, 11, 19, 23, 30))` → `'2026-12-19'`; `localDate(new Date(2026, 0, 5, 0, 1))` → `'2026-01-05'`.
  - `reportFilename('combiner', 2026, '2026-12-19')` → `'combiner-fy2026-2026-12-19.csv'`; `('foundation_best_guess', 2027, …)` → `'foundation-best-guess-fy2027-2026-12-19.csv'`.
  - `nodeLine` on a node with `value: null, status: 'missing_input'` and `whyBlank: ''` throws `/blank with no reason/`; with a value, `whyBlank` is ignored (written `''`).
  - `reportCsv`: header line equals `REPORT_CSV_COLUMNS.join(',')`; a two-line model writes exactly two data lines; a `note` with `’`, a comma and a line break round-trips through quoting; `year: null` is an empty field.
  - Exhaustiveness: `Object.keys(REPORT_STATUS_WORDS)` has 7 keys; `Object.keys(UNIT_WORDS)` equals `Object.keys(DISPLAY_DIGITS)`.
  - Words: no value in `REPORT_STATUS_WORDS`, `FROM_WORDS` or `UNIT_WORDS` matches `/blocked|parameter|computable|contingent|saving|rank|score/i`.
- [ ] **Step 2:** `npx vitest run site/src/scripts/report/report-model.test.ts`: FAIL.
- [ ] **Step 3: Implement.** `csvNumber` uses `toFixed(DISPLAY_DIGITS[unit])` and turns `-0…` into `0…` (`/^-0(\.0+)?$/`). `localDate` reads `getFullYear/getMonth/getDate`. `nodeLine` sets `value = csvNumber(node.value, node.unit)`, `unit = UNIT_WORDS[node.unit]`, `status = REPORT_STATUS_WORDS[node.status]`, and throws when `value === ''` and `whyBlank.trim() === ''`.
- [ ] **Step 4:** Test passes; `npm run typecheck` clean.
- [ ] **Step 5: Commit** `site: report model and CSV writer for page exports`.

### Task 3: The printed summary as markup

**Files:**
- Create: `site/src/scripts/report/report-markup.ts`, `site/src/scripts/report/report-markup.test.ts`

**Interfaces:**
- Consumes: `ReportModel`, `ReportLine`, `SummaryParts`, `SummaryTable` (Task 2); `esc` from `site/src/scripts/wizard/math-view.ts`.
- Produces: `SUMMARY_HEADINGS` (the nine headings in the Design, in order, as a `readonly string[]`), `NOT_A_FORECAST = 'This is a what-if. It is not a forecast and not a tax bill.'`, `DOES_NOT = 'It does not score, rank or pick a best choice. A rate going up and a rate going down are shown the same way.'`, and `reportMarkup(model: ReportModel): string` (an HTML string for the inside of `.report-summary`).

- [ ] **Step 1: Failing tests** on a hand-built `ReportModel` with one typed input, one State input, one estimate input, two result rows (one blank with a reason), one missing line, one assumption, one caveat, one law, one source:
  - the nine `<h2>`s appear once each, in `SUMMARY_HEADINGS` order;
  - the link appears as visible text (`>https://…<`), not only in an `href`;
  - "Numbers you typed" holds the typed box only; "Numbers from the State" holds the State box and the estimate box with its words;
  - the blank result cell shows `—` and a numbered note `1.` with its reason, under the table;
  - `<script` and `"><img` in an item are escaped;
  - with every copy of `DOES_NOT` removed, no text matches `/saving|rank|score|best|better|worse/i`;
  - with `summary.cardTable === null`, there is no "not law yet" sentence and no card table.
- [ ] **Step 2:** FAIL. **Step 3:** Implement with template strings and `esc` on every interpolated value. **Step 4:** PASS.
- [ ] **Step 5: Commit** `site: printable summary markup from the report model`.

### Task 4: The combiner's report

**Files:**
- Create: `site/src/scripts/report/combiner-report.ts`, `site/src/scripts/report/combiner-report.test.ts`, `site/src/scripts/report/fixtures.ts` (a small `CombinerData` in the shape of `DATA`, `combiner-view.test.ts:70`, with densities and counts filled so one town has a rate today)
- Modify: `site/src/scripts/combiner-view.ts:135-136` (export `ADM_SOURCE`, `SPENDING_SOURCE`; no other change)

**Interfaces:**
- Consumes: Tasks 2–3; `planCombiner`, `plainText`, `nameOf`, `blockerList`, `changeText`, `combinedDensity` (`combiner-view.ts`); `CombinerShareState`, `shareCombinerUrl` (`combiner-share.ts`); `resultRows`, `shownTownsText` (`combiner-result.ts`); `foundationTownRows`, `CombinerFoundation`, `COMBINER_CARD_OPTIONS` (`combiner-foundation.ts`); `cardModel`, `DIRECTION_WORDS`, `NOT_LAW_NOTE`, `OMISSION_FACTS` (`foundation-card.ts`); `resultNotice` (`combiner-lower-limit.ts`); `COMBINER_STEP_SET`, `makeCombinerMaps` (`combiner-steps.ts`); `collectParameters`, `tagOf`, `runCombiner`.
- Produces:
  - `interface CombinerStarts { avg: number | null; frate: number | null; fy2025: number | null; density: number | null }`
  - `combinerOrigins(state: CombinerShareState, starts: CombinerStarts, opened: Partial<CombinerShareState> | null): Record<string, InputOrigin | null>` keyed by box id (`combiner-factor`, …); null for a blank box.
  - `interface CombinerReportInput { state: CombinerShareState; data: CombinerData; result: CombinerResult; foundation: CombinerFoundation; parameterSet: RawParameterSet; foundationSet: RawParameterSet | null; starts: CombinerStarts; opened: Partial<CombinerShareState> | null; ticks: ReadonlySet<string>; pickerTowns: readonly PickerTown[]; cardYear: FoundationYear; link: string; now: Date }`
  - `combinerReport(input: CombinerReportInput): ReportModel`; and `combinerReportOrNull(plan: CombinerPlan, rest: Omit<CombinerReportInput, 'result'> & { result: CombinerResult | null }): ReportModel | null` (null unless `plan.kind === 'ready'` and a result exists).

- [ ] **Step 1: Failing tests** (fixture + `model/parameters/fy2026.yaml` and `fy2030-foundation.yaml` through `loadParameterFile`, as `combiner-result.test.ts:64-66` does):
  - `combinerOrigins`: `factor '1'` → `start`, `'0.95'` → `typed`; `avg` equal to `starts.avg` → `state`, different → `typed`, different and equal to `opened.avg` → `link`; `poverty` with `povertyEstimate: true` → `estimate`, with `lowerLimits: true` too → `lower_limit`; blank `school` → `null`.
  - Every `result` town line set covers every row of `result.towns` (4 lines per row), in result order, ticked or not.
  - The row with no rate today: "Rate today" and "Change" have `value ''` and `whyBlank` equal to `plainText(row.notComputable, data)`.
  - The row with both rates: "Change" `value` is `csvNumber(row.delta, 'rate_per_100')` and `note` is `changeText(row)`'s words without the amount ("goes up" / "goes down" / "no change").
  - A row with `delta: -0.00004` writes `0.0000`, never `-0.0000`.
  - Every line with `value === ''` in `input`/`result`/`new_formula` has a non-empty `whyBlank`.
  - No field of any line matches `/(?<![\w-])(town|ud|su)\/[a-z0-9-]+/` (also on real `site/src/generated/combiner.json` for the first merger study group whose plan is `ready`; `ctx.skip` when the file is missing, as `combiner-default-mode.test.ts:13-17` does).
  - With the foundation set given one entry `verified: false` (a modified copy): every `new_formula` value is `''` and its `whyBlank` is the card's `topLine`.
  - `about` holds "Tax year rules" with `year: 2026` and status "checked by a person"; "Districts combined" names both districts; a left-out district has its own line with its reason.
  - `law` lines are unique by parameter key and each `source` is the citation's `statute`.
  - `combinerReportOrNull` returns `null` for `too_few` and `input` plans.
  - `summary.resultTable.rows` follows `resultRows(..., ticks)` and `summary.shownTowns` equals `shownTownsText(shown, total)`.
- [ ] **Step 2:** FAIL. **Step 3:** Implement. Name rows with `makeCombinerMaps((slug) => nameOf(slug, data))`'s `shortName`/`boxLabel`. **Step 4:** PASS; `combiner-view.test.ts` and `combiner-default-mode.test.ts` unedited and green.
- [ ] **Step 5: Commit** `site: the combiner's report model`.

### Task 5: The foundation page's report

**Files:**
- Create: `site/src/scripts/report/foundation-report.ts`, `site/src/scripts/report/foundation-report.test.ts`, `site/src/scripts/report/box-origins.ts`, `site/src/scripts/report/box-origins.test.ts`
- Modify: `site/src/scripts/model-tool.ts:185-194` (extract `export function yearStatusText(set: RawParameterSet): string` returning the words inside the parentheses; `liveLabel` becomes `` `Live: FY${set.fiscal_year} (${yearStatusText(set)})` ``)

**Interfaces:**
- Consumes: Tasks 2–3; `ModelResult`, `shareUrl`, `Scenario`, `defaultAssumptions`, `MODEL_MAPS`, `stepSetFor`, `cardModel`, `MODEL_CARD_LABELS`, `DIRECTION_WORDS`, `NOT_LAW_NOTE`, `OMISSION_FACTS`, `collectParameters`, `collectBlockers`.
- Produces:
  - `interface OriginLog { set(id: string, origin: InputOrigin): void; clear(id: string): void; get(id: string): InputOrigin | null }` and `createOriginLog(): OriginLog` (`box-origins.ts`).
  - `cardNumbers(result: FoundationResult, year: FoundationYear, blank: ReadonlySet<string>): Array<{ line: CardLine; node: CalcNode }>` (the six lines paired with `y.payment`, `y.supplemental`, `y.cap`, `y.statewidePartBilled`, `y.extraPartBilled`, `y.difference`).
  - `interface FoundationReportInput { result: ModelResult; set: RawParameterSet; foundationSet: RawParameterSet | null; scenario: Scenario; origins: OriginLog; estimates: ReadonlyMap<string, { lowerLimit?: boolean }>; blank: ReadonlySet<string>; loadedDistrict: string | null; cardYear: FoundationYear; link: string; now: Date }`
  - `foundationReport(input: FoundationReportInput): ReportModel`.

- [ ] **Step 1: Read** `model-tool.ts:1185-1420` and write down (in the test file's header comment) the source texts the district load uses; the `source` lines must use those words, not new ones.
- [ ] **Step 2: Failing tests:**
  - `yearStatusText`: a set with `unverified_count: 2` → "2 numbers not checked yet"; `1` → "1 number not checked yet"; `status: 'verified'` → "verified"; else "draft". A source pin that `liveLabel`'s body is `` return `Live: FY${set.fiscal_year} (${yearStatusText(set)})`; `` so the picker's words do not move.
  - `createOriginLog`: `set('econ','state')` then `set('econ','typed')` → `typed`; `clear` → `null`.
  - `cardNumbers` on the real FY2027 + signed foundation set (as `foundation-wire.test.ts` builds it): six pairs, ids in card order, each `node.value` equal to the matching `FoundationYearResult` field.
  - `foundationReport`: `input` lines in `stepSetFor('foundation_best_guess').boxOrder` order, blank boxes with `whyBlank` "left blank", `from` from the log (`estimate` vs `lower_limit` from `estimates`); `result` ends with "Rate today as billed"; five years × seven `new_formula` lines; with the card blocked (a copy of the foundation set with one entry `verified: false`) every `new_formula` value is `''` with `whyBlank` = `topLine` and no digit from a card node appears in any `new_formula` line; `about` "Tax year rules" `status` equals `yearStatusText(set)`; "New formula rules" carries "not law yet"; the link equals `shareUrl(base, scenario, estimated, lowerLimits)` for `base` ending `/model/foundation/`, with no `#`.
- [ ] **Step 3:** FAIL. **Step 4:** Implement. **Step 5:** PASS; `model-tool.live-sets.test.ts` unedited and green.
- [ ] **Step 6: Commit** `site: the foundation page's report model`.

### Task 6: Download and print glue, the block, and its print rules

**Files:**
- Create: `site/src/scripts/report/export-dom.ts`, `site/src/components/ReportTools.astro`, `site/src/styles/report.css`, `site/src/scripts/report/report-print.test.ts`, `site/src/scripts/report/report-tools-source.test.ts`

**Interfaces:**
- Consumes: `reportCsv`, `reportMarkup`, `reportFilename` (Tasks 2–3).
- Produces:
  - `REPORT_WORDS = { download: 'Download the numbers (CSV)', print: 'Print a summary', lead: 'The file and the summary list every number, where it came from, and why any number is blank.' }`
  - `attachReportTools(root: HTMLElement, build: () => ReportModel | null, onExport?: (format: 'csv' | 'summary') => void): { refresh(): void }`: `refresh()` sets the block's `hidden` from `build() === null`; the CSV button makes a `Blob([text], { type: 'text/csv;charset=utf-8' })`, an `<a download=…>`, clicks it, revokes the URL; the print button builds `<section class="report-summary">` from `reportMarkup`, appends it to `document.body`, sets `data-print="summary"` on `<html>`, calls `print()`, and removes both on `afterprint`.
  - `ReportTools.astro` props `{ idPrefix: string }`: `<div class="report-tools" data-report-tools hidden>`, the lead line, and two `<button type="button">`s with ids `${idPrefix}-csv` and `${idPrefix}-print`. It holds no summary section (the glue makes it at print time).

- [ ] **Step 1: Failing tests** (read files as text, as `combiner-print.test.ts` does):
  - `report.css` `@media print`: `html[data-print='summary'] body > :not(.report-summary)` has `display: none`; `html[data-print='summary'] .report-summary` has `display: block`; `.report-tools` has `display: none` (the buttons never print). No rule outside `[data-print='summary']` other than `.report-tools`, so Ctrl+P prints as today.
  - `ReportTools.astro` holds `REPORT_WORDS.download` and `REPORT_WORDS.print` through the import (not retyped), starts `hidden`, and its buttons are `type="button"`.
  - `export-dom.ts` calls `URL.revokeObjectURL` and registers `afterprint`; it contains no `posthog` and no `track(`.
- [ ] **Step 2:** FAIL. **Step 3:** Implement. **Step 4:** PASS; `combiner-print.test.ts` unedited and green.
- [ ] **Step 5: Commit** `site: report tools block, download and print glue`.

### Task 7: Wire `/combiner/`

**Files:**
- Modify: `site/src/components/CombinerWizardPage.astro` (place `<ReportTools idPrefix="combiner-report" />` per OWNER Q4: after the wizard `div`, before "What this tool will not do"; import `report.css`); `site/src/scripts/combiner-tool.ts` (call `attachReportTools(root, buildReport, onExport)` once; call `refresh()` wherever the result is redrawn, next to `drawTownTable()`; `buildReport` calls `combinerReportOrNull` with the island's own `readState()`, `data`, `source`, foundation build, ticks, `fy2025Sum()`, base rate, published average, the decoded link state, the slider year (`yearFromSlider` on the step 9 card's range input), `shareCombinerUrl(location.origin + location.pathname, readState())`, `new Date()`)
- Test: `site/src/scripts/report/combiner-wiring.test.ts`

- [ ] **Step 1: Failing test** (source text, brace-matched bodies as the analytics skill's pins do): `CombinerWizardPage.astro` holds `<ReportTools idPrefix="combiner-report"` once, outside every `data-wizard-panel` and outside `<form id="combiner-form">`; `combiner-tool.ts` calls `attachReportTools(` once and `.refresh()` in the same function that calls `drawTownTable()`; `combinerReportOrNull(` is called with `shareCombinerUrl(`.
- [ ] **Step 2:** FAIL. **Step 3:** Implement. **Step 4:** PASS, and `combiner-page-source.test.ts` (nine panels, ids once, the 25 old ids) unedited and green.
- [ ] **Step 5: Commit** `site: CSV and summary on /combiner/`.

### Task 8: Wire `/model/foundation/`

**Files:**
- Modify: `site/src/components/ModelWizardPage.astro` (render `<ReportTools idPrefix="foundation-report" />` only when `page === 'foundation_best_guess'`, after the wizard `div`, before "Laws and sources used"; import `report.css`; pass `onFieldSet` through to an origin log); `site/src/scripts/model-tool.ts` (add `report(now: Date): ReportModel | null` to `ModelTool`, built from the last `ModelResult`, `readScenario()`, `estimates`, the loaded district, the card's slider year (`yearFromSlider` from `foundation-card-view.ts` on the card's range input), the origin log; feed the log from the existing `onFieldSet` call sites, the form's `input` events and `applyState`)
- Test: `site/src/scripts/report/foundation-wiring.test.ts`

- [ ] **Step 1: Failing tests:** the built `/model/foundation/` page (read from `site/dist`, skip when unbuilt, as `built-model-pages.test.ts` does) has `data-report-tools` once and still no `share-link` id; the built `/model/` page has no `data-report-tools`; `model-tool.ts`'s `report(` uses `shareUrl(` with `window.location.pathname`, never `'/model/'` typed by hand.
- [ ] **Step 2:** FAIL. **Step 3:** Implement. **Step 4:** PASS, with `built-model-pages.test.ts`, `model-page-source.test.ts` and `math-baseline.test.ts` unedited and green.
- [ ] **Step 5: Commit** `site: CSV and summary on /model/foundation/`.

### Task 9: One analytics event (only if the owner says yes to Q6)

**Files:**
- Modify: `site/src/lib/track.ts` (`EventMap.results_exported: { format: 'csv' | 'summary' }`, `EVENT_NAME_SET`), `docs/analytics.md` (row: "`results_exported` | `format` (`csv` or `summary`); `page` | The reader downloads the CSV or prints the summary. No numbers, no file text."), the two `onExport` call sites (Tasks 7–8)
- Test: existing `site/src/lib/track.test.ts` and `track-guardrail.test.ts` (no edit); add `site/src/scripts/report/export-tracking.test.ts`

- [ ] **Step 1: Failing test** `export-tracking.test.ts`: each page passes `onExport` that calls `track('results_exported', { format }, { page })` with `format` straight from the button, and nothing else in the props.
- [ ] **Step 2:** FAIL, then implement, then `npx vitest run site/src/lib/track.test.ts site/src/lib/track-guardrail.test.ts site/src/scripts/report` PASS.
- [ ] **Step 3: Commit** `site: results_exported analytics event`.

### Task 10: Docs, follow-ups, browser walk, full checks

**Files:**
- Modify: `docs/follow-ups.md` (a section for this branch: Item / Where / Options, `OWNER:` on open items), `README.md` (one line under "Current state" or "Known gaps" only if a count there changes), the gap analysis row if PR #148 has merged by then (mark the row's "Missing" as done, link this PR).

- [ ] **Step 1:** `npm run build:data`, `npm run typecheck`, `npx vitest run`, `npm run validate`, `cd site && npm run build && npm run check`. Expected: typecheck clean, test count = baseline + the new files' tests, no skips added.
- [ ] **Step 2: Parity.** `diff -rq site/dist /workspace/scratch/dist-exports-base` lists only `combiner/index.html`, `model/foundation/index.html`, `model/index.html` (shared script chunk only; strip ISO timestamps with `sed -E` before re-diffing), new or renamed `_astro/*.js|*.css` chunks, and nothing else. `cmp` the LTWADM CSV and every `data/groupings/*-compare.csv`.
- [ ] **Step 3: Browser walk** (`npx astro preview` from `site/`): on `/combiner/` pick a merger study group, go to Result, download the CSV and open it with Python's `csv` module: header equals `REPORT_CSV_COLUMNS`, no field matches a slug, every empty `value` on `input`/`result`/`new_formula` has `why_blank`. Click "Print a summary" with print emulation (`cdp('Emulation.setEmulatedMedia', media='print')` after setting the flag by hand) and screenshot: only the summary shows. Press Ctrl+P emulation without the flag: the page prints as on `main`. Repeat on `/model/foundation/` with a loaded district and one typed box. Open the link printed in each summary in a fresh tab: the same boxes fill.
- [ ] **Step 4:** If Task 9 shipped: stub `window.posthog` (the analytics skill's recipe), type a recognisable number, export both ways, and assert the number appears nowhere in the captured calls.
- [ ] **Step 5: Commit** `docs: follow-ups for page exports`; push; open the PR (`vt-open-pull-request` skill).

---

## OWNER questions (rule before Task 2)

1. **OWNER: what is the summary report?**
   (A) A "Print a summary" button that prints a short summary section of the live page through the browser (print to PDF). (B) A separate page (`/combiner/report/?…`) that rebuilds the what-if from the share link and shows only the summary. (C) Only shorten the existing print stylesheet.
   **Recommend A:** it reuses what the page already computed, so it cannot drift from the page; B runs the engine a second time from a second copy of the data and adds a page to keep in step; C cannot drop the boxes and math strips without changing what Ctrl+P prints today.
2. **OWNER: CSV shape.**
   (A) One long file with a `section` column (about, input, result, new formula, assumption, missing, keep in mind, law, source). (B) A few "label, value" lines on top, then a blank line, then a wide town table. (C) Two files.
   **Recommend A:** every line has the same columns, so a spreadsheet filter works and nothing is lost; B breaks most CSV readers at the blank line; C means two downloads that can get separated.
3. **OWNER: which combiner towns go in the CSV?**
   (A) Every town in the result, ticked or not. (B) Only the ticked towns, as the Result table shows.
   **Recommend A for the CSV, B for the printed summary:** the town picker is a viewing filter, and a committee spreadsheet should not silently lose towns; the summary says "Showing N of M towns" as the page does.
4. **OWNER: where do the buttons go?**
   (A) One block right after the wizard, outside the steps, shown once there is a result. (B) On the Result step (combiner) and the last step (foundation). (C) On both Result and step 9 of the combiner.
   **Recommend A:** step 9's boxes come after Result, so a button on Result exports before the reader has filled them; one block keeps one id per page and leaves every step panel (and its pinned tests) as it is. Also: **not on `/model/`** in this plan (it shares the markup); add it there later if wanted.
5. **OWNER: the foundation page has no share link.** The report must carry one (`docs/follow-ups.md:138`).
   (A) Put the link in the CSV and the summary only, built for `/model/foundation/` with no `#step-N`. (B) Also add a "Copy shareable link" button to the page (edits the two tests that pin its absence, closes the follow-ups row). (C) No link on the foundation report.
   **Recommend A** now, and B as its own small PR: a link without `#step-N` opens on the right step today, so the report can carry it without changing the link format.
6. **OWNER: analytics.**
   (A) One event, `results_exported`, with `format` (`csv` or `summary`) and `page`, nothing else. (B) No event.
   **Recommend A:** it says whether the feature is used, carries no number, and the file's text never leaves the browser.
7. **OWNER: Excel and special characters.** Engine sentences use `’` and `—`; Excel on Windows misreads UTF-8 without a byte-order mark.
   (A) Start these two downloads with a UTF-8 BOM. (B) No BOM, like the LTWADM and compare CSVs. (C) Swap curly quotes and dashes for plain ones in the CSV only.
   **Recommend A:** it is invisible elsewhere and fixes the most common reader (Excel); the existing build-time CSVs stay as they are.
8. **OWNER: status words.** The math box's `STATUS_LABEL` ("blocked: parameter unverified", "estimated (from range)") is not 5th-grade.
   (A) New plain words for the export only (`REPORT_STATUS_WORDS`, Design table). (B) Rewrite `STATUS_LABEL` too.
   **Recommend A here:** B changes the math-box markup on both wizard pages and moves the `math-baseline.test.ts` hash, so it should be its own PR.

## Risks and what I could not check

- **Not built or run in a browser for this plan.** The research read the code on `origin/main` at `ce85cf2` and ran `npm run build:data` and `npx vitest run` (green: 254 files, 4,841 tests passed, 43 skipped; no site build). The Blob download, the print flag and the print emulation are untested ideas until Task 10.
- **Print fidelity varies by browser.** Safari ignores some print CSS and does not always fire `afterprint` on iOS; the summary must still be readable if the flag is never cleared (the next normal print would then print the summary only until reload). Task 6 can also clear the flag on `focus` as a fallback.
- **`model-tool.ts` and `combiner-tool.ts` are large islands** (1,573 and 1,576 lines). The wiring adds to them; a reviewer should check that nothing in the export path runs on every keystroke (`refresh()` only toggles `hidden`; the model is built on click).
- **Shared chunk:** `/model/` loads `model-tool.ts`, so its script chunk changes even though its page does not. Parity must allow that and nothing else.
- **"Where each input came from" is a best effort on the combiner:** a reader who types the State's own figure is shown "State figure". The words say "matches the State figure" only if the owner wants that nuance (not planned).
- **The foundation load's source wording** is not pinned here; Task 5 step 1 reads it from `model-tool.ts` first.
- **PR #148 (the gap analysis) is not merged.** This plan cites its row by branch; if the row's wording changes, the plan's scope does not.
- **Pinned tests that must not move:** `math-baseline.test.ts` (`BASELINE`), `combiner-default-mode.test.ts`, `combine-parity.test.ts`, `goldens.test.ts`, `combiner-print.test.ts`, `ltwadm-csv.test.ts`, `built-model-pages.test.ts`, `model-page-source.test.ts`, `combiner-page-source.test.ts`. If any goes red, stop and report; do not re-pin.
