# /model/ gives the State's rate for a real district: design

**Date:** 2026-12-20. **Status:** approved by the owner 2026-12-20. **Base:** written on `origin/main` at `8787bef`; re-checked on `origin/main` at `435f53a`, which includes #172 and #171 (see "Corrections after #172 merged" at the end).
**Depends on:** PR #172 (`model/combiner-rate-today`), which adds the engine input this design extends. Merged; build on `main`.

**Background:** this is item 3 of the next-steps list in #148, and findings D1, D2 and D3 in the law and AOE audit (`docs/law-and-aoe-audit/README.md`, PR #171).

## Intent

When a reader loads a real district on `/model/` (Funding & Taxes) for FY2026 and changes nothing, the page should show the State's own weighted pupil count and the Tax Department's billed homestead rate, to four decimal places. After the State's own calculator ships (SOW phase 2, due 2027-01-15), people will put the two tools side by side. A district that is off by a cent, for reasons only we know, reads as "their tool is wrong". The page should still let the reader change any figure and see what moves.

Today it does not match, for three reasons:

| # | Cause | Where | Effect |
|---|---|---|---|
| D1 | The page divides spending by the pupil count it works out from its own boxes, not AOE's. The boxes are filled from AOE figures, but AOE's long-term counts, its rounding per town row and its density method differ from ours. | `site/src/scripts/model-compute.ts:179` (`perWeightedPupil(ctx, spending, membership.total)`) | Milton FY2026: 2,397.13 pupils against AOE's 2,417.47; billed 1.2573 against the published 1.2462 (audit TAX-14) |
| D2 | The Tax Department rounds CLA ÷ statewide adjustment to 4 places before dividing. The engine divides by the exact ratio. | `model/src/tax.ts` `billedHomesteadRateParts` | ±0.0001–0.0002 in about 40% of towns. The rounded ratio reproduces 260 of 260 towns in FY2026 and FY2027; the exact ratio reproduces 150 and 174 (audit TAX-1) |
| D3 | The engine's threshold is the signed statewide average × 1.18, unrounded. AOE publishes whole-dollar thresholds. | `model/src/tax.ts` `excessSpending` (`thresholdAmount`) | $15,926.46 and $16,470.44 against AOE's $15,926 and $16,470; moves Hartland FY2026 by 0.0001 (audit TAX-8) |

## Goals

