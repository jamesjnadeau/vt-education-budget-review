"""Probe 3 side test: score two-year-averaged base and target (the calculator's form) vs single years."""
import sys, io, contextlib, statistics as st
sys.argv = ['x', sys.argv[1]]
src = open('docs/town-projections/probe.py').read(); src = src[:src.index("recs = json.load")]
ns = {}
with contextlib.redirect_stdout(io.StringIO()): exec(src, ns)
run, TOT = ns['run'], ns['TOT']
def two(b, h):  # FY base = avg(SYb, SYb+1); target = avg(SYb+h, SYb+1+h)
    M1, _, a1 = run(b, h); M2, _, a2 = run(b + 1, h)
    xs = [x for x in a1 if x in a2 and x in M1['aged'] and x in M2['aged']]
    print(f'two-year FY form: base avg SY{b},{b+1} -> target avg SY{b+h},{b+h+1}, {len(xs)} units')
    for m in ('no change', 'county share', 'aged', 'half and half'):
        miss = [abs((M1[m][x] + M2[m][x]) / 2 - (a1[x] + a2[x]) / 2) / ((a1[x] + a2[x]) / 2) for x in xs]
        s1 = [abs(M1[m][x] - a1[x]) / a1[x] for x in xs]
        print(f'  {m:14s} med {100*st.median(miss):.1f} p80 {100*sorted(miss)[int(.8*len(miss))]:.1f}   (single-year SY{b}->SY{b+h} same units: med {100*st.median(s1):.1f})')
two(19, 3)   # FY2021-ish -> FY2024-ish, within SY19..SY23
two(20, 2)
two(19, 2)
