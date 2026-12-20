"""Join/consistency audit of AOE warehouse datasets. Run from repo root: python3 <this>."""
import os as _os
_HERE = _os.path.dirname(_os.path.abspath(__file__))
_REPO = _os.path.abspath(_os.path.join(_HERE, '..', '..', '..', '..'))
# The FY2028 calculator: the newest version in intake by default; set FY28_CALC to check another.
FY28_CALC = _os.environ.get('FY28_CALC', _os.path.join(_REPO, 'intake', 'aoe-weighting', 'fy2028', 'FY28 LTWADM Calculator 2026-12-18.xlsx'))

import yaml, json, collections, glob, os
R = _REPO + '/'
L = lambda p: yaml.safe_load(open(R + p))
reg = {n: {r['slug']: r for r in json.load(open(R + f'registry/entities/{n}.json'))['records']} for n in ['town', 'ud', 'sd', 'su']}
allreg = {}
for n in reg: allreg.update(reg[n])
ids = {r['aoe_org_id']: s for s, r in allreg.items() if r.get('aoe_org_id')}
print('registry', {n: len(v) for n, v in reg.items()})

def dupes(xs):
    return [k for k, c in collections.Counter(xs).items() if c > 1]

print('\n## rows / dupes / unmatched ids per dataset-year')
ed = {}
for y in (2023, 2024, 2025, 2026):
    d = L(f'warehouse/aoe-edspend/fy{y}.yaml'); ed[y] = d
    for part in ('towns', 'districts'):
        es = [x['entity'] for x in d[part]]
        un = [x['entity'] for x in d[part] if x['entity'] not in allreg]
        idm = [x['entity'] for x in d[part] if x.get('aoe_org_id') and ids.get(x['aoe_org_id']) != x['entity']]
        print(f'edspend fy{y} {part}: rows={len(es)} dupes={dupes(es)} not_in_registry={un} id_mismatch={idm}')
    s = sum(x['pupils'] or 0 for x in d['districts']); sp = sum(x['education_spending'] or 0 for x in d['districts'])
    t = d['statewide_total']
    print(f'  statewide stated pupils={t["pupils"]} sum(district pupils)={s:.2f} diff={s-t["pupils"]:.2f}; spending stated={t["education_spending"]} sum={sp} diff={sp-t["education_spending"]}')
    st = sum(x.get('pupils') or 0 for x in d['towns']) if 'pupils' in d['towns'][0] else None
    print('  towns have pupils key:', 'pupils' in d['towns'][0], ' keys:', list(d['towns'][0].keys()))
    print('  discrepancies:', [(x['kind'], x['entity']) for x in d['discrepancies']])

w25 = L('warehouse/aoe-weighting/fy2025.yaml'); w26 = L('warehouse/aoe-weighting/fy2026.yaml'); w27 = L('warehouse/aoe-weighting/fy2027.yaml')
for nm, w in (('w25', w25), ('w26', w26), ('w27', w27)):
    es = [x['entity'] for x in w['districts']]
    un = [e for e in es if e not in allreg]
    idm = [x['entity'] for x in w['districts'] if x.get('aoe_org_id') and ids.get(x['aoe_org_id']) != x['entity']]
    print(f'weighting {nm}: rows={len(es)} dupes={dupes(es)} not_in_registry={un} id_mismatch={idm}')

print('\n## weighting vs edspend, same fiscal year (district level)')
for y, w in ((2025, w25), (2026, w26)):
    edd = {x['entity']: x for x in ed[y]['districts']}
    wd = {x['entity']: x for x in w['districts']}
    print(f'FY{y}: only in weighting={sorted(set(wd)-set(edd))} only in edspend={sorted(set(edd)-set(wd))}')
    diffs = []
    for e in set(wd) & set(edd):
        a = wd[e].get('ltwadm_published', wd[e].get('lt_adm')) if y == 2026 else None
        if y == 2026:
            a = wd[e]['ltwadm_published']
        else:
            a = wd[e]['lt_adm']
        b = edd[e]['pupils']
        if a is None or b is None or abs(a - b) > 0.011:
            diffs.append((e, a, b))
    print(f'  pupils differ >0.011: {len(diffs)}', diffs[:12])
    if y == 2025:
        sd = [(e, wd[e]['education_spending'], edd[e]['education_spending']) for e in set(wd) & set(edd) if wd[e].get('education_spending') != edd[e]['education_spending']]
        print('  FY25 spending differ:', len(sd), sd[:8])

print('\n## FY26 weighting internal: component sums, district sums, statewide')
bad_row = []; bad_dist = []
tot = 0
for d in w26['districts']:
    s = 0
    for r in d['rows']:
        comp = r['grade_weighted']['prek'] + r['grade_weighted']['middle'] + r['grade_weighted']['secondary'] + r['lt_adm'] + r['poverty_weighted'] + r['el_weighted'] + r['sparsity_weighted'] + r['small_school_weighted']
        if abs(comp - r['ltwadm']) > 0.03: bad_row.append((r['town_entity'], round(comp, 2), r['ltwadm']))
        s += r['ltwadm']
    if abs(s - d['ltwadm_published']) > 0.03: bad_dist.append((d['entity'], round(s, 2), d['ltwadm_published']))
    tot += d['ltwadm_published']
