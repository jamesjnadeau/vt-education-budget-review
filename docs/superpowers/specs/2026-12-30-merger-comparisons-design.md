# Merger Comparisons page: design

Status: **draft, waiting for the owner's approval.** Nothing is built. Base: `origin/main` at `e295e85` (#217).
Page: `/model/merger-comparisons/`. Size: a project, one PR.

## Intent and why

A merger committee, or a resident of one of its towns, wants to see what a merger could do to each town's school tax rate, at two sizes: every district in their supervisory union (SU) becoming one district, or the whole Act 170 study group becoming one district. Today `/combiner/` shows one merger at a time, over nine steps.

It answers part of the State contract's calculator item (due 2027-01-15): comparing alternative mergers. See "What this leaves open".

## Decisions the owner made (2026-12-30)

1. A new page in the Modeling area called "Merger Comparisons".
2. It models the SU and the whole group, side by side, and their effect on taxes.
3. **No district-alone column.**
4. It uses the latest fully confirmed data we have, and fills in everything it can. Readers only adjust missing data and the spending multiplier.
5. One page with a group picker (approach 1 below).

## Goals

- Pick a group and see, for every town in it, the rate if its SU merged and the rate if the whole group merged, under today's rules and under the new formula, with no typing.
- Changing a multiplier or an assumption updates the table at once.
- Every number equals what `/combiner/` gives for the same districts, multiplier and boxes.
- Every prefilled figure can be seen on the page with its source.
- A link reopens the same view.

## Non-goals

- District-alone rates, or a "rate today" column. The page links to `/combiner/`, which has rates today.
- Groups the reader makes up, or taking districts in and out. That is `/combiner/`.
- Engine, parameter or data changes. The AIR formula, projected students, income-based rates, CSV and Excel.

## Anti-goals (a failure even if it works)

- Reading as a verdict. No savings, best, score or rank words (README rule 3). Up and down look the same.
- A second copy of the merger math that can drift from `/combiner/`.
- Hiding that the FY2026 counts include the State's mistake.

## What the design rests on

Measured on `e295e85` by running the engine over all 18 groups. The throwaway probes become tests (see "How we know it is right").

| Fact | Figure |
|---|---|
| Groups / town rows across them | 18 / 248 |
| Group members that can't be used | 1: Somerset (Group 3), which has no district budget |
| Town rows with a rate in both columns | 243 |
| Blank for the group only | Windham (Groups 3 and 5) and Stannard (Groups 11 and 15): another district outside the group also taxes the town |
| Blank for both | Underhill Town (Group 13): no common level of appraisal on file |
| Groups that split at least one SU | 10: Groups 2, 3, 4, 5, 7, 10, 11, 13, 15, 20 |
| Groups whose every SU is one district | 3: Groups 1, 14, 18. Group 14 is a single district |
| 2034 new-formula rate the same in both columns | 149 of the 243 rows, at multiplier 1 |
| Slowest group, both merges, all years | about 0.09 seconds in Node |

**Why so many 2034 rates match.** The formula payment is a base amount times weighted students, so merged payments equal the members' payments added up. In 2034 all 17 groups with two or more districts matched. A rate moves only through spending above the payment, or its limit. The page says this in plain words.

**Which data year.** FY2026. It is the only year with signed parameters, AOE's spending and AOE's weighted counts for every listed district. The FY2027 parameters are signed, but our AOE spending file stops at FY2026. AOE has said its FY2026 counts carry its averaging mistake. The page reads the year from `combiner.json`, so corrected counts arrive through the data build with no page change.

## Approaches considered

1. **One page with a group picker. (picked by the owner)** Calculates in the browser with `/combiner/`'s engine code. Cost: a new, small page script.
2. **A page per group,** beside its compare page. Own address, and numbers without scripts. Rejected: 18 pages to keep in step, harder to find.
3. **A wizard like `/combiner/`.** Rejected: with nearly everything filled in, most steps would be empty.

## The design

### Layout

```
Merger Comparisons
What this shows, in two sentences.            [FY2026 counts note + link to /ltwadm-error/]

Group  [ Group 2 v ]
Spending multiplier    SU [1]    Whole group [1]

If each SU merged:   Rutland Northeast: Barstow, Otter Valley ...   (districts outside the group are marked)
If the group merged: the 8 districts

                     TODAY'S RULES                 NEW FORMULA, year [2034 v]
Town               SU      Group   Difference     SU      Group   Difference
-- Rutland Northeast --
Chittenden        $1.71    $1.39   $0.32 less    $x.xx    $x.xx   ...

New formula assumptions   State rate [1.00]   Yield [8,596]
> Why many new-formula rates are the same
> What we filled in, and where it came from
> What this leaves out
[Copy link]  [Print]    See rates today: Combine districts ->
```

