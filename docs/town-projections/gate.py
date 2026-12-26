"""The approved gate, exactly: the six single-school-year windows, with the SY2018 fix and the fitted PK rate.

Run from the repo root:  python3 docs/town-projections/gate.py BIRTHS_DIR
"""
import statistics as st, sys
src = open('docs/town-projections/method.py').read()
ns = {'__name__': 'gate'}; exec(src, ns)
cohort, yr, CT = ns['cohort'], ns['yr'], ns['CT']
ns['cohort2'] = lambda x, sy, g, case=1.0: cohort(x, sy, g, case)      # one school year, not two
print('window: none / share / aged / mix')
for b, t in ((21, 23), (23, 26), (19, 23), (21, 26), (20, 26), (19, 26)):
    s = {x: list(zip(ns['OLDG'], yr(x, b))) for x in CT if yr(x, b) and sum(yr(x, b)) > 0}
    P = ns['project'](s, 2000 + b, 2000 + b, [2000 + t])[2000 + t]
    act = {x: sum(yr(x, t)) for x in s if yr(x, t) and sum(yr(x, t)) > 0}
    base = {x: sum(c for _, c in s[x]) for x in act}
    M = [base] + [{x: P[x][i] for x in act} for i in range(3)]
    print(f'SY{b}->SY{t} n{len(act)}', ' / '.join('%.2f' % (100 * st.median(abs(p[x] - act[x]) / act[x] for x in act)) for p in M))
s = {x: list(zip(ns['NEWG'], yr(x, 24))) for x in CT if yr(x, 24) and sum(yr(x, 24)) > 0}
P = ns['project'](s, 2024, 2024, [2026])[2026]
pk = {x: (yr(x, 24), yr(x, 26)) for x in s if yr(x, 26) and yr(x, 26)[0] > 0}
print('PK SY24->SY26 n', len(pk), 'none %.2f' % (100 * st.median(abs(a[0] - b[0]) / b[0] for a, b in pk.values())),
      'held share %.2f' % (100 * st.median(abs(P[x][2] * a[0] / sum(a) - b[0]) / b[0] for x, (a, b) in pk.items())))