print('rows where components!=ltwadm (>0.03):', len(bad_row), bad_row[:8])
print('districts where town rows sum != district published:', len(bad_dist), bad_dist[:8])
print(f'sum district published={tot:.2f} statewide stated={w26["statewide_ltwadm"]} diff={tot-w26["statewide_ltwadm"]:.2f}')
print('FY27: sum ltwadm', round(sum((x['ltwadm'] if isinstance(x['ltwadm'], (int, float)) else 0) for x in w27['districts']), 2), 'sheet total', w27['statewide_ltwadm_sheet_total'], 'unsuppressed sum', w27['statewide_ltwadm_unsuppressed_sum'])
sup = [x['entity'] for x in w27['districts'] if any(isinstance(v, dict) for v in x.values())]
print('FY27 suppressed rows:', len(sup), sup)
bad27 = []
for x in w27['districts']:
    vals = [x[k] for k in ('two_year_adm', 'grade', 'poverty_plus_el', 'sparsity', 'small_school', 'ltwadm')]
    if all(isinstance(v, (int, float)) for v in vals):
        if abs(sum(vals[:5]) - vals[5]) > 0.03: bad27.append((x['entity'], round(sum(vals[:5]), 2), vals[5]))
print('FY27 components!=ltwadm:', len(bad27), bad27[:8])
bad25 = 0
print('FY25 sum lt_adm', round(sum(x['lt_adm'] for x in w25['districts']), 2), 'edspend FY25 statewide', ed[2025]['statewide_total']['pupils'])

print('\n## towns served by >1 district in edspend FY26 and weighting FY26 towns')
multi = [(t['entity'], [u['entity'] for u in t['union_districts']]) for t in ed[2026]['towns'] if len(t.get('union_districts') or []) > 1]
print('edspend FY26 towns with >1 union_districts:', len(multi), multi[:10])
nod = [t['entity'] for t in ed[2026]['towns'] if not t.get('union_districts')]
print('towns with no union district listed (own town district?):', len(nod))
tw = w26['towns']
mw = [(t['entity'], [b['entity'] for b in t['by_district']]) for t in tw if len(t['by_district']) > 1]
print('weighting FY26 towns split across districts:', len(mw), mw)
tn = {t['entity'] for t in tw}
print('edspend FY26 towns not in weighting towns:', sorted({t['entity'] for t in ed[2026]['towns']} - tn)[:30])
print('weighting towns not in edspend towns:', sorted(tn - {t['entity'] for t in ed[2026]['towns']})[:30])
# town share: sum of by_district ltwadm == district ltwadm?
dsum = collections.defaultdict(float)
for t in tw:
    for b in t['by_district']: dsum[b['entity']] += b['ltwadm']
bd = [(e, round(v, 2), x['ltwadm_published']) for x in w26['districts'] for e, v in [(x['entity'], dsum.get(x['entity'], 0))] if abs(v - x['ltwadm_published']) > 0.05]
print('district total (sum of town by_district) != district published:', len(bd), bd[:10])
print('sum of town total_ltwadm', round(sum(t['total_ltwadm'] for t in tw), 2))

print('\n## edspend FY26 towns vs district membership (registry member_towns / operated_by)')
for e, ds in multi[:0]: pass
mism = []
for t in ed[2026]['towns']:
    r = reg['town'].get(t['entity'])
    if not r: continue
    ops = [u['entity'] for u in t.get('union_districts') or []]
    if r['operated_by'] and ops and r['operated_by'] not in ops: mism.append((t['entity'], r['operated_by'], ops))
print('registry operated_by not among edspend union_districts:', len(mism), mism[:15])
mm = []
for s, u in reg['ud'].items():
    for tn_ in u['member_towns']:
        t = next((x for x in ed[2026]['towns'] if x['entity'] == tn_), None)
        if t and s not in [x['entity'] for x in t.get('union_districts') or []]: mm.append((s, tn_))
print('registry ud.member_towns not reflected in edspend FY26:', len(mm), mm[:15])

print('\n## act84')
a = L('warehouse/aoe-act84/fy2025.yaml')
aes = [x['entity'] for x in a['districts']]
print('act84 rows', len(aes), 'dupes', dupes(aes), 'not in registry', [e for e in aes if e not in allreg], 'not in edspend FY24/25/26 districts', [e for e in aes if e not in {x['entity'] for x in ed[2026]['districts']}])
print('act84 sum pre_act127_ltw_adm', round(sum(x['pre_act127_ltw_adm'] for x in a['districts']), 2), 'stated total', a['total']['pre_act127_ltw_adm'], '(total line may include non-listed rows)')
print('act84 decrease range', min(x['fy2025_decrease'] for x in a['districts']), max(x['fy2025_decrease'] for x in a['districts']))
