import os as _os
_HERE = _os.path.dirname(_os.path.abspath(__file__))
_REPO = _os.path.abspath(_os.path.join(_HERE, '..', '..', '..', '..'))
# The FY2028 calculator: the newest version in intake by default; set FY28_CALC to check another.
FY28_CALC = _os.environ.get('FY28_CALC', _os.path.join(_REPO, 'intake', 'aoe-weighting', 'fy2028', 'FY28 LTWADM Calculator 2026-12-18.xlsx'))

import yaml,re,collections
R=_REPO + '/'
def n(s): return re.sub(r'[^a-z0-9]','',s.lower().replace(' id','').replace('.',''))
for y in (2025,2026,2027):
    t=yaml.safe_load(open(R+f'warehouse/tax-rates/fy{y}.yaml'))['towns']
    names=[x['town'] for x in t]
    print(f'\nFY{y} tax rows',len(t),'dups',[k for k,c in collections.Counter(names).items() if c>1])
    print(' keys',list(t[0].keys()),' no homestead:',[x['town'] for x in t if x.get('homestead_rate') is None],' no cla:',[x['town'] for x in t if x.get('cla') is None])
    if y<=2026:
        e=yaml.safe_load(open(R+f'warehouse/aoe-edspend/fy{y}.yaml'))['towns']
        en={x['entity']:x for x in e}
        tn={x['town']:x for x in t}
        ek={x['name_as_published']:x['entity'] for x in e}
        print(' tax names not in edspend (exact name_as_published):',sorted(set(tn)-set(ek)))
        print(' edspend names not in tax:',sorted(set(ek)-set(tn)))
        d=[(k,tn[k]['homestead_rate'],en[ek[k]]['homestead_rate']) for k in set(tn)&set(ek) if tn[k]['homestead_rate'] is not None and en[ek[k]]['homestead_rate'] is not None and abs(tn[k]['homestead_rate']-en[ek[k]]['homestead_rate'])>0.00051]
        print(' Tax Dept vs AOE edspend homestead rate differ>0.0005:',len(d),sorted(d)[:15])
