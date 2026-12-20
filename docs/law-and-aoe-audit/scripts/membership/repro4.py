#!/usr/bin/env python3
"""Grade-weight drift (weight vs displayed count x weight) and exact-threshold schools. python3 repro4.py"""
import os as _os
_HERE = _os.path.dirname(_os.path.abspath(__file__))
_REPO = _os.path.abspath(_os.path.join(_HERE, '..', '..', '..', '..'))
# The FY2028 calculator: the newest version in intake by default; set FY28_CALC to check another.
FY28_CALC = _os.environ.get('FY28_CALC', _os.path.join(_REPO, 'intake', 'aoe-weighting', 'fy2028', 'FY28 LTWADM Calculator 2026-12-18.xlsx'))

import openpyxl, collections
from openpyxl.utils import column_index_from_string as ci
REPO=_REPO
def drift(path, sheet, cols, start=17, end=575):
    wb=openpyxl.load_workbook(path,data_only=True); ws=wb[sheet] if sheet else wb.worksheets[0]
    out={}
    for nm,(c,wc,wt) in cols.items():
        s=0; n=0; mx=0
        for r in range(start,end):
            cnt=ws.cell(r,ci(c)).value; w=ws.cell(r,ci(wc)).value
            if not isinstance(cnt,(int,float)) or not isinstance(w,(int,float)) or not cnt: continue
            d=w-cnt*wt; s+=d; n+=1; mx=max(mx,abs(d))
        out[nm]=(n,round(s,3),round(mx,4))
    return out
g={'prek':('J','K',-0.54),'mid':('L','M',0.36),'sec':('N','O',0.39),'pov':('P','Q',1.03),'el':('R','S',2.49)}
print('FY2026 weight minus count*w: (rows, sum, max abs)', drift(f'{REPO}/intake/aoe-weighting/fy2026/FY26 Weighting FINAL summary.xlsx',None,g))
g28={'prek':('J','K',-0.54),'mid':('N','O',0.36),'sec':('P','Q',0.39),'pov':('R','S',1.03),'el':('T','U',2.49)}
print('FY2028 weight minus count*w:', drift(FY28_CALC,'ModelData',g28))
wb=openpyxl.load_workbook(FY28_CALC,data_only=True); m=wb['ModelData']
ex=[(m.cell(r,ci('DR')).value,m.cell(r,ci('DU')).value,m.cell(r,ci('DY')).value) for r in range(15,802) if m.cell(r,ci('DY')).value in (100,250,99.5,100.5,249.5,250.5)]
print('FY2028 schools with two-year average at/near 100 or 250:', ex)
