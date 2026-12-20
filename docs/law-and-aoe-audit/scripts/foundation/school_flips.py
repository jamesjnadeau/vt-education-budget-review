import openpyxl, glob
wb=openpyxl.load_workbook(glob.glob('intake/sbe/2025-10-10-schools-sparsity-pop-density/*.xlsx')[0],data_only=True)
flip={'Alburgh','Ferrisburgh','Isle La Motte','North Hero','South Hero','West Windsor','Wilmington'}
ss=list(wb['SchoolSparsity'].iter_rows(values_only=True)); h=ss[0]
hit=[(s[0],s[h.index('townMC')],s[h.index('Town_Density')]) for s in ss[1:] if s[0] and s[h.index('townMC')] in flip]
print(len(hit)); [print(x) for x in hit]
# which towns have schools & differ 2020 vs 2024 (land)
ce=list(wb['CensusPopEstimates'].iter_rows(values_only=True))[1:]
dens20={r[1]:r[2]/r[8] for r in ce if r[0]}
dens24={r[1]:r[6]/r[8] for r in ce if r[0]}
bad=[(s[0],s[h.index('townMC')],round(dens24.get(s[h.index('townMC')],-1),1),round(dens20.get(s[h.index('townMC')],-1),1)) for s in ss[1:] if s[0] and s[h.index('townMC')] in dens24 and ((dens24[s[h.index('townMC')]]<55)!=(dens20[s[h.index('townMC')]]<55))]
print('schools flipping 2024->2020:',bad)
missing=[s[h.index('townMC')] for s in ss[1:] if s[0] and s[h.index('townMC')] not in dens24]
print('school towns not in census sheet by that name:',sorted(set(missing)))
