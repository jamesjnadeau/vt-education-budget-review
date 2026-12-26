"""Throwaway backtest behind docs/superpowers/specs/2026-12-26-town-enrollment-projections-design.md.

Run from the repo root:  python3 docs/town-projections/probe.py BIRTHS_DIR
BIRTHS_DIR holds vs2009.txt .. vs2024.txt: `pdftotext -layout` of the Health Department's annual
vital statistics reports. Needs PyYAML. Not product code: phase 1 replaces it with tested code.
"""
import collections, csv, json, re, statistics as st, sys
import yaml

BD = sys.argv[1]
norm = lambda x: re.sub(r'[^a-z]+', '-', x.lower().replace("'", '').replace('.', '')).strip('-')
load = lambda p: yaml.safe_load(open(p))

# --- births by town (must equal every county total) ---
def births(y):
    out, cc, cnt, chk, cur, last = {}, {}, {}, {}, None, None
    for l in open(f'{BD}/vs{y}.txt', errors='ignore'):
        l = l.replace('\u2019', "'")
        m = re.match(r"^\s*([A-Za-z][A-Za-z'\. \-]+?)(?:\(1\))?\s{2,}((?:[\d,]+\s+){5,9}[\d,]+)\s*$", l)
        if not m: continue
        nm = m.group(1).strip().upper(); v = [int(q.replace(',', '')) for q in m.group(2).split()]
        k = norm(nm); b = v[0] if (y == 2022 and k == 'essex-junction') else v[1]
        if nm.endswith('COUNTY'):
            if nm[:-7] in cnt: break
            cur = nm[:-7]; cnt[cur] = b; chk[cur] = 0; continue
        if cur is None: continue
        if cur == 'WINDSOR' and last and k < norm(last): break
        if k in out: continue
        out[k] = b; cc[k] = cur; chk[cur] += b; last = nm if cur == 'WINDSOR' else None
    assert cnt == chk and len(cnt) == 14, (y, cnt, chk)
    return out, cc
BB, CC = {}, {}
for y in range(2009, 2025): BB[y], CC[y] = births(y)
STB = {y: sum(b.values()) for y, b in BB.items()}
print('births', STB)

# --- town ADM ---
alias = {'bennington-id': 'bennington', 'north-bennington': 'bennington', 'barton-id': 'barton', 'orleans-id': 'barton',
         'wells-river': 'newbury', 'bradford-id': 'bradford', 'underhill-town': 'underhill', 'essex-town': 'essex',
         'essex-junction': 'essex', 'isle-lamotte': 'isle-la-motte', 'mt-holly': 'mount-holly', 'mt-tabor': 'mount-tabor'}
u = lambda t: alias.get(t, t)
W, P = {}, {}
for y in range(20, 25):
    for t in load(f'warehouse/aoe-adm/adm{y}.yaml')['towns']:
        if all(isinstance(q, (int, float)) for q in t['values']): W.setdefault(t['entity'][5:], {})[y - 1] = t['values']
BANDS = ('prekindergarten', 'kindergarten_through_5', 'grades_6_through_8', 'grades_9_through_12')
for y in (24, 25, 26):
    for t in load(f'warehouse/aoe-adm-subgroups/town-sy{y}.yaml')['towns']:
        q = [(t.get('bands') or {}).get(k) for k in BANDS]
        if all(isinstance(a, (int, float)) for a in q): P.setdefault(t['entity'].split('/')[1], {})[y] = q
grp = collections.defaultdict(list)
for t in set(W) | set(P): grp[u(t)].append(t)
OLD, NEW = {}, {}
for x, ts in grp.items():
    if x == 'orford-nh': continue
    for y in range(19, 24):
        if any(t in W for t in ts) and all(y in W[t] for t in ts if t in W):
            OLD.setdefault(x, {})[y] = [sum(W[t][y][i] for t in ts if t in W) for i in (0, 1)]
    for y in (24, 25, 26):
        if all(y in P.get(t, {}) for t in ts): NEW.setdefault(x, {})[y] = [sum(P[t][y][i] for t in ts) for i in range(4)]
CT = {}
for t in grp:
    for y in range(2024, 2008, -1):
        if norm(t) in CC[y]: CT[t] = CC[y][norm(t)]; break
def TOT(x, y): return sum(OLD[x].get(y, [0])) if y <= 23 else sum(NEW.get(x, {}).get(y, [0]))

# --- statewide public school counts by grade (fall collection, doubled rows collapsed) ---
cols = ['First', 'Second', 'Third', 'Fourth', 'Fifth', 'Sixth', 'Seventh', 'Eighth', 'Ninth', 'Tenth', 'Eleventh', 'Twelfth']
S = {}
for r in csv.DictReader(open('intake/aoe-enrollment/2026-dashboard/Vermont-Education-Dashboard-Enrollment-2004-2026.csv', encoding='utf-8-sig')):
    if r['Data Collection Name'] != 'DC#06_FALL_ADM_Official': continue
    n = lambda c: float((r[c] or '0').replace(',', '') or 0)
    v = [n('Kindergarten Full Time') + n('Kindergarten Part Time')] + [n(c + ' Grade') for c in cols]
    k = (r['School Identifier'], int(r['School Year']))
    assert S.setdefault(k, v) == v, k
