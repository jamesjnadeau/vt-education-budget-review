"""Check 1: AOE edspend 'pupils' == AOE weighting LTWADM; spending_per_pupil == spending/pupils;
statewide total and alternative statewide averages."""
import sys
sys.path.insert(0, '/workspace/scratch/law-audit/tax')
from load import *

for fy in (2025, 2026):
    e = edspend(fy)
    w = weighting(fy)
    wmap = {}
    for d in w['districts']:
        v = d.get('ltwadm_published', d.get('ltwadm'))
        wmap[d['aoe_org_id']] = v
    n = 0; pp_bad = []; pup_bad = []; missing = []
    tot_sp = tot_pu = 0
    for d in e['districts']:
        n += 1
        sp, pu, ppp = d['education_spending'], d['pupils'], d['spending_per_pupil']
        tot_sp += sp; tot_pu += pu
        if pu and abs(round(sp / pu, 2) - ppp) > 0.0051:
            pp_bad.append((d['name_as_published'], sp, pu, ppp, round(sp / pu, 2)))
        lw = wmap.get(d['aoe_org_id'])
        if lw is None:
            missing.append(d['name_as_published'])
        elif isinstance(lw, (int, float)) and abs(lw - pu) > 0.005:
            pup_bad.append((d['name_as_published'], pu, lw))
    st = e['statewide_total']
    print(f'FY{fy}: {n} edspend districts; weighting districts {len(wmap)}')
    print('  spending_per_pupil != round(spending/pupils,2):', len(pp_bad), pp_bad[:5])
    print('  pupils != weighting LTWADM:', len(pup_bad), pup_bad[:10])
    print('  edspend districts with no weighting row:', len(missing), missing[:10])
    print(f'  sum spending {tot_sp} vs statewide {st["education_spending"]}; sum pupils {tot_pu:.2f} vs {st["pupils"]}')
    print(f'  statewide pp stated {st["spending_per_pupil"]}, recomputed {st["education_spending"]/st["pupils"]:.4f}')
    pps = [d['spending_per_pupil'] for d in e['districts'] if d['pupils'] and d['education_spending']]
    print(f'  simple mean of district pp (nonzero rows, n={len(pps)}): {sum(pps)/len(pps):.2f}; median {sorted(pps)[len(pps)//2]:.2f}')
    if fy == 2026:
        print('  weighting statewide_ltwadm', w.get('statewide_ltwadm'))

# FY2027: weighting only
w = weighting(2027)
s = sum(d['ltwadm'] for d in w['districts'] if isinstance(d.get('ltwadm'), (int, float)))
print('FY2027 weighting districts', len(w['districts']), 'unsuppressed sum', round(s, 2), 'sheet total', w['statewide_ltwadm_sheet_total'])

# Excess threshold arithmetic
avg25_total = edspend(2025)['statewide_total']
a = avg25_total['education_spending'] / avg25_total['pupils']
for fy, thr in ((2026, 15926), (2027, 16470), ('2027-alt', 16746)):
    base = thr / 1.18
    print(f'threshold {fy} {thr}: /1.18 = {base:.2f}; implied inflation factor vs FY2025 total/total {a:.2f}: {base/a:.5f}')
print('engine thresholds: 13497*1.18 =', 13497 * 1.18, ' 13958*1.18 =', 13958 * 1.18)
