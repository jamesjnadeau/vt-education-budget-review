# Land only vs land + water: /small-sparse/ column and the FY2026 sparsity weights page

Owner request, 2026-12-20: "update the sparsity page to show both calculations and add a section at the top that talks about this"; the owner chose both parts below. Builds on the AOE sparsity file import (#168, `warehouse/aoe-sparsity/sbe-2025.yaml`).

## Facts the copy rests on

- 16 V.S.A. § 4010(d)(4) (FY2026 sparsity weights) and § 4019(a) (Act 170 sparse area) both measure people per square mile "residing within the land area".
- AOE's own 2025 State Board file divides by land only (its density column is `Y2024 / ALAND_sqmi`), built for the § 4019 sparse-area test.
- AOE's "Calculation Steps for Long Term Weighted Average Daily Membership" (August 22, 2024) divides by "VCGI district Area": town boundaries that include water.
- Through `bandCheck` at July 1, 2023 (FY2026 = fiscal year − 3, `densityYearFor`): land only gives AOE's FY2026 weight for 116 of 122 districts, land + water for 121. Five districts change band with water (South Hero 115.5 → 37.1, 0 → 0.12; Addison Northwest 66.5 → 53.6; Champlain Islands 95.8 → 36.4; Alburgh 74.6 → 45.7; North Country Junior High 56.6 → 52.9; each 0.07 → 0.12); AOE gave all five 0.12. About 117 extra weighted students. Oxbow (55.5 / 55.06, AOE 0.12) matches neither.
- `/small-sparse/` with the 2020 Census count over the Census 2023 Gazetteer areas: 5 towns with a school (5 schools) would fall under 55 if water counted: Alburgh, Ferrisburgh, Sheldon, South Hero, Wilmington.

## What was built

1. `/small-sparse/`: an explainer section (`#land-or-water`) under the disclaimer box and above "What the law asks for"; two new table columns, "Water area (sq mi)" and "Density, land and water (2020 count, to compare only)", beside the renamed "Density, land only (2020 count)". The sparse test is unchanged and still reads land only (owner decision, combiner plan Q43; golden `model/goldens/small-sparse/land-versus-total-area.yaml`). Data: `water_area_sq_mi`, `density_land_and_water` per row and `water_comparison` in `small-sparse.json` (`tools/src/small-sparse/water.ts`).
2. `/methodology/sparsity-weights/`: an explainer section first, then every FY2026 district (122) in name order with density and weight both ways, the State's weight and a plain "Differs." marker; CSV at `fy2026-district-sparsity-weights.csv`. Data: `site/src/generated/sparsity-weights.json` from `tools/src/aoe/sparsity/weights-table.ts`, which runs `bandCheck` twice and reads the band weights from the verified `model/parameters/fy2026.yaml`.

No ranks and no sort by any figure. Neither page says which measure is right.

## Placement

A methodology sub-page beside `/methodology/small-sparse/`, linked from `/small-sparse/`, `/methodology/` and `/methodology/small-sparse/`; not in a menu (owner to confirm; `docs/follow-ups.md`).
