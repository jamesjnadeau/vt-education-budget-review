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
| ~~**Reading sign-off R1 to R10 is open.**~~ Done: James Nadeau signed all 21 `foundation_formula.*` entries on 2026-12-17. **Owner decision 2026-12-19:** `fy2030-foundation.yaml` stays `status: draft` until the formula starts (no published figure can reproduce it before then). Still open: the Sec. 82(a) quote and the transition-gap / floor reading (rows below; worksheet `docs/foundation-transition-review-worksheet.md`). | `model/parameters/fy2030-foundation.yaml`; `docs/foundation-signoff-worksheet.md` §4 | Done; revisit the status when the formula takes effect. |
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

Nothing here changes an engine value. Line numbers are as of the Task 15 commit (`9abfff1`).

The rows come from the per-task reviews, the fix-round reports and the build ledger of the phase 1 run (`.superpowers/sdd/combiner-wizard-phase-1/`, git-ignored). Each cite was checked against the tree at `9abfff1`; where a reviewer's line had moved, the cite here is the current one. A tag such as "T8 M1" means the Task 8 review, minor 1. Findings a later fix round already closed are not listed.

### Before launch

Wording a visitor reads, owner decisions, and anything that could read as wrong.

| Item | File:line | Fix |
|---|---|---|
| ~~**Sign-off sentence.**~~ Done 2026-12-19: the Result step now says "A person signed off on that check on November 25, 2026." (`fy2026.yaml` is `status: verified`, countersigned 2026-11-25.) | `site/src/components/CombinerWizardPage.astro`; pinned in `site/src/scripts/combiner-page-source.test.ts` | Done. |
| **Engine labels on step 9.** Two engine labels still read as about today's rate and "your district" on `/combiner/`, where both rates are "if combined": "Today's rate above the statewide rate" and "Your district's education spending in FY2025". They show in step 9's "In legal words" folds, and the second is the reason a blank FY2025 box gives. Engine labels are frozen in phase 1 (no label changes; the parity pin). The card's lines and the step 9 math rows already use the combiner's own words. The step 9 fix round found two more strings in the same folds: "before your town's appraisal ratio" and a slug in a reference ("town/enosburgh common level of appraisal"); the scan test leaves those folds out (T14b fix round). | `model/src/foundation-payment.ts:247,277`; `site/src/scripts/combiner-steps.ts` (`withCardBoxes`) | Owner: reword the two engine labels neutrally ("The rate under today's rules above ...", "Education spending in FY2025"), which also changes `/model/`; or give the "In legal words" fold a page override. |
| **State-placed students: who they are is not glossed.** The combiner's gloss says only how the law counts them ("counts them on their own, for the newest year only, not averaged over two years"), which matches `model/statute/2026-12-16/16-vsa-4001.txt` (7)(A)(B). Who they are is defined in 16 V.S.A. § 11(a)(28), which § 4001 points to and which is not in the repo. | `site/src/scripts/combiner-steps.ts:37-39`; `model/statute/` | Fetch 16 V.S.A. § 11 with `npm run vt:fetch`, add it under `model/statute/`, then add a plain "who they are" gloss. |
| **Footer says "Official AOE site".** The combiner spells out "Agency of Education (AOE)" on step 9, but the shared footer uses the bare acronym on every page. Not changed in this phase (shared layout). | `site/src/layouts/Base.astro:170` | "Official Agency of Education site", site-wide; owner's call. |
| **Wording left for the owner.** A blocked district's reason says "The State hides N of its student counts." where the page elsewhere says "withheld"; a group row says "3 of 8 can run" where its meter says "can be combined". Both are pinned by tests, so the copy review did not change them. Two more: Group 14 reads "1 of 1 can run" beside "Needs two or more districts that can be combined." (T12 m6), and "hides N" counts hidden bands over both years, so a district with two hidden bands each year reads "hides 4" (T9 review). | `site/src/scripts/combiner-view.ts:210`; `site/src/scripts/combiner-groups.ts:244` | "The State held back N of its student counts."; "3 of 8 can be combined". Update the pins with the words. |
| **Start ask.** "a merger study group" has no gloss, and the ask says supervisory unions "share one main office" where the Start card says "central office" (T8 M1, M4). | `site/src/scripts/combiner-steps.ts:19`; `site/src/components/CombinerWizardPage.astro:99` | Gloss "study group"; use one word for the office. |
| **Average daily membership gloss.** The Check ask says "the average number of students in school each day", which reads as attendance; the old page said "enrolled across the school year" (T8 M1; T11 notes two explanations for one term). | `site/src/scripts/combiner-steps.ts:37-38` | Use the old enrollment wording. |
| **"Lower-income" is not explained.** The Extra weight ask does not say it means 185 percent of the federal poverty level, and the chips say "low-income" where the box says "lower-income" (T8 M3). | `site/src/scripts/combiner-steps.ts:50`; `site/src/scripts/wizard/steps.ts:174,176` | Put the 185 percent line in the box note; pick one word. |
| **The sparse ask leaves out two limits.** A district needs 55 or fewer people per square mile for any small-school weight, and a school must have under 250 students (`weights.small_school.*` in `model/parameters/fy2026.yaml`). A reader at 120 people per square mile could be led to type a school in (T8 M2). | `site/src/scripts/combiner-steps.ts:59-60` | Add both limits to the ask. |
| **The Act 73 gloss is the builder's wording.** "a 2025 law that sets up a new school funding formula" is not from a statute line. The ledger asked for a legal-status read in Task 15, and none is recorded (T8 fix round). | `site/src/scripts/combiner-steps.ts:100` | Owner or a statute reading checks the sentence. |
| **"Your numbers" in the math box.** The chip title says "Your number in “box”" even on chips whose number is "combined from ...", and the heading says "The math, with your numbers plugged in", also above a "Fix these boxes first" note where no numbers are plugged in (T8 review; T14a M5). The `/model/` strips share this code. | `site/src/scripts/wizard/math-view.ts:61,222,250` | A combiner-only chip title through the maps, and a plain title for the note. |
| **Strip header.** "Rate if combined, as billed, an assumption": the rate is never billed (T11 M5). | `site/src/components/CombinerWizardPage.astro:430` | "Rate if combined, an assumption". |
| **"In the boxes below".** The blank-boxes fold says to enter the figures "in the boxes below", but on the Check step only the State-placed box is below; the other counts are on the next two steps (T11 M6). | `site/src/components/CombinerWizardPage.astro:68` | "in the boxes on this step and the next two", or no place word. |
| **The picker's reason is a fragment in engine words.** "Can’t be shown: rate blends more than one district (Fairfield, Maple Run Unified Union School District #57)." (T14a M2) | `site/src/scripts/combiner-strips.ts:154,216` | "Can’t be shown yet: this town pays school tax to more than one district (...)". |
| **The picker help names the steps loosely.** It says "on the Spending, Result and new formula steps"; step 9's title is "How the new formula would work" (T14b M5). | `site/src/scripts/combiner-strips.ts:226` | "the new formula step", or its title. |
| **The same message shows twice on step 3.** With fewer than two districts that can be combined, the panel's notice ("Go back to step 2 ...") and the Check step's own sentence and button both show (T12 m4). | `site/src/components/CombinerWizardPage.astro:170`; `site/src/scripts/combiner-tool.ts:503-508` | Skip the panel notice on the Check step. |
| **The step 9 card does not name its town.** The two rate lines and the year strip are for the open tab's town, but only the tab or select above says which; a reader who scrolled cannot tell (T14b M11). | `site/src/scripts/combiner-tool.ts:910-948` (`drawStep9`); `site/src/scripts/combiner-foundation.ts:35` (`COMBINER_CARD_LABELS`) | A caption such as "For Enosburgh" above the rate lines. |
| **A source line says "in this build".** `ADM_SOURCE` reads "...as resolved in this build" and shows on the page. It is on `main` too (T15). | `site/src/scripts/combiner-view.ts:126` | Reword without "build". |
| **The shown change can be $0.0001 off.** In 13 of 70 real rows the step 9 table's change is not (shown new rate minus shown rate under today's rules), because it comes from the unrounded numbers. `/model/` has the same pattern (T10 M3). | `site/src/scripts/combiner-foundation.ts:189`; `site/src/scripts/foundation-card.ts:421` | Work the combiner rows' change from the two rounded figures, or say the figures are rounded. |
| **Eight foundation keys the engine never reads.** Turning one to unverified leaves the card's numbers showing, because the card checks only the nodes under the years' roots. The test pins the list; changing the rule changes `/model/` too (T10 fix round). | `site/src/scripts/combiner-foundation.test.ts:450` (`UNREAD`); the card's check in `site/src/scripts/foundation-card.ts` | Owner ruling: keep the rule, or check the whole set. |
| **A plan blocked by a bad box does not name the districts left out.** For an `input` plan the Result and the status line say nothing about them (T7 re-review minor 2). | `site/src/scripts/combiner-view.ts:446`; `site/src/scripts/combiner-tool.ts:1025` | Say who was left out there too. |
| **A second blocked Next is not announced.** `setText` writes only when the text changes, so a screen reader does not hear the same note again (T13 m4). | `site/src/scripts/combiner-tool.ts:232-234`; `:1450-1453` (`afterMove`) | Clear the note before setting it again when a move is blocked. |
| **"english learners" in lower case.** `midSentence` lower-cases "English learners" in needs lines such as "Students from lower-income homes and english learners are blank". It shows today on `/model/` and on steps 3 to 9 here (T14a M10; T14b M10). | `site/src/scripts/wizard/formula.ts:186` | Keep "English" capitalised (the `midSentence` row under the top-level "Later" heading is the same function). |

