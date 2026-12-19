# Combine districts as a step-by-step wizard — design

Status: **approved by the owner, 2026-12-17** (approach B; town picker on all three pages; the three open questions took my defaults). Nothing is built.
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
6. Build **approach B**: the wizard with a formula strip beside each step's boxes, drawn from the
   engine's tagged nodes, as on `/model/`. (The owner first said A, with B later. After I reported
   that B is cheaper than I had said, the owner chose B now.)
7. **A town picker, on all three pages.** Being able to select and view several towns is wanted on
   the combiner and on `/model/` and `/model/foundation/`. The owner picked option A for what
   "view" means: a rate table with a row per ticked town, and each formula strip shows one town at a
   time through a tab per ticked town (not side-by-side columns). See "Multi-town view (shared)".

## Phases

- **Phase 1: the combiner wizard** (steps, strips, step 9) **and the shared town picker and
  per-town view**, built first on the combiner, where several towns already exist.
- **Phase 2: adopt the picker on `/model/` and `/model/foundation/`.** Its own branch and PR.
  Phase 1 leaves both pages unchanged; phase 2 changes them only by what "Multi-town view" says.

The plan the next skill writes has these two phases, each cut into tasks that can merge alone.

## Goals

- A first-time visitor can make a group by answering one small question at a time, and sees
  early which districts can't be used and why, in one plain sentence.
- Every number the page computes today stays the same for the same inputs.
- Every existing feature stays: year picker, study-group start, supervisory-union start, picking by
  hand, "Use estimate" ticks, the density default and "Use the Census figure", the small-school
  list, the shareable link, the link notes, analytics events.
- At each step that has a formula, the formula is on screen with the reader's numbers plugged in
  and updates as they type. Every number in it is the engine's own, and traces to its box, its step,
  or its citation, as on `/model/`.
- The foundation step answers "what would the new formula do to each town's rate in the group I
  made?", with the same words and "not law yet" labels as the foundation card.

## Non-goals

- Any engine value, parameter, weight, citation or sign-off change.
- Years other than FY2026 on the combiner (the year picker keeps its present rule).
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
- A formula strip that can disagree with the engine (a hand-typed formula, or a tag on the wrong node).

## Constraints

