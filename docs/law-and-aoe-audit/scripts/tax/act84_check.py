"""Act 84 worksheet internal consistency: is there one ratio k = T_pre/T_post (statewide totals) such that
round(100 * ((post/pre) * k - 1)) equals every printed percent, and does whole-cent rounding of that percent give
the printed FY2025 decrease? Also: do the printed FY2026-29 columns equal round(x% of FY2025, 2)?"""
import re
P = '/workspace/scratch/wt-law-audit/intake/aoe-guidance/2024-02-08-act-84-tax-rate-discount/W~Nicole Lee~Y25 to FY29 Act 127 Tax Rate Discount by District~2-8-2024.txt'
rows = []
for line in open(P):
    m = re.match(r'\s*(\d\d)\s+(.+?)\s{2,}(\w[\w ]*?)\s{2,}([\d,\.]+)\s+([\d\.]+)%\s+([\d,\.]+)\s+([\d\.]+)%\s+(-?\d+)%\s+\$\s+([\d\.]+)\s+\$\s+([\d\.]+)\s+\$\s+([\d\.]+)\s+\$\s+([\d\.]+)\s+\$\s+([\d\.]+)', line)
    if m:
        g = m.groups()
        rows.append(dict(name=g[1].strip(), pre=float(g[3].replace(',', '')), post=float(g[5].replace(',', '')),
                         pct=int(g[7]), cols=[float(x) for x in g[8:13]]))
print('rows parsed', len(rows))
lo, hi = 0, 10
for r in rows:
    ratio = r['post'] / r['pre']
    # pct-0.5 <= 100*(ratio*k-1) < pct+0.5
    klo = (1 + (r['pct'] - 0.5) / 100) / ratio
    khi = (1 + (r['pct'] + 0.5) / 100) / ratio
    lo, hi = max(lo, klo), min(hi, khi)
print(f'feasible k=T_pre/T_post interval: [{lo:.5f}, {hi:.5f}]  ->', 'CONSISTENT' if lo <= hi else 'INCONSISTENT')
bad_cents = [r['name'] for r in rows if abs(r['cols'][0] - abs(r['pct']) / 100) > 1e-9]
print('FY2025 decrease != |pct| cents:', bad_cents)
shares = (0.8, 0.6, 0.4, 0.2)
for i, s in enumerate(shares):
    mism = [(r['name'], r['cols'][0], r['cols'][i + 1], round(r['cols'][0] * s + 1e-9, 2)) for r in rows if abs(round(r['cols'][0] * s + 1e-9, 2) - r['cols'][i + 1]) > 1e-9]
    print(f'FY{2026+i} column != round({s} x FY2025, 2): {len(mism)}', mism[:6])
