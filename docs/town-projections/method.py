"""Reference run of the APPROVED method (two-year averages, SY2018 fix, FY2028 start).

Run from the repo root:  python3 docs/town-projections/method.py BIRTHS_DIR
Phase 1's TypeScript must reproduce what this prints. Imports the data half of probe.py.
"""
import collections, io, contextlib, json, statistics as st, sys

src = open('docs/town-projections/probe.py').read()
ns = {}
FLAGS = sys.argv[2:]; sys.argv = ['x', sys.argv[1]]
with contextlib.redirect_stdout(io.StringIO()): exec(src[:src.index('def bt(x, y)')], ns)
BB, STB, OLD, NEW, CT, S, u, load, norm = (ns[k] for k in ('BB', 'STB', 'OLD', 'NEW', 'CT', 'S', 'u', 'load', 'norm'))

# --- statewide grade counts, leaving out schools doubled inside one SY2018 row ---
k12 = {k: sum(v) for k, v in S.items()}
DOUBLED = sorted(i for (i, y) in S if y == 2018 and all((i, n) in k12 for n in (2017, 2019)) and k12[i, 2017] and k12[i, 2019]
                 and 1.6 < k12[i, 2018] / k12[i, 2017] and 1.6 < k12[i, 2018] / k12[i, 2019])
def E(y, drop=()):
    out = [0.0] * 13
    for (i, yy), v in S.items():
        if yy == y and i not in drop: out = [a + b for a, b in zip(out, v)]
    return out
RAW = {y: E(y) for y in range(2004, 2027)}; CLEAN = {y: E(y, DOUBLED) for y in range(2016, 2020)}
def pair(t): return (CLEAN[t - 1], CLEAN[t]) if 2018 in (t - 1, t) else (RAW[t - 1], RAW[t])
def ratios(last, w=5):
    r = {}
    for g in range(1, 13):
        p = [pair(t) for t in range(last - w + 1, last + 1)]
        r[g] = sum(b[g] for a, b in p) / sum(a[g - 1] for a, b in p)
    r[9] = 1.0
    return r

# --- births ---
def births(x, y, case=1.0):
    y = max(y, 2009)
    one = lambda q: STB[q] if x is None else (BB[q].get('essex', 0) + BB[q].get('essex-junction', 0) if x == 'essex' else BB[q].get(norm(x), 0))
    return one(y) if y <= 2024 else case * sum(one(q) for q in (2022, 2023, 2024)) / 3
def cohort(x, sy, g, case=1.0): return births(x, sy - 6 - g, case) * 2 / 3 + births(x, sy - 7 - g, case) / 3
def cohort2(x, fy, g, case=1.0): return (cohort(x, fy - 2, g, case) + cohort(x, fy - 1, g, case)) / 2   # FY N averages SY N-2, N-1

# --- FY2026 and FY2028 calculators, by unit: [prek, k5, middle, secondary] ---
def calc(fy):
    out = collections.defaultdict(lambda: [0.0] * 4)
    for d in load(f'warehouse/aoe-weighting/fy{fy}.yaml')['districts']:
        for r in d['rows']:
            if not r['town_entity']: continue
            g = r['grade_counts']; a = out[u(r['town_entity'].split('/')[1])]
            k5 = g['k5'] if 'k5' in g else r['lt_adm'] - g['prek'] - g['middle'] - g['secondary']
            for i, v in enumerate((g['prek'], k5, g['middle'], g['secondary'])): a[i] += v
    return out
C26, C28 = calc(2026), calc(2028)
PK = sum(v[0] for v in C26.values()) / (cohort2(None, 2026, -1) + cohort2(None, 2026, -2))   # one rate for ages 3 and 4
SHRINK = 30
PICK = 2 if '--share' in FLAGS else 3      # which method the range table and the FY2028 pins use

def project(start, fy0, last, years, case=1.0):
    """start: {unit: [(grades, count), ...]}; last: newest SY used for ratios. Returns {year: {unit: (aged, share, mix)}}."""
    r = ratios(last); kb = sum(RAW[y][0] for y in range(last - 2, last + 1)) / sum(cohort(None, y, 0) for y in range(last - 2, last + 1))
    surv = {-2: PK, -1: PK, 0: kb}
    for g in range(1, 7): surv[g] = surv[g - 1] * r[g]
    young = {x: [(gs, c) for gs, c in gr if gs[0] < 6] for x, gr in start.items()}
    exp = {x: {g: cohort2(x, fy0, g) * surv[g] for gs, _ in y for g in gs} for x, y in young.items()}
    cn, cx = collections.Counter(), collections.Counter()
    for x in start: cn[CT[x]] += sum(c for _, c in young[x]); cx[CT[x]] += sum(exp[x].values())
    vec, fac = {}, {}
    for x, gr in start.items():
        fac[x] = (sum(c for _, c in young[x]) + SHRINK * cn[CT[x]] / cx[CT[x]]) / (sum(exp[x].values()) + SHRINK)
        v = {}
        for gs, c in gr:
            w = {g: exp[x][g] + .15 * SHRINK * surv[g] / 9 for g in gs} if gs[0] < 6 else {g: RAW[last][g] for g in gs}
            for g in gs: v[g] = c * w[g] / sum(w.values())
        vec[x] = v
    out, base = {}, {x: sum(c for _, c in gr) for x, gr in start.items()}
    for fy in range(fy0 + 1, max(years) + 1):
        vec = {x: {**{g: cohort2(x, fy, g, case) * surv[g] * fac[x] for g in (-2, -1, 0)}, **{g: v[g - 1] * r[g] for g in range(1, 13)}} for x, v in vec.items()}
        if fy in years:
            aged = {x: sum(v.values()) for x, v in vec.items()}
            ca, cb = collections.Counter(), collections.Counter()
            for x in start: ca[CT[x]] += aged[x]; cb[CT[x]] += base[x]
            out[fy] = {x: (aged[x], ca[CT[x]] * base[x] / cb[CT[x]], (aged[x] + ca[CT[x]] * base[x] / cb[CT[x]]) / 2) for x in start}
    return out

