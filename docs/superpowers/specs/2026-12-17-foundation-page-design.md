# Foundation Formula Best Guess: its own page, and the "Funding & Taxes" rename

Status: APPROVED by the owner 2026-12-17. Written 2026-12-17 on branch `design/foundation-page` (cut from `design/foundation-compare` at `87f13e8`, with `origin/main` `312b49f` merged in at `5e5915e`). Nothing is pushed. Revised once after a builder check (see "Review log").

## Intent

The foundation-formula card (Act 73 as Act 170 changed it) is step 8 of the what-if wizard at `/model/`. The owner wants it findable on its own: a page under the **Modeling** menu called **Foundation Formula Best Guess**, "because that's all it really is" (it leaves out a lot that would make it accurate). The owner also wants the **What-if tool** renamed **Funding & Taxes**.

## What the owner decided

1. A new page, "Foundation Formula Best Guess", under the Modeling menu, as a wizard of its own. (The owner typed "Forumla"; this doc and the page use "Formula".)
2. Rename "What-if tool" to "Funding & Taxes".
3. Step 8 **stays** in Funding & Taxes. The full card appears in both places (choice C).
4. The two share as much code as possible (Approach 1 below).

## Goals

- The new page works end to end in every mode the card works in today (the four live years and example mode), for a loaded district and for typed numbers.
- One copy of the card's markup, wiring, math box, words and styles, used by both pages. A change to the card shows up on both. The card on the new page is the whole card, including the "today's rate" lines.
- The wizard code takes its step list as a value, so a page can pass its own list. No page-specific `if` in shared code.
- Funding & Taxes behaves as before. Its built page differs only in the name.

## Non-goals

- Making the card more accurate. The "Left out of these numbers" list (`OMISSION_FACTS`) stays as it is.
- The selectable foundation mode inside Funding & Taxes (phase 2), and the accuracy work behind it.
- Any change to the engine, parameter files, sign-offs, goldens or current-law numbers.
- A shareable link on the new page (see "My calls").
- Changing the `/model/` address.

## Anti-goals (a failure even if it works)

- A second copy of the page, the card or the wizard that can drift.
- Copy on the new page that sounds more certain than a best guess. It says "not law yet" and "leaves out" as the card does today.
- A card that shows dashes and "fill in the blank boxes" for a box the reader cannot see.
- Any "savings" wording (README rule 3), or text above a 5th-grade reading level (AGENT.md).
- A rename that breaks existing links to `/model/`.

## Facts this design rests on (computed or read from the code)

All from `design/foundation-page` at `5e5915e`.

**What the card needs.** The card compares the new formula with **today's rate**, so it needs the boxes behind today's rate as well as the boxes behind the new formula. `model-tool.ts:1158-1160` passes both `rate.equalizedRate` and `rate.billedRate` into `buildFoundation`; they feed `currentEqualizedRate` (`model/src/foundation-payment.ts:277`) and `currentBilledRate` (`:366`).

My first recon walked the nodes under the card's own roots on one scenario (`foundation card, filled`, example set) and missed these, because today's rate hangs off the page's tax nodes, not the card's roots, and the example set has no Act 84 phase-out. The builder check caught it. I then reproduced the effect on that scenario: with `density` blank, the payment, the limit and the new-formula rate still show, but "Your rate as billed today" and the "Change" line become dashes.

The boxes, by step (the last column is what the new page keeps visible):

| Step in Funding & Taxes | Needed for the card | Not needed |
|---|---|---|
| Start | `parameter-mode`, `load-entity`, `load-year` | none |
| Students | the 8 grade boxes, `state-placed` | none |
| Some students count differently | `econ`, `el`; also `econ-prior`, `el-prior` in the one adjusted mode that shows them | none in that mode |
| Sparse areas and small schools | `density` (blank means no sparsity weight, so no rate: `model/src/membership.ts:400-415`; a value in another weight band changes the rate); `small-school-name` and `small-school-enrollment` (the small-school weight is part of weighted membership, so today's rate and the card's rates change when spending is over the threshold) | `prior-year-membership` (never changes the card; it shows only when a small school is named, as on `/model/`) |
| Spending and your town | `spending`, `cla`, and `cla-town` (a district with several towns shows only a town picker: `model-tool.ts:1363-1368`) | none |
| The State's figure | `act84-decrease` (FY2025-27 carry a phase-out share, so blank means no rate: `model/src/tax.ts:399-410`); `statewide-avg`, `capital-reserve` and `bond-exclusion` change today's rate when spending is over the excess-spending threshold | none |
| Card boxes (outside the form) | `fy2025-spending`, `foundation-rate`, `foundation-yield`, and the BEA price series | none |

