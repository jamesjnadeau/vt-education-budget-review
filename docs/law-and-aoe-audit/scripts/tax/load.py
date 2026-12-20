"""Shared loaders for the TAX audit scripts (read-only on the repo)."""
import yaml, re, functools
REPO = '/workspace/scratch/wt-law-audit'

@functools.lru_cache(None)
def Y(rel):
    with open(f'{REPO}/{rel}') as f:
        return yaml.safe_load(f)

def edspend(fy):
    return Y(f'warehouse/aoe-edspend/fy{fy}.yaml')

def taxrates(fy):
    return Y(f'warehouse/tax-rates/fy{fy}.yaml')

def weighting(fy):
    return Y(f'warehouse/aoe-weighting/fy{fy}.yaml')

def act84():
    return {d['aoe_org_id']: d['fy2025_decrease'] for d in Y('warehouse/aoe-act84/fy2025.yaml')['districts']}

ALIASES = {
    'Middlebury ID': 'Middlebury', 'Bennington ID': 'Bennington', 'North Bennington ID': 'North Bennington',
    'Mt. Tabor': 'Mount Tabor', 'Underhill Town': 'Underhill', 'Winooski ID': 'Winooski',
    'Bradford ID': 'Bradford', 'Barton ID': 'Barton', 'Mt. Holly': 'Mount Holly',
}

def norm(s):
    return re.sub(r"[^a-z]", "", s.lower())

def tax_row(fy, name):
    n = norm(ALIASES.get(name, name))
    for r in taxrates(fy)['towns']:
        if norm(r['town']) == n:
            return r
    return None

def r4(x):
    # half-up to 4 places, robust to float noise
    return float(f"{x + 1e-12:.4f}") if x >= 0 else -float(f"{-x + 1e-12:.4f}")

def rnd(x, n):
    q = 10 ** n
    return int(x * q + 0.5 + 1e-9) / q
