# Combiner: run on the lowest possible student counts — design

Date: 2026-12-18. Status: **draft, not yet approved.** Written at the owner's request after the question
"we use lower estimates elsewhere, why can't the combiner?" The decisions in "Open decisions" carry
my proposed defaults; none is the owner's yet.

## Intent

The combiner leaves out any district for which the State hides a student count. The State hides a
town's count when it covers 10 or fewer students, so a district made of several towns usually has
at least one hidden count. As of `origin/main` (`9631bf4`) that leaves out 78 of 131 districts, and
four of the 18 study groups (1, 12, 13, 14) cannot run at all.

`/model/` and the combiner's own poverty and English-learner boxes already handle the same
problem a different way: they add up the town counts the State *did* publish, call the total a
**lower limit** (the real count is at least that much), and carry that label through to the
answer. This design lets the combiner do the same for the grade-band student counts, behind a
switch that is **off by default**.

## Goals

1. A switch, off by default, that makes districts with hidden student counts usable, by filling each
   hidden grade-band count with its published lower limit.
2. Every number built on a lower limit says so: on the picker, on Result, in the assumptions list,
   in the formula strips, in the share link and in step 9.
3. The page says which way the error runs and how much of the pool it touches.
4. With the switch off, every page, result and link behaves exactly as today.

## Non-goals

- No midpoint, no "likely" value, no upper-limit run. 8/20's rule stands: **no invented centre**
  (`2026-08-20-suppressed-value-representation-design.md`). A lower limit is a published bound
  used as a bound.
- No narrowing of a limit with totals or constrained solving (same 8/20 rule).
- No lower limit for spending or for a district with no student count at all (33 districts; see
  Facts). They stay left out, with today's reasons.
- No change to how `/model/` works.
- Not shown in this build: "up to" limits. 40 of the 205 hidden counts have an upper bound; 165
  have none (counted by script), so a range would usually be open-ended.

## Anti-goals (a failure even if it works)

- A lower-limit rate that looks like a published one. No lower-limit figure appears without its label.
- Words that call the result a saving, good or bad (README rule 3). Up and down are said the same way.
- A switch that is on by default, or that is remembered between visits.
- A link that opens a different result than the one the sharer saw.
- Any change to a number with the switch off. The parity tests must pass untouched.

## Constraints

- README rule 1 lists four kinds of blank. A lower limit is none of them: the State **did** publish
  something, a privacy bound. It is its own label, as `lower_limit_input` already is in the engine.
- The engine already supports it: `AdmYear.estimates[band] = { how, lowerLimit: true }` becomes a
  `lower_limit_input` blocker on that input, status `estimated`, and it propagates up the tree
  (`node.ts:404`, `types.ts:149`). `/model/` shows it today (`model-tool.ts:338, 462`).
- `combiner.json` already carries each hidden band's `range.low` and `low_exclusive`, for all 45
  districts that need it (checked by script). No new data is needed.
- `combineMembership` (`membership.ts:616-648`) sums the members' bands into new objects and **drops
  `estimates`**. Without a change, a pooled result built on lower limits would be labelled `ok`.
  I confirmed this by running it (see Facts).
- Everything a page says must read at about a 5th-grade level (AGENT.md). Draft wording is below.

## Facts this design rests on

Computed on 2026-12-18 from `npm run build:data` at `origin/main` `9631bf4` (FY2026 page year;
the two latest years up to FY2026, as `combiner-data.ts` uses). Re-run before building.

**Districts (131).**

| State | Count | What it means |
|---|---|---|
| Can be combined today | 53 | every needed count is published |
| **Usable with lower limits** | **45** | at least one hidden count, and every hidden count has a published lower limit |
| Still not usable | 33 | 31 have no student count at all (9 of those also have no spending); 2 have hidden counts and no spending |

Of the 205 hidden counts (district, year and grade group) in those 45 districts, 165 have no upper limit
and 40 do.

**Study groups.** "Today" counts districts that can be combined now; "with lower limits" adds the 45.

| Group | Members | Today | With lower limits |
|---|---|---|---|
| 1 | 3 | 1 | 3 |
| 2 | 8 | 3 | 8 |
| 3 | 13 | 2 | 11 |
| 4 | 4 | 2 | 3 |
| 5 | 7 | 3 | 5 |
| 7 | 6 | 3 | 5 |
| 8 | 6 | 3 | 6 |
| 9 | 8 | 5 | 8 |
| 10 | 7 | 5 | 7 |
| 11 | 6 | 3 | 5 |
| 12 | 16 | 1 | 4 |
| 13 | 3 | 1 | 3 |
| 14 | 1 | 1 | 1 |
| 15 | 9 | 3 | 6 |
| 17 | 7 | 7 | 7 |
| 18 | 3 | 3 | 3 |
| 19 | 5 | 4 | 5 |
| 20 | 6 | 3 | 6 |

