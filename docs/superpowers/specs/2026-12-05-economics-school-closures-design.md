# Economics: what happened to towns that closed their school (design)

Date: 2026-12-05. Size: project. Status: approved 2026-12-05.

## Intent

Vermont is under pressure to regionalize schools (Act 73 merger studies; Harwood, Hartford,
Paine Mountain, Cabot and Oxbow all weighing closures as of Nov 2026). Towns deciding whether to
close their school have budget numbers but little evidence about what a closure does to the town
itself.

Add a new **Economics** section to the site that shows, with numbers only, how Vermont towns that
closed their school changed afterwards — population, who lives there, income, business activity,
and education taxes — each set beside similar nearby towns that kept their schools.

**Audience:** residents, select boards and school boards deciding whether their town should close
its school. They should come away understanding the range of effects a closure might have on
their community, and how sure (or unsure) the numbers are.

## Goals

- An `/economics/` section with:
  - an overview page: what was studied, the closure towns, the comparison method, and what the
    numbers can and cannot say;
  - one page per closure town (3–5 towns; Plymouth is one of them, not the headline);
  - a "how we did this" page covering sources, comparison-town selection and caveats.
- For each closure town, show before-and-after series against 3–5 named comparison towns for:
  1. **Population** — decennial counts 2000/2010/2020, PEP yearly estimates.
  2. **Full-time population** — usual residents, and homes held for seasonal use.
  3. **Age mix** — under 5, 5–17, 18–34, 35–64, 65+ (exact bands are the builder's call, see
     below).
  4. **Income and income disparity** — median household income, poverty rate, Gini index.
  5. **Business activity** — business registrations started and ended per year (Secretary of
     State registry); employer establishment counts (ZIP Code Business Patterns).
  6. **Education taxes** — homestead and nonhomestead education rates, equalized and shown
     relative to the state; education spending per equalized pupil next to the rate.
