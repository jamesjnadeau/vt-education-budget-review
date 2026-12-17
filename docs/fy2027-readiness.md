# FY2027 model readiness

What has to be filled in before the pipeline can produce complete FY2027 models — a
town's or district's weighted membership and homestead tax rate, plus the merge/close
scenarios. The engine refuses to emit any figure that traces back to an unverified or
null parameter, so the **hard blockers** gate everything below them: until they close,
no per-district number renders regardless of how much data is collected.

Ordering is by what each item blocks, not by effort. Check an item only when the thing
it names is actually done and `npm run validate` still passes — a checkbox here is a
claim about the world, the same standard the parameter files hold themselves to.

## Hard blockers — the engine computes nothing for FY2027 until these close

- [x] **Resolve the Act 73 contingency and set the prekindergarten weight.** Done: the
  maintainer determined the contingency did not fire, so the pre-repeal weight
  (16 V.S.A. § 4010(d)(1)(A), negative 0.54) governs FY2027 and is verified in
  [`model/parameters/fy2027.yaml`](../model/parameters/fy2027.yaml).

- [ ] **Countersign the FY2027 parameter file.** [`model/parameters/fy2027.yaml`](../model/parameters/fy2027.yaml)
  is `status: draft`. All 27 entries are verified against a snapshot in
  `model/statute/` or a published table in `intake/`; all 24 entries James Nadeau ticked were countersigned 2026-12-07; none read
  "awaiting" now. The three unticked contingent/capital-reserve entries keep their 2026-08 signatures. `status: verified`
  also needs FY2027 golden fixtures (none exist). This is the one remaining hard blocker.

- [x] **`yield.property_dollar_equivalent`** — $9,401, cited to 2026 Acts No. 169 Sec. 1(1); re-cited and countersigned 2026-12-07.

- [x] **`yield.income_dollar_equivalent`** — $12,960, cited to 2026 Acts No. 169 Sec. 1(2); re-cited and countersigned 2026-12-07.

- [x] **`tax.statewide_adjustment`** — 0.7033, from the Department of Taxes' FY2027 rate
  table dated 2026-07-29, on file at `intake/tax-rates/fy2027/` (entered 2026-11-27,
  countersigned 2026-12-07).

- [x] **`foundation.base_amount`** — removed from `fy2027.yaml` on 2026-12-17 at the owner's
  direction (it held the § 4011(b) categorical base, not the foundation base). The § 4001(16)
  base amount, $15,033, is `foundation_formula.base_amount` in
  [`fy2030-foundation.yaml`](../model/parameters/fy2030-foundation.yaml). See
  `docs/foundation-signoff-worksheet.md`, section 2.

- [x] **`foundation.statewide_homestead_rate`** — removed from `fy2027.yaml` on 2026-12-17 at the
  owner's direction. The foundation compare card takes the statewide rate from a box the reader
  fills in, not from a parameter.

## Per-district data inputs — needed to turn the formula into actual numbers

- [ ] **Collect FY2027 membership (ADM) data in the post-Act-127 grade bands.** The
  warehouse holds only ADM-24 ([`warehouse/aoe-adm/adm24.yaml`](../warehouse/aoe-adm/adm24.yaml)),
  and that report publishes pre-Act-127 Elem/SEC bands that **do not reduce** to the
  K-5 / 6-8 / 9-12 bands the weights require. Long-term membership is a two-year average
  whose later year is the current one, so FY2027 needs count-year data not yet collected
  — and [`intake/aoe-adm/source.yaml`](../intake/aoe-adm/source.yaml) only lists reports
  through ADM-25. Download by hand; `education.vermont.gov` returns 403 to automated
  clients.

- [ ] **Acquire and extract the FY2027 SU budgets.** 54 collector configs exist under
  [`collectors/`](../collectors/) but **0 budget documents are collected and 0 warehouse
  budget records exist**. Without a released budget per district there is no spending to
  run the tax math on.

- [ ] **Census land area for the remaining subdivisions** (252 of 256). Needed for the
  district population-density that drives the sparsity and small-school weights.
  `npm run census:import`.

- [ ] **Census population** — the population import needs a Census API key; without it the
  density denominator is incomplete. `npm run census:import` (with key).

