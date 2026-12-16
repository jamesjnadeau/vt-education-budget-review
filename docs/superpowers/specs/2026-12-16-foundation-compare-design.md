# Foundation formula in the what-if tool — design

Status: **draft for the owner's approval, 2026-12-16.** Nothing is built.
Builds on `docs/superpowers/specs/2026-12-16-model-wizard-design.md` and its plan (the wizard is
partly built on `feat/model-wizard`; this branch is stacked on it). Statute quotes below come from
the snapshots in `model/statute/2026-07-29/` (the "effective July 1, 2028 if contingency met"
versions), not from memory.

## Intent

The owner asked: can the what-if tool model what the foundation formula would do to budgets? Today it
cannot. `model/src/foundation.ts` is a stub that nothing calls (checked: no caller outside the file,
and no mention on `/model/` or `/combiner/`).

The owner's shape for it:

1. A **secondary compare view at the end of the current formulas**: after the reader's rate under
   today's rules, a second block shows what the foundation formula would do for the same inputs.
2. Later, foundation as a **selectable mode** "like the others" (the year / mode choices on the
   Start step), so a reader can model it fully.
3. A **separate page** (`/model/foundation/`) is wanted "in the future". Nothing in 1 or 2 may make it
   hard.

The owner has not said what a resident should learn from a foundation run. The success tests below
are the designer's proposal.

## Decisions the owner made

1. Approach B: ship the compare card first, the selectable mode second; keep a separate page possible
   (call it C) for later.
2. The phase-1 card uses **the boxes the page already asks for, plus ranges** for what it doesn't
   know. It does not add a second input group. The payment it shows is an **"at least"** figure.
   The full set of counts belongs to phase 2.

## What the statute text on file says (it changes the old stub)

Each point is read from the snapshot named. Re-read before building; a later act could change any of
it.

1. **The base amount is $15,033, not $6,800.** `16-vsa-4001.txt` § 4001(16): "Base amount" means
   $15,033.00 per pupil, adjusted each year by the NIPA implicit price deflator from fiscal year 2025,
   rounded up to a whole dollar. § 4001(17) and § 4010(f): the educational opportunity payment is
   the **base amount × weighted long-term membership**. The **$6,800** is the **categorical base
   amount** (§ 4011(b), § 4001(13)), used for adult-education and similar categorical grants. The
   repo's `foundation.base_amount` (range 6,800–7,000, in `fy2027.yaml`) cites the pre-2028 text and
   the pre-2028 price index. It models the wrong figure for this purpose, and it was countersigned
   (2026-08-01). Cross-check, computed: AOE's FY2027 statewide LTWADM sheet total is 141,361.77; × $15,033
   is about $2.125 billion; × $6,800 is about $0.961 billion. The LTWADM there uses today's weights, so
   this is only a scale check. Comparing the larger figure with the Education Fund's size is a task
   in the plan.
2. **Different weights** (§ 4010(d), post-2028): prekindergarten −0.54; poverty (at or below 185% of
   FPL) 1.02; English learners by proficiency level 2.11 / 1.41 / 1.20 / 0.12; newcomer or SLIFE
   0.42; special education by category 0.79 / 1.89 / 2.49. There are **no grade 6–8 or 9–12 weights
   and no sparsity or small-school weights.** Small and sparse support becomes grants under § 4019
   (the repo already has a small/sparse module; this design does not touch it). The hold-harmless
   floor (96.5%) is still there. § 4010(h) says weights and base amount are to be reviewed by Jan 1,
   2026 and every fifth year; nothing on file shows the Legislature adopting new ones.