- The island finds boxes by id (`getElementById`). The 30 `combiner-*` ids in `index.astro` (counted)
  stay, except the group-making ones that the new steps replace: `combiner-grouping`,
  `combiner-grouping-status`, `combiner-picked`, `combiner-picked-heading`, `combiner-picker`.
  Their handlers (and the form's `update()` skip rule for `#combiner-picker` and the grouping select)
  are rewritten for the new picker. The search box sits outside the `<form>` so typing in it does
  not recompute the result on every keystroke.
- Tests run in a node environment with no DOM: logic that needs tests lives in pure modules.
- Generated JSON is imported only in `.astro` frontmatter and handed to the island on window globals
  (see the note in `model-tool.ts`).
- Phase 1 leaves `/model/` and `/model/foundation/` as they are (their built pages do not change).
  Phase 2 changes them only as "Multi-town view" says.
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

1. **Rearrange into steps, no formula strips ("A").** Today's code moves into step panels; the group
   picker is redesigned; step 9 reuses the card. No engine change. The owner first picked this,
   then chose B once B's cost was clearer. Kept here as the fallback if B's tagging proves harder
   than the recon says.
2. **A plus formula strips beside the boxes ("B"). (picked)** The wizard code's formula view
   (`wizard/formula.ts`, `math-view.ts`) draws rows from any tagged tree, and `combine.ts` already
   calls the tagged functions (`computeWeightedMembership`, `townRate`, `perPupilEducationSpending`).
   What is untagged is small: the member and pooled spending nodes (`combine.ts` lines ~265–282) and
   the small-school sums in `blockBlankSchools` (~495–517). Work: tag those; let the formula view take
   its box and name maps from the page; add a town picker; test tag coverage over a matrix of shapes.
3. **A second, separate wizard for the combiner.** Rejected: it would drift from `/model/`'s.

## The design

### Steps

The step list follows `/model/`'s engine steps after the group-making steps, so the formula view,
the tags and the "Go to step N" links carry over. Nine steps:

| # | Step | Boxes and parts (ids) | Formula rows (engine step tag) |
|---|------|------------------------|--------------------------------|
| 1 | Start | Three cards (study group, supervisory union, "I'll pick them myself"); `combiner-year`; the chooser for the picked card | none |
| 2 | Your districts | Search, the add/take-out list, "Your group" tray (replaces `combiner-picked`, `combiner-picker`) | none |
| 3 | Check your group | The group summary, the left-out list with reasons, the link notes (`combiner-link-notes`), and `combiner-state-placed` (it adds into the pooled student count, as on `/model/`'s Students step) | `students` |
| 4 | Counting some students extra | `combiner-poverty`, `combiner-el` (+ "Use estimate" ticks and notes), `combiner-adm-scale` | `extra_weight` |
| 5 | Sparse areas and a small school | `combiner-density` (+ note, "Use the Census figure"), `combiner-school`, `combiner-enrollment`, `combiner-school-in`, `combiner-school-list` | `sparse_small` |
| 6 | Spending | `combiner-factor` | `spending_town` |
| 7 | The State's figure | `combiner-avg`, `combiner-act84` | `state_figure` |
| 8 | Result | The per-town table, "Show the work", share link, assumptions and blockers, the State-rate warning | `result` |
| 9 | New formula | The foundation step (below) | `compare` |

Calls I made (the owner can change them):
- The year picker sits on Start (a "which data" choice, as on `/model/`).
- Box-to-step follows `/model/`'s mapping where the boxes match (state-placed with the students,
  density with small schools, statewide average and Act 84 together), because the formula view groups
  rows by the engine's step tag, and a box on a different step would make its formula's chip link
  elsewhere. Differences: `combiner-factor` has no `/model/` counterpart (it takes the spending
  step), `combiner-adm-scale` is a paragraph, not a box, and the combiner has no capital-reserve or
  bond boxes.
  Where a formula row names a box on another step it gets a "Go to step N" link, as on `/model/`.
- The long "Read this before you use the numbers" notice is split. The part about unpublished
  figures becomes a short fold, "Why are some boxes blank?", shown on steps 3, 4 and 5 (a persona
  review called it the clearest explanation on the site). The "does not match the State's rate"
  paragraph moves to Result.
- Nine steps is one more than `/model/`'s eight. The step bar's names are short.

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

### Formula strips (steps 3 to 8)

- Each strip shows rows from `stepRows` for the step's tag. `stepRows` needs the engine context
  (`tagOf`) and root nodes. `runCombiner` keeps its context private and returns `result.pooled` as
  `{membership, spending, perPupil, reasons}` (no rate node), and a town's `pooled` is `null` when
  its rate is blank or the town has more than one district. So `runCombiner` gains two **additive**
  fields (no existing value, id, label or status changes; a parity test proves it): `ctx`, and each
  town's rate result even when its value is blank, so a strip can say "Needs …". Roots: the pooled
  membership totals, the pooled per-pupil node, and each town's rate nodes. The strip's input chips
  lead to the box through the page's own box and name maps (the combiner's ids, not `/model/`'s).
  (Found by the builder check, which read `combine.ts:117-129, 165, 337-345, 392`.)
- **Sums over members.** The pooled student counts are added up in code before the engine sees them
  (`combineMembership` in `membership.ts` sums the members' counts as plain numbers, then calls
  `computeWeightedMembership`), so the Students strip starts from the pooled counts as input chips
  sourced "combined from …". It has no row that adds the members. So the Check step shows each
  district's student count beside its name and a pooled total line, so a reader sees where the sums
  come from (my call, small). The pooled spending is a real sum node over the members (up to 16); its
  row shows the members' terms in a fold: "sum of 3 districts" opens to the three terms.
- **Per-town rows.** Only some of the math depends on the town. In the engine's tree
  (`tax.ts`, `townRate`), the nodes `spend.cla` and `spend.cla_ratio` (step `spending_town`), the
  billed rate (`result`) and the foundation builder's divisor-dependent nodes (`compare`) differ by
  town. Everything tagged `state_figure` is built before the town is touched and is the same for
  every town. So the tabs are on `spending_town`, `result` and `compare`; `state_figure` and steps 3
  to 5 are district-wide and have no tabs. Those strips show one town at a time, with a tab per
  ticked town (a select instead of tabs above five ticked towns; my call). One tree is built per
  town, and each tab shows only that town's own tree (passing several towns' roots to `stepRows`
  would repeat the district-wide rows). The town picker below says which towns are ticked.
