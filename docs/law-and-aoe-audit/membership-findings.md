# MEMBERSHIP audit: LTWADM (weighted long-term membership), FY2025–FY2028

Auditor: membership subagent, 2026-12-20. Repo read-only at the repo (HEAD 1bfe433 = origin/main).

**Law read:** the in-force (pre-contingency) text in `model/statute/2026-12-16/16-vsa-4001.txt` (newest § 4001) and `model/statute/2026-11-29/16-vsa-4010.txt` lines 12–121 (newest § 4010; the contingent July 1, 2029 version at lines 122–220 does not govern FY2025–28). Hold-harmless suspension: `model/statute/2026-11-29/act-2022-127-secs-8-30.txt`.

**Update, 2026-12-20.** AOE has re-posted the FY28 calculator five times since the Dec 11 version this audit first used (Dec 14, 15, 16, 17, 18). All six are now in `intake/aoe-weighting/fy2028/` (#174), and the scripts were re-run on the Dec 18 version. The method did not change; only counts moved. Figures below are the Dec 18 version's, with the Dec 11 figure in brackets where it differs.

**Scripts** (all under `docs/law-and-aoe-audit/scripts/membership/`; run with `python3 <script>` from the repo root). Each script's output is saved beside it as `<script>.dec11.out` (the Dec 11 calculator) and `<script>.dec18.out` (the Dec 18 calculator). All of them were regenerated together with the current scripts. The scripts read the newest calculator in `intake/aoe-weighting/fy2028/` by default; set `FY28_CALC` to a path to check another version. `repro.dec21.out` is an earlier run of the Dec 18 calculator, before the per-town fixes; it is superseded by `repro.dec18.out`. `scripts/membership/README.md` lists every superseded line.
- `repro.py`: FY2026 row and district reproduction, sparsity bands FY2026/27 (population years 2020–2024), Newport Town's band by year, per-town poverty check (FY2026), FY2028 row checks, FY2025 totals. Lines labelled **SUPERSEDED** are kept only so old runs can be compared. They are the row-level poverty check, the small-school count tests, the entry-level area count and the row-level FRL check. Union member rows carry small-school *weights* but no *counts*, so count tests are invalid; `repro2.py`/`repro3.py` replace them.
- `repro2.py`: FY2028 small-school weights by district, year basis, distinct-town area (236 of 247 nearer land+water), LT ADM drift, one-year vs two-year sizing for FY2026/FY2027, dashboard check of FY2028 school counts (192 of 292).
- `repro3.py`: boundary densities, Newport Town, land-only effect on FY2028, unorganized towns and gores (UTGs), FY2026 small-school year basis.
- `repro4.py`: grade-weight rounding drift, schools exactly at a threshold.
- `guide.txt`: `pdftotext -layout` of the AOE calculation-steps PDF. `fy25cmp.txt`: the FY25 weighting comparison PDF.

## Scope

| Step | Statute | Engine | AOE source |
|---|---|---|---|
| ADM: resident FTE, 20-day census, tuition students, State-placed, pre-K FTE | § 4001(1)(A)–(C) (4001.txt:14–41) | `adm-resolution.ts` (band source choice only) | FY28 calc `INSTRUCTIONS` B13–G28; `warehouse/aoe-adm/adm2X.yaml` |
| Long-term membership: 2-year average plus State-placed | § 4001(7) (4001.txt:96–101) | `membership.ts:214–290, 352–375` | FY26 workbook col I; FY28 calc I, DH–DK, CE–CJ |
| Grade weights −0.54 / 0.36 / 0.39 | § 4010(d)(1) (4010.txt:70–74) | `membership.ts:383–392` | FY26 J–O; FY28 J–Q |
| Poverty 1.03 (185% FPL) | § 4010(b)(1)(E), (d)(2) (4010.txt:25–28, 75–77) | `membership.ts:411–433`, `demographic-counts.ts` | FY25/26/27 yaml; FY28 calc R–S, AW–AY |
| English learners 2.49 | § 4010(b)(1)(F), (d)(3) (4010.txt:29, 78–79) | `membership.ts:435–457` | same; FY28 T–U, BA–BC |
| Sparsity 0.15 / 0.12 / 0.07 (density bands, land area, July 1 population) | § 4010(b)(2), (d)(4) (4010.txt:30–40, 80–88) | `membership.ts:320–326, 459–496`; `population-density.ts:69–86` | FY26 T–Y; FY27 `sparsity`; FY28 V–AA, BQ–BU; `warehouse/aoe-sparsity/sbe-2025.yaml` |
| Small school 0.21 / 0.07 (<100, 100–<250 two-year Oct 1 enrollment; density ≤55) | § 4010(b)(3), (d)(5) (4010.txt:41–52, 89–99) | `membership.ts:328–334, 498–543`; `tools/src/small-sparse/build.ts:203` | FY26 Z–AC; FY27 `small_school`; FY28 AB–AE, DN–DY |
| Sum | § 4010(d)(6) (4010.txt:100–101) | `membership.ts:583–587` | FY26 AD–AG; FY28 AF–AI |
| Hold harmless 96.5% | § 4010(e) (4010.txt:102–105); Act 127 Sec. 8(b) (act-2022-127:19–21) | `membership.ts:640–691`; `membership.hold_harmless_applies` in model/parameters | none in any AOE file |
| Unorganized towns and gores | § 4001(10) (4001.txt:106–108); § 4011(c) (16-vsa-4011.txt:45–48) | none | guide p.1; FY26 rows 132,166,465; FY28 rows 132,465 |
| Union totals and member-town allocation | § 4001(10), 32 V.S.A. § 5401(9) | `combineMembership` `membership.ts:703–821` | FY26 AF/AG/AI/AJ; FY28 AH/AI |
| Rounding | none in statute | none (engine does not round) | 2-dp weighted amounts on each town row |

## Findings

### MEMBERSHIP-1: Poverty and EL counts are one year, not a two-year average, in FY2025–27 (re-confirmed and sized for FY2026 and FY2027)
- **Kind:** AOE vs law
- **Status:** CONFIRMED (FY2026, FY2027 sized); FY2025 READING only
- **Severity:** High
- **Law:** § 4010(d): "the Secretary shall compute the weighting count by using the long-term membership, as defined in subdivision 4001(7) … in that category" (4010.txt:67–69). § 4001(7)(A): "average … over two school years, the latter of which is the current school year" (4001.txt:96–99).
- **AOE does:** weights one year only (guide `guide.txt:54`: "FY20XX 20 day census FPL ADM × 1.03"; `:69` for EL). AOE has admitted this (press-release.txt:138). The FY28 calculator now averages: R = AY = (AW+AX)/2 for all 327 rows (`repro.py`, no `pov_ne_2yr` or `el_ne_2yr` hits).
- **We do:** `demographic-counts.ts` defaults to `two_year` (`membership.ts:406`). The FY2026 combiner sets district poverty and EL to null (`tools/src/combiner-data.ts:372–379`).
- **Evidence:**
  - Proof that FY2027 used one year: FY2027 `poverty_plus_el` equals 1.03 × the FY28 calculator's prior-year FRL (AW) + 2.49 × prior-year ELL (BA), summed over member rows, for **115/115** districts (`repro2.dec18.out`). The FY2025 file's counts tie to AOE's FY25 comparison PDF: poverty × 1.03 = 37,345.80 vs 37,345.91; EL × 2.49 = 4,663.94 vs 4,663.96; LT ADM 83,368.11 exact (`repro.dec18.out`, `fy25cmp.txt`).
  - Statutory two-year minus AOE one-year (poverty and EL weights only):
    - **FY2026** (average of FY25-file and FY26-file counts): 122 districts; statewide −332.59 weighted pupils. 52 districts go up (+786.00), 68 go down (−1,118.59). Largest up: Orange Southwest U059, +82.86 (+5.99% of LTWADM). Largest down: Addison Central U055, −133.15 (−4.85%). 64 districts move by more than 1%.
    - **FY2027** (FY26-file and FY28-calc prior-year column): 121 districts; statewide −60.33. 55 up (+726.44), 65 down (−786.77). Largest up: Barre U097, +87.48 (+2.5%). Largest down: U051, −83.0 (−1.5%). 53 districts move by more than 1%.
  - These match AOE's "minimal change in statewide LTWADM" for FY27 (press-release.txt:156). For FY2028 the two-year method adds +754.67 weighted pupils over one-year [Dec 11: +1,112.83], because current-year poverty counts are below the prior year's (about 3% in the Dec 18 version, 5% in Dec 11; the re-posts raised the current-year counts).
  - FY2025 cannot be sized: the SY2022-23 counts are not on file.
- **Suggested action:** publish the per-district FY2026 and FY2027 deltas, labelled as poverty and EL weights only. Ask AOE for the SY2022-23 counts to size FY2025.

### MEMBERSHIP-2: Small-school enrollment uses the current (unfinished) school year, not the "two most recently completed school years"
- **Kind:** AOE vs law
- **Status:** CONFIRMED (FY2028 from AOE's own columns; FY2027 and FY2026 by reproduction)
- **Severity:** Medium (about 70–110 weighted pupils statewide a year; up to 39 for one district)
- **Law:** § 4010(b)(3)(B): "'average two-year enrollment' means the average enrollment of the two most recently completed school years, and 'enrollment' means the number of pupils who are enrolled in a school operated by the district on October 1" (4010.txt:45–48).
- **AOE does:** the FY28 calculator's school table averages DW "FY26, fall 25" and DX "FY27 fall 26" (ModelData DW14/DX14). FY27 (fall 2026) is the current year at the December 2026 determination, so it is not completed. `INSTRUCTIONS` D26–D27 say "Oct. 1 Enrollment (prior yr)" and "(current yr)".
- **We do:** the engine takes whatever two-year average it is given. The FY2026 combiner's school averages come from `latestYears` = dashboard 2025 and 2026 (`tools/src/small-sparse/build.ts:203` → `:335` → `combiner-data.ts:312`). That basis is neither the statute's (FY23+FY24 for FY2026) nor AOE's (FY24+FY25). INFERENCE from the code trace; not run end to end.
- **Evidence:**
  - Using AOE's own FY28 table, I reproduce AOE's small-school weight for **145/148** districts. The 3 exceptions are explained in MEMBERSHIP-3 and MEMBERSHIP-11.
  - Reproduction from Oct 1 K-12 enrollment (`intake/aoe-enrollment/…csv`, DC#06):
    - FY2027: the AOE-style years (FY25+FY26) match **71/74** districts; statutory years (FY24+FY25) match 28/74.
    - FY2026: AOE-style years (FY24+FY25) match **37/53**; statutory years (FY23+FY24) match 8/53.
  - Size for FY2028 with statutory years (FY25+FY26, dashboard): AOE 1,385.78 [1,385.62] vs statute 1,313.09, so −72.69 [−72.53]. 53 of 74 eligible districts differ. Largest: Taconic & Green −39.39 [−39.37], Orleans Central −25.40, Twinfield −17.15, Mountain Views +16.63, Brighton −12.81, Slate Valley −11.49. (Jay and Westfield's −6.9/−6.6 in that list are artifacts; see MEMBERSHIP-11.)
  - Size for FY2026: about −111.6 (uses the FY28 school-to-LEA map).
  - Caveat: the dashboard's Oct 1 K-12 count equals AOE's DW for 192 of 292 schools. 90 differ and 10 have no FY2026 dashboard row (`repro2.dec18.out`). The 202 figure counted the 10 missing rows as equal and is superseded. In the examples the differences are 1 to 13 pupils.
- **Suggested action:** raise with AOE alongside the poverty/EL error. It is the same kind of mistake (which years are used).

### MEMBERSHIP-3: Newport Town gets the small-school weight while above 55 persons per square mile (FY2027, FY2028)
- **Kind:** AOE vs law; AOE internal inconsistency
- **Status:** CONFIRMED (FY2028); CONFIRMED-by-inconsistency (FY2027)
- **Severity:** Medium for Newport Town (about 6.8% of its LTWADM); Low statewide
- **Law:** § 4010(d)(5): "If the number of persons per square mile … is 55 or fewer, then …" small-school weight applies (4010.txt:89–93).
- **AOE does:**
  - FY28 calc: Newport Town (T140) district density BU302-row = **59.3** (2,583 / 43.5264). AOE applies the 55–<100 sparsity band (Z302 = 140.39) and also small-school AB302 = 93 → AC302 = **19.53**.
  - FY2027 yaml: Newport Town sparsity / LT ADM = 0.0700, which is the ≥55 band. Yet `small_school` = **20.27** of LTWADM 296.84.
- **We do:** the engine gates on ≤ ceiling (`membership.ts:500–503`) and would give 0.
- **Evidence:** `repro3.dec18.out`. Across FY2026/27/28, Newport Town is the only district with a small-school weight while in the 0.07 or no-sparsity band. (In FY2026 it was in the 0.12 band, which is consistent.) Recomputed FY2027 density with July 2024 population and land+water: 55.63.
- **Suggested action:** report to AOE. Newport Town's FY2027 rate used about 20 extra weighted pupils, which lowers its per-pupil spending and tax rate.

### MEMBERSHIP-4: Sparsity area includes water (re-confirmed; FY2027 and FY2028 checked; FY2028 effect sized)
- **Kind:** AOE vs law; Our engine vs law (we follow AOE)
- **Status:** CONFIRMED
- **Severity:** High
- **Law:** "persons per square mile residing within the land area of the geographic boundaries of the district" (4010.txt:30–32, 82–83, 89–91).
- **AOE does:** guide divides by "VCGI district Area" (`guide.txt:75–77`). In the FY28 calculator, 236 of 247 towns are nearer Census land+water than land, counting each town once (`repro2.py`, distinct-town line). The earlier 278 of 291 counted town areas per district row, so a town repeats; it is superseded. The 11 others are within 3.3% of land+water. Example: Burlington 15.3485 = 10.30 land + 5.05 water.
- **We do:** `sparsityArea` = land + water (`population-density.ts:69–71`; owner ruling Q43). The statute gap is documented in the same comment.
- **Evidence:**
  - My recompute (pop July 2023, land+water) matches AOE's FY2026 band for 121/122 districts; land-only matches 116/122. FY2027 (pop 2024): land+water 114/115, land 108/115 (`repro.dec18.out`). These equal the site's pinned counts (`band-check.test.ts`). An earlier version of this line said 119/122, 114/122, 112/115 and 106/115; that was a bug in `repro.py`, which counted Barton twice for Lake Region (Barton ID and Orleans ID both carry Barton's whole-town figures), giving density 37.59 instead of 32.65 and two false misses (U024, U093).
  - The one residual that remains under land+water is Oxbow U091 (55.06). The other two earlier residuals (Lake Region U024 and U093) were my double count of Barton, fixed in `repro.py`: Barton ID and Orleans ID carry whole-town figures in sbe-2025. AOE's FY28 densities for them (32.0 and 51.6) are consistent with AOE's bands. The repo's own 121/122 vs 116/122 (`population-density.ts:60–61`) now matches the re-run.
  - FY2028 land-only effect, using AOE's own population: 6 districts change, total **−281.53** [−281.49] weighted pupils:
    - Addison NW: −43.11 [−43.12] sparsity, −52.64 small-school
    - Alburgh: −13.65, −12.64
    - South Hero: −26.30, −9.70
    - Champlain Islands: −19.20, −11.41
    - North Country Jr: −10.90 [−10.89], −16.32 [−16.28]
    - Quarry Valley: −65.67 (98.87 → 100.72, loses sparsity)
- **Suggested action:** keep the owner's AOE-matching choice but show both measures (already done on the sparsity page). Add the FY2028 list above.

### MEMBERSHIP-5: Unorganized towns and gores counted on one year of ADM
- **Kind:** AOE vs law (Unclear law)
- **Status:** CONFIRMED (practice); READING (law)
- **Severity:** Low (a handful of pupils)
- **Law:** § 4001(10): "'School district' means … a unified union district, or an unorganized town or gore" (4001.txt:106–108). § 4001(7) applies the two-year average to every "school district". The only UTG-specific text I found is § 4011(c), and it is about payment: "An unorganized town or gore shall receive an amount equal to its per pupil education spending for that year for each student" (16-vsa-4011.txt:45–48).
- **AOE does:** guide: "UTGs … are a single year of ADM from the most recently available ADM per statute" (`guide.txt:41–42`).
  - Buels Gore FY26 LT ADM = 3 = FY25 ADM (FY28 calc DJ). The two-year figure would be (4+3)/2 = 3.5.
  - Buels Gore FY28 LT ADM = 5 = FY27 ADM (DH). Two-year: (4+5)/2 = 4.5 (`repro2.dec18.out`, LT drift +0.5).
  - Ferdinand and Somerset are suppressed in FY27.
- **We do:** no UTG handling; the site shows no figure for them.
- **Evidence:** `repro3.dec18.out` (UTG rows), `repro2.dec18.out`.
- **Suggested action:** ask AOE which statute it relies on. Note it as a judgment call.

### MEMBERSHIP-6: The AOE calculation-steps guide departs from statute or from AOE's own files in 13 places
- **Kind:** AOE vs law / AOE internal inconsistency
- **Status:** READING (each line checked against the files where possible)
- **Severity:** Info (items 3, 5, 6, 8 and 10 carry the substance; they are separate findings)
- **Law/AOE:** `guide.txt` vs statute lines cited:
  1. Step 1 formula hard-codes "FY23 EC Phantoms" and "FY24 EC Phantoms" inside a generic FY20XX formula, and both bullets are labelled "FY20XX ADM" (`guide.txt:23–35`). Internal error.
  2. Early-college "phantom" ADM is added to ADM (`:31–33`). § 4001(1) has no such term. The calculator's Early College sheet cites 16 V.S.A. § 946 (B15), which is not snapshotted; see Not checked.
  3. UTGs on a single year "per statute" (`:41–42`). See MEMBERSHIP-5.
  4. "EEE & PreK = 2-year avg LT ADM X (.54)" is positive (`:48`); statute says "negative 0.54" (4010.txt:72). The files apply −0.54 correctly (FY26 K, FY28 K).
  5. "Elementary K to 5 = … X 1" is listed as a grade weight (`:49`). Statute gives K–5 no weight (4010.txt:70–74). Summing it with LT ADM, as the guide's "sum of" list implies (`:14–20`), would double-count K–5. The files use 0 (FY28 M = 0 in all rows).
  6. FPL and ELL are one year (`:54, :69`). See MEMBERSHIP-1.
  7. FPL sources listed as "Universal Income Declaration form, Medicaid direct certification, and the National School Lunch Program form" (`:55–57`). Statute: "the highest number of pupils … (i) [under] the universal income declaration form; or (ii) who are directly certified" (4010.txt:25–28). The NSLP form is not a statutory measure, and "highest number" is a max, not a union. See MEMBERSHIP-8.
  8. ELL: "Federal monitoring is not counted" and "matching of student level ADM and WIDA data" (`:70–72`); the calculator says "EL test takers matched to ADM enrollment" (`INSTRUCTIONS` F22). The § 4013 definition is not snapshotted. See Not checked.
  9. Sparsity denominator is "VCGI district Area" (`:75–77`), not land area. See MEMBERSHIP-4.
  10. "For FY25 LTW ADM, town populations are census 2020 data updated for 2022" (`:82`). Statute: "as of July 1 of the year of determination" (4010.txt:32, 83–84). See MEMBERSHIP-7.
  11. Small school: "2 year avg enrollment **>** 100 = … X .21" (`:90`) should be "< 100" (4010.txt:94). The files apply <100: 145/148 reproduce.
  12. The guide is silent on which two enrollment years are used; the calculator uses current + prior. See MEMBERSHIP-2.
  13. Hold harmless and rounding are not mentioned. The title says LTW ADM "for a supervisory union/supervisory district" (`:8–10`); statute computes it per school district.
- AOE workbook headers carry the same off-by-boundary text: FY26 Z10 "enrollment ≤ 100", AB10 "enrollment > 100, ≤ 250" (FY28 AB10/AD10 identical) vs statute "<100" and "100 or more but fewer than 250". No school averages exactly 100 or 250 in the FY28 table; the nearest is Sutton Village at 100.5 (`repro4.dec18.out`). So there is no live effect.
- **Suggested action:** list these items for AOE when the guide is reissued.

### MEMBERSHIP-7: Population year lags the statute's "July 1 of the year of determination" by one year
- **Kind:** Unclear law / judgment call (AOE and our engine agree)
- **Status:** CONFIRMED (fit); READING (law)
- **Severity:** Low
- **Law:** "as of July 1 of the year of determination" (4010.txt:32, 83–84, 90–91). "best available U.S. Census data as provided to the Agency … by [VCGI]" (4010.txt:36–37). The determination falls "on or before the first day of December during each school year" (4010.txt:17).
- **AOE does:** FY25 uses July 2022 (`guide.txt:82`), FY26 2023, FY27 2024, FY28 "2025 census" (calc BR15). That is FY−3; a literal reading gives FY−2 (e.g. FY2026 determined December 2024 → July 1, 2024).
- **We do:** `densityYearFor` = FY − 3 (`population-density.ts:82–86`). Follows AOE.
- **Evidence:**
  - FY2026 band match: pop 2020 120/122; 2021 121/122; 2022 and 2023 121/122; 2024 120/122. Newport Town (T140) fits AOE's FY2026 band for population years 2020–2023 (density 36.35, 41.20, 46.94, 51.84 per sq mi) and not 2024 (55.63, which lands in the 55–100 band). So AOE's figure fits 2020–2023, not only 2023. (Earlier 119/119/118: Barton double count, see A2.)
  - FY2027: pop 2024 114/115; pop 2023 113/115 (`repro.dec18.out`, regenerated; the earlier 112/111 came from the double count).
  - The July 1 estimate for the determination year is not published by the Census Bureau until the following spring, so FY−3 is the "best available" reading.
- **Suggested action:** none beyond documenting it as a reasoned reading.

### MEMBERSHIP-8: What the poverty count contains (the "83 + 74 + 285.145" parts)
- **Kind:** Data gap / Unclear law
- **Status:** CONFIRMED (what the parts are); OPEN (method)
- **Severity:** Info
- **Law:** § 4010(b)(1)(E): pupils at or below 185% FPL, "using the highest number of pupils in the district" of the UID-form count or the direct-certification count (4010.txt:25–28). § 4010(b): "Using average daily membership, list …" (4010.txt:20), i.e. FTE.
- **AOE does:**
  - The parts are **member towns**, not program sources. Orange Southwest FY28 current-year FRL ADM = Braintree 83 + Brookfield 74 + Randolph 285.145 (ModelData AX243:AX245); prior-year 78.6 / 61.6 / 251.677 (AW).
  - The fractions (e.g. 285.145) show the count is FTE-weighted ADM, which fits "using average daily membership".
  - The calculator says "(the higher of Universal Income Declaration or FRL Direct Cert)" (`INSTRUCTIONS` F21). The guide says AOE uses 10 student-level NSLELG categories, including the NSLP form (`guide.txt:55–66`).
- **We do:** the engine takes a district count as given.
- **Evidence:** the records-request town file (`warehouse/aoe-adm-subgroups/town-sy25.yaml` `nslelg`) matches AOE's FY26 poverty count for **113 of 235** comparable towns exactly, 70 more within 2, and 52 further apart. 18 towns have no published figure (253 towns in all). Each town's rows are summed across its districts before the comparison (`repro.dec18.out`, per-town line). The earlier row-by-row figure (90 exact of 281) compared partial rows with the whole town and is superseded. Middlebury is still apart: 346.91 vs 316.91. AOE's weighting count is not the same series as its published FRL extract.
- **Suggested action:** ask AOE whether the "higher of" test is applied per district (as statute says) or per student across categories, and whether NSLP-application-only students are counted.

### MEMBERSHIP-9: Our engine would take AOE's published weighted amounts as inputs (draft PR #172, commit 5e31776)
- **Kind:** Our engine vs law
- **Status:** READING
- **Severity:** Medium (if merged)
- **Law:** as in MEMBERSHIP-1, 2 and 4.
- **AOE does:** see MEMBERSHIP-1 to 4.
- **We do:** on main, `membership.ts` has no `published_weights`. Commit 5e31776 is **not** an ancestor of main; it is on branch `model/combiner-rate-today`, now draft PR #172 (`git merge-base --is-ancestor` → NOT-ANCESTOR). That commit makes AOE's poverty, EL, sparsity and small-school amounts single input nodes. The engine would then carry AOE's one-year counts, land+water sparsity and current-year small-school enrollment unchanged. On main the FY2026 combiner already uses AOE's long-term grade bands (`combiner-data.ts:352`).
- **Update, 2026-12-20:** the owner approved fixing C1/E5 (pooled Act 84 decrease starts at the members' largest, Act 84 Sec. 3(g)(1)) in #172, plus a sentence linking `/ltwadm-error/` about the State's FY2026 count error.
- **Evidence:** `git show --stat 5e31776`; `grep published model/src/membership.ts` finds no input field.
- **Suggested action:** if merged, label those inputs "as AOE administered (one-year poverty/EL, land+water, current-year enrollment)" and keep a statutory toggle beside them.

### MEMBERSHIP-10: Hold-harmless comments in the engine are stale
- **Kind:** Our engine vs law (documentation only)
- **Status:** CONFIRMED
- **Severity:** Info
- **Law:** "[Subsection (e) not in effect July 1, 2024-June 30, 2029.]" (4010.txt:102). Act 127 Sec. 8(b): "suspended during fiscal years 2025–2029" (act-2022-127-secs-8-30.txt:19–21).
- **AOE does:** applies no floor. In every row of the FY26 workbook and the FY28 calc, LTWADM = LT ADM + weights (`repro.py`, no `row_ltw` mismatches). The comparison PDF notes no floor either.
- **We do:** `membership.hold_harmless_applies: false` for FY2025, 2026, 2027 and 2028 (correct). But the comments at `membership.ts:38–44` and `:629–633` say the subsection "binds in FY2025".
- **Suggested action:** fix the comments.

### MEMBERSHIP-11: Joint-school and town-coded rows in AOE's union allocation
- **Kind:** AOE internal inconsistency / Unclear law
- **Status:** CONFIRMED (facts); OPEN (allocation key)
- **Severity:** Low
- **Law:** small-school weight is "for each pupil included in the small school's average two-year enrollment", given to "the school district" operating the school (4010.txt:94–99, 47–48).
- **AOE does:**
  - (a) Jay and Westfield (town districts) each get a small-school weight: Jay AB298 = 33.04 → 6.94; Westfield AB304 = 31.46 → 6.61. Neither has a school row in the calculator's school table, which fits a split of the joint Jay/Westfield school.
  - (b) Small-school weights for unions are spread across member-town rows with **no count** shown: FY26, 90 rows at the 0.21 tier and 112 at the 0.07 tier have a weight but count 0. The allocation key is not stated.
  - (c) The FY28 calculator lists 30 LEAs with LT ADM under 10. Most are union-member towns coded as their own district with 0.12–3.5 pupils, e.g. Ferrisburgh T076 1.17 and Hardwick T092 1.98. These look like State-placed or residual pupils. They carry a sparsity band, yet their own density cell BU is 0.
- **We do:** none of these are modelled.
- **Evidence:** `repro2.dec18.out` (mismatch list, LEAs under 10), `repro.dec18.out` (ss100/ss250 rows).
- **Suggested action:** ask AOE for the member-row allocation key and the rule for the town-coded residual rows.

### MEMBERSHIP-12: Small drifts between displayed counts and weights (rounding)
- **Kind:** AOE internal inconsistency
- **Status:** OPEN
- **Severity:** Info
- **Law:** statute is silent on rounding.
- **AOE does:**
  - Each weighted amount is rounded to 2 dp per town row.
  - The secondary (9–12) weight is systematically higher than displayed count × 0.39: FY26 +1.41 statewide over 252 rows, at most 0.02 per row; FY28 +1.18 over 262 rows [+1.19 over 263].
  - FY28 LT ADM exceeds (FY26+FY27)/2 + district SPS by 0.00 to +0.04 in 325/327 rows (sum +4.00). Exceptions: Buels Gore +0.5 (MEMBERSHIP-5) and West River/T137 +0.707 (unexplained).
  - Cause not found. It is not early-college phantoms or SPS (checked).
- **We do:** no per-row rounding.
- **Evidence:** `repro4.dec18.out`, `repro2.dec18.out`.
- **Suggested action:** none; this is immaterial to rates.

### MEMBERSHIP-13: Pre-K is excluded from small-school enrollment (AOE and our engine)
- **Kind:** Unclear law / judgment call
- **Status:** READING
- **Severity:** Low
- **Law:** § 4010(b)(3)(B): "'enrollment' means the number of pupils who are enrolled in a school operated by the district on October 1. A pupil shall be counted as one whether the pupil is enrolled as a full-time or part-time student" (4010.txt:47–49). There is no grade limit, unlike § 4019, which our tools quote as "kindergarten through grade 12" (`tools/src/small-sparse/enrollment.ts:5–7`).
- **AOE does:** K-12 only (calc DN2 "K-12"); DW equals the dashboard's K-12 count, not counts that include preschool.
- **We do:** K-12 only (`enrollment.ts:15–17`).
- **Evidence:** I did not size this reliably: preschool is reported at school level only for some schools.
- **Suggested action:** note it as a reading in methodology; low priority.

## Checked and OK

| Step | Evidence |
|---|---|
| Grade weights −0.54 / 0.36 / 0.39, K–5 = 0 | 4010.txt:70–74. FY26 and FY28 weights equal count × weight within 0.02 on every row (`repro4.dec18.out`). FY28 col M (K–5 weight) = 0 in all 327 rows. Engine `fy2026.yaml:142–143` K–5 = 0. |
| Poverty × 1.03 and EL × 2.49 applied to the count shown | FY26: 299 poverty rows and 118 EL rows equal round(count × w, 2) (`repro.py`). FY28 same (pov max drift 0.005). |
| Sparsity weight applies to all of LT ADM, State-placed included | 4010.txt:80–84. FY26 and FY28: sparsity count = LT ADM on every row. Engine applies it to `longTermMembership` (`membership.ts:471`). |
| Sparsity bands <36 / 36–<55 / 55–<100 | 4010.txt:85–88. Workbook headers T9/V9/X9 match. Engine `sparsityBand` `membership.ts:320–326`. FY2027 sparsity = round(LT × band) for 113/115 (2 off by about 0.02, from summing per-town rounded amounts). FY28 band vs AOE's own density BU: 131/131 districts that have a density. The other 17 are town-coded residual rows with BU = 0 (MEMBERSHIP-11c). No district sits at exactly 55 (nearest: Enosburgh-Richford 55.81 → 0.07, no small school). Small-school ≤55 vs band <55 has no live case. |
| Small-school tiers and the ≤55 gate | 4010.txt:89–99. FY28 reproduced 145/148 from AOE's school table (exceptions in MEMBERSHIP-3 and 11). FY2026 has no district with small school above the 55 band. Engine `membership.ts:328–334, 500–503`; ceiling 55 in all four parameter files. |
| Long-term membership = 2-year average + prior-year State-placed | 4001.txt:96–101. FY28 I = (DH+DI)/2 + SPS(CI) within 0.04 on 325/327 rows. SPS are the "FY26 data" for FY28, i.e. the year before the last census period (4001.txt:23). Bands sum to LT ADM on every FY28 row, so SPS also receive grade weights, which 4001.txt:29–30 requires. Engine `membership.ts:352–375`. |
| LTWADM = LT + sum of weights; union = sum of member rows; statewide ties | FY26: all 301 rows; 122/122 district cells; sum of districts = AG575 = yaml `statewide_ltwadm` = 142,564.12. FY28: 148/148; sum = AI13 = 138,182.75 [137,816.19]. FY27: identity 115/115 unsuppressed; sheet 141,361.77 vs unsuppressed sum 141,350.95 (the gap is the 7 suppressed). FY2026 yaml `ltwadm_published` equals the workbook 122/122. |
| Hold harmless suspended FY2025–29 | MEMBERSHIP-10. AOE applies none; engine parameter false for all four years. |
| Population year (FY−3) matches AOE | MEMBERSHIP-7. Engine `densityYearFor` and the FY28 calc "2025 census" agree. |

## Not checked

- **§ 4001(1) FTE rules** (part-time, tuition students, pre-K 6–10 hours, the 20-day census window) and § 4010(c) reporting: these need student-level data. `warehouse/aoe-adm/adm20–24.yaml` hold resident-district ADM through ADM-24 (SY2022-23) in pre-Act-127 bands (K-6, 7-12; `maps_to_statutory_bands: false`). LT ADM for FY2025 and later needs SY2023-24 onward, so the ADM files cannot be reconciled with the weighting files. The FY28 calculator's own FY24–FY27 ADM columns (DH–DK) were used instead.
- **Early-college phantoms (16 V.S.A. § 946):** not snapshotted. I did not fetch it, to stay within budget and the 30-second rule. The calculator's rule (Early College sheet B26–C30: count EC above 5% of resident 12th graders if enrolled or tuitioned the prior year) is unverified against statute.
- **§ 4013 EL definition** (monitored students, WIDA test-takers only): not snapshotted.
- **FY2025 LTWADM components:** the FY2025 file has only LT ADM, poverty and EL, so FY2025 sparsity, small-school and grade weights, and the total, could not be reproduced per district. Only the statewide totals were tied to the comparison PDF. FY2025 two-year sizing needs SY2022-23 counts.
- **FY2027 grade and poverty-vs-EL split per district:** the FY2027 file publishes only combined columns.
- **Rivendell (interstate) and the "SU-level" SPS column CJ:** not traced.
- **Repo sparsity tool:** I did not re-run it (`tools/src/aoe/sparsity/band-check.ts`). My own recompute is cruder: it does not split villages.
