# Golden tests

Fixtures that check the engine against figures the State of Vermont has already published.

**Six fixtures reproduce the Tax Department's FY2027 rates, six its FY2026 rates, and seven
its FY2025 rates.** Thirteen of the nineteen are Act 84 transition districts. Each is listed
below with what it proves and what it does not.

## Why these matter more than the unit tests

The unit tests in `../src/engine.test.ts` prove the arithmetic is right *given* a set of
weights. They run against deliberately arbitrary weights and cannot tell you whether the
weights, or the structure they are plugged into, match Vermont law. A suite of passing unit
tests is entirely compatible with publishing confidently wrong numbers.

Golden tests close that gap by requiring the engine to reproduce the State's own published
figures, for real districts, to within rounding.

"Our model reproduces the state's published figures, and here are the tests" is the strongest
credibility claim this project can make. It is also the one claim that cannot be made
prematurely — which is why the harness fails the build if any parameter file declares itself
verified while no fixture in this directory passes.

## The fixtures

| Fixture | Shape | Proves | Does not prove |
|---|---|---|---|
| `ud-champlain-valley-56-fy2027.yaml` | Five-town union district, decrease $0.17 | The FY2027 property yield ($9,401, 2026 Acts No. 169, Sec. 1(1)), the FY2027 transition share (0.60) divided by the FY2027 statewide adjustment (0.7033), and five billed rates | Anything about weighted membership |
| `ud-addison-central-55-fy2027.yaml` | Seven-town union district, decrease $0.13 | The same, with seven billed rates | — |
| `ud-harwood-60-fy2027.yaml` | Six-town union district, decrease $0.09 | The same, for a mid-sized decrease | Fayston's billed rate, left out (CLA ÷ SA rounding) |
| `ud-washington-central-92-fy2027.yaml` | Five-town union district, not on the worksheet | The plain FY2027 chain with no transition, and five billed rates | — |
| `town-burlington-fy2027.yaml` | Town district, not on the worksheet | The plain chain for the largest district by pupils | — |
| `town-colchester-fy2027.yaml` | Town district, decrease $0.08 | The FY2027 transition for a town district, with its billed rate | — |
| `ud-slate-valley-62-fy2026.yaml` | Six-town union district, CLAs from 0.60 to 1.04, one town reappraised | Per-pupil spending, the § 5401(13)(A) spending adjustment, the § 5402(a)(2) equalized rate, and six § 5402(b)(1) billed rates from one district rate, using the FY2026 property yield and statewide adjustment | Anything about weighted membership |
| `town-marlboro-fy2026.yaml` | Single-town district $429 per pupil **over** the excess spending threshold | The § 5401(12) excess spending rule, the reimplemented Act 183 base ($13,497 × 1.18), and that the overage goes into the numerator | Same |
| `ud-addison-central-55-fy2026.yaml` | Seven-town union district with an Act 84 transition decrease of $0.13 | The transition (2024 Acts No. 84, Sec. 3, as amended by Act 183, Sec. 16): 80 percent, divided by the statewide adjustment, rounded to three places, off the equalized rate, then seven billed rates | That the three-place rounding is statute (it is the Department's convention) |
| `ud-champlain-valley-56-fy2026.yaml` | Five-town union district, decrease $0.17 | The same, for a larger decrease, with four billed rates | Williston's billed rate, left out (CLA ÷ SA rounding) |
| `ud-mt-abraham-61-fy2026.yaml` | Four-town union district, decrease $0.02 | The same, for a small decrease, with four billed rates | — |
| `town-colchester-fy2026.yaml` | Single-town district, decrease $0.08 | The same, for a town district | Its billed rate, left out (CLA ÷ SA rounding) |
| `ud-slate-valley-62-fy2025.yaml` | The same six towns, FY2025 | The FY2025 property yield ($9,893, 2024 Acts No. 183, Sec. 2(1)), no statewide adjustment, and the suspended excess spending penalty (2022 Acts No. 127, Sec. 8(a)) | Anything about weighted membership |
| `ud-addison-central-55-fy2025.yaml` | Seven towns, decrease $0.13 | The first transition year: the whole decrease, not divided by a statewide adjustment | Cornwall's billed rate, left out (the Department rounds an intermediate step) |
| `ud-champlain-valley-56-fy2025.yaml` | Five towns, decrease $0.17 | The same, for a larger decrease | — |
| `ud-mt-abraham-61-fy2025.yaml` | Four towns, decrease $0.02 | The same, for a small decrease | — |
| `town-colchester-fy2025.yaml` | Town district, decrease $0.08 | The same, for a town district, with its billed rate | — |
| `town-marlboro-fy2025.yaml` | Town district spending $16,673 per pupil | That the engine computes a rate with no statewide average when the penalty is suspended (`tax.excess_spending_suspended`) | That Marlboro was over a threshold in FY2025: none was set |
| `town-stratton-fy2025.yaml` | Town district, decrease $0.14 | The $1.00 floor (Act 84 Sec. 3(d)): 1.00 − 0.14 is held at 1.00 | — |

Slate Valley and Marlboro are not on AOE's worksheet and carry an explicit decrease of 0 with
that as the source.

**The FY2025 join.** AOE's FY2025 spending tab and the Tax Department's FY2025 rate table
(`warehouse/aoe-edspend/fy2025.yaml`, `warehouse/tax-rates/fy2025.yaml`) match one-to-one
for 90 districts. With the Act 183 yield of $9,893, no excess spending and each district's
Act 84 decrease, 86 of the 90 reproduce the published district rate to the fourth place. All
192 of their billed town rates are the district rate ÷ CLA. With the 9,846 the file carried
before 2026-11-29, 2 of 90 reproduced. The four that do not are Canaan and Northeast Kingdom
Choice (Essex North; Act 183 has FY2025 provisions for Canaan and its tuition towns, not
yet read) and Ferdinand and Somerset (very small towns, both published at $1.00; the cause has not been read).
None of the four has a fixture.

**The FY2027 join.** There is no AOE spending workbook for FY2027 on file, so education
spending comes from the AOE "Three Prior Years Comparisons" form in each district's own
budget (`warehouse/su-*/fy2027-warned.yaml`), pupils from AOE's `FY27 LTWADM.xlsx`
(`warehouse/aoe-weighting/fy2027.yaml`), and rates from the Tax Department's FY2027 table
(`warehouse/tax-rates/fy2027.yaml`). Fifteen budget records were joined to a single district
by hand (the rest are multi-district supervisory unions or an interstate district and were
not tried). With the Act 169 yield of $9,401, the 0.7033 statewide adjustment and each
district's Act 84 decrease at the FY2027 share of 0.60, 11 of the 15 reproduce the published
district rate to the fourth place: Burlington, Colchester, South Burlington, Winooski,
Champlain Valley, Addison Central, Essex Westford, Washington Central, Harwood, Maple Run
and Mill River. That a budget printed before the vote reproduces the rate is the evidence
that its spending line did not change. The four that do not: Springfield and Slate Valley
(their March budgets failed and smaller ones passed on revote, so the record holds the wrong
budget), and Mt. Abraham and Hartford (cause not read). Six of the eleven have fixtures.

All the district fixtures take AOE's published long-term weighted ADM as an input
(`weighted_membership_published`) rather than recomputing it from raw ADM. They therefore test
the tax chain from the State's pupil count onward and say nothing about the membership engine.
A membership fixture needs AOE's weighted long-term membership report with its grade-band
inputs, which is not yet on file.

### What the joins found

Joining AOE's FY2026 spending workbook with the Tax Department's FY2026 rate table, town by
town, the plain chain reproduced the district rate to four places for 51 of the 97 districts
that match one-to-one. For 42 of the rest the published rate was lower. That was the Act 127
tax-rate transition. It has since been read from 2024 Acts No. 84 and No. 183, snapshotted
under `../statute/2026-10-22/`, and implemented. With each district's FY2025 decrease taken from
AOE's worksheet, 86 of 97 now reproduce. The 11 that do not are listed with likely causes in
[`../../docs/act-127-transition.md`](../../docs/act-127-transition.md).

Two smaller findings from the same join, both already acted on:

- `tax.statewide_adjustment` in `../parameters/fy2026.yaml` was 0.703, the FY2027 figure. The
  FY2026 table prints 0.7236 on every row. Corrected, cited to the table, and countersigned
  with the rest of FY2026 on 2026-11-25.
- The Tax Department rounds CLA ÷ SA to four places before dividing. Dividing by the unrounded
  quotient reproduces only 150 of 260 published homestead rates to the fourth place; dividing
  by the rounded column reproduces all 260. The engine divides unrounded, so the fixtures allow
  one unit in the fourth place and say so.

## LTWADM reproduction is not a fixture

The FY2026 per-district reproduction of AOE's LTWADM (all 122 districts, single-year
method) lives in `tools/src/ltwadm-gate.test.ts`, which reads
`warehouse/aoe-weighting/fy2026.yaml`. It is deliberately not a set of fixtures here, so it
does not count toward the goldens publication gate. The two-year method's statewide figure
is 142,231.59.

