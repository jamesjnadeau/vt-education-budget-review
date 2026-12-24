#!/usr/bin/env python3
"""Second pass: corrected checks (small-school by weight, area classification, two-year sizing,
LT ADM drift, town-coded SPS entries). Run after repro.py: python3 repro2.py"""
import os as _os
_HERE = _os.path.dirname(_os.path.abspath(__file__))
_REPO = _os.path.abspath(_os.path.join(_HERE, '..', '..', '..', '..'))
# The FY2028 calculator: the newest version in intake by default; set FY28_CALC to check another.
FY28_CALC = _os.environ.get('FY28_CALC', _os.path.join(_REPO, 'intake', 'aoe-weighting', 'fy2028', 'FY28 LTWADM Calculator 2026-12-18.xlsx'))

import json, csv, math, collections
import openpyxl, yaml
from openpyxl.utils import column_index_from_string as ci
REPO = _REPO; OUT = _HERE
L = []
def log(*a):
    s = ' '.join(str(x) for x in a); print(s); L.append(s)
W = dict(ss100=0.21, ss250=0.07)

sbe = yaml.safe_load(open(f'{REPO}/warehouse/aoe-sparsity/sbe-2025.yaml'))
TOWN = {t['entity']: t for t in sbe['towns']}
w25 = yaml.safe_load(open(f'{REPO}/warehouse/aoe-weighting/fy2025.yaml'))
w26 = yaml.safe_load(open(f'{REPO}/warehouse/aoe-weighting/fy2026.yaml'))
w27 = yaml.safe_load(open(f'{REPO}/warehouse/aoe-weighting/fy2027.yaml'))
ID2ENT = {}
for d in w26['districts']:
    ID2ENT[d['aoe_org_id']] = d['entity']
    for r in d['rows']: ID2ENT[r['town_id']] = r['town_entity']

wb = openpyxl.load_workbook(FY28_CALC, data_only=True); m = wb['ModelData']
def cv(r, c): return m.cell(r, ci(c)).value
def num(v): return v if isinstance(v, (int, float)) else 0
rows = []
for r in range(17, 575):
    if cv(r, 'A') is None: continue
    rows.append(dict(r=r, town=cv(r, 'A'), lea=cv(r, 'C'), key=cv(r, 'E'), name=cv(r, 'D'),
                     lt=num(cv(r, 'I')), ss100_c=num(cv(r, 'AB')), ss100_w=num(cv(r, 'AC')), ss250_c=num(cv(r, 'AD')), ss250_w=num(cv(r, 'AE')),
                     s_c=num(cv(r, 'V')) + num(cv(r, 'X')) + num(cv(r, 'Z')), pov=num(cv(r, 'R')), el=num(cv(r, 'T')), ltw=num(cv(r, 'AG'))))
dens = {}
for r in range(17, 802):
    k = cv(r, 'BN')
    if k: dens[k] = dict(area=num(cv(r, 'BQ')), pop=num(cv(r, 'BR')), darea=num(cv(r, 'BS')), dpop=num(cv(r, 'BT')), bu=num(cv(r, 'BU')))
adm = {}
for r in range(17, 802):
    k = cv(r, 'DE')
    if k: adm[k] = (num(cv(r, 'DH')), num(cv(r, 'DI')))
sps = {}
for r in range(17, 802):
    k = cv(r, 'CB')
    if k: sps[k] = (num(cv(r, 'CI')), num(cv(r, 'CJ')))
frl = {}
for r in range(17, 802):
    k = cv(r, 'AT')
    if k: frl[k] = dict(pp=num(cv(r, 'AW')), pc=num(cv(r, 'AX')), pa=num(cv(r, 'AY')), ep=num(cv(r, 'BA')), ec=num(cv(r, 'BB')), ea=num(cv(r, 'BC')))
schools = []
for r in range(15, 802):
    if cv(r, 'DR') and cv(r, 'DT'):
        schools.append(dict(lea=cv(r, 'DR'), sid=cv(r, 'DT'), name=cv(r, 'DU'), a=num(cv(r, 'DW')), b=num(cv(r, 'DX')), avg=cv(r, 'DY')))
data = [x for x in rows if x['lt'] or x['pov']]
D = collections.OrderedDict()
for x in data: D.setdefault(x['lea'], []).append(x)
res = {}