### Before scale-up

Cost that grows with more towns, more schools or more pages; and the next phase.

| Item | File:line | Fix |
|---|---|---|
| **Page weight, measured.** Built `/combiner/` HTML is 570,329 bytes (gzip 63,956), up from 541,410 (gzip 58,942) on `origin/main` `cbbeb3b`: +28,919 bytes (gzip +5,014). The JSON handed to the island: parameter sets 147,711 bytes (155,276 as written in the HTML; unchanged); `combiner.json` 330,603 (370,241; unchanged); new, the FY2025 spending slice for the 131 districts 12,976 (14,446); new, the price series from FY2025 on 610 (674; `/model/` ships the whole series, 5,480). The rest of the growth is the nine steps' markup. Measured on a production build (`SITE_URL` set) with a script that reads each `define:vars` string out of the built page. | `site/src/components/CombinerWizardPage.astro:33-37` | The FY2025 slice could keep only `value` per district (Task 10 note). The parameter JSON carries every set, though the page runs only FY2026 and the foundation set: ship those two. |
| **Phase 2 is pending:** the multi-town view (town picker, per-town rate table, strip tabs) on `/model/` and `/model/foundation/`. It starts only after phase 1 merges. | `docs/superpowers/plans/2026-12-17-combiner-wizard-phase-2.md`; spec "Multi-town view" | Run the phase 2 plan. |
| **OWNER: pending. The published-rate count was removed as stale.** The Result notice said "For 47 of the 97 districts that serve a single town, the published rate is lower than the one this math gives." (carried from the old page). That count predates the Act 127 transition work: the repo's own records now say 86 of 97 one-to-one districts reproduce the State's rate, and the published rate is lower for only 7 (`docs/act-127-transition.md:128-148`; `model/goldens/README.md:64-69`). The notice now says only that the math does not match every published rate, and a test forbids a hand-written count there. | `site/src/components/CombinerWizardPage.astro:379-381`; pinned in `site/src/scripts/combiner-page-source.test.ts` | Owner decides whether to bring back a number. If so, it needs a script that computes it from the same join (AOE spending × the Tax Department's rate table) at build time, not a typed number. |
| **The "Rate today" column can never show.** Every member is built with its own population density blank (`toMember`, `persons_per_square_mile: null`: the State does not publish it per district), so the engine never works out a member's rate today. Checked on the real data: 27 study groups and unions that can run, 133 town rows, 0 with a rate today. The Result ask that promised it is gone; the column code (`anyToday`) stays, so it shows if a district's density is ever published. "What is missing" still says "A line that names one district blocks that district's rate today", which is true but names a rate the page never shows. | `site/src/scripts/combiner-view.ts:147-157`; `site/src/scripts/combiner-tool.ts:1232-1262,1338` | Remove the column code, or publish per-district density (Census, by district boundary) and keep it. Reword the "What is missing" line then. |
| **A tab click or tick redraws everything.** `openTab` calls `drawStrips`, which redraws all six strips, the picker, the Result table and step 9, though four strips cannot change. The engine does not rerun (T14a M1). | `site/src/scripts/combiner-tool.ts:797-817`; `:849-853` | Redraw only the Spending and Result strips, the tab holders and the picker. |
| **Repeated work in one draw.** `blankBoxes` runs twice per draw, and `foundationTownRows` builds a full card model for every ticked town on every tick and slider move. Fine at 14 towns (T14b M7). | `site/src/scripts/combiner-tool.ts:799,919`; `site/src/scripts/combiner-foundation.ts:176-182` | Pass `blank` down; cache the rows per result and year. |
| **A typed box recomputes twice.** The form listens to both `input` and `change`, so leaving the box runs the engine once more with no new value (T14b M9). | `site/src/scripts/combiner-tool.ts:1395-1396` | Skip the `change` run when the value did not change. |
| **Two small schools in one district.** The engine puts one `sparse.small_school.weight` key on two nodes (pre-existing). The page builds at most one school, so it cannot happen in phase 1 (T3 ledger note). | `model/src/membership.ts:430,449` | Key the weight by school name if a later page allows several schools. |
| **Tick sets built outside the picker.** `toggleTick` leaves stale ticks of towns with a reason in the set, and `carryTicks` leaves a town that was listed with a reason unticked after it becomes tickable. Neither can happen on real data (T9 M4; T14a M6). | `site/src/scripts/wizard/town-picker.ts:33-41`; `site/src/scripts/combiner-strips.ts:170-173` | Pass any outside tick set (a share link) through `initialTicks`; count a town as known only if it was tickable. |

### Later

Tests, comments and tidying. None changes what a visitor sees.

| Item | File:line | Fix |
|---|---|---|
| The parity tree lines leave out `unit`, `parameters`, `blockers`, `notes` and `range`, so a change to those fields passes (T1 M1). | `model/src/combine.fixtures.ts:209` (`treeLinesOf`, about l.209-232) | Add `unit` and a blocker-kinds column if later tasks need them. |
| `runScenario(name: keyof typeof SCENARIOS)` is `string`, so a typo fails only at run time (T1 M2). | `model/src/combine-parity.test.ts:23` | Give `SCENARIOS` literal keys (`as const satisfies`). |
| `toMatchFileSnapshot` writes a missing `.txt` outside CI, so a deleted snapshot is re-recorded and passes on a developer machine (T1 M3). | `model/src/combine-parity.test.ts:129` (and the other scenarios) | Never run with `-u`; say so in the PR. No code change. |
| The tree of a blank-rate town is not pinned to be the loop's own result; a fresh-call variant for null rows only survives (T2 M1). | `model/src/combine.test.ts:605-621` | Pin `tree.pooled.billedRate.id` and `tree.today.billedRate.id`. |
| The context test checks `toBeInstanceOf(Map)`, which ties it to `EngineContext`'s inside; `SHARED` copies the engine's user-facing message into two tests (T2 M2, M3). | `model/src/combine.test.ts:583`; `:578`, `:635` | Drop the `Map` check; pick shared rows by `row.today === null && row.pooled === null`. |
| The `townTrees` element type is written out twice (T2 M4). | `model/src/combine.ts:138-142`, `:346` | Export a named `CombinerTownTree` when a consumer needs it. |
| `state_figure` nodes are checked by value across towns, not by id, because `townRate` rebuilds the state chain per town. Accepted (T3 M1). | `model/src/combine-tags.test.ts:485`; `:505-515` | None unless the engine starts sharing them. |
| An earlier/later year swap on `students.adm.*` is caught only by the slot, since both share one label pattern (T3 M3). | `model/src/combine-tags.test.ts:87-88` | Pin the year per period. |
| "Hilltop School" is typed into the two pinned labels and the fixture, so renaming the school gives a false alarm (T3 re-review). | `model/src/combine-tags.test.ts:67,205,224`; `model/src/combine.fixtures.ts:107` | Derive the pinned label from the scenario's school. |
| The plan still says the blank-school key is `sparse.blank_school.<school>`; the key is `sparse.blank_school.school.<school>` (T3 re-review). | `docs/superpowers/plans/2026-12-17-combiner-wizard-phase-1.md:67` | Update the plan text. |
| The "refuses compare boxes" test matches `/compare/`, which any compare-related error satisfies; the "rebuilding by hand" test compares two calls to the same function (T4 M3, M5). | `site/src/scripts/wizard/page-steps.test.ts:281`; `:284` | Match `/has compare boxes but no compare step/`; extend or drop the second. |
| `stepRows`, `renderMath` and `mathMarkup` take a DOM string through `as StepKey`; a combiner-only id such as `districts` would be a false cast if it ever reached them (T4 forward note). | `site/src/scripts/wizard/model-page.ts:98`; `site/src/scripts/wizard/math-view.ts:289,294` | Take a plain string, or add a test that only engine ids arrive. |
| `openingStep` has no way to say "no mode field"; the test uses the dummy name `'none'` (T5 m2). | `site/src/scripts/wizard/state.ts:21,50`; `site/src/scripts/wizard/state.test.ts:235` | Leave until a page needs it. |
| The law-chip click opens `details.wizard-why` through a changed selector that no test drives (T6 M1). | `site/src/scripts/wizard/math-view.ts:300` | One test with a `foldNoun` row that also has a law chip. |
| The fold row's line is a `<div>`, so it loses the `.wizard-row p` text colour and inherits instead (T6 M2). | `site/src/scripts/wizard/math-view.ts:210`; `site/src/styles/wizard.css:792` | Give `div.wizard-eq` the same colour. |
| The test title says "math-view.ts and formula.ts reach no model-tool.ts", but the loop also checks `status.ts` (T6 M5). | `site/src/scripts/wizard/status.test.ts:68` | Fix the title. |
| `planCombiner` does not dedupe: `[A, A, B]` runs three members, and a repeated slug repeats in `leftOut`. Share decoding and the picker dedupe, so only a direct call reaches it (T7 m5). | `site/src/scripts/combiner-view.ts:221-235`, `:243-246` | `new Set` when splitting. |
| `parse` accepts `0x10` (16) and `1,5` (15) (pre-existing; T7 m6). | `site/src/scripts/combiner-view.ts:180-185` | A stricter number pattern. |
| A share link whose `schoolIn` is a district left out drops it silently, so a re-share loses it (T7 re-review minor 3). | `site/src/scripts/combiner-tool.ts:687` | Say so in a link note. |
| The reference school list still shows the schools of all picks, left-out ones too. It is informational and fills nothing in (T7). | `site/src/scripts/combiner-tool.ts:616-635` (`renderSchoolList`) | List only districts that can be combined, or label it. |
| The DOM wiring in `combiner-tool.ts` has no node test: the `canLeave` closure, the `required` map, the clamp call, `afterMove`, `applyState`, the touched flag and the Result tick filter call survive mutation (T7 re-review minor 1; T13 m1; T14b M8). | `site/src/scripts/combiner-tool.ts:666-690`, `:1427-1462` | Move `canLeave` and `required` into pure functions and test them, or accept until a DOM test environment exists. |
| Site tests rewrite the model fixtures (about 130 lines) because a site test cannot import them (TS2878); drift is guarded only by a "carry every new key" test (T8 M5; T14a M9). | `site/src/scripts/combiner-steps.test.ts:285`; `site/src/scripts/combiner-strips.test.ts:57` | A `model/src` export the site tests may import. |
| The local `BOX_LABEL` has the same name as the exported one in `wizard/steps.ts`; `SHORT_NAME` is imported for `nameOfKey` while `MODEL_MAPS.shortName` is spread (T8 M6). | `site/src/scripts/combiner-steps.ts:11`, `:111` | Rename to `COMBINER_BOX_LABEL`; use one source of short names. |
| The word-list test bans `top`, which no rule bans and which would trip "top of the page"; the sentence test splits on `.?!`, which is fragile for "1.05" (T8 M7, M8). | `site/src/scripts/combiner-steps.test.ts:98`; `:106` | Drop `top`; split on a sentence end followed by a capital. |
| The header of `combiner-groups.ts` says nothing there recomputes readiness, but `districtRows` does (T9 M2). | `site/src/scripts/combiner-groups.ts:6`; `:152-153` | Use `readyPicks`, or soften the comment. |
| One rule has two sources: `MIN_READY = 2` and the literal `ready.length < 2`; `NEED_TWO` copies `MIN_DISTRICTS_MESSAGE` (T9 M3; T12 m2). | `site/src/scripts/combiner-groups.ts:13`, `:191`; `site/src/scripts/combiner-view.ts:104`, `:246` | Export one constant and one message from `combiner-view.ts`. |
| District search matches across the name/union join ("unified able"), does not fold accents, and `localeCompare` has no locale (T9 M5, M6, M8). Latent: the data is ASCII. | `site/src/scripts/combiner-groups.ts:118-121`, `:154`; `:134`, `:158` | `matches(query, name, su)`; normalise; pass `'en'`. |
| The `groupRows` comparator is not a strict order with an empty group (T9 M7). Real data has none. | `site/src/scripts/combiner-groups.ts:86-91` | Sort empty groups last. |
| `readyPicks` throws for a slug that is an `Object.prototype` key (`__proto__`, `constructor`). Neither the data nor the picker can send one (T9 probe). | `site/src/scripts/combiner-view.ts:222` | `Object.hasOwn(data.districts, slug)`. |
| Every foundation test fixture uses `consolidation_factor: 1`, so the "pre-factor spending" mutation is caught only by node identity (T10 M7). | `site/src/scripts/combiner-foundation.test.ts:100` | One value-level test with 0.95. |
| Two real-file tests return quietly when the generated files are missing, so a skip shows as a pass (T10 M8). | `site/src/scripts/foundation-data.test.ts:88`, `:126` | `it.skipIf`. |
| The page-source test checks each panel's title and ask only by pattern, so a panel that uses another step's `{x.ask}` passes. The built-page test would catch it but skips in CI (T11 M1). | `site/src/scripts/combiner-page-source.test.ts:82-87` | Map each `const x = step('id')` and check the panel with that `data-step`. |
| `model-page-text.ts` is test support in the scripts folder and imports `node:fs`; nothing stops a page script from importing it (T11 M4). | `site/src/scripts/wizard/model-page-text.ts:1-8` | Rename it `.test-support.ts`, or add a grep test. |
| Without `:has()` (Firefox before 121) the combiner shows no panel until the script runs, and the no-script fallback does nothing (T11 M7). | `site/src/styles/wizard.css:591-598` | Accept, or add a plain fallback. |
| Town tabs are about 32px tall; fold summaries on the page use 44px (T11 M8). It passes the 24px minimum. | `site/src/styles/wizard.css:735-736` | Raise the padding. |
| `countsLeftOut` sorts a reason into a kind by matching the words "student count" (a test pins it to `blockedReason`) (T12 m7). | `site/src/scripts/combiner-groups.ts:307-309` | Return a `kind` with the reason. |
| A district that a group or union carries in but cannot be combined cannot be taken out on the page, and it rides along in the share link (T12 m8). | `site/src/scripts/combiner-groups.ts:221-224` | Owner's call: show it in the tray, or drop it from the link. |
| "Pooled: N students" shows when only one district is ready (T12 m9). | `site/src/scripts/combiner-groups.ts:284-286` | Show it only with two or more ready. |
| A link with `frate=abc` is kept in the decoded state, counts toward the opening step, then vanishes silently in the number box and on a re-share (T13 m3). | `site/src/scripts/combiner-share.ts:182-185`; `site/src/scripts/combiner-tool.ts:666-678` | Skip non-numbers on decode, or add a link note. |
| A clamped `#step-N` link keeps its stale hash until the first move, and its notes show only on step 3, so step 2 does not say a district was unknown (T13 m5; T13 report). | `site/src/scripts/combiner-tool.ts:1377-1379` | `history.replaceState` to the clamped step; repeat the notes on step 2. |
| `NO_CLA` copies the engine's "not on file" clause instead of reading it. No ready pool reaches it today (T14a M4). | `site/src/scripts/combiner-strips.ts:128`; `model/src/combine.ts:398` | Export the clause from the engine. |
| `noTownText` runs twice per draw (T14a M7). | `site/src/scripts/combiner-tool.ts:792`, `:821` | Compute once in `setRan`. |
| A link whose `fy2025` equals the sum marks the box touched with no note, so the box stops following the picks without saying why. Ruled to stay (T14b M3). | `site/src/scripts/combiner-tool.ts:681` | Set touched only when `fy2025LinkNote` is not null. |
| The `onYear` callback passed to `renderFoundationCard` never runs on the combiner, because its slider id is not `#foundation-year` (T14b M6). | `site/src/scripts/combiner-tool.ts:931`, `:941`; `site/src/scripts/foundation-card-view.ts:129,133` | Add a comment, or pass a no-op. |
| `planCardModel` repeats two labels that `cardModel` hard-codes ("Spending above that, at most", "The new formula’s limit ..."); a test pins them (T14b fix round). | `site/src/scripts/combiner-result.ts:148-149` | Take the labels from `cardModel`. |
| **Average daily membership gloss is broader than the law.** The gloss says "students who live in a district and are enrolled in school"; 16 V.S.A. § 4001(1)(A) counts only students in a school the district runs or pays for. Also "counted as part of one" is awkward ("part of a student" reads better) and step 3 shows the gloss twice (final re-review, minors 1 and 3). | `site/src/scripts/combiner-steps.ts:38`; `site/src/scripts/combiner-groups.ts:293`; `site/src/pages/combiner/index.astro:24`; `model/statute/2026-12-16/16-vsa-4001.txt` (1)(A) | Reword to "go to a school the district runs or pays for", change the three places and their pins together. |
| **The Result notice can read as "never matches".** With the count gone, the first sentence says the page's math "does not match the rate the State published for every district"; most districts do match (86 of 97 one-to-one, per `docs/act-127-transition.md`). A lead like "For some districts, ..." is truer (final re-review, minor 2). The no-count test only catches "N of M", 47 and 97, so "86 out of 98" or "seven" would pass (minor 4). | `site/src/components/CombinerWizardPage.astro:379`; `site/src/scripts/combiner-page-source.test.ts:205-206` | Reword the lead; widen the test to any digit or number word in that notice. Goes with the OWNER row above. |
| **The engine's Act 84 help text names a "rate today" the page never shows.** `model/src/combine.ts:639` (final re-review, minor 6); engine labels are frozen in phase 1. Also `plainText` converts only district and town ids; no other id kind appears today (minor 7). | `model/src/combine.ts:639`; `site/src/scripts/combiner-tool.ts` (`plainText`) | Reword the engine text in a later engine task; add other id kinds to `plainText` when one appears. |

## From the combiner's lowest student counts (branch `feat/combiner-lower-limit-page`)

Left on purpose after the final whole-branch review. Nothing here changes a number.

| Item | Where | Options |
|---|---|---|
| **OWNER: the "lowest counts" hint shows with the switch off.** With "also show the districts that can't be combined" ticked, the 30 districts that can run on lowest counts read "You can use its lowest counts: turn that on at step 1." The plan asked for it, but the spec's goal is that the switch off changes nothing. A static-HTML parity check cannot see it. | `site/src/scripts/combiner-groups.ts` (`districtNotes`, `canUseLower`) | Keep it (it tells a visitor the districts can run), or show the hint only with the switch on. |
| **OWNER: the headline rate's chip reads "estimate", not "lower limit estimate".** The shared wizard math box labels it. "Lower limit estimate" on a rate would read as "at least this rate", and the real rate is probably lower or the same, so the plain label is the honest one. The notice, the line under the rate, the assumptions entry and the caveat give the direction. The spec now records this as shipped. | `site/src/scripts/wizard/math-view.ts:193`; `site/src/scripts/model-tool.ts:338` | Leave, or give rate rows their own label. |
| The "lower limit estimate" chip also sits on spending per weighted student, which a lowest count makes too high, not too low. The result notice now says so in words. | `site/src/scripts/model-tool.ts:338` (`statusLabel`) | Give per-pupil nodes a chip that does not read as "at least". |
| The status line on steps 2 to 9 has no link back to step 1 (the spec promised one; the plan's string dropped it). | `site/src/scripts/combiner-lower-limit.ts` (`COPY.statusLine`); `combiner-tool.ts` (`[data-lower-status]`) | Add the step link the wizard already uses. |
| The two-year window is written in three places: `WINDOW_YEARS = 2` on the page, `.slice(0, 2)` in the build, and the engine's `membership.long_term_membership_years`. They agree today. | `site/src/scripts/combiner-lower-limit.ts`; `tools/src/combiner-data.ts`; `model/src/combine.ts` | Read the parameter in both places, or add a test that fails when they differ. |
| Tests tied to today's data: `combiner-default-mode.test.ts` pins 13 sha256 hashes, and `combiner-lower-limit-data.test.ts` pins 131 / 53 / 30 and the per-group counts. A data refresh breaks them on purpose. | `site/src/scripts/combiner-default-mode.test.ts`; `site/src/scripts/combiner-lower-limit-data.test.ts` | After merge, keep only the readable asserts in the hash test. |
| The island wiring (the switch listener, `applyState`, the status lines) has no DOM test; it was walked in a browser, and several wiring mutations survive the unit tests. | `site/src/scripts/combiner-tool.ts` | Add a jsdom or browser test for the switch. |
| The 15 districts with a grade group no town published stay out, and so do the 33 with no count or no spending. For some, the district's own budget may list the counts. Nobody has checked. | `site/src/generated/combiner.json` (`blockers`) | Look at the districts' own budget documents for grade-band counts. |

## From the town economics data (branch `data/economics-sources`, split from PR #107)

The data and importers from the school-closures study, without its analysis. These items were open when PR #107 was set aside. None is used by a built page.

| Item | Where | Options |
|---|---|---|
| The closure list keeps the study's `status` (3 approved, 1 rejected) and `status_note` on its 4 cases. Nothing reads them now. The 3 recent closures (Holland, Roxbury, Ripton) have no status. | `registry/school-closures.yaml` | Keep as a record, or drop the fields when the list is next used. |
| FY2020 common level of appraisal: the Tax Department's two sources disagree for every town. The rate listing is used, which moves the definition by one year at FY2020. | `warehouse/tax-rates-history/fy2020.yaml`; `tools/src/cli/tax-history-import.ts` | Pick one source for FY2020 and write down why. |
| Walden FY2014 is a gap with a reason: its printed grand list is 14.7% off the report's own sums. | `warehouse/tax-rates-history/fy2014.yaml` (`not_published`) | Leave, or check a second copy of the report. |
| Spending per equalized pupil jumps in small towns after they tuition out (Plymouth $11.6k to $17.2k, FY2013 to FY2015; Morgan $15.6k to $12.7k, FY2015 to FY2016). Probably small pupil counts. Not checked. | `warehouse/tax-rates-history/fy2013.yaml` to `fy2016.yaml` (`spending_per_equalized_pupil`) | Check against AOE equalized pupil counts before using. |
| Scanned years (FY2007-FY2009, FY2014) were read by eye only for the 19 towns the study used; other towns are kept only where OCR passed the report's arithmetic. | `docs/economics/scanned-tax-reads.md` | Read the rest by eye when a study needs them. |
| Secretary of State workbooks are not in the repo (about 110 MB); counts are. | `intake/business/sos/2026-11-29/provenance.yaml` (`held_in_repo: false`) | Re-download while signed in to re-run `npm run econ:business -- --sos`. |
| `npm run vt:fetch` with several URLs in one call misbehaves (seen, not fixed). | `tools/src/cli/` (`vt:fetch`) | Fix, or fetch one URL per call. |

## OWNER: analytics follow-ups (from the final review of the wizard analytics branch)

Left for later on purpose. None sends a typed value.

- **OWNER step:** keep Logs (console log capture) and Conversations switched OFF in the PostHog project settings; the code cannot force them off. Logs records carry the full page URL including the query and skip `before_send`.
- `EventMap` id-union types for `field`, `step`, `row`, `entity` (they are `string` today; `field` is protected at runtime by the `stepOfBox` allowlist, `entity` has no allowlist). Either brand the types, drop slugs not in a known-slug set, or amend the spec line.
- A dropdown change (`load-entity`, `load-year`, `parameter-mode`) reports `source: typed`. A separate source (for example `picked`) would split the dropdowns from typing.
- A share link that opens straight on `result` counts as `wizard_completed` (the spec says deep links count). It inflates completion: one person's share is counted on every recipient's open.
- Error-message detail: exception messages are cut to the error type; decide whether to loosen.
- `useAll` sends `district_selected` for members the combine check later rejects (documented in `docs/analytics.md`).
- The `'combiner'` page literal still appears in the combiner's `trackerConfigFor('combiner', ...)` call and the `{ page: root.dataset.page }` tags on its two existing events.
- `field_count` and `estimate_count` on `shared_link_opened` are counts read from the URL query. They are counts, not values. Tell the owner if "no URL queries" is meant to cover counts too.
- PostHog's `disable_conversations` and any logs opt-out were not set; they are product choices for the owner.
- Import order in `model-page.ts` and `combiner-tool.ts` (style).

## From the Act 169 engine labels (branch `feat/act169-engine-labels`)

Labels only: no figure changes, and FY2027 and earlier read exactly as before. The cut-over year is `ACT_169_FIRST_FISCAL_YEAR` in `model/src/tax.ts`.

| Item | Where | Options |
|---|---|---|
| The adjustment field is still named `bondExclusionPreJuly2024`, though from FY2028 it carries bonds approved before July 1, 2026. Renaming touches the wizard, the combiner and shared links, so it was left. | `model/src/tax.ts` (`ExcessSpendingAdjustments`); callers in `model/src/combine.ts`, `site/src/scripts/model-tool.ts`, `site/src/scripts/wizard/tree-matrix.ts`, `tools/src/homestead-comparison.ts` | Rename to a year-neutral name (e.g. `bondExclusion`) in one sweep, keeping share-link keys as they are. |
| Act 169 Sec. 12 repeals § 5401(18) and (19) (the base and the threshold) on June 30, 2029 (Sec. 16(g)). The FY2028 wording is used for FY2030 and later too, because what replaces them is not in the snapshot. | `model/src/tax.ts` (`excessSpendingInputLabels`); `site/src/scripts/excess-spending-copy.ts` | Snapshot the law that applies from FY2030 and add a second cut-over if the wording changes. |
| The FY2028 page wording is swapped in by the script. The built HTML (and a visitor without JavaScript) always shows the FY2027 wording, even once an FY2028 set is the default year. | `site/src/components/ModelWizardPage.astro`; `site/src/scripts/excess-spending-copy.ts` | Render the default year's wording at build time once `fy2028.yaml` ships. |
| The short box names stay the same for every year: "Statewide average spending per student" and "Old bond payments". From FY2028 the first box is the excess spending base. | `site/src/scripts/wizard/steps.ts` (`BOX_LABEL`) | Make the names year-aware too, or pick wording that fits both rules. |
| The prefill reads the input key `statewide_average_per_pupil`. `model/parameters/fy2028.yaml` (now on main) records the excess spending base under that key (value null for now), so the key works but its name is the old one. | `site/src/scripts/model-tool.ts` (`STATEWIDE_AVERAGE_KEY`); `model/parameters/fy2028.yaml` | Keep the key (the file's description says it holds the base), or add a new key and read both. |
| The capital reserve box and its help ("150% of this is added", 24 V.S.A. § 2804(b)) were not checked against Act 169's new § 5401(12), which says "any amount required to be added from a capital construction reserve fund under 24 V.S.A. § 2804(b)". | `site/src/components/ModelWizardPage.astro`; `tax.excess_spending_capital_reserve_multiplier` | Read § 2804(b) as of FY2028 and confirm the 150% still applies. |
| The FY2027 parameter-file comments describe only the 118% rule (right for that year). `docs/excess-spending-threshold.md` has an Act 169 section since #151. | `model/parameters/fy2027.yaml` comments | Nothing needed unless the comments are reused for FY2028. |

## From the FY2028 parameters and FY2027 goldens (branch `feat/fy2028-params-fy2027-goldens`)

FY2027 is `status: verified`; FY2028 is a draft with all 25 entries signed (2026-12-19). Readings the owner decided are recorded in `docs/fy2028-signoff-worksheet.md` (Sign-off section).

| Item | Where | Options |
|---|---|---|
| **OWNER: the FY2028 excess spending base is not on file.** The input is null, so every FY2028 rate stays blank until a reader types one. A 2026-05-13 committee slide (search result only) shows $16,648 at a draft 116.1%. | `model/parameters/fy2028.yaml` (`inputs.statewide_average_per_pupil`) | Enter AOE's published FY2028 base with a citation when it appears, or leave it typed by the reader. |
| ~~Engine labels still name the pre-Act 169 rule~~ (July 1, 2024 bond date; "statewide average … increased by inflation"). Done in #153: year-aware labels from FY2028. | `model/src/tax.ts` (`excessSpendingInputLabels`); `model/src/combine.ts` | Done. |
| ~~The Tax Department re-issued the FY2027 rate table on 12/07.~~ Done in #152 (Barre City and Barre Town filled in). | `intake/tax-rates/fy2027/`; `warehouse/tax-rates/fy2027.yaml` | Done. |
| Four of the 15 hand-matched FY2027 districts miss the Tax Department's rate: Springfield and Slate Valley (budget passed on a revote), Mt. Abraham and Hartford (not investigated). | `model/goldens/README.md` (FY2027 join) | Look at Mt. Abraham and Hartford's budget forms. |
| FY2028 has no golden fixtures, and four figures are the December 1 estimates. Its `status` stays `draft` until the yield act passes and fixtures reproduce the FY2028 rate table. | `model/parameters/fy2028.yaml` | Re-run the sign-off after the act. |

## From the report pages and CSV export (branch `feat/report-pages-and-csv`)

Plan: `docs/superpowers/plans/2026-12-19-combiner-foundation-exports.md`. The combiner's Result step and the foundation page's last step now have "Open printable report" and "Download CSV"; the reports live at `/combiner/report/` and `/model/foundation/report/`.

| Item | Where | Options |
|---|---|---|
| Tag lower limits on the live combiner town table (Q12). The CSV and the report already say "lower limit estimate" on each such rate; the page's own table does not. | `site/src/scripts/combiner-view.ts` (town table) | Add the same words beside each lower-limit rate on the page. |
| A "Copy shareable link" button on `/model/foundation/` (Q5). The report and the CSV already carry the link. | `site/src/pages/model/foundation/index.astro`; `site/src/scripts/report/foundation-actions.ts` | A later PR; it also closes the foundation page item above. |
| **OWNER: long reports.** Group 2 with lowest counts on (21 towns) prints 13 Letter pages in Chromium: about 3 pages of the law's numbers and about 4 of "What this leaves out", which repeats each town's missing-count note. Nothing is cut (Q11). | `site/src/scripts/report/report-markup.ts`; `site/src/scripts/report/combiner-report.ts` | Keep as is; or group the repeated missing-count notes by reason; or move the law table to the end. |
| Two copies of the combiner's starting values: `openedCombinerState` repeats the island's load and fill rules, so the island stays unchanged. A change to a fill rule must change both (a comment in each place says so). | `site/src/scripts/report/combiner-rebuild.ts`; `site/src/scripts/combiner-tool.ts` | Make the island call `openedCombinerState`. |
| The printed header line names the site's host only when the build has `SITE_URL` (production, per `netlify.toml`); deploy previews and local builds print "Vermont School Budgets · /combiner/report/". | `site/src/pages/combiner/report/index.astro`; `site/src/pages/model/foundation/report/index.astro` | Check a production report's printed header once deployed. |
| The header line and "Page N of M" use `@page` margin boxes, which only Chromium browsers print. Firefox and Safari print their own header and footer. | `site/src/styles/report.css` | Accept, or draw a header in the page body for print. |
| `results_exported` (`csv`, `report`, `print`) has not been seen live in PostHog; the walk used a stub. | `docs/analytics.md` | Check the PostHog event list after the first deploy. |

## Could not verify

- A real phone: iOS Safari or Android `dvh`, the on-screen keyboard over the 80% box, nested scroll.
- A real screen reader's announcements (only the aria attributes and the live-region text were checked).
- Real Windows High Contrast (forced colors were emulated in Chromium only).
- That PostHog events fire (analytics are off in dev; the code paths were read instead). This now covers the wizard events too (`docs/analytics.md`): none has been seen live in production.
- Owner decisions on analytics: exception events now carry the error type only (messages are replaced, frame URLs lose query and fragment), so errors are less debuggable; decide whether to loosen that. Also whether to strip `utm_*` / `gclid` campaign parameters (not stripped; the site's share links do not carry them). `$exception_steps` and `$sentry_*` are not scrubbed (this app does not emit them).
- Startup writes (a shared link's fields, the year's statewide-rate prefills) are not reported as `wizard_field_changed`: the tracker hooks do nothing until `mount`.
- A hidden tab mid-slide (covered in earlier walks, not repeated in the final review).
- The bundle's effect on other pages that share the model-tool chunk (`/combiner/`).
- Printed output on paper (print media was emulated, and a PDF was made with Chrome; nothing was printed).
- The statute text for Act 84 Sec. 3 (nothing was fetched; the parameter files' citations stand).
- Performance on a low-end phone.
- `/combiner/` on a real phone or printer, and with a real screen reader: print was checked in Chromium's print emulation only, and the tab keyboard and live regions by reading the code and the DOM (T15 walk; T14a review).