## Fixture format

One YAML file per district-fiscal-year, named `<entity-slug>-fy<year>.yaml`. The passing
fixtures above are the reference; the shape is:

```yaml
entity: ud/example-55
fiscal_year: 2026

# Where the state's figures came from. Not optional: a golden test whose expected
# values have no provenance is just a second copy of our own arithmetic.
source:
  publisher: Vermont Agency of Education and Vermont Department of Taxes
  document: "which workbook, which tab, which intake artifact"
  url: https://tax.vermont.gov/...
  retrieved: "2026-10-22"
  retrieved_by: who

inputs:
  # EITHER the State's published weighted membership, used as the divisor directly...
  weighted_membership_published: 0
  # ...OR raw ADM by grade band and the demographic inputs, to test the membership engine:
  # adm_years:
  #   - { fiscal_year: 2025, prekindergarten: 0, kindergarten_through_5: 0, grades_6_through_8: 0, grades_9_through_12: 0 }
  #   - { fiscal_year: 2026, ... }
  # state_placed_fte: 0
  # poverty_185_fpl: 0
  # english_learners: 0
  # persons_per_square_mile: 0
  # small_schools: []
  education_spending: 0
  statewide_average_per_pupil: 0      # the Secretary's determination, for excess spending
  # FY2026-FY2029: the district's FY2025 Act 84 decrease, from AOE's worksheet
  # (0 with that as the source when the district is not listed). Required in those years.
  act84_transition:
    fy2025_rate_decrease: 0
    source: "which worksheet row"
  towns:
    - { town: town/example, cla: 0.0 }

# What the state published. The engine must reproduce these.
expected:
  weighted_membership: 0              # checked only when adm_years is given
  per_weighted_pupil: 0
  equalized_homestead_rate: 0         # the Tax Department's "District Rate"
  town_rates:
    - { town: town/example, billed_rate: 0 }

tolerance:
  # Absolute: |engine - published| <= tolerance. Published figures are rounded,
  # so state the tolerance explicitly rather than letting a loose default hide
  # a real disagreement.
  weighted_membership: 0.01
  rates: 0.0001

# Only when the engine is known not to reproduce the rates and the reason is
# understood. The rate assertions then run as expected failures: the suite stays
# green while the gap is open, and goes red the moment the engine starts
# reproducing the figures, which is the signal to delete this block. A fixture
# carrying this block does not count toward the publication gate.
# known_disagreement:
#   reason: "..."
```