# 1. FY2028 small-school weight reproduction at district level, from AOE's own school table
K12 = ['Kindergarten Full Time','Kindergarten Part Time','First Grade','Second Grade','Third Grade','Fourth Grade','Fifth Grade','Sixth Grade','Seventh Grade','Eighth Grade','Ninth Grade','Tenth Grade','Eleventh Grade','Twelfth Grade']
enr = collections.defaultdict(dict)
with open(f'{REPO}/intake/aoe-enrollment/2026-dashboard/Vermont-Education-Dashboard-Enrollment-2004-2026.csv') as f:
    for row in csv.DictReader(f):
        if row['Data Collection Name'] != 'DC#06_FALL_ADM_Official': continue
        try: enr[row['School Identifier']][int(row['School Year'])] = (sum(float(row[c] or 0) for c in K12), float(row['Preschool'] or 0))
        except ValueError: pass
bylea = collections.defaultdict(list)
for s in schools: bylea[s['lea']].append(s)
ok = 0; bad = []; stat = []; prek = []; n_elig = 0
def tiers(avgs):
    c100 = sum(a for a in avgs if a < 100); c250 = sum(a for a in avgs if 100 <= a < 250)
    return W['ss100'] * c100 + W['ss250'] * c250
for lea, rs in D.items():
    dd = dens.get(lea + lea, {})
    d = dd['dpop'] / dd['darea'] if dd.get('darea') else None
    elig = d is not None and d <= 55
    aoe_w = sum(x['ss100_w'] + x['ss250_w'] for x in rs)
    mine = tiers([(s['a'] + s['b']) / 2 for s in bylea.get(lea, []) if s['b'] > 0]) if elig else 0
    if abs(mine - aoe_w) < 0.05 * max(1, len(rs)): ok += 1
    else: bad.append((lea, rs[0]['name'], round(d, 2) if d else None, round(aoe_w, 2), round(mine, 2)))
    if elig:
        n_elig += 1
        st = []; pk = []
        for s in bylea.get(lea, []):
            e = enr.get(s['sid'], {})
            if s['b'] <= 0: continue
            if 2025 in e and 2026 in e: st.append((e[2025][0] + e[2026][0]) / 2)
            if 2026 in e: pk.append((s['a'] + e[2026][1] + s['b'] + e[2026][1]) / 2)  # rough: add FY26 preschool both years
        stat.append((lea, rs[0]['name'], round(aoe_w, 2), round(tiers(st), 2)))
        prek.append((lea, rs[0]['name'], round(aoe_w, 2), round(tiers(pk), 2)))
log(f'FY2028 small-school weight reproduced from AOE school table (two-year avg of DW,DX; tiers <100 x0.21, 100-<250 x0.07; density<=55): {ok}/{len(D)}')
for b in bad: log('   mismatch', b)
res['fy28_ss'] = dict(ok=ok, n=len(D), bad=bad)
sd = [t + (round(t[3] - t[2], 2),) for t in stat if abs(t[3] - t[2]) > 0.05]
log(f'FY2028 small-school, statute years (FY25+FY26 Oct-1, dashboard) vs AOE (FY26+FY27): {len(sd)} of {n_elig} eligible districts differ; '
    f'AOE total {sum(t[2] for t in stat):.2f}, statute-years total {sum(t[3] for t in stat):.2f}')
for t in sorted(sd, key=lambda t: -abs(t[4]))[:12]: log('   ', t)
res['fy28_ss_statute_years'] = dict(n=n_elig, differ=len(sd), aoe=round(sum(t[2] for t in stat), 2), statute=round(sum(t[3] for t in stat), 2), top=sorted(sd, key=lambda t: -abs(t[4]))[:15])
pd_ = [t for t in prek if abs(t[3] - t[2]) > 0.05]
log(f'FY2028 small-school if preschool counted (approx, FY26 preschool added to both years): {len(pd_)} districts differ; total {sum(t[3] for t in prek):.2f} vs AOE {sum(t[2] for t in prek):.2f}')
res['fy28_ss_prek'] = dict(differ=len(pd_), total=round(sum(t[3] for t in prek), 2), aoe=round(sum(t[2] for t in prek), 2))
# dashboard vs DW
mis = [(s['sid'], s['name'], s['a'], enr.get(s['sid'], {}).get(2026)) for s in schools if s['sid'] in enr and 2026 in enr[s['sid']] and enr[s['sid']][2026][0] != s['a']]
# Equal only where the dashboard has a 2026 row AND the values match. (The old count also counted schools with no 2026 row as equal.)
eq_n = sum(1 for s in schools if s['sid'] in enr and 2026 in enr[s['sid']] and enr[s['sid']][2026][0] == s['a'])
nod = sum(1 for s in schools if not (s['sid'] in enr and 2026 in enr[s['sid']]))
log(f'FY2028 DW (FY26 Oct 1, K-12) vs dashboard 2026 FALL_ADM K-12: {eq_n} equal of {len(schools)} ({nod} have no 2026 dashboard row, {len(mis)} differ); examples', mis[:8])
res['fy28_dw_vs_dash'] = dict(equal=eq_n, n=len(schools), no_row=nod, differ=len(mis), ex=mis[:10])

