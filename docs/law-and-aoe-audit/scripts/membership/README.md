# Membership audit scripts: outputs and what is superseded

Run from the repo root, for example `python3 docs/law-and-aoe-audit/scripts/membership/repro2.py`.
The scripts read the newest FY2028 calculator by default. To check another version, set
`FY28_CALC` to its path. The `.dec11.out` files use the Dec 11 calculator; the `.dec18.out` files
use the Dec 18 calculator.

Each script writes its results to `results.json`, `results2.json` and `*.log` next to it. Those
files are not committed.

## Output files

| File | Status |
|---|---|
| `repro.dec11.out`, `repro.dec18.out` | Current. Regenerated with the current script. Labelled superseded lines are listed below. |
| `repro2.dec11.out`, `repro2.dec18.out` | Current. Regenerated; the dashboard count was corrected (192 of 292, not 202). |
| `repro3.dec11.out`, `repro3.dec18.out` | Current. Unchanged by this revision. |
| `repro4.dec11.out`, `repro4.dec18.out` | Current. Unchanged by this revision. |
| `rebuild_check.dec11.out`, `rebuild_check.dec18.out` | Current. Unchanged by this revision. |
| `repro.dec21.out` | **Superseded.** An earlier run of the Dec 18 calculator, before the per-town fixes. Use `repro.dec18.out`. |

## Labelled superseded lines

Each line below is printed with a `SUPERSEDED` label (or, where marked, an explicit "NOT COMPUTED").
They stay in the output only so old runs can be compared. Do not cite them.

| Superseded line (in `repro.py` output unless noted) | Why it is wrong | Use instead |
|---|---|---|
| Row-level poverty check: "exact 90, within 2 60, further 131, unavailable 20" | Each town-by-district row was compared with the whole town. A town in two districts holds only its share in each row. | Per-town line: towns summed across districts first, "exact 113, within 2 70, further 52, unavailable 18" (253 towns). |
| FY2026 one-year vs two-year block (`cmp_avg`) | `town-sy24` has no poverty or EL values, so it compared nothing. | `repro2.py` FY2026 line: two-year minus one-year, −332.59 weighted pupils. |
| FY2028 small-school counts from the school table: "112/148" | Count basis. Union member rows carry small-school weights but no counts. | `repro2.py`: "145/148" from weights (the 3 misses are Jay, Newport Town and Westfield). |
| FY2028 small-school, AOE vs statute years: "54 of 74 differ, net 1084.86" | Same count-basis error; the net is not a real difference. | `repro2.py`: "53 of 74 differ; AOE 1,385.78 vs statute 1,313.09" (about −72.7 weighted pupils). |
| FY2026 small-school count test from the dashboard: "22/59", "12/59" | Count basis. | `repro3.py`: weight test, "37/53" (FY23+FY24 vs FY24+FY25 years). |
| FY2028 town-area count: "land+water 237, land-only 2, neither 62" | Entry-level: a town repeats in each district row that holds it, and a 0.02 tolerance left towns unclassified. | `repro2.py` distinct-town line: "236 of 247 nearer land+water, 11 nearer land". |
| FY2028 prior-year FRL vs town-sy26: "150/304" | Row-level, same error as the poverty check. | Per-town line: "180/233" within 0.6. |

Two further changes in this revision, not labelled in the output:

- `repro.py`: population years 2020 and 2021 were added to the FY2026 band check. The 2022–2024 lines are unchanged apart from the Barton fix (119, 119 and 118 of 122 became 121, 121 and 120 with land plus water). The same fix moved the FY2027 band lines: 111 and 112 of 115 became 113 and 114 with land plus water, and 106 became 108 on land only.
- `repro2.py`: the dashboard check used to count schools with no 2026 dashboard row as "equal". The corrected count is 192 of 292 (10 have no 2026 row, 90 differ). `repro.py` already gave 192.

## Current headline checks (Dec 18 calculator)

- FY2026 poverty, distinct towns vs town-sy25: 113 exact, 70 within 2, 52 further, 18 unavailable (of 253).
- Area, distinct towns (FY2028 calculator): 236 of 247 nearer land+water.
- Newport Town (T140) FY2026 band: fits population years 2020, 2021, 2022 and 2023 (36.35, 41.20, 46.94, 51.84 per sq mi); not 2024 (55.63).
- FY2028 dashboard check: 192 of 292 equal; 10 have no 2026 row; 90 differ.
- FY2028 small-school weights reproduced from the school table: 145 of 148.

The weight totals are the same as before this revision. The statewide FY2026, FY2027 and FY2028 totals in `repro.dec18.out` did not change.
