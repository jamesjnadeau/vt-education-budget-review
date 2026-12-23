#!/usr/bin/env python3
"""Membership (LTWADM) audit reproductions. Read-only against the repo.

Run: python3 docs/law-and-aoe-audit/scripts/membership/repro.py
Writes results JSON + a text log next to this file.

SUPERSEDED lines (printed with a SUPERSEDED label, kept only so old runs can be compared):
- row-level poverty check (each town-by-district row vs the whole town). Use the per-town line.
- FY2026 one-year vs two-year block (town-sy24 has no poverty or EL values; not computed).
- small-school COUNT tests (school-table counts, dashboard counts). Union member rows carry small-school
  weights but no counts, so count tests are invalid. Use repro2 (FY2028: 145/148) and repro3 (FY2026: 37/53).
- FY2028 entry-level area count (repeats towns, 0.02 tolerance). Use repro2's distinct-town line.
- FY2028 row-level prior-year FRL check. Use the per-town line.
Current, valid lines are everything else.
"""
import os as _os
_HERE = _os.path.dirname(_os.path.abspath(__file__))
_REPO = _os.path.abspath(_os.path.join(_HERE, '..', '..', '..', '..'))
# The FY2028 calculator: the newest version in intake by default; set FY28_CALC to check another.
FY28_CALC = _os.environ.get('FY28_CALC', _os.path.join(_REPO, 'intake', 'aoe-weighting', 'fy2028', 'FY28 LTWADM Calculator 2026-12-18.xlsx'))

import json, csv, math, collections, sys
import openpyxl, yaml
from openpyxl.utils import column_index_from_string as ci

REPO = _REPO
OUT = _HERE
FY28 = FY28_CALC
log_lines = []
def log(*a):
    s = ' '.join(str(x) for x in a)
    print(s); log_lines.append(s)

def r2(x):  # Excel-style half-up rounding to 2 dp
    return math.floor(x * 100 + 0.5 + 1e-9) / 100 if x >= 0 else -math.floor(-x * 100 + 0.5 + 1e-9) / 100

W = dict(prek=-0.54, mid=0.36, sec=0.39, pov=1.03, el=2.49, s36=0.15, s55=0.12, s100=0.07, ss100=0.21, ss250=0.07)
def band_of(d):
    if d is None: return None
    if d < 36: return 's36'
    if d < 55: return 's55'
    if d < 100: return 's100'
    return None

# ---------------------------------------------------------------- sparsity towns
sbe = yaml.safe_load(open(f'{REPO}/warehouse/aoe-sparsity/sbe-2025.yaml'))
TOWN = {}
for t in sbe['towns']:
    TOWN[t['entity']] = t
# registry id -> entity, from FY26 weighting yaml rows
w26 = yaml.safe_load(open(f'{REPO}/warehouse/aoe-weighting/fy2026.yaml'))
ID2ENT = {}
for d in w26['districts']:
    ID2ENT[d['aoe_org_id']] = d['entity']
    for r in d['rows']:
        ID2ENT[r['town_id']] = r['town_entity']
w27 = yaml.safe_load(open(f'{REPO}/warehouse/aoe-weighting/fy2027.yaml'))
w25 = yaml.safe_load(open(f'{REPO}/warehouse/aoe-weighting/fy2025.yaml'))
for d in w27['districts'] + w25['districts']:
    ID2ENT.setdefault(d['aoe_org_id'], d['entity'])

def density(town_ids, year, area='lw'):
    pop = ar = 0.0
    miss = []
    seen = set()  # each municipality counts once per district (villages carry their whole town's figures)
    for tid in town_ids:
        e = ID2ENT.get(tid)
        t = TOWN.get(e)
        if t is None:
            miss.append(tid); continue
        if t['municipality'] in seen:
            continue  # e.g. Barton ID and Orleans ID in Lake Region both carry Barton's whole-town figures
        seen.add(t['municipality'])
        pop += t['population'][str(year)]
        ar += t['land_sq_mi'] + (t['water_sq_mi'] if area == 'lw' else 0)
    if ar == 0: return None, miss
    return pop / ar, miss

# ---------------------------------------------------------------- FY2026 workbook
wb26 = openpyxl.load_workbook(f'{REPO}/intake/aoe-weighting/fy2026/FY26 Weighting FINAL summary.xlsx', data_only=True)
ws = wb26.worksheets[0]
cols = dict(I='lt', J='prek_c', K='prek_w', L='mid_c', M='mid_w', N='sec_c', O='sec_w', P='pov_c', Q='pov_w', R='el_c', S='el_w',
            T='s36_c', U='s36_w', V='s55_c', W='s55_w', X='s100_c', Y='s100_w', Z='ss100_c', AA='ss100_w', AB='ss250_c', AC='ss250_w',
            AD='added', AE='ltw', AF='dist_added', AG='dist_ltw', AI='town_ltw', AJ='toro_pct')
rows26 = []
for r in range(17, 575):
    a = ws.cell(r, 1).value
    if a is None: continue
    rec = dict(row=r, town=a, name=ws.cell(r, 2).value, lea=ws.cell(r, 3).value, lea_name=ws.cell(r, 4).value)
    for c, k in cols.items():
        v = ws.cell(r, ci(c)).value
        rec[k] = v if isinstance(v, (int, float)) else 0
    rows26.append(rec)
