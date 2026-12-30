# Merger Comparisons page: design

Status: **approved by the owner, 2026-12-30. Built on branch `feat/merger-comparisons`; not pushed.** Plan: `docs/superpowers/plans/2026-12-30-merger-comparisons.md`. Base: `origin/main` at `e295e85` (#217).
Page: `/model/merger-comparisons/`. Size: a project, one PR, plus a small data PR first (decision 6).
A builder check on 2026-12-30 re-derived the facts table with its own code; its corrections are in.

## Intent and why

A merger committee, or a resident of one of its towns, wants to see what a merger could do to each town's school tax rate, at two sizes: every district in their supervisory union (SU) becoming one district, or the whole Act 170 study group becoming one district. Today `/combiner/` shows one merger at a time, over nine steps.

It answers part of the State contract's calculator item (due 2027-01-15): comparing alternative mergers. See "What this leaves open".

## Decisions the owner made (2026-12-30)

1. A new page in the Modeling area called "Merger Comparisons".
2. It models the SU and the whole group, side by side, and their effect on taxes.
3. **No district-alone column.** (A "Rate today" column was first ruled out too, then added by the owner after the page was built, 2026-12-30.)
4. It uses the latest fully confirmed data we have, and fills in everything it can. Readers only adjust missing data and the spending multiplier.
5. One page with a group picker (approach 1 below).
6. **Fix Underhill Town's common level of appraisal in the data first,** in its own small PR. The page then needs no missing-data box.
7. **The yield starts at $8,596** (the FY2026 figure), and readers can edit it. The same goes for the State rate, which starts at $1.00.

## Goals

- Pick a group and see, for every town in it, the rate if its SU merged and the rate if the whole group merged, under today's rules and under the new formula, with no typing.
- Changing a multiplier or an assumption updates the table at once.
- Every number equals `runCombiner` plus `foundationForTowns` on the same members and boxes. (`/combiner/` itself refuses a single district, so it can't be the yardstick for one-district SUs.)
- Every prefilled figure can be seen on the page with its source.
- A link reopens the same view.

## Non-goals

- District-alone rates, or a "rate today" column. The page links to `/combiner/`, which has rates today.
- Groups the reader makes up, or taking districts in and out. That is `/combiner/`.
- Engine or parameter changes. Data changes other than the Underhill Town join (decision 6). The AIR formula, projected students, income-based rates, CSV and Excel.

## Anti-goals (a failure even if it works)

- Reading as a verdict. No savings, best, score or rank words (README rule 3). Up and down look the same.
- A second copy of the merger math that can drift from `/combiner/`.
- Hiding that the FY2026 counts include the State's mistake.

## What the design rests on

Measured on `e295e85`, before the Underhill Town fix, by running the engine over all 18 groups. With the fix (tried on a scratch copy), 244 rows have both rates, four are blank and 150 of the 244 match in 2034. The throwaway probes become tests (see "How we know it is right").

| Fact | Figure |
|---|---|
| Groups / town rows across them | 18 / 248 |
| Group members that can't be used | 1: Somerset (Group 3), which has no district budget |
| Town rows with a rate in both columns | 243 |
| Blank for the group only | Windham (Groups 3 and 5) and Stannard (Groups 11 and 15): another district outside the group also taxes the town |
| Blank for both | Underhill Town (Group 13): its common level of appraisal (0.8416) is in the Tax table under "Underhill", but `tools/src/combiner-data.ts` leaves that row unmatched on purpose. The same file already uses the row for the town's published rate, because Underhill ID closed in 2015. With 0.8416 the engine gives 1.3130, the published rate |
| Groups that split at least one SU | 10: Groups 2, 3, 4, 5, 7, 10, 11, 13, 15, 20 |
| Groups whose every SU is one district | 3: Groups 1, 14, 18. Group 14 is a single district |
| 2034 new-formula rate the same in both columns | 149 of the 243 rows, at multiplier 1 |
| Slowest group, both merges, all years | about 0.09 seconds in Node |

**Why so many 2034 rates match.** The formula payment is a base amount times weighted students, so merged payments equal the members' payments added up. In 2034 all 17 groups with two or more districts matched. A rate moves only through spending above the payment, or its limit. The page says this in plain words.

**Which groups.** The picker uses the 18 merger committees in `combiner.json`. The site has 20 group pages; 6 and 16 are not committees and have no entry.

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
Chittenden       $1.7139  $1.3888  $0.3251 less  $x.xxxx  $x.xxxx  ...

New formula assumptions   State rate [1.00]   Yield [8,596]
> Why many new-formula rates are the same
> What we filled in, and where it came from
> What this leaves out
[Copy link]  [Print]    See rates today: Combine districts ->
```

Rows are grouped by SU. The difference is the group rate less the SU rate, worked out before rounding, in words ("$0.3251 less", "no change"). Rates show 4 decimals, as elsewhere on the site. On a phone the two rule sets stack; the table never scrolls the page sideways.

### Behaviour

- **Group.** All 18, in number order. With no group in the link, the page asks for one and shows no table.
- **SU column.** Merge every usable district in the SU, **including districts outside the group**, because that is what an SU merger is. Name the outside districts, and say that the SU multiplier changes their spending too. List only the group's towns.
- **SU with one district.** Nothing merges, so the figure is that district as it is. Label it "already one district". This is the one place a district's own figure shows.
- **Group 14.** Say it is one district and there is nothing to compare. No table.
- **Multipliers.** Two, both starting at 1: one for every SU in the group, one for the whole group. They must be above 0. A one-district SU always runs at 1, because nothing merged. Its figure comes from the one-member run for both rule sets; that is within 0.00014 of the district's own rate today for all 25 such SUs.
- **New formula year.** 2030 to 2034, starting at 2034, when the new formula stands alone.
- **State rate and yield.** Start at the data year's own figures: FY2026 base homestead rate ($1.00) and property yield ($8,596). Both boxes can be edited, and both are labelled as what-ifs.
- **Filled in, shown but not editable:** student counts and weights, spending (FY2026 and FY2025), population density, the Act 84 cut (the largest among the members), the statewide average, each town's common level of appraisal.
- **Missing data.** With the Underhill Town join fixed, no figure is missing and there is no missing-data box. The four Windham and Stannard cells stay blank, with the reason: a second district outside the group also taxes the town. If a later data build leaves a town without a common level of appraisal, its cells show a dash and the reason.
- **Not law yet.** The new-formula side carries the foundation card's "not law yet" note, and for 2031 to 2033 one new line saying the rates leave out a floor in the law that could change them. The card's own 2031 to 2033 notes are about the payment, not the rate, so they are not reused.
- **Link.** Carries group, both multipliers, year, rate and yield. Bad values fall back to the start value, with a note.

### How it is built

- **One pure module** takes the data, a group number and the boxes, and returns the rows. For each merger it calls the code `/combiner/` uses: `toMember`, `stateDensity`, `pooledAct84Start`, `runCombiner`, `combinerFy2025` and `foundationForTowns`. It reads the new-formula rate from each town's `foundation.years[y].billedRate` and works out group less SU itself. `foundationTownRows` is not used: it returns text, and its difference is new formula against today's rules inside one merger.
- `planCombiner` refuses fewer than two districts, so one-district SUs need a path that skips that check. `runCombiner` itself accepts one member.
- **A thin page script** draws the table and reads the boxes. A new `.astro` page passes the same generated data `/combiner/` does.
- Also touched: the Modeling menu (after "Combine districts"), a link on the 18 committee group pages (`?group=N`; not on 6 and 16), `suggest-edit.ts`, the accessibility page list, and `docs/analytics.md` with a new page id `merger_comparisons`. Reuse `scenario_link_shared`, and `results_exported` with format `print`, whose description now covers only report pages and needs widening. No survey or field events. No numbers or typed text in events.

## Constraints

- Public words at about a 5th-grade level (AGENT.md). Gloss *supervisory union* and *common level of appraisal* on first use. The label is "Spending multiplier", the owner's words, never savings. `/combiner/` calls it "spending factor"; the page says once that they are the same thing.
- `/combiner/`, `/model/` and `/model/foundation/` keep every number and all their text; only the shared menu changes. The exception is Underhill Town: the data fix gives it a rate on `/combiner/` and a common level of appraisal in `/model/`'s and `/model/foundation/`'s town pickers.
- FY2026 parameters and the foundation set are signed. An unsigned value shows a dash, as elsewhere.

## How we know it is right

1. For all 18 groups, both columns equal `runCombiner` and the foundation card run directly on the same districts, at multipliers 1 and 0.95.
2. The blank rows are exactly the known ones, each with its reason: Windham in Groups 3 and 5, Stannard in Groups 11 and 15.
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
3. The new-formula year starts at 2034.
4. Rates show 4 decimals.
5. For 2031 to 2033, one line says a floor in the law is left out and could change the rates, with no direction.
6. Copy link and print now. CSV and Excel later.
