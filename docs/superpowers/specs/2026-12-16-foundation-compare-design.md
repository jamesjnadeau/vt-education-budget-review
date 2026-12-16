# Foundation formula in the what-if tool — design

Status: **draft for the owner's approval, 2026-12-16** (revised after the builder check). Nothing is
built. Three questions are open for the owner (see "Open for the owner"); the design below follows
my recommended answer to each and marks where.
Builds on `docs/superpowers/specs/2026-12-16-model-wizard-design.md` and its plan (the wizard is
partly built on `feat/model-wizard`; this branch is stacked on it).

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
2. The phase-1 card uses **the boxes the page already asks for**, not a second input group. What the
   page can't know is left out and named, so the payment it shows is an **"at least"** figure. The
   full set of counts belongs to phase 2.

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
   (txt:6978–6994) sets it at **10% in FY2030–2034, 9% in 2035, 8% in 2036, 7% in 2037, 6% in 2038**;
   the statute's 5% applies from FY2039.
6. **A four-year phase-in.** Act 170 Secs. 80 and 82 (txt:6909–7036): in FY2030–2033 the district's
   payment and its homestead rate equal the formula's figure **plus a share of a "transition gap"**
   (0.80, 0.60, 0.40, 0.20). The gap is the district's FY2025 spending (inflated) minus its formula
   payment, for the payment; and the district's FY2029 homestead rate minus the uniform FY2030 rate,
   for the rate. So the first four years are mostly the old numbers. The page cannot compute the gap
   (it has no FY2025 spending or FY2029 rate for a district).

## Goals

- For the reader's current inputs, show what the foundation formula's own arithmetic gives **once the
  phase-in is over (fiscal year 2034, the first year without it)**, next to the current-law rate.
- Every number in the card comes from the engine's calculation tree and shows its source, as the
  wizard promises. No second copy of the math.
- Say plainly what is left out and which way each omission pushes the answer.
- Keep the engine and card logic free of the wizard shell so a later `/model/foundation/` page can
  reuse them (phase C).

## Non-goals

- No change to current-law values, parameters, goldens or any existing node.
- Not modeled in phase 1, and each named on the card with the direction it pushes: special education
  counts and the newcomer weight (raise the payment); the hold-harmless floor; the FY2030–2033
  phase-in (Secs. 80 and 82); the small and sparse school grants; legacy debt and construction costs
  (outside the cap); the income-based homestead exemption; categorical grants; transportation.
- No statewide grand list data; no price-index projection.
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

## Design, phase 1: the compare card

### Parameters

New file `model/parameters/fy2030-foundation.yaml`, the same pattern as `fy2030-small-sparse.yaml`
(the year picker already ignores suffixed files via `MAIN_FORMULA_FILE` in `model-tool.ts`). The
page merges its keys into a copy of the active parameter set, so one engine context serves both
systems. The statewide adjustment and the yields come from the year the reader picked, and the card
says so. `fy2027.yaml` and `foundation.ts` stay as they are; the old `foundation.*` keys there are
marked superseded in `docs/parameter-verification.md` (which still describes the old base). Whether to
delete them is the builder's call, and deleting countersigned keys needs the owner's say.