# 2. Area classification by nearest
cls = collections.Counter(); far = []
for k, v in dens.items():
    t = TOWN.get(ID2ENT.get(str(k)[-4:]))
    if not v['area'] or t is None or t.get('part_of'): continue
    lw = t['land_sq_mi'] + t['water_sq_mi']; land = t['land_sq_mi']
    rel_lw = abs(v['area'] - lw) / lw; rel_land = abs(v['area'] - land) / land
    c = 'lw' if rel_lw < rel_land else 'land'
    cls[c] += 1
    if min(rel_lw, rel_land) > 0.01: far.append((k, v['area'], round(land, 3), round(lw, 3)))
    if c == 'land' and abs(lw - land) > 0.05: far.append(('LANDCLOSER', k, v['area'], round(land, 3), round(lw, 3)))
log('FY2028 ENTRY-LEVEL area (a town repeats in each district row that holds it; use the distinct-town line below): nearer land+water vs land:', dict(cls), 'outliers:', far[:12])
res['fy28_area_cls'] = dict(cls=dict(cls), outliers=far[:20])
# Distinct towns: each town once (villages and ID districts flagged part_of are excluded), nearest of land+water vs land
seen_t = {}
for k, v in dens.items():
    tid = str(k)[-4:]
    t = TOWN.get(ID2ENT.get(tid))
    if not v['area'] or t is None or t.get('part_of'): continue
    seen_t.setdefault(tid, (v['area'], t))
dc = collections.Counter(); dland = []
for tid, (a, t) in sorted(seen_t.items()):
    lw = t['land_sq_mi'] + t['water_sq_mi']; ld = t['land_sq_mi']
    c = 'lw' if abs(a - lw) < abs(a - ld) else 'land'
    dc[c] += 1
    if c == 'land': dland.append((tid, t['municipality'], a, round(ld, 3), round(lw, 3)))
log(f'FY2028 DISTINCT-TOWN area: {len(seen_t)} towns; nearer land+water {dc["lw"]}, nearer land only {dc["land"]}', dland)
res['fy28_area_distinct'] = dict(n=len(seen_t), lw=dc['lw'], land=dc['land'], land_closer=dland)

# 3. LT ADM drift vs (FY26+FY27)/2 + SPS(district)
drift = []
for x in data:
    a = adm.get(x['key']); s = sps.get(x['key'], (0, 0))
    if a is None: continue
    drift.append((x['key'], round(x['lt'] - ((a[0] + a[1]) / 2 + s[0]), 3)))
c = collections.Counter(round(d, 2) for _, d in drift)
log('FY2028 LT ADM minus ((FY26+FY27)/2 + SPS): rows', len(drift), 'distribution', sorted(c.items()), 'sum %.2f' % sum(d for _, d in drift),
    'big:', [t for t in drift if abs(t[1]) > 0.1])
res['fy28_lt_drift'] = dict(n=len(drift), dist=sorted(c.items()), sum=round(sum(d for _, d in drift), 2), big=[t for t in drift if abs(t[1]) > 0.1])

# 4. Town-coded tiny entries (union-member town with own LEA row)
tiny = [(lea, rs[0]['name'], round(sum(x['lt'] for x in rs), 2), round(sum(x['ltw'] for x in rs), 2), dens.get(lea + lea, {}).get('bu'))
        for lea, rs in D.items() if lea.startswith('T') and sum(x['lt'] for x in rs) < 10]
log('FY2028 LEAs with LT ADM < 10:', len(tiny), tiny)
res['fy28_tiny'] = tiny

