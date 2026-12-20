# COMBINER-DATA audit: merger combiner, data joins, public claims

Repo read: the repo (read-only). Scripts and raw outputs are in docs/law-and-aoe-audit/scripts/combiner-data/: `joins.py` (+`joins.out`), `taxjoin.py`/`taxjoin2.py` (+`.out`), `adm_vs_weighting.py` (+`.out`), `ltwadm-steps.txt` (pdftotext of AOE's calculation-steps guide), `act170.txt` (pdftotext of Act 170).

Combiner tests: `npx vitest run model/src/combine` -> 5 files, 163 tests, all pass. Those tests have no case for the Act 84 Sec. 3(g) merger rule (see COMBDATA-1).

## Scope

| Step | Statute | Engine | AOE source |
|---|---|---|---|
| Pooled membership (sum bands per year, then 2-yr average) | 16 V.S.A. § 4001(7); § 4010(d)(1) | `model/src/membership.ts` `combineMembership` (~l.705-800); `combine.ts` l.~245-330 | warehouse/aoe-adm*, aoe-weighting |
| Pooled density | § 4010(b)(2), (d)(4)-(5) "land area" | `site/src/scripts/combiner-view.ts` `stateDensity` l.771-808 -> `combine.ts` `pooled_persons_per_square_mile` | warehouse/aoe-sparsity/sbe-2025.yaml + Census water |
| Small-school eligibility after merger (<=55) | § 4010(d)(5) | `combine.ts` `smallSchoolWeightMayApply`; `membership.ts` l.498-535 | AOE guide (steps pdf) |
| Pooled spending and per pupil | § 4010(f) | `combine.ts` l.~335-365 | warehouse/aoe-edspend |
| Hold harmless on pool | § 4010(e), suspended FY2025-29 by Act 127 Sec. 8(b) | `combine.ts` l.~290-300 (`holdHarmless`) | n/a |
| Act 84 transition on pool | 2024 Act 84 Sec. 3(c), (g) as amended by Act 183 Secs. 16-17 | `combine.ts` `act84Assumption` l.~754; `tax.ts` `transitionRate` l.469-545; default `site/src/scripts/combiner-tool.ts:196` | warehouse/aoe-act84/fy2025.yaml |
| 24 V.S.A. § 2804 | capital reserve fund (excess spending exclusion) | not part of the combiner | n/a |
| Data joins (town, district, SU, ids, tax rows) | n/a | `tools/src/combiner-data.ts` l.205-235, 395-440; `tools/src/ltwadm-correction.ts` l.57-80 | warehouse/aoe-weighting fy2025-27, aoe-edspend fy2023-26, aoe-act84, tax-rates fy2025-27, aoe-adm-subgroups |
| Public claims | various | site/src/pages, components, lib/faq.ts, content/explanations | snapshots under model/statute, intake/aoe-guidance, Act 170 text |

24 V.S.A. § 2804 (model/statute/2026-11-28/24-vsa-2804.txt l.12-20) is about school capital construction reserve funds, not mergers. No merger-incentive or merger-tax rule is in model/statute/2026-11-28/. 16 V.S.A. ch. 11 (union formation) is not snapshotted (see Not checked).

## Findings

### COMBDATA-1: Combiner starts the pooled Act 84 decrease at 0 and says no law covers it; Act 183 Sec. 17 says the merged district gets the greatest predecessor decrease
- **Kind:** Our engine vs law
- **Status:** CONFIRMED (text and code read; magnitude computed from AOE worksheet numbers). Pool-level effect not run in the engine.
- **Severity:** High. It moves the pooled rate of every pool that contains any of the 39 districts with a decrease.
- **Law:** 2024 Act 84 Sec. 3(g)(1), added by Act 183 Sec. 17, eff. on passage (Sec. 25(a)(3)): "In the event that a district with an equalized homestead property tax rate that was decreased by this section merges with another district or districts, the combined district shall receive the greatest decrease under the section available to any of the merged districts." (model/statute/2026-10-22/act-2024-183-secs-16-17-25.txt l.71-79; effective-date l.114-116.) Sec. 3(c) as amended (l.29-69) phases it 80/60/40/20 percent for FY2026-29.
- **AOE does:** warehouse/aoe-act84/fy2025.yaml: 39 of 122 districts listed; a district not listed has 0. Largest FY2025 decreases: Norwich 0.19, Champlain Valley 0.17, Rutland Town 0.17, North Bennington 0.17, Thetford 0.16.
- **We do:** `combiner-tool.ts:196` `DEFAULTS = { factor: '1', act84: '0' }`. `combine.ts` l.~754-766 gives this rationale: "the statute text this project has snapshotted does not say what a newly formed district would get". The page copy (`site/src/components/CombinerWizardPage.astro:378-380`) says "No one has said what cut a combined district would get, so this starts at 0." Both are wrong: the snapshot we hold says it, at the lines above. Each member's "today" uses its own decrease (`combine.ts` ~l.405-412), but the pooled side uses 0.
- **Evidence:** Phased and rounded as `tax.ts` l.~520 does (decrease x phase / statewide adjustment, 3 dp), the top 0.19 gives 0.21 per $100 in FY2026 (0.8 / 0.7236) and 0.162 in FY2027 (0.6 / 0.7033). Any pool containing Norwich shows a pooled rate about 0.21 per $100 higher than the law gives, before the rest of the pooling effect. A pool of two undecreased districts is unaffected. The project already knows the rule: docs/act-127-transition.md:52-55 and l.175-177 ("Sec. 3(g) mergers... Not modelled as a rule"); the combiner just does not use it. No test covers it. Number of the page's pools affected: not computed.
- **Suggested action:** Default the pooled decrease to the maximum of the members' FY2025 worksheet decreases, with 3(g) cited and an override box. Fix the rationale and page text. Add a test. Merging pools of districts formed after the Feb 2024 worksheet (e.g. West River B, Mountain Views per docs/act-127-transition.md:142-144) need the predecessors' rows applied by hand. That is a separate gap.

### COMBDATA-2: Pooled density is measured on land + water (AOE practice); § 4010 says land area
- **Kind:** Unclear law / judgment call. Our engine matches AOE but departs from the statute text.
- **Status:** READING for the law; the 121/122 vs 116/122 counts are taken from docs/superpowers/plans/2026-12-19-combiner-rate-today.md l.69-87, not re-run here. `/sparsity-weights` page is generated from the same data.
- **Severity:** Medium (the density sets the pooled sparsity band and whether pooled schools keep the small-school weight).
- **Law:** "persons per square mile residing within the land area of the geographic boundaries of the district as of July 1 of the year of determination" (model/statute/2026-11-29/16-vsa-4010.txt l.30-32 and l.80-84). Small-school gate "is 55 or fewer" (l.89-92).
- **AOE does:** "District population density = VCGI district town population / VCGI district Area" (intake/aoe-guidance/ltwadm-calculation-steps pdf; `ltwadm-steps.txt` Sparsity section). The FY28 calculator says "town populations divided by the town area in square miles (town densities are combined to impute district sparsity)" (AOE's FY2028 LTWADM calculator, sheet INSTRUCTIONS; all six versions, Dec 11-18, are in `intake/aoe-weighting/fy2028/` with provenance in `provenance.yaml` (#174); the Dec 18 version is imported as `warehouse/aoe-weighting/fy2028.yaml`; the instructions text is the same in all six).
- **We do:** `combiner-view.ts:771-808` sums population over sum of (land + water), per municipality, each village counted once; the owner ruled this (Q43). The pool density is sum population / sum area, which matches the statute's "of the district" better than averaging town densities. The plan doc reports that pools at 55 or fewer number 29 of 70 with water and 27 on land alone (not re-run).
- **Suggested action:** Keep, but say on the combiner page that it follows AOE, not the statute word "land". The page already says "including lake water". The `/model/` and foundation pages still use Census land (`combinedDensity`, plan Q45), so the same pool can get different densities on different pages.

### COMBDATA-3: Population year for density: statute says July 1 of the year of determination; AOE and we use an estimate three years earlier
- **Kind:** AOE vs law (or inference of AOE practice)
- **Status:** INFERENCE
- **Severity:** Low to Medium
- **Law:** same lines as COMBDATA-2 ("as of July 1 of the year of determination").
- **AOE does:** guide: "For FY25 LTW ADM, town populations are census 2020 data updated for 2022." Nothing on file says the year for FY2026 or later (plan doc l.49).
- **We do:** `densityYearFor` = fiscal year - 3 (`SPARSITY_YEARS_BEFORE_FISCAL_YEAR = 3`). The public sparsity page says "FY2026 uses the estimate from three years before, because the Agency's guide says FY2025 used 2022." The guide states the FY2025 year only. The FY2026 choice is our extrapolation, written as if AOE said it.
- **Suggested action:** Reword the page ("we assume the same lag"). Ask AOE which population year FY2026-28 use.

### COMBDATA-4: AOE counts unorganized towns and gores on one year "per statute"; the snapshot statute has no such carve-out
- **Kind:** AOE vs law
- **Status:** READING
- **Severity:** Low (7.92 of 142,564.12 FY2026 LTWADM, 0.006 percent). It matters as a method point.
- **Law:** § 4001(10): "'School district' means ... or an unorganized town or gore" (model/statute/2026-12-16/16-vsa-4001.txt l.107-108). § 4001(7) long-term membership of "a school district" is a two-year average (l.96-103). No exception for unorganized towns or gores in the 4001/4010/4011 snapshots (grep "unorganized|gore": only l.97/108 and 4011).
- **AOE does:** "Unorganized towns and gores (UTGs) for purposes of weighted pupils are a single year of ADM from the most recently available ADM per statute." (ltwadm-steps.txt, Step 2.) Gores listed: Glastenbury, Buels Gore, Averill, Avery's Gore, Ferdinand, Lewis, Warner's Grant, Warren Gore, Somerset.
- **We do:** `tools/src/ltwadm-correction.ts:69-80` and `site/src/lib/ltwadm-copy.ts:165` repeat "AOE counts ... on one year (its LTWADM guide says so)" and give those towns no corrected figure. The copy is accurate about AOE but does not say the statute text we hold disagrees. warehouse/aoe-weighting/fy2026.yaml has rows for Buels Gore (5.23), Ferdinand (1.54) and Somerset (1.15) only; the other six have no pupils.
- **Suggested action:** Add a note that the single-year rule is AOE's reading and that we found no statutory support. Ask AOE which provision it relies on.

### COMBDATA-5: ltwadm-error page says AOE "has said it will redo FY2025, FY2026 and FY2027"; the press release does not say that
- **Kind:** Public claim unsupported by source (site vs AOE)
- **Status:** CONFIRMED (text read)
- **Severity:** Medium (it implies a commitment AOE did not make)
- **AOE does:** The press release (intake/aoe-guidance/2026-12-11-ltwadm-calculation-error/press-release.txt l.155-168) says the error "was also present in LTWADM calculations for FY25, FY26, and FY27" and commits to "Complete and publicly share a detailed analysis of the impact of the methodological error on prior-year LTWADM calculations, including district-level impacts." It does not promise recalculated LTWADM or rates for those years. It also says "we cannot draw definitive conclusions" on prior-year rates (l.161).
- **We do:** `site/src/pages/ltwadm-error/index.astro` ("AOE has not yet shared its FY2026 counts worked out with the two-year average. It has said it will redo FY2025, FY2026 and FY2027.").
- **Suggested action:** Replace with "AOE said it will publish an analysis of the impact on prior years, including district-level impacts."

### COMBDATA-6: methodology/small-sparse page is stale: cites Act 73 Sec. 37 (repealed) and says every statutory number is "blank and unchecked"
- **Kind:** Public claim vs law and vs our own parameters
- **Status:** CONFIRMED
- **Severity:** Medium (public text contradicts the law and the project's own file)
- **Law:** Act 170 of 2026 Sec. 28 "2025 Acts and Resolves No. 73, Sec. 37 (16 V.S.A. § 4019) is repealed"; Sec. 29 adds § 4019 with small school = average grade size fewer than 12, sparse area = fewer than 55 persons per square mile of land area, grants $3,157 and $1,954 (act170.txt l.3392-3471; same text in intake/vt-legislature/2026-acts/ACT170 As Enacted.txt).
- **We do:** `site/src/pages/methodology/small-sparse.astro` l.38 and l.64 ("Act 73 of 2025, Sec. 37 creates two grants"), l.116-118 ("The N legal numbers come from Act 73 as amended. Every one is blank and unchecked. We cite the act as passed"). In model/parameters/fy2030-small-sparse.yaml, 27 entries are `verified: true` and 3 `verified: false`; the 17 `statutory.*` keys carry the Act 170 values (e.g. threshold 12, 55; $3,157 and $1,954). `model/src/small-sparse.ts:59` says "READ AND SETTLED against Act 170". The user-facing sentence at `model/src/small-sparse.ts:528` (not a "Sec. 37" cite; it attributes the definition to Act 73) still says "Act 73 defines a sparsely populated area as one below N persons per square mile". The other site page (`small-sparse/index.astro:88`) already cites § 4019.
- **Suggested action:** Update the methodology page and the sentence in small-sparse.ts:528 to Act 170 Sec. 29 / § 4019.

### COMBDATA-7: Tax-rate joins are by town name only; the Tax Department "School Code" is not the AOE id, two alias maps differ, and two rows are unused
- **Kind:** Data gap / join risk
- **Status:** CONFIRMED (script `taxjoin.py` and `taxjoin2.py`)
- **Severity:** Low to Medium. Today's joins are correct apart from Underhill, but a join by id would be wrong.
- **AOE/Tax does:** The Tax Department table's `School Code` (001..) runs on a different numbering from AOE `aoe_org_id` (T001..): matching "T"+code gives 244 of 260 rows with a different town name than the registry (e.g. code 017 = Berkshire, but AOE T017 = Benson). Tax-only codes: 016 Benson, 025 Brattleboro, 062 East Montpelier (taxjoin.out).
- **We do:** `tools/src/combiner-data.ts:225-230` has 4 aliases (barton id, bennington id, bradford id, warrens grant) over `normalizeTown`; `tools/src/ltwadm-correction.ts:57-67` has a different 9-entry map. Two maps for the same job can drift. Results from my re-implementation of the combiner join (registry names to Tax names): every FY2026 AOE town matches exactly one Tax row except `town/underhill-town`, which gets no CLA. Yet in FY2025 and FY2026 the Tax row "Underhill" has the same homestead rate as AOE's "Underhill Town" (1.276 and 1.313, from the FY2025/FY2026 edspend and tax-rates warehouse files; printed in my session, not saved in a .out file) and no AOE row exists for an Underhill ID. The code comment (combiner-data.ts:220-224) says the match is "left unmatched on purpose" as ambiguous. The Tax table has 260 rows against AOE's 259 towns; the extra row "Shaftsbury ID" (code 254, CLA 0.7222, homestead 1.3069 FY26) has no AOE or registry counterpart and is never used. AOE and Tax homestead rates are identical for every name-matched town in FY2025 and FY2026 (0 differences over 0.0005).
- **Suggested action:** Use rate equality to join Underhill Town and give it a CLA, or record the reason it cannot be. Merge the two alias maps into one. Say whether "Shaftsbury ID" is a real taxing unit that AOE and the registry omit.

### COMBDATA-8: AOE FY2026 weighting vs resident ADM from the subgroup file: unexplained +0.6 percent and wide per-town gaps
- **Kind:** AOE internal inconsistency or data gap
- **Status:** OPEN
- **Severity:** Low
- **Evidence:** `adm_vs_weighting.py`. FY2026 `lt_adm` summed per town (warehouse/aoe-weighting/fy2026.yaml) vs the average of SY24 and SY25 resident ADM totals (warehouse/aoe-adm-subgroups/town-sy24/sy25.yaml, 4 grade bands), for the 165 towns where no band is suppressed: 76,048.3 vs 75,580.9 (+0.6 percent); 54 within 0.5 and 87 within 2; largest gaps Barre City +18.1, Colchester +18.0, Milton +15.2, Essex Junction +14.7. 88 towns are not comparable (suppressed or absent). The gap is always the same sign. Possible causes I could not test: early-college "phantom" ADM and state-placed FTE (the guide adds both), or a different pair of years. It is not an obvious AOE error.
- **Suggested action:** Ask AOE which years and adjustments are in FY2026 `lt_adm`.

### COMBDATA-9: Registry vs AOE on towns that belong to a district (interstate and special cases)
- **Kind:** Data gap
- **Status:** CONFIRMED (joins.out)
- **Severity:** Info
- **Evidence:** Registry `ud/dresden-interstate-union-school` lists member town Norwich and `ud/southern-valley` lists Halifax, but AOE FY2026 EdSpend (and weighting) treat Norwich (816.35 pupils) and Halifax (178.49) as their own town districts with no union district. Registry says `town/stannard` is operated by su/orleans-southwest while AOE EdSpend lists Mountain View UES. The Act 84 worksheet gives Norwich the largest FY2025 decrease, 0.19 (act84 file). Rivendell Interstate appears as one district (551.18 pupils) with only the Vermont towns served; § 4001(10) speaks of "the member school districts of an interstate school district", so how an interstate district is pooled is a judgment call I could not settle from the snapshot.
- **Suggested action:** State on the combiner page how Norwich/Dresden and Rivendell are handled when picked.

### COMBDATA-10: Small data-quality flags inside AOE's own files
- **Kind:** AOE internal inconsistency
- **Status:** CONFIRMED
- **Severity:** Info
- **Evidence:** EdSpend FY2026: Ferdinand (1.54) and Somerset (1.15) have pupils but $0 spending (file `discrepancies`); FY2025: Canaan and NEK Choice per-pupil is not spending/pupils; FY2023: Somerset has spending but no pupils. FY2027 weighting: sheet total 141,361.77 vs sum of unsuppressed rows 141,350.95 (7 suppressed: Pittsfield, Stannard, Stratton, Windham, Buels Gore, Ferdinand, Somerset); each district's components add to its LTWADM within 0.03 in every unsuppressed row (0 exceptions). AOE's guide has a typo in the small-school step ("2 year avg enrollment > 100 = ... x .21"; the law says fewer than 100, § 4010(d)(5)(A), 2026-11-29 l.94-96). The AOE guide is dated Aug 22, 2024 and describes FY25.
- **Suggested action:** none needed; keep the `discrepancies` lists.

## Checked and OK

| Step | Law / AOE | Evidence |
|---|---|---|
| Pool sums bands per year then averages two years | § 4001(7) (2026-12-16 l.96-103) | `combine.ts` l.~245-330 pools by band and year; 163 combiner tests pass (`npx vitest run model/src/combine`) |
| Pool density = sum population / sum area (not mean of town densities) | § 4010(d)(4)-(5) "of the district" | `combiner-view.ts:798-808` (area measure per COMBDATA-2) |
| Density bands 36/55/100 and small-school gate at 55 or fewer | § 4010(d)(4), (d)(5) (2026-11-29 l.85-92) | `membership.ts:319-325` uses <36, <55, <100; `membership.ts:502` uses <= ceiling; parameter ceiling 55 (fy2026.yaml l.272) |
| Small-school enrollment bands 100/250 and weights 0.21/0.07 | § 4010(d)(5)(A)-(B) | `membership.ts:331-332`; fy2026.yaml l.290, l.308 |
| Pool keeps members' named small schools and blanks a school with no enrollment rather than zeroing it | § 4010(d)(5) | `combine.ts` `blockBlankSmallSchools` |
| Hold harmless not applied FY2025-29 | Act 127 Sec. 8(b) (2026-11-29 act-2022-127 l.19-21); Sec. 8(a) repeal by Act 183 Sec. 19 touches only the excess-spending suspension | `holdHarmless` flag read from parameters |
| Edspend vs weighting FY2026 | AOE | 122 of 122 districts in both; 0 pupil differences over 0.011 (`joins.out`) |
| FY2026 weighting internally | AOE | 0 district-town rows where the components differ from `ltwadm` by more than 0.03; 0 districts where the town rows differ from the published district total; district sum 142,564.12 = statewide 142,564.12 |
| Edspend FY2023-26 totals | AOE | sum of district pupils and spending = stated statewide row exactly, all 4 years (pupils 85,813.74; 84,414.79; 142,809.77; 142,564.12) |
| Duplicates and ids | AOE | 0 duplicate entities, 0 entities missing from registry, 0 id mismatches in aoe-edspend fy2023-26, aoe-weighting fy2025-27 (`joins.out`) |
| Act 84 worksheet join | AOE | 39 rows, 0 duplicates, all in registry and in EdSpend FY2026; pre-Act 127 LTWADM sum 43,781.32 = stated total |
| Tax Dept homestead rates vs AOE EdSpend rates | Tax / AOE | 0 differences over 0.0005 for every name-matched town in FY2025 and FY2026 (`taxjoin2.out`) |
| Villages / incorporated districts (Barton ID, Orleans ID, Bennington ID, Bradford ID, Winooski ID, Essex Junction vs Essex Town) | Tax / AOE | matched one to one by name via alias; no Tax row used twice (my re-run of the join) |
| Towns served by two districts | AOE | 31 EdSpend towns have two union districts; 42 FY2026 weighting towns are split across districts and their parts sum to the district totals (0 mismatches). The combiner blanks "today" for these by design |
| ltwadm-error page core claim: two-year average required; AOE used one year of FPL and EL for FY25-27 | § 4001(7); press release l.138, l.155 | text read |
| FAQ: excess spending line $16,470 FY2027; Act 169 steps 115.5 / 114.5 / 113.5 / 113 / 112.5 percent FY2028-32 | Act 169 (2026-11-28 act-2026-169 l.84-95) | schedule matches. The $16,470 is the Tax Department's figure, not computed by us (fy2027.yaml l.57: `verified: false`) |
| FAQ: nonhomestead base $1.643; "homestead rate is higher above $15,446 per pupil" | Act 169 Sec. 1(1) property yield $9,401; 9,401 x 1.643 = 15,445.9 | holds before excess spending and Act 84; Tax FY27 sheet shows State Rate 1.643 on every row |
| Glossary / funding history: Act 127 suspended the excess spending penalty "until 2029"; 118 percent restored | Act 127 Sec. 8(a); Act 183 Sec. 19 | snapshot text above |
| Glossary / small-sparse page: Act 170 construction aid up to 75 percent for merged districts vs 30 percent | Act 170 construction-aid text: base "30 percent", up to an additional "45 percent" for consolidated districts (act170.txt l.6291-6300; the extraction mixes struck and inserted words) | 30 + 45 = 75 (READING; check the PDF for the strike marks) |
| ModelWizardPage "above 118 percent" and "bonds before July 1, 2024" | § 5401(12); § 4001(6)(B) | static text, but replaced by `excess-spending-copy.ts` for later years (it names 115.5 percent and July 1, 2026) |

## Not checked

- 16 V.S.A. ch. 11 (union district formation): not snapshotted. The 24 V.S.A. § 2804 snapshot does not concern mergers.
- Whether Act 73, Act 170 or Act 46 give a merger incentive rate or tax effect in any snapshot: grep for "merg|consolidat|incentive" in model/statute/2026-11-28 and 2026-11-29 returned nothing besides the Sec. 17 text above. Act 170 full text was not read beyond Secs. 28-29 and the construction-aid sentence.
- FY2028 calculator claim on the ltwadm-error page ("all 148 districts within 0.03 of a student"): not re-run. The workbook has sheets INSTRUCTIONS, LTWADM Calculator, ModelData, Early College, Statute.
- Whether a pooled result would flip an excess-spending test: not run through the engine for any real pool.
- Sec. 3(c) rounding convention (3 dp) and the FY2026 Act 84 residuals: taken from `tax.ts` comments and docs/act-127-transition.md, not re-run.
- Numeric claims taken from the Tax Department or AOE documents not in the repo as text: the income limits ($115,400 / $128,000), the 87 percent borrowing figure, the $1.00 interim school rate, "about 25% and 40% of the fund", Act 164 Sec. 8 (reappraisal CLA 100 percent; quoted from the Tax FAQ in docs/superpowers/specs/2026-11-29-faq-sources.md l.89; no Act 164 snapshot).
- Whether Rivendell's Vermont-only pupil count is how § 4001(10) counts an interstate district.
- Sample size: roughly 30 public claims read across faq.ts, ltwadm-error, sparsity-weights, methodology (index and small-sparse), the glossary content and ModelWizardPage; the ones I tested are in the findings and the OK table; the rest are listed above as unchecked.