1. **The State's figures by default.** With an FY2026 district loaded in plain FY2026 mode and nothing edited, `/model/`'s weighted pupil count equals AOE's published LTWADM. Its billed homestead rate equals the Tax table's to 4 places for a one-town district whose town only that district bills (45 in FY2026, on the builder check and, since 2026-12-21, on the page's data; owner's decision Q1). For the other districts it matches once the reader picks a town that only this district bills. Towns also billed by a union get their blended rate from `/combiner/`, not here.
   - **Measured by the builder check** (a throwaway probe on the 8787bef warehouse files): of the 62 one-town FY2026 districts, 17 towns are also billed by a union, which leaves 45 to test. With D1, D2 and D3 the billed rate matches in 34 of 45. Rounding the equalized rate to 4 places as well (§5b, owner's decision Q2) raises that to 39.
   - **Re-measured on the page's own data and engine (plan 2026-12-20):** `/model/` read `combiner.json`'s `towns[].districts`, the registry's membership, which lists Norwich as also billed by the Dresden interstate union, so the page's population was 44. Run through the real engine with the boxes a district load fills and compared with the Tax Department table: D1 alone matches 25 of 44, D1+D2+D3 32, and with §5b **37**.
   - **Norwich is a one-district town (owner's decision 2026-12-21).** Which districts bill a town is now read from the State's own books: AOE's FY2026 weighting file puts all 816.35 of Norwich's weighted pupils in `town/norwich` and has no Dresden row, so the State bills Norwich through one district (`combiner.json` `towns[].state_districts`). The population is **45**, and 37 of 45 match. Norwich misses: the page's 1.6120 against the Tax table's 1.4095 is all the excess spending charge (Norwich spends $2,368.97 per pupil over the line), and the State's published rate has none. Why is not established; the budgets on file do not support a bond exclusion (see `docs/follow-ups.md` for the questions to AOE and the Tax Department).
   - **The 8 left are causes outside the pupil count:**
     - bond exclusions we can't see: Hartford, Canaan (TAX-3);
     - Norwich: the State's rate carries no excess spending charge although spending is over the line; cause not established, an open question to AOE (not read as a bond exclusion);
     - Buels Gore, an unorganized gore with a rate fixed at 1.00 (TAX-13);
     - Burlington and South Burlington, whose district rate is 0.0001 off (TAX-7);
     - Ferdinand and Somerset show no rate: AOE lists $0 FY2026 spending for them, the page fills no spending, so the rate waits for that box (§3 already says so).
   - Modified unions (TAX-5) and the Mountain Views towns are blended towns, so they're outside the test.
2. **Every part of the count stays visible.** The step-by-step math still shows long-term membership, each weight, and the total. Parts taken from AOE are labelled as AOE's figure, with the source file.
3. **Editing a box changes only its own part.** If the reader types a figure, only the part of the count that figure feeds switches to the page's own arithmetic. The rest stays AOE's, so a reader can test one change at a time.
4. **FY2026 adjusted mode** uses AOE's parts for everything except poverty and English learners. Those are averaged over two years from the counts in the boxes, as today. The result is AOE's count with only the one-year error corrected (audit A1).
5. **Billed rates and thresholds round the way the State does:**
   - CLA ÷ SA to 4 places;
   - the excess-spending threshold to whole dollars.

   Both are labelled as State practice, not statute, everywhere the engine shows them. The golden fixtures then reproduce without the CLA ÷ SA exclusions at their existing 0.0001 tolerance (`goldens.test.ts:225`). At true 4-place agreement, 16 assertions would still fail, or 7 (all Addison Central FY2025) with the §5b rounding. Tightening the tolerance is not part of this work.

## Non-goals

- **Other years.** FY2025, FY2027 and FY2028 published parts are out of scope:
  - FY2025's warehouse file has no weighted amounts.
  - FY2027: `aoe-weighting/fy2027.yaml` has a five-part split per district (`two_year_adm`, `grade`, `poverty_plus_el`, `sparsity`, `small_school`), and `tax-rates/fy2027.yaml` is on file. But there is no AOE FY2027 spending file, so the spending box isn't filled from the State and there's no full chain to reproduce. FY2027 is a candidate for a follow-up once that file is on file.
  - FY2028 is preliminary, and its parameter file is a draft.

  These years keep today's behaviour, including the "AOE publishes … This page counts …" line.
- **The combiner.** It already takes AOE's parts through #172. Only D2 and D3 reach it here, because they live in the shared engine.
- **Fixing AOE's method.** Plain FY2026 mode will reproduce AOE's figures, errors included (one-year counts, water in density, unfinished-year small-school enrollment: audit A1–A3). Adjusted mode corrects A1 only, as today.
- **Other audit items:** the Act 84 merger decrease (C1), the nonhomestead function (C5), income-based rates, and FY2025's intermediate rounding (the Cornwall exclusion).

## Anti-goals

- **Mixed figures shown without saying so.** A result built partly from AOE's figures and partly from the reader's must not be presented as one undifferentiated number.
- **Calling a match "what the law says".** A match means "the same as the State's figures". The page must not suggest it means "what the law says", because the audit shows AOE's FY2026 count departs from the statute.
- **Rounding presented as a rule of law.** The State's rounding practice must not appear anywhere as a rule of law.
- **Rate changes outside the stated causes.** Nothing other than D2, D3 and the §5b equalized-rate rounding may move a computed rate for an unedited, non-district scenario such as the example card.

## Approaches considered (owner picked 1, 2026-12-20)

1. **AOE's published weighted amounts as engine inputs, part by part (chosen).** Reuse #172's `published_weights`, extended so each part can be published or computed on its own. It is exact and keeps the breakdown, and it shares the engine path with the combiner. It depends on #172.
2. **Swap only the divisor.** Divide by AOE's published total when nothing is edited. It is smaller, but the breakdown no longer adds up to the number used, and editing any box drops the match all at once.
3. **Keep our own count and improve its inputs.** It never matches exactly, because AOE rounds per town row and measures density with water included.

For D3 we considered a new "published threshold" input. Rounding the product to whole dollars reproduces both published thresholds ($15,926, $16,470) from the signed averages, needs no new input, and leaves every signed entry untouched, so rounding it is. Earlier in the conversation I proposed the new input; I changed the call after checking the figures.

## Design

### 1. Engine: published parts, each optional (`model/src/membership.ts`, on top of #172)

#172 adds `PublishedWeights` (grade 6-8, 9-12 and pre-K amounts, poverty, EL, sparsity, small school, and `ltwadm` for reference), taken all-or-nothing and only with `long_term` counts. Change it so:

- **Each part is optional.** Every part may be `null`, and a `null` part is computed from the counts, as when `published_weights` is absent. The combiner passes all parts, so its output does not change.
- **The parts that depend on long-term membership** are the three grade amounts and sparsity. They may be published only when `long_term` is set, because they are weight × long-term counts. The engine throws if they are published without `long_term`; that is a programming error, not a reader state.
- **The parts that don't** are poverty, EL and small school. They may be published with or without `long_term`.
- **Adjusted mode.** With per-year poverty and EL counts (adjusted mode), poverty and EL are computed (`demographicCounts`, two-year). The caller passes `null` for them in that mode, and the engine throws if it gets per-year counts together with a published poverty or EL amount. *(My call.)*
- **Small school** still follows the density ceiling. A published small-school amount is used only while density is not edited (see the table in §3), because #172's published path skips the ≤ 55 check (`membership.ts:594` on #172).
- **"Fully published"** means every part is non-null. #172's checks on the whole object (`membership.ts:437,440,867-872`; `combine.ts:303,621,657`) are retyped against that. The combiner always passes every part (#172's `districtPublishedWeights` turns a missing value into 0, and the parts add up exactly to LTWADM for all 122 districts), so its output doesn't change.
- **`ltwadm`** stays a reference value. The engine adds its own total and never substitutes the reference.

#172's tags carry over: `weights.grade.{prek,g68,g912}.published`, `weights.poverty.published`, `weights.english.published`, `sparse.weight.published` and `sparse.small_school.published`. So do its labels ("… as the Agency of Education published it") and its source string, `AOE_COUNT_SOURCE` = "AOE FY2026 weighting file".

### 2. Data: FY2026 published parts per district for the page

No new file. After #172, `site/src/generated/combiner.json` holds `adm_long_term` and `aoe_weights` for all 122 FY2026 districts (#172 `tools/src/combiner-data.ts`), and `/model/` already embeds it as `combinerData`. The page reads the long-term bands and published parts from there, so `/model/` and `/combiner/` use the same numbers. *(My call, from the builder check.)*

The 27 supervisory unions (`su/*`) that load in FY2026 are not in the weighting file. They keep today's behaviour.

### 3. The page (`site/src/scripts/model-compute.ts`, `model-tool.ts` and the wizard)

- **When it applies.** On a district load for FY2026, in plain or adjusted mode, with the district present in the data above, the page records "published parts available" for that district and year. These clear it:
  - changing the year;
  - loading another district;
  - a Start card, which calls `resetDistrict` (`model-tool.ts:1361`). The page has no Reset button.

  The example card and "Type my own" never use published parts.
- **Which box feeds which part.** `computeModel` builds the membership input from that state and from which boxes the reader has edited since the load:

  | Reader edits | Part that switches to the page's arithmetic |
  |---|---|
  | any grade-band box (either year), or State-placed | long-term membership (the boxes' two-year average), the three grade amounts, and sparsity |
  | density | sparsity **and small school**, because the small-school weight applies only at density ≤ 55 (`membership.ts:588-592`) *(my call)* |
  | poverty or English learner box | that part (in adjusted mode both are always computed) |
  | small-school name or enrollment | small school |
  | spending, CLA, statewide average, Act 84, capital reserve, bond exclusion | no part of the count (these are not membership inputs) |

- **What "edited" means.** A box is edited when its trimmed value differs from what the load filled in, so typing the same number back restores AOE's part.
  - **This needs new code.** Nothing on the page records loaded values today:
    - `userEditedAdm` (`model-tool.ts:1080-1084`) remembers keystrokes for good, and doesn't cover State-placed or the two small-school boxes;
    - the `origins` map keeps only where each value last came from;
    - `district-reset.ts` only clears boxes.
  - **Plan:** record a map of loaded values in `applyAdmPrefill` and `applyDistrictInputs`, through the existing `onFieldSet` and `markTyped` hooks. *(My call.)*
  - **Kept boxes count as edited.** A box the reader typed into keeps its value across loads (`model-tool.ts:1277`), and the load fills nothing into it.
  - **State-placed** is never filled by a load. While AOE's long-term counts are in use, blank and 0 both count as not edited.
- **Blank grade bands.** 69 of 122 districts load with at least one blank (AOE-withheld) band box. While AOE's long-term counts are in use, those blanks don't matter. Typing into any band box switches all long-term counts to the boxes, and the count then waits until every band box has a figure. The existing `blocked-bands` note says which boxes are still empty.
- **CLA still blocks the rate in 60 districts.** For these, CLA is a "choose your town" box (`district-inputs.ts:54`), so the billed rate stays blank until a town is picked, as today. Spending is blank for Ferdinand and Somerset.
- **Which counts the student step shows.** While AOE's long-term bands are in use, the student step shows them as the counts used, labelled as the State's figure, and the two-year boxes still show what was filled in. Typing in a band box switches to the boxes (row 1 of the table). This is my call; how the two sit on the step is left to the builder, within the wizard's existing layout.
- **Labelling.**
  - **In the math boxes,** published nodes use the existing `data` chip kind (`math-view.ts:22`), labelled "State's figure".
  - **The Result step** gets one plain line:
    - all parts published: "This uses the State's own weighted pupil count for FY2026, so it matches the State's rate."
    - some parts published: "This uses the State's own figures except for the ones you changed: …"
    - plain FY2026 also keeps a short note that the State's FY2026 count used one year of poverty and English-learner counts, linking `/ltwadm-error/`.

  All copy follows AGENT.md (5th-grade reading level).
- **The old comparison lines.**
  - Plain mode: "AOE publishes X. This page counts Y." is shown only when the count is not fully published (some part edited, or a year without published parts).
  - Adjusted mode: keep its existing line, "The State's figure was X, worked out with one year of counts." (`model-tool.ts:982-989`).
- **The test mirror.** `site/src/scripts/wizard/tree-matrix.ts` mirrors `computeModel`, and `model-compute.test.ts` checks that the two agree. Add the new option to both, plus one district scenario.
- **Shared links and the printable report** (owner's decision Q3): add the district to `SHARE_FIELDS` (`share-link.ts:39`), so a shared link re-applies the published parts and shows what the sharer saw. On open, the boxes in the link count as edited where they differ from what that district's load fills in. A link without a district, or with a year or district that has no published parts, behaves as today. The report page reads `exportState()`, which already carries `district`; it uses the same rule.

### 4. D2: CLA ÷ SA rounded to 4 places (`model/src/tax.ts`)

In `billedHomesteadRateParts`, round the divisor to 4 places. Note on the node that this is the Tax Department's practice: its rate tables print and divide by the ratio at 4 places. The CLA input itself stays unrounded.

FY2025's statewide adjustment is 1 (`fy2025.yaml:550-551`). The published CLAs have 4 places, so FY2025 results are unchanged; a 5-place CLA that a reader types would now be rounded.

### 5. D3: threshold rounded to whole dollars (`model/src/tax.ts`)

In `excessSpending`, round `thresholdAmount` to the nearest dollar, and note that AOE publishes the threshold in whole dollars. This applies to FY2025–FY2027 only (years before `ACT_169_FIRST_FISCAL_YEAR`). From FY2028 on (Act 169, excess spending base × percent) the threshold is **not rounded** (owner's decision, 2026-12-20): no FY2028 threshold is published, so there is no source for rounding it. The FY2028+ node is the plain product, with no rounding note and no `state_rounded_dollar` hint; the "rounds to a whole dollar" hint shows only where the rounding applies. The CLA ÷ SA and equalized-rate roundings (§4, §5b) are unchanged in every year.

### 5b. Equalized rate rounded to 4 places (owner's decision Q2)

In the billed-rate chain, round the equalized (district) homestead rate to 4 places before dividing by CLA ÷ SA. The Tax table divides its 4-place district rate. This is the same kind of State practice as D2, labelled the same way.

### 6. Tests and pinned results

- **Engine:**
  - per-part published input (each part alone, the dependency rule, the two throws);
  - the D2 and D3 rounding, with a fraction below .5 so round-to-nearest is actually exercised;
  - the combiner's output unchanged with all parts given.
- **Page:** a real-data test over the FY2026 districts that are one town billed only by that district on the State's books (45; see Goal 1):
  - run `computeModel` with the prefilled boxes and published parts;
  - assert the weighted count equals `ltwadm_published` (within 0.01);
  - assert the billed rate equals the Tax table (`warehouse/tax-rates/fy2026.yaml`, not `combiner.json`'s `published_homestead_rate`, which is AOE's copy and differs in 15 towns) to 4 places;
  - check failures against an allow-list in the test, each entry with its audit reason: Hartford, Canaan (TAX-3); Buels Gore (TAX-13); Burlington and South Burlington (TAX-7); Ferdinand and Somerset, whose rate is blank because the spending box is; and Norwich (no excess spending charge in the State's rate; cause not established).
    - Georgia, Halifax, South Hero, Stowe, Winhall and Winooski must match: they depend on §5b.

  Milton is a named case: 2,417.47 pupils, billed 1.2462.
- **Edits:** for one district, edit each box group in the table and assert that only the listed part's node changes kind (published → computed).
- **Goldens:** remove the CLA ÷ SA exclusions:
  - Williston, FY2026 Champlain Valley;
  - Colchester, FY2026;
  - Fayston, FY2027 Harwood.

  Keep Cornwall FY2025 (a different cause). All 126 golden assertions pass with D2 and D3 in the builder check's scratch run. **With §5b, three more FY2025 Addison Central billed rates (Ripton, Shoreham, Weybridge) move past 0.0001:** the FY2025 chain gives a district rate of 1.4973 at 4 places where the Department published 1.4974, the FY2025 intermediate rounding that is a non-goal (the Cornwall cause). They join Cornwall in that fixture's left-out comment, so the file count stays at 123.
- **Pinned tests that move.** The builder check applied D2 and D3 to a scratch copy: 35 tests fail in 6 files on main, and the same 34 on a #172 copy.

  | File | Failing tests | Why |
  |---|---|---|
  | `wizard/formula.test.ts` | 19 | rows need a hint |
  | `combine-parity.test.ts` | 12 | snapshot and tree pins |
  | `engine.test.ts` | 1 | |
  | `combiner-foundation.test.ts` | 1 | |
  | `ltwadm-correction.test.ts` | 1 | Canaan's "$0.0244" text |
  | `math-baseline.test.ts` | 1 | |

  - Each re-pin is listed in the PR with its reason.
  - `formula.test.ts` needs a hint on each new rounding row. Add new hint keys whose text says "the State rounds this to … places". The existing `rounded` hint says 3 places, and `rounded_up` says "as the law says", which the anti-goals forbid.
  - **Re-measured on `435f53a` with D2, D3, §5b and the two new hints** (the plan's list is authoritative): `tag-coverage.test.ts` (64 tests, one table edit per rounded key) and `combine-tags.test.ts` (12, same) need the hints; `combine-parity.test.ts` 12 snapshot and tree pins; `goldens.test.ts` the 3 FY2025 rows above; `ltwadm-correction.test.ts` 2; `ltwadm-copy.test.ts` 1 (Pownal's public line moves from "about 1.9 cents" to "about 1.8 cents" per $100); `engine.test.ts`, `combine.test.ts`, `combine-lower-limit.test.ts`, `combiner-foundation.test.ts`, `card-boxes.test.ts` and `math-baseline.test.ts` 1 each. `formula.test.ts` passes once its recombine check knows the two hints. Canaan's "$0.0244" does not move with §5b.
- **Math-baseline hash.**
  - The old hash `f4e9a93…` reproduces on the old code.
  - D2 and D3 change 93 of 415 math-box entries: 52 CLA ÷ SA rows on the spending/town step and 41 threshold rows on the state step. With §5b and the hint lines, 115 of 415 change (measured on `435f53a`).
  - No billed value shown in the matrix scenarios changes under D2 and D3; §5b moves equalized rates to 4 places.
  - Re-pin following the procedure in the test's header, and say so in the PR.

## Constraints

- **Start after #172 merges.** The engine change sits on #172's `published_weights`.
- **Engine refusals stay.** The engine refuses unverified parameters. FY2026 is verified; nothing here changes parameter files or signatures.
- **No new outside data.** Everything comes from `warehouse/aoe-weighting/fy2026.yaml`, already on file.
- **Combiner rates move.** D2 and D3 change computed rates on `/combiner/`, `/model/` and the foundation page by at most a few ten-thousandths. #172's own pins (`combiner-result` "$1.1348", `combiner-published-rate`) don't move.

## Owner's decisions (2026-12-20)

1. **Q1, match promise.** "Matches the State's rate" covers one-town districts whose town only that district bills on the State's books (45 in FY2026; see the corrections below), with the allow-list in §6. Other districts match once the reader picks a town only this district bills.
2. **Q2, equalized rate.** Round the equalized rate to 4 places before dividing by CLA ÷ SA (§5b), labelled as State practice.
3. **Q3, shared links.** Shared links carry the district, so they show the State's figures the sharer saw (§3).
4. **Approach.** AOE's published parts, part by part (approach 1).

## Left to the builder

- How the State's long-term counts and the two-year boxes sit together on the student step.
- Exact copy wording, within AGENT.md and the lines above.

## Corrections after #172 merged (plan 2026-12-20)

The plan (`docs/superpowers/plans/2026-12-20-model-matches-state.md`) re-read every file and symbol this design cites on `435f53a` and ran the real chain. The line numbers cited above still hold (`model-compute.ts:179`, `membership.ts:437,440,594,588-592,867-872`, `combine.ts:303,621,657`, `model-tool.ts:982-989,1080-1084,1277,1361`, `share-link.ts:39`, `district-inputs.ts:54`, `math-view.ts:22`, `goldens.test.ts:225`, `fy2025.yaml:550-551`). What changed:

1. **Population and counts (Goal 1, §6).** 44 districts on the page's data, not 45 (Norwich, see Goal 1). 37 of 44 match the Tax table with D1+D2+D3+§5b. Ferdinand and Somerset join the allow-list as "no rate: spending box blank". **Superseded 2026-12-21 (owner):** the page reads which districts bill a town from AOE's weighting file, not the registry, so Norwich is back in: 45 districts, 37 of 45 match, and Norwich joins the allow-list with its own reason (no excess spending charge in the State's rate; cause not established, open question to AOE). `/model/` now also shows the Tax Department's published town rate beside its own for these towns, labelled as the Tax Department's, in FY2026 only.
2. **Which published rate.** The test compares with the Tax Department table in `warehouse/tax-rates/fy2026.yaml`, joined on the `combiner.json` town label. `combiner.json`'s `published_homestead_rate` is AOE's EdSpend copy and is 0.0001 off the Tax table in 15 towns (Arlington among them). **Since then** (rate residual notes, owner decision Q9) `combiner.json` takes the rate from the Tax table itself; on 2026-12-21 it equals `warehouse/tax-rates/fy2026.yaml` for every town matched by name, so the Tax Department's-rate line on `/model/` reads it there.
3. **Goldens with §5b (§6).** Three FY2025 Addison Central rows leave the fixture, for the Cornwall cause.
4. **Tests that move (§6).** Re-measured list above; the plan carries each re-pin with its value.
5. **Where §5b rounds (§5b).** The plan rounds the `state.equalized` node in place (base rate × spending adjustment, to 4 places) rather than adding a node. That equals rounding the rate after the Act 84 step, because the Act 84 decrease is rounded to 3 places and its floor is $1.00. `TownRateResult.equalizedRate` therefore carries the 4-place rate, so the foundation card's "today" figure moves with it.
6. **Labels on published nodes (§3).** #172's published nodes carry no `data` hint, and the combiner draws them as plain chips. The plan makes the `/model/` formula maps draw them, and AOE's long-term band inputs, as `data` chips, so `/combiner/` is unchanged.
7. **Density with a published sparsity amount (§1).** No density is read while sparsity is published (as #172). If small school is worked out while sparsity is published, the engine still builds the density input, so the math shows the density the small-school test read.
8. **"Edited" (§3).** Two numbers count as the same when they are equal as numbers (`622.310` = `622.31`); other text compares trimmed.
9. **The report (§3).** "The report page" is `/model/foundation/report/`, which rebuilds from the link with no district data. Its link already carries a report-only `district` param that the back link strips. The plan makes `district` a share field (DOM id `load-entity`), stops the back link from stripping it, and embeds a small per-district table (published parts and what a load fills) in the report page at build time.
10. **Public text that moves.** Besides the math boxes, `/ltwadm-error/` reads the engine through `ltwadm-correction.json`: Pownal's line changes from "about 1.9 cents" to "about 1.8 cents" per $100, and Troy, Newport City, Newport Town and Westfield are no longer flagged as rebuilt more than 0.0001 off (25 → 21).
