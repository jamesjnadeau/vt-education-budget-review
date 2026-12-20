import os as _os
_HERE = _os.path.dirname(_os.path.abspath(__file__))
_REPO = _os.path.abspath(_os.path.join(_HERE, '..', '..', '..', '..'))
# The FY2028 calculator: the newest version in intake by default; set FY28_CALC to check another.
FY28_CALC = _os.environ.get('FY28_CALC', _os.path.join(_REPO, 'intake', 'aoe-weighting', 'fy2028', 'FY28 LTWADM Calculator 2026-12-18.xlsx'))

import openpyxl,yaml,json,glob,collections,re
R=_REPO + '/'
reg={r['slug']:r for r in json.load(open(R+'registry/entities/town.json'))['records']}
byid={r['aoe_org_id']:s for s,r in reg.items()}
ed={y:yaml.safe_load(open(R+f'warehouse/aoe-edspend/fy{y}.yaml')) for y in (2025,2026)}
def norm(s): return re.sub(r'[^a-z]','',s.lower())
for f in sorted(glob.glob(R+'intake/tax-rates/fy202[5-7]/*.xlsx')):
    wb=openpyxl.load_workbook(f,data_only=True); ws=wb.worksheets[0]
    rows=list(ws.iter_rows(values_only=True)); hdr=rows[0]; data=[r for r in rows[1:] if r[1]]
    print('\n==',f.split('intake/')[1],'sheet',ws.title,'rows',len(data))
    codes=[str(r[0]).zfill(3) for r in data]
    print(' dup codes',[c for c,n in collections.Counter(codes).items() if n>1],' dup names',[c for c,n in collections.Counter(r[1] for r in data).items() if n>1])
    unm=[];namemis=[]
    for r in data:
        t='T'+str(r[0]).zfill(3)
        s=byid.get(t)
        if not s: unm.append((r[0],r[1])); continue
        if norm(reg[s]['name'])!=norm(r[1]): namemis.append((t,r[1],reg[s]['name']))
    print(' codes not in registry:',unm); print(' name mismatches:',namemis[:20],len(namemis))
    blanks=[(r[0],r[1]) for r in data if r[7] in (None,'')]
    print(' no homestead rate:',blanks)
    inreg={s for s in reg if reg[s]['type']=='town'}
    sheet={byid.get('T'+str(r[0]).zfill(3)) for r in data}
    y=int(re.search(r'fy(\d{4})',f).group(1))
    if y in ed:
        et={t['entity'] for t in ed[y]['towns']}
        print(' in edspend not in tax sheet:',sorted(et-sheet)); print(' in tax sheet not in edspend:',sorted(sheet-et-{None}))
        if y==2026 and '081825' in f:
            d=[]
            for r in data:
                s=byid.get('T'+str(r[0]).zfill(3)); t=next((t for t in ed[y]['towns'] if t['entity']==s),None)
                if t and t['homestead_rate'] is not None and r[7] is not None and abs(t['homestead_rate']-r[7])>0.00051: d.append((r[1],r[7],t['homestead_rate']))
            print(' FY26 Tax-Dept homestead vs AOE edspend homestead differ >0.0005:',len(d),d[:12])
