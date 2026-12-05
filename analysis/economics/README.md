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
uv run econ match --check                   # recompute and compare; writes nothing, exit 1 if stale
uv run econ series                          # derived/economics/series.yaml + provenance.yaml (run after `econ match`)
uv run econ series --check                  # series text, input pins and output hashes; exit 1 if stale

cd ../.. && npm run validate               # schema + provenance checks on the outputs
```

Always commit a changed `derived/economics/*.yaml` together with its
`provenance.yaml`: the inputs are pinned by sha256, so a stale pin fails review.

## Layout

| File | Job |
|---|---|
| `src/econ/load.py` | Loaders: long-format frames with `entity` and `year` (`decennial`, `acs`, `pep`, `tax`, `zbp`, `dol`, `sos`, `closures`, plus `enrollment` and `schools` for matching) |
| `src/econ/match.py` | Comparison-town matching (`econ match`) |
| `src/econ/series.py` | Per-case series, comparison medians, before/after changes, readings (`econ series`; method in `docs/economics/series-method.md`) |
| `src/econ/readings.py` | The three plain-language sentence templates and the margin-of-error rule that picks one |
| `src/econ/income.py` | Median household income from summed income brackets (port of `income-median.ts`), margins of sums and shares |
| `src/econ/provenance.py` | `provenance.write(...)`: input sha256 pins, run command, output hashes |
| `src/econ/decisions.py` | Reads and checks the user's decisions (overrides and removals), and applies them to a ranking |
| `src/econ/data/` | `vt-county-adjacency.yaml` (Census), `school-placements.yaml` (hand-curated, cited), `town-decisions.yaml` (the user's overrides and removals) |
| `src/econ/cli.py` | `uv run econ <command>` |
| `tests/` | pytest; `tests/fixtures/repo/` is a tiny tree laid out like the real repo |

Loaders take an optional `root` (the repo root). `ECON_REPO_ROOT` overrides the default.

## Comparison towns (`econ match`)

Method (fixed, see the plan's Task 10 and the module docstring in `src/econ/match.py`):

- Features from the 2000 census: log population, share under 18, share 65+, log median
  household income (SF3). Z-scored across every Vermont town that has all four.
- Euclidean distance, equal weights. Nearest 5 are the comparisons, the next 5 are reserves.
  Ties break by entity slug. Fewer than 3 candidates raises `InsufficientComparisons`; so does a
  user removal that leaves fewer than 3 comparisons. A case can have 3 to 5 comparisons.
- Pool: the case's county and counties that border it (`src/econ/data/vt-county-adjacency.yaml`,
  from the Census adjacency file), minus every town in `registry/school-closures.yaml`
  (any status, `joined_with` towns, `recent_closures`), minus towns with no elementary
  enrollment in some school year of the case window.
- Case window: closure vote year to the year before the merger took effect (or the latest year
  on file). Elementary enrollment comes from the AOE October 1 count in
  `intake/aoe-enrollment/`, kindergarten to grade 6, by building town.
- A multi-town case (Granville-Hancock) is one point: counts summed, shares recomputed from
  the sums, median income a household-weighted mean of the towns' medians (an approximation,
  recorded in the output as `income_method`).
- `pool_checks` lists every comparison and reserve more than 3x bigger or smaller than the case
  in 2000 or 2020. It is information; nothing is dropped for it.
- `school_evidence` is filled only where every window year is confirmed by a school placed in
  the town (by `derived/school-municipality`, or by a town plan in
  `src/econ/data/school-placements.yaml`). Otherwise it is null and `school_evidence_note`
  says why. A school matched to a town by name alone is not evidence.

- A case with `status: rejected` in the registry is dropped: no entry in the output, no matching. Its
  towns still count as closure towns and stay out of every other case's pool. `status` and
  `approved_by` / `approved_on` are copied from the registry, never set here.
- **User removals** (`selection: user_removal`; fields `case`, `selection`, `entity`, `reason`, `decided_by`,
  `decided_on`, and no `replaces`) take one comparison out. Nothing steps in, the town is not a reserve, and it is
  recorded in the case's `removed` list: `rank`, `distance`, `picked_by` (`distance` or `user_override`, and
  `replaces` for an override's town), the `reason`, and its own `pool_check` (the size check it had; a removed town
  is in neither `pool_checks.towns` nor `pool_checks.warnings`). Overrides are applied first, then removals; a removal
  of a town that is not a comparison by then is an error. Matcher version 1.2.0. Removed on 2026-12-05 at the user's
  request: Ludlow (Plymouth) and Bethel (Granville-Hancock). Plymouth's override that had put Ludlow in place of
  Londonderry stays in the file on purpose: without it Londonderry (the fourth nearest) would return by distance.
- **User overrides** live in `src/econ/data/town-decisions.yaml`, never in a hand edit of
  `comparisons.yaml`. A decision brings one pool town in as a comparison (`selection: user_override`,
  with `replaces`, `reason`, `decided_by`, `decided_on`) and moves the town it replaces to the reserves
  (`displaced_by`). The swapped-in town keeps its own distance `rank` and its pool check, so a town more
  than 3x the case's size still shows its warning. A decision that does not fit the pool (case missing or
  rejected, town not in the pool, replaced town not among the nearest five) is an error, not skipped.
  Add one, then rerun `uv run econ match`.
- A school placement with `basis: user_statement` is the user's word where documents do not settle it. It
  fills `school_evidence` but carries `verified: false`, its `source` and a `note` into the output.

To add a placement: read the town plan, add an entry with `ps_id`, the document `url`, `page`,
what it says and the file's `sha256`, then rerun `uv run econ match`.

## Rules the loaders keep

- A figure the source does not give is **null**, never 0. A reason column (`blank_reason`,
  `gap_reason`, `spending_gap_reason`) says why when the warehouse does.
- ACS blanks load as null estimates with their `blank_reason`; a real estimate with no
  margin keeps the estimate and has a null `moe`.
- `tax()` reads `warehouse/tax-rates-history/` and `warehouse/tax-rates/` and keeps a
  `source` column. FY2020 is in both: the rates agree, the CLA does not. Both rows are kept.
- `sos()` has one row per town, year and `group` (`entity` registrations vs `assumed_name`
  trade names, never added together). A year outside a group's coverage has no row; inside
  it a town with nothing is 0. It returns an empty frame with the same columns if
  `warehouse/business/sos-town.yaml` does not exist.
- Closure cases with `joined_with` list every town; `case_id` is the primary town slug.

## Per-case series (`econ series`)

Reads `derived/economics/comparisons.yaml` (only `status: approved` cases) and the warehouse, writes
`derived/economics/series.yaml`. `derived/economics/provenance.yaml` is one record for both outputs
(`comparisons.yaml` first, then `series.yaml`) and pins the inputs of `match` and `series`, so run
`uv run econ match` and then `uv run econ series`; a rerun of `match` alone leaves a record that
`econ series --check` reports as stale. Combined cases (Granville-Hancock) are summed as described in the method
doc; Gini and spending per pupil have no combined line. Readings come only from the three templates in
`readings.py`; no reading has a percent sign. Every null value has a `gap_reason`.