statewide26 = ws.cell(575, ci('AG')).value
log('FY2026 rows', len(rows26), 'statewide AG575 cached', statewide26, 'AE575', ws.cell(575, ci('AE')).value)

res = {}
# Row-level weight reproduction
mism = collections.Counter(); mism_ex = collections.defaultdict(list)
checks = [('prek', 'prek_c', 'prek_w', W['prek']), ('mid', 'mid_c', 'mid_w', W['mid']), ('sec', 'sec_c', 'sec_w', W['sec']),
          ('pov', 'pov_c', 'pov_w', W['pov']), ('el', 'el_c', 'el_w', W['el']), ('s36', 's36_c', 's36_w', W['s36']),
          ('s55', 's55_c', 's55_w', W['s55']), ('s100', 's100_c', 's100_w', W['s100']), ('ss100', 'ss100_c', 'ss100_w', W['ss100']),
          ('ss250', 'ss250_c', 'ss250_w', W['ss250'])]
datarows = [x for x in rows26 if x['lt'] or x['pov_c'] or x['prek_c']]
for x in datarows:
    for nm, c, w, wt in checks:
        if abs(r2(x[c] * wt) - x[w]) > 0.0051:
            mism[nm] += 1; mism_ex[nm].append((x['town'], x['lea'], x[c], x[w], round(x[c] * wt, 4)))
    # sparsity count equals LT ADM?
    sc = x['s36_c'] + x['s55_c'] + x['s100_c']
    if sc and abs(sc - x['lt']) > 0.011:
        mism['sparsity_count_ne_lt'] += 1; mism_ex['sparsity_count_ne_lt'].append((x['town'], x['lea'], sc, x['lt']))
    if abs(x['lt'] + sum(x[w] for _, _, w, _ in checks) - x['ltw']) > 0.011:
        mism['row_ltw'] += 1; mism_ex['row_ltw'].append((x['town'], x['lea'], x['ltw']))
log('FY2026 data rows', len(datarows), 'row-level mismatches', dict(mism))
for k, v in mism_ex.items(): log('  ', k, v[:8])
res['fy2026_row_mismatch'] = {k: len(v) for k, v in mism_ex.items()}
res['fy2026_data_rows'] = len(datarows)

# District aggregation
dist26 = collections.OrderedDict()
for x in rows26:
    dist26.setdefault(x['lea'], []).append(x)
d26 = {}
for lea, rs in dist26.items():
    data = [x for x in rs if x['lt'] or x['pov_c']]
    if not data: continue
    members = sorted({x['town'] for x in data if x['town'].startswith('T')})
    agg = {k: sum(x[k] for x in data) for k in ['lt','prek_c','mid_c','sec_c','pov_c','el_c','s36_c','s55_c','s100_c','ss100_c','ss250_c','ltw',
                                              'prek_w','mid_w','sec_w','pov_w','el_w','s36_w','s55_w','s100_w','ss100_w','ss250_w']}
    distrow = [x for x in rs if x['town'] == lea]
    agg['dist_ltw_cell'] = distrow[0]['dist_ltw'] if distrow else None
    agg['members'] = members; agg['nrows'] = len(data); agg['name'] = rs[0]['lea_name']
    d26[lea] = agg
log('FY2026 districts with data', len(d26))
# district total = cached AG cell on district row
bad = [(k, v['ltw'], v['dist_ltw_cell']) for k, v in d26.items() if v['dist_ltw_cell'] is not None and abs(v['ltw'] - v['dist_ltw_cell']) > 0.011]
log('FY2026 district sum-of-rows vs AG district cell mismatches:', len(bad), bad[:5])
# compare with warehouse yaml ltwadm_published
ymap = {d['aoe_org_id']: d for d in w26['districts']}
bad = [(k, round(v['ltw'], 2), ymap[k]['ltwadm_published']) for k, v in d26.items() if k in ymap and abs(v['ltw'] - ymap[k]['ltwadm_published']) > 0.011]
log('FY2026 district sum vs warehouse ltwadm_published mismatch:', len(bad), bad[:5], 'not in yaml:', [k for k in d26 if k not in ymap])
tot = sum(v['ltw'] for v in d26.values())
log('FY2026 statewide: sum districts %.2f, cell %.2f, yaml %.2f' % (tot, statewide26, w26['statewide_ltwadm']))
res['fy2026_statewide'] = dict(sum=round(tot, 2), cell=statewide26, yaml=w26['statewide_ltwadm'])

# Row-rounding vs district-level computation: recompute each district from aggregated counts unrounded
diffs = []
for k, v in d26.items():
    exact = v['lt'] + v['prek_c']*W['prek'] + v['mid_c']*W['mid'] + v['sec_c']*W['sec'] + v['pov_c']*W['pov'] + v['el_c']*W['el'] \
        + v['s36_c']*W['s36'] + v['s55_c']*W['s55'] + v['s100_c']*W['s100'] + v['ss100_c']*W['ss100'] + v['ss250_c']*W['ss250']
    diffs.append((k, round(v['ltw'] - exact, 4)))
mx = max(diffs, key=lambda t: abs(t[1]))
log('FY2026 per-row 2dp rounding vs unrounded district: max |diff|', mx, 'sum diff %.4f' % sum(d for _, d in diffs),
    'districts with |diff|>0.005:', sum(1 for _, d in diffs if abs(d) > 0.005))
res['fy2026_rounding'] = dict(max=mx, n_over_0005=sum(1 for _, d in diffs if abs(d) > 0.005))