# 5. One-year vs two-year sizing. FY2025 file = SY2023-24 counts (FY25 current year); FY2026 = SY2024-25; FY28 calc prior = SY2025-26.
p25 = {d['aoe_org_id']: (d['poverty_count'], d['el_count']) for d in w25['districts']}
p26 = {d['aoe_org_id']: (d['poverty_count'], d['el_count']) for d in w26['districts']}
lt26 = {d['aoe_org_id']: d['ltwadm_published'] for d in w26['districts']}
# FY2028 calc prior-year by district
p27c = collections.defaultdict(lambda: [0, 0]); p28c = collections.defaultdict(lambda: [0, 0])
for x in data:
    f = frl.get(x['key'])
    if f:
        p27c[x['lea']][0] += f['pp']; p27c[x['lea']][1] += f['ep']
        p28c[x['lea']][0] += f['pc']; p28c[x['lea']][1] += f['ec']
# check FY2027 AOE poverty_plus_el == 1.03*prior + 2.49*prior(EL) from FY28 calc
ok = 0; badl = []; n = 0
for d in w27['districts']:
    pe = d.get('poverty_plus_el'); k = d['aoe_org_id']
    if not isinstance(pe, (int, float)) or k not in p27c: continue
    n += 1
    calc = 1.03 * p27c[k][0] + 2.49 * p27c[k][1]
    if abs(calc - pe) < 0.06: ok += 1
    else: badl.append((k, d['entity'], pe, round(calc, 2)))
log(f'FY2027 AOE poverty+EL weight == 1.03*FY28calc prior-year FRL + 2.49*prior ELL: {ok}/{n}', badl[:10])
res['fy27_pe_vs_fy28prior'] = dict(ok=ok, n=n, bad=badl)
# FY2026 two-year (avg SY23-24, SY24-25)
def size(label, cur, prev, ltw):
    dl = []; skipped = []
    for k, (pc, ec) in cur.items():
        if k not in prev: skipped.append(k); continue
        pp, ep = prev[k]
        delta = 1.03 * ((pp + pc) / 2 - pc) + 2.49 * ((ep + ec) / 2 - ec)
        dl.append((k, round(delta, 2), round(100 * delta / ltw[k], 2) if ltw.get(k) else None))
    up = [t for t in dl if t[1] > 0.005]; dn = [t for t in dl if t[1] < -0.005]
    log(f'{label}: districts {len(dl)} (skipped, not in prior file: {skipped}); two-year minus one-year weighted pupils: '
        f'total {sum(t[1] for t in dl):.2f}; up {len(up)} (sum {sum(t[1] for t in up):.2f}), down {len(dn)} (sum {sum(t[1] for t in dn):.2f}); '
        f'max up {max(dl, key=lambda t: t[1])}, max down {min(dl, key=lambda t: t[1])}; |pct|>1%: {sum(1 for t in dl if t[2] and abs(t[2]) > 1)}')
    return dict(n=len(dl), skipped=skipped, total=round(sum(t[1] for t in dl), 2), up=len(up), up_sum=round(sum(t[1] for t in up), 2),
                down=len(dn), down_sum=round(sum(t[1] for t in dn), 2), max_up=max(dl, key=lambda t: t[1]), max_down=min(dl, key=lambda t: t[1]),
                over1pct=sum(1 for t in dl if t[2] and abs(t[2]) > 1))
res['fy26_two_year'] = size('FY2026 (avg SY23-24 [FY25 file], SY24-25 [FY26 file])', p26, p25, lt26)
c27 = {d['aoe_org_id']: (p27c[d['aoe_org_id']][0], p27c[d['aoe_org_id']][1]) for d in w27['districts'] if d['aoe_org_id'] in p27c}
lt27 = {d['aoe_org_id']: d['ltwadm'] for d in w27['districts'] if isinstance(d.get('ltwadm'), (int, float))}
res['fy27_two_year'] = size('FY2027 (avg SY24-25 [FY26 file], SY25-26 [FY28 calc prior col])', c27, p26, lt27)
# FY28 calc: two-year implemented? (already checked R == AY in repro.py)
json.dump(res, open(f'{OUT}/results2.json', 'w'), indent=1, default=str)
open(f'{OUT}/repro2.log', 'w').write('\n'.join(L) + '\n')
