"""Rebuild AOE's FY2028 LTWADM per district from the calculator's own non-poverty/EL parts plus
1.03 x two-year poverty and 2.49 x two-year EL. Backs the /ltwadm-error/ claim that our method
matches AOE within 0.03 pupils (README E10). Outputs: rebuild_check.dec11.out, rebuild_check.dec18.out."""
import os as _os
_HERE = _os.path.dirname(_os.path.abspath(__file__))
_REPO = _os.path.abspath(_os.path.join(_HERE, '..', '..', '..', '..'))
FY28_CALC = _os.environ.get('FY28_CALC', _os.path.join(_REPO, 'intake', 'aoe-weighting', 'fy2028', 'FY28 LTWADM Calculator 2026-12-18.xlsx'))
import openpyxl, collections, json
from openpyxl.utils import column_index_from_string as ci
wb=openpyxl.load_workbook(FY28_CALC,data_only=True)
ws=wb['ModelData']
g=lambda r,c: ws.cell(r,ci(c)).value
num=lambda x: x if isinstance(x,(int,float)) else 0
r2=lambda x: round(x+1e-12,2)
# demographic table keyed by TOROID (AT)
demo={}
for r in range(17,603):
    k=g(r,'AT')
    if k: demo[k]=dict(fp=num(g(r,'AW')),fc=num(g(r,'AX')),fa=num(g(r,'AY')),ep=num(g(r,'BA')),ec=num(g(r,'BB')),ea=num(g(r,'BC')))
leas=collections.OrderedDict()
for r in range(17,603):
    c=g(r,'C')
    if not c: continue
    d=leas.setdefault(c,dict(name=g(r,'D'),rows=[],AI=0,AH=0))
    d['AI']+=num(g(r,'AI')); d['AH']+=num(g(r,'AH'))
    if num(g(r,'AG'))!=0 or num(g(r,'R'))!=0 or num(g(r,'T'))!=0:
        d['rows'].append(dict(key=g(r,'E'),AG=num(g(r,'AG')),S=num(g(r,'S')),U=num(g(r,'U')),R=num(g(r,'R')),T=num(g(r,'T'))))
out=[]
bad=0
for c,d in leas.items():
    if not d['rows']: continue
    tot=sum(x['AG'] for x in d['rows'])
    rest=sum(x['AG']-x['S']-x['U'] for x in d['rows'])
    R=sum(x['R'] for x in d['rows']); T=sum(x['T'] for x in d['rows'])
    cur=[demo.get(x['key'],{}) for x in d['rows']]
    miss=sum(1 for x in cur if not x)
    Fc=sum(x.get('fc',0) for x in cur); Ec=sum(x.get('ec',0) for x in cur)
    Fa=sum(x.get('fa',0) for x in cur); Ea=sum(x.get('ea',0) for x in cur)
    two=r2(rest+1.03*R+2.49*T)
    one=r2(rest+1.03*Fc+2.49*Ec)
    pub=d['AI'] if d['AI'] else tot
    gap=two-pub
    out.append(dict(lea=c,name=d['name'],calc=round(pub,2),two=two,one=one,gap=round(gap,2),pct=round((one-two)/two*100,2),R=R,Fa=Fa,Fc=Fc,miss=miss,wpg=round(one-two,2)))
    if abs(gap)>0.05: bad+=1
print(len(out),'LEAs; reproduction gaps >0.05:',bad)
print('max |gap|',max(abs(o['gap']) for o in out))
for o in out:
    if abs(o['gap'])>0.05 or o['miss'] or abs(o['R']-o['Fa'])>0.01: print('CHECK',o)
for o in out:
    if o['lea'] in('U059','U092'): print(o)
# (the first run also saved every row to a scratch JSON file; not kept)
import statistics
print('single-vs-two pct: mean',statistics.mean(o['pct'] for o in out),'min',min(o['pct'] for o in out),'max',max(o['pct'] for o in out))
print('statewide calc total',sum(o['calc'] for o in out),'two',sum(o['two'] for o in out),'single',sum(o['one'] for o in out))