# Sparsity band reproduction FY2026
def aoe_band(v):
    bs = [b for b in ('s36', 's55', 's100') if v[b + '_c']]
    return bs[0] if len(bs) == 1 else (None if not bs else 'MULTI:' + ','.join(bs))
spars = {}
for yr in (2020, 2021, 2022, 2023, 2024):
    for area in ('lw', 'land'):
        ok = 0; bad = []
        for k, v in d26.items():
            dens, miss = density(v['members'], yr, area)
            b = band_of(dens)
            if b == aoe_band(v): ok += 1
            else: bad.append((k, v['name'], round(dens, 2) if dens else None, aoe_band(v), b, miss))
        spars[(yr, area)] = (ok, bad)
        log(f'FY2026 sparsity band match pop{yr} {area}: {ok}/{len(d26)}', [b[:5] for b in bad][:8])
res['fy2026_sparsity'] = {f'{y}-{a}': v[0] for (y, a), v in spars.items()}
res['fy2026_sparsity_bad_2023_lw'] = spars[(2023, 'lw')][1]
res['fy2026_sparsity_bad_2023_land'] = spars[(2023, 'land')][1]
# Newport Town (T140) FY2026: AOE's band is 36-55 (s55, weight 0.12). Which population years fit?
for yr in (2020, 2021, 2022, 2023, 2024):
    dn, _ = density(['T140'], yr, 'lw')
    log(f'FY2026 Newport Town T140 density pop{yr} lw {dn:.2f}: band {band_of(dn)}, AOE band {aoe_band(d26["T140"])}, fits {band_of(dn) == aoe_band(d26["T140"])}')
# exactly-55 / near-boundary
near = []
for k, v in d26.items():
    for area in ('lw', 'land'):
        dens, _ = density(v['members'], 2023, area)
        if dens and (abs(dens - 55) < 1.5 or abs(dens - 36) < 1 or abs(dens - 100) < 2):
            near.append((k, v['name'], area, round(dens, 3), aoe_band(v), bool(v['ss100_c'] or v['ss250_c'])))
log('FY2026 near-boundary densities (pop2023):', near)
res['fy2026_near_boundary'] = near
# small-school eligibility vs density (AOE measure)
ss_incons = []
for k, v in d26.items():
    dens, _ = density(v['members'], 2023, 'lw')
    has_ss = bool(v['ss100_c'] or v['ss250_c'])
    if has_ss and dens is not None and dens > 55:
        ss_incons.append((k, v['name'], round(dens, 2), 'has small-school weight but density>55'))
    if has_ss and aoe_band(v) == 's100':
        ss_incons.append((k, v['name'], round(dens, 2) if dens else None, 'has small-school weight but AOE band is 55-100'))
log('FY2026 small-school-vs-density inconsistencies:', ss_incons)
res['fy2026_ss_density_incons'] = ss_incons

# Town-share (TORO) percentages sum to 1 per union
pct_bad = []
for k, v in d26.items():
    if not k.startswith('U'): continue
    s = sum(x['toro_pct'] for x in dist26[k] if x['town'] != k)
    if abs(s - 1) > 0.00015: pct_bad.append((k, round(s, 5)))
log('FY2026 union town-share sums != 1 (±0.00015):', len(pct_bad), pct_bad[:10])
res['fy2026_pct_bad'] = pct_bad

# ---------------------------------------------------------------- Dashboard enrollment (Oct 1)
K12 = ['Kindergarten Full Time','Kindergarten Part Time','First Grade','Second Grade','Third Grade','Fourth Grade','Fifth Grade','Sixth Grade','Seventh Grade','Eighth Grade','Ninth Grade','Tenth Grade','Eleventh Grade','Twelfth Grade']
enr = collections.defaultdict(dict)  # school -> fy -> (k12, prek)
with open(f'{REPO}/intake/aoe-enrollment/2026-dashboard/Vermont-Education-Dashboard-Enrollment-2004-2026.csv') as f:
    for row in csv.DictReader(f):
        if row['Data Collection Name'] != 'DC#06_FALL_ADM_Official': continue
        try:
            enr[row['School Identifier']][int(row['School Year'])] = (sum(float(row[c] or 0) for c in K12), float(row['Preschool'] or 0))
        except ValueError:
            pass

# ---------------------------------------------------------------- FY2028 calculator
wb28 = openpyxl.load_workbook(FY28, data_only=True)
m = wb28['ModelData']
def cv(r, c):
    v = m.cell(r, ci(c)).value
    return v
rows28 = []
for r in range(17, 575):
    a = cv(r, 'A')
    if a is None: continue
    rec = dict(row=r, town=a, lea=cv(r, 'C'), name=cv(r, 'D'), key=cv(r, 'E'))
    for c, k in dict(I='lt', J='prek_c', K='prek_w', L='k5_c', M='k5_w', N='mid_c', O='mid_w', P='sec_c', Q='sec_w', R='pov_c', S='pov_w',
                     T='el_c', U='el_w', V='s36_c', W='s36_w', X='s55_c', Y='s55_w', Z='s100_c', AA='s100_w', AB='ss100_c', AC='ss100_w',
                     AD='ss250_c', AE='ss250_w', AF='added', AG='ltw', AH='dist_added', AI='dist_ltw').items():
        v = cv(r, c); rec[k] = v if isinstance(v, (int, float)) else 0
    rows28.append(rec)
