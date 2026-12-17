# Foundation Formula Best Guess: its own page, and the "Funding & Taxes" rename

Status: DRAFT for the owner's approval. Written 2026-12-17 on branch `design/foundation-page` (cut from `design/foundation-compare` at `87f13e8`, with `origin/main` `312b49f` merged in at `5e5915e`). Nothing is pushed.

## Intent

The foundation-formula card (Act 73 as Act 170 changed it) is step 8 of the what-if wizard at `/model/`. The owner wants it findable on its own: a page under the **Modeling** menu called **Foundation Formula Best Guess**, "because that's all it really is" (it leaves out a lot that would make it accurate). The owner also wants the **What-if tool** renamed **Funding & Taxes**.

## What the owner decided

1. A new page, "Foundation Formula Best Guess", under the Modeling menu, as a wizard of its own. (The owner typed "Forumla"; this doc and the page use "Formula".)
2. Rename "What-if tool" to "Funding & Taxes".
3. Step 8 **stays** in Funding & Taxes. The full card appears in both places (choice C).
4. The two share as much code as possible (Approach 1 below).

## Goals

- The new page works end to end in every mode the card works in today (the four live years and example mode), for a loaded district and for typed numbers.
- One copy of the card's markup, wiring, math box, words and styles, used by both pages. A change to the card shows up on both.
- The wizard engine takes its step list as a value, so a page can pass its own list. No page-specific `if` in shared code.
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
- Any "savings" wording (README rule 3), or text above a 5th-grade reading level (AGENT.md).
- A rename that breaks existing links to `/model/`.

## Facts this design rests on (computed, not from memory)

All from `design/foundation-page` at `5e5915e`.

**What the card's numbers read.** I walked the input nodes under the card's roots, for all five years, on the `foundation card, filled` scenario in `site/src/scripts/wizard/tree-matrix.ts`, and mapped each to its box with `blockerTarget`:

| Step in Funding & Taxes | Boxes the card reads | Boxes it did not reach |
|---|---|---|
| Start | `parameter-mode`, `load-entity`, `load-year` (they pick the set and fill the rest) | none |
| Students | the 8 grade boxes (`prek-1`, `k5-1`, `g68-1`, `g912-1`, `prek-2`, `k5-2`, `g68-2`, `g912-2`), `state-placed` | none |
| Some students count differently | `econ`, `el` | `econ-prior`, `el-prior` |
| Sparse areas and small schools | none | `density`, `small-school-name`, `small-school-enrollment`, `prior-year-membership` |
| Spending and your town | `spending`, `cla` | `cla-town` (a helper for `cla`) |
| The State's figure | `statewide-avg` | `capital-reserve`, `bond-exclusion`, `act84-decrease` |
| Card boxes (outside the form) | `fy2025-spending`, `foundation-rate`, `foundation-yield`, and the BEA price series | none |

This is one scenario. A box can show up only in some years or modes (for example an excess-spending input in a year where that rule applies), so the plan must re-run this over the whole matrix before it trims any list. The walk is a recon script I deleted; the plan re-creates it as a test.

**How the page is built today.**
- `site/src/pages/model/index.astro` is 699 lines: the form with six step panels, the Result panel and the compare panel outside it, the footer, the "Laws and sources", "What we assumed" and "What this tool will not do" folds, and the mount script.
- `site/src/scripts/wizard/steps.ts` holds `WIZARD_STEPS` (8 steps). `formula.ts` (`blockerTarget`) and `model-page.ts` read that global directly. `shell.ts` is generic and knows nothing of the tool.
- `model-tool.ts` (1,612 lines) finds every box by id when it mounts. The compare result is built on the page's own nodes (`ModelResult.compare`).
- The Modeling menu is `modelingNav` in `site/src/layouts/Base.astro:52`.

**Where the name "What-if tool" is the name (not just the noun "what-if").** Computed by grep over `site/src/{pages,layouts,lib,components,content,styles}`: `Base.astro:53` (menu), `model/index.astro:37` and `:41` (title, h1), `combiner/index.astro:21`, `index.astro:86` (home card), `methodology/index.astro:112`, `groupings/[number].astro:351`. The other "what-if" hits use the word as a common noun for a scenario ("a merger what-if"); they stay. Code comments that say "the what-if tool" (six non-test files under `site/src/scripts`, counted by grep) are updated too.

## Approaches considered