- **Tags to add** (values, ids, labels, explanations and statuses must not change): the member and
  pooled spending nodes and the consolidation factor (step `spending_town`), and the pooled
  small-school sums (`sparse_small`). Existing tests (`combine.test.ts`, goldens) pass unchanged,
  and a tag-coverage test walks `runCombiner`'s tree over a matrix: a group with a published count
  and one with a blank, small school present and absent, Act 84 pooled decrease 0 and above 0, a
  town taxed by more than one district, estimates ticked and not.
- Node ids come from a counter, so they depend on traversal order; the view keys on tag `key`, as
  `/model/` does.

### Step 9: New formula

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

### Multi-town view (shared by all three pages)

One small module pair, built in phase 1 and reused in phase 2: a **picker** (which towns are
ticked) and a **per-town view** (the rate table and the strips' tabs). Pure state in
`wizard/town-picker.ts` (tested without a DOM); the markup and wiring are shared.

- **Picker.** A checklist of towns, each with its CLA, with "all" and "none". Every town that can be
  worked out starts ticked (my call). A town the engine can't work out is listed, unticked, with the
  reason in one sentence: no published CLA, or (on the combiner) a town served by more than one
  district. At least one town stays ticked. The district plan (`planCla`) returns every town, with
  `cla: null` where none is published, so there is something to list.
- **Rate table.** One row per ticked town: the town, its CLA, the billed rate, and the signed
  difference where a comparison exists (combiner: pooled vs each member; `/model/`: today vs new
  formula on the compare step). On the combiner this is today's Result table, so it keeps its content.
- **Strip tabs.** One tab per ticked town on `spending_town`, `result` and `compare`; the first
  ticked town is open. Typing in a box updates every town's numbers.
- **On the combiner (phase 1).** The towns are the picked districts' towns. With a big group
  (the biggest study group has 16 districts) the picker can list dozens of towns; it sits under a
  fold ("Which towns do you want to see?"), and the table lists the ticked ones.
- **On `/model/` and `/model/foundation/` (phase 2).** Where it shows: on the Spending step, in
  place of the hidden `cla-town` dropdown. Facts: 60 of the 131 districts have two or more towns
  (71 have one; the most is 11), computed from the page's data. Today a loaded district with
  several towns asks the reader to "Pick your town" and copies that one town's CLA into the single
  `cla` box. With the picker:
  - A district with one town works as today; the picker is hidden.
  - A district with several towns shows the picker. With one town ticked, the `cla` box fills as it
    does today. With several ticked, the `cla` box reads "each town's own value" and is read-only;
    the table shows each town's CLA. (My call. A reader who wants a CLA of their own unticks all
    but one town and types in the box, as now.)
  - "Type my own" and example mode have no towns: no picker, the single `cla` box, no change.
  - The engine already works out a rate per town: `townRate` takes a `TownTaxInput` (the town's raw
    CLA), builds the CLA divisor itself and returns it as `claDivisor`. The foundation builder takes
    one divisor and one rate pair. So phase 2 runs the tax chain and the foundation builder once per
    ticked town on the district's own membership and spending, as the combiner does for its pooled
    district. One tree per town; the district-wide nodes are rebuilt each time (the cost is fine at
    the most, 11 towns).
  - The `cla` box is a number input, so it can't hold text. With several towns ticked it shows
    "each town's own value" as a placeholder and counts as filled when at least one ticked town has
    a CLA (so it gets no "has blanks" mark and no "CLA is blank" line). Ticking a second town drops a
    typed CLA, with a note; unticking back to one town refills it from the district.
  - The Result step gains the rate table. The compare step gains the per-town table that step 9 has
    on the combiner, but with the rate from the loaded district's own inputs, not "if combined".
    That rate can still carry estimate marks or blanks (the lunch-count suggestion for poverty is not
    ticked by default, and English learners are ticked only when none are withheld), and it shows
    them. `/model/foundation/` has no Result step, so it gets only the compare-step table.
  - **Towns served by more than one district.** 44 towns are, and 35 of the 131 districts list one
    (counted). The combiner refuses a rate for them. `/model/` today runs one `townRate` with
    whatever CLA is in the box. See "Open for the owner", question 3.
  - The share link carries a district today only as typed values: `SHARE_FIELDS` has no
    `load-entity` or `load-year`. So it gains `district` and `towns` params. A link opens the district
    first, then applies the scenario and the ticked towns; unknown slugs are ignored with a note, as
    unknown districts are on the combiner. A link without them opens as it does today.
  - The `model_result_viewed` event fires once, on the first ticked town's rate.
  - `district-reset.ts`, `steps.ts` (`cla-town`) and the tag-coverage matrix (`tree-matrix.ts`, one
    town today) are updated for the picker; the matrix gains a several-town case.