# side tables keyed by TORO-town key
frl = {}; 
for r in range(17, 802):
    k = cv(r, 'AT')
    if k: frl[k] = dict(p_prior=cv(r, 'AW') or 0, p_cur=cv(r, 'AX') or 0, p_avg=cv(r, 'AY') or 0, e_prior=cv(r, 'BA') or 0, e_cur=cv(r, 'BB') or 0, e_avg=cv(r, 'BC') or 0)
dens28 = {}; area28 = {}
for r in range(17, 802):
    k = cv(r, 'BN')
    if k: dens28[k] = dict(area=cv(r, 'BQ') or 0, pop=cv(r, 'BR') or 0, darea=cv(r, 'BS') or 0, dpop=cv(r, 'BT') or 0, dens=cv(r, 'BU') or 0)
adm28 = {}
for r in range(17, 802):
    k = cv(r, 'DE')
    if k: adm28[k] = dict(fy27=cv(r, 'DH') or 0, fy26=cv(r, 'DI') or 0, fy25=cv(r, 'DJ') or 0, fy24=cv(r, 'DK') or 0)
sps28 = {}
for r in range(17, 802):
    k = cv(r, 'CB')
    if k: sps28[k] = dict(prek=cv(r, 'CE') or 0, k5=cv(r, 'CF') or 0, mid=cv(r, 'CG') or 0, sec=cv(r, 'CH') or 0, dist=cv(r, 'CI') or 0, su=cv(r, 'CJ') or 0)
schools28 = []
for r in range(15, 802):
    lea = cv(r, 'DR')
    if lea and cv(r, 'DT'):
        schools28.append(dict(lea=lea, sid=cv(r, 'DT'), name=cv(r, 'DU'), fy26=cv(r, 'DW') or 0, fy27=cv(r, 'DX') or 0, avg=cv(r, 'DY')))

data28 = [x for x in rows28 if x['lt'] or x['pov_c']]
mm = collections.Counter(); mmx = collections.defaultdict(list)
checks28 = [('prek', 'prek_c', 'prek_w', W['prek']), ('mid', 'mid_c', 'mid_w', W['mid']), ('sec', 'sec_c', 'sec_w', W['sec']),
            ('pov', 'pov_c', 'pov_w', W['pov']), ('el', 'el_c', 'el_w', W['el']), ('s36', 's36_c', 's36_w', W['s36']),
            ('s55', 's55_c', 's55_w', W['s55']), ('s100', 's100_c', 's100_w', W['s100']), ('ss100', 'ss100_c', 'ss100_w', W['ss100']),
            ('ss250', 'ss250_c', 'ss250_w', W['ss250'])]
for x in data28:
    for nm, c, w, wt in checks28:
        if abs(r2(x[c] * wt) - x[w]) > 0.0051:
            mm[nm] += 1; mmx[nm].append((x['key'], x[c], x[w]))
    if x['k5_w']: mm['k5_nonzero'] += 1
    f = frl.get(x['key'])
    if f is None: mm['no_frl_row'] += 1
    else:
        if abs(f['p_avg'] - x['pov_c']) > 0.0011: mm['pov_ne_2yr'] += 1; mmx['pov_ne_2yr'].append((x['key'], x['pov_c'], f))
        if abs((f['p_prior'] + f['p_cur']) / 2 - f['p_avg']) > 0.0011: mm['pov_avg_formula'] += 1
        if abs(f['e_avg'] - x['el_c']) > 0.0011: mm['el_ne_2yr'] += 1; mmx['el_ne_2yr'].append((x['key'], x['el_c'], f))
    a = adm28.get(x['key']); s = sps28.get(x['key'])
    if a is None: mm['no_adm_row'] += 1
    else:
        lt_hyp = (a['fy26'] + a['fy27']) / 2 + (s['dist'] if s else 0)
        lt_hyp2 = (a['fy26'] + a['fy27']) / 2 + (s['su'] if s else 0)
        if abs(r2(lt_hyp) - x['lt']) > 0.011 and abs(r2(lt_hyp2) - x['lt']) > 0.011:
            mm['lt_not_avg_plus_sps'] += 1; mmx['lt_not_avg_plus_sps'].append((x['key'], x['lt'], a, s))
    sc = x['s36_c'] + x['s55_c'] + x['s100_c']
    if sc and abs(sc - x['lt']) > 0.011: mm['spars_count_ne_lt'] += 1
    if abs(x['lt'] + sum(x[w] for _, _, w, _ in checks28) - x['ltw']) > 0.011: mm['row_ltw'] += 1; mmx['row_ltw'].append((x['key'], x['ltw']))
log('FY2028 data rows', len(data28), 'checks:', dict(mm))
for k, v in mmx.items(): log('  ', k, len(v), v[:6])
res['fy2028_row_checks'] = dict(mm)
# district totals
dist28 = collections.OrderedDict()
for x in rows28: dist28.setdefault(x['lea'], []).append(x)
d28 = {}
for lea, rs in dist28.items():
    data = [x for x in rs if x['lt'] or x['pov_c']]
    if not data: continue
    agg = {k: sum(x[k] for x in data) for k in ['lt', 'ltw', 'ss100_c', 'ss250_c', 's36_c', 's55_c', 's100_c', 'pov_c', 'el_c']}
    agg['members'] = sorted({x['town'] for x in data if str(x['town']).startswith('T')})
    dr = [x for x in rs if x['town'] == lea]
    agg['cell'] = dr[0]['dist_ltw'] if dr else None
    agg['name'] = rs[0]['name']
    d28[lea] = agg