3. **Two taxes, not one.** § 5402(a): a statewide education tax, **rate set each year by act** (if
   the Legislature does not act, 110% of last year's). § 5402(b)(1): billed as that rate **divided by
   (the town's CLA ÷ the statewide adjustment)**, the same divisor the engine already uses
   (`billedHomesteadRate` in `tax.ts`). § 5402(f): a **supplemental district spending tax**, rate =
   (per-pupil supplemental spending ÷ the supplemental district spending yield), then divided by the
   same CLA divisor. § 5401(22): supplemental spending is what voters approve **above** the
   educational opportunity payment, and for a district that is not an interstate district it may not
   exceed **5% of (base amount × long-term membership)**. § 5401(23): the supplemental yield is the
   revenue per long-term-membership unit that a $1.00 rate would raise in the **lowest-taxing-capacity
   district**, times the statewide adjustment.
4. **Under this system a town's own budget does not set its statewide rate.** Only the supplemental
   part moves with the budget. This is the point residents most need explained.

## Goals

- For the reader's current inputs, show the foundation-system homestead rate as a **band**, beside the
  current-law rate, with the difference.
- Every number in the card is drawn from the engine's calculation tree and shows its source, as the
  wizard promises. No second copy of the math.
- Say plainly what is left out and which way each omission pushes the answer.
- Keep the engine and card logic free of the wizard shell so a later `/model/foundation/` page can
  reuse them (phase C).

## Non-goals

- No change to current-law values, parameters, goldens or any existing node. Current-law rates for
  the same inputs stay identical.
- Not modeling: special education counts (phase 1), the hold-harmless floor, categorical grants,
  the small/sparse grants, transportation reimbursement, the transition years before 2028, the
  construction aid. The card's "what this leaves out" line lists them.
- No new data sources for statewide grand list totals; the statewide rate is an assumption band.
- Not building the selectable mode or the separate page in phase 1.

## Anti-goals

- A single confident foundation number. Every foundation figure is a band, an "at least" or a "no
  more than", and is labeled **contingent on Act 73**.
- A foundation payment built on the $6,800 figure, or on the current-law weights.
- A card that appears with numbers when a parameter it rests on is unverified. The engine's rule
  (a node cannot carry a value if anything under it is unverified) holds; the card shows "not
  checked yet" instead.
- Leaving out the supplemental tax and calling the result "the foundation rate".
- Public words above a 5th-grade reading level (AGENT.md), with the load-bearing terms glossed.

## Approaches considered

- **A. One wizard with two paths** (a foundation path with its own steps). Rejected for phase 1: needs
  per-mode step lists in the shell and the full input group. It is where phase 2 goes.
- **B. Compare card first, mode second.** (picked) The card ships on the Result step with the engine
  pieces the mode will reuse.
- **C. A separate `/model/foundation/` page.** Wanted later. Phase 1 keeps the engine module and the
  card renderer independent of the wizard so C is a new page, not a rewrite.

## Design, phase 1: the compare card

### Engine: `model/src/foundation-payment.ts` (new; `foundation.ts` stays)

Builds, from the same boxes the page already reads, a calculation tree:

1. **Foundation weighted membership, at least**: long-term membership (the existing node) +
   prekindergarten adjustment (prek pupils × −0.54) + poverty count × 1.02 +
   English-learner count × the EL weight, where the EL weight is a **range** (0.12 to 2.11, from the
   level weights; the page doesn't ask for levels). **Special education is left out**, so this is a
   lower bound. No grade, sparsity or small-school weights.
2. **Foundation payment** = base amount × (1). Base amount is the statutory $15,033 as the lower end;
   the upper end is open (see "Open for the owner").
3. **Statewide part of the bill** = statewide rate ÷ (CLA ÷ statewide adjustment), using the existing
   town nodes. Statewide rate = the assumed band (0.9–1.1, a placeholder from the old stub; labeled as
   ours, not the Legislature's).
4. **Supplemental part**: supplemental spending = the greater of 0 and (education spending box − (2)),
   capped at 5% × base × long-term membership; supplemental rate = (supplemental spending ÷
   long-term membership) ÷ supplemental yield (a new assumed band), ÷ the same CLA divisor. A district
   whose budget is under its payment has no supplemental tax.
5. **Foundation-system billed rate** = (3) + (4), as a band; the card also shows the current-law billed
   rate (the existing node) and the difference.

The direction of each omission matters and the card says it: leaving out special education makes the
payment smaller, so the supplemental part reads as **at most**; the total band therefore has a floor at
the statewide part alone.

New parameters (all `contingent: true`, with citations from the snapshots): `foundation.base_amount`
(corrected to § 4001(16)), `foundation.categorical_base_amount` ($6,800, kept so the old value isn't
lost, unused by the card), the post-2028 weights in the list above, `foundation.supplemental_cap_share`
(0.05), `foundation.supplemental_yield` (assumed band, seeded from the current property yield as a
labeled placeholder). The existing `foundation.statewide_homestead_rate` band stays, with its basis
reworded. The **year picker is not the foundation's year**: the card reads the `foundation.*`
parameters (today only `fy2027.yaml` has any; `fy2025` and `fy2026` have none; example mode has none and
needs synthetic ones labeled SYNTHETIC) and states "the rules as written, with your counts and
spending".

### The card

A block inside the Result panel, below the current rate (the wizard's Result panel with its `#summary`
and "Show the work"). Draws rows with the wizard's formula model (`stepRows`, `FormulaRow`), under a new
`compare` step key. Text sketch (words placeholder, numbers not real):

```
If Act 73's foundation formula took effect      (not law yet: the Legislature has not set these numbers)
  Today's rules              $X.XX per $100
  Foundation formula         $A.AA – $B.BB per $100
     the statewide part      $a.aa – $b.bb   (rate the Legislature picks, ÷ your appraisal ratio)
     your district's extra   $0.00 – $c.cc   (spending above what the State pays, at most)
  The State would pay your district at least  $P   (you plan to spend $S)
  Left out: special education counts, hold-harmless, grants for small and sparse schools.
```

Blank boxes give "—" with the same plain "needs" lines the wizard uses. Nothing in the card writes to
any box.

### Engine ranges (builder must handle)

`node.ts` propagates ranges by evaluating corners of independent inputs. The base amount appears twice
(payment, and the 5% cap) and the payment feeds the supplemental part, so the inputs are **not
independent** and corner evaluation over-approximates. The builder either computes the card's bounds
with explicit low/high passes (then checks them against the nodes) or extends the engine; the choice is
theirs, and a test must show the band is not narrower than a brute-force sweep over the ranges.
`InputEstimate.lowerLimit` exists for "the real value may be higher"; the open-ended "at least" needs
the same idea for a payment node.

### Re-signing

Changing `foundation.base_amount` and adding weights changes countersigned parameters. New and changed
parameters carry **`verified: false`** until the owner countersigns them against the snapshots, via
`scripts/signoff-worksheet.mjs` (skill `vt-parameter-signoff`). Until then the card shows "not checked
yet" and no number. The builder prepares the worksheet; the signature is the owner's.

## Design, phase 2: the selectable mode (outline; its own plan later)

- A Start-step choice: "How Act 73's foundation formula would work" next to the year choices. The shell
  needs **per-mode step lists** (the wizard plan fixes seven steps; this makes the list depend on a
  mode). The students steps change: grade counts (prek and K-12 only), poverty, EL by level, newcomers,
  disability by category (the inputs phase 1 left out). Spending becomes optional (used for the
  supplemental part).
- The same engine module; the card turns into the main result, with the current-law rate as its
  compare.
- Needs: the extra counts for a district, which are not in the repo. "Load a district" would fill what
  AOE publishes and leave the rest blank, with blanks staying "unknown".

## Keeping C open (separate page, later)

- The engine module and a pure `foundationRows(ctx, inputs)` for the card sit in files with no import
  from `wizard/shell.ts`. A later page passes its own boxes.
- Tag keys use one new `StepKey` value, `compare` (the `STEP_KEYS` union and its tests gain it). The
  Result panel hosts the card; `WIZARD_STEPS` stays seven entries.

## Success tests (the designer's proposal)

1. For the example inputs the card's numbers equal a hand calculation written in the test (like the
   wizard plan's 315 / 483 pins), including the 5% cap, the no-supplemental case and the "over the cap"
   case.
2. Every card number traces to a node; the band is never narrower than a brute-force sweep.
3. Current-law outputs and all existing goldens are unchanged.
4. With any foundation parameter unverified, the card shows no number.
5. Every omission is named on the card, in plain words.

## Tests and checks the builder runs

Root `npm run typecheck`, `npx vitest run`, `cd site && npm run build && npm run check &&
npm run check:seo`; `npm run build:data` if generated data changes; a real-browser look at the card at
desktop and phone width. The DOM has no automated tests (repo convention).

## Calls I made (the owner can overrule any)

- The card shows a band for the statewide rate from the old stub's 0.9–1.1, labeled as a placeholder.
- The supplemental yield is an assumed band seeded from the current property yield, labeled as ours.
- Hold-harmless is left out of phase 1 (it needs the prior year's weighted membership under the new
  weights, which we don't have).
- The year picker and the foundation parameters are decoupled, as described.
- One new `StepKey` (`compare`); no new wizard step.
- Phase 1 engine pieces can be built before the wizard's Result panel exists; the card itself waits
  for wizard Task 7.

## Open for the owner

1. **Upper end of the base amount.** The statute gives $15,033 as the FY2025-based figure and an
   inflation adjustment from the BEA deflator through the target year. We can source the BEA series, but
   no deflator is in the repo. Until then: show the lower end only ("at least"), or build a labeled
   projection? (designer's lean: lower end only in phase 1.)
2. **Countersigning** the corrected `foundation.base_amount` and the new weights.
3. Whether the statewide-rate band (0.9–1.1) should stay at all now that the base is about 2.2 times
   what it assumed; with a base this size, the old band's basis may no longer hold.

## What's left to the builder

File names beyond the engine module, the formula rows' DOM and CSS, the exact plain-language copy (5th
grade), how the bounds are computed (above), the order of work.
