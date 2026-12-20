# Schools Sparsity and Population Density 2025 (State Board of Education, 2025-10-10)

The Agency of Education's workbook for the State Board's October 10, 2025 meeting, fetched with
`npm run vt:fetch` together with its document page. See `provenance.yaml` for URLs and hashes.

| | |
|---|---|
| Document page | https://education.vermont.gov/documents/edu-sbe-schools-sparsity-pop-density-2025 |
| Artifact | `edu-sbe-schools-sparsity-pop-density-2025.xlsx` (87,326 bytes) |
| Imported by | `npm run sparsity:import` into `warehouse/aoe-sparsity/sbe-2025.yaml` |

## What is in it

- `DataDictionary`: what each field means. It names the population series: Census Bureau
  "Vintage 2024 Population Estimates. Released May 2025. SUB-MCD-EST2024-POP".
- `CensusPopEstimates`: one row per municipality (256): July 1 population estimates for 2020 to
  2024, land area in square meters and square miles, `Density` (2024 population over land
  area) and a `SparseArea` flag (under 55 persons per square mile, the Act 73 § 4019(a)(3)
  definition). This is the sheet the importer reads.
- `SchoolSparsity`: one row per school (286) with its town's density and a `Sparse` flag. Not
  imported yet; the FY2030 small/sparse layer may want it later.

## Land area here, land plus water in the record

The workbook's area is land only ("Does not include water"). The warehouse record adds each
town's water area from the Census 2023 Gazetteer already in the repo,
`intake/census/fy2023/2023_gaz_cousubs_50.txt` (`AWATER_SQMI`), joined on the Census name the
workbook carries in `Geographic Area` (256 of 256). The workbook's land equals the Gazetteer's
land for all 256 within 0.001 square miles, so both are the same Census 2023 boundaries.

Why water: AOE measures a district's sparsity density as "VCGI district town population / VCGI
district Area" (its LTWADM calculation guide, `intake/aoe-guidance/ltwadm-calculation-steps/`),
and VCGI's town boundaries include water inside town lines. With land plus water, the file
reproduces AOE's FY2026 sparsity band for 121 of 122 districts; with land alone, 116. The owner
ruled on 2026-12-19 (plan `docs/superpowers/plans/2026-12-19-combiner-rate-today.md`, Q43) that
the combiner measures the way AOE does. 16 V.S.A. § 4010 says "land area"; `docs/follow-ups.md`
records the gap. The small/sparse screen stays on land area and does not read this record.

## Which year

AOE's guide says "For FY25 LTW ADM, town populations are census 2020 data updated for 2022", so
fiscal year N uses the July 1 estimate of N - 3 (`densityYearFor` in
`model/src/population-density.ts`). The workbook is Vintage 2024: its 2023 figure is the Census
Bureau's revised estimate, not the vintage AOE had when it set the FY2026 weights.
