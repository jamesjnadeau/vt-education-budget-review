#!/usr/bin/env python3
"""Third pass: boundary cases, FY2027 small-school vs band, FY2028 land-only effect, UTGs. python3 repro3.py"""
import os as _os
_HERE = _os.path.dirname(_os.path.abspath(__file__))
_REPO = _os.path.abspath(_os.path.join(_HERE, '..', '..', '..', '..'))
# The FY2028 calculator: the newest version in intake by default; set FY28_CALC to check another.
FY28_CALC = _os.environ.get('FY28_CALC', _os.path.join(_REPO, 'intake', 'aoe-weighting', 'fy2028', 'FY28 LTWADM Calculator 2026-12-18.xlsx'))

import openpyxl, yaml, collections, json
from openpyxl.utils import column_index_from_string as ci
REPO=_REPO
wb=openpyxl.load_workbook(FY28_CALC,data_only=True); m=wb['ModelData']
def cv(r,c): v=m.cell(r,ci(c)).value; return v
sbe=yaml.safe_load(open(f'{REPO}/warehouse/aoe-sparsity/sbe-2025.yaml')); TOWN={t['entity']:t for t in sbe['towns']}
w26=yaml.safe_load(open(f'{REPO}/warehouse/aoe-weighting/fy2026.yaml')); w27=yaml.safe_load(open(f'{REPO}/warehouse/aoe-weighting/fy2027.yaml'))
ID2ENT={}
for d in w26['districts']:
    ID2ENT[d['aoe_org_id']]=d['entity']
    for r in d['rows']: ID2ENT[r['town_id']]=r['town_entity']
dens={}; members=collections.defaultdict(list)
for r in range(17,802):
    k=cv(r,'BN')
    if k: dens[k]=dict(area=cv(r,'BQ') or 0,pop=cv(r,'BR') or 0,darea=cv(r,'BS') or 0,dpop=cv(r,'BT') or 0,bu=cv(r,'BU') or 0)
    if k and cv(r,'BL')!=cv(r,'BJ'): members[cv(r,'BL')].append(cv(r,'BJ'))
print('FY2028 AOE density for boundary districts:')
for lea in ['U091','U024','U093','T140','U054','U079','U092','U070','U088','T077','U063','U066']:
    d=dens.get(lea+lea,{})
    print('  ',lea,ID2ENT.get(lea),'BU',d.get('bu'),'exact',round(d['dpop']/d['darea'],3) if d.get('darea') else None,'members',members.get(lea))
# FY2027: small school >0 while band is 0.07 or none
print('FY2027 districts with small_school>0 and sparsity band 0.07 or none:')
for d in w27['districts']:
    lt,sp,ss=d.get('two_year_adm'),d.get('sparsity'),d.get('small_school')
    if not all(isinstance(x,(int,float)) for x in (lt,sp,ss)) or not lt: continue
    ratio=sp/lt
    if ss>0 and ratio<0.095: print('  ',d['aoe_org_id'],d['entity'],'sparsity/LT=%.4f'%ratio,'small_school',ss,'ltwadm',d['ltwadm'],'share %.1f%%'%(100*ss/d['ltwadm']))
# FY2026 same (from yaml rows)
print('FY2026 districts with small_school>0 and band 0.07/none:')
for d in w26['districts']:
    lt=sum(r['lt_adm'] for r in d['rows']); sp=sum(r['sparsity_weighted'] for r in d['rows']); ss=sum(r['small_school_weighted'] for r in d['rows'])
    if ss>0 and lt and sp/lt<0.095: print('  ',d['aoe_org_id'],d['entity'],sp/lt,ss)
# FY2028 rows: small school >0 with BU>55
print('FY2028 small-school weight with AOE density > 55:')
rows=[]
for r in range(17,575):
    if cv(r,'A') is None: continue
    rows.append(dict(town=cv(r,'A'),lea=cv(r,'C'),lt=cv(r,'I') or 0,ss=(cv(r,'AC') or 0)+(cv(r,'AE') or 0),s36=cv(r,'V') or 0,s55=cv(r,'X') or 0,s100=cv(r,'Z') or 0,ltw=cv(r,'AG') or 0))
D=collections.defaultdict(list)
for x in rows:
    if x['lt']: D[x['lea']].append(x)
for lea,rs in D.items():
    d=dens.get(lea+lea,{}); ss=sum(x['ss'] for x in rs)
    if ss>0 and d.get('darea') and d['dpop']/d['darea']>55: print('  ',lea,ID2ENT.get(lea),'BU',d['bu'],'small school',round(ss,2),'ltwadm',round(sum(x['ltw'] for x in rs),2))