bad = [(k, v['ltw'], v['cell']) for k, v in d28.items() if v['cell'] is not None and abs(v['ltw'] - v['cell']) > 0.011]
log('FY2028 districts', len(d28), 'sum-of-rows vs AI district cell mismatches', len(bad), bad[:5])
log('FY2028 statewide AI13 %s, sum %.2f' % (cv(13, 'AI'), sum(v['ltw'] for v in d28.values())))
res['fy2028_statewide'] = dict(cell=cv(13, 'AI'), sum=round(sum(v['ltw'] for v in d28.values()), 2), ndist=len(d28))

# FY2028 area: land vs land+water
area_lw = area_land = area_other = 0; other = []
for k, dd in dens28.items():
    if not str(k).startswith('U') and not str(k).startswith('T'): continue
    tid = k[-4:]
    e = ID2ENT.get(tid); t = TOWN.get(e)
    if not dd['area'] or t is None: continue
    if abs(dd['area'] - (t['land_sq_mi'] + t['water_sq_mi'])) < 0.02: area_lw += 1
    elif abs(dd['area'] - t['land_sq_mi']) < 0.02: area_land += 1
    else: area_other += 1; other.append((k, dd['area'], round(t['land_sq_mi'], 4), t['water_sq_mi']))
log(f'SUPERSEDED, entry-level (a town repeats per district row; 0.02 tolerance leaves some unclassified; use repro2 distinct-town line): FY2028 town areas: land+water {area_lw}, land-only {area_land}, neither {area_other}', other[:10])
res['fy2028_area'] = dict(lw=area_lw, land=area_land, other=area_other, other_ex=other[:20])
# FY2028 pop vs sbe 2024 (to see year used)
popcmp = collections.Counter()
for k, dd in dens28.items():
    tid = str(k)[-4:]; e = ID2ENT.get(tid); t = TOWN.get(e)
    if not dd['pop'] or t is None: continue
    for y in ('2022', '2023', '2024'):
        if dd['pop'] == t['population'][y]: popcmp[y] += 1
    popcmp['n'] += 1
log('FY2028 town pop equal to sbe year counts:', dict(popcmp))
# FY2028 band check from AOE district density BU, and recompute with land-only
b28_ok = 0; b28_bad = []; land_flip = []
for lea, v in d28.items():
    dd = dens28.get(lea + lea)
    if not dd: continue
    aob = [b for b in ('s36', 's55', 's100') if v[b + '_c']]
    aob = aob[0] if aob else None
    dens = dd['dpop'] / dd['darea'] if dd['darea'] else None
    if band_of(dens) == aob: b28_ok += 1
    else: b28_bad.append((lea, v['name'], dd['dens'], dens, aob))
    # land-only recompute with AOE's own pop
    land = 0; ok = True
    for tid in v['members']:
        t = TOWN.get(ID2ENT.get(tid))
        if t is None: ok = False; break
        land += t['land_sq_mi']
    if ok and land and dens is not None:
        dl = dd['dpop'] / land
        if band_of(dl) != band_of(dens) or ((dl <= 55) != (dens <= 55)):
            land_flip.append((lea, v['name'], round(dens, 2), round(dl, 2), band_of(dens), band_of(dl),
                              'ss_elig_flip' if (dl <= 55) != (dens <= 55) else ''))
log(f'FY2028 band vs AOE density BU: {b28_ok}/{len(d28)}', b28_bad[:10])
log('FY2028 land-only would change band/small-school eligibility for:', land_flip)
res['fy2028_band_ok'] = b28_ok; res['fy2028_band_bad'] = b28_bad; res['fy2028_land_flip'] = land_flip
# District density rounding (BU shows 1 dp?)
rnd = [(k, v['dens'], v['dpop'] / v['darea']) for k, v in dens28.items() if v['darea']]
log('FY2028 BU vs pop/area examples:', rnd[:5])
edge = [(k, round(d, 4), b) for k, b, d in rnd if 54 < d < 56.5 or 35 < d < 37 or 99 < d < 101]
log('FY2028 near boundaries (BU, exact):', edge)
res['fy2028_edge'] = edge

# FY2028 small school reproduction
sch_by_lea = collections.defaultdict(list)
for s in schools28: sch_by_lea[s['lea']].append(s)
ss_ok = 0; ss_bad = []; stat_diff = []; prek_diff = []
for lea, v in d28.items():
    dd = dens28.get(lea + lea, {})
    dens = dd['dpop'] / dd['darea'] if dd.get('darea') else None
    elig = dens is not None and dens <= 55
    c100 = c250 = 0
    for s in sch_by_lea.get(lea, []):
        a = s['avg'] if s['avg'] is not None else (s['fy26'] + s['fy27']) / 2
        if a < 100: c100 += a
        elif a < 250: c250 += a
    if not elig: c100 = c250 = 0
    if abs(c100 - v['ss100_c']) < 0.06 and abs(c250 - v['ss250_c']) < 0.06: ss_ok += 1
    else: ss_bad.append((lea, v['name'], round(dens, 2) if dens else None, (c100, c250), (round(v['ss100_c'], 2), round(v['ss250_c'], 2))))
    # statutory years: two most recently completed = FY25, FY26 (dashboard 2025, 2026)
    if elig:
        s100 = s250 = 0; p100 = p250 = 0
        for s in sch_by_lea.get(lea, []):
            e = enr.get(s['sid'], {})
            if 2025 in e and 2026 in e:
                a = (e[2025][0] + e[2026][0]) / 2
                ap = (e[2025][0] + e[2025][1] + e[2026][0] + e[2026][1]) / 2
            else:
                a = None; ap = None
            if a is None: continue
            if a < 100: s100 += a
            elif a < 250: s250 += a
            # AOE years with preschool included
            e26 = e.get(2026)
        aoe_w = W['ss100'] * v['ss100_c'] + W['ss250'] * v['ss250_c']
        st_w = W['ss100'] * s100 + W['ss250'] * s250
        stat_diff.append((lea, v['name'], round(aoe_w, 2), round(st_w, 2), round(st_w - aoe_w, 2)))
