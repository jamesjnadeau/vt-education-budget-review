# Foundation formula in the what-if tool — design

Status: **phase 1 is built on branch `design/foundation-compare`, 2026-12-17.** The parameters are
unverified (the owner has not countersigned), the branch is not merged and not pushed. The design
below is the 2026-12-16 draft (revised after the builder check and the owner's
answers). A few readings of the law are flagged for the owner's say (see "Still open").
Builds on `docs/superpowers/specs/2026-12-16-model-wizard-design.md` and its plan. The wizard
shipped (PR #137, squash-merged as `1859219` on `main`). This branch was rebased onto that commit
and **reviewed against it on 2026-12-16**; section "Checked against main" lists what that changed.

Sign-off worksheet for the values and readings this design rests on: `docs/foundation-signoff-worksheet.md`.

Sources. Statute quotes come from the snapshots in `model/statute/2026-07-29/` (the "effective if
contingency met" versions of 16 V.S.A. §§ 4001, 4010, 4011 and 32 V.S.A. §§ 5401, 5402), and from
**Act 170 of 2026**, which is on file at `intake/vt-legislature/2026-acts/ACT170 As Enacted.txt`.
Act 170 amends Act 73's foundation formula (start date, cap, transition, one definition), so the
2026-07-29 snapshots are **out of date** for those points. Re-fetch them before building (below).

## Intent

The owner asked: can the what-if tool model what the foundation formula would do to budgets? Today it
cannot. `model/src/foundation.ts` is a stub that nothing calls (no caller outside its test and the
index export; no mention on `/model/` or `/combiner/`).

The owner's shape for it:

1. A **secondary compare view at the end of the current formulas**: after the reader's rate under
   today's rules, a second block shows what the foundation formula would do for the same inputs.
2. Later, foundation as a **selectable mode** "like the others" (the choices on the Start step), so a
   reader can model it fully.
3. A **separate page** (`/model/foundation/`) is wanted "in the future". Nothing in 1 or 2 may make it
   hard.

The owner has not said what a resident should learn from a foundation run. The success tests below
are the designer's proposal.

## Decisions the owner made

1. Approach B: ship the compare card first, the selectable mode second; keep a separate page possible
   (call it C) for later.
2. The phase-1 card uses **the boxes the page already asks for**, not a second input group, plus the
   one extra box the phase-in needs (below). What the page can't know is left out and named, so the
   payment it shows is an **"at least"** figure. The full set of counts belongs to phase 2.
3. **A slider over the phase-in**, so a reader can see how the numbers change from year to year as
   the move to the new formula happens (FY2030 to FY2034).
4. **Add the government price series** (BEA's state and local deflator) as a shared asset, so dollar
   figures can be restated in "today's dollars", first for the foundation base amount, and later in
   other measures on the site.
5. "Defaults" to the three earlier questions: the card models the formula with the FY2030–2034 cap
   (now by slider, see 3); the base amount comes from the $15,033 and is shown as "at least" (now
   restated with the series, see 4); dollars always, rates only with assumptions the reader can see
   and change (the statewide part starts at today's base homestead rate; the extra district part
   stays blank until the reader types a "yield"); the old 0.9–1.1 band is dropped.

## What the law says (read from the files; re-fetch before building)

1. **Start date: July 1, 2029 (fiscal year 2030).** Act 170 Sec. 18 changes "July 1, 2028" to
   "July 1, 2029" (Act 170 txt:2405). The newer snapshot `model/statute/2026-11-29/16-vsa-4010.txt`
   already says "Effective July 1, 2029 if contingency met", and so does the site FAQ
   (`site/src/lib/faq.ts`). Act 170 also adds conditions: further laws on special education
   funding, sparsity measures, secondary-student weighting and geographic cost differences
   (Act 170 txt:2443–2445). The word in public copy is "Act 73, as Act 170 changed it", not just
   "Act 73".
2. **The base amount is $15,033, not $6,800.** § 4001(16): "Base amount" means $15,033.00 per pupil,
   adjusted each year by the NIPA implicit price deflator from fiscal year 2025, rounded up.
   § 4001(17) and § 4010(f): the educational opportunity payment is **base amount × weighted
   long-term membership**. The **$6,800** is the **categorical base amount** (§ 4011(b), § 4001(13)),
   used for adult-education and similar grants. The repo's `foundation.base_amount` (range 6,800–7,000
   in `fy2027.yaml`) cites the pre-2028 text and index, so it models the wrong figure for this
   purpose; it was countersigned on 2026-08-01. Act 170 does not change $15,033 or the weights (a
   search of its text finds neither number). Scale check, computed: the FY2027 AOE LTWADM sheet total
   is 141,361.77 (`warehouse/aoe-weighting/fy2027.yaml`); × $15,033 ≈ $2.125 billion; × $6,800 ≈
   $0.961 billion. That sheet uses today's weights, so this is only a scale check.
3. **Different weights** (§ 4010(d)): prekindergarten −0.54; poverty (at or below 185% of FPL) 1.02;
   English learners by level 2.11 / 1.41 / 1.20 / 0.12; newcomer or SLIFE **additional** 0.42; special
   education by category 0.79 / 1.89 / 2.49. No grade 6–8 or 9–12 weights and no sparsity or
   small-school weights; small and sparse support becomes grants under § 4019 (the repo's small/sparse
   module; not touched here). Hold-harmless at 96.5% stays.
4. **Two taxes.** § 5402(a): a statewide education tax, rate set by act each year (failing that, 110%
   of last year's). § 5402(b)(1): billed as that rate **÷ (the town's CLA ÷ the statewide
   adjustment)**, the divisor `billedHomesteadRate` (`tax.ts`) already uses. § 5402(f): a
   **supplemental district spending tax**: (per-pupil supplemental spending ÷ the supplemental
   district spending yield), then ÷ the same divisor. § 5401(23): the yield is the revenue per
   long-term-membership unit a $1.00 rate would raise in the **lowest-taxing-capacity district**,
   × the statewide adjustment. Under this system a town's own budget does not set its statewide rate;
   only the supplemental part moves with the budget. This is what residents most need explained.
5. **Supplemental spending and the cap, as Act 170 changed them.** § 5401(22) as amended (Act 170
   Sec. 77, txt:6494–6506): supplemental spending is what voters approve above the educational
   opportunity payment **plus annual debt service on legacy school construction debt** not covered by
   legacy debt aid; the cap does not apply to school construction expenditures. The cap itself, for a
   non-interstate district, is a share of (base amount × long-term membership). Act 170 Sec. 81
   (txt:6980–7006) sets it at **10% in FY2030–2034, 9% in 2035, 8% in 2036, 7% in 2037, 6% in 2038**;
   the statute's 5% applies from FY2039.
6. **A four-year phase-in.** Act 170 Secs. 80 and 82 (txt:6909–7036): in FY2030–2033 the district's
   payment and its homestead rate equal the formula's figure **plus a share of a "transition gap"**
   (0.80, 0.60, 0.40, 0.20). The gap is the district's FY2025 spending (restated to FY2030 prices through
   FY2030, rounded up to a whole dollar; Sec. 80(c)(2)) minus its FY2030 formula payment, for the payment; and the district's FY2029 homestead rate minus the uniform FY2030 rate,
   for the rate. So the first four years are mostly the old numbers. The page has neither figure, so the design adds
   one box (FY2025 spending, prefilled from AOE where on file) and uses today's rate as a labeled
   stand-in for the FY2029 rate.

## Goals

- For the reader's current inputs, show what the foundation formula gives next to the current-law
  rate, **year by year through the phase-in (FY2030 to FY2034)** with a slider, opening on FY2034
  (the first year without the phase-in, which needs the fewest inputs).
- Restate dollar figures in "today's dollars" from a published price series, and keep that series a
  shared piece other pages can use.
- Every number in the card comes from the engine's calculation tree and shows its source, as the
  wizard promises. No second copy of the math.
- Say plainly what is left out and which way each omission pushes the answer.
- Keep the engine and card logic free of the wizard shell so a later `/model/foundation/` page can
  reuse them (phase C).

## Non-goals

- No change to current-law values, parameters, goldens or any existing node.
- Not modeled in phase 1, and each named on the card with the direction it pushes: special education
  counts and the newcomer weight (raise the payment); the hold-harmless floor; the tuition
  rule for the phase-in years (Sec. 80(b)); the small and sparse school grants; legacy debt and construction costs
  (outside the cap); the income-based homestead exemption; categorical grants; transportation.
- No statewide grand list data; no forecast of prices beyond what the reader types in.
- Not building the selectable mode or the separate page in phase 1.

## Anti-goals

- A single confident foundation number. Every foundation figure is "at least", "at most" or a plainly
  labeled assumption, and is marked **not law until the Legislature acts**.
- A payment built on the $6,800 figure or on the current-law weights.
- A card that shows numbers while a parameter under it is unverified (see "Re-signing" for how the
  engine could let that slip).
- Leaving out the supplemental tax and calling the result "the foundation rate".
- Public words above a 5th-grade reading level (AGENT.md), with load-bearing terms glossed.

## Approaches considered

- **A. One wizard with two paths.** Rejected for phase 1: needs per-mode step lists in the shell and
  the full input group. It is phase 2.
- **B. Compare card first, mode second.** (picked)
- **C. A separate `/model/foundation/` page.** Wanted later. Phase 1 keeps the engine module and the
  card renderer independent of the wizard so C is a new page, not a rewrite.

## Design, phase 1: the price series, the card, the slider

### The price series (a new shared asset)

- **Source.** BEA National Income and Product Accounts, Table 1.1.9 "Implicit Price Deflators for
  Gross Domestic Product", line 26 "State and local" (series A829RD), index 2017=100, seasonally
  adjusted, quarterly 1947Q1 to 2026Q3 (published 2026-11-25). Direct file:
  `https://apps.bea.gov/national/Release/XLS/Survey/Section1All_xls.xlsx`, sheet `T10109-Q`
  (about 4 MB; fetched during this design to check, not saved in the repo). This is the series the
  statute names in § 4001(16): "NIPA implicit price deflator for state and local government
  consumption expenditures and gross investment". FRED mirrors it as `A829RD3Q086SBEA` and the
  2026Q3 value matches (142.997); use BEA directly, not FRED, because FRED marks its graphs
  copyrighted. BEA says its site content "is in the public domain and may be used or reproduced
  without specific permission", and asks for the credit "Source: U.S. Bureau of Economic Analysis"
  (`https://www.bea.gov/help/faq/147`). Use that credit wherever the series is shown.
- **Where it lives**, following the repo's import pattern (`edspend:import`, `weighting:import`), with
  the parts that pattern needs spelled out: `intake/bea-deflator/fy2027/` holding the xlsx (the
  `.gitattributes` rule sends `intake/**/*.xlsx` to LFS) and a `provenance.yaml` that carries
  `fiscal_year` (required by `schemas/provenance-1.0.schema.json`), `sha256` and `retrieved_by`
  (checked at import, as `weighting-import.ts` does); folders there are named by fiscal year, not date.
  `npm run deflator:import` (a new CLI like `tools/src/cli/weighting-import.ts`) writes
  `warehouse/bea-deflator/state-local-deflator.yaml` ("do not hand-edit"). The warehouse validator
  sends any directory it doesn't recognise to the budget schema and would report the new file as a
  broken budget record, so the plan adds a `schemas/bea-deflator-1.0.schema.json` and a validator
  branch, as edspend and weighting have. Then a pure module `model/src/deflator.ts`; generated JSON
  for the site through `npm run build:data`. Refresh by re-running the import when BEA publishes
  (quarterly, with revisions; the next release FRED lists is 2026-12-23).
- **The module**: `fiscalYearIndex(series, fy)`, `latestFullFiscalYear(series)`,
  `restate(amount, fromFY, toFY, series)`, which works only between published full fiscal years. A **fiscal year** is Vermont's, July to
  June, and its index is the average of its four quarters; incomplete years return null.
  "Today's dollars" means the **latest full fiscal year** (FY2026 now), and moves when BEA publishes more.
  Published quarters after that year (2026Q2 and 2026Q3 are already above the FY2026 average) are not
  used for restating; they simply wait for their fiscal year to finish.
- **Computed from the file today** (script, quarterly sheet): FY2025 = 132.00075; FY2026 = 136.416
  (July 2025 to June 2026, all four quarters published); FY2027 has only 2026Q3, so it is not
  complete. FY2026 ÷ FY2025 = 1.03345, so **$15,033 becomes $15,536** (rounded up, as the statute
  says) in FY2026 dollars. FY2021 to FY2026 grew 4.08% a year, shown as context only; no
  forecast is used. For comparison, BEA's calendar-year 2025 value is 133.31.
- **Reading, flagged.** The statute says "from fiscal year 2025 through the fiscal year" and does not
  say how a fiscal year's index is formed. My reading is the July–June average of the four
  quarters. The alternatives (BEA's calendar-year value, or federal fiscal years) differ by about 1%
  for FY2025. The reading goes in the parameter note, and the owner countersigns it like the other
  readings.
- **Other measures.** The module restates any dollar series. Candidates I found: the per-pupil
  spending history (`site/src/components/SpendingHistory.astro`); the economics section may also
  carry dollar series (not checked). Default: a **follow-on PR** adds a "today's dollars" toggle to
  the spending history as the pilot; this build only delivers the series, the module and the
  foundation use.

### Parameters

New file `model/parameters/fy2030-foundation.yaml`, the same pattern as `fy2030-small-sparse.yaml`
(the year picker already ignores suffixed files via `MAIN_FORMULA_FILE` in `model-tool.ts`). The
page merges its keys into a copy of the active parameter set, so one engine context serves both
systems. The statewide adjustment comes from the year the reader picked, and the card says so.
`fy2027.yaml` and `foundation.ts` stay as they are; the old `foundation.*` keys there are marked
superseded in `docs/parameter-verification.md` (which still describes the old base). Whether to
delete them is the builder's call, and deleting countersigned keys needs the owner's say.

Keys, all `contingent: true`, each with a citation to the snapshot or Act 170 section it was read
from. **They use a new prefix, `foundation_formula.`, not `foundation.`.** `foundation.base_amount`
and `foundation.statewide_homestead_rate` already exist, signed, in `fy2027.yaml` and as synthetic
values in `model/src/testing/synthetic.ts`, and the stub `model/src/foundation.ts` reads them by
those names. The page merges the new file into a copy of the active set, so a reused name would
silently overwrite a signed key with a different quantity. The keys: `foundation_formula.base_amount`
(15,033, FY2025 dollars); `foundation_formula.categorical_base_amount` (6,800; kept so the old figure
isn't lost; unused by the card); `foundation_formula.weights.*` (the § 4010(d) weights above);
`foundation_formula.supplemental_cap_share` by fiscal year (10% for 2030–2034, from Sec. 81);
`foundation_formula.phase_in.share` (0.80, 0.60, 0.40, 0.20, then 0; Secs. 80 and 82; one key per year, `.fy2030` to `.fy2033`; the cap share likewise `.fy2030` to `.fy2034`). The statewide rate to assume is **not** a parameter: it is a card box that starts at today's base homestead rate (an assumption cannot be verified as law). The price series is not a parameter; it is data.

### Engine: `model/src/foundation-payment.ts` (new)

For a chosen fiscal year *t* from 2030 to 2034:

1. **Foundation weighted membership, at least** = long-term membership (the existing node) + prek
   pupils × −0.54 + poverty count × 1.02 + English-learner count × 0.12 (the **lowest** EL weight; the
   page doesn't ask for levels). No grade, sparsity or small-school weights. Special education and
   the newcomer weight are left out, so this is a lower bound.
2. **Base amount, in today's dollars** = $15,033 × (price index of the latest full fiscal year ÷ price
   index of FY2025), rounded up. Today that is FY2026: **$15,536**. The card works **in today's
   dollars throughout**. The statute restates the base to each year's own prices, but every other
   figure in the formula (the cap) scales the same way, so in today's dollars the price growth between
   now and 2034 cancels for the base and the cap and **needs no forecast and no assumption box**. One
   exception, named under item 4: the phase-in gap. The
   reader's budget is taken as already in today's dollars, and the card says so. (The statute's
   rounding up applies to each year's own figure; here it is applied once to the restated base.)
3. **Formula payment, at least** = base × (1). Its "at least" comes from what is left out (special
   education, the newcomer weight), not from the price series.
4. **Phase-in** (Sec. 80). Let *w* be the share for *t* (0.80, 0.60, 0.40, 0.20 for FY2030–2033; 0 for
   FY2034). Gap = FY2025 spending restated to today's dollars (the statute restates it to FY2030 prices;
   in today's dollars that is the same figure) **minus** the formula payment. Payment for year *t* = formula payment + *w* ×
   gap. Needs the one extra box (below). **An approximation to name on the card:** the statute freezes
   the gap at FY2030 prices for FY2031–2033, while the formula payment keeps rising with prices. In
   today's dollars the gap term therefore shrinks by the price growth after FY2030. The card does not
   shrink it. The error is *w* × gap × (price growth since FY2030); at the last five years' 4.08% a year
   that is 2.4% of the gap in FY2031, 3.1% in FY2032 and 2.3% in FY2033 (computed). It overstates the
   payment when the gap is positive and understates it when negative.
5. **Statewide part of the bill** = the assumed statewide rate ÷ (CLA ÷ statewide adjustment). The
   divisor is built **once** and shared (`billedHomesteadRate` today makes its own CLA input node; the
   builder adds a way to reuse it so there is one node on the `cla` box).
6. **Supplemental spending** = the lesser of (the greater of 0 and (the education spending box −
   payment for year *t*)) and (cap share × base *t* × long-term membership). The spending box is
   today's budget, a labeled stand-in. In FY2030–2033 Sec. 80 says "Notwithstanding 4001(17)" the
   payment includes the phase-in adjustment, so supplemental spending is measured above that. If the
   budget is over the cap, show the capped amount and "this is more than the law lets voters approve;
   construction costs and old building debt are not counted in the cap". Direction labels: because the
   payment is a lower bound, supplemental spending below the cap reads as **at most**; the cap is
   built from the same lower-bound base, so a capped figure reads as **at least**, and the card
   words each case separately. Needs a "smaller of" step, which the engine lacks today (see below).
7. **Supplemental rate** = (supplemental spending ÷ long-term membership) ÷ the supplemental yield ÷
   the shared divisor. Shown only when the reader supplies a yield.
8. **Phase-in on the rate** (Sec. 82): rate for year *t* = statewide part + supplemental part +
   *w* × (rate gap), where rate gap = the district's FY2029 homestead rate **minus** the uniform
   FY2030 rate without a phase-in (the statewide part). The page has no FY2029 rate; it uses **the
   rate under today's rules** (the existing billed-rate node) as a labeled stand-in.
9. **Foundation-system billed rate**, built on equalized rates and divided by the CLA divisor once
   (with one CLA box this equals adding billed figures, and it matches Sec. 82's "rate for the school
   district"), beside the current-law billed rate and the difference.

**One extra box**, only used for FY2030–2033: "Your district's education spending in FY2025".
For a loaded district it is filled from `warehouse/aoe-edspend/fy2025.yaml`: that file's `districts[]`
list (from line 3835) carries `education_spending` per `town/*` or `ud/*` entity, and the site
already reads it (`edspend-prefill.ts`, written to `resolved-adm.json` under `spending[slug]["2025"]`
by `build-data.ts`), so no new import is needed. **The owner decided (2026-12-16): sum the old districts.** For a supervisory union, or a merged
or new district, the box is the **sum of the FY2025 education spending of the districts that
came before it**. Today every one of the 122 districts the picker offers has a FY2025 figure above $0
(checked in `warehouse/aoe-edspend/fy2025.yaml`), so the rule matters for supervisory-union loads and for
merged districts the combiner builds. Guard rails, because the statute is silent on merged districts
(Act 170 has no "predecessor" rule; searched): sum only when every predecessor has a FY2025 figure and
the new district is made of **whole** old districts; if a town moved between districts, or any
predecessor is missing, leave the box blank with a plain note and let the reader type it. The note says
the figure is a sum. Blank gives "—" and a plain "needs" line for FY2030–2033 and does not affect FY2034. The box
and the slider sit **outside** the `<form>` element, so the wizard plan's test that the step boxes
equal the form's 27 inputs keeps holding; the box joins the share-link scenario fields, the slider
does not.

### The card and the slider

A block inside the Result panel. On `main` the Result panel is: the billed-rate math box first (left column, `data-math="result"`),
then `#summary`, `#blockers`, the share link, then "Show the work" (`#walkthrough`). The card goes
**after the share-link row and before "Show the work"** in the right-hand column, so the blockers stay
next to the summary. `ModelResult` is `{ ctx, roots, billed }`, and `model-page.ts`'s `onResult`
calls `stepRows(ctx, roots, step, blank)` for every `[data-math]` container. So the card is a
`data-math="compare"` container. The foundation result rides on `ModelResult.compare` (not in `roots`: five years of same-keyed nodes would repeat rows), and `onResult` draws the box from the selected year's roots (`stepRows` keeps only nodes whose tag names the step, so nothing leaks into the other six boxes). The card draws rows
with the wizard's formula model (`stepRows`, `FormulaRow`) under one new `StepKey`, `compare`.
`compare` goes last in `STEP_KEYS`, after `result`, and is **not** a `WIZARD_STEPS` entry. Tests that
must change with it (all on `main` now): `model/src/tags.test.ts:96` (pins the six keys exactly),
`site/src/scripts/wizard/steps.test.ts:62` (asserts `WIZARD_STEPS` ids equal `['start', ...STEP_KEYS]`;
change it to drop `compare`), the `STEP_KEYS` loops in `formula.test.ts` (the carried-number order
check at lines 428–445 holds, since `compare` is last), and the expected-tags table and tree matrix in
`tag-coverage.test.ts` / `tree-matrix.ts` (add a foundation scenario with its expected keys).

The slider is a native `<input type="range">`, five stops: 2030, 2031, 2032, 2033, 2034, labeled in plain
words ("Year 1 of 4 of the move to the new formula" … "The move is done"), keyboard-usable, with a text
line that says the same, and it opens on 2034. Below it, a five-row strip shows the rate and the
payment for **every** year, so the change is visible without sliding. A line under the strip says the
cap keeps falling (9% in 2035 down to 5% from 2039). In the first years the rate is mostly today's
rate (the law blends it in 80%, 60%, 40%, 20%); the card says so in one plain sentence. Text sketch
(words placeholder, numbers not real):

```
How the foundation formula would work    (not law yet; Act 73 as Act 170 changed it)
  Year:  2030 ─ 2031 ─ 2032 ─ 2033 ─ ●2034      "The move is done"
  The State would pay your district at least  $P     you plan to spend $S
  Spending above that, at most                $E     (law limit: $L)
  The statewide part of your rate             $a.aa  (if the statewide rate is $R: you can change this)
  Your district's extra part                  $c.cc  (needs a "yield"; type one to see it)
  Today's rules  $X.XX      Foundation formula  $A.AA     Difference  $D.DD
  Year by year:  2030 $…   2031 $…   2032 $…   2033 $…   2034 $…
  All dollars are FY2026 dollars (Source: U.S. Bureau of Economic Analysis); we assume your budget
  is too. Left out: special education
  and newcomer counts (would raise the payment), small and sparse school grants, building debt, the
  homestead income exemption, the hold-harmless floor.
```

Blank boxes give "—" with the plain "needs" lines the wizard uses. Nothing in the card writes to a
box except the one new box and the slider, which are the card's own.

### Readings of the law this needs (flagged for the owner)

1. Sec. 82 adds the rate adjustment to "the homestead property tax rate imposed pursuant to 32 V.S.A.
   § 5402". § 5402(f), the supplemental tax, is part of § 5402, so the design adds it to the
   district's total rate (statewide part plus supplemental part). If the adjustment applies only to
   the statewide part, the design changes.
2. "The uniform homestead property tax rate" in Sec. 82(b) is read as the statewide part alone.
3. The FY2029 rate is not known; today's rate stands in for it.
4. The fiscal-year price index reading above.
6. **Merged districts.** The FY2025 spending for a merged district is the sum of its predecessors'
   (the statute does not say; see the guard rails above).
7. **The frozen gap.** Sec. 80(c) sets the gap once, in FY2030 prices, and applies the same gap in
   each phase-in year (the approximation named under Engine item 4).
5. **How the State will index a target year.** § 4001(16) and Sec. 80(c)(3) have the Secretary adjust
   "on or before November 15", when the target fiscal year's quarters cannot all be published, so the
   State must use a lag or a forecast. The card sidesteps this by working in today's dollars, but
   the base the State actually pays will be a nominal figure in that year's prices.

The builder re-reads Secs. 80–82 against the text and writes each reading into the parameter notes.

### "At least", ranges and the unverified rule

Phase 1 has **no ranged inputs**: the base, the EL weight and the cap are single numbers, each chosen to
be the lowest the law allows given what is left out, so the card's
direction comes from the words "at least" and "at most". `input()` in `node.ts` always sets
`range: null` and the parameter schema requires a numeric `high`, so an open-ended "at least" cannot be
stored as a range. The builder adds a way to mark a parameter as a lower limit (the existing
`InputEstimate.lowerLimit` is on inputs only), with a test that the card's labels follow it. If a later
change adds ranged inputs, `node.ts`'s corner evaluation is exact only when no ranged input feeds the
result twice; a test against a full sweep stays in the plan.

New parameters carry `citation.verified: false` until the owner countersigns them (via
`scripts/signoff-worksheet.mjs`, skill `vt-parameter-signoff`). The card must show **no number** while
any parameter under it is unverified. Watch for: `node.ts` (lines 185–196) lets a parameter with a null
value and a range **with a central value** carry an estimate even when unverified, so do not store
these as ranged-with-central estimates. A test must show that flipping any one parameter to unverified
blanks the card. Live modes therefore show "not checked yet" until the owner signs; example mode
(needs SYNTHETIC foundation parameters and a synthetic price series, the same way `exampleParameters`
works for the rest) shows numbers now. The price series is data from a public agency, not a
parameter; it is shown with its BEA source and the quarter it runs through. Adding the new file does
not change the year picker's current-law FY2027 label (it counts only the main file).

## Design, phase 2: the selectable mode (outline; its own plan later)

- A Start-step choice for the foundation formula. The shell needs **per-mode step lists**. The student
  steps change: prek and K-12 counts, poverty, EL by level, newcomers, disability by category. Spending
  becomes optional (the supplemental part). The same engine module; the card becomes the main result,
  with current law as its compare. "Load a district" fills what AOE publishes and leaves the rest
  blank. The phase-in slider is already in phase 1; phase 2 can replace the FY2029-rate stand-in with a
  reader-typed FY2029 rate. Unions and towns in more than one district: one district and the page's one CLA box,
  with a note, until phase 2 (the supplemental tax is set per district then billed at each member
  town's CLA; § 5402(e) blending is repealed at the switch).

## Keeping C open (separate page, later)

- The engine module and a pure `foundationRows(ctx, inputs)` sit in files with no import from
  `wizard/shell.ts`; a later page passes its own boxes.

## Checked against main (2026-12-16, `1859219`)

The design was written while the wizard was half built. After PR #137 merged, each claim was re-read
against `main`.

**Held (checked in the code):**
- `model/src/foundation.ts` is still an unused stub; only `index.ts` re-exports it and
  `foundation.test.ts` calls it.
- `billedHomesteadRate` (`tax.ts:335`) divides by the CLA ÷ statewide adjustment and tags that
  divisor `spend.cla_ratio`. The foundation rows can carry that node as a "carried" term.
- `MAIN_FORMULA_FILE = /fy\d{4}\.yaml$/` (`model-tool.ts:163`) keeps `fy2030-foundation.yaml` out of
  the year picker, as `fy2030-small-sparse.yaml` already is.
- `node.ts` still sets `range: null` on inputs and has `InputEstimate.lowerLimit`.
- The form still has 27 ids (`steps.test.ts:70`), so a box outside the `<form>` keeps that test true.
- `STEP_KEYS` is six keys, with `result` last; `WIZARD_STEPS` is `start` plus those six.

**Changed or missing from the first draft:**
1. **Key names collided.** The new parameters were named `foundation.*`, the same names the signed
   keys, the synthetic example set and the stub use. Now `foundation_formula.*` (see "Parameters").
2. **More tests pin the step keys than I listed:** `tags.test.ts:96`, `steps.test.ts:62`, the
   `STEP_KEYS` loops in `formula.test.ts`, and the expected-tags table in `tag-coverage.test.ts`
   (which only sees nodes reachable from the tree matrix, so the foundation needs its own scenario).
3. **A parameter-name test covers every file in `model/parameters/`.** `formula.test.ts:766–783`
   requires every key in every parameter file to be either a chip name in `LAW_NAME`
   (`wizard/steps.ts`) or on its `NEVER_A_TERM` list. Every `foundation_formula.*` key the card
   shows as a law term needs a plain name (at most 45 characters, sentence case; the test checks
   this); keys the card never shows go on the exempt list. The old `foundation.*` keys are already
   exempt.
4. **The row model has no "smaller of" and no data term.** `OPERATOR` in `formula.ts` maps `max` to
   "larger" but has no `min`; `Term` has four kinds (input, law, carried, local). The design already
   adds both; the files to change are `wizard/formula.ts` and the chip drawing in `math-view.ts`.
5. **Result panel layout.** Two columns: the billed-rate math box on the left; the summary, blockers
   and share link on the right. The card's place is now stated exactly (above).
6. **Cost per keystroke.** `docs/follow-ups.md` already lists that every keystroke redraws all six math
   boxes (median 7.6 ms, p90 46 ms, dev build). A seventh box and five year rows add to that, so the
   card is drawn from one engine evaluation per input change, not one per slider stop, and measured.
7. **A wizard follow-up the card must not repeat.** `model-tool.ts:885`'s early return skips
   `onResult`, so math boxes keep the last year's rows. The card must clear on that path.
8. The old "wizard Task 4" and "Task 7" references are gone; the wizard is built.

Not checked: the built site in a browser, or the full test run. This is a design review.

## Success tests (the designer's proposal)

1. For the example inputs the card's numbers equal a hand calculation in the test (like the wizard
   plan's 315 / 483 pins): the payment, the cap, the no-supplemental case and the over-the-cap case,
   at slider 2034.
2. The phase-in: at stops 2030–2033 the payment equals formula payment + share × gap, with the shares
   0.80 / 0.60 / 0.40 / 0.20, checked by hand in the test; at 2034 it equals the formula payment.
3. The price series: `fiscalYearIndex` returns 132.00075 for FY2025 and 136.416 for FY2026 from the
   stored quarterly data (the values computed above); FY2027 returns null; `restate` rounds up
   ($15,033 → $15,536); the import reproduces the BEA 2026Q3 value 142.997; the warehouse validator
   accepts the new file.
4. Every card number traces to a node, and the price series' source and last quarter are shown.
5. Current-law outputs and all existing goldens are unchanged.
6. With any foundation parameter unverified, the card shows no number.
7. Every omission above is named on the card in plain words, with its direction.

## Tests and checks the builder runs

Root `npm run typecheck`, `npx vitest run`, `cd site && npm run build && npm run check && npm run
check:seo`; `npm run build:data` if generated data changes; `npm run deflator:import` against the saved BEA file; a real-browser look at the card and the slider at
desktop and phone width (keyboard use, no sideways scroll). The DOM has no automated tests (repo convention).

## Calls I made (the owner can overrule any)

- The slider opens on 2034 (fewest inputs); reading earlier years needs the FY2025 spending box.
- A five-year strip under the slider, so the change shows without sliding.
- Re-fetch the statute snapshots for §§ 4001, 4011, 5401 and 5402 with `npm run vt:fetch -- <url> --out
  <dir>`, and cite Act 170 Secs. 77, 80, 81 and 82 directly, before drafting the worksheet. The
  countersignature stays the owner's.
- The price series comes from BEA directly (public domain; FRED is not used); a Vermont fiscal year
  is the July–June average of four quarters; "today's dollars" is the latest full fiscal year.
- The card works in today's dollars, so there is no price-growth assumption box.
- Other measures use the series in a follow-on PR (a spending-history toggle as the pilot), not in this
  build.
- Parameters in `fy2030-foundation.yaml`; `fy2027.yaml` untouched.
- Spending box = today's budget, a labeled stand-in for the payment's comparator.
- Over the cap: show the capped amount and a plain line.
- One new `StepKey` (`compare`); no new wizard step. Both tests that pin the six keys change.
- Small engine additions with tests, no existing value changes: the shared divisor; a lower-limit mark
  on parameters; a `lesserOf` builder (the engine has `greaterOf` and an `Op` of `'min'` but no builder
  for it) and a "smaller of" operator and a `data` term kind (a price-series value with its source and
  "as of" quarter) in the wizard's formula model, which has neither.
- Hold-harmless left out (it needs the prior year's weighted membership under the new weights).
- The wizard is on `main`, so phase 1 can be built whole: engine, series, import, then the card and
  slider.

## Still open (my defaults stand unless the owner says otherwise)

1. The four readings listed under "Readings of the law this needs". The owner countersigns them with
   the parameters.
2. Which other measures should get "today's dollars" first. Default: the spending history, in a
   follow-on PR.
3. (Decided.) Old districts' FY2025 figures are summed, with the guard rails above.
4. The card shows both phase-ins as the law writes them, so FY2030 reads mostly like today's rate.
   Default: show it as written, with one plain sentence saying why.

## What's left to the builder

File names beyond the ones above, the DOM and CSS of the card, the exact plain-language copy (5th
grade), the lower-limit mechanism, the order of work.
