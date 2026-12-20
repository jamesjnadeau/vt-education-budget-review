# /model/ gives the State's rate for a real district: design

**Date:** 2026-12-20. **Status:** draft for the owner's review. **Base:** `origin/main` at `8787bef`.
**Depends on:** draft PR #172 (`model/combiner-rate-today`), which adds the engine input this design extends. Build on `main` after #172 merges.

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

1. **The State's figures by default.** With an FY2026 district loaded in plain FY2026 mode and nothing edited, `/model/` reaches the published billed homestead rate exactly. The only exceptions are districts whose cause is outside the pupil count and is already documented: bond exclusions we can't see (Norwich, Hartford, Mountain Views, Canaan) and modified unions (audit TAX-3, TAX-5). Its weighted pupil count equals AOE's published LTWADM.
2. **Every part of the count stays visible.** The step-by-step math still shows long-term membership, each weight, and the total. Parts taken from AOE are labelled as AOE's figure, with the source file.
3. **Editing a box changes only its own part.** If the reader types a figure, only the part of the count that figure feeds switches to the page's own arithmetic. The rest stays AOE's, so a reader can test one change at a time.
4. **FY2026 adjusted mode** uses AOE's parts for everything except poverty and English learners. Those are averaged over two years from the counts in the boxes, as today. The result is AOE's count with only the one-year error corrected (audit A1).
5. **Billed rates and thresholds round the way the State does:**
   - CLA ÷ SA to 4 places;
   - the excess-spending threshold to whole dollars.

   Both are labelled as State practice, not statute, everywhere the engine shows them. The golden fixtures then reproduce without the CLA ÷ SA exclusions.

## Non-goals

- **Other years.** FY2025, FY2027 and FY2028 published parts are out of scope:
  - FY2025's warehouse file has no weighted amounts.
  - FY2027 has district totals only, with no grade or poverty/EL split, and no AOE FY2027 spending file is on file, so the page has no State rate to reproduce.
  - FY2028 is preliminary, and its parameter file is a draft.

  These years keep today's behaviour, including the "AOE publishes … This page counts …" line.
- **The combiner.** It already takes AOE's parts through #172. Only D2 and D3 reach it here, because they live in the shared engine.
- **Fixing AOE's method.** Plain FY2026 mode will reproduce AOE's figures, errors included (one-year counts, water in density, unfinished-year small-school enrollment: audit A1–A3). Adjusted mode corrects A1 only, as today.
- **Other audit items:** the Act 84 merger decrease (C1), the nonhomestead function (C5), income-based rates, and FY2025's intermediate rounding (the Cornwall exclusion).

## Anti-goals

- **Mixed figures shown without saying so.** A result built partly from AOE's figures and partly from the reader's must not be presented as one undifferentiated number.
- **Calling a match "what the law says".** A match means "the same as the State's figures". The page must not suggest it means "what the law says", because the audit shows AOE's FY2026 count departs from the statute.
- **Rounding presented as a rule of law.** The State's rounding practice must not appear anywhere as a rule of law.
- **Rate changes outside the stated causes.** Nothing other than D2 and D3 may move a computed rate for an unedited, non-district scenario such as the example card.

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
- **Adjusted mode.** With per-year poverty and EL counts (adjusted mode), poverty and EL are computed (`demographicCounts`, two-year) even if published amounts are given. The caller passes `null` for them in that mode.
- **`ltwadm`** stays a reference value. The engine adds its own total and never substitutes the reference.

The engine's existing tags (`weights.*.published`) and notes carry over. Each published node's note names the source file and says "as the Agency of Education published it".

### 2. Data: FY2026 published parts per district for the page

Build a generated JSON, keyed by entity, for every district in `warehouse/aoe-weighting/fy2026.yaml`: its long-term bands and its published parts. Reuse `districtLongTermCounts` (`tools/src/combiner-long-term.ts`) and #172's `districtPublishedWeights`, so the page and the combiner read the same numbers. Either extend `aoe-counts.json` (already read by `/model/` for the count boxes) or add a sibling; that is the builder's call. Include the source path.

### 3. The page (`site/src/scripts/model-compute.ts`, `model-tool.ts` and the wizard)