OLDG = (tuple(range(-2, 7)), tuple(range(7, 13))); NEWG = ((-2, -1), tuple(range(0, 6)), (6, 7, 8), (9, 10, 11, 12))
def yr(x, sy): return OLD.get(x, {}).get(sy) if sy <= 23 else NEW.get(x, {}).get(sy)
def fyavg(x, fy):
    a, b = yr(x, fy - 2002), yr(x, fy - 2001)
    return None if a is None or b is None else (sum(a) + sum(b)) / 2
def start(fy):
    out = {}
    for x in CT:
        a, b = yr(x, fy - 2002), yr(x, fy - 2001)
        if a and b and len(a) == len(b) and sum(a) + sum(b) > 0: out[x] = list(zip(OLDG if len(a) == 2 else NEWG, [(p + q) / 2 for p, q in zip(a, b)]))
    return out
su = {}
for o in json.load(open('registry/entities/town.json'))['records']: su.setdefault(u(o['slug'].split('/')[-1]), o.get('supervisory_union'))
q = lambda e, f: 100 * sorted(e)[int(f * len(e))]

if __name__ == '__main__':
    print('doubled SY2018 schools', len(DOUBLED), DOUBLED, 'extra', round(sum(k12[i, 2018] - (k12[i, 2017] + k12[i, 2019]) / 2 for i in DOUBLED)))
    print('PK rate %.4f' % PK, 'ratios 2026', {g: round(v, 4) for g, v in ratios(2026).items()})
    CL = (('<100', 0, 100), ('100-299', 100, 300), ('300-999', 300, 1000), ('1000+', 1000, 1e9))
    pool = collections.defaultdict(list)
    print('\nBACKTEST, two-year averages (median miss %): none / share / aged / mix')
    for b in (2021, 2022, 2023, 2024, 2026):
        s = start(b); last = b - 1
        P = project(s, b, last, range(b + 1, 2028)) if b < 2027 else {}
        for f in range(b + 1, 2028):
            act = {x: fyavg(x, f) for x in s}; act = {x: a for x, a in act.items() if a}
            base = {x: sum(c for _, c in s[x]) for x in act}
            if len(act) < 100: continue
            miss = lambda p: {x: abs(p[x] - act[x]) / act[x] for x in act}
            M = [base] + [{x: P[f][x][i] for x in act} for i in range(3)]
            print(f'FY{b}->FY{f} h{f - b} n{len(act)}', ' / '.join('%.1f' % (100 * st.median(miss(p).values())) for p in M),
                  '| total', ' / '.join('%+.1f' % (100 * (sum(p.values()) / sum(act.values()) - 1)) for p in M))
            G = collections.defaultdict(lambda: [0, 0, 0])
            for x in act:
                pool[f - b, 'town'].append((base[x], abs(M[PICK][x] - act[x]) / M[PICK][x]))
                if su.get(x): a = G[su[x]]; a[0] += base[x]; a[1] += M[PICK][x]; a[2] += act[x]
            pool[f - b, 'group'] += [(a[0], abs(a[1] - a[2]) / a[1]) for a in G.values()]
    print('\nRANGE, 80th percentile of |actual - projected| / projected, towns and supervisory unions together')
    for lab, lo, hi in CL:
        print(lab, {h: ('%.1f' % q([e for z, e in pool[h, 'town'] + pool[h, 'group'] if lo <= z < hi], .8), sum(lo <= z < hi for z, _ in pool[h, 'town'] + pool[h, 'group'])) for h in range(1, 7)
                    if any(lo <= z < hi for z, _ in pool[h, 'town'] + pool[h, 'group'])})
    s28 = {x: list(zip(NEWG, v)) for x, v in C28.items() if x in CT and sum(v) > 0}
    R = {c: project(s28, 2028, 2026, range(2029, 2035), c) for c in (1.0, .9, 1.1)}
    print('\nFY2028 start: units', len(s28), 'no county', [x for x in C28 if x not in CT], 'total %.1f' % sum(sum(v) for v in C28.values()), 'FY2026 total %.1f' % sum(sum(v) for v in C26.values()))
    for c, P in R.items(): print('births', c, {y: round(sum(t[2] for t in P[y].values()), 1) for y in P})
    g = {x: R[1.0][2034][x][PICK - 1] / sum(C26[x]) for x in s28 if sum(C26.get(x, [0])) > 0}
    v = sorted(g.values()); print('growth FY2034/FY2026: n', len(v), 'min %.3f p10 %.3f med %.3f p90 %.3f max %.3f' % (v[0], v[len(v) // 10], st.median(v), v[9 * len(v) // 10], v[-1]))
    print('extremes', sorted((round(k, 3), x, round(sum(C26[x]), 1), round(sum(C28[x]), 1)) for x, k in g.items())[:6], sorted((round(k, 3), x, round(sum(C26[x]), 1), round(sum(C28[x]), 1)) for x, k in g.items())[-6:])
    print('in FY2026 not projected', [x for x in C26 if x not in s28])
    for x in ('addison', 'burlington', 'stowe', 'essex', 'bennington'): print(x, 'FY26 %.2f FY28 %.2f' % (sum(C26[x]), sum(C28[x])), {y: round(R[1.0][y][x][PICK - 1], 2) for y in range(2029, 2035)})