E = {}
for (_, y), v in S.items(): E[y] = [a + b for a, b in zip(E.get(y, [0] * 13), v)]
print('state K-12', {y: int(sum(E[y])) for y in sorted(E)})

def bt(x, y):
    y = min(max(y, 2009), 2024)
    if x is None: return STB[y]
    if x == 'essex': return BB[y].get('essex', 0) + BB[y].get('essex-junction', 0)
    return BB[y].get(norm(x), 0)
cohort = lambda x, sy, g: bt(x, sy - 6 - g) * 2 / 3 + bt(x, sy - 7 - g) / 3
def ratios(b, w=5):
    return [None] + [sum(E[t][g] for t in range(b - w + 1, b + 1)) / sum(E[t - 1][g - 1] for t in range(b - w + 1, b + 1)) for g in range(1, 13)]
def kbirth(b): return sum(E[y][0] for y in range(b - 2, b + 1)) / sum(cohort(None, y, 0) for y in range(b - 2, b + 1))

def run(b, h, shrink=30, PK=(.496, .744)):
    B0 = 2000 + b; r = ratios(B0); r[9] = 1.0; kb = kbirth(B0)   # 8->9 set to 1: academies are not in the file
    surv = {-2: kb * PK[0], -1: kb * PK[1], 0: kb}
    for g in range(1, 7): surv[g] = surv[g - 1] * r[g]
    units = [x for x in OLD if b in OLD[x] and x in CT and TOT(x, b) > 0]
    exp = {x: {g: cohort(x, B0, g) * surv[g] for g in range(-2, 7)} for x in units}
    cE, cX = collections.Counter(), collections.Counter()
    for x in units: cE[CT[x]] += OLD[x][b][0]; cX[CT[x]] += sum(exp[x].values())
    sec = E[B0][7:13]; aged = {}
    for x in units:
        elem, second = OLD[x][b]; ex = sum(exp[x].values())
        fac = (elem + shrink * cE[CT[x]] / cX[CT[x]]) / (ex + shrink)
        shape = [exp[x][g] + .15 * shrink * surv[g] / 9 for g in range(-2, 7)]
        v = [elem * q / sum(shape) for q in shape] + [second * q / sum(sec) for q in sec]
        for k in range(1, h + 1):
            v = [cohort(x, B0 + k, g) * surv[g] * fac for g in (-2, -1, 0)] + [v[g + 1] * r[g] for g in range(1, 13)]
        aged[x] = sum(v)
    base = {x: TOT(x, b) for x in units}
    cr, cb = collections.Counter(), collections.Counter()
    for x in units: cr[CT[x]] += aged[x]; cb[CT[x]] += base[x]
    share = {x: cr[CT[x]] * base[x] / cb[CT[x]] for x in units}
    act = {x: TOT(x, b + h) for x in units if TOT(x, b + h) > 0}
    M = {'no change': base, 'county share': share, 'aged': aged, 'half and half': {x: (aged[x] + share[x]) / 2 for x in units}}
    if b >= 21: M['own trend'] = {x: base[x] * (base[x] / TOT(x, b - 2)) ** (h / 2) if TOT(x, b - 2) else base[x] for x in units}
    return M, base, act

recs = json.load(open('registry/entities/town.json'))['records']
su = {}
for o in recs: su.setdefault(u(o['slug'].split('/')[-1]), o.get('supervisory_union'))
pct = lambda e: 'med %4.1f p80 %4.1f' % (100 * st.median(e), 100 * sorted(e)[int(.8 * len(e))])
for b, h in ((21, 2), (23, 3), (19, 4), (21, 5), (20, 6), (19, 7)):
    M, base, act = run(b, h)
    print(f'\nSY{b} -> SY{b + h}: {len(act)} towns')
    for m, p in M.items():
        miss = {x: abs(p[x] - act[x]) / act[x] for x in act}
        line = ['total %+.1f%%' % (100 * (sum(p[x] for x in act) / sum(act.values()) - 1)), 'all ' + pct(miss.values())]
        for lab, q in (('<100', lambda z: z < 100), ('100-300', lambda z: 100 <= z < 300), ('300+', lambda z: z >= 300)):
            ss = [miss[x] for x in act if q(base[x])]; line.append(f'{lab} n{len(ss)} ' + pct(ss))
        if b + h <= 23:   # every town present, so supervisory union sums are whole
            G = collections.defaultdict(lambda: [0, 0])
            for x in act:
                if su.get(x): G[su[x]][0] += p[x]; G[su[x]][1] += act[x]
            line.append(f'SU n{len(G)} ' + pct([abs(a - c) / c for a, c in G.values()]))
        print('  %-14s' % m, ' | '.join(line))

r = ratios(2026); kb = kbirth(2026)
for lab, f in (('held at the 2022-24 average', 1), ('10% lower', .9), ('10% higher', 1.1)):
    avg = sum(STB[y] for y in (2022, 2023, 2024)) / 3 * f; g = lambda y: STB[y] if y <= 2024 else avg
    v, o = E[2026][:], []
    for sy in range(2027, 2034):
        v = [kb * (g(sy - 6) * 2 / 3 + g(sy - 7) / 3)] + [v[i - 1] * r[i] for i in range(1, 13)]; o.append(round(sum(v)))
    print('\nstate public K-12, births after 2024', lab, dict(zip(range(2027, 2034), o)), '%.1f%%' % (100 * (o[-1] / sum(E[2026]) - 1)))
