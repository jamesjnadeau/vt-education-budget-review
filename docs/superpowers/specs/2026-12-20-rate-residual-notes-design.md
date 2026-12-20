# Rate residual notes: say why the State's rate differs only where this site's math really differs

**Status:** draft, not yet approved. Docs only; no code changes.
**Base:** `origin/main` at `7464d50` (#177 merged). **Related:** #175 (open; engine rounding D2/D3/§5b), #172 (merged; combiner "rate today" and `publishedRateNote`).
**Closes when built:** the `OWNER:` row "the site tells readers that the State's rate for four districts is higher…" in `docs/follow-ups.md` (section "From the audit's sources and docs fixes").

## Intent

The FY2026 `/my/` town and district pages carry a short note when "this site's math" does not reproduce the State's rate. The list behind it (`site/src/lib/rate-residuals.ts`, `RATE_RESIDUALS`, 11 keys) was built from a district-level comparison that #171's audit showed was a join error (TAX-4). Six of the 11 entries are wrong, and they put a wrong note on 27 town pages and 4 district pages. This spec fixes the notes and makes them hard to get wrong again.

## Facts the design rests on

All on `7464d50` after `npm ci && npm run build:data`. "Audit chain" = `docs/law-and-aoe-audit/scripts/tax/detail.py`, re-run here: output byte-identical to the committed `detail.out`. "Engine" = the site's own math, run as `combiner-published-rate.test.ts` runs it (every grouping and SU pool, boxes as the page fills them, `runCombiner`), compared with `homestead_rate` in `warehouse/tax-rates/fy2026.yaml`. The engine counts beyond what that test pins (the 78, the 59 list) come from a throwaway probe of the same loop. It was not committed.

1. **Where the notes show** (`site/src/pages/my/[year]/…`, only when `year === RESIDUAL_YEAR` = 2026):
   - town page: `residualFor(page.districtSlug) ?? residualFor('town/' + slug)`. `districtSlug` is the town's `operated_by`, so a union key puts its note on every town that union operates.
   - district page: `residualFor('ud/' + slug)`.
   - Built FY2026 journey (probe, same expressions): **38 of 259 town pages** and **5 of 53 district pages** show a note. Bellows Falls and Mt. Anthony have no district page.
2. **History.** `50197fd` (2026-11-25, "flag rates the engine does not reproduce") copied the 11 rows of the old "What the FY2026 table showed" table in `docs/act-127-transition.md`. `6826e16` reworded them to "lower/higher than what this site's math gets". `4a6cc0d` added `RESIDUAL_YEAR`. #177 rewrote the doc's table at town level and left the site list alone.
3. **Audit chain, FY2026, town level** (`detail.out`): 253 towns can be computed and 213 match to 4 places. The 40 that miss are Buels Gore 1, Norwich 1, Hartford 1, Canaan 1, Mountain Views 7, modified unions 10 and ±0.0001 rounding 19.
4. **Engine, FY2026:**
   - 201 of 260 towns get a rate today. The other 59 are towns billed by more than one district (all 10 modified-union towns and 17 of the 19 rounding towns among them), Norwich (Dresden also bills it), and the unorganized towns with no AOE spending.
   - Of the 201, **10 differ from the Tax table by more than 0.0005**: Buels Gore +0.5977; Killington +0.1258, Plymouth +0.1184, Woodstock +0.1019, Pomfret +0.0630, Reading +0.0592, Barnard +0.0587, Bridgewater +0.0539 (Mountain Views); Canaan +0.0245; Hartford +0.0089. These are the same 10 that `combiner-published-rate.test.ts` pins (it reads AOE's copy of the rate; at 0.0005 both sources give the same 10).
   - 78 differ by 0.0001–0.0002 (rounding: −0.0002 ×2, −0.0001 ×42, +0.0001 ×33, +0.0002 ×1). 113 are exact.
5. **AOE's copy vs the Tax table.** `combiner.json`'s `published_homestead_rate` (AOE's EdSpend copy) differs from the Tax table in 15 towns, all by 0.0001. `/my/` shows the Tax table.
6. **#175 (D2 CLA÷SA to 4 places, D3 threshold to whole dollars, §5b equalized rate to 4 places)** moves engine rates by a few ten-thousandths. Its spec says #172's `combiner-published-rate` pin does not move. So the 10 above stay, and most of the 78 rounding gaps should close. Its own allow-list (Hartford, Canaan, Buels Gore, Burlington, South Burlington, Ferdinand, Somerset) is a third hand-kept list of causes.

## Problem: each entry, classified

| Key (pages it reaches) | Wording today | Evidence | Class |
|---|---|---|---|
| `town/buels-gore` (1) | "Buels Gore is an unorganized gore, and State law sets its school rate at one, so this site's math does not apply." | Audit 1.8362 vs 1.0000; engine +0.5977. 16 V.S.A. § 4031(a) sets its spending adjustment at one (`model/statute/2026-12-20/16-vsa-4031.txt`; TAX-13) | **REAL**. Wording close; § 4031 sets the *spending adjustment*, not "its school rate" |
| `town/norwich` (1) | "…is lower than what this site's math gets, which may be from a bond or other cost not counted here." | Audit: published = chain with no excess (TAX-3). Engine: **no rate today** (Dresden also bills Norwich) | **REAL in the audit**; the site's own math shows no Norwich rate |
| `town/hartford` (1) | same as Norwich | Audit −0.0128; engine +0.0089; published = chain with no excess (TAX-3) | **REAL** (likely exclusion) |
| `town/canaan` (1) | "…lower than what this site's math gets, and the reason is not known yet." | Audit −0.0300; engine +0.0245; fits an exclusion of about $258 per pupil (TAX-3) | **REAL**; reason now likely known (stale) |
| `ud/mountain-views` (7 towns + district page) | "…lower…, and the State's list of rate changes explains only a small part of the gap." | Audit −0.0799 ×7; engine +0.054 to +0.126; fits an exclusion of about $687 per pupil; Act 84 decrease 0.01 already applied | **REAL**; reason partly stale (likely exclusion) |
| `ud/west-river-valley-union-education-district-b-72` (5 + district page) | "…lower…, and the district is newer than the State's list of rate changes." | 1.7207 is **Windham's** blended rate (TAX-4). The 5 towns do miss in the audit (−0.0014 Windham; −0.0091 to −0.0146 the other 4), but because West River is a modified union charged one rate (TAX-5, TAX-3). Engine: no rate today for any of the 5 | **JOIN-ERROR** (wrong reason) |
| `ud/north-country-union-high` (11 + district page) | "…lower…, and the district is not on the State's list of rate changes under this name." | 1.4251 is **Brighton's** (TAX-4). Of the 11 towns, 6 are ±0.0001 and 5 match. Engine: no rate today for any | **JOIN-ERROR** |
| `ud/mountain-view-union-elementary-94` (3 + district page) | "The State's published rate for Mountain View #94 (Orleans Southwest) is higher than what this site's math gets, and the State may count this district in a different way." | 1.8195 is **Stannard's** (TAX-4). Hardwick ±0.0001; Greensboro, Woodbury match | **JOIN-ERROR** |
| `ud/bellows-falls-union-high-27` (Rockingham) | "…Bellows Falls is higher… count this district in a different way." | 1.4886 is **Rockingham's**; audit ±0.0001 | **JOIN-ERROR** |
| `ud/mount-anthony-union-high-14` (North Bennington) | "…Mt. Anthony is higher…" | 1.3044 is **North Bennington's and Shaftsbury's**; North Bennington matches, Shaftsbury ±0.0001 | **JOIN-ERROR** |
| `ud/lamoille-north-modified-b-058` (6 + district page) | "…Lamoille North is higher…" | 1.5241 is **Cambridge's** (±0.0001). Belvidere, Eden, Hyde Park, Johnson, Waterville miss in the audit (+0.0100 to −0.0118, both directions) because it is a modified union (TAX-5). Engine: no rate today | **JOIN-ERROR** (wrong reason and wrong direction for 3) |

Totals: 5 REAL keys (11 town pages, 1 district page) and 6 JOIN-ERROR keys (27 town pages, 4 district pages). **28 of the 38 town pages with a note say "this site's math gets" a rate for a town where the site's math gives no rate at all.**

**Real town-level residuals the site does not explain today:** none beyond rounding. Every non-rounding town in the audit's 40 has *some* note, but the 10 modified-union towns get a wrong one. The six unorganized towns with no AOE spending row (and Ferdinand, Somerset) are published at 1.0000 under § 4031, but the site's math computes nothing for them, so there is no gap to explain.

## Goals

1. No page says "this site's math gets" something the site's math does not compute.
2. A note shows only for a town whose engine rate differs from the Tax table rate on that page by more than rounding, and says which is lower from the data, not by hand.
3. One story: `/my/` and `/combiner/` flag the same towns for the same reason.
4. When a fix lands (#175's rounding, a § 4031 rule, bond amounts on file, an MUSD rule), its notes go away without anyone editing a list. A test fails if a hand-kept cause no longer has a gap.

**Non-goals:** changing any rate or the engine; notes for years other than the combiner's year (FY2026); getting bond amounts from AOE; rewriting `docs/act-127-transition.md` (#177 did that).
**Anti-goals:** a note that guesses a direction or a cause no source supports; a note on a town within rounding; a hand list keyed by district.

## Approaches

- **A. Hand-correct the map.** Rekey it by town, drop the 6 join-error keys, update Canaan and Mountain Views. *Cheap (one file, one test).* But it is still a hand list of directions and towns. It drifts the next time the engine or data moves (#175 is in flight), and it is a second copy of what the combiner already works out.
- **B. Derive the notes at build time (recommended).** The `/my/` build runs the same engine pass the combiner uses for "rate today" and compares it with the Tax table rate the page shows, using the combiner's tolerance (`PUBLISHED_RATE_GAP` = 0.0005). Only the **causes** are kept by hand: a small table keyed by town, each cause with its audit finding. Direction and numbers come from the data. *Follows #175 and later fixes by itself, and matches the combiner by construction.* Costs a little build time (one pass over about 70 pools) and ties `/my/` notes to the combiner's engine path.
- **C. Remove the notes entirely.** Simplest, never wrong. But the 10 towns where the site's math really differs (and `/combiner/` already says so, with both numbers) would lose the reason on `/my/`.

**Recommendation: B**, with an optional **stopgap first** (Q2): delete the 6 join-error keys and fix Canaan's reason now, a small PR. That stops the wrong text on 27 town pages and 4 district pages while B is built.

## The design (B)

- **Derive.** A pure function, e.g. `townRatesToday(data, params)` in `site/src/scripts/`, returns town → engine billed rate. It is the loop `combiner-published-rate.test.ts` runs today, moved into code so the test and the pages share it. A second function, `rateResiduals(year)`, keeps the towns where `|engine − Tax table| > PUBLISHED_RATE_GAP` and returns `{ town, published, ours, cause }`. The year is `combiner.json`'s `fiscal_year`, which replaces the `RESIDUAL_YEAR` constant.
- **Causes, kept by hand** (`RESIDUAL_CAUSES`, keyed `town/<slug>`; each entry has `kind` and `finding`):
  - `exclusion`: Hartford, Canaan, and the 7 Mountain Views towns (TAX-3);
  - `gore`: Buels Gore (TAX-13);
  - `modified_union`: no entry today. The engine computes no rate today for those towns. Keep the wording ready for when it does (without an MUSD rule).
- **Where it shows.** Town level only: the State publishes rates by town (`warehouse/tax-rates/fy2026.yaml`), and the gap is per town. The district page drops its district-keyed note. If any member town has a note, it shows one pointer line instead (Q5).
- **Unknown cause.** A derived gap with no cause fails a test (Q7). No public note ships without a reason a person has read.

### Wording (5th grade; draft for the owner)

Every note starts with the numbers, said the way `publishedRateNote` says them, and "lower" or "higher" is chosen from the data:

> The State's rate for {Town} is {$published}. This site's math gets {$ours}, which is {higher|lower}.

Then one cause sentence:

- **Bond or other cost left out** (`exclusion`): "The State may leave some costs, like paying back a loan for a school building, out of the extra charge for high spending. We don't have those amounts yet, so this site's math still counts them."
- **Modified union** (`modified_union`): "{Town} is in {District}, a modified union school district. The State charges one rate to all the towns in it. This site's math works out each town on its own."
- **Buels Gore** (`gore`): "Buels Gore is an unorganized gore, a place with no town government. State law (16 V.S.A. § 4031) sets one part of its school tax math, the spending adjustment, at one. This site's math does not have that rule yet."
- **Within rounding** (gap ≤ 0.0005): no note.
- **District page pointer:** "The State's rate for {n} town(s) in this district is not what this site's math gets. Each town's page says why." (singular: "1 town … its page").

`ResidualNote.astro` keeps "The State's published rate is shown. Read how we checked." and its link to `docs/act-127-transition.md`.

### One story with `/combiner/`

`publishedRateNote` (`site/src/scripts/combiner-view.ts:670`) flags the same 10 towns today. B makes the two share `PUBLISHED_RATE_GAP` and the cause table. Then the combiner row adds the same cause sentence after its own two (Q8). Both compare with the Tax table, which means the combiner switches from AOE's copy (Q9); at 0.0005 this changes no flagged town (fact 5).

### Interaction with #175

- Either merge order works. B derives at build time, so #175's rounding flows into the notes on its own.
- At 0.0005 the flagged set should stay the same 10 (fact 6). The real-data pin below fails loudly if it does not, and whichever PR merges second re-pins it with the new list.
- Do not lower the tolerance to 0.0001 after #175: Burlington and South Burlington stay 0.0001 off under #175 (its allow-list) and would get a note for rounding.
- Later (follow-up, not here): #175's test allow-list could read `RESIDUAL_CAUSES` so there is one hand list.

## Tests (write first, see them fail)

1. **Wording** (unit, fixture data): each cause kind gives the exact sentences above. Direction follows the sign. Includes the singular district pointer, no semicolons, and curly apostrophes to match the engine text (pin the exact strings).
2. **Real data** (skips without `site/src/generated`): `rateResiduals(2026)` gives exactly Barnard, Bridgewater, Buels Gore, Canaan, Hartford, Killington, Plymouth, Pomfret, Reading, Woodstock. `combiner-published-rate.test.ts` reuses `townRatesToday` and keeps its 201 / 10 pins.
3. **Causes match gaps:** every derived town has a cause, and every cause has a derived town (a stale cause fails).
4. **No join-error notes:** Rockingham, Stannard, Cambridge, North Bennington, Brighton, Windham and Hardwick get no note in FY2026. No district page shows a district-keyed note.
5. **Registry:** every cause key exists in `registry/entities/town.json` (kept from today's test).
6. Retire the old pins in `rate-residuals.test.ts` (11 keys, "lower|higher than what this site's math gets", `residualFor('town/norwich')`), test by test, each replaced by one of the above.

## Risks

- **Coupling:** a combiner engine change now moves `/my/` notes. Tests 2 and 3 make that visible in the PR that causes it.
- **Notes vanish where the audit still sees a gap** (Norwich, the 10 modified-union towns): honest under goal 1, but the reason then lives only in `docs/act-127-transition.md` (Q4).
- **A new public number** ("This site's math gets $X") on `/my/`: it is engine output from hashed sources, already shown on `/combiner/`. It is not a verdict or a score.
- **Build time:** one extra engine pass per build. Expected in milliseconds (the real-data test that runs it takes under a second); measure in the plan.
- **Causes are readings:** `exclusion` is an INFERENCE (amounts not on file), so the note says "may". Only a person confirms a cause.

## Open questions for the owner (each with a recommended answer)

- **Q1. Approach?** *Recommend B* (derive; hand-keep causes only).
- **Q2. Stopgap now?** Remove the 6 join-error keys and change Canaan's reason to the exclusion wording, in a small PR before B. *Recommend yes:* the wrong text is live on 27 town and 4 district pages.
- **Q3. Show both numbers on `/my/`,** as the combiner does? *Recommend yes:* the reader can see the size of the gap, and it matches `/combiner/`.
- **Q4. Norwich:** the audit sees a gap, but the site's math gives no Norwich rate. Keep a hand note? *Recommend no note.* Keep it in `docs/act-127-transition.md`.
- **Q5. District page:** a pointer line to the town notes, or nothing? *Recommend the pointer line* (Mountain Views readers often land on the district page).
- **Q6. Tolerance:** keep 0.0005, one constant shared with the combiner, also after #175? *Recommend yes.*
- **Q7. A gap with no cause:** fail a test, or show "We don't know why yet"? *Recommend fail the test.* A person adds the cause before it ships.
- **Q8. Add the cause sentence to the combiner's note too?** *Recommend yes* (one story).
- **Q9. Compare both pages with the Tax table** (switch the combiner from AOE's copy)? *Recommend yes.* No flagged town changes at 0.0005; the switch can wait for B's PR.
- **Q10. Wording:** approve the three cause sentences and the pointer line as drafted? *Recommend yes,* with any edits made before the plan pins them.
- **Q11. Years:** notes only for the combiner's year (FY2026 now), following `combiner.json` when it moves? *Recommend yes.*

## Not checked

- The built `/my/` HTML was not rendered. Page counts come from running the pages' own expressions over `journeyFor(2026)`.
- The engine figures beyond the existing pins (78 rounding gaps; the 59 towns with no rate today) come from a throwaway probe, not a committed script.
- #175's effect was read from its spec, not run.
- The draft wording has not had a reading-level check by a person.