- **When it applies.** On a district load for FY2026, in plain or adjusted mode, with the district present in the data above, the page records "published parts available" for that district and year. Changing the year, loading another district or using "Reset" clears it. The example card and "Type my own" never use published parts.
- **Which box feeds which part.** `computeModel` builds the membership input from that state and from which boxes the reader has edited since the load:

  | Reader edits | Part that switches to the page's arithmetic |
  |---|---|
  | any grade-band box (either year), or State-placed | long-term membership (the boxes' two-year average), the three grade amounts, and sparsity |
  | density | sparsity |
  | poverty or English learner box | that part (in adjusted mode both are always computed) |
  | small-school name or enrollment | small school |
  | spending, CLA, statewide average, Act 84, capital reserve, bond exclusion | no part of the count (these are not membership inputs) |

  "Edited" means the value differs from what the load filled in. Typing the same number back restores AOE's part. The builder should reuse the existing prefill and "edited" tracking in `model-tool.ts` and `district-reset.ts` rather than add a second mechanism.
- **Which counts the student step shows.** While AOE's long-term bands are in use, the student step shows them as the counts used, labelled as the State's figure, and the two-year boxes still show what was filled in. Typing in a band box switches to the boxes (row 1 of the table). This is my call; how the two sit on the step is left to the builder, within the wizard's existing layout.
- **Labelling.** Every published node shows a "State's figure" status in the math boxes, beside the existing statuses (law, estimate, your figure). The Result step gets one plain line:
  - all parts published: "This uses the State's own weighted pupil count for FY2026, so it matches the State's rate."
  - some parts published: "This uses the State's own figures except for the ones you changed: …"
  - Plain FY2026 also keeps a short note that the State's FY2026 count used one year of poverty and English-learner counts, linking `/ltwadm-error/`.

  All copy follows AGENT.md (5th-grade reading level).
- **The old comparison line.** "AOE publishes X. This page counts Y." is shown only when the count is not fully published (some part edited, or a year without published parts).

### 4. D2: CLA ÷ SA rounded to 4 places (`model/src/tax.ts`)

In `billedHomesteadRateParts`, round the divisor to 4 places, and note on the node that this is the Tax Department's practice: its rate tables print and divide by the ratio at 4 places. The CLA input itself stays unrounded. FY2025 has no statewide adjustment, and its divisor is the CLA as published (4 places), so FY2025 is unchanged.

### 5. D3: threshold rounded to whole dollars (`model/src/tax.ts`)

In `excessSpending`, round `thresholdAmount` to the nearest dollar, and note that AOE publishes the threshold in whole dollars. This applies to FY2026 and FY2027. For FY2028 on (Act 169, excess spending base × percent), apply the same rounding and say in the note that no FY2028 threshold is published yet, so the rounding is unconfirmed for that year.

### 6. Tests and pinned results

- **Engine:**
  - per-part published input (each part alone, the dependency rule, the throw);
  - the D2 and D3 rounding, with a fraction below .5 so round-to-nearest is actually exercised;
  - the combiner's output unchanged with all parts given.
- **Page:** a real-data test over every FY2026 district that has one town:
  - run `computeModel` with the prefilled boxes and published parts;
  - assert the weighted count equals `ltwadm_published` (within 0.01);
  - assert the billed rate equals the Tax table to 4 places;
  - check failures against an allow-list in the test, each entry with its reason from the audit.

  Milton is a named case: 2,417.47 pupils, billed 1.2462.
- **Edits:** for one district, edit each box group in the table and assert that only the listed part's node changes kind (published → computed).
- **Goldens:** remove the CLA ÷ SA exclusions:
  - Williston, FY2026 Champlain Valley;
  - Colchester, FY2026;
  - Fayston, FY2027 Harwood.

  Keep Cornwall FY2025 (a different cause). Fixtures that pass today must still pass.
- **Pinned hashes:** `site/src/scripts/wizard/math-baseline.test.ts` pins a hash of the math boxes and will move with D2 and D3. Re-pin only after a throwaway dump shows the old hash reproduces on the old code and the diff is limited to billed-rate and threshold values (the procedure in that test's header). Say so in the PR.

## Constraints

- **Start after #172 merges.** The engine change sits on #172's `published_weights`.
- **Engine refusals stay.** The engine refuses unverified parameters. FY2026 is verified; nothing here changes parameter files or signatures.
- **No new outside data.** Everything comes from `warehouse/aoe-weighting/fy2026.yaml`, already on file.
- **Combiner rates move.** D2 and D3 change computed rates on `/combiner/`, `/model/` and the foundation page by at most a few ten-thousandths. Any test that pins those rates to 4 places may need its expected value updated, with the reason.

## Left to the builder

- Whether the page data extends `aoe-counts.json` or is a new file.
- How the State's long-term counts and the two-year boxes sit together on the student step.
- Whether the "edited" state reuses `district-reset.ts`'s tracking directly or through a small helper.
- Exact copy wording, within AGENT.md and the lines above.