log(f'SUPERSEDED, count basis (use repro2: 145/148 from weights): FY2028 small-school counts reproduced from school table: {ss_ok}/{len(d28)}', ss_bad[:10])
log('FY2028 dashboard check: DW (FY26) == dashboard 2026 K-12 for',
    sum(1 for s in schools28 if s['sid'] in enr and 2026 in enr[s['sid']] and enr[s['sid']][2026][0] == s['fy26']), 'of', len(schools28))
sd = [t for t in stat_diff if abs(t[4]) > 0.005]
log('SUPERSEDED, count basis (use repro2: 53 of 74 differ, AOE 1385.78 vs statute 1313.09): FY2028 small-school weight AOE(FY26+FY27) vs statute(FY25+FY26): districts differing', len(sd), 'of', len(stat_diff),
    'net %.2f' % sum(t[4] for t in stat_diff), 'gross %.2f' % sum(abs(t[4]) for t in stat_diff))
for t in sorted(sd, key=lambda t: -abs(t[4]))[:15]: log('   ', t)
res['fy2028_ss_ok'] = ss_ok; res['fy2028_ss_bad'] = ss_bad; res['fy2028_ss_stat'] = sd
res['fy2028_ss_stat_net'] = round(sum(t[4] for t in stat_diff), 2)

# FY2028 two-year vs one-year size (AOE corrected): one-year would use p_cur
d1 = 0; n = 0
for x in data28:
    f = frl.get(x['key'])
    if f: d1 += 1.03 * (f['p_cur'] - f['p_avg']) + 2.49 * (f['e_cur'] - f['e_avg'])
log('FY2028 single-year minus two-year poverty+EL weight, statewide %.2f' % d1)

# ---------------------------------------------------------------- FY2026 / FY2027 small school vs dashboard, by district
LEA_SCH = collections.defaultdict(list)
for s in schools28: LEA_SCH[s['lea']].append(s['sid'])
def ss_from_dash(lea, y1, y2, prek=False):
    c100 = c250 = 0; missing = 0
    for sid in LEA_SCH.get(lea, []):
        e = enr.get(sid, {})
        if y2 not in e: continue  # school not open in latest year
        a1 = e.get(y1, (0, 0)); a2 = e[y2]
        v1 = a1[0] + (a1[1] if prek else 0); v2 = a2[0] + (a2[1] if prek else 0)
        a = (v1 + v2) / 2
        if a < 100: c100 += a
        elif a < 250: c250 += a
    return c100, c250
for fy, yrsA, yrsS in ((2026, (2024, 2025), (2023, 2024)),):
    okA = okS = 0; n = 0; badA = []
    for lea, v in d26.items():
        dens, _ = density(v['members'], 2023, 'lw')
        if dens is None or dens > 55 or lea not in LEA_SCH: continue
        n += 1
        a = ss_from_dash(lea, *yrsA); s = ss_from_dash(lea, *yrsS)
        if abs(a[0] - v['ss100_c']) < 0.6 and abs(a[1] - v['ss250_c']) < 0.6: okA += 1
        else: badA.append((lea, v['name'], a, (round(v['ss100_c'], 2), round(v['ss250_c'], 2)), s))
        if abs(s[0] - v['ss100_c']) < 0.6 and abs(s[1] - v['ss250_c']) < 0.6: okS += 1
    log(f'SUPERSEDED, count basis (union member rows carry weights but no counts; use repro3 37/53): FY2026 small-school counts from dashboard: AOE-years hypothesis {yrsA} matches {okA}/{n}; statute years {yrsS} {okS}/{n}')
    for b in badA[:12]: log('   ', b)
    res['fy2026_ss_dash'] = dict(n=n, aoe_years=okA, statute_years=okS, bad=badA)
# FY2026 statutory-years size
tot_delta = 0; ch = []
for lea, v in d26.items():
    dens, _ = density(v['members'], 2023, 'lw')
    if dens is None or dens > 55 or lea not in LEA_SCH: continue
    s = ss_from_dash(lea, 2023, 2024)
    aw = v['ss100_w'] + v['ss250_w']; sw = W['ss100'] * s[0] + W['ss250'] * s[1]
    tot_delta += sw - aw
    if abs(sw - aw) > 0.5: ch.append((lea, v['name'], round(aw, 2), round(sw, 2)))