- Every chart marks the closure (vote year and first year students left) and the policy breaks
  that affect the series (the town's Act 46 merger year; Act 127 from FY2026).
- Every number traces to a held, hashed source, like the rest of the site.

## Non-goals

- **Education outcomes** (test scores, graduation). Dropped by the user.
- **Qualitative material** — quotes, news accounts, the school as a community hub. Numbers only.
- A statewide regression or causal estimate of "the effect of closure". Pages describe what
  happened in specific towns against named comparisons.
- Forecasting what would happen to a particular town that is considering closure.
- Recent closures (2019 onward) as full case pages. They may be listed on the overview as "too
  recent to show change yet".

## Anti-goals (would make this a failure even if it works)

- Implying the closure *caused* a change the comparison towns also show.
- Hiding margins of error on small-town survey (ACS) figures, or presenting a swing inside the
  margin as a real change.
- Percentages on tiny counts (business registrations going 3 → 5 shown as "+67%").
- Raw tax rates compared across years as if the statewide base and appraisal level hadn't moved.
- Trimming a chart at a policy break so the story looks cleaner.
- Reading as advocacy for or against closing schools.

## Constraints

- **Site conventions.** Public text at a 5th-grade reading level with load-bearing terms glossed
  (AGENT.md; glossary in `site/src/lib/glossary.ts`). Astro 7 static site; `npm run build` runs
  validate → `build:data` → Astro build on Netlify. Netlify does **not** run Python.
- **Fetch rules.** Anything on `*.vermont.gov` is fetched with `npm run vt:fetch -- <url> --out
  <dir>` (AGENT.md). Federal files go into hashed `intake/` the way
  `tools/src/cli/census-import.ts` does it.
- **Census API key.** The Census data API needs `CENSUS_API_KEY` (env only, never committed);
  none is set in this workspace. Census bulk files on www2.census.gov (decennial summary files,
  ACS summary files, PEP CSVs, ZBP CSVs) need no key and are preferred where they carry the
  table.
- **Secretary of State registry.** The bulk download is free but needs a filing-portal account,
  which the user must create; the agent does not create accounts.
- **Small numbers.** Plymouth has ~640 residents. ACS 5-yr figures at this scale carry large
  margins (Plymouth ACS 528 vs 2020 census 641).
- **Data already on file.** `warehouse/census/vt-town-land-and-population.yaml` (land area;
  2020 decennial, ACS 2019–23 and PEP 2025 population only). `warehouse/tax-rates/` FY2020–FY2027.
  Everything else is new.

## Approaches

- **A. Everything in the existing TypeScript pipeline.** Importers, analysis and site data all in
  `tools/`. Fully consistent provenance; but comparison-town selection and before/after
  arithmetic hand-written in TS, and none of the user's data-science skills apply.
- **B. Python analysis outside the pipeline.** Scripts fetch, analyse and emit finished tables
  and PNG charts. Fastest; but bypasses hashed intake and provenance, charts become images
  rather than data, corrections are manual.
- **C. Hybrid (chosen by the user).** Sources enter through the TypeScript importers and fetch
  rules (hashed intake → warehouse). Analysis is Python in `analysis/economics/`, using the
  jamesjnadeau/data-science-skills toolkit (polars, statistical-analysis, scientific-
  visualization guidance), and writes `derived/economics/` YAML with a provenance record, as
  `derived/school-municipality/` already does. `build:data` turns derived files into site JSON;
  Astro components draw the charts. Netlify never runs Python because derived outputs are
  committed.

## The design

### Data flow

```
source (Census / Tax Dept / SoS / ZBP)
  └─ TS importer  ->  intake/<source>/<vintage>/  (raw file + sha256)
       └─ warehouse/<source>/*.yaml   (per town, per year, as published)
            └─ analysis/economics/ (Python, run by hand)
                 └─ derived/economics/*.yaml + provenance.yaml (input pins, run id, output hash)
                      └─ build:data -> site/src/generated/economics.json
                           └─ site/src/pages/economics/**
```

### Case towns

- **Plymouth** (Windsor County): board vote 2009, students out from Sept 2010; joined Windsor
  Central UUSD by April 2017 vote. Town-alone "after" window roughly FY2011–FY2017.
- **2–4 more**, chosen by the builder from AOE records, town plans and State Board items.
  Criteria: the town's only school (or its only elementary school) closed between about 2005 and
  2015; closure dates confirmable from a primary document; town small enough to be comparable to
  the towns now facing the decision. Record vote year and first year students left separately.
- Recent closures (Roxbury 2024 and others since 2019; AOE counts ~20) listed on the overview
  only.

### Comparison towns

- 3–5 real, named towns per case, that kept a school throughout the window.
- Matched on pre-closure (2000 census) population size, age mix and median income; prefer same
  county or neighbouring counties. Matching method and distance measure are the builder's call,
  but the selection must be reproducible by script and explained on the method page.
- Named towns rather than a synthetic-control blend: explainable to a school board, stable at a
  few hundred residents.

### Measures and sources

| Measure | Source | Notes |
|---|---|---|
| Population, age bands | Decennial 2000 SF1, 2010 SF1, 2020 DHC (county subdivision) | exact counts; the anchor series |
| Yearly population | PEP sub-county estimates | modelled; label as estimates |
| Seasonal homes | 2000/2010/2020 decennial vacancy tables; ACS B25004 | "full-time vs seasonal" |
| Median household income, poverty, Gini | 2000 SF3 (1999 income); ACS 5-yr from 2005–09 (B19013, B17001, B19083) | ACS shown with margin of error; non-overlapping 5-yr periods only for change claims |
| Business starts/ends | SoS business registry bulk download | count by year of formation / termination, by principal-office town; flag agent/out-of-town addresses |
| Employer establishments | Census ZIP Code Business Patterns (1994–) | ZIP→town crosswalk needed; net counts only |
| Education tax rates, CLA, grand list | Tax Dept annual reports (older years), `warehouse/tax-rates/` (FY2020+) | `vt:fetch`; compare equalized rates relative to state |
| Spending per equalized pupil | Tax Dept / AOE historical reports | tuition-paying towns still spend; shown beside rate |

### Presentation rules

- Line charts per measure: closure town in an emphasis colour, comparison towns in a muted
  colour, state or comparison median as a reference line. Vertical markers for closure vote,
  first year without a school, Act 46 merger, Act 127.
- Survey figures drawn with their margin of error; a change is only described in words when the
  margins don't overlap.
- Business series as yearly counts, never percentages.
- Each chart has a one-line plain-language reading ("Plymouth lost about the same share of
  school-age children as the towns that kept their schools") and a source line using the existing
  `SourceLine` component.
- Every page carries a short "what this can't tell you" box: correlation not cause; small towns
  give noisy numbers; each town is one case.

### Navigation

Add "Economics" to the site header and footer navigation, linking `/economics/`.

## Decided by the user

- **Launch gate: at least 3 closure towns.** The section does not go live with Plymouth alone, and
  no page or nav link ships until three case towns are complete. Plymouth is presented as one case
  among equals, not the lead example. Work can merge behind an unlinked/unbuilt route, but nothing
  public until the gate is met.
- **Town list checkpoint.** Before any case or comparison pages are built, the agent brings the
  user the proposed closure towns and each one's comparison towns, with the primary document
  behind every closure date and the matching numbers behind every comparison pick. The user
  approves or edits the list; only then are pages built.
- **Secretary of State registry access.** The user has a filing-portal account. The agent signs in
  only through the browser vault's saved login, never with credentials typed into chat or code;
  the bulk file is hashed into intake like any other source. If the download is unavailable, the
  business-starts chart is labelled "not yet obtained" and ZIP Code Business Patterns still
  ships.

- Hybrid approach C.
- Audience: people deciding whether their town should close its school.
- Measures: population and full-time population, age mix, income disparity, business starts and
  closures, education tax changes. Education outcomes dropped. Numbers only.
- Every closure town compared against towns that kept their schools.

## Calls made by the agent (open to correction)

- Named comparison towns rather than a synthetic blend.
- Closures from ~2005–2015 as cases; recent ones listed only.
- Decennial counts as the anchor; ACS only with visible margins.
- Policy breaks marked, not trimmed.
- Python outputs committed so Netlify needs no Python.

## Settled after builder review (agent's calls)

- **Pre-FY2020 tax and spending.** First plan step is a reachability check: which Tax Department
  annual reports and AOE per-pupil reports for ~FY2005–FY2019 can be fetched with `vt:fetch`,
  and in what format. The existing `tax-rates` parser targets FY2020+ spreadsheets; older years
  get their own parser. Any year not published is a labelled gap, never filled.
- **"Equalized, relative to the state".** Town equalized homestead rate (billed rate × CLA)
  divided by that year's statewide base (pre-Act 127 base rate / property yield; post-FY2026
  equivalent). Formula stated on the method page. The comparison-town median is also drawn.
- **Merger markers.** Each merger gets two markers, like the closure: the vote, and the first
  fiscal year the union's rate applied, both from documents. The town-alone window ends at the
  second.
- **"Kept a school".** An elementary school stood in the town every year of the window; checked
  with `derived/school-municipality` for recent years and primary sources for earlier ones.
- **Case discovery is research, not a query.** AOE's `closedOrganizations` snapshot
  (`registry/raw/2026-11-01/`) holds only 55 records and lacks Plymouth, so candidate closures
  come from town plans, State Board items and AOE reports, each with a cited document.
- **Validation.** `tools/src/cli/validate.ts` applies the `derived-municipality` schema to every
  YAML under `derived/`; route schemas by directory and add `schemas/economics-*.schema.json`
  plus warehouse schemas for each new importer.
- **Python.** uv with a lockfile in `analysis/economics/`. Provenance follows
  `derived/school-municipality/provenance.yaml` (sha256 input pins, `run_by: uv run …`,
  `output_sha256`). CI checks hashes; it never runs Python. The data-science-skills toolkit is
  guidance, not a dependency.
- **Charts.** One generic hand-drawn SVG component (`EconSeries.astro`) in the style of
  `RateHistory.astro`: emphasised town, muted comparisons, comparison median as the reference
  line, margin-of-error bars, vertical event markers. No chart library.
- **Plain-language readings.** Generated in Python from fixed sentence templates, gated on the
  margin-overlap rule, stored in the derived YAML, so wording can't drift into advocacy.
- **ZIP→town.** Census ZCTA-to-county-subdivision relationship file (hashed into intake);
  business-pattern counts shown only for ZIPs mostly inside one town.
- **Department of Labor.** Town-level covered employment added only if it is published at town
  level.
- **Navigation label.** "Economics", as the user named it, with a plain subtitle on the overview
  page ("What happened to towns that closed their school").

## Added after approval (user decision, 2026-12-05)

- **Granville and Hancock are one case.** They closed one shared school as a single event, and each
  town alone has under 400 residents. The case is analysed as one combined area (about 660
  residents in 2020), recorded in the registry as `town: town/granville`, `joined_with:
  [town/hancock]`, `label: Granville-Hancock`.
- **How a combined case is computed (agent's calls).**
  - Counts (population, age bands, housing units, seasonal homes, people in poverty, business
    registrations, establishments) are summed across the towns.
  - Shares and rates (under-18 share, poverty rate, seasonal share) are recomputed from the sums.
  - ACS margins of error on a sum are the square root of the sum of the squared margins.
  - Median household income and the Gini index cannot be summed. Their combined values are derived
    from the summed income brackets (ACS B19001, 2000 SF3 P052) with the median found by linear
    interpolation inside the bracket. If a vintage can't support that, the page shows each town's
    own median and says why.
  - Education tax rates are shown as the average of the two towns' equalized rates weighted by
    equalized grand list, with each town's own line shown as well.
  - Matching uses the combined 2000 features and excludes both towns from the pool.
- **Cases for the launch gate.** A case is one closure event. With Granville-Hancock merged, the
  proposed list is Plymouth, Morgan, Granville-Hancock and Guildhall, so three cases are already
  proposed. Guildhall has only about two town-alone years and may be dropped.
  *Update 2026-12-05 (user):* Guildhall is dropped (`status: rejected`); Plymouth, Morgan and
  Granville-Hancock are approved. Exactly three cases pass the gate; a rejected case never counts.
- **Tax Department over AOE for tax rates (user decision).** Where the Tax Department and AOE
  publish different equalized or effective rates for the same town and year (Plymouth FY2013:
  1.0874 Tax Dept vs 1.1786 AOE), use the Tax Department's. Homestead rate, nonresidential rate,
  CLA and grand list come from Tax Department reports only. AOE workbooks are used only for
  spending per equalized pupil, which the Tax Department does not publish. A year with no
  Tax Department figure is a labelled gap, not an AOE substitute.
- **AOE closure dates before 2020 are defaults** and are never used as evidence (user
  correction).

## Amendment (user decision, 2026-12-05): two towns removed from the comparisons

After seeing the charts the user said: "remove ludlow and bethal from these, it skews the charts too much."
Ludlow is removed from Plymouth's comparison towns and Bethel from Granville-Hancock's. Neither is replaced, so
Plymouth and Granville-Hancock have four comparison towns each (the 3-5 range above still holds) and Morgan has five.
It is a second kind of user decision, `user_removal`, recorded in `town-decisions.yaml`; the generated files list the
removed towns under `removed`. What it does to the result: a smaller comparison group is noisier (the median of four is
the mean of the middle two), and because it was chosen after the charts were seen it is a researcher's choice, not part of
the fixed matching recipe. The method page says both, in plain words, and still does not call any change an effect. The
scanned tax-year reads for Ludlow and Bethel stay in the warehouse: they are statewide data.

## Left to the builder

- Exact age bands, matching method and comparison-town count within 3–5.
- Python project setup in `analysis/economics/` (uv + pinned lockfile recommended) and how
  provenance pins inputs (follow `derived/school-municipality/provenance.yaml`).
- Schema files for new warehouse and derived records in `schemas/`, and validate rules.
- ZIP→town crosswalk method.
- Chart component design within the existing site style.
- Whether the Department of Labor publishes town-level covered employment; add it if so.