# FY2028 land-only effect using AOE's own population
print('FY2028 land-only (Census land, AOE FY28 population) effect:')
tot=0
for lea,rs in D.items():
    d=dens.get(lea+lea,{})
    if not d.get('darea'): continue
    mem=members.get(lea) or [lea]
    land=0; ok=True
    for t in mem:
        tt=TOWN.get(ID2ENT.get(t))
        if tt is None or tt.get('part_of'): ok=False; break
        land+=tt['land_sq_mi']
    if not ok or not land: continue
    dl=d['dpop']/land; dw=d['dpop']/d['darea']
    def band(x): return 0.15 if x<36 else 0.12 if x<55 else 0.07 if x<100 else 0
    lt=sum(x['lt'] for x in rs); ss=sum(x['ss'] for x in rs)
    dsp=lt*(band(dl)-band(dw)); dss=(-ss if (dw<=55 and dl>55) else 0)
    if abs(dsp)+abs(dss)>0.005:
        tot+=dsp+dss; print('   %s %s dens lw %.2f land %.2f  sparsity %+.2f small-school %+.2f  (LTWADM %.2f)'%(lea,ID2ENT.get(lea),dw,dl,dsp,dss,sum(x['ltw'] for x in rs)))
print('   total %.2f'%tot)
# UTGs
print('UTGs in FY2026 workbook / FY2027 / FY2028:')
for t in ['T255','T261','T262','T263','T264','T265','T266','T267','T258','T259','T256','T257','T260']:
    pass
for d in w27['districts']:
    if any(s in d['entity'] for s in ['gore','glastenbury','averill','ferdinand','lewis','grant','somerset']): print('  FY27',d)
for x in rows:
    if x['lea'] in ('T255','T261','T259','T016','T008','T075','T113','T227','T228') and x['lt']: print('  FY28',x)
wb26=openpyxl.load_workbook(f'{REPO}/intake/aoe-weighting/fy2026/FY26 Weighting FINAL summary.xlsx',data_only=True); ws=wb26.worksheets[0]
for r in range(17,575):
    nm=str(ws.cell(r,2).value or '')
    if any(s in nm.lower() for s in ['gore','glastenbury','averill','ferdinand','lewis','grant','somerset']):
        print('  FY26',r,ws.cell(r,1).value,nm,ws.cell(r,3).value,ws.cell(r,ci('I')).value,ws.cell(r,ci('AE')).value)

# FY2026 small-school weight vs dashboard Oct-1 K-12, two year-pairs (weights, not counts: union member rows carry weights without counts)
import csv
K12=['Kindergarten Full Time','Kindergarten Part Time','First Grade','Second Grade','Third Grade','Fourth Grade','Fifth Grade','Sixth Grade','Seventh Grade','Eighth Grade','Ninth Grade','Tenth Grade','Eleventh Grade','Twelfth Grade']
enr=collections.defaultdict(dict)
with open(f'{REPO}/intake/aoe-enrollment/2026-dashboard/Vermont-Education-Dashboard-Enrollment-2004-2026.csv') as f:
    for row in csv.DictReader(f):
        if row['Data Collection Name']!='DC#06_FALL_ADM_Official': continue
        try: enr[row['School Identifier']][int(row['School Year'])]=sum(float(row[c] or 0) for c in K12)
        except ValueError: pass
LEA=collections.defaultdict(list)
for r in range(15,802):
    if cv(r,'DR') and cv(r,'DT'): LEA[cv(r,'DR')].append(cv(r,'DT'))
def w(lea,y1,y2):
    t=0
    for sid in LEA.get(lea,[]):
        e=enr.get(sid,{})
        if y2 not in e or y1 not in e: continue
        a=(e[y1]+e[y2])/2
        t+= 0.21*a if a<100 else 0.07*a if a<250 else 0
    return t
for fy,pairs in ((2026,((2024,2025),(2023,2024))),):
    n=0; hits=collections.Counter()
    for d in w26['districts']:
        ss=sum(r['small_school_weighted'] for r in d['rows'])
        if ss<=0 or d['aoe_org_id'] not in LEA: continue
        n+=1
        for p in pairs:
            if abs(w(d['aoe_org_id'],*p)-ss)<0.2: hits[p]+=1
    print(f'FY2026 small-school weight (districts with weight>0 and schools in FY28 table): n={n}', dict(hits))
