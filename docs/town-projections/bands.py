"""Probe 5: band-level backtest, adapted from docs/town-projections/probe.py (read-only reuse).
Run from the worktree root:  python3 docs/town-projections/bands.py BIRTHS_DIR [--fix2018]
--fix2018 replaces SY2018 school rows whose K-12 count is >1.6x the mean of SY2017/SY2019 by that mean
(the dashboard doubles several schools in SY2018), to see whether the defect moves the results.
"""
import sys, collections, statistics as st, csv
src = open('docs/town-projections/probe.py').read()
src = src[:src.index("recs = json.load")]
FIX = '--fix2018' in sys.argv
sys.argv = [sys.argv[0], sys.argv[1]]
import io, contextlib
ns = {}
with contextlib.redirect_stdout(io.StringIO()):
    exec(compile(src, 'probe.py', 'exec'), ns)
E, S = ns['E'], ns['S']
if FIX:
    by = collections.defaultdict(dict)
    for (sid, y), v in S.items(): by[sid][y] = v
    fixed = []
    for sid, ys in by.items():
        if 2018 in ys and 2017 in ys and 2019 in ys:
            m = [(a + b) / 2 for a, b in zip(ys[2017], ys[2019])]
            if sum(ys[2018]) > 1.6 * sum(m) and sum(m) > 0:
                fixed.append((sid, sum(ys[2018]) - sum(m))); ys[2018] = m
    E2018 = [0] * 13
    for sid, ys in by.items():
        if 2018 in ys: E2018 = [a + b for a, b in zip(E2018, ys[2018])]
    print('fix2018: schools', len(fixed), 'excess K-12 removed %.0f' % sum(f[1] for f in fixed), 'SY2018 K-12 %.0f -> %.0f' % (sum(E[2018]), sum(E2018)))
    E[2018] = E2018
OLD, NEW, CT, TOT = ns['OLD'], ns['NEW'], ns['CT'], ns['TOT']
ratios, kbirth, cohort = ns['ratios'], ns['kbirth'], ns['cohort']

def aged_vectors(b, h, base_bands, groups, shrink=30, PK=(.496, .744)):
    """base_bands[x] -> list of band values; groups = list of (lo_grade, hi_grade, mode) with mode 'births' or 'state'.
    Returns aged 15-grade vectors (index i = grade i-2) per unit."""
    B0 = 2000 + b; r = ratios(B0); r[9] = 1.0; kb = kbirth(B0)
    surv = {-2: kb * PK[0], -1: kb * PK[1], 0: kb}
    for g in range(1, 7): surv[g] = surv[g - 1] * r[g]
    units = [x for x in base_bands if x in CT and sum(base_bands[x]) > 0]
    exp = {x: {g: cohort(x, B0, g) * surv[g] for g in range(-2, 7)} for x in units}
    # migration factor uses the births-driven bands (PK..6 or PK..5)
    bl = [i for i, (lo, hi, m) in enumerate(groups) if m == 'births']
    bg = [g for i in bl for g in range(groups[i][0], groups[i][1] + 1)]
    cE, cX = collections.Counter(), collections.Counter()
    for x in units:
        cE[CT[x]] += sum(base_bands[x][i] for i in bl); cX[CT[x]] += sum(exp[x][g] for g in bg)
    out = {}
    for x in units:
        el = sum(base_bands[x][i] for i in bl); ex = sum(exp[x][g] for g in bg)
        fac = (el + shrink * cE[CT[x]] / cX[CT[x]]) / (ex + shrink)
        v = [0.0] * 15
        for i, (lo, hi, m) in enumerate(groups):
            gs = list(range(lo, hi + 1))
            shape = [exp[x][g] + .15 * shrink * surv[g] / 9 for g in gs] if m == 'births' else [E[B0][g] for g in gs]
            for g, q in zip(gs, shape): v[g + 2] = base_bands[x][i] * q / sum(shape)
        for k in range(1, h + 1):
            v = [cohort(x, B0 + k, g) * surv[g] * fac for g in (-2, -1, 0)] + [v[g + 1] * r[g] for g in range(1, 13)]
        out[x] = v
    return out

