# Site feedback round: Essex / Essex Junction fixes (design, short)

Source: a reader's written review of vermont-school-budgets.org (12/20/2026), from the owner's father-in-law, a resident of Essex who plans to share the site with his state senator. Status: draft for owner approval.

## Intent and why

A first-time, friendly, careful reader found four things that made the site feel wrong or cold for his own town. He will pass the site to a legislator, so the first-impression problems matter. Everything else in the review was praise or questions the owner will answer off-site (decided: those Q&A items do **not** go on the site).

## Goals

1. **People figure on town pages is correct for Essex and Essex Junction** and does not read as "not published" for a place where people live.
2. **Hero copy:** remove "You do not need to know anything first." from `site/src/pages/index.astro` (it can read as an insult).
3. **Every explanation ends with an "Up next" card**, like the journey pages already have (`site/src/components/JourneyNext.astro`). The last explanation points to "Find your town".
4. **Small and sparse page** does not file Essex Junction City schools under "Essex Town" (to be confirmed first, see Builder).

## Non-goals / anti-goals

- No site text answering "why didn't you catch the miscount at the AOE" or "why not build this at the AOE". No new maintainer/refresh-policy page. (Owner decision.)
- Do not change any tax or budget math. The people figure feeds only display, comparisons and the share cards on town/district/union/grouping pages, plus the combiner's density step, which already has both a 2020 and a 2025 value.
- Do not hide a real data gap: where a town truly has no figure, say why, in plain words.
- Public text at a 5th-grade reading level (AGENT.md), with glosses on first use of load-bearing terms.

## Findings (counted from `origin/main`, 2026-12-22)

- Census 2020 decennial for `town/essex-town` is 22,094 (whole old town, village included); `town/essex-junction` has `decennial_2020: null` (it was not a separate subdivision in 2020). The review quotes 20,094; the file says 22,094. Both come from `warehouse/census/vt-town-land-and-population.yaml`.
- The same file has the Census July 1, 2025 estimate: Essex town 11,346, Essex Junction city 10,921.
- `warehouse/census/pep-town-yearly.yaml` already notes that Essex Junction is its own subdivision only from vintage 2025 (2020 onward); earlier years of Essex town include it.
- Town pages read `population_2020` only (`site/src/lib/journey.ts`, `peopleOf`), labeled "People (2020 Census)" on town, district, union and grouping pages. `population_2025` is loaded (`tools/src/combiner-data.ts`) but unused there.
- The "Census share of ..." cards show only the student donut when a people figure is missing, so the Essex Junction page shows "42% of the students" under a Census title.
- The live page `/my/2026/town/essex-junction/` shows "not published" (checked 2026-12-22).

- **Small-and-sparse cause confirmed (after approval, see plan):** `derived/school-municipality/` was geocoded against Census vintage `Census2020_Census2020`, which has no Essex Junction. All 8 schools in the two Essex towns resolve to `town/essex-town`. Fix is a re-run with a vintage that has the city.

## Approaches considered

- **A. Switch to the 2025 estimate everywhere.** Simple; fixes both towns; matches the date the density rule names. Loses the 2020 count entirely.
- **B. Keep 2020, add a note.** Essex Junction stays blank. Rejected: does not fix the complaint.
- **C. 2025 estimate as the main number, 2020 as a small second line, with a note where a town was split.** **Chosen by the owner.** Most honest; adds a second figure.

## Design (as decided)

- **Main "People" figure** on every town page becomes the Census July 2025 estimate, labeled "People (Census estimate, July 2025)". The "avg per town" comparisons, the percentile dot chart and the share cards use the same series, so every town is compared in the same year.
- **Second line** under the figure: the 2020 Census count, in smaller text, where one exists. For a town where the 2020 count is not comparable (the old whole-town count), a one-sentence note explains why. Essex Town and Essex Junction get the note, which says that Essex Junction became its own city in 2022 and that the 2020 count for Essex Town included it.
- **Where there is no figure at all**, replace "people are not published for this town" with a plain reason ("The Census did not count this place as its own town in 2020."), never a bare "not published".
- District, union and grouping pages: combined people totals use the 2025 estimate, with the same label change and the 2020 total as a second line only if every member town has one.
- Hero sentence deleted. Explanations get the Up next card, in the order of the explanations index.

## Constraints

- Work on a branch from `origin/main`; commit locally; do not push until the owner says so; before pushing to an existing PR run `gh pr view N --json state`.
- Pages are statically built; `npm run build:data` regenerates `site/src/generated`. Existing tests that pin the 2020 label or people values will need re-pinning (list them in the plan).
- Checks to run before "done": `cd site && npm run build && npm run check`, root `npm run typecheck`, `npx vitest run`.

## Left to the builder

- Confirm whether the small-and-sparse page really files Essex Junction schools under "Essex Town" (the data source is the AOE sparsity table via `tools/src/small-sparse/build.ts`; `state_municipality` is the likely field). If it does, show the school's actual municipality; if the AOE table itself says "Essex Town", note that on the page rather than overriding the State's data.
- Which other towns have a 2020 count that is not comparable (splits or mergers) and need the note; compute from the data, do not hand-list.
- Exact wording at 5th-grade level, and whether the combiner's own density box wording needs changing (it already shows both years).
- Whether the Up next hint copy per explanation is hand-written or derived from each next explanation's summary.

## Open questions

- None blocking. Owner to confirm: the review's "20,094" versus the file's 22,094.
