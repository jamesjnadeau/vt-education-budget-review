import yaml, re
def norm(s):
    s=s.replace('“','"').replace('”','"').replace('’',"'").replace('‘',"'")
    s=re.sub(r'[–—]','-',s)
    s=re.sub(r'VT LEG #\d+ v\.1','',s); s=re.sub(r'No\. 170\s+Page \d+ of 152\s+2026','',s)
    return re.sub(r'\s+','',s)
d=yaml.safe_load(open('model/parameters/fy2030-foundation.yaml'))['parameters']
src=norm(open('intake/vt-legislature/2026-acts/ACT170 As Enacted.txt',encoding='utf8').read())
for fy in (2030,2033):
    q=d[f'foundation_formula.phase_in.share.fy{fy}']['citation']['quote']
    n=norm(q)
    # split into Sec.80(a) part and Sec.82(a) part at 'Sec.82.'
    i=n.find('Sec.82.')
    a,b=n[:i],n[i:]
    print(fy,'sec80 part in act:',a in src,'sec82 part in act:',b in src, len(a),len(b))
    for name,part in (('80',a),('82',b)):
        lo=0
        for j in range(20,len(part)+1):
            if part[:j] in src: lo=j
            else: break
        if lo<len(part): print(' ',name,'prefix ok to',lo,'of',len(part),'| mismatch at:',part[max(0,lo-30):lo+50])
