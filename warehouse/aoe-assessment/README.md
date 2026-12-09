# State test results (English and math), all students

Small extracts of the state's test results, one per file year, and `sources.json`, which
records where each came from.

| File | Holds |
|---|---|
| `2026-all-students-ela-math.csv` | School year 2025-26 (file year 2026). From the data.vermont.gov dataset `5z63-tfni`. |
| `2024-all-students-ela-math.csv` | School year 2023-24 (file year 2024). From the Vermont Education Dashboard 2024 assessment zip. |
| `sources.json` | For each year: the URL, the page it is described on, the date, the size and sha256 of the full download (and of the spreadsheet inside a zip), and the size, row count and sha256 of the extract. |

## The full files are not kept

By the owner's decision of 2026-12-09 the full state files are not committed (the 2026 CSV is
98 MB; the 2024 spreadsheet has 645,000 rows). Only these extracts are. The hashes in
`sources.json` let anyone who downloads the same file check it is the one we read.

## The filter

A row is kept when all of these hold:

- Its assessment label is `All Students`.
- Its test name starts with `English Language Arts ` or `Math `.
- Its indicator is `Total Proficient and Above` or `Number of Students Tested`.
- Its school id matches `^P[SI]\d+$` (no state row, no union row, no `null`).

Values are copied as text, unchanged (`***` stays `***`). Rows are sorted by school id, test,
then indicator. Columns: `school_year, school_id, school_name, test, indicator, school_value, union_value`.

## Rebuild and check

Download with `npm run vt:fetch -- <url> --out <folder outside the repo>`, then:

```bash
npm run compare:assessment-extract -- --year <fileYear> --file <path> --url <source_url> --page <document_page>
```

The exact commands used are in the stage 3 plan, Task 1. Reading the 2024 spreadsheet takes
about 25 seconds and 1.4 GB, so it is only ever done by this command, never by `build:data` or a test.
Run it again on the same download and `git diff` shows nothing. Check an extract with
`npx vitest run tools/src/compare/assessment-extract.test.ts`.