Rows are grouped by SU. The difference is the group rate less the SU rate, in words ("$0.32 less", "no change"). On a phone the two rule sets stack; the table never scrolls the page sideways.

### Behaviour

- **Group.** All 18, in number order. With no group in the link, the page asks for one and shows no table.
- **SU column.** Merge every usable district in the SU, **including districts outside the group**, because that is what an SU merger is. Name the outside districts. List only the group's towns.
- **SU with one district.** Nothing merges, so the figure is that district as it is. Label it "already one district". This is the one place a district's own figure shows.
- **Group 14.** Say it is one district and there is nothing to compare. No table.
- **Multipliers.** Two, both starting at 1: one for every SU in the group, one for the whole group. They must be above 0. On a one-district SU the multiplier is not applied, because nothing merged.
- **New formula year.** 2030 to 2034, starting at 2034, when the new formula stands alone.
- **State rate and yield.** Start where `/model/` starts them: the year's base homestead rate ($1.00) and property yield ($8,596). Both are labelled as what-ifs.
- **Filled in, shown but not editable:** student counts and weights, spending (FY2026 and FY2025), population density, the Act 84 cut (the largest among the members), the statewide average, each town's common level of appraisal.
- **Missing data.** Today no box is needed: the only blanks are the five rows above, and a typed number would not fix the four caused by a second district. Those cells show a dash and the reason. **Underhill Town gets one box** for its common level of appraisal, shown only when a listed town lacks one.
- **Not law yet.** The new-formula side carries the foundation card's "not law yet" note, and its direction notes for 2031 to 2033.
- **Link.** Carries group, both multipliers, year, rate, yield and any typed appraisal. Bad values fall back to the start value, with a note.

### How it is built

- **One pure module** takes the data, a group number and the boxes, and returns the rows. For each merger it calls the code `/combiner/` uses: `toMember`, `stateDensity`, `pooledAct84Start`, `runCombiner`, `combinerFy2025`, `foundationForTowns` and `foundationTownRows`.
- `planCombiner` refuses fewer than two districts, so one-district SUs need a path that skips that check. `runCombiner` itself accepts one member.
- **A thin page script** draws the table and reads the boxes. A new `.astro` page passes the same generated data `/combiner/` does.
- Also touched: the Modeling menu (after "Combine districts"), a link on each group page (`?group=N`), `suggest-edit.ts`, the accessibility page list, and `docs/analytics.md` with a new page id `merger_comparisons`. Reuse the existing link-shared and print events. No numbers or typed text in events.

## Constraints

- Public words at about a 5th-grade level (AGENT.md). Gloss *supervisory union* and *common level of appraisal* on first use. The label is "Spending multiplier", never savings.
- `/combiner/`, `/model/` and `/model/foundation/` keep every number and all their text; only the shared menu changes.
- FY2026 parameters and the foundation set are signed. An unsigned value shows a dash, as elsewhere.

## How we know it is right

1. For all 18 groups, both columns equal `runCombiner` and the foundation card run directly on the same districts, at multipliers 1 and 0.95.
2. The blank rows are exactly the five above, each with its reason.
3. In 2034, merged payments equal the members' payments added up, within a dollar.
4. The page's words use none of the banned words.
5. In a real browser, at desktop and 390 px: Groups 2, 3, 13, 14 and 18, a changed multiplier, a copied link. The accessibility check covers the page.

## What this leaves open

The State contract also asks to compare "existing district configurations" with a merger. With no district-alone or rate-today column, this page does not do that under either rule set. `/combiner/` does it for today's rules only. The gap document (PR #148, item 1) should stay open for that part.

## Left to the builder

Module and file names, exact wording within the rules, styling, how the SU member lists fold on a phone.

## My calls, for the owner to check

1. An SU merger includes the SU's districts outside the group.
2. Two multipliers, and one-district SUs ignore theirs.
3. The new-formula year starts at 2034, and the state rate and yield start where `/model/` starts them.
4. One extra box, for a town with no common level of appraisal (Underhill Town).
5. Copy link and print now. CSV and Excel later.
