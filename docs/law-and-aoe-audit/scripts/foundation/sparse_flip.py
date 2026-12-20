import openpyxl,glob,yaml
f=glob.glob('intake/sbe/2025-10-10-schools-sparsity-pop-density/*.xlsx')[0]
wb=openpyxl.load_workbook(f,data_only=True)
ws=wb['CensusPopEstimates']; rows=list(ws.iter_rows(values_only=True)); h=rows[0]; rows=[r for r in rows[1:] if r[0]]
d=yaml.safe_load(open('warehouse/aoe-sparsity/sbe-2025.yaml'))
water={t['municipality']:t['water_sq_mi'] for t in d['towns']}
# check SBE density = Y2024/ALAND_sqmi and SparseArea flag
bad=0;flag_bad=0
for r in rows:
    dens=r[1+8] ; calc=r[6]/r[8]
    if abs(dens-calc)>1e-6: bad+=1
    if (dens<55)!=(r[10]=='Y'): flag_bad+=1
print('municipality rows',len(rows),'density!=2024/land',bad,'flag mismatch',flag_bad)
# flips
fl={'land2024':[], 'lw2024':[], 'land2020':[]}
res=[]
for r in rows:
    m=r[1]; 
    pop20,pop24,land=r[2],r[6],r[8]
    w=water.get(m)
    a=pop24/land<55
    b=(pop24/(land+w)<55) if w is not None else None
    c=pop20/land<55
    res.append((r[0],a,b,c,pop24/land,pop20/land))
print('sparse land+2024',sum(x[1] for x in res),' land+water+2024',sum(1 for x in res if x[2]),' land+2020',sum(x[3] for x in res))
print('flip land->land+water:',[(x[0],round(x[4],1)) for x in res if x[2] is not None and x[1]!=x[2]])
print('flip 2024->2020 (land):',[(x[0],round(x[4],1),round(x[5],1)) for x in res if x[1]!=x[3]])
print('towns without water match',[r[1] for r in rows if r[1] not in water][:10])
# schools
ss=list(wb['SchoolSparsity'].iter_rows(values_only=True)); hh=ss[0]; ss=[s for s in ss[1:] if s[0]]
ti=hh.index('Town_Density'); si=hh.index('Sparse'); st=hh.index('Status')
print('schools',len(ss),'open',sum(1 for s in ss if s[st]=='OPEN'),'Sparse=Y',sum(1 for s in ss if s[si]=='Y'),'density<55 vs flag mismatch',sum(1 for s in ss if (s[ti]<55)!=(s[si]=='Y')))
