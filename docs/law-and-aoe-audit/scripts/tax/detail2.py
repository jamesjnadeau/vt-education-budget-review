"""Second-pass diagnostics:
 A. rounding hypotheses for the +/-0.0001 residuals (round adj to 5 places, round district rate to 4 before blending)
 B. districts over the FY2026 excess threshold: published vs chain with/without excess; implied excluded $
 C. MUSDs (Lamoille North A/B, West River A/B) as one combined district
 D. where the doc's 'published above the chain' figures come from (which town rows)
"""
import os as _os
_HERE = _os.path.dirname(_os.path.abspath(__file__))
_REPO = _os.path.abspath(_os.path.join(_HERE, '..', '..', '..', '..'))
# The FY2028 calculator: the newest version in intake by default; set FY28_CALC to check another.
FY28_CALC = _os.environ.get('FY28_CALC', _os.path.join(_REPO, 'intake', 'aoe-weighting', 'fy2028', 'FY28 LTWADM Calculator 2026-12-18.xlsx'))

import sys, collections
sys.path.insert(0, _HERE)
from load import *
import reproduce as R

def run_variant(fy, adj_round=None, pre_blend_r4=False, thr=15926, pp_mode='exact', no_excess_ids=(), merge=None):
    e = edspend(fy)
    dist = {d['aoe_org_id']: dict(d) for d in e['districts']}
    if merge:
        for new, olds in merge.items():
            sp = sum(dist[o]['education_spending'] for o in olds); pu = sum(dist[o]['pupils'] for o in olds)
            for o in olds:
                dist[o] = dict(dist[o], education_spending=sp, pupils=pu, spending_per_pupil=round(sp / pu, 2))
    res = {}
    for oid, d in dist.items():
        t = None if (fy == 2025 or oid in no_excess_ids) else thr
        r = R.district_eq(fy, d, pp_mode, t, '3dp')
        if r is None: res[oid] = None; continue
        eq0 = r['eq_before']
        if adj_round: eq0 = rnd(eq0, adj_round)
        eq = max(1.0, eq0 - r['dec']) if r['dec'] else eq0
        res[oid] = r4(eq) if pre_blend_r4 else eq
    match = 0; tot = 0; rows = []
    for t in e['towns']:
        ids = ([t['aoe_org_id']] if t['aoe_org_id'] in dist else []) + [u['aoe_org_id'] for u in t['union_districts']]
        tax = tax_row(fy, t['name_as_published'])
        if not tax or not ids or any(res.get(i) is None for i in ids): continue
        w = R.town_weights(fy, t, ids, 'weighted')
        if w is None: continue
        eq = sum(res[i] * x for i, x in zip(ids, w))
        tot += 1
        gap = tax['district_rate'] - r4(eq)
        ok = abs(gap) < 5e-5
        match += ok
        rows.append((t['name_as_published'], ids, eq, tax['district_rate'], gap))
    return match, tot, rows

print('A. rounding hypotheses (exact pp; FY2025 pp variants)')
for fy in (2025, 2026):
    for pp in ('exact', 'aoe'):
        for ar in (None, 5, 6):
            for pb in (False, True):
                m, t, _ = run_variant(fy, ar, pb, pp_mode=pp)
                print(f'  FY{fy} pp={pp} adj_round={ar} pre_blend_r4={pb}: {m}/{t}')

print('\nB. FY2026 districts over the threshold 15926 (pp = spending/pupils)')
e = edspend(2026)
for d in e['districts']:
    if not d['pupils']: continue
    pp = d['education_spending'] / d['pupils']
    if pp > 15926:
        r = R.district_eq(2026, d, 'exact', 15926, '3dp')
        rn = R.district_eq(2026, d, 'exact', None, '3dp')
        # published rate for this district if it is a single-district town or unified union (first town row that has only this id)
        pubs = set()
        for t in e['towns']:
            ids = ([t['aoe_org_id']] if t['aoe_org_id'] == d['aoe_org_id'] else []) + [u['aoe_org_id'] for u in t['union_districts']]
            if ids == [d['aoe_org_id']]:
                tx = tax_row(2026, t['name_as_published'])
                if tx: pubs.add(tx['district_rate'])
        pub = sorted(pubs)
        line = f"  {d['name_as_published']:<45} pp={pp:9.2f} over={pp-15926:8.2f} chain_with_excess={r4(r['eq']):.4f} chain_no_excess={r4(rn['eq']):.4f} published={pub}"
        if len(pub) == 1:
            p = pub[0]
            # implied compared spending: published eq + dec = (pp + excess')/yield  => excess' = (p+dec)*Y - pp
            exc_implied = (p + r['dec']) * 8596 - pp
            if exc_implied > 0.5:
                # compared spending = threshold + excess'; exclusion per pupil = pp - compared
                excl_pp = pp - (15926 + exc_implied)
                line += f" implied_excess={exc_implied:.2f} implied_excluded_per_pupil={excl_pp:.2f} (x pupils = ${excl_pp*d['pupils']:,.0f})"
            else:
                line += f" implied_excess<=0 => excluded >= ${(pp-15926)*d['pupils']:,.0f}"
        print(line)

print('\nC. MUSDs treated as one district (FY2026)')
dist = {d['name_as_published']: d['aoe_org_id'] for d in e['districts']}
ln = [v for k, v in dist.items() if k.startswith('Lamoille North')]
wr = [v for k, v in dist.items() if k.startswith('West River')]
print('  ids', ln, wr)
for label, merge, noex in (('separate', None, ()), ('LN merged', {'LN': ln}, ()), ('LN+WR merged', {'LN': ln, 'WR': wr}, ()),
                            ('LN+WR merged, WR no excess', {'LN': ln, 'WR': wr}, tuple(wr))):
    m, t, rows = run_variant(2026, merge=merge, no_excess_ids=noex)
    sel = [(n, round(eq, 4), p, round(g, 4)) for n, ids, eq, p, g in rows if set(ids) & set(ln + wr)]
    print(f'  {label}: {m}/{t}', sel)

print('\nD. Tax-table towns whose district_rate equals the doc\'s "published" figures')
for v in (1.8195, 1.4886, 1.3044, 1.5241, 1.4251, 1.7207, 2.0936, 1.9183):
    print(f'  {v}:', [r['town'] for r in taxrates(2026)['towns'] if abs(r['district_rate'] - v) < 1e-9])
