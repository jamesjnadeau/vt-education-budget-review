# What-if tool as a step-by-step wizard — design

Status: **approved by the owner, 2026-12-16.** Nothing is built.
Page: `/model/` (`site/src/pages/model/index.astro`, driven by `site/src/scripts/model-tool.ts`).
Mockups the owner reacted to (layout and motion): mockup 1 `/workspace/scratch/wizard-mockups/.superpowers/brainstorm/66648-1797430006/content/wizard-flow.html` (hand-typed numbers; its "0.5 example weight" chips are made up) and mockup 2 `.../wizard-v2.html` (runs the real engine on example numbers; sorts nodes into steps by label as a throwaway shortcut; its engine bundle `engine.js` sits beside it).

## Intent

The what-if page is one long form with a "Show the work" list at the bottom. The owner wants it
**easier to go through**, and wants the numbers **connected**, so a reader can see the calculation,
how it is done, and where each number is plugged in.

The owner's words for the shape: a wizard, moving "from pages left to right, one for each step of
the process", with steps that offer choices, animated like turning pages. The animation is
Animate.css `fadeInRightBig` / `fadeOutLeftBig`. The owner expects to do the same to the
**Combine districts** tool later (`/combiner/`), so the wizard shell must be reusable. That
conversion is not part of this work.

The owner has not said who gets stuck on the page today or what would make this a success. The
success tests below are the designer's proposal, not the owner's.

## Decisions the owner made

1. A left-to-right wizard, one page per step of the process.
2. Slide animation: `fadeInRightBig` in, `fadeOutLeftBig` out (going forward).
3. Math sits **beside** the boxes (mockup layout B), not under them.
4. Slide time is **1 second**.
5. The wizard's **height follows the screen height**.
6. Approach 1 (below): formulas are drawn from the engine's own calculation tree.

## Goals

- A first-time reader can reach a tax rate by answering one small group of questions at a time.
- At every step, the formula for that step is on screen with the reader's numbers plugged in, and it
  updates as they type.
- Every number in a formula can be traced: an input chip leads to the box it came from, a carried
  number leads to the step that made it, a number from the law links to its citation.
- The numbers shown are exactly the numbers the engine computes. No second copy of the math.

## Non-goals

- No change to any engine value, parameter, weight, or citation. Rates for the same inputs must
  stay identical to today's.
- Not converting `/combiner/` now. Only keep the shell reusable.
- No new data sources, no saved accounts, no new estimating features.
- Not a redesign of the result or "Show the work" content (it moves, it does not change).

## Anti-goals (a failure even if it technically works)

- A formula strip that can disagree with the engine, such as a hand-typed formula that goes stale
  after a rule change.
- A step the reader cannot leave because a box is blank. Blank means "unknown" in this tool, and
  the engine reports what it blocks. The wizard must keep that.
- A number on screen with no way to see where it came from.
- Motion that hides content, blocks typing, or makes a sideways scrollbar. The 2000px slide-in
  starts far off screen, so the wizard box must clip it.
- Public words above a 5th-grade reading level (AGENT.md).

## Constraints

- AGENT.md: all public text at about a 5th-grade level; keep load-bearing terms (supervisory union,
  average daily membership, common level of appraisal) with a plain gloss on first use.
- Engine invariants (`model/src/node.ts`): a node can't carry a value if anything it rests on is
  unverified or missing; the explanation is made in the same call as the number. The wizard shows
  these states. It does not hide or fill them.
- The tool already needs JavaScript. No no-JS fallback is added.
- Existing behavior to keep: the year picker and example mode; "Load a district" prefill with
  per-field source labels; the "use suggestion" checkboxes; the adjusted-FY2026 inputs; the
  hold-harmless prior-year box (shown only where it applies); estimate ranges; the share link
  (`share-link.ts`); analytics events.
- Test environment is `environment: 'node'` (no DOM). Logic that needs testing must live in pure
  modules.
- Animate.css is licensed under the **Hippocratic License 2.1**, not MIT (the mockup comment said
  MIT; that was wrong and is now fixed). See "Calls I made".

## Facts about the code today (checked against `origin/main` 6a4ce4a)

- The form has 27 inputs and selects (by id) and 9 fieldsets. 23 of the 27 sit inside fieldsets;
  `parameter-mode`, `spending`, `cla` and `cla-town` sit in plain `.controls` divs. The engine
  island finds them by id (`getElementById`), so grouping them into step panels does not need
  engine changes.
- `recompute()` builds the tree with `computeWeightedMembership`, an `input()` call for spending,
  `perWeightedPupil`, and `townRate`. The page keeps handles only to the tree's top nodes.
- A `CalcNode` has `op`, `label`, `value`, `unit`, `inputs`, `parameters` (with citation),
  `status`, `blockers`, `notes`, `range` (`model/src/types.ts`).
