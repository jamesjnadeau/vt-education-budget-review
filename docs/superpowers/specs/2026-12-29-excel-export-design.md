# "Download Excel" on the what-if pages: design

Status: approved by the owner 2026-12-29. **Phase 1 built 2026-12-30** (branch `feat/excel-export`). Plan: `docs/superpowers/plans/2026-12-29-excel-export.md`. Base: `origin/main` at `c96e725`, which lets Step 4 take up to 10 small schools (#215).

## Why

Many of the people this site is for think in Excel. The owner wants them to finish a what-if on the site, download it as a workbook, and be able to see, follow and change the math there. The web page stays the richer place, with the explanations. The workbook holds the basics: what they entered and the calculations.

People must fill in the form first ("for now") to get the workbook.

## Goals

1. A "Download Excel" button on the Result and New formula steps, at the top right, beside the step's heading.
2. One sheet per step.
3. **Live formulas.** Changing an entry in the workbook updates everything after it, across sheets, to the number the site would give for the same entries.
4. Formulas a person can read: one calculation per row, a plain name beside it, short cell references.
5. The workbook works on its own, with no link to the site needed to calculate.

## Not goals

- The long explanations, legal text and "Show the work" sentences. The workbook links back to the what-if instead.
- Changing the tax year inside the workbook. Each year has its own rules, so a workbook is for the one year picked on the page.
- Loading another district inside the workbook.
- The AIR card (it sits on the New formula panel but is another report's formula).
- `/model/foundation/projections/`, which has no steps.
- Replacing "Download CSV" or the printable report. Both stay.
- A blank workbook to download without filling in the form.

## What would make this a failure

- A workbook that shows a different number from the site, or keeps an old weight after an entry changes, with no warning.
- An empty entry quietly counted as 0 where the site would show no number.
- Formulas so wrapped in checks that nobody can follow them.

## Approaches

1. **Fill in ready-made `.xlsx` files.** The owner's first idea. Layout could be edited in Excel. But the math would be written twice, in the files and in the engine, and every law or year change would need both fixed.
2. **Write formulas from the engine's calculation tree at download.** Always matches the page as downloaded. But the tree holds only the branch the page took: change people per square mile from 60 to 30 and the old weight stays.
3. **A fixed layout in code, formulas from the engine's tree, plus the law's cutoffs.** Still a template, kept in code. More work than 2.

**The owner picked 3** (2026-12-29), because the workbook has to work on its own and 2 would give wrong answers without warning.

## What was checked

Run on `c96e725` over the 65 scenarios of `site/src/scripts/wizard/tree-matrix.ts`:

- The trees hold 2,383 calculated nodes; 522 are blank and 1,861 have a value. Plain arithmetic by `op` reproduces 1,779. Applying the node's existing tag hint (`rounded`, `state_rounded_4`, `state_rounded_dollar`, `rounded_up`, `clamped_at_0`) reproduces **all 1,861**. No new engine metadata is needed for rounding.
- Changing one entry at a time, these change the **shape** of the tree, so they need rows approach 2 would not have: people per square mile, the small schools, old capital reserve draws and old bond payments. For a loaded FY2026 district that uses the State's own figures, so do the grade counts and State-placed students, and (outside the adjusted mode) low-income students and English learners.
- `write-excel-file` 4.1.24 (MIT) writes a formula with its worked-out value in the same cell. A two-sheet test file read back correctly, and changing an entry recalculated across sheets in a formula engine. Bundled for the browser it is 79 KB (22 KB gzipped). `exceljs` is 947 KB (271 KB gzipped) and `npm audit` reports high-severity findings under it, so it is not used.
- Not checked: opening a file in Excel itself. There is no Excel or LibreOffice in the sandbox.

## Scope and phases

**Phase 1:** `/model/` (both steps) and `/model/foundation/` (New formula only; it has no Result step).

**Phase 2, its own plan, branch and PR:** `/combiner/`. It reuses the phase 1 workbook code. Phase 1 leaves `/combiner/` unchanged. Its nine steps, member districts and per-town results need their own sheet layouts, which the phase 2 plan settles. It starts after the combiner's own several-schools change merges (`docs/superpowers/plans/2026-12-29-combiner-multiple-small-schools.md`), because that adds a district to each school's row.

## The button

- Words: **Download Excel**. To the right of the step's heading; on a phone it drops below the heading.
- Always visible. If the step has no final number yet, clicking it downloads nothing and a status line names the blank boxes, in the words the page already uses (`blankBoxesLine`). When something other than a blank box stops the number, the line gives the engine's reason.
- "Finished" means:
  - Result: the billed tax rate has a value.
  - New formula: the billed rate under the new formula has a value in all five years.
- Loading a district is often not enough to finish. With nothing else typed or ticked, 42 of 127 districts and supervisory unions finish in FY2026 and none in FY2025 or FY2027. In FY2026 the common gap is the common level of appraisal (some districts need a town picked first). In FY2027 it is low-income students and spending, which the page offers as suggestions to tick. So the line that names the missing boxes matters, and most people will see it.
- On `/model/` both buttons make the same workbook. If Result is finished and New formula is not, the Result button leaves out the New formula sheet and the Start sheet says so.
- The workbook code and the library load on click, not with the page.
- The button does not print.
- File name: `funding-taxes-fy2027-2026-12-29.xlsx`, `foundation-best-guess-fy2027-2026-12-29.xlsx`; `fy2026-adjusted` or `example` in place of the year in those modes.

## The workbook

Sheets are numbered and named like the step bar, in the page's own order.

| `/model/` | `/model/foundation/` |
|---|---|
| 1 Start | 1 Start |
| 2 Students | 2 Students |
| 3 Weights | 3 Weights |
| 4 Sparse areas | 4 Sparse areas |
| 5 Spending | 5 Spending |
| 6 State figure | 6 State figure |
| 7 Result | (no Result step) |
| 8 New formula | 7 New formula |

**Start** holds the district loaded (if any), the tax year and its status words, the date, a link that reopens the what-if (as text to copy: Excel limits links in formulas to 255 characters), the colour key, and what cannot be changed here (the year and its laws). In example mode it says in large type that the numbers are not real Vermont law.

**Every other sheet** has up to three blocks:

```
5  Spending and your town

What you entered
  Education spending               $20,000,000     yellow: change me
  Common level of appraisal             0.8734     yellow

From the law
  Statewide adjustment                    0.79     32 V.S.A. § 5401(17)

The math
  Weighted students (from sheet 4)    1,500.00     ='4 Sparse areas'!B14
  Spending per weighted student        $13,333     =B4/B11
  Appraisal, adjusted                   1.1056     =ROUND(B5/B8,4)
```

(Made-up numbers.) Columns: name, value, and a short note that says in words how the row is worked out ("spending ÷ weighted students, rounded to 4 places"), or where the number came from.

- **Yellow cells** are the reader's entries. Nothing is locked.
- Law numbers sit in cells of their own with their citation, never typed inside a formula.
- Row names come from the same maps as the page's math box (`wizard/steps.ts`), so the two read alike.
- An entry that is an estimate or a lower limit says so in its note.
- A number carried from an earlier step is a plain link to that sheet's cell.
- Every formula cell the site has a number for also stores that number, so previews that do not calculate still show it. Rows the site never works out (an empty small-school row, the unused side of a choice) hold the formula alone, and Excel fills them in on opening.
- On `/model/foundation/`, which has no Result sheet, today's billed rate is worked out at the top of the New formula sheet.
- A law number that is an estimate or not yet checked says so in its note, and the Start sheet carries the year's status words.

**New formula** shows 2030 to 2034 as five columns side by side, so nobody needs the page's year slider. Its three entries are yellow. Projected student counts, when the page used them, are data cells labelled as this site's projection.

### Choices the workbook makes for itself

| Entry | What the workbook does |
|---|---|
| People per square mile | A small table on Sparse areas holds the cutoffs (under 36, under 55, under 100) and that year's weights. A formula picks the weight. 100 or more gives none. |
| Small schools (up to 10) | A table with one row per school. See below. |
| Old capital reserve draws, old bond payments | The rows are always there in years that use the rule. Blank counts as none, as on the page. |
| Excess spending in a year that pauses it | One line says the rule is paused. No rows pretend otherwise. |
| Student-loss floor (`hold_harmless`) | Rows appear only in a year whose file turns it on. No year the page can load does today. |
| FY2026 district with the State's own figures | See below. |

The cutoffs 36, 55, 100 and 100, 250 are typed inside `sparsityBand` and `smallSchoolTier` in `model/src/membership.ts`. They move to exported constants that both the engine and the workbook read. No engine result changes.

### Small schools

Step 4 takes up to 10 small schools, and each earns its own weight. The Sparse areas sheet has all 10 rows, filled or not, so a reader can add a school in Excel:

```
Do small schools count here?     yes      =IF(ISBLANK(B5),NA(),IF(B5<=B12,"yes","no"))

    School (yellow)   Average enrollment (yellow)   Weight   Extra students   Note
 1  Hill School                             80.50     0.21            16.91   estimate: State's October 1 counts...
 2  Lake School                            120.00     0.07             8.40
 3
 ...
10
    All small schools                                                25.31   =SUM(...)
```

(Made-up schools; the weights are the law's.)

- **"Do small schools count here?"** is one cell for the whole table: yes when people per square mile is at or below the law's ceiling (55 today). A blank there gives `#N/A` for every row and the total, even with no school listed, as on the page.
- **Each row's weight:** 0 when that answer is no, when the name is blank (or only spaces), or when the enrollment is blank. Otherwise the cutoffs pick it: under 100, under 250, else 0.
- **Rows keep their place.** A school in row 3 of the page is in row 3 of the sheet, even when row 2 is blank.
- A name with no enrollment does not stop the download. The page gives that school no weight and marks the box; the row's note says "needs an enrollment to count".
- A school ticked from the page's "Schools we found for this district" list is an ordinary yellow entry, with the page's own estimate note beside it (which school years the count covers, and to check it). Schools that were offered but not ticked are not in the workbook.

A trial of this table against `computeModel`, with 4,000 random mixes of schools, blanks and cutoffs over FY2025 to FY2028 and adjusted FY2026, matched every time.

### A loaded FY2026 district

For these districts the page uses the State's published amounts until the reader edits a count, then works out only the parts that count feeds (`membershipParts` in `state-parts.ts`). The workbook does the same, and keeps the checking out of the math:

```
What you entered                  Now       As loaded   Changed?
  K-5, newer year                 210.00      210.00    no
  Low-income students              95.00       90.00    yes
  Any student count changed?                            no

The math
  Low-income extra, the State's    92.70
  Low-income extra, worked out     97.85      =IF(ISBLANK(B6),NA(),B6*B12)
  Low-income extra, used here      97.85      =IF(D6="yes",B15,B14)
```

(Made-up numbers.) Each choice reads one or two yes/no cells, never a long test:

| Part | Switches to worked out when any of these changed |
|---|---|
| Student counts and the three grade amounts | the 8 grade boxes, State-placed students |
| Low-income extra | low-income students |
| English learner extra | English learners |
| Sparse areas extra | any student count, or people per square mile |
| Small school extra | people per square mile, or any name or enrollment in the 10 school rows |

- One cell, "Any small school changed?", covers the 20 school entries. As on the page, listing even one school sets aside the State's whole small-school amount and counts only the schools listed.
- "Changed?" treats blank and 0 as different, except for State-placed students, where the page treats them as the same.
- The worked-out sparse areas amount uses the student count *in use*, not always the typed one.
- In the adjusted FY2026 mode, low-income and English learner amounts are always worked out, so they have no State's row.
- A part the State left blank is always worked out. No district in today's data has one.
- `exportState()` does not carry the State's amounts or the as-loaded numbers today, so it gains them, read-only.

With these rules, a trial over all 122 districts that have State figures matched the site in 15,128 of 15,128 runs. It changed one entry at a time, including every school row, and tried several schools at once at different numbers of people per square mile.

### Blank entries

The page never turns a blank required box into 0. Excel does. So:

- Every row that reads a required yellow cell checks it with `ISBLANK`, **including a plain link that carries an entry to another sheet**: `=IF(ISBLANK(B4),NA(),B4*B8)`. Rows after that need no check; Excel passes `#N/A` along by itself.
- The yield for extra spending gives `#N/A` when blank, 0 or below, as the page gives no number.
- A blank statewide rate to assume means the year's base rate, as on the page.
- Old capital reserve draws, old bond payments and any small-school row may be blank.
- Entries a year or mode does not read (`boxApplies` in `wizard/boxes.ts`) are left off the sheet.

Each sheet says once: "#N/A means a yellow cell still needs a number."

### Rounding

Rows follow the engine's hints: `ROUND(…,3)`, `ROUND(…,4)`, `ROUND(…,0)`, `MAX(0,…)`, and round up to a whole dollar without being fooled by tiny decimal noise.

## How it is built

- One workbook description (sheets, rows, cells, formulas as data) built by pure code from the same `ModelComputed` and boxes the page used. A thin writer turns it into a file. Phase 2 adds descriptions, not another writer.
- `ModelTool.exportState()` gives the entries, estimates, district, year and result on both pages. It gains the State load (above).
- The button markup is its own, not `ResultsActions`, which a test keeps out of the shared page. Each panel's button has its own id.
- A computed node the description does not place is a build-time test failure, so an engine change cannot silently drop out of the workbook.
- `results_exported` gains the format `xlsx`, with `page` `funding_taxes` or `foundation_best_guess`, sent only when a file is really made. Still no numbers or text in the event.
- New dependency: `write-excel-file` (MIT) in `site`. For tests only: `fast-formula-parser` (MIT). It needs help to act like Excel, so the tests supply: MAX, MIN and COUNTA (missing), ROUNDUP (wrong on tiny decimal noise), SUM and AVERAGE (it skips `#N/A` cells; Excel passes the error on) and TRIM (wrong on a blank cell). It also cannot work out one cell while in the middle of another, so the tests go through cells in dependency order. Its rounding is JavaScript's, not Excel's, so only the check in real Excel (7 below) proves rounding; the reviewer found no real district near a half.

## How we know it is right

1. **As downloaded:** for every scenario that can be downloaded, every formula the site has a number for, calculated by the test engine, equals the site's node to 1 part in 10^9.
2. **After a change (the main test):** for each year and mode, change each yellow cell, one at a time, including across every cutoff (35.9, 36, 54.9, 55, 55.1, 99.9, 100 people; 99, 100, 249, 250 students). For small schools: every row, several at once, a gap between rows, a name with no enrollment, and an enrollment with no name. The workbook must equal `computeModel` run on the same boxes.
3. The same change test for a loaded FY2026 district, and for real districts, not only made-up ones.
4. Clearing a required yellow cell gives `#N/A` in the final number, never a number.
5. The file reads back with the right sheets, names, formulas and stored values.
6. In a real browser: both pages, both buttons, blank and finished forms, desktop and 390 px.
7. **The owner opens one file from each page in Excel** before merge, changes a yellow cell, and compares with the site.

## Constraints

- Public words at about a 5th-grade level (`AGENT.md`). No savings, ranking or "better/worse" words.
- No internal ids (`ud/…`, `town/…`) in any cell.
- No engine value, label or status changes. Existing baselines (`math-baseline.test.ts`, goldens) pass unedited.
- `/combiner/`, both report pages and every CSV stay the same in phase 1.
- Typed text (school names) is written as text, never as a formula.

## Left to the builder

Exact row order within a block, column widths, colours, number formats per unit, how the heading and button are laid out, and file and module names.

## My calls, for the owner to check

1. The button always shows and names what is missing, rather than staying hidden.
2. Both `/model/` buttons make one workbook; New formula is left out until it is filled in.
3. All five new-formula years show side by side.
4. The combiner is phase 2.
5. An empty required cell shows `#N/A`.
6. Nothing in the workbook is locked.
7. "Download CSV" stays on `/model/foundation/`, with no "finished" check. Download Excel is stricter, because the owner wants the form filled in first.
8. For FY2026 districts with the State's figures, the workbook matches the site exactly, using "As loaded" and "Changed?" columns, rather than a simpler version that could disagree with the site.
9. The Sparse areas sheet always shows all 10 small-school rows, so a reader can add a school in Excel.
