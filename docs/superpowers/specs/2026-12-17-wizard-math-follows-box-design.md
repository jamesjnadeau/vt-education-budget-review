# Wizard math box follows the box you are in — design

Status: **drafted 2026-12-17, waiting for the owner's approval.** Nothing is built.
Pages: `/model/` and `/model/foundation/` (both run the wizard through `site/src/scripts/wizard/model-page.ts`).
Mockup the owner reacted to: `/workspace/scratch/wizard-math-align-mockups/align-v1.html` (three layouts A, B, C on the Students step with the example numbers; the owner picked **B**). The mockup hand-walks the Students rows; the build reads the engine's tree instead.
Size: a small change (one branch, one PR).

## Intent and the why

On each wizard step the boxes are on the left and "The math, with your numbers plugged in" is on the
right. The math box is `position: sticky; top: 0`, so it stays put while the boxes scroll past, and the
two columns drift apart. On the Students step the boxes are grouped by year while the math is grouped
by grade, so the reader cannot see which box feeds which row.

The owner wants the two columns to feel connected: the math box shows the math that uses the box the
reader is in, a line joins the box to those rows, and the rest of the math is one click away behind a
"Show me all the math steps" link.

## Goals

- Click or tab into a box, and the math box narrows to the rows that use that box.
- A line runs from the box to those rows, when that helps (see rules).
- A link, "Show me all the math steps", brings every row of the step back.
- No number loses its trace: every row stays reachable, and every chip keeps its click target.

## Non-goals

- No change to any engine value, parameter, weight, citation or row. Rates for the same inputs stay identical.
- No change to which rows belong to which step (`stepRows` still keeps rows tagged with the step).
- Not the "New formula" (compare) step. Its math is drawn by the foundation card (`renderFoundationCard`), not by `renderMath`. Left as is.
- No regrouping of the boxes (that was mockup A; the owner did not pick it).
- No change to the Start or Result steps beyond what shared code does by itself.

## Anti-goals (a failure even if it technically works)

- A math box that is empty, or shows a line to nothing.
- Rows hidden with no visible way to get them back.
- The panel jumping back to "everything" the moment focus leaves the box (clicking the link, or scrolling, would do it).
- A line that points at the wrong row after the page scrolls or the window is resized.
- New public words above a 5th-grade reading level (AGENT.md).

## Constraints

- Test environment is `environment: 'node'` (no DOM). Logic that needs tests lives in pure modules.
- `renderMath` already redraws the box on every result and keeps open "In legal words" sections and the lit chips. The new state must survive a redraw (every keystroke redraws).
- Public text is plain and short (AGENT.md). Run the humanizer pass on the new link text and note.
- `/model/` and `/model/foundation/` share `math-view.ts`; both get the change. Both are built from one step list (`page-steps.ts`).

## What I found (checked on `origin/main` cbbeb3b)

I walked the engine's calculation tree for the `example set`, `FY2027 file`, `FY2027 file, every box blank`
and `foundation card, filled` scenarios of `tree-matrix.ts`, and counted, per step, how many rows rest on
each of the step's boxes (through every node under the row, so a number carried within a step counts).
This is a walk of the tree as built, not a change-one-input-at-a-time test.

| Step | Result |
|---|---|
| Students (6 rows) | each year box feeds 3 rows (its grade average, Students counted, Students entered); State-placed feeds 1 |
| Weights (7 rows) | low-income and English learner boxes feed 1 row each; 5 rows use none of this step's boxes |
| Sparse area (4 rows) | example set: no row rests on a box of this step through the tree, but the density box picks the "extra for sparse areas" row's law number (`PICKED_BY` in `math-view.ts`), so it selects 1 of 4; blank-density scenario: density feeds 3 of 3 rows through the tree |
| Spending (2 rows) | each box feeds 1 row |
| State figure (6 or 10 rows) | the statewide average feeds 6 of 6 (FY2026) or 8 of 10 (FY2027); the Act 84 box feeds 4 of 10 |

Two facts shape the design:

1. **A blank box makes no node.** Capital reserve, bond exclusion and the small-school boxes feed no row while they are blank, so "the rows that use this box" can be empty.
2. **Some boxes feed almost every row.** Narrowing the State figure step by the statewide average hides nothing.