### Wiring

- Opening step on load: a valid `#step-N` wins. A link carrying only the year opens at Start. A
  link carrying any other field opens at Result, the same rule as `openingStep` on `/model/`. A link
  that names unknown districts keeps its notes (step 3).
- `state.ts`, `page-steps.ts`, `steps.ts` and `math-view.ts` still import `/model/` modules (the box
  list, the decoder, the closed step list, `model-tool.ts`). Each is made to take what it needs from
  the page; see "Code changes the builder check found". The `/model/` pages pass what they pass today.
- The share link (`combiner-share.ts`) gains two fields for the new step's typed boxes (statewide
  rate, yield), and FY2025 spending only when the visitor changed it from the computed sum. Unknown
  params stay ignored.
- "Has blanks" marks follow `required` per step. A box counts only where it takes part in the math.
- Print: every step prints one after another, as on `/model/`.
- Analytics: existing events keep their names; the builder adds a `page` property only if `/model/`'s
  events already carry one.

## Success tests (the designer's proposal)

- A visitor picks study group 17 and reaches a Result using only Next. The Result either shows
  rates or names the exact boxes still missing (state-placed students, for one), each with a link
  back to its step.
- Opening a group with left-out districts shows, on Check, the count left out and a reason for each.
- With the same inputs, the Result step's per-town rates equal today's page's (compare by test).
- After phase 1, the built `/model/` and `/model/foundation/` pages are unchanged. After phase 2,
  they differ only by the picker and the per-town rows, and a link with no `towns` field gives the
  same numbers as before for the same inputs (compare by test, on a one-town district and on a
  several-town district with one town ticked).
- On a district with several towns, ticking every town gives the same rate for each town as ticking
  that town alone.
- With the tags added, every `runCombiner` value, label and status equals what it was before, for the
  same inputs (compare by test), and each formula row's result equals its node's value.

## Code changes the builder check found (my calls, each checked against the files)

Settled without the owner. Each is additive or off by default, so `/model/` behaves as before.

- **Foundation parameters and FY2025 spending must reach `/combiner/`.** `buildFoundation` reads
  `foundation_formula.*` through the context, so the foundation set is merged into the parameters
  before `runCombiner`, as `foundationFor` does in `model-tool.ts` (~1011–1015). A parity test shows
  FY2026 outputs are identical with and without the merge. FY2025 spending lives in
  `resolved-adm.json` (`spending[entity]['2025']`), not in `combiner.json` (one spending year). The
  page gets only the FY2025 slice for its 131 slugs, plus a trimmed price series.
- **The shell gets an optional `canLeave(i)`** (off by default). The step bar, `#step-N` and share
  links can all jump past step 2, and `Next` is disabled only on the last step today. Steps 3 to 9
  show "Go back to step 2" when the group has fewer than two districts that can be combined.
- **Step ids.** `StepDef.id` is `StepKey | 'start'` today and `StepSet` is a closed union built from
  `WIZARD_STEPS`. The id type widens to `string`, and a page passes its own list (as
  `/model/foundation/` does). Step 3 takes the id `students` (otherwise `numberOf()` returns 0 and
  the "Go to step N" links vanish); step 2 has no engine key.
- **A page of its own, not `ModelWizardPage.astro`.** That component throws if a step is missing and
  loads `/model/`-only data. The combiner gets `CombinerWizardPage.astro`, sharing the panel and
  card partials. `STATUS_CLASS` and `STATUS_LABEL` move to a small shared module so `math-view.ts`
  no longer imports `model-tool.ts` (which would pull it into the combiner bundle).
