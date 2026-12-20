"""Reproduce the Tax Department's district (equalized) rate and billed homestead rate for every
district/town in FY2025 and FY2026 from AOE's per-district spending and LTWADM (warehouse/aoe-edspend),
the yield acts, the Act 84 decreases and the published CLA/SA.

Variants tested (no district-specific tuning):
  pp:    'exact' = spending/pupils, 'aoe' = AOE's 2-dp spending_per_pupil
  thr:   FY2026 threshold 15926 (AOE published) vs 15926.46 (engine: 13497*1.18)
  dec:   Act 84 decrease rounding (3 places [engine], 2 places, unrounded, literal reading)
  blend: union-town weighting by weighted LTWADM vs unweighted long-term ADM (FY2026 only; FY2025 has no town split)
  div:   billed = district_rate / round(CLA/SA, 4) vs / (CLA/SA) exact
"""
import os as _os
_HERE = _os.path.dirname(_os.path.abspath(__file__))
_REPO = _os.path.abspath(_os.path.join(_HERE, '..', '..', '..', '..'))
# The FY2028 calculator: the newest version in intake by default; set FY28_CALC to check another.
FY28_CALC = _os.environ.get('FY28_CALC', _os.path.join(_REPO, 'intake', 'aoe-weighting', 'fy2028', 'FY28 LTWADM Calculator 2026-12-18.xlsx'))

import sys, json, itertools
sys.path.insert(0, _HERE)
from load import *

YIELD = {2025: 9893, 2026: 8596, 2027: 9401}
SA = {2025: 1.0, 2026: 0.7236, 2027: 0.7033}
SHARE = {2025: 1.0, 2026: 0.8, 2027: 0.6}
DEC = act84()

def dec_value(fy, d25, mode):
    if not d25:
        return 0.0
    x = d25 * SHARE[fy] / SA[fy]
    if mode == '3dp': return rnd(x, 3)
    if mode == '2dp': return rnd(x, 2)
    if mode == '4dp': return rnd(x, 4)
    if mode == 'raw': return x
    if mode == 'literal': return SHARE[fy] * rnd(d25 / SA[fy], 2)
    raise ValueError(mode)

def district_eq(fy, d, pp_mode='exact', thr=None, dec_mode='3dp', round_adj=None):
    sp, pu = d['education_spending'], d['pupils']
    if not pu:
        return None
    pp = sp / pu if pp_mode == 'exact' else d['spending_per_pupil']
    excess = 0.0 if thr is None else max(0.0, pp - thr)
    adj = max(1.0, (pp + excess) / YIELD[fy])
    if round_adj: adj = rnd(adj, round_adj)
    eq = 1.00 * adj
    dec = dec_value(fy, DEC.get(d['aoe_org_id'], 0), dec_mode)
    return {'pp': pp, 'excess': excess, 'eq_before': eq, 'dec': dec, 'eq': max(1.0, eq - dec) if dec else eq}

def town_weights(fy, t, ids, kind):
    """Return weights per district id for a town, from AOE's FY2026 weighting file."""
    if len(ids) == 1:
        return [1.0]
    if fy != 2026:
        return None
    w = weighting(2026)
    parts = []
    for did in ids:
        drow = next((d for d in w['districts'] if d['aoe_org_id'] == did), None)
        if drow is None: return None
        r = next((r for r in drow['rows'] if r['town_id'] == t['aoe_org_id']), None)
        if r is None: return None
        parts.append(r['ltwadm'] if kind == 'weighted' else r['lt_adm'])
    s = sum(parts)
    return [p / s for p in parts] if s else None

def run(fy, pp_mode='exact', thr=None, dec_mode='3dp', blend='weighted', div='rounded', round_adj=None, detail=False):
    e = edspend(fy)
    dist = {d['aoe_org_id']: d for d in e['districts']}
    res = {}
    for oid, d in dist.items():
        res[oid] = district_eq(fy, d, pp_mode, thr, dec_mode, round_adj)
    towns_out = []
    for t in e['towns']:
        ids = ([t['aoe_org_id']] if t['aoe_org_id'] in dist else []) + [u['aoe_org_id'] for u in t['union_districts']]
        tax = tax_row(fy, t['name_as_published'])
        row = {'town': t['name_as_published'], 'ids': ids, 'tax': tax}
        towns_out.append(row)
        if not tax or not ids or any(res.get(i) is None for i in ids):
            row['status'] = 'no_data'; continue
        wts = town_weights(fy, t, ids, blend)
        if wts is None:
            row['status'] = 'no_weights'; continue
        eq = sum(res[i]['eq'] * wv for i, wv in zip(ids, wts))
        row['eq'] = eq
        row['eq_gap'] = r4(eq) - tax['district_rate']
        if fy == 2025:
            divisor = tax['cla']
        else:
            divisor = tax['cla_over_sa'] if div == 'rounded' else tax['cla'] / SA[fy]
        # billed from the PUBLISHED district rate (isolates the CLA/SA step)
        row['billed_from_pub'] = r4(tax['district_rate'] / divisor)
        row['billed_gap_from_pub'] = row['billed_from_pub'] - tax['homestead_rate']
        row['billed'] = r4(r4(eq) / divisor)
        row['billed_gap'] = row['billed'] - tax['homestead_rate']
        row['status'] = 'ok'
    return res, towns_out

def summarize(fy, label, **kw):
    res, towns = run(fy, **kw)
    ok = [t for t in towns if t['status'] == 'ok']
    eq_match = [t for t in ok if abs(t['eq_gap']) < 0.00005 + 1e-9]
    b_match = [t for t in ok if abs(t['billed_gap_from_pub']) < 0.00005 + 1e-9]
    print(f'FY{fy} {label}: towns computable {len(ok)}/{len(towns)}; district rate match {len(eq_match)}; '
          f'billed-from-published match {len(b_match)}')
    return res, towns

if __name__ == '__main__':
    out = {}
    print('=== FY2025 ===')
    for pp in ('exact', 'aoe'):
        summarize(2025, f'pp={pp}', pp_mode=pp)
    print('=== FY2026 ===')
    for pp, thr, dm, bl, dv in itertools.product(('exact', 'aoe'), (15926, 15926.46), ('3dp', '2dp', '4dp', 'raw', 'literal'), ('weighted', 'unweighted'), ('rounded',)):
        summarize(2026, f'pp={pp} thr={thr} dec={dm} blend={bl}', pp_mode=pp, thr=thr, dec_mode=dm, blend=bl, div=dv)
    for dv in ('rounded', 'exact'):
        summarize(2026, f'div={dv}', thr=15926, div=dv)