- Node ids (`n1`, `n2`, …) come from a counter, so they depend on traversal order. They are not
  stable keys.
- One example-mode run (example parameters, poverty 40, English learners 8, density 30, default
  grade counts, $3,370,000, appraisal ratio 0.8; Act 84 not in play) gives a tree of 64 steps in
  `toSteps` order (repeats included): quotient 5, product 9, parameter 17, max 1, sum 13,
  input 14, mean 4, difference 1. The tree reuses nodes (a node can appear under several
  parents), so the renderer must handle a node shown more than once.
- Ops the renderer must handle: `input`, `parameter`, `sum`, `difference`, `product`, `quotient`,
  `mean`, `max`, `passthrough` (`node.ts`, `tax.ts`) and `screen` (`small-sparse.ts`). `weighted_sum`
  is in the `Op` union but nothing builds it today. Some nodes are not their plain op (see
  "Formula renderer: nodes that are not plain arithmetic").

## Approaches considered

1. **Regroup the form into steps; draw each step's formula from the engine's tree.** (picked)
   One generic renderer turns tagged tree nodes into "a + b = c" with the reader's numbers.
   Cost: a small engine change, a stable step tag on nodes. Keeps the "cannot drift" promise.
2. Regroup the form; hand-write each step's formula strip. Faster, no engine change, but the
   strip can drift from the engine. Rejected by the owner's pick.
3. A new wizard page next to the old page. Safest for the old page, but two tools to keep in sync
   and harder to reuse for Combine districts. Rejected.

## The design (approach 1)

### Steps (the designer's proposal; the mockup showed five, the real form needs seven)

| # | Step | Boxes (ids) | Formula nodes shown |
|---|------|-------------|---------------------|
| 1 | Start (a choice) | `parameter-mode`, `load-entity`, `load-year` | none; picks the year and how to fill the boxes |
| 2 | Students | `prek-1…g912-2`, `state-placed` | each grade group's two-year average, then long-term membership (the sum) |
| 3 | Counting some students extra | `econ`, `el`, `econ-prior`, `el-prior` (adjusted year only) | grade weights (law chips), poverty and English-learner products |
| 4 | Sparse areas and small schools | `density`, `small-school-name`, `small-school-enrollment`, `prior-year-membership` (floor years only) | sparsity weight, small-school weight, weighted membership before and after the floor |
| 5 | Spending and your town | `spending`, `cla`, `cla-town` | per pupil spending; appraisal ratio over the statewide adjustment |
| 6 | The State's figure and adjustments | `statewide-avg`, `capital-reserve`, `bond-exclusion`, `act84-decrease` | excess spending threshold, excess spending, the spending adjustment (spending relative to the yield, with its floor), the equalized rate, and the Act 84 chain (phased decrease, subtraction, floor) |
| 7 | Result | none | headline: the billed-rate formula (equalized rate ÷ the statewide adjustment), tagged `result`; then the existing result summary, blockers, full "Show the work", share link |

`state-placed` moves into step 2 because the engine adds it into the long-term membership sum
(`n26` in the probe tree) with the four grade groups. Laws and sources, "What we assumed", and
"What this tool will not do" stay on the page below the wizard.

Step 1 is the "choices" step. Proposal: three cards (load a district / use the example numbers /
type my own) plus the year. "Use the example" sets the existing example mode. Every other step has
its choices as the boxes themselves, plus optional-group toggles where the field is optional.

### Step tags in the engine

Add an optional stable `step` key to `CalcNode`, set by the node constructors where the nodes are
made (`membership.ts`, `tax.ts`, …). Requirements:

- Tags do not change any value, id, label, explanation, or status. All existing engine tests and
  goldens (`goldens.test.ts`, `engine.test.ts`, …) pass unchanged.
- Every node that is not purely a carried input belongs to exactly one step. A node used in a later
  step shows there as a carried chip that links back.
- A test fails if a node has no tag, or a tag names no step.

How to pass the tag (an option on each constructor, a wrapper, or a post-pass keyed on something
stable) is the builder's choice, as long as it meets the list above.

### The formula renderer

A pure function: `CalcNode[]` (the tagged nodes of one step) → a formula model (rows of terms and
operators), then a thin DOM layer. Rules:

- `sum` → a + b, `difference` → a − b, `product` → a × b, `quotient` → a ÷ b, `mean` → "average of
  a and b", `max` → "the larger of a and b". Terms are the node's `inputs`, in order.
