"""Detail: list every non-reproducing town for the best variant, with district-level diagnostics."""
import os as _os
_HERE = _os.path.dirname(_os.path.abspath(__file__))
_REPO = _os.path.abspath(_os.path.join(_HERE, '..', '..', '..', '..'))
# The FY2028 calculator: the newest version in intake by default; set FY28_CALC to check another.
FY28_CALC = _os.environ.get('FY28_CALC', _os.path.join(_REPO, 'intake', 'aoe-weighting', 'fy2028', 'FY28 LTWADM Calculator 2026-12-18.xlsx'))

import sys, collections
sys.path.insert(0, _HERE)
from load import *
from reproduce import run, YIELD, SA, DEC, SHARE

def report(fy, **kw):
    res, towns = run(fy, **kw)
    e = edspend(fy)
    dist = {d['aoe_org_id']: d for d in e['districts']}
    ok = [t for t in towns if t['status'] == 'ok']
    bad = [t for t in ok if abs(t['eq_gap']) >= 0.00005]
    print(f'\n##### FY{fy} {kw}: {len(ok)} computable, {len(ok)-len(bad)} match, {len(bad)} do not')
    # group by district set
    g = collections.defaultdict(list)
    for t in bad:
        g[tuple(t['ids'])].append(t)
    for ids, ts in sorted(g.items(), key=lambda kv: -abs(kv[1][0]['eq_gap'])):
        names = [dist[i]['name_as_published'] for i in ids]
        info = []
        for i in ids:
            r = res[i]
            info.append(f"{dist[i]['name_as_published']}[pp={r['pp']:.2f} exc={r['excess']:.2f} eq0={r['eq_before']:.4f} dec={r['dec']} eq={r['eq']:.4f} act84_25={DEC.get(i,0)}]")
        for t in ts:
            print(f"  {t['town']:<22} chain={t['eq']:.4f} pub={t['tax']['district_rate']:.4f} gap(pub-chain)={-t['eq_gap']:+.4f}  :: {'; '.join(info)}")
    nd = [t['town'] + ':' + t['status'] for t in towns if t['status'] != 'ok']
    print('  not computable:', nd)
    return towns

if __name__ == '__main__':
    report(2025, pp_mode='aoe')
    report(2025, pp_mode='exact')
    report(2026, thr=15926, dec_mode='3dp', blend='weighted')
    # which towns flip between threshold variants and blend variants
    _, a = run(2026, thr=15926); _, b = run(2026, thr=15926.46)
    print('\nthreshold 15926 vs 15926.46 flips:', [(x['town'], round(x['eq_gap'],4), round(y['eq_gap'],4)) for x, y in zip(a, b) if x['status']=='ok' and (abs(x['eq_gap'])<0.00005) != (abs(y['eq_gap'])<0.00005)])
    _, c = run(2026, thr=15926, blend='unweighted')
    print('\nweighted vs unweighted blend flips (town, gap weighted, gap unweighted):')
    for x, y in zip(a, c):
        if x['status']=='ok' and (abs(x['eq_gap'])<0.00005) != (abs(y['eq_gap'])<0.00005):
            print('  ', x['town'], round(x['eq_gap'],4), round(y['eq_gap'],4), len(x['ids']))
    # CLA/SA divisor: exact vs rounded, gap distribution
    _, d = run(2026, thr=15926, div='exact')
    gaps = collections.Counter(round(x['billed_gap_from_pub'], 4) for x in d if x['status']=='ok')
    print('\nFY2026 billed (published district rate / exact CLA/SA) - published, distribution:', sorted(gaps.items()))
    # check FY2026 published cla_over_sa == round(cla/SA,4) for every row
    bad = [(r['town'], r['cla'], r['cla_over_sa']) for r in taxrates(2026)['towns'] if abs(rnd(r['cla']/0.7236, 4) - r['cla_over_sa']) > 1e-9]
    print('FY2026 rows where cla_over_sa != round(cla/0.7236,4):', bad)
    bad = [(r['town'], r['cla'], r['cla_over_sa']) for r in taxrates(2027)['towns'] if abs(rnd(r['cla']/0.7033, 4) - r['cla_over_sa']) > 1e-9]
    print('FY2027 rows where cla_over_sa != round(cla/0.7033,4):', bad)
    for fy, sa in ((2026, 0.7236), (2027, 0.7033)):
        rows = taxrates(fy)['towns']
        sas = collections.Counter(r['statewide_adjustment'] for r in rows)
        br = sum(1 for r in rows if abs(r4(r['district_rate']/r['cla_over_sa']) - r['homestead_rate']) < 5e-5)
        be = sum(1 for r in rows if abs(r4(r['district_rate']/(r['cla']/sa)) - r['homestead_rate']) < 5e-5)
        nh = {}
        nhrate = {2026: 1.703, 2027: 1.643}[fy]
        nr = sum(1 for r in rows if abs(r4(nhrate/r['cla_over_sa']) - r['nonhomestead_rate']) < 5e-5)
        ne = sum(1 for r in rows if abs(r4(nhrate/(r['cla']/sa)) - r['nonhomestead_rate']) < 5e-5)
        ndbl = sum(1 for r in rows if abs(r4(nhrate/sa/(r['cla']/sa)) - r['nonhomestead_rate']) < 5e-5)
        floor = [r['town'] for r in rows if r['district_rate'] < 1.0]
        one = [r['town'] for r in rows if abs(r['district_rate'] - 1.0) < 1e-9]
        print(f'FY{fy} all {len(rows)} rows: SA values {dict(sas)}; homestead = district/rounded(CLA/SA): {br}; /exact: {be}; '
              f'nonhomestead {nhrate}/rounded: {nr}; /exact: {ne}; engine-style ({nhrate}/SA)/(CLA/SA)={nhrate}/CLA: {ndbl}; district<1: {floor}; district==1: {one}')
    rows = taxrates(2025)['towns']
    br = sum(1 for r in rows if abs(r4(r['district_rate']/r['cla']) - r['homestead_rate']) < 5e-5)
    nr = sum(1 for r in rows if abs(r4(1.391/r['cla']) - r['nonhomestead_rate']) < 5e-5)
    print(f"FY2025 all {len(rows)} rows: homestead = district/CLA: {br}; nonhomestead 1.391/CLA: {nr}; district==1: {[r['town'] for r in rows if abs(r['district_rate']-1)<1e-9]}")