Keys, all `contingent: true`, each with a citation to the snapshot or Act 170 section it was read from:
`foundation.base_amount` (15,033, FY2025 dollars, treated as the **lowest** the amount can be);
`foundation.categorical_base_amount` (6,800; kept so the old figure isn't lost; unused by the card);
the § 4010(d) weights above; `foundation.supplemental_cap_share` (0.10, the FY2030–2034 figure, with
the schedule in the note); `foundation.statewide_rate_assumed` (see Open for the owner).

### Engine: `model/src/foundation-payment.ts` (new)

1. **Foundation weighted membership, at least** = long-term membership (the existing node) + prek
   pupils × −0.54 + poverty count × 1.02 + English-learner count × 0.12 (the **lowest** EL weight, the
   page doesn't ask for levels). No grade, sparsity or small-school weights. Special education and the
   newcomer weight are left out, so this is a lower bound.
2. **Foundation payment, at least** = base amount (the lower limit, $15,033) × (1). Because the real
   base is inflated from FY2025, it is higher still.
3. **Statewide part of the bill** = the assumed statewide rate ÷ (CLA ÷ statewide adjustment). The
   divisor is built **once** and shared (`billedHomesteadRate` today makes its own CLA input node; the
   builder adds a way to reuse it so there is one node on the `cla` box).
4. **Supplemental spending** = the lesser of (the greater of 0 and (the education spending box −
   payment)) and (cap share × base amount × long-term membership). The spending box is today's
   budget, used as a labeled stand-in (the statute's "education spending" is repealed at the switch).
   If the budget is over what the cap allows, the card shows the capped amount and says "this is more
   than the law lets voters approve; construction costs and old building debt are not counted in the
   cap". Both the payment and the base are lower bounds, so supplemental spending reads as **at most**.
5. **Supplemental rate** = (supplemental spending ÷ long-term membership) ÷ the supplemental yield ÷
   the shared divisor. Shown only when the reader supplies a yield (Open for the owner, Q3).
6. **Foundation-system billed rate** = (3) + (5), beside the current-law billed rate and the
   difference; shown when both parts can be computed.

### The card

A block inside the Result panel, below the current rate. It draws rows with the wizard's formula model
(`stepRows`, `FormulaRow`) under one new `StepKey`, `compare`. `compare` goes last in `STEP_KEYS`, is
**not** one of the seven `WIZARD_STEPS` entries, and the two tests that pin the six keys
(`model/src/tags.test.ts` and wizard Task 4's `steps.test.ts` plan) are updated. Text sketch (words
placeholder, numbers not real):

```
How the foundation formula would work once its phase-in ends   (not law yet; Act 73 as Act 170 changed it)
  The State would pay your district at least  $P     you plan to spend $S
  Spending above that, at most                $E     (law limit: $L)
  The statewide part of your rate             $a.aa  (if the statewide rate is $R: you can change this)
  Your district's extra part                  $c.cc  (needs a "yield"; type one to see it)
  Today's rules  $X.XX      Foundation formula  $A.AA     Difference  $D.DD
  Left out: special education and newcomer counts (would raise the payment), the four-year phase-in,
  the small and sparse school grants, building debt, and the homestead income exemption.
```

Blank boxes give "—" with the plain "needs" lines the wizard uses. Nothing in the card writes to a box.

### Ranges and "at least"

Phase 1 has **no ranged inputs**: the base, the EL weight and the cap are single numbers, each chosen to
be the lowest the law allows, so the card's direction comes from the words "at least" and "at most".
`input()` in `node.ts` always sets `range: null` and the parameter schema requires a numeric `high`, so
an open-ended "at least" cannot be stored as a range. The builder adds a way to mark a parameter as a
lower limit (the existing `InputEstimate.lowerLimit` is on inputs only) and a test that the card's
labels follow it. If a later change adds ranged inputs, `node.ts`'s corner evaluation is exact only when
no ranged input feeds the result twice; a test comparing against a full sweep stays in the plan.

### Re-signing and the unverified-parameter rule

New parameters carry `citation.verified: false` until the owner countersigns them (via
`scripts/signoff-worksheet.mjs`, skill `vt-parameter-signoff`). The card must show **no number** while any
parameter under it is unverified. Watch for: `node.ts` (lines 185–196) deliberately lets a parameter with
a null value and a range **with a central value** carry an estimate even when unverified. So do not store
these as ranged-with-central estimates; use the lower-limit mark above. A test must show that flipping any
one parameter to unverified blanks the card. Live modes therefore show "not checked yet" until the
owner signs; example mode (needs SYNTHETIC foundation parameters, the same way `exampleParameters` has
for the rest) shows numbers now. Adding the new file does not change the year picker's current-law
FY2027 label (it counts only the main file).

## Design, phase 2: the selectable mode (outline; its own plan later)

- A Start-step choice for the foundation formula. The shell needs **per-mode step lists**. The student
  steps change: prek and K-12 counts, poverty, EL by level, newcomers, disability by category. Spending
  becomes optional (the supplemental part). The same engine module; the card becomes the main result,
  with current law as its compare. "Load a district" fills what AOE publishes and leaves the rest
  blank. Whether to model the FY2030–2033 phase-in is decided then (it needs FY2025 spending and the
  FY2029 rate). Unions and towns in more than one district: one district and the page's one CLA box,
  with a note, until phase 2 (the supplemental tax is set per district then billed at each member
  town's CLA; § 5402(e) blending is repealed at the switch).

## Keeping C open (separate page, later)

- The engine module and a pure `foundationRows(ctx, inputs)` sit in files with no import from
  `wizard/shell.ts`; a later page passes its own boxes.

## Success tests (the designer's proposal)

1. For the example inputs the card's numbers equal a hand calculation in the test (like the wizard
   plan's 315 / 483 pins): the payment, the cap, the no-supplemental case and the over-the-cap case.
2. Every card number traces to a node.
3. Current-law outputs and all existing goldens are unchanged.
4. With any foundation parameter unverified, the card shows no number.
5. Every omission above is named on the card in plain words, with its direction.

## Tests and checks the builder runs

Root `npm run typecheck`, `npx vitest run`, `cd site && npm run build && npm run check && npm run
check:seo`; `npm run build:data` if generated data changes; a real-browser look at desktop and phone
width. The DOM has no automated tests (repo convention).

## Calls I made (the owner can overrule any)

- The card models the formula once the phase-in is over, with the FY2030–2034 cap (10%). It names the
  phase-in as left out. (This is Q1's recommended answer.)
- Re-fetch the statute snapshots for §§ 4001, 4011, 5401 and 5402 with `npm run vt:fetch -- <url> --out
  <dir>`, and cite Act 170 Secs. 77, 80, 81 and 82 directly, before drafting the worksheet. The
  countersignature stays the owner's.
- Parameters in `fy2030-foundation.yaml`; `fy2027.yaml` untouched.
- Spending box = today's budget, as a labeled stand-in for the payment's comparator.
- Over the cap: show the capped amount and a plain line.
- One new `StepKey` (`compare`); no new wizard step. Both tests that pin the six keys change.
- The shared divisor, and a lower-limit mark on parameters, are small engine additions with tests; no
  existing value changes.
- Hold-harmless left out (it needs the prior year's weighted membership under the new weights).
- Phase 1 engine pieces can be built before the wizard's Result panel exists; the card itself waits for
  wizard Task 7.

## Open for the owner (recommended answers; the design above follows them)

1. **Which law and year does the card model?** Recommended: the formula once the phase-in ends (first
   year FY2034, cap 10%), with the phase-in named as left out. Otherwise: FY2030, which needs a
   district's FY2025 spending and FY2029 rate the page doesn't have.
2. **The base amount.** Recommended: $15,033 in FY2025 dollars as a lower limit ("at least"); no
   price-index projection in phase 1. The BEA deflator is not in the repo.
3. **Rates.** Recommended: always show dollars (the payment, the spending above it, the legal limit).
   Show rates only with an assumption the reader can change: the statewide part starts at **today's
   base homestead rate** (`tax.homestead_base_rate`, in law today) and is labeled as a what-if; the
   supplemental part starts **blank** until the reader types a "yield". Drop the old 0.9–1.1 band: its
   basis was set against the wrong base amount, and a seed from today's property yield would be the
   wrong kind of number (today's is per weighted pupil, statewide; the foundation yield is per
   unweighted pupil in the lowest-capacity district).

## What's left to the builder

File names beyond the ones above, the DOM and CSS of the card, the exact plain-language copy (5th
grade), the lower-limit mechanism, the order of work.