- [ ] **Locate the remaining schools in a municipality** (277 of 438).
  [`derived/school-municipality/`](../derived/school-municipality/), `npm run school:municipality`.

- [ ] **Act 84 transition decrease per district.** FY2027 is the 60 percent year of the
  Act 127 tax-rate transition (2024 Acts No. 84, Sec. 3(c)(2), as amended by 2024 Acts No. 183,
  Sec. 16); `tax.transition.phase_out_share` is 0.6 in
  [`fy2027.yaml`](../model/parameters/fy2027.yaml). Each district's FY2025 decrease comes from
  AOE's worksheet in
  [`intake/aoe-guidance/2024-02-08-act-84-tax-rate-discount/`](../intake/aoe-guidance/2024-02-08-act-84-tax-rate-discount/);
  a district not listed is 0. For a district formed, merged or withdrawn since February 2024,
  apply Sec. 3(g) to its predecessors' rows by hand and record the reasoning. Without this input
  the engine reports the district rate as not computable. See
  [`docs/act-127-transition.md`](act-127-transition.md).

## Scenario-modeling inputs — the tool's headline feature

- [x] **Transcribe the Act 170 district groupings.** All twenty are in
  [`registry/groupings.yaml`](../registry/groupings.yaml), each member mapped to a registry
  slug and verified against the act. Still open, and not a transcription task: the merger-study
  facilitators redrew the groups on 2026-09-18 into 18 committees, and the committee rosters
  are not published. See [`intake/vlc-act170/`](../intake/vlc-act170/).

- [ ] **Small/sparse statutory values** — every statutory value in
  [`model/parameters/fy2030-small-sparse.yaml`](../model/parameters/fy2030-small-sparse.yaml)
  was read from Act 170 of 2026 Sec. 29 (16 V.S.A. § 4019) on 2026-11-22 and is verified, with
  the stacking rule (additive) on James Nadeau's reading. James Nadeau countersigned the 16
  enacted-text parameters on 2026-11-22; the 12 `framework.*` parameters stay unverified (see
  the next item). The grants implement in 2029-30 only if the Act 73
  Sec. 70(f)(1) conditions are met, and are **not required for the core FY2027 tax model**.
  The screens now run for 282 schools. Struck-through text does not carry into the signed bill, so the
  extracted text of Sec. 70(f)(1) is taken as the enacted wording (James Nadeau, 2026-11-22). Open: the population series (§ 4019(a)(4) says July 1 of the year of determination).

- [ ] **Save the State Board small/sparse framework as a hashed intake artifact.** The
  proposed-framework values carry numbers but are `is_law: false` and unverified until the
  2025-12-17 committee presentation is saved into
  `intake/sbe/2025-12-17-small-sparse-framework/`. (AOE has published no "by necessity"
  determinations because the rules are not yet written — that is the State's position, not
  a repo gap.)

- [ ] **Link the combiner to the small/sparse page.** On `/combiner/`, point from the
  small-school fieldset and from each picked district's school list to `/small-sparse/`, and
  from that page back to the combiner, so a reader moving between the two sees that the
  combiner's tax-weight small-school rule (§ 4010) and the § 4019 grant test are separate
  questions. Not done: the combiner now lists each picked district's schools and prefills
  density from Census figures, but has no link to the grant page.

- [ ] **Small/sparse golden from a real school.** Take one or two schools whose average
  grade size James Nadeau has calculated for the State, and encode their enrollment, grade
  span and published result as a golden under `model/goldens/small-sparse/`. The engine's
  arithmetic is not yet checked against anything outside this project.

## Quality gate that unlocks `verified`

- [ ] **Add at least one golden fixture reproducing a published state figure.**
  [`model/src/goldens.test.ts`](../model/src/goldens.test.ts) fails if a parameter file
  claims `verified` while `model/goldens/` is empty (the small-sparse goldens do not
  count). Checking citations by eye and reproducing the state's published numbers are
  different claims, and the second is the one the site's credibility rests on.

---

The Act 73 contingency, the yield-act figures and the statewide adjustment are closed. The
remaining gate is the **human countersignature** of `fy2027.yaml`. None of the per-district
numbers render as published figures until it closes; the groupings are what make the merge/close scenarios work on top of them.
