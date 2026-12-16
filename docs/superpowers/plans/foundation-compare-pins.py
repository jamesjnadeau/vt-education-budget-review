#!/usr/bin/env python3
"""Hand calculation for the foundation compare card's synthetic test scenario.

Run: python3 docs/superpowers/plans/foundation-compare-pins.py

This is NOT the engine. It restates the design's arithmetic with exact fractions so the plan's
pinned test values can be re-derived by anyone. If the engine and this script disagree, one of
them is wrong; settle it against the design's "Engine" section before changing a pin.

The plan prints these numbers; tests assert them with `toBeCloseTo(x, 6)` on rates and `toBe` on dollars.
"""

from fractions import Fraction as F
from math import ceil

# --- synthetic parameters (the test fixture, not Vermont law) ---------------
BASE = F(10000)                      # foundation_formula.base_amount, FY2025 dollars
W_PREK, W_POV, W_EL = F(-1, 2), F(1), F(1, 10)
CAP = F(1, 10)                       # supplemental_cap_share, FY2030-2034
SHARE = {2030: F(8, 10), 2031: F(6, 10), 2032: F(4, 10), 2033: F(2, 10), 2034: F(0)}
# synthetic price series: FY2025 index 100, FY2026 index 110 (quarters constant within a year)
IDX25, IDX26 = F(100), F(110)
RATIO = IDX26 / IDX25                # 11/10

# --- the reader's boxes ------------------------------------------------------
LTM, PREK, POV, EL = F(1000), F(50), F(200), F(20)
S25_FY2025_DOLLARS = F(12_000_000)   # the new FY2025 spending box
CLA, ADJ = F(9, 10), F(1)
DIVISOR = CLA / ADJ                  # 9/10
TODAY_EQUALIZED = F(12, 10)          # rate under today's rules, equalized (stand-in for FY2029)
STATEWIDE_RATE = F(1)                # assumed statewide rate, per $100
YIELD = F(10_000)                    # supplemental yield, dollars per pupil for a $1.00 rate


def up(x: F) -> int:
    return ceil(x)


base_today = up(BASE * RATIO)                         # 11000
weighted = LTM + PREK * W_PREK + POV * W_POV + EL * W_EL   # 1177
formula_payment = base_today * weighted               # 12,947,000
s25_today = up(S25_FY2025_DOLLARS * RATIO)            # 13,200,000
gap = s25_today - formula_payment                     # 253,000
cap_dollars = CAP * base_today * LTM                  # 1,100,000
rate_gap = TODAY_EQUALIZED - STATEWIDE_RATE           # 1/5
today_billed = TODAY_EQUALIZED / DIVISOR              # 4/3


def row(spending: F, year: int, yield_: F | None = YIELD):
    w = SHARE[year]
    payment = formula_payment + w * gap
    over = spending - payment
    supp = min(max(F(0), over), cap_dollars)
    per_pupil = supp / LTM
    out = {
        'year': year,
        'payment': payment,
        'supplemental_dollars': supp,
        'capped': over > cap_dollars,
        'statewide_part_billed': STATEWIDE_RATE / DIVISOR,
    }
    if yield_ is None:
        out['extra_part_billed'] = None
        out['foundation_billed'] = None
        return out
    supp_eq = per_pupil / yield_
    eq_total = STATEWIDE_RATE + supp_eq + w * rate_gap
    out['extra_part_billed'] = supp_eq / DIVISOR
    out['foundation_billed'] = eq_total / DIVISOR
    out['difference'] = eq_total / DIVISOR - today_billed
    return out


print('base_today', base_today, '| weighted', weighted, '| formula payment', formula_payment)
print('fy2025 spending in today dollars', s25_today, '| gap', gap, '| cap dollars', cap_dollars)
print('today billed rate', float(today_billed), '| statewide part billed', float(STATEWIDE_RATE / DIVISOR))
for spending in (14_000_000, 15_000_000, 12_000_000):
    print(f'\nspending {spending:,}')
    for y in (2030, 2031, 2032, 2033, 2034):
        r = row(F(spending), y)
        print(
            y,
            f"payment {int(r['payment']):>11,}",
            f"supp {int(r['supplemental_dollars']):>9,}",
            'capped' if r['capped'] else '      ',
            f"extra {float(r['extra_part_billed']):.6f}",
            f"foundation {float(r['foundation_billed']):.6f}",
            f"diff {float(r['difference']):+.6f}",
        )

# --- a FY2025 spending below the payment: the gap is negative, so early-year payments fall below the formula ---
neg_s25 = up(F(10_000_000) * RATIO)
neg_gap = neg_s25 - formula_payment
print(f'\nnegative-gap case: FY2025 spending 10,000,000 -> today {neg_s25:,}; gap {neg_gap:,}')
for y in (2030, 2031, 2032, 2033, 2034):
    print(y, f'payment {int(formula_payment + SHARE[y] * neg_gap):,}')
