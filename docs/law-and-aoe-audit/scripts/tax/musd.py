"""MUSD check: one uniform rate for the towns that belong to both parts (A and B) of a modified unified union,
weighted by those towns' aggregate LTWADM in each part; plus FY2026 rounding-variant failure lists."""
import os as _os
_HERE = _os.path.dirname(_os.path.abspath(__file__))
_REPO = _os.path.abspath(_os.path.join(_HERE, '..', '..', '..', '..'))
# The FY2028 calculator: the newest version in intake by default; set FY28_CALC to check another.
FY28_CALC = _os.environ.get('FY28_CALC', _os.path.join(_REPO, 'intake', 'aoe-weighting', 'fy2028', 'FY28 LTWADM Calculator 2026-12-18.xlsx'))

import sys
sys.path.insert(0, _HERE)
from load import *
import reproduce as R
from detail2 import run_variant

e = edspend(2026); w = weighting(2026)
dist = {d['aoe_org_id']: d for d in e['districts']}
def town_part(did, tid, key='ltwadm'):
    drow = next(d for d in w['districts'] if d['aoe_org_id'] == did)
    r = next((r for r in drow['rows'] if r['town_id'] == tid), None)
    return r[key] if r else 0.0

for label, A, B, members, excessA, excessB in (
    ('Lamoille North', 'U058A', 'U058B', ['Belvidere', 'Eden', 'Hyde Park', 'Johnson', 'Waterville'], True, True),
    ('West River', 'U072A', 'U072B', ['Brookline', 'Jamaica', 'Newfane', 'Townshend'], True, True),
    ('West River (no excess)', 'U072A', 'U072B', ['Brookline', 'Jamaica', 'Newfane', 'Townshend'], False, False),
):
    tids = [t['aoe_org_id'] for t in e['towns'] if t['name_as_published'] in members]
    wa = sum(town_part(A, t) for t in tids); wb = sum(town_part(B, t) for t in tids)
    ra = R.district_eq(2026, dist[A], 'exact', 15926 if excessA else None)['eq']
    rb = R.district_eq(2026, dist[B], 'exact', 15926 if excessB else None)['eq']
    blended = (wa * ra + wb * rb) / (wa + wb)
    # alternative: members' share of combined per-pupil spending (spending allocated by LTWADM)
    print(f'{label}: A eq {ra:.4f} (LTWADM in A {wa:.2f}), B eq {rb:.4f} (members LTWADM in B {wb:.2f}) -> uniform {blended:.4f}; published',
          sorted({tax_row(2026, m)["district_rate"] for m in members}))
    # implied: if the uniform rate is a combined per-pupil of the members, solve the B share
for nm in ('Cambridge', 'Windham'):
    print(nm, 'published', tax_row(2026, nm)['district_rate'])

# FY2026 failure lists for rounding variants
for ar, pb in ((None, False), (None, True), (5, True)):
    m, t, rows = run_variant(2026, ar, pb)
    bad = [(n, round(eq, 5), p, round(g, 4)) for n, ids, eq, p, g in rows if abs(g) >= 5e-5 and abs(g) < 0.0003]
    print(f'\nFY2026 adj_round={ar} pre_blend_r4={pb}: {m}/{t}; small (<=0.0002) misses:', bad)
m, t, rows = run_variant(2025, 5, False, pp_mode='aoe')
print('\nFY2025 aoe pp + adj_round=5 misses:', [(n, p, round(g, 4)) for n, ids, eq, p, g in rows if abs(g) >= 5e-5])
