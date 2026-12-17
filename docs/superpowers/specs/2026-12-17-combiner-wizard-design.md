# Combine districts as a step-by-step wizard — design

Status: **draft, 2026-12-17. Not approved. Nothing is built.**
Page: `/combiner/` (`site/src/pages/combiner/index.astro`, driven by `site/src/scripts/combiner-tool.ts`).
Branch: `feat/combiner-wizard`, cut from `origin/main` `cbbeb3b`. Builds on the what-if wizard
(`docs/superpowers/specs/2026-12-16-model-wizard-design.md`, PR #137) and the foundation card
(`2026-12-16-foundation-compare-design.md`, `2026-12-17-foundation-page-design.md`, PR #140).
Mockup the owner reacted to: `/workspace/scratch/combiner-wizard-mockups/template-groups-v3.html`
(real district names and real "can't be combined yet" facts; the wording is a draft).

## Intent

The Combine districts page is one long form. The first part, "Which districts", has a study-group
dropdown, a "Your districts" list and 52 collapsed supervisory-union lists on one screen. The owner
says people **got lost in the first step: "too much going on."** Group-making is the confusing part.

The owner wants the page turned into the same kind of wizard `/model/` became in #137: one small
decision per step, and a step bar that shows where you are. They also want the foundation-formula
step at the end, as on `/model/`.

The owner has not said who got stuck beyond "they", or what a good visit looks like. The success
tests below are the designer's proposal.

## Decisions the owner made

1. Turn `/combiner/` into a wizard using the existing shell (`site/src/scripts/wizard/shell.ts`,
   `wizard.css`). The #137 design already said the shell must be reusable for this page.
2. Making a group takes small steps instead of one crowded fieldset. The owner saw a clickable
   mockup of Start → Your districts → Check your group and did not object to the split.
3. Districts that can't be combined yet (78 of 131) are **hidden behind a switch**, not shown greyed.
4. The 18 study groups are **ordered so the ones that can run come first** (see "Group order" for
   the rule; the mockup's rule had a flaw, fixed below).
5. Add the foundation formula step at the end, like `/model/`, as **option B**: the pooled
   district's lines first, then a per-town table.
6. Build **approach A** (rearrange; math beside the boxes only where it is cheap), and **be ready
   for approach B later** (formula strips beside every step's boxes, as on `/model/`).

## Goals

- A first-time visitor can make a group by answering one small question at a time, and sees
  early which districts can't be used and why, in one plain sentence.
- Every number the page computes today stays the same for the same inputs.
- Every existing feature stays: year picker, study-group start, supervisory-union start, picking by
  hand, "Use estimate" ticks, the density default and "Use the Census figure", the small-school
  list, the shareable link, the link notes, analytics events.
- The foundation step answers "what would the new formula do to each town's rate in the group I
  made?", with the same words and "not law yet" labels as the foundation card.

## Non-goals

- Any engine value, parameter, weight, citation or sign-off change.
- The formula strips beside steps 1 to 6 (that is approach B, later).
- Years other than FY2026 (the year picker keeps its present rule).
- New data sources, saved accounts, or new estimates.
- Making the foundation numbers more accurate than the card's "Left out of these numbers" list says.

## Anti-goals (a failure even if it works)

- A step the visitor can't leave because a box is blank. Blank means unknown here; the shell's
  "has blanks" mark never blocks Next. (One exception, by the nature of the page: Next on "Your
  districts" waits for two districts that can be combined; see step 2.)
- Hiding the reason a district was left out. The reason stays one click away, in plain words.
- Anything that ranks groups, scores them, or says "saving" (README rule 3). The group order is
  "can run first", never "best".
- Copy that sounds surer than the data. The State's published rate not matching our math (for 47 of
  97 single-town districts, per the page's own notice) stays on the page, on the Result step.
- Text above a 5th-grade reading level (AGENT.md), with a plain gloss on first use of *supervisory
  union*, *average daily membership*, *common level of appraisal*.
- A second copy of the wizard shell or card that can drift from `/model/`'s.

## Constraints

- The island finds boxes by id (`getElementById`), so the step panels keep every existing id. 30
  `combiner-*` ids exist in the page today (counted from `index.astro`).
- Tests run in a node environment with no DOM: logic that needs tests lives in pure modules.
- Generated JSON is imported only in `.astro` frontmatter and handed to the island on window globals
  (see the note in `model-tool.ts`).
- `/model/`'s wizard must behave as before. Its built page must not change.
- The foundation parameters are signed (all 21 entries in `model/parameters/fy2030-foundation.yaml`
  carry `verified: true`, signed 2026-12-17; counted by script), so the step shows numbers, labeled "not law yet".

## Facts this design rests on (computed from the page's data; re-run before building)

- 131 districts; 53 can be combined, 78 can't (the State withheld or did not publish a count).
  52 supervisory unions. 18 study groups.
- 15 of the 18 groups include at least one district that can't be combined. Groups 17 and 18 have
  all members ready (7 and 3). Group 14 has one member, so it can't be combined at all. Groups 1,
  12 and 13 have fewer than two ready members. So 14 of the 18 groups have two or more ready districts.
- Group 2: 8 members, 3 ready (Quarry Valley, Rutland City, Rutland Town), 5 towns among them.
- The page has 7 fieldsets today and says it "cannot show the rate today, or the change, yet",
  because the State does not publish each district's own density, state-placed, lower-income and
  English-learner counts. Only the "if combined" rate is shown.

## Approaches considered

1. **Rearrange into steps; reuse the shell; add one foundation step. (picked, "A")** Today's code
   moves into step panels. The group picker is redesigned (below). Step 8 reuses the foundation
   card's markup and words. Formula strips beside steps 1 to 6 are not built. Cheapest; changes
   no engine value.
2. **Approach A plus formula strips beside every step ("B").** Same as `/model/`. More engine and
   view work; a wrong tag could show a formula that disagrees with the engine. Not now; see
   "Ready for B".
3. **A second, separate wizard for the combiner.** Rejected: it would drift from `/model/`'s.

## The design

### Steps

| # | Step | Boxes and parts (ids) |
|---|------|------------------------|
| 1 | Start | Three cards (study group, supervisory union, "I'll pick them myself"); `combiner-year`; the chooser for the picked card |
| 2 | Your districts | Search, the add/take-out list, "Your group" tray (`combiner-picked`, `combiner-picker` replaced; see below) |
| 3 | Check your group | The group summary, the left-out list with reasons, and the link notes (`combiner-link-notes`) |
| 4 | Spending | `combiner-factor`, `combiner-act84`, `combiner-avg` |
| 5 | Figures the State doesn't publish | `combiner-density` (+ note, "Use the Census figure"), `combiner-state-placed`, `combiner-poverty`, `combiner-el` (+ "Use estimate" ticks and notes), `combiner-adm-scale` |
| 6 | A small school (optional) | `combiner-school`, `combiner-enrollment`, `combiner-school-in`, `combiner-school-list` |
| 7 | Result | The per-town table, "Show the work", share link, assumptions and blockers, the State-rate warning |
| 8 | New formula | The foundation step (below) |

Calls I made (the owner can change them): the year picker sits on Start (it is a "which data"
choice, as on `/model/`); the statewide average sits with Spending because it is a money figure
that is pre-filled; the small school gets its own short step because it is optional and should not
sit among required boxes; the long "Read this before you use the numbers" notice is split: the
part about unpublished figures becomes step 5's intro (a persona review called it the clearest
explanation on the site), and the "does not match the State's rate" paragraph moves to Result.

### Group-making (steps 1 to 3), as in the mockup

- **Start.** Choosing "study group" shows the 18 groups as rows: the group's number, three names
  and "and N more", a small meter, "7 of 7 can run" / "3 of 8 can run", and a "Use this group"
  button. Choosing "supervisory union" shows a search box over 52 supervisory unions with "Use
  these". "Pick them myself" starts empty. Choosing a group or union fills the list and goes to
  step 2.
- **Group order (my call; it fixes a flaw in the mockup).** A group "can run" if it has two or
  more ready districts. Order: groups that can run first, then by the share of members that are
  ready (high to low), then by the State's number. Groups that can't run (1, 12, 13, 14) go last,
  each marked "needs two or more districts that can be combined". The mockup sorted by share only,
  which put Group 14 (one district, 100% ready) first. Never "best", never a score.
- **Your districts.** One search box over district and supervisory-union names, a list with Add /
  Take out, and the tray showing the group and a town count. The districts that can't be combined
  are hidden; one switch ("Also show the 78 districts that can't be combined yet") shows them with a
  short reason and no Add button. Next waits until the tray holds two or more districts that can be
  combined (the only place a step gates Next; the reason is shown beside the button, not only by
  disabling it).
- **Check your group.** "3 districts, 5 towns" and the list. Districts left out (a study group
  can carry some) are listed with one sentence each ("The State hides 4 of its student counts" /
  "The State has no student count for it"), and a "What does that mean?" fold. A group of fewer than
  two ready districts says so and links back to step 2.
- The reason sentences are built from the district's blocker list. Their wording is the builder's,
  checked against AGENT.md.

### Step 8: New formula (option B)

- **District lines, first.** The pooled district's formula payment, the limit on extra spending, and
  the gap from FY2025 spending, drawn by the foundation card's model (`foundation-card.ts`) with the
  same direction words ("at least", "at most", "an assumption").
- **Per-town table, second.** One row per town in the group: the rate **if combined under today's
  rules** (the pooled rate the Result step already shows) beside the rate **if combined under the
  new formula**, with the signed difference and the town's CLA. The foundation builder runs once
  per town, using that town's `claDivisor`, `equalizedRate` and `billedRate` from the pooled
  result. **This is not "today's rate": the page can't compute a town's current rate** (the State
  does not publish the four per-district counts), so both columns are "if combined". The step says so.
- **Boxes.** The card's three: FY2025 spending, the statewide tax rate to assume, the yield for
  extra spending. FY2025 spending is filled with `sumPredecessorSpending` over the members, offered
  only when every member has a figure above 0, else blank with the card's "needs" line. The slider
  over FY2030 to FY2034 comes with the card.
- **Page weight.** The price series (BEA, back to 1947) must reach this page. The follow-ups doc
  already flags the inline JSON cost on `/model/` (+50 KB) and `/combiner/` (+38.9 KB). The builder
  inlines only the quarters the step needs.

### Wiring

- Opening step on load: a valid `#step-N` wins. A link carrying only the year opens at Start. A
  link carrying any other field (districts, factor, …) opens at Result, the same rule as
  `openingStep` on `/model/`. A link that names unknown districts keeps its notes (step 3).
- `state.ts` imports `COMPARE_BOXES` and `decodeScenario` from `/model/`'s modules; it is made to
  take the box list and the decoder from the page, so the shell has no `/model/`-only imports. The
  `/model/` pages pass what they pass today.
- The share link (`combiner-share.ts`) gains two fields for the new step's typed boxes (statewide
  rate, yield); FY2025 spending is computed, so it is not linked. Unknown params stay ignored.
- "Has blanks" marks follow `required` per step. A box counts only where it takes part in the math.
- Print: every step prints one after another, as on `/model/`.
- Analytics: the existing events keep their names; the builder adds a `page` property only if
  `/model/`'s events already do.

### Ready for B

So the formula strips can be added later without rework: the step definitions carry the same shape
as `/model/`'s (`id`, `title`, `bar`, `ask`, `boxes`, `required`), each step lists the boxes it
holds, and the foundation step already draws from tagged nodes. `membership.ts` and `tax.ts` (which
`combine.ts` calls) already tag their nodes; the combiner's own pooling nodes (pooled spending, the
member rows) are untagged. B's work is tagging those, then a formula view over a pooled tree with
several towns. None of that is needed for A and nothing in A blocks it.

## Success tests (the designer's proposal)

- A visitor picks study group 17 and reaches a Result using only Next. The Result either shows
  rates or names the exact boxes still missing (state-placed students, for one), each with a link
  back to its step.
- Opening a group with left-out districts shows, on Check, the count left out and a reason for each.
- With the same inputs, the Result step's per-town rates equal today's page's (compare by test).
- The built `/model/` and `/model/foundation/` pages are unchanged.

## What is left to the builder

Exact copy (5th-grade, glossed); CSS; the pure modules (group order, picker filter, left-out
summary, opening step) with tests; moving ids into panels without changing handlers; the
two extra share fields; the per-town loop for step 8 and its cost; which `required` boxes mark
"has blanks" per step.

## Open for the owner

None at the moment beyond the calls listed above. (The builder check may add some.)