Groups that can run (two or more usable districts): 14 of 18 today, 17 of 18 with lower limits.
Only Group 14 (one member) cannot. Group 12 stays mostly out: 12 of its 16 members have no student count.

**What the engine does with a lower limit** (probe: `/workspace/scratch/combiner-lower-limit-probe.ts`,
FY2026 parameters, placeholder inputs: statewide average $19,500, density 60, pooled state-placed,
poverty and English-learner counts 0; it shows direction and size, not real rates):

| Group | Share of pooled students in a grade group with a hidden town count | Rate at the lower limit, first town, per $100 | Rate if those grade groups were 10% higher |
|---|---|---|---|
| 13 (3 members) | 12.7% | 1.6321 | 1.6124 (−0.0197) |
| 3 (11 of 13 usable) | 57.7% | 2.6116 | 2.4709 (−0.1407) |
| 17 (7 members, none hidden) | 0% | 2.4626 | unchanged |

- Higher counts lowered the rate in every run. More students means a lower spending per pupil.
- The pooled weighted membership and per-pupil nodes came back status `ok` even though every
  hidden count was a lower limit. That is the dropped-`estimates` gap above.
- No town in any of the three runs had a "rate today", because no member publishes its own poverty,
  English-learner or state-placed count. **The page only ever shows the pooled rate**, so the error
  question is "is the pooled rate too high", not "is the change right".
- The size depends on how much of the pool is hidden. A group where over half the counted students
  sit in hidden-count grade groups (Group 3) moves a lot for a small error. A group with a little
  (Group 13) moves little.

## Approaches considered

1. **A global switch, off by default (picked).** One choice on Start. It changes which districts can
   be picked, which groups can run, and what the run uses. Matches `/model/`, where the lower limit
   is an option the reader chooses.
2. **Per-district opt-in.** A tick on each hidden-count district. More control, much more UI, and it
   invites mixed runs that are hard to label. Rejected.
3. **Always on.** Rejected: it changes today's results and hides the choice. Anti-goal.
4. **Show a range (lower limit to "up to").** Rejected for now: 165 of 205 counts have no upper limit.

## The design

### Three kinds of district

A district is **ready** (all counts published), **lower-limit** (usable only when the switch is
on), or **blocked** (no count, or no spending). The build decides this once, so the page never
parses blocker sentences to decide it.

### Build (`tools/src/combiner-data.ts`)

Add one field to each district: `lower_limit_ok: boolean`. True when the district has blockers, every
blocker is a "withheld" band blocker, and every withheld band in the two-year window has a numeric
`range.low`. `blockers` is **unchanged**, so the switch-off behaviour cannot move. Today's
`admBlockers` builds sentences only; give it a structured return (kind, band, year) and derive both.

### Engine (`model/src`)

1. `combineMembership` carries estimates. For each pooled year and band, if any part has an
   estimate on that band, the pooled band gets one: `lowerLimit: true` when any part's is, and a
   `how` that says it adds up the members' counts and names how many are lower limits. With no
   estimates anywhere the output is identical (the parity tests prove it).
2. `runCombiner` adds, **additively**: a list `lowerLimits` (member, year, band, value), one
   assumption entry (`adm.lower_limits`, user-adjustable false) and one caveat. All three are derived
   from the members' estimates, so the engine has no new option. They appear only when a member
   carries a lower limit.
3. `withheldBands` reasons are unchanged: they fire only when a band is `null`, which a lower-limit
   member no longer has.

### Page logic (`site/src/scripts`)

A `CountMode` of `'published' | 'lower_limits'` is threaded through, defaulting to `'published'`, so
every existing call and test is unchanged.

- `readyPicks(slugs, data, mode)`: ready, plus lower-limit districts when the mode is on.
- `admYearsFor(d, fy, mode)`: a hidden band takes `range.low` and an `estimates` entry
  `{ how: 'the lowest the State's published town counts allow', lowerLimit: true }`.
- `blockedReason(d, mode)`: with the mode on, only the no-count and no-spending reasons remain.
- `groupRows`, `districtRows`, `checkSummary`, `canLeaveDistricts`, `togglePick`, `leftOutLine`
  (`combiner-result.ts:337`) and `planCombiner` take the mode. Group order and "N of M can run" use it.
- `CombinerShareState.lowerLimits?: boolean`, optional like `frate`, so an old link decodes as off.
- New pure function `lowerLimitShare(picks, data)`: of the students counted in the two-year window,
  the share that sit in a grade group with a hidden town count. This is the "how much" line.

### Page (`CombinerWizardPage.astro`, `combiner-tool.ts`)

- **Start:** the switch, above the group cards. Group cards re-sort and re-count live (a card's
  line becomes "3 of 3 can run, 2 with lowest counts").
- **Your districts:** lower-limit districts appear as pickable with a small tag when the mode is on.
  The "also show districts that can't be combined" switch then counts only the blocked ones (33),
  not 78. Its count is computed in the island, not baked in at build (`CombinerWizardPage.astro:57`
  prints it statically today).
