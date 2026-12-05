# analysis/economics

Python for the Economics section ("what happened to towns that closed their school").
It reads the hashed warehouse and the hand-curated registry, and writes committed
files under `derived/economics/` with a `provenance.yaml` beside them. Netlify never
runs it. CI only checks the hashes.

Plain `polars` and `pyyaml`. `uv` manages the environment; `uv.lock` is committed.

## Run it

```bash
export PATH="$HOME/.local/bin:$PATH"        # if uv is not on PATH
cd analysis/economics

uv sync                                     # create .venv from uv.lock
uv run pytest                               # tests (use tiny fixtures in tests/fixtures/)
uv run econ match                           # derived/economics/comparisons.yaml + provenance.yaml
uv run econ match --check                   # recompute and compare; writes nothing

cd ../.. && npm run validate               # schema + provenance checks on the outputs
```

Always commit a changed `derived/economics/*.yaml` together with its
`provenance.yaml`: the inputs are pinned by sha256, so a stale pin fails review.

## Layout

| File | Job |
|---|---|
| `src/econ/load.py` | Loaders: long-format frames with `entity` and `year` (`decennial`, `acs`, `pep`, `tax`, `zbp`, `dol`, `sos`, `closures`, plus `enrollment` and `schools` for matching) |
| `src/econ/match.py` | Comparison-town matching (`econ match`) |
| `src/econ/provenance.py` | `provenance.write(...)`: input sha256 pins, run command, output hashes |
| `src/econ/cli.py` | `uv run econ <command>` |
| `tests/` | pytest; `tests/fixtures/repo/` is a tiny tree laid out like the real repo |

Loaders take an optional `root` (the repo root). `ECON_REPO_ROOT` overrides the default.

## Rules the loaders keep

- A figure the source does not give is **null**, never 0. A reason column (`blank_reason`,
  `gap_reason`, `spending_gap_reason`) says why when the warehouse does.
- ACS blanks load as null estimates with their `blank_reason`; a real estimate with no
  margin keeps the estimate and has a null `moe`.
- `tax()` reads `warehouse/tax-rates-history/` and `warehouse/tax-rates/` and keeps a
  `source` column. FY2020 is in both: the rates agree, the CLA does not. Both rows are kept.
- `sos()` returns an empty frame with the right columns until
  `warehouse/business/sos-town.yaml` exists.
- Closure cases with `joined_with` list every town; `case_id` is the primary town slug.
