# Foundation Formula Best Guess: its own page, and the "Funding & Taxes" rename

Status: DRAFT for the owner's approval. Written 2026-12-17 on branch `design/foundation-page` (cut from `design/foundation-compare` at `87f13e8`, with `origin/main` `312b49f` merged in at `5e5915e`). Nothing is pushed. Revised once after a builder check (see "Review log").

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
| Sparse areas and small schools | `density` (blank means no sparsity weight, so no rate: `model/src/membership.ts:400-415`) | `small-school-name`, `small-school-enrollment`, `prior-year-membership` (to be confirmed by test) |
| Spending and your town | `spending`, `cla`, and `cla-town` (a district with several towns shows only a town picker: `model-tool.ts:1363-1368`) | none |
| The State's figure | `statewide-avg`, `act84-decrease` (FY2025-27 carry a phase-out share, so blank means no rate: `model/src/tax.ts:399-410`) | `capital-reserve`, `bond-exclusion` (to be confirmed by test) |
| Card boxes (outside the form) | `fy2025-spending`, `foundation-rate`, `foundation-yield`, and the BEA price series | none |

The "to be confirmed" boxes are not read on the one scenario I walked. The plan must prove each over the whole matrix and all modes (a test over every year plus example) before it hides any box.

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
- The browser code learns which list to use from a `data-steps` attribute (step ids) on `[data-wizard]`. Astro bundles one copy of a component's script, so the script cannot take props, and shared code must not branch on the page.
- A chip that points at a step the page does not have (today's rate is tagged `step: 'result'`; sparse-area chips) is drawn as a plain chip with no "Go to step" link, never "Worked out on step 0".

**One template.** The markup of `index.astro` moves to a shared component (name left to the builder). It takes title, h1, intro, the step list, and the text for the laws, assumptions and left-out folds. Each form field becomes its own small component, placed either in its step panel or in the holder below, so a page can show a step with only some of its boxes. The compare panel is its own component, used by both pages. `steps.test.ts` is pointed at the component, and gets checks for the new page.

**The new page's steps (proposal, seven).** Start; Students; Weights (`econ`, `el`, and the two older-year boxes when the mode shows them); Sparse areas (`density` only); Spending (`spending`, `cla`, town picker); The State's figure (`statewide-avg`, `act84-decrease`); How the foundation formula would work (the card and its three boxes). There is no Result step: the card is the result. Loading a district fills all of them, so most readers only check numbers.

**Boxes and elements the new page does not show.** The template still renders them, inside the form, in a holder with the `hidden` attribute, so `model-tool.ts` finds every id. The holder:
- is a `<div hidden>` or `<fieldset hidden>`, and never carries `data-wizard-panel` (the shell counts panels);
- holds the unused boxes and also the five elements `initModelTool` requires (`#walkthrough`, `#blockers`, `#citations`, `#assumptions`, `#summary`), so the tool starts;
- holds no `[data-math]` container (the wizard draws math into every one it finds).

**A test the plan must write first:** on the new page's step list, with the unused boxes empty, over every live year and example mode, the card is not blocked, none of its lines is a dash for a reason a visible box can fix, and its figures equal Funding & Taxes with the same used boxes. If it fails, stop and ask before changing `model-tool.ts` to tolerate absent boxes.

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
- **Seven steps for the new page**, as above (this depends on the owner's answer below).
- **Per-field components and `data-steps`** as the way the template and the scripts get their step list.

## Left to the builder

- Component names and file layout; how the template receives per-page text.
- The exact shape of the step-list function, as long as no shared code branches on which page it is.
- The new page's intro words, within AGENT.md's reading rule and README rule 3.

## Open for the owner

**Q1. Does the new page ask for today's rate's boxes?** (Recommended: **yes**, seven steps as above.) The card's headline is how your rate changes, which needs today's rate. That needs `density`, the Act 84 decrease, the older-year counts in the one adjusted mode, and the town picker for a district with several towns. The other way: the new page's card leaves out "Your rate as billed today" and the "Change" line, so the page asks six fewer boxes but compares the new formula with nothing. That would also make the card differ between the two pages, against choice C.

## Review log

Builder check (fresh reviewer, 2026-12-17) found that the first draft's box table was wrong for today's rate (so "hidden empty boxes block nothing" did not hold), that more code reads `WIZARD_STEPS` than listed, that `shell.ts` already takes its steps, that `initModelTool` needs five non-box elements, that there is no page list for the sitemap, and that the template must expose its step list through an attribute. I re-checked each against the files; the box finding I reproduced with a test, the rest by reading the cited lines. All are folded in above.