log('FY2026 small-school weight statute-years minus AOE: net %.2f; districts |diff|>0.5: %d' % (tot_delta, len(ch)), ch[:10])
res['fy2026_ss_stat_net'] = round(tot_delta, 2)
# FY2027: small_school published weight vs dashboard (AOE years 2025,2026) and statute (2024,2025)
ok27A = ok27S = n27 = 0; bad27 = []
y27 = {d['aoe_org_id']: d for d in w27['districts']}
for lea, d in y27.items():
    ssw = d.get('small_school')
    if not isinstance(ssw, (int, float)) or lea not in LEA_SCH: continue
    a = ss_from_dash(lea, 2025, 2026); s = ss_from_dash(lea, 2024, 2025)
    aw = W['ss100'] * a[0] + W['ss250'] * a[1]; sw = W['ss100'] * s[0] + W['ss250'] * s[1]
    if ssw == 0 and aw > 0 and lea in d28 and not d28[lea]['ss100_c'] and not d28[lea]['ss250_c']:
        continue  # density-ineligible; skip
    n27 += 1
    if abs(aw - ssw) < 0.2: ok27A += 1
    else: bad27.append((lea, d['entity'], ssw, round(aw, 2), round(sw, 2)))
    if abs(sw - ssw) < 0.2: ok27S += 1
log(f'FY2027 small-school weight from dashboard: AOE-years (FY25,FY26) {ok27A}/{n27}; statute-years (FY24,FY25) {ok27S}/{n27}')
for b in bad27[:12]: log('   ', b)
res['fy2027_ss_dash'] = dict(n=n27, aoe=ok27A, statute=ok27S, bad=bad27)

# ---------------------------------------------------------------- FY2027 published components
ok_sum = 0; bad_sum = []; band_ok = 0; band_bad = []; supp = []
for d in w27['districts']:
    vals = [d.get(k) for k in ('two_year_adm', 'grade', 'poverty_plus_el', 'sparsity', 'small_school', 'ltwadm')]
    if any(not isinstance(x, (int, float)) for x in vals):
        supp.append(d['entity']); continue
    lt, g, pe, sp, ss, tot = vals
    if abs(lt + g + pe + sp + ss - tot) <= 0.011: ok_sum += 1
    else: bad_sum.append((d['entity'], round(lt + g + pe + sp + ss - tot, 2)))
    ratio = sp / lt if lt else 0
    b = min((0, .07, .12, .15), key=lambda w: abs(w - ratio))
    if abs(r2(lt * b) - sp) <= 0.011 or abs(lt * b - sp) <= 0.011 * max(1, len(d.get('rows', [])) ) : band_ok += 1
    else: band_bad.append((d['entity'], lt, sp, round(ratio, 5)))
log(f'FY2027 identity two_year+grade+pov_el+sparsity+small = ltwadm: {ok_sum}/{len(w27["districts"]) - len(supp)}', bad_sum[:10], 'suppressed:', supp)
log(f'FY2027 sparsity == round(LT ADM x band): {band_ok}', band_bad[:10])
# FY2027 sparsity band reproduction with towns (district membership from FY2028 calculator, fallback FY2026)
mem = {k: v['members'] for k, v in d26.items()}
mem.update({k: v['members'] for k, v in d28.items()})
sp27 = {}
for yr in (2023, 2024):
    for area in ('lw', 'land'):
        ok = 0; badl = []; n = 0
        for d in w27['districts']:
            lt, sp = d.get('two_year_adm'), d.get('sparsity')
            if not isinstance(lt, (int, float)) or not isinstance(sp, (int, float)) or not lt: continue
            members = mem.get(d['aoe_org_id']) or ([d['aoe_org_id']] if d['aoe_org_id'].startswith('T') else None)
            if not members: continue
            n += 1
            ratio = sp / lt
            ab = {0: None, .07: 's100', .12: 's55', .15: 's36'}[min((0, .07, .12, .15), key=lambda w: abs(w - ratio))]
            dens, miss = density(members, yr, area)
            if band_of(dens) == ab: ok += 1
            else: badl.append((d['aoe_org_id'], d['entity'], round(dens, 2) if dens else None, ab, band_of(dens)))
        sp27[(yr, area)] = (ok, n, badl)
        log(f'FY2027 sparsity band pop{yr} {area}: {ok}/{n}', badl[:8])
res['fy2027_sparsity'] = {f'{y}-{a}': [v[0], v[1]] for (y, a), v in sp27.items()}
res['fy2027_sparsity_bad'] = {f'{y}-{a}': v[2] for (y, a), v in sp27.items()}
log('FY2027 statewide: sheet %.2f, unsuppressed sum %.2f, recomputed %.2f' % (
    w27['statewide_ltwadm_sheet_total'], w27['statewide_ltwadm_unsuppressed_sum'],
    sum(d['ltwadm'] for d in w27['districts'] if isinstance(d.get('ltwadm'), (int, float)))))

# ---------------------------------------------------------------- FY2025
lt25 = sum(d['lt_adm'] for d in w25['districts']); p25 = sum(d['poverty_count'] for d in w25['districts']); e25 = sum(d['el_count'] for d in w25['districts'])
log('FY2025 sums: LT ADM %.2f  poverty %.2f (x1.03=%.2f)  EL %.2f (x2.49=%.2f); comparison PDF: 83,368.11 / 37,345.91 / 4,663.96' % (lt25, p25, p25 * 1.03, e25, e25 * 2.49))
res['fy2025_sums'] = dict(lt=round(lt25, 2), pov=round(p25, 2), pov_w=round(p25 * 1.03, 2), el=round(e25, 2), el_w=round(e25 * 2.49, 2), n=len(w25['districts']))

