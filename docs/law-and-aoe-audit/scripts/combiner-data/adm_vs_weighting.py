import os as _os
_HERE = _os.path.dirname(_os.path.abspath(__file__))
_REPO = _os.path.abspath(_os.path.join(_HERE, '..', '..', '..', '..'))
# The FY2028 calculator: the newest version in intake by default; set FY28_CALC to check another.
FY28_CALC = _os.environ.get('FY28_CALC', _os.path.join(_REPO, 'intake', 'aoe-weighting', 'fy2028', 'FY28 LTWADM Calculator 2026-12-18.xlsx'))

import yaml
R=_REPO + '/'
w=yaml.safe_load(open(R+'warehouse/aoe-weighting/fy2026.yaml'))
def load(s):
    d=yaml.safe_load(open(R+f'warehouse/aoe-adm-subgroups/town-{s}.yaml')); out={}
    for t in d['towns']:
        b=t['bands']; 
        if all(isinstance(v,(int,float)) for v in b.values()): out[t['entity']]=sum(b.values())
    return out
a24,a25=load('sy24'),load('sy25')
import collections
lt=collections.defaultdict(float)
for d in w['districts']:
    for r in d['rows']: lt[r['town_entity']]+=r['lt_adm']
res=[];missing=[]
for t,v in lt.items():
    if t in a24 and t in a25: res.append((t,v,(a24[t]+a25[t])/2))
    else: missing.append(t)
import statistics
diffs=[(abs(v-m),t,v,m) for t,v,m in res]; diffs.sort(reverse=True)
print('towns compared',len(res),'not comparable (suppressed/absent)',len(missing))
print('within 0.5:',sum(1 for d in diffs if d[0]<=0.5),'within 2:',sum(1 for d in diffs if d[0]<=2))
print('largest',[(t,v,round(m,2)) for _,t,v,m in diffs[:10]])
print('sum lt_adm compared',round(sum(v for _,v,_ in res),1),'sum subgroup avg',round(sum(m for *_,m in res),1))
# try alternate: sy25 only
r2=[(t,v,a25[t]) for t,v in lt.items() if t in a25]
print('vs sy25 only: within 0.5:',sum(1 for t,v,m in r2 if abs(v-m)<=0.5),'of',len(r2))