def score(b, h, base, act, groups, names):
    V = aged_vectors(b, h, base, groups)
    units = [x for x in V if x in act]
    nb = len(groups)
    aged = {x: [sum(V[x][g + 2] for g in range(lo, hi + 1)) for lo, hi, m in groups] for x in units}
    cr, cb = collections.defaultdict(lambda: [0] * nb), collections.defaultdict(lambda: [0] * nb)
    for x in V:   # county totals over every projected unit, as in probe.py
        a = [sum(V[x][g + 2] for g in range(lo, hi + 1)) for lo, hi, m in groups]
        for i in range(nb): cr[CT[x]][i] += a[i]; cb[CT[x]][i] += base[x][i]
    share = {x: [cr[CT[x]][i] * base[x][i] / cb[CT[x]][i] if cb[CT[x]][i] else 0 for i in range(nb)] for x in units}
    M = {'no change': {x: base[x] for x in units}, 'county share': share, 'aged': aged,
         'half and half': {x: [(a + s) / 2 for a, s in zip(aged[x], share[x])] for x in units}}
    print(f'\nSY{b} -> SY{b + h}, by band: {len(units)} units')
    for m, p in M.items():
        cells = []
        for i, nm in enumerate(names):
            miss = [abs(p[x][i] - act[x][i]) / act[x][i] for x in units if act[x][i] > 0]
            tot = sum(p[x][i] for x in units) / sum(act[x][i] for x in units) - 1
            cells.append(f'{nm} med {100 * st.median(miss):4.1f} p80 {100 * sorted(miss)[int(.8 * len(miss))]:4.1f} tot {100 * tot:+.1f}%')
        tm = [abs(sum(p[x]) - sum(act[x])) / sum(act[x]) for x in units if sum(act[x]) > 0]
        print('  %-14s' % m, ' | '.join(cells), f'| total med {100 * st.median(tm):.1f}')
    return M

# Two older groups, SY19 -> SY23 (PK..6 from births, 7..12 statewide mix), as probe.py does
base = {x: OLD[x][19] for x in OLD if 19 in OLD[x]}
act = {x: OLD[x][23] for x in OLD if 23 in OLD[x]}
score(19, 4, base, act, [(-2, 6, 'births'), (7, 12, 'state')], ['PK-6', '7-12'])
# Also SY21 -> SY23
base = {x: OLD[x][21] for x in OLD if 21 in OLD[x]}
score(21, 2, base, act, [(-2, 6, 'births'), (7, 12, 'state')], ['PK-6', '7-12'])
# Four bands, SY24 -> SY26 (PK and K-5 from births, 6-8 and 9-12 statewide mix)
base = {x: NEW[x][24] for x in NEW if 24 in NEW[x] and 26 in NEW[x]}
act = {x: NEW[x][26] for x in base}
score(24, 2, base, act, [(-2, -1, 'births'), (0, 5, 'births'), (6, 8, 'state'), (9, 12, 'state')], ['PK', 'K-5', '6-8', '9-12'])
# Variant: grade 6 follows births inside the 6-8 band is not separable; report as is.

# Gate fallback: each band = projected TOTAL (half and half) x today's band mix
def fallback(b, h, base, act, groups, names):
    import io, contextlib
    with contextlib.redirect_stdout(io.StringIO()):
        M = score(b, h, base, act, groups, names)
    units = list(M['aged'])
    for lab in ('aged', 'half and half'):
        p = {x: [sum(M[lab][x]) * q / sum(base[x]) for q in base[x]] for x in units}
        cells = []
        for i, nm in enumerate(names):
            miss = [abs(p[x][i] - act[x][i]) / act[x][i] for x in units if act[x][i] > 0]
            cells.append(f'{nm} med {100 * st.median(miss):4.1f}')
        print(f'  fallback ({lab} total x base mix) SY{b}->SY{b+h}:', ' | '.join(cells))
base = {x: OLD[x][19] for x in OLD if 19 in OLD[x]}; act = {x: OLD[x][23] for x in OLD if 23 in OLD[x]}
fallback(19, 4, base, act, [(-2, 6, 'births'), (7, 12, 'state')], ['PK-6', '7-12'])
base = {x: NEW[x][24] for x in NEW if 24 in NEW[x] and 26 in NEW[x]}; act = {x: NEW[x][26] for x in base}
fallback(24, 2, base, act, [(-2, -1, 'births'), (0, 5, 'births'), (6, 8, 'state'), (9, 12, 'state')], ['PK', 'K-5', '6-8', '9-12'])

# Totals backtest SY23 -> SY26 through probe.py's own run() (sensitive to SY2018 via ratios(2023))
M, b0, act = ns['run'](23, 3)
for m, p in M.items():
    miss = [abs(p[x] - act[x]) / act[x] for x in act]
    print(f'  run(23,3) {m:14s} med {100 * st.median(miss):.1f} total {100 * (sum(p[x] for x in act) / sum(act.values()) - 1):+.1f}%')