Why a row's own `terms` are not enough: "Students counted" shows the four averages as green carried
chips, not as the boxes under them. The builder must read the dependency from the node tree (as I did),
not from the chips.

## Approaches

The owner reacted to three mockups of the same Students step.

- **A. Each math row sits beside its boxes.** Regroup the boxes by grade, with math in the same band. Strongest fix for drift; it changes how the boxes are grouped (by year today), drops the one pinned panel, and does not suit steps where boxes and rows do not pair up (State figure).
- **B. Pinned math, a line from the box you are in.** *Picked by the owner.* Keeps today's layout; focusing a box narrows the rows and draws a line. Cost: nothing shows until a box is touched, and the line must be redrawn on scroll.
- **C. The math follows the scroll.** The group of boxes in view picks the rows. Rejected: the two year groups feed the same four rows, so the panel barely changes.

Owner decision on the open question: with no box touched, the math box shows **every row, as today**
(not just the final answer).

## The design

**Which rows.** Each `FormulaRow` gets a list of the form boxes its node rests on (all boxes, not only
this step's), read from the node tree in `stepRows`. A pure helper, `rowsUsing(rows, box)`, returns the
rows for one box.

**State** (per step, in `model-page.ts`; math-view stays a string builder):
- `selected`: the last box the reader focused on this step. It stays after focus leaves. It is cleared when the reader goes to another step.
- `showAll`: set by the link, cleared when the reader focuses a different box or leaves the step.

**What the box shows.**
- No box touched yet: every row, today's look, no link.
- A box is selected and some rows do not use it (and `showAll` is off): only the rows that use it, a line under the title "Math that uses “<box label>”", and the link "Show me all the math steps (N more)".
- `showAll` on: every row; rows that do not use the selected box are dimmed; the link reads "Show only the math for this box".
- The narrowing applies only when it hides at least one row **and** at least one row uses the box. Otherwise the panel shows everything and no line is drawn. This covers the blank-box case and the State figure case.

**The line.** An SVG laid over `.wizard-cols`, from the box to the top-left of each row that uses it, in the existing gold (`--gold-dark`). Drawn only when 1 to 4 rows use the box. Redrawn on focus, on page scroll (the math box is sticky, so it moves against the boxes as the page scrolls), on any scroll inside the wizard, and on resize. Hidden at `max-width: 760px`, where the columns stack and `.wizard-math` goes static. The narrowing, the "Math that uses" line and the gold edge on those rows stay on a phone. The line is `aria-hidden`; the same information is in the heading line.

**The link.** A real `<button>` styled as a link, so it works from the keyboard. Because clicking it moves focus off the box, `selected` must persist (above).

**Unchanged.** Chip click targets (box chips go to the box, carried chips go to their step, law chips open the row's law line), lit chips, open "In legal words" sections, the Needs lines.

## Calls I made (the owner can overrule)

- The line appears only when 1 to 4 rows use the box. More than that is clutter; State figure's main box has 6 or 8.
- A box that feeds no row leaves the panel as it is, with no note.
- `selected` is cleared on a step change, so a step opens showing everything.
- With "show all" on, rows that do not use the selected box are dimmed, not hidden.
- Link wording is the owner's: "Show me all the math steps". The counter "(N more)" and the "Show only the math for this box" return link are mine.

## Left to the builder

- Exact SVG overlay mechanics (where the layer sits in `.wizard-cols`, how scroll is read, throttled to a frame; the wizard box clips with `overflow: clip`, so check the line is not clipped at the panel edge).
- Whether the math panel needs any live-region wording; today it has none, and a change on every focus would be chatty.
- The density box: `PICKED_BY` in `math-view.ts` says the density box feeds no node of its own, yet the blank-density scenario shows rows resting on it. The rows a box selects are the rows its node tree rests on, plus the row `PICKED_BY` names. Pin which rows density selects in both scenarios.
- Tests: `rowsUsing` against the matrix scenarios above (Students, Weights, State figure, blank-density), `mathMarkup` for the three states, and a check that the narrowed rows plus the hidden count equal the step's rows. The line and scroll behaviour are checked by hand in the browser at 1100px and 390px.

## Checks to run before "done"

`cd site && npm run build && npm run check`, root `npm run typecheck`, `npx vitest run`.