- Term kinds: **input** (the reader's number; clicking the box in the form lights the term and
  the other way round), **law** (a dashed chip for a `parameter`, carrying its citation; shows the
  "not verified" tag when the parameter is unverified), **carried** (a number from an earlier
  step, with the step name; click to jump back), **result** (the node's own value).
- Numbers use the existing `formatValue`.
- Blocked, missing, unverified, contingent, and estimated states show as they do in "Show the
  work", with the blocker's plain reason, never a made-up number. A range shows as a range.
- A node whose op is not yet handled renders as a labeled value with a note, never as a wrong
  formula.
- The formula stays in place while values change, so the reader sees the same layout with new
  numbers. This follows the lemmareel guide the owner shared: one relationship per step, keep the
  equation visible, label values, hold each state long enough to read.

### The wizard shell (reusable)

A component plus a small script, with no knowledge of the what-if tool:

- A list of steps, each with an id, title, a one-line plain question, and a panel element.
- A step bar (shows done / current / ahead), Back and Next. Next is never blocked by a blank box.
  Step bar clicks go back to steps already visited.
- **Motion.** Forward: the leaving panel gets `fadeOutLeftBig`, the arriving panel gets
  `fadeInRightBig`. Back: the mirror images. Duration `1s` (the owner's pick), set through one CSS
  variable. The wizard box clips overflow. Under `prefers-reduced-motion: reduce`, swap panels with a
  short crossfade (about 150 ms). `global.css` has no fade to copy: its only reduced-motion block
  (near line 1254) just turns off the FAQ arrow transition.
- **Height.** The wizard fills the space from its top edge to the bottom of the screen, using
  `100dvh` so a phone's browser bars and keyboard are handled, with a minimum height so it never
  collapses. The step bar and Back/Next stay in view; the step's own area scrolls when it is
  taller than the space.
- **Narrow screens.** The math drops under the boxes below about 760px (the mockup does this).
- **Accessibility.** The off-screen panels are `inert`; after a slide, focus moves to the new
  step's heading; a polite live region says "Step 3 of 7: …"; the animation end is detected with
  `animationend` plus a timeout fallback (the mockup's timer-only cleanup stalled in a hidden tab).
  A click during a slide finishes the current slide first.
- **Share link.** The existing link keeps working. A link with a saved scenario opens at the
  Result step; Back edits. (Designer's call.)

### Visual language

The plain, calm look of the current site. Math box: light blue panel; term "lights up" on box
focus; dashed chips for numbers from the law; green for results. These match the mockup and can be
tuned during the build.

### Formula renderer: nodes that are not plain arithmetic

(From the builder check; each point verified in the repo.) The rule "terms are the node's inputs"
is wrong for several nodes, so the renderer needs a display hint carried by the same tagging path:

- Excess spending is a `difference` clamped at 0 (`tax.ts`, `Math.max(0, a - b)`). Hint:
  `clamped_at_0`. The formula reads "a − b, but never below 0".
- The Act 84 decrease is a `quotient` rounded to 3 decimal places. Hint: `rounded`.
- Each grade band is `sum(mean, ruleAsZero)`, and the final total can be
  `sum(computed, ruleAsZero)` when the floor is off (`membership.ts`). `ruleAsZero` is a
  `parameter` node worth 0 with no inputs. Hint: `rule_check`. The renderer shows it as a small
  badge ("rule checked, adds nothing"), not as an addend.
- `passthrough` and `screen` nodes (suspended excess spending, small-school screens) render as a
  labeled value with their explanation, not as a formula.
- A test must show that every rendered formula either reproduces `node.value` from its terms or
  carries a hint that explains the difference.

### Linking terms to boxes, labels, and blockers

- A second optional tag, a **slot** name (for example `students.k5.later_year`), says which form
  box feeds an input node. The site holds the map slot → box id. Node ids and labels are not used
  for this. Some boxes feed several nodes (`enteredHeadcountBothYears` repeats the eight grade
  boxes; in adjusted mode `econ` and `econ-prior` reach the weight through demographic-count
  nodes), so one box can light several terms.
- A blank box that the engine turns into a 0 input (for example a blank capital reserve, which
  `tax.ts` makes an input worth 0) shows as "none entered (counted as 0)", not as a typed 0.
- Engine labels are full sentences and stay as they are. A short chip name comes from a `short`
  name held on the site side, keyed by tag, in plain words per AGENT.md.
- A blocker that names an input gets a "Go to step N" link, using the slot map.
- (Found in mockup 2.) A blank first box blocks every downstream row, and each row then shows the
  engine's first blocker plus "and 13 more". That is noise on a step. Each step shows only the
  blockers that trace to boxes on this step or an earlier one it carries from, and the full list
  stays on the Result step. The engine's wording ("was not published in the source document") is
  wrong for a box the reader left empty; the wizard says "Education spending is blank" in plain
  words, from the slot map, not from the engine text.

### The rest of the page's parts

- Notices (`example-warning`, `adjusted-notice`, `blocked-bands`) are pinned above the step bar so
  they show on every step.
- `#student-summary` and the two year-total lines stay with the students steps (2 to 4; the
  builder places them where they read best). Its four nodes (`gradeWeightTotal`,
  `demographicWeightTotal`, `allWeightsTotal`, `enteredHeadcountBothYears`) are not under the
  billed-rate tree, so they are tagged explicitly and the tag test walks them too.
- The tag test runs over a matrix of tree shapes, not one tree: the example set and each real
  year file; floor on and off; adjusted two-year counts; sparsity by band; small school present
  and absent; Act 84 present and absent; suspended excess spending; capital reserve and bond
  adjustments. The tags are optional on the engine side, so trees built by `combine.ts`,
  `small-sparse.ts` and `scenario.ts` stay valid untagged.
- The step bar's "done" means "visited", with a small "has blanks" marker. It never blocks.
- Browser Back leaves the page, as it does today. The step is kept in the URL hash (`#step-3`)
  with `history.replaceState`, so a step can be linked and a reload returns to it. No history
  entries are added and values are not kept.
- A link opens at the Result step only when it carries at least one scenario field besides
  `mode=`; all steps then count as visited. Links with other params (such as `?su=`) open at
  step 1, as they do today.
- The `model_result_viewed` analytics event keeps its trigger (first non-null billed rate). In the
  wizard that can happen at step 6, before the Result step shows. No new events. The change in
  meaning is noted in the PR.
- Step 1's cards only choose which existing controls to show. The three controls (`parameter-mode`,
  `load-entity`, `load-year`) and their current coupling stay as they are. "FY2026 adjusted" stays
  an option in the year list and changes the fields in steps 3 and 4.

## Success tests (the designer's proposal)

1. For the example inputs, every step's formula shows the same numbers as the matching nodes in
   "Show the work", and the final rate equals today's `/model/` for the same inputs.
2. A reader who changes one box sees every downstream formula change at once, in the same layout.
3. Click-through on desktop and a narrow phone width: no sideways scrollbar during any slide, the
   step bar and Back/Next stay visible, nothing is clipped.
4. Keyboard only: reach the end, go back, and the focus and announcements make sense.
5. With "reduce motion" on, no sliding.
6. All existing tests pass unchanged, plus the new ones below.

## Tests and checks the builder runs

- New pure-logic tests: formula model for every op over the example tree (golden), including
  blocked, unverified, estimated and repeated nodes; every tagged node maps to exactly one step;
  every form input id maps to exactly one step; shown number equals `node.value`.
- Repo checks (from `AGENT.md` and notes): root `npm run typecheck`, `npx vitest run`,
  `cd site && npm run build && npm run check`; `npm run build:data` if generated data is touched;
  `npm run check:seo` in `site/`.
- A real-browser walk-through (the DOM has no automated tests): forward, back, jump, narrow width,
  reduce motion, hidden tab mid-slide.

## Owner decision on the start choices

**Decided by the owner (2026-12-16):** "Use the example" = example mode with the made-up counts
(today's page opens with grade counts 10/100/50/50 and 20/200/100/100 and spending $3,370,000).
"Type my own" = clear the made-up counts, so each formula shows "—" with a plain reason until the
reader types. "Load a district" fills from the district. Mockup 2 shows the first two.

## Calls I made (the owner can overrule any of these)

- Seven steps, not five (the real form has more fields). The step list above is mine.
- `state-placed` goes in step 2; `prior-year-membership` goes in step 4.
- Step 1 cards: load a district / use the example / type my own.
- Write our own four keyframes, not the Animate.css package. The Hippocratic License 2.1 adds
  conditions beyond MIT, and the effect is two properties (opacity and a ±2000px slide).
  Credit Animate.css in a code comment as the design source. If the owner prefers the real
  package, it is `npm install animate.css` and the license text must ship with it.
- 2000px slide distance, to match `…Big`. The wizard box clips it.
- Step-bar clicks go back only. Next is never blocked.
- A shared link opens at the Result step when it carries scenario fields (exact rule above).
- The wizard shell is generic so Combine districts can reuse it; no combiner changes now.
- No automated DOM tests added (the repo has no DOM test environment); logic goes in pure modules.
- The builder-check settlements above (step ownership of the rate nodes, display hints, slot tag,
  short chip names, notices pinned, "done" means visited, hash for the step, when a link opens at
  Result, analytics unchanged, 150 ms reduced-motion crossfade, step 1 keeps the existing controls).

## What's left to the builder

Which node-tagging mechanism; the exact formula DOM and CSS; the height math and the CSS for the
step bar; copy for step titles and questions (5th-grade level); where the shell lives
(`site/src/components/` and `site/src/scripts/`); the order of work and commit sizes.
