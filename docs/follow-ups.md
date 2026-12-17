# Follow-ups: the what-if wizard (`/model/`)

Work left after the model-wizard branch (`feat/model-wizard`), from the final whole-branch review
(`.superpowers/sdd/model-wizard/final-review.md`, section 5), the build ledger and the task
reviews. File and line numbers are as of the final fix wave. Nothing here changes an engine value.

The four Important items from the final review are done: the State's figure in FY2025, plain
names for rule badges and the step 6 rows, the Result step's reading order, and printing.

## Before merge: owner decisions

| # | Question | Where | Options |
|---|---|---|---|
| a | The step bar lets a reader click forward to a step they have already visited. The spec said "back only"; the plan and the shell say "visited". | `site/src/scripts/wizard/shell.ts:98` | Keep it (the spec now says so), or allow only steps before the current one. |
| b | "Use the example" leaves the poverty, English learner, density and appraisal ratio boxes blank (the page's own example data), so every step from Weights on shows "—". The card promises "Made-up round numbers, so you can check the math by hand." | `site/src/pages/model/index.astro:84-86`; defaults in the same file's boxes | Seed 40 / 8 / 30 / 0.8 (the worked example the tests use), or reword the card. |
| c | "Type my own" stays in example mode, so the reader's own counts are weighed with the made-up weights. | `site/src/scripts/wizard/model-page.ts:124-145` | Switch to the newest live year when "Type my own" is picked, or say so on the card. |
| d | The wizard is a **fixed** 80% of the screen's height, not "at most" 80%. A short step on a 1400px screen sits in a 1120px box. | `site/src/styles/wizard.css:23-24` | Confirm fixed (the same height on every step, no jumping), or use `max-height` with content height. |
| e | The example card switches the mode with a synthetic `change`, so it also fires the `parameter_mode_selected` analytics event. `model_result_viewed` can fire before the reader reaches Result. No new events were added. | `site/src/scripts/wizard/model-page.ts:138-139` | Say so in the PR body (T7 m-2), or skip the event for card clicks. |

## Later

| Item | File:line | Fix |
|---|---|---|
| A slot left `undefined` compares equal to `null`; untested (T1 m1). | `model/src/tags.ts:51` | One test. |
| The `older` period key is lossy for an averaging window of 4 or more years (T2 m1). | `model/src/demographic-counts.ts:32-37`; `model/src/membership.ts:164-169` | Key by index when a window over 2 appears. |
| The expected-tags table comment claims every row comes from the brief (T2 re-review m1). | `site/src/scripts/wizard/tag-coverage.test.ts:41` | Reword. |
| No test that `recompute()` still tags the spending input (T3 m2). | `site/src/scripts/model-tool.ts:946` | A shared `spendingInput()` helper used by the page and the tree matrix. |
| The tree matrix never passes a `cla_estimate` (T3 m6). | `site/src/scripts/wizard/tree-matrix.ts` (scenario list) | Add a scenario. |
| The `!isRule` term filter has no synthetic unit test (T4 M-3). | `site/src/scripts/wizard/formula.ts:282` | Synthetic test. |
| A mutation of `estimateNoteOf` that stops returning null on a missing value survives. | `site/src/scripts/wizard/formula.ts:247` | Test with estimates plus one blank box. |
| `midSentence` would lower-case a future label that starts with "Vermont" or "English". | `site/src/scripts/wizard/formula.ts:164` | Add to its regex when such a label appears. |
| Stale doc comments in the engine types. | `model/src/types.ts:184,198` | Update. |
| Stale comments that call FY2025 a hold-harmless year (the floor is suspended in FY2025–FY2029). | `site/src/pages/model/index.astro:306`; `model/src/membership.ts:529` (comment only) | Reword the comments. |
| The hash regex's strictness is not pinned (T5 m1). | `site/src/scripts/wizard/state.test.ts` | Add `#STEP-2`, `#step-02`, `#step-2/`. |
| No test builds a real link with `shareUrl`, or checks `?est=econ` alone (T5 m2). | `site/src/scripts/wizard/state.test.ts` | Add. |
| The wizard is empty until the script runs (T6 M-2). | `site/src/pages/model/index.astro:74` | Mark the first panel `on` in the markup. |
| The restructure test checks Result contents only in part (T6 M-6). | `site/src/scripts/wizard/steps.test.ts` | Assert the Result contents and the sections after the wizard. |
| The blocked-bands notice says "range box under each one" without naming the step (T6 M-10). | `site/src/scripts/adm-prefill.ts:373` (`blockedBandsText`) | Name the Students step. |
| The "no parameter file" early return skips `onResult`, so the math boxes keep the last year's rows (T7 m-7). | `site/src/scripts/model-tool.ts:885` | Clear the boxes there. |
| The DOM wiring is untested (T7 m-8, re-review m-B: the cards calling `resetDistrict`, the Result links). | `site/src/scripts/wizard/model-page.ts`; `site/src/scripts/model-tool.ts` (`resetDistrict`) | Accept until a DOM test environment exists. |
| "Per student" and "per weighted student" name one quantity on step 6 (T7 m-12). | `site/src/scripts/wizard/steps.ts:166,225` vs the step 6 ask | Align the wording. |
| The `boxes.size !== 1` guard in `blockerTarget` is untested (T7 re-review m-C). | `site/src/scripts/wizard/formula.ts:240` | Synthetic test. |
| In example mode, a law chip reads "from the law: the example, not Vermont law", and the legend says "a number from the law" (T7 re-review m-F). | `site/src/scripts/wizard/math-view.ts:73-74,107` | Reword "from the law" in example mode. |
| The step 6 field help says spending above 118% "raises the homestead tax rate"; in FY2025 that rule is paused. | `site/src/pages/model/index.astro:391` | Add "(except in years the rule is paused, like FY2025)". |
| The State adjustment gloss reads as a real grand-list ratio in FY2025, where the value is 1 (no statewide adjustment until FY2026). | `site/src/scripts/wizard/steps.ts:300` (`LAW_GLOSS`) | Add a year note, or skip the gloss when the value is 1. |
| "Weighted students before the floor" and its floor badge show in every live year, though no floor applies; step 5's chip "weighted students · step 4" lands on a step with no row of that name. | `site/src/scripts/wizard/steps.ts:214` | Name the folded row "weighted students" when the floor is off. |
| Step 6 shows "The State's figure" twice (h2 and the first legend). | `site/src/pages/model/index.astro` (step 6 panel) | Rename the legend. |
| The Result blocker list (already on main) says "Fill in the 'FY2026 average daily membership, prekindergarten' box"; no box carries that name. | `site/src/scripts/district-inputs.ts:171` | Use `BOX_LABEL`. |
| The notices pinned above the step bar scroll out of view once a step change centres the wizard. | `site/src/scripts/wizard/shell.ts:200` | Scroll so the notices show, or repeat a short notice inside the wizard. |
| The "Load a district" fieldset stays visible after "Use the example" or "Type my own". | `site/src/scripts/wizard/model-page.ts:132` | Hide it on those cards. |
| Forced colors: the narrow-screen "has blanks" dot is a background only and disappears; the lit chip loses its yellow; the current step is marked only by bold. | `site/src/styles/wizard.css:280,566` | `@media (forced-colors: active)` rules: an outline on `.lit`, a border on the dot, an underline on the current step. |
| No `hashchange` handling: editing the hash in place does not move the wizard. | `site/src/scripts/wizard/shell.ts` | An optional listener. |
| Two "Show the work" labels overflow 9px at 390px and are clipped. | `site/src/styles/global.css:674` (`.step-label`) | `overflow-wrap: anywhere` on `.step-label` inside `.wizard`. |
| About 40 tab stops before Next on steps 4 and 6. | `site/src/pages/model/index.astro:487` | A skip link, or Next before the math in tab order. |
| Every keystroke redraws all six math boxes (median 7.6 ms, p90 46 ms in the dev build). | `site/src/scripts/wizard/model-page.ts:77` | Draw the current step's box at once and the rest later. |
| The vitest run writes and pushes to temporary bare repos under `/tmp` (tool tests, already on main). | tools tests (`trackers-weekly-*`) | Move them under a repo-local scratch folder. |
| The plain `check:seo` fails after a build without `SITE_URL`. | `site/scripts/check-seo.mjs` | Document it (done in the plan), or make the script say why. |

### From the re-review of the final fix wave (`final-rereview.md`)

- Print: rows can split across pages and headings can be stranded at a page bottom (`wizard.css`, print block): add `break-inside: avoid` on rows and `break-after: avoid` on headings.
- Print: "Go to step N" links print, but no step numbers do; hide them in print.
- Print: law lines print folded away; open the disclosures in print.
- In FY2025 the State's figure box is still marked required and red (already on main), which now contradicts the step bar showing no blanks (`index.astro` required marker).
- "spending as a share of the yield" reads oddly when the number is over 1 (`steps.ts` step 6 chip name).
- The averaging badge says "two years" as fixed text, and the floor badge says "this year" in example mode (`steps.ts` RULE_NAME).
- "In legal words" could be "In the law's terms", which is more exact (`math-view.ts` disclosure label). Optional.
- `wizard.css:15` comment says "at most 80%", but the height is fixed at 80dvh.
- Two comments still call FY2025 a hold-harmless year: `site/src/pages/model/index.astro:306` and `model/src/membership.ts:529` (the second is in the engine; comment only).

## From the foundation compare card (branch `design/foundation-compare`, phase 1)

Nothing here changes an engine value. Line numbers are as of the Task 9 commit.

| Item | File:line | Fix |
|---|---|---|
| **Merged districts have no caller.** The "sum the old districts' FY2025 spending" rule is a tested pure helper, but the registry has no predecessor links (`successor` is null on all 268 towns and 64 union districts), and the picker lists only current districts that all have FY2025 spending. Nothing calls it until the combiner hand-off. | `site/src/scripts/foundation-prefill.ts:37` (`sumPredecessorSpending`) | Wire it when the combiner hands over a merged district. |
| **Other measures to restate with the deflator.** The card restates only the base amount and FY2025 spending. The spending history (the budget charts, per-pupil figures across years) is the pilot to try next; each measure needs its own review of which price series fits. | `model/src/deflator.ts`; `site/src/scripts/foundation-card.ts` | Pick one measure, pin its numbers, then add. |
| **Keystroke cost, measured on a production build** (`site/dist` served by `python http.server` on :4102, Chromium, example mode at the Result step, one `input` event per keystroke, 40 keystrokes per run, 5 runs). The timer covers `recompute()` and everything the page draws after it (all six math boxes, the compare math box, the card) and stops when the event returns. On a card box (`foundation-rate`): median 5.9 to 7.2 ms, p90 6.7 to 9.4 ms, worst single 16.2 ms. On a normal box (`spending`): median 6.0 to 6.5 ms, p90 7.0 to 9.5 ms, worst single 25 ms. With a forced layout added: median 13.5 to 16.3 ms, p90 15 to 25 ms. The older figure (median 7.6 ms, p90 46 ms) was a dev build with six boxes, so it is not a like-for-like comparison. Per-run numbers are in `.superpowers/sdd/2026-12-16-foundation-compare/task-9-report.md`. | `site/src/scripts/wizard/model-page.ts:85` (`onResult`) | None needed at this cost. If a slow phone shows lag, draw only the open step's box at once. |
| **Reading sign-off R1 to R10 is open.** All 21 `foundation_formula.*` parameters are `verified: false` with `verified_by: null` and no `verified_date`; every box in `docs/foundation-signoff-worksheet.md` is unticked (0 ticked, 35 open). The owner has not countersigned. Live modes show no card number until then. | `model/parameters/fy2030-foundation.yaml`; `docs/foundation-signoff-worksheet.md` §4 | Owner ticks and countersigns; then the `vt-parameter-signoff` skill writes the names. No key name changed during the build, so the worksheet's key list is current. |
| `npm run params` and `npm run params -- --stale` match only `fyNNNN.yaml`, so they do not see `model/parameters/fy2030-foundation.yaml`. (`npm run validate` does see it.) | `tools/src/cli/params.ts:30` | Widen the file match to `fy\d{4}(-[a-z-]+)?\.yaml`. |
| The model page ships the compare code to `/combiner/` through the shared model-tool chunk (+11.9 KB). | `site/src/scripts/model-tool.ts` | Load the compare code on `/model/` only (a dynamic import behind the card). |
| The compare math box's row names lack "at least" / "at most", while the card lines carry them. | `site/src/scripts/wizard/steps.ts` (compare rows); `site/src/scripts/foundation-card.ts` | Name the direction in the row label. |
| The direction words ("at least", "at most", "an assumption") for the headings and the year table live in `index.astro`, not in `cardModel`. A reword has to touch two places. | `site/src/pages/model/index.astro:545-560` | Move the heading text into `cardModel` and let the view write it. |
| "Type my own" clears the card's three boxes in DOM glue, which no test covers. | `site/src/scripts/model-tool.ts:1516` (`resetDistrict`) | Move the clearing into a pure function and test it. |
| **A human check is still needed** for the screen reader (the card's live region and the slider), the print preview (the card, the strip table), and the slider's tick labels (at 390 px and with a large text size). | the card in `index.astro`; `site/src/styles/foundation-card.css` | Someone with a screen reader and a printer or PDF preview. |
| The two PR screenshots (the card on a phone-size window and on a wide one) need retaking from the final build, since the fix round changed the card. | PR text | Retake them. |
| **A future real ranged weight that leaves a rate flat loses its band** on `state.excess`, `state.adjustment` and `state.equalized`. A range whose low equals its high now counts as no range (the one-point range rule, needed because every foundation parameter carries one). Four rows in two synthetic fixtures already show it. | `model/src/parameters/parse.ts:165`; `site/src/scripts/wizard/formula.ts` | When a real weight gets a true range, pin those three rows in `formula.test.ts` and decide whether a flat band should still show. |
| `npm run check` prints a hint that `InputField` is imported and unused. | `site/src/scripts/model-tool.ts:84` | Drop the import. |

### Deferred minors from the build ledger and the final review (by task)

Each row is a minor the reviews left open. Nothing here changes an engine value. Line numbers are approximate.

| Item | File:line | Fix |
|---|---|---|
| **T1.** The CLI's hash check against `provenance.yaml` is wired but no test runs the CLI. | `tools/src/cli/deflator-import.ts`; `tools/src/bea/record.ts` (`verifyArtifactHash`) | A test that a changed workbook stops the import. |
| **T1.** The parser's `value <= 0` and non-number cell cases have no test. | `tools/src/bea/parse.ts`; `tools/src/bea/parse.test.ts` | Two synthetic sheets. |
| **T1.** The `buildDeflatorRecord` test has no Q1 or Q2 keys, so it does not show the quarter key order. | `tools/src/bea/record.test.ts` | Add a Q1 and a Q2 row. |
| **T1.** The record schema is not tested with a `null` or a boolean where a number belongs. | `tools/src/bea/record.test.ts`; the record schema | Two negative cases. |
| **T1.** `loadDeflatorRecord` is a bare cast, not a schema check. | `tools/src/bea/record.ts`; `tools/src/cli/build-data.ts` | Parse the file with the schema on load. |
| **T1.** `extracted_date` is today's date, so a re-import on another day changes the file even when nothing else changed. | `tools/src/cli/deflator-import.ts:41` | Keep the old date when the workbook hash is the same. |
| **T1.** No test names `bea-deflator` in `NON_BUDGET_DIRS`. | `tools/src/warehouse-budgets.ts:19` | One test that the folder is skipped as a budget folder. |
| **T2.** `latestFullFiscalYear` walks back two years, which is arbitrary, and its quarter 3 shift is redundant. | `model/src/deflator.ts:59` | Reason it out in a comment, or simplify. |
| **T2.** `restate` does not guard a non-finite amount. | `model/src/deflator.ts:79` | Return null for a non-finite amount; one test. |
| **T3.** `formatRange` with `low === high` prints a band of one point. | `model/src/node.ts:84` | Print the point alone; one test. |
| **T3.** No test for a one-point range at the node level (the ruling is carried in the card and the math box). | `model/src/parameters/parse.ts:165`; `model/src/node.test.ts` | One node-level test. |
| **T3.** `docs/parameter-verification.md` wording on the foundation set was left rough. | `docs/parameter-verification.md` | Reread beside the worksheet. |
| **T3.** The phase-in entries cite Sec. 80(a) only; Sec. 82(a) is not quoted. | `model/parameters/fy2030-foundation.yaml` (phase-in shares) | Add the Sec. 82(a) quote when the owner signs. |
| **T3.** `isFoundationSet` throws on an undefined file. | `site/src/lib/parameter-sets.ts:19` | Guard it. |
| **T3.** No test pins the shape of the built `parameters.json` (the file is always present). | `site/src/lib/parameter-sets.test.ts` | One shape test. |
| **T4.** Import order in `engine.test.ts`. | `model/src/engine.test.ts:44` | Reorder. |
| **T5.** The missing-series source text is dropped for a null input. | `model/src/node.ts` (input node source) | Keep the source text on a null node. |
| **T5.** Untested edge cases: spending blank, statewide rate blank, FY2025 box 0, a tiny long-term membership. | `model/src/foundation-payment.test.ts` | One test each. |
| **T5.** The real-file block is the only place the engine and the real parameter file meet. | `model/src/foundation-payment.test.ts` | Add a second real-file check when the owner signs. |
| **T6.** The chip source text uses citation style ("NIPA Table 1.1.9 line 26", "2026Q3"), not plain words. | `model/src/foundation-payment.ts:165-166` | "U.S. price series for state and local government", "quarter 3 of 2026". |
| **T6.** The legend does not explain the dotted data chip. | `site/src/scripts/wizard/math-view.ts:212` | Add "dotted: a number from a price series". |
| **T6.** `sourceOf` reads the source back out of the explanation text, so it depends on the node's text format. | `site/src/scripts/wizard/formula.ts:153` | Carry the source as a field on the node. |
| **T6.** A stale comment. | `site/src/scripts/wizard/steps.test.ts:129` | Reword. |
| **T6.** The 2034 payment row is bare (operator "value"). | `site/src/scripts/wizard/formula.ts` | Name the rule it comes from. |
| **T6.** No test of a narrow real range in the compare rows. | `site/src/scripts/wizard/formula.test.ts` | One test. |
| **T6.** The "puts compare boxes ahead of wizard boxes" test never lists spending or the appraisal ratio. | `site/src/scripts/wizard/formula.test.ts` | Add a foundation scenario with spending blank. |
| **T7.** The engine's own text leaks for any blocker other than the three the card maps. | `site/src/scripts/foundation-card.ts:121` (`plainNeed`) | Map the rest, or fall back to a plain sentence. |
| **T8.** The DOM glue has surviving mutants (M5, M6, M17 to M24). | `site/src/scripts/foundation-card-view.ts`; `site/src/scripts/model-tool.ts` | Accept until a DOM test environment exists. |
| **T8.** A missing parameter key crashes `buildFoundation` outside the `foundationOrNull` try, and its error says "FY2027 parameter set". | `site/src/scripts/model-tool.ts:1150` | Move it inside the try; name the set that failed. |
| **Final review.** Page weight: `/combiner/` HTML grew 38.9 KB from the inline parameter JSON, and `/model/` grew 50 KB with the whole BEA series back to 1947. | `site/src/pages/combiner/index.astro`; `site/src/pages/model/index.astro` | Inline only the quarters the page uses, or fetch the series on demand. |
| **Final review.** `differenceText` is read only by tests. | `site/src/scripts/foundation-card.ts:57,317` | Use it in the view or drop it. |
| **Final review.** `EXTRA_BOXES` repeats `COMPARE_BOXES`. | `site/src/scripts/wizard/boxes.ts` | Derive one from the other. |
| **Final review.** `/methodology/` still says "set to start with the 2028 to 2029 reorganization" (the Act 170 start is July 1, 2029), and "they will show a range" now reads as if it were about the foundation numbers. | `site/src/pages/methodology/index.astro:256-265` | Reword both. |
| **Final review.** Reading level: "newcomer", "income-based homestead exemption", "homestead rate step" and "appraisal ratio" are not explained on the page. | `site/src/scripts/foundation-card.ts:140,150`; `site/src/pages/model/index.astro:605` | Add a short gloss or plainer words. |
| **Final review.** The live region can read "...: —." when a line has no number. | `site/src/scripts/foundation-card-view.ts` (live sentence) | Leave the dash out of the sentence. |
| **Final review.** Nobody checked the transition-gap modelling against Secs. 80(c)(3) and 82(b) of Act 170, or the floor omission against the law text. | `model/src/foundation-payment.ts`; `model/parameters/fy2030-foundation.yaml` | A reading against the Act text, then the owner's sign-off. |

## From the Foundation Formula Best Guess page (branch `design/foundation-page`)

| Item | File:line | Fix |
|---|---|---|
| A shareable link for the Best Guess page (share-link.ts is tied to the main form's boxes). The page has no "Copy shareable link" button. A `/model/?...` link with its path changed to `/model/foundation/` still fills the boxes, but `#step-N` names a different step there. | `site/src/scripts/share-link.ts`; `site/src/pages/model/foundation/index.astro` | Give the link format a page id, then add the button to the page. |
| **Task 1 review.** The card reads `prior-year-membership` only while the hold-harmless floor is on; the test says "never read", true only while the floor is off in all three sets (the box is shown iff the floor is on, `model-tool.ts:997`, not "when a small school is named"). | `site/src/scripts/wizard/card-boxes.test.ts:8,30,201,265,272`; design and plan text | Reword to "while the floor is off"; optionally add a floor-on cell that asserts the box is read. |
| **Task 1 review.** `density` 150 is not pinned on its own (only `density-blank`); the 4,000,000 check compares only today and new-formula rate for 2030; test title at line 185 overclaims "not blocked". | `card-boxes.test.ts:185,262` | Add a density-150 cell; compare the full signature at 4,000,000; rename the test. |
| **Task 2 review.** Step sets share `WIZARD_STEPS` step objects and nothing is frozen; `boxOrder` pin is not literal; the new-page `openingStep` tests cannot tell the compare branch from the last-step branch; stale test name ("the brief says 8"). | `site/src/scripts/wizard/page-steps.ts:43-61`; `page-steps.test.ts:105,147-151` | Freeze or copy the arrays; pin `boxOrder.slice(-3)`; rename the test. |
| **Task 3 review.** No unit test imports `modelWizard`, so its use of the step set (`model-page.ts:43,71,93,98,103,112,126,217-220`) is guarded only by the shell panel-count check and browser checks. Stale header comment ("a carried number is always a green button"). A plain carried chip has no title saying where the number comes from. | `site/src/scripts/wizard/model-page.ts`; `math-view.ts:11,84-92` | A jsdom test of `modelWizard` with each step set; fix the comment; consider a short title on the plain chip. |
| **Task 4 review.** No test guarded `data-page`, the slot names or the `step()` lookup before Task 5; `docs/follow-ups.md` (about 9 rows) and `docs/release-readiness.md:22` still cite `site/src/pages/model/index.astro`, which is now a 13-line wrapper. | docs | Point the old rows at `site/src/components/ModelWizardPage.astro`. |
| **Task 5 review. Reworded on the new page (final review I1); `/model/`'s table still has the row.** The "What we assumed" table lists the engine's "Consolidation factor" merger row on both pages (`renderAssumptions` `model-tool.ts:723-743`, `defaultAssumptions()` `model/src/scenario.ts:53-69`); its wording is above 5th grade and the new page has no merger box. The new page's slot sentence ("the guesses this page starts with") over-claims. **Owner decision.** | `site/src/scripts/model-tool.ts:878`; `site/src/pages/model/foundation/index.astro` | Reword the slot, or filter the table to the rows a page uses. |
| **Task 5 review.** Stale comments: `wizard.css:28-32` (six panels, "Result panel and then the compare step's panel"), `~588-590` (print), `357` ("after Result"), `model-page.ts:54`. `step('start')…step('compare')` run for every page (`ModelWizardPage.astro:53-60`), so a future page without one of those steps fails the build. | files named | Fix the comments; move the lookups inside their `hasStep` guards. |
| **Task 6 review.** (`combiner/index.astro:21` "use the Funding & Taxes." fixed to "...Funding & Taxes page." by the controller.) `rename.test.ts:27` (the pattern) misses "what if tool" and does not scan `site/src/scripts` comments; `groupings/index.astro:68,73` says "in the tool"; the old commit title stays on `/changelog/`. | files named | Widen the pattern to `what[-\s]?if[\s-]+tool`; decide on "in the tool". |
| **Final review.** The built-page tests (`built-model-pages.test.ts`, `rename.test.ts` built check) skip in CI, because `validate.yml:77-97` runs `npm test` before `build:site`. | `.github/workflows/validate.yml` | Run those test files again after `build:site`. |
| **Final review.** 313 town and SU pages call `/model/` "modeling tool" (a third name). `/model/`'s meta description and the home card still say "merger or closure what-if", but the page has no merger box. | `site/src/pages/su/[slug].astro:487`, `town/[slug].astro:230`; `model/index.astro` meta; `index.astro:86-87` | Owner: pick the name and the description. |
| **Final review.** Inherited jargon on both pages ("average daily membership", "common level of appraisal", "hold harmless floor", "homestead rate step", "newcomer counts"); the analytics `page` property has no automated test (`model-tool.ts:865-875`); `model_result_viewed` fires on the new page, which has no Result step; the Task 1 builder probe (g) changed `tree-matrix.ts`, not `recompute()`. | shared copy; `model-tool.ts` | Later. |
| **Final review.** More stale "what-if" and "/model/ page only" comments: `wizard.css:635`, `state.ts:2`, `model-page.ts:2`, `steps.ts:2`, `boxes.ts:2`, `global.css:865`. Two lead-ins in a row in the new page's "leaves out" fold (`foundation/index.astro` limits slot, then `ModelWizardPage.astro:709`). | files named | Later. |
| **Final review. OWNER.** "It is not law yet": Acts 73 and 170 are law and the formula is not in effect yet. The card, intro and meta description use "not law yet". | `steps.ts:107`, `foundation-card.ts:102`, `foundation/index.astro` | Owner's wording. |
| **Design drift.** The approved design said the Sparse step would show "density only"; the card also reads the small-school boxes over the excess-spending threshold, so the new page shows the full sparse step, as on `/model/`. | `docs/superpowers/specs/2026-12-17-foundation-page-design.md` | Owner may overrule; hiding the two boxes is a small edit but makes today's rate wrong for districts with a small school. |

## From the combine-districts wizard (branch `feat/combiner-wizard`, phase 1)

Nothing here changes an engine value. Line numbers are as of the Task 15 commit.

| Item | File:line | Fix |
|---|---|---|
| **Page weight, measured.** Built `/combiner/` HTML is 570,329 bytes (gzip 63,956), up from 541,410 (gzip 58,942) on `origin/main` `cbbeb3b`: +28,919 bytes (gzip +5,014). The JSON handed to the island: parameter sets 147,711 bytes (155,276 as written in the HTML; unchanged); `combiner.json` 330,603 (370,241; unchanged); new, the FY2025 spending slice for the 131 districts 12,976 (14,446); new, the price series from FY2025 on 610 (674; `/model/` ships the whole series, 5,480). The rest of the growth is the nine steps' markup. Measured on a production build (`SITE_URL` set) with a script that reads each `define:vars` string out of the built page. | `site/src/components/CombinerWizardPage.astro:33-37` | The FY2025 slice could keep only `value` per district (Task 10 note). The parameter JSON carries every set, though the page runs only FY2026 and the foundation set: ship those two. |
| **Sign-off sentence.** The Result step keeps the old page's sentence word for word: "The law's numbers this page uses for FY2026 were checked against the text of the law. A person has not yet signed off on that check." (owner decision 2 in the spec). **Owner may want it reworded.** | `site/src/components/CombinerWizardPage.astro:385-386`; pinned in `site/src/scripts/combiner-page-source.test.ts:186-191` | Owner's wording; then update the pin. |
| **Engine labels on step 9.** Two engine labels still read as about today's rate and "your district" on `/combiner/`, where both rates are "if combined": "Today's rate above the statewide rate" and "Your district's education spending in FY2025". They show in step 9's "In legal words" folds, and the second is the reason a blank FY2025 box gives. Engine labels are frozen in phase 1 (no label changes; the parity pin). The card's lines and the step 9 math rows already use the combiner's own words. | `model/src/foundation-payment.ts:247,277`; `site/src/scripts/combiner-steps.ts` (`withCardBoxes`) | Owner: reword the two engine labels neutrally ("The rate under today's rules above ...", "Education spending in FY2025"), which also changes `/model/`; or give the "In legal words" fold a page override. |
| **State-placed students: who they are is not glossed.** The combiner's gloss says only how the law counts them ("counts them on their own, for the newest year only, not averaged over two years"), which matches `model/statute/2026-12-16/16-vsa-4001.txt` (7)(A)(B). Who they are is defined in 16 V.S.A. § 11(a)(28), which § 4001 points to and which is not in the repo. | `site/src/scripts/combiner-steps.ts:37-39`; `model/statute/` | Fetch 16 V.S.A. § 11 with `npm run vt:fetch`, add it under `model/statute/`, then add a plain "who they are" gloss. |
| **Footer says "Official AOE site".** The combiner spells out "Agency of Education (AOE)" on step 9, but the shared footer uses the bare acronym on every page. Not changed in this phase (shared layout). | `site/src/layouts/Base.astro:170` | "Official Agency of Education site", site-wide; owner's call. |
| **Wording left for the owner.** A blocked district's reason says "The State hides N of its student counts." where the page elsewhere says "withheld"; a group row says "3 of 8 can run" where its meter says "can be combined". Both are pinned by tests, so the copy review did not change them. | `site/src/scripts/combiner-view.ts:210`; `site/src/scripts/combiner-groups.ts:244` | "The State held back N of its student counts."; "3 of 8 can be combined". Update the pins with the words. |
| **Analytics helper not shared yet.** The combiner tags its events with `page` through the tested pure `withWizardPage`; `model-tool.ts` keeps its own inline copy, left alone so `/model/` stays byte-identical in phase 1. | `site/src/scripts/model-tool.ts:777-786`; `site/src/scripts/wizard/event-page.ts` | Point `model-tool.ts` at `withWizardPage` in phase 2, when `/model/` changes anyway. |
| **Phase 2 is pending:** the multi-town view (town picker, per-town rate table, strip tabs) on `/model/` and `/model/foundation/`. It starts only after phase 1 merges. | `docs/superpowers/plans/2026-12-17-combiner-wizard-phase-2.md`; spec "Multi-town view" | Run the phase 2 plan. |

## Could not verify

- A real phone: iOS Safari or Android `dvh`, the on-screen keyboard over the 80% box, nested scroll.
- A real screen reader's announcements (only the aria attributes and the live-region text were checked).
- Real Windows High Contrast (forced colors were emulated in Chromium only).
- That PostHog events fire (analytics are off in dev; the code paths were read instead).
- A hidden tab mid-slide (covered in earlier walks, not repeated in the final review).
- The bundle's effect on other pages that share the model-tool chunk (`/combiner/`).
- Printed output on paper (print media was emulated, and a PDF was made with Chrome; nothing was printed).
- The statute text for Act 84 Sec. 3 (nothing was fetched; the parameter files' citations stand).
- Performance on a low-end phone.