## Building more fixtures

1. The FY parameter file must be verified first — see `../../docs/parameter-verification.md`.
   Golden tests against unverified parameters test nothing, because the engine correctly
   refuses to compute at all.
2. Get the State's published figures and record where each came from. For the tax chain,
   AOE's EdSpend workbook (`warehouse/aoe-edspend/`) and the Tax Department's rate table
   (`intake/tax-rates/`) together cover every district and every town.
3. Prefer districts of deliberately different shapes: one over the excess spending threshold,
   one with a sparsity or small-school weight, one that tuitions its secondary students, one
   spanning towns with markedly different CLAs. Similar districts pass together and fail
   together, which teaches you nothing.
4. Expect a new fixture to disagree. Investigate before adjusting anything — a disagreement is
   more likely to be a wrong reading of the statute's structure than a rounding artifact, and
   widening the tolerance to make a test pass converts a real finding into a hidden bug. If
   the cause is understood but not yet modelled, keep the fixture and add `known_disagreement`.
5. When they pass, say so on the methodology page with a link to these files.

## Failures worth expecting

- **Tax-rate transition.** Modelled, but a district formed, merged or withdrawn since AOE's
  February 2024 worksheet needs its decrease worked out under Act 84, Sec. 3(g), by hand. Get
  that wrong and the fixture comes in high or low by the decrease.
- **Averaging window.** Whether long-term membership averages two years or three, and which
  years, moves every downstream figure.
- **Weight stacking.** Whether a pupil can attract several additional weights at once, and
  whether those weights multiply a base or add to a total.
- **Sparsity and small-school scope.** Whether they apply to the whole weighted membership or
  to some subset.
- **Excess spending threshold.** A district just over the line behaves very differently from
  one just under it. Marlboro is over it and reproduces; that is one data point.
- **CLA vintage and rounding.** Which year's common level of appraisal applies to which year's
  rate, and that the Department divides by CLA ÷ SA rounded to four places.