1. **One page template, two step lists (chosen).** `/model/` and the new page render the same template. Each passes a heading, intro and step list. Funding & Taxes keeps its 8 steps. The new page asks only for what the card reads. Most sharing; the cost is a real refactor of `index.astro` and of the places that read the `WIZARD_STEPS` global.
2. **The same eight steps, a different front door.** The new page runs the whole Funding & Taxes wizard with its own title and intro. Least work, but readers answer questions the card never uses, so it isn't really a wizard of its own.
3. **Copy the page and trim it.** Fast and it drifts. Ruled out by the owner's "share as much code as possible".

The owner picked 1.

## The design

**The step list becomes a value.**
- `steps.ts` exports the full `WIZARD_STEPS` as today, and a pure function that makes a page's list from it: a list of step ids, each with the boxes that stay in the wizard. `required` follows the boxes.
- `blockerTarget`, `stepRows`, `model-page.ts`, `shell.ts` and the step bar take that list as an argument instead of reading the global. A single place builds each page's list, so a test can pin both.

**One template.** The markup of `index.astro` moves to a shared Astro component (name left to the builder). It takes: title, h1, intro, the page's step list, and the text for the laws, assumptions and left-out folds. The compare panel is its own component, used by both pages.

**The new page's steps (my proposal, from the table above).** Start, Students, Weights (`econ`, `el`), Spending (`spending`, `cla`), The State's average (`statewide-avg`), How the foundation formula would work (the card and its three boxes). Six steps. There is no Result step: the card is the result.

**Boxes the new page does not show.** The tool needs every box id to exist. The template still renders the unused boxes, inside the form, in a holder that is hidden and not part of the wizard. The wizard already treats a hidden box as "not blank" (`valueOf` in `model-page.ts` returns null for a hidden box), so a hidden empty box blocks nothing. **The plan must first prove this with a test:** on the new page's step list, with the unused boxes empty, the card is not blocked and its figures equal those on Funding & Taxes with the same used boxes. If that fails, the fallback is to make `model-tool.ts` tolerate absent boxes, which is a larger change; the plan should stop and ask before taking it.

**What loading a district does.** Loading fills every box, including hidden ones. That is harmless, and it is what makes the two pages agree.

**Navigation and the rename.**
- `modelingNav` gets `['/model/foundation/', 'Foundation Formula Best Guess']` right after Funding & Taxes, and the first entry becomes `['/model/', 'Funding & Taxes']`.
- The new page is `site/src/pages/model/foundation/index.astro`. It needs a title, description, breadcrumb and an entry wherever pages are listed for SEO and the sitemap (`npm run check:seo` with `SITE_URL`).
- The seven name spots above, and the code comments, change to "Funding & Taxes". The home card (`index.astro:86`) becomes "Funding & Taxes". Its sentence stays unless it says "what-if tool".
- Copy for the new page, in 5th-grade words: its h1 is "Foundation Formula Best Guess". Its intro says it is a best guess, not law yet, and leaves a lot out. Final words are the builder's, checked against AGENT.md.

**Tests.**
- A parity check that Funding & Taxes' built page is unchanged except the name: use the `vt-site-build-parity-check` skill, comparing built `/model/` HTML on `origin/main` and on the branch, allowing only the seven name spots and the removed duplicate markup moved into components (output text identical).
- A test that both step lists are valid slices of the full list (every id exists; every box belongs to a step; `required` is a subset of `boxes`).
- The card-not-blocked test above, over the matrix and the four live years plus example mode.
- Existing wizard, card and shell tests keep passing; pinned titles that mention "What-if" are updated.

## My calls (the owner can overrule any)

- **URL:** `/model/foundation/`. It sits under `/model/`, so the menu order and the breadcrumb read naturally. Alternative: `/foundation/`.
- **`/model/` keeps its address.** Only the name changes, so shared links still work.
- **Menu order:** the new page directly after Funding & Taxes.
- **No "Copy link" on the new page in this round.** Funding & Taxes has one on Result; the share-link format (`share-link.ts`) is tied to the main form's boxes. A link for the new page is a follow-up. Add it to `docs/follow-ups.md`.
- **Step 8 in Funding & Taxes stays as it is**, with no new pointer to the new page. The menu is the way in.
- **Six steps for the new page**, per the table. The plan re-checks the table over the whole matrix before it trims anything.

## Left to the builder

- Component names and file layout; how the template receives per-page text.
- Exactly how the pure step-list function is shaped, as long as no shared code branches on which page it is.
- The new page's intro words, within AGENT.md's reading rule and README rule 3.
- Whether the unused-box holder is a `<div hidden>` or `<fieldset hidden>`, as long as `valueOf` treats it as hidden.

## Open for the owner

None blocking. The calls above are the things to check while reading.