**Perturbation result (corrected after Task 1).** I changed one box at a time and compared every card line for all five years, on the example set, FY2026 (adjusted counts) and FY2027 with the foundation file, from a filled start, a small-school-named start, and over-threshold starts (with and without bonds and a capital reserve). The card changed with: the 8 grade boxes, `state-placed`, `econ`, `el`, `econ-prior`, `el-prior` (adjusted mode), `density` (a different band, or blank), `spending`, `cla`, `act84-decrease` (FY2026 always; FY2027 over the threshold), and over the threshold also `statewide-avg`, `capital-reserve`, `bond-exclusion`, `small-school-name` and `small-school-enrollment`. **My first version of this recon said the small-school boxes never matter; that was wrong**: I had changed only one of the two linked boxes at a time, and a school counts only with both a name and an enrollment. The Task 1 attempt found the real effect: on the example set at spending 20,000,000, a school named `Hill School` with enrollment 80 moves weighted membership from 476.5 to 492.5 and today's rate from $7.4932 to $7.1523. At 4,000,000 nothing moves. Only `prior-year-membership` never changes the card. So the new page keeps every box of every step it shows; it leaves out only the Result step. The plan's first task pins the set as a test.

**How the page is built today.**
- `site/src/pages/model/index.astro` is 699 lines: the form with six step panels, the Result panel and the compare panel outside it, the footer, three folds ("Laws and sources", "What we assumed", "What this tool will not do"), and the mount script.
- Code that reads the `WIZARD_STEPS` global: `formula.ts` (lines 88, 91, 266: two module-level maps and `blockerTarget`), `math-view.ts` (18-22, 57, 95, 145: the box-to-step map, step numbers, chip titles), `model-page.ts` (21, 31, 70, 216-219), `boxes.ts` (a comment only), and `index.astro` (8, 22). `shell.ts` already takes its steps as an argument (`opts.steps`, line 29) and does not read the global. `ALL_BOXES` (`model-page.ts:31`) is imported by `foundation-wire.test.ts`.
- `model-tool.ts` (1,612 lines) finds every box by id when it mounts. It also returns early, doing nothing, unless `#walkthrough`, `#blockers`, `#citations`, `#assumptions` and `#summary` exist (line 862). Most of those live in the Result panel, which the new page drops.
- `shell.ts` throws if the number of `[data-wizard-panel]` elements differs from the number of steps (lines 79-81).
- `valueOf` in `model-page.ts` (lines 59-65) returns null for any box inside a `[hidden]` ancestor, so a hidden box is never counted blank.
- `steps.test.ts` reads `index.astro` as text (regexes, lines 12-25, 85, 144, 284-300, 388) and pins exactly 8 panels.
- The Modeling menu is `modelingNav` in `site/src/layouts/Base.astro:52`.
- Pages are listed for edit links in `STATIC_PAGE_SOURCES` (`site/src/lib/suggest-edit.ts`). The sitemap (`@astrojs/sitemap`) includes every page by default; there is no page list to add to. `check-seo.mjs` checks that every breadcrumb points at a real page. `/model/` has no breadcrumbs today.

**Where the name "What-if tool" is the name (not just the noun "what-if").** Computed by grep over `site/src/{pages,layouts,lib,components,content,styles}`: `Base.astro:53` (menu), `model/index.astro:37` and `:41` (title, h1), `combiner/index.astro:21`, `index.astro:86` (home card), `methodology/index.astro:112`, `groupings/[number].astro:351`. The other "what-if" hits use the word as a common noun for a scenario ("a merger what-if"); they stay. Code comments that say "the what-if tool" (six non-test files under `site/src/scripts`, counted by grep) are updated too. No test pins the old name.

## Approaches considered

1. **One page template, two step lists (chosen).** `/model/` and the new page render the same template. Each passes a heading, intro and step list. Funding & Taxes keeps its 8 steps. The new page asks only for what the card needs. Most sharing; the cost is a real refactor of `index.astro` and of every reader of the `WIZARD_STEPS` global.
2. **The same eight steps, a different front door.** Least work, but readers answer questions the card never uses, so it isn't really a wizard of its own.
3. **Copy the page and trim it.** Fast and it drifts. Ruled out by the owner's "share as much code as possible".

The owner picked 1.

## The design

