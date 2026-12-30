# Follow-ups from the Download Excel Phase 1 build

## Phase 2 (not in this branch)
- **Combiner Excel export**: Phase 2 of the design spec (`docs/superpowers/specs/2026-12-29-excel-export-design.md`). Reuses the Phase 1 workbook code. Its plan is written after `2026-12-29-combiner-multiple-small-schools.md` merges, because that adds a district column to each school row.

## Deferred from Phase 1
- **districtName display name**: `WorkbookInput.districtName` must be a display name (e.g. "Milton"), never an entity slug (`town/milton`). The starts test-support substitutes a display name; the real page wiring (`excel-actions.ts`) uses `nameOf(entity, data)` from combiner-view.ts. Verify at PR review.
- **Number formats**: The implementer chose `#,##0.##` for student counts (shows trailing dot on whole numbers in Excel), `$#,##0` for dollars, `0.0000` for rates/ratios/weights. Owner may want to adjust.
- **status-line:empty hide**: `.excel-status:empty { display: none }` may cause a live region to be hidden before its first announcement. Acceptable, but flag to owner.
- **Task 7 compare.gap@2034**: The plan said "blank FY2025 spending gives #N/A in 2030-2033 and a number in 2034", but gap@2034 doesn't exist. The test correctly asserts payment@2034 is a number. The plan text was slightly wrong.
- **Full suite with site/dist**: Run `npx vitest run site/` after `site/dist` is built as part of CI — the `validate.yml` already does this per the worktree skill.
