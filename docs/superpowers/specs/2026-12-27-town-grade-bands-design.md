# Students by grade on the town pages

Approved by the owner in chat, 2026-12-27. A small change: this note is the design and the plan.

**Why.** Readers of `/my/<year>/town/<town>/` see one student count. The owner wants them to get a sense of how those students are spread over the grades.

**What.** Under "Your town's students", a table with a row each for preschool, kindergarten to grade 5, grades 6 to 8 and grades 9 to 12: the count (ADM) and its share of the town's students.

## Decisions

- **Source:** AOE's town file (`warehouse/aoe-adm-subgroups/`), already in `adm-subgroups.json` and already behind the page's own total for FY2025 to FY2027. The rows add up to that total.
- **Preschool row:** not in the owner's three bands. Added because the page's total includes preschool.
- **Hidden counts:** the row says "hidden", with the bound AOE's rules give it. Shares appear only when all four rows are known. All three K-12 rows hidden: one sentence, no table.
- **FY2020 to FY2024:** one sentence, no table. AOE's reports for those years have K-6 and 7-12 only, and K-6 appears to include preschool.
- **No students counted:** nothing is added. The section already says so.
- **Privacy:** the same cells are already on `/town/<town>/`.

## Approaches

1. **Table (picked).** Handles a hidden count in any row.
2. Bar chart. Hidden counts would leave gaps for about a third of towns.

## Tasks

- [x] `site/src/lib/grade-bands.ts`: `gradeBands(kind, town, name)` returns the table, a sentence, or null. Tests first.
- [x] `site/src/components/GradeBands.astro`, placed on the town page after the scale bar.
- [x] A test over every built FY2020 to FY2027 town page, against the warehouse files.
- [x] Full checks; compare every page with `main`; independent review; PR.