# ---------------------------------------------------------------- one-year vs two-year (FY2026, FY2027) from town subgroups
def sub(fn):
    d = yaml.safe_load(open(f'{REPO}/warehouse/aoe-adm-subgroups/{fn}'))
    out = {}
    for t in d['towns']:
        p, e = t.get('nslelg'), t.get('ell')
        out[t['aoe_org_id']] = (p if isinstance(p, (int, float)) else None, e if isinstance(e, (int, float)) else None)
    return out
s24, s25, s26 = sub('town-sy24.yaml'), sub('town-sy25.yaml'), sub('town-sy26.yaml')
# FY2026 rows vs sy25
match = close = far = miss = 0; farx = []
for x in datarows:
    t = x['town']
    if t not in s25 or s25[t][0] is None: miss += 1; continue
    dlt = abs(s25[t][0] - x['pov_c'])
    if dlt < 0.011: match += 1
    elif dlt < 2: close += 1
    else: far += 1; farx.append((t, x['lea'], x['pov_c'], s25[t][0]))
log(f'SUPERSEDED row-level (each town-by-district row vs whole town; wrong for towns in two districts): FY2026 row poverty vs town-sy25 nslelg: exact {match}, within 2 {close}, further {far}, unavailable {miss}', farx[:6])
# Valid check: sum each town's rows across districts first, then compare with the whole town.
tp = collections.defaultdict(float)
for x in datarows:
    if x['town'].startswith('T'): tp[x['town']] += x['pov_c']
ag = dict(exact=0, close=0, far=0, unavail=0); farx2 = []
for t in sorted(tp):
    p = s25.get(t, (None, None))[0]
    if p is None: ag['unavail'] += 1; continue
    dlt = abs(p - tp[t])
    if dlt < 0.011: ag['exact'] += 1
    elif dlt < 2: ag['close'] += 1
    else: ag['far'] += 1; farx2.append((t, round(tp[t], 2), p))
log(f"FY2026 distinct-town poverty vs town-sy25 nslelg (rows summed per town; {len(tp)} towns): exact {ag['exact']}, within 2 {ag['close']}, further {ag['far']}, unavailable {ag['unavail']}", farx2[:6])
res['fy2026_poverty_town'] = dict(ag, n=len(tp), far_ex=farx2[:20])
# vs sy24 (to show not two-year average)
def cmp_avg(rows, cur, prev, label):
    ex_cur = ex_avg = n = 0; delta_w = 0; dd = collections.defaultdict(float); skipped = 0
    for x in rows:
        t = x['town']
        if t not in cur or t not in prev or cur[t][0] is None or prev[t][0] is None or cur[t][1] is None or prev[t][1] is None:
            skipped += 1; continue
        n += 1
        if abs(cur[t][0] - x['pov_c']) < 0.6: ex_cur += 1
        if abs((cur[t][0] + prev[t][0]) / 2 - x['pov_c']) < 0.6: ex_avg += 1
        dw = 1.03 * ((cur[t][0] + prev[t][0]) / 2 - x['pov_c']) + 2.49 * ((cur[t][1] + prev[t][1]) / 2 - x['el_c'])
        delta_w += dw; dd[x['lea']] += dw
    up = sum(1 for v in dd.values() if v > 0.005); dn = sum(1 for v in dd.values() if v < -0.005)
    log(f'{label}: rows compared {n} (skipped {skipped}); AOE count within 0.6 of current-year {ex_cur}, of two-year avg {ex_avg}; '
        f'two-year minus AOE weighted pupils statewide {delta_w:.2f}; districts up {up} down {dn}')
    big = sorted(dd.items(), key=lambda t: -abs(t[1]))[:6]
    log('    largest:', [(k, round(v, 2)) for k, v in big])
    return dict(n=n, skipped=skipped, cur=ex_cur, avg=ex_avg, delta=round(delta_w, 2), up=up, down=dn, largest=[(k, round(v, 2)) for k, v in big])
res['fy2026_two_year'] = None
log('NOT COMPUTED here: town-sy24 has no poverty or EL values, so the old one-year vs two-year block compared nothing. Two-year sizing for FY2026 and FY2027 is in repro2.')
res['fy2028_frl_prior_vs_sy26'] = None
# FY2028 prior-year FRL (FY27 = sy26?) vs town-sy26
m_ = 0; n_ = 0
for x in data28:
    f = frl.get(x['key']); t = x['town']
    if f and t in s26 and s26[t][0] is not None:
        n_ += 1
        if abs(s26[t][0] - f['p_prior']) < 0.6: m_ += 1
log(f'SUPERSEDED row-level: FY2028 calculator prior-year FRL vs town-sy26 nslelg within 0.6: {m_}/{n_}')
fp = collections.defaultdict(float); fseen = set()
for x in data28:
    f = frl.get(x['key'])
    if f and str(x['town']).startswith('T'): fp[x['town']] += f['p_prior']; fseen.add(x['town'])
m2 = n2 = 0
for t in sorted(fseen):
    p = s26.get(t, (None, None))[0]
    if p is None: continue
    n2 += 1
    if abs(p - fp[t]) < 0.6: m2 += 1
log(f'FY2028 calculator prior-year FRL summed per town vs town-sy26 nslelg within 0.6: {m2}/{n2}')

json.dump(res, open(f'{OUT}/results.json', 'w'), indent=1, default=str)
open(f'{OUT}/repro.log', 'w').write('\n'.join(log_lines) + '\n')