**The step list becomes a value.**
- `steps.ts` exports the full `WIZARD_STEPS` as today, plus a pure function that makes a page's list from it: step ids, and for each the boxes that stay in the wizard. `required` follows the boxes.
- `formula.ts`, `math-view.ts` and `model-page.ts` take the list as an argument (or read it from one context object built once per page) instead of the global. A test pins both pages' lists.
- The browser code learns which list to use from a `data-page` attribute on `[data-wizard]`, which names a page id; the step sets live in one registry module. Astro bundles one copy of a component's script, so the script cannot take props, and shared code must not branch on the page: it looks the id up.
- A chip that points at a step the page does not have (today's rate is tagged `step: 'result'`; sparse-area chips) is drawn as a plain chip with no "Go to step" link, never "Worked out on step 0".

**One template.** The markup of `index.astro` moves to a shared component (name left to the builder). It takes title, h1, intro, the page id (which picks the step list), and the text for the laws, assumptions and left-out folds. The compare panel is its own component, used by both pages. `steps.test.ts` is pointed at the component, and gets checks for the new page.

**The new page's steps (seven).** Start; Students; Weights (`econ`, `el`, and the two older-year boxes when the mode shows them); Sparse areas (`density`, and the small-school name and enrollment boxes, as on Funding & Taxes); Spending (`spending`, `cla`, town picker); The State's figure (all four boxes, as on Funding & Taxes); How the foundation formula would work (the card and its three boxes). There is no Result step: the card is the result. Loading a district fills all of them, so most readers only check numbers.

**What the new page does not show.** Two things:
- **Nothing in a kept step is hidden.** Every step the new page shows has exactly the boxes it has on Funding & Taxes (the sparse step still shows `prior-year-membership` when a small school is named, though the card does not read it).
- **The Result panel's elements.** `initModelTool` does nothing unless `#walkthrough`, `#blockers` and `#summary` exist (and `#citations` and `#assumptions`, which sit in the two folds both pages keep). The new page renders the Result panel's three as a holder: a `<div hidden>` outside the wizard stage that never carries `data-wizard-panel` (the shell counts panels) and holds no `[data-math]` container (the wizard draws math into every one it finds).

**A test the plan must write first:** the perturbation test above, over the example plus live sets and the starts named there. After it, the built-page checks: the new page's seven panels, the Result holder, and (by the controller in the browser) the card on both pages equal for the same inputs. If a build or browser check shows the card blocked for a reason a visible box cannot fix, stop and ask before changing `model-tool.ts`.

**Navigation and the rename.**
- `modelingNav` gets `['/model/foundation/', 'Foundation Formula Best Guess']` right after Funding & Taxes, and the first entry becomes `['/model/', 'Funding & Taxes']`.
- The new page is `site/src/pages/model/foundation/index.astro`, with a title, a description and an entry in `STATIC_PAGE_SOURCES` (pointing at the shared component or the page, builder's call). It has no breadcrumbs, like `/model/`. `npm run check:seo` (with `SITE_URL`) must pass.
- The seven name spots above, and the code comments, change to "Funding & Taxes". The home card (`index.astro:86`) becomes "Funding & Taxes"; its sentence stays. `/model/`'s meta description and "About this tool" text do not use the name and stay.
- Copy for the new page, in 5th-grade words: its h1 is "Foundation Formula Best Guess". The intro says it is a best guess, not law yet, and leaves a lot out. The builder writes the final words against AGENT.md.
- Analytics: both pages send the same PostHog events (`model_result_viewed` and others) with nothing to tell them apart. Add a `page` property, read from a data attribute on `[data-wizard]`.

**Tests.**
- A parity check that Funding & Taxes' built page is unchanged except the name: use the `vt-site-build-parity-check` skill, comparing built `/model/` HTML on `origin/main` and on the branch. Allowed differences: the seven name spots, and nothing else in the text.
- A test that both step lists are valid slices of the full list (every id exists; every box belongs to a step; `required` is a subset of `boxes`; no box on both lists is missing from the holder).
- The card-not-blocked test above.
- Existing wizard, card and shell tests keep passing.

## My calls (the owner can overrule any)

- **URL:** `/model/foundation/`. Alternative: `/foundation/`.
- **`/model/` keeps its address.** Only the name changes, so shared links still work.
- **Menu order:** the new page directly after Funding & Taxes.
- **No "Copy link" on the new page in this round.** The share-link format (`share-link.ts`) is tied to the main form's boxes. A `/model/?...` link with its path edited to `/model/foundation/` still fills boxes (the query is applied by any page), and `#step-N` means a different step on the new page; both are accepted. A link for the new page goes in `docs/follow-ups.md`.
- **Step 8 in Funding & Taxes stays as it is**, with no new pointer to the new page. The menu is the way in.
- **Seven steps for the new page**, as above (the owner confirmed it in Q1).
- **A page id** (`data-page` on `[data-wizard]`) as the way the template and the scripts get their step list.

## Left to the builder

- Component names and file layout; how the template receives per-page text.
- The exact shape of the step-list function, as long as no shared code branches on which page it is.
- The new page's intro words, within AGENT.md's reading rule and README rule 3.

## Open for the owner

None. Q1 is decided (below); the doc waits for the owner's approval.

**Q1. Does the new page ask for today's rate's boxes?** **Decided by the owner, 2026-12-17: yes.** Seven steps as above. The card's headline is how your rate changes, which needs today's rate. That needs `density`, the Act 84 decrease, the older-year counts in the one adjusted mode, and the town picker for a district with several towns. (The other way, dropping the "today" and "Change" lines, would have made the card differ between the two pages, against choice C.)

## Review log

Builder check (fresh reviewer, 2026-12-17) found that the first draft's box table was wrong for today's rate, that more code reads `WIZARD_STEPS` than listed, that `shell.ts` already takes its steps, that `initModelTool` needs five non-box elements, that there is no page list for the sitemap, and that the template must expose its step list through an attribute. I re-checked each against the files; the box finding I reproduced with a test, the rest by reading the cited lines. All are folded in above.

Task 1 of the plan (2026-12-17, blocked, then ruled) found a second error in my recon: the small-school boxes do change the card over the excess-spending threshold. The design above was corrected: the new page keeps every box of every step it shows. The earlier "hidden in place" design, and the sparse step with "density only", were withdrawn. This is a departure from what the owner approved ("Sparse areas (`density` only)") and is reported to the owner.
