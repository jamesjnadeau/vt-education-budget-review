import yaml
R='/workspace/scratch/wt-law-audit/'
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
