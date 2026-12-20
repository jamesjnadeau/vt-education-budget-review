import yaml,re,glob,sys
def norm(s):
    s=s.replace('“','"').replace('”','"').replace('’',"'").replace('‘',"'")
    s=re.sub(r'[–—]','-',s)
    s=re.sub(r'VT LEG #\d+ v\.1','',s); s=re.sub(r'No\. 170\s+Page \d+ of 152\s+2026','',s)
    return re.sub(r'\s+','',s)
srcs={p:norm(open(p,encoding='utf8').read()) for p in ['model/statute/2026-12-16/16-vsa-4001.txt','model/statute/2026-12-16/16-vsa-4011.txt','model/statute/2026-11-29/16-vsa-4010.txt','model/statute/2026-12-16/32-vsa-5401.txt','model/statute/2026-12-16/32-vsa-5402.txt','intake/vt-legislature/2026-acts/ACT170 As Enacted.txt']}
for f in ['model/parameters/fy2030-foundation.yaml','model/parameters/fy2030-small-sparse.yaml']:
    d=yaml.safe_load(open(f))['parameters']; ok=bad=0
    for k,v in d.items():
        q=(v.get('citation') or {}).get('quote')
        if not q: continue
        n=norm(q)
        # quotes may join several segments with ' ... ' ; split on '...' 
        parts=[p for p in re.split(r'\.\.\.|\[[^\]]*\]',n) if len(p)>25]
        hit=all(any(p in s for s in srcs.values()) for p in parts) if parts else None
        if hit: ok+=1
        else: bad+=1; print('NO MATCH',f.split('/')[-1],k)
    print(f,'quotes matched',ok,'unmatched',bad)