- **Blank boxes and blockers.** A blank factor, Act 84 or average makes the plan `input` kind, so
  `runCombiner` does not run, and its items are plain strings. The plan returns `{box, text}` items
  so Result can link each one to its step. Those steps show the plan's line in place of a strip row.
  (The shell's Next still never blocks, apart from `canLeave` above; Result shows the message.)
- **Tag keys.** The tag test requires one key per label, so member spending gets keys like
  `spend.member.<slug>` and town CLA labels likewise. The pooled spending factor gets a key through
  `BOX_FOR_KEY` (the `Slot` union is closed). `blockBlankSmallSchools` builds replacement totals;
  they get their own keys so `stepRows` doesn't list a row twice. The coverage test runs per town root.
- **Member terms in a strip.** `Term` input has no "source" field; one is added ("combined from …").
  The fold ("sum of 3 districts") is new view code. Members show plain names, not slugs. The pooled
  count chips point at the combiner's boxes through the page's own map; where every member published
  a count the entered box is ignored by the engine (`combine.ts:190–193`), so no chip leads there.
- **Step 9 wording.** The card's lines say "today's rate" (`compare.rate_gap`, `compare.difference`,
  "Change from today's rate", `todayText`). `cardModel` takes an optional labels and box-list
  override. `/model/`'s defaults are unchanged; the combiner's say "if combined, today's rules".
  The card's "needs" lines name `/model/`'s boxes and "the Students step"; the combiner passes its own.
- **Towns with no computed rate.** 44 towns are served by more than one district (counted); 10 of
  them touch a district that can be combined. The engine does not compute them. They are listed in
  the Result table with the engine's reason and in the picker, unticked, with that reason; no strip
  or step 9 row is built for them.
- **FY2025 spending box and the share link.** The box is linked only when the visitor changed it
  from the computed sum, and the link note names it.
- **Opening step (phase 1).** `state.ts` also hard-codes `parameter-mode` and the ids `compare` and
  `result`; the page passes those too. "Fields the link carries" are read from the raw params
  (`y`, `d`, `factor`, …), since `decodeCombiner` always returns defaults. A link with only the two
  step-9 fields opens at step 9. A link that opens at Result also shows its link notes above Result.
- **Analytics.** `model-tool.ts` already sends `page` from `data-page`; the combiner page adds
  `data-page="combiner"` and the same property.

## What is left to the builder

Exact copy (5th-grade, glossed); CSS; the combiner's box and name maps for the formula view; the
pure modules (group order, picker filter, left-out summary, opening step, town picker state) with
tests; moving the other ids into panels; which `required` boxes mark "has blanks" per step; the
per-town loop's cost.

## Decided by the owner (2026-12-17: "go with your suggested defaults")

The owner took the default on each of these three, and approved the design.

1. **What does Result run on when a group has districts that can't be combined?** Today the page
   refuses to run if any picked district is blocked ("Take them out to see the rest"). Step 3's
   "left out" list assumes the rest runs. A pooled rate for 3 of Group 2's 8 districts is a
   different district from the State's group, so it must not look like the group's rate.
   *Default:* run on the ready districts only, and say so on Result and on step 9 in the same
   sentence ("These rates are for the 3 districts that can be combined, not all 8 in Group 2"). The
   share link keeps all the picked districts, so an old link opens with the same picks.
2. **The sign-off sentence on the page.** The page says "A person has not yet signed off on that
   check" about the FY2026 numbers. `fy2026.yaml` has 27 entries `verified: true`, 0 false, and 26
   carry `verified_by: James Nadeau` (counted by script). *Default:* leave the sentence alone in
   this work and list it for you, since it is a public statement about a sign-off. It may be stale.
   *Decided 2026-12-19:* reworded to "A person signed off on that check on November 25, 2026."
3. **On `/model/` (phase 2), what should the picker do with a town that another district also
   serves?** 44 towns are served by more than one district, and `/model/` today shows a rate for
   them anyway: it uses the one CLA in the box, and the town's real bill blends the rates of both
   districts. The combiner refuses these towns. *Default:* keep today's numbers on `/model/` and
   label the row in one sentence ("This town is also in another district. This is this district's
   part of its bill."). Refusing them would remove numbers `/model/` shows now.