- **Steps 2 to 9:** a one-line status when the mode is on, "Using the lowest possible student
  counts. Change this on step 1" with the step link the wizard already uses.
- **Check your group:** each lower-limit district gets a line naming its grade groups and years.
  The "What does that mean?" fold (`MEANING_TEXT`) says "When the State publishes them, these
  districts can join". With the mode on, it needs a second sentence.
- **Result:** a notice above the table, the share line, the per-rate `lower limit estimate` chip
  that `/model/` already draws, and the assumptions entry. Rates are **not** hidden.
- **Step 9 (new formula):** the same notice. `combiner-foundation.ts` builds its card through the
  pooled result's own context, so the engine change should carry the label into it; the builder
  confirms that in the browser rather than assuming it.
- **Share link:** `lower=1`. A flag, never a number. Off is absent.
- **Analytics:** one event, `lower_limits_toggled { checked }`, with `page: 'combiner'`, added to
  the allowed-event list in `site/src/lib/track.ts` (`track-guardrail.test.ts` fails on an unlisted event).

### Draft wording (builder checks it against AGENT.md)

- Switch: "Use the lowest student counts the State's numbers allow."
- Help: "The State hides a town's student count when it covers 10 students or fewer. It still
  publishes the other towns. We add up the counts that are published. The real count is at least
  that much, and may be more."
- Result notice: "These rates use the lowest possible student counts for 8 counts in 3 districts.
  The real counts are higher. More students means a lower rate. So the real rates are probably lower
  than these, if every other box is right."
- Share line: "About 58 of every 100 students counted here are in a grade group where the State hid a
  town's count."

"Probably lower" is a claim about direction. A test backs it (below). It is not a claim about size.

## Success tests (the designer's proposal)

1. **Parity:** `combine-parity.test.ts`, `goldens.test.ts` and every existing combiner test pass with
   no edits. A new test shows `readyPicks(x, data)` equals `readyPicks(x, data, 'published')`.
2. **Engine, carrying the label:** a pool whose member has a lower-limit band gives a pooled band
   input with a `lower_limit_input` blocker, and per-pupil and each town rate come back `estimated`.
   A pool without one is unchanged, node for node.
3. **Direction (property test):** for each of the 45 districts, pool it with a fixed ready partner
   at its lower limit and at the lower limit plus 10% on each hidden band. The pooled rate never
   goes up. This backs the word "lower" on the page. If it ever fails, the sentence changes.
4. **Build:** `lower_limit_ok` is true for the 45 and false for the 53 ready and the 33 blocked,
   on the real data. Fixtures cover a band with no `range.low` (not usable) and a district with a
   hidden band and no spending (not usable).
5. **Groups:** with the mode on, 17 of 18 groups can run; with it off, 14. Order follows the mode.
6. **Link:** `lower=1` round-trips; an old link decodes as off; a link with the switch on and a
   lower-limit district picked reopens with the same picks.
7. **Switch off, with picks:** turning it off puts lower-limit districts back on the left-out list
   with today's sentence, and keeps them picked.
8. **Browser:** drive Group 13 and Group 3 with the switch on and off. Read the notice, the chip,
   the share line, the link and step 9. Say which pages were not driven.

## What is left to the builder

Exact copy within the rules above and AGENT.md; whether the Start switch is also repeated on step 2;
CSS for the tag and notice (reuse the estimate-chip styles); glossary entries for "lower limit"
(`site/src/lib/glossary.ts` has none today); event placement.

## Open decisions (the owner's; my defaults)

1. **Default off, not remembered.** Default: yes, as above.
2. **A cutoff?** With 57.7% of Group 3's pool in hidden-count grade groups, the rate is far less
   certain than Group 13's at 12.7%. Default: **no cutoff**, because any number is arbitrary; the
   share line carries it. Alternative: refuse a rate above a share the owner names.
3. **The sentence "the real rates are probably lower".** Default: say it, backed by test 3. Alternative:
   say only "the real counts are higher".
4. **One switch for the whole page.** Default: yes. Per-district is approach 2.
5. **Spending.** Two districts have hidden counts and no spending; `/model/` offers an earlier-year
   spending lower limit (`adm-prefill.ts:203`). Default: out of scope here.
6. **Phasing.** Default: two PRs. First the engine and build data, invisible and proved by parity
   (tests 1 to 4). Then the page (tests 5 to 8).

## Sources read

`model/src/combine.ts`, `membership.ts`, `node.ts`, `types.ts`; `tools/src/combiner-data.ts`;
`site/src/scripts/combiner-view.ts`, `combiner-groups.ts`, `combiner-share.ts`, `combiner-result.ts`;
specs `2026-11-21-combiner-design`, `2026-11-22-combiner-estimates-design`,
`2026-12-17-combiner-wizard-design`, `2026-08-20-suppressed-value-representation-design`;
`README.md` rules 1 and 3; `docs/analytics.md`. No statute or State document was read for this
design, and none is needed: it uses figures the build already holds.
