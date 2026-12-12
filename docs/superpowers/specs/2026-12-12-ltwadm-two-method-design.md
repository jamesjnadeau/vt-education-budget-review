# LTWADM two ways: as AOE computed it, and as the statute says

Status: ready for owner approval (James Nadeau), 2026-12-12. Builder check done; owner chose defaults.
Branch: `model/ltwadm-two-method` (worktree `/workspace/scratch/wt-ltwadm`).

## Why

On 2026-12-11 the Agency of Education said its LTWADM calculation had used a **single
year** of pupils at or below 185 % of the federal poverty level (FPL) and of English
learners (EL), where 16 V.S.A. § 4010 requires the **two-year average** that long-term
membership uses (§ 4001(7)). AOE says the weights themselves (1.03 and 2.49) and every
other category were averaged correctly, and that the error was present in FY25, FY26 and
FY27. AOE has promised a district-level analysis "in the coming weeks", with no date.
Source: `education.vermont.gov/press-release/secretary-saunders-issues-statement-ltwadm-calculation-error`
(fetched 2026-12-12 with `npm run vt:fetch`; copy in `/workspace/scratch/ltwadm/`).

The owner's question for readers is **"what this error may have meant for your tax
rate"**, for every supervisory union and town, not just how much the pupil count moved.

The owner also wants the engine to **keep the way AOE actually computed it** as a
first-class, testable method, to be able to **run the statutory method on past years**,
and to have **both run automatically for every future year**.

## Goals

1. The membership engine can compute weighted long-term membership by either method:
   - `single_year`: poverty and EL counts from the most recent year only (as AOE administered
     FY25–FY27);
   - `two_year`: poverty and EL counts averaged over the same two years as long-term
     membership (the statute).
2. Each fiscal-year parameter file declares which method AOE *administered* that year,
   with a citation. The statute's method stays the statute's. Every run produces both.
3. For **FY2026**, for every district, SU and town: the published LTWADM and rate, the
   rate had the two-year average been used, and the difference.
4. The "as AOE computed it" run reproduces AOE's published FY26 LTWADM for every
   district. That reproduction is a golden test, and the gate for trusting the
   corrected run.
5. FY2025 and FY2027 appear on the page with an honest status rather than a number
   (see Scope by year).
6. A public page explains the error and shows the table; each SU and town page links to
   it with a one-line summary of its own effect.

## Non-goals

- Re-solving the yield, statewide adjustment or excess-spending threshold as though the
  Legislature had known the corrected statewide count. Those are held at the values
  actually enacted for the year (see "The counterfactual" below).
- Modelling how budgets, votes or district decisions would have differed.
- The income-sensitized (household income) side of the homestead tax. v1 shows the
  property-tax rate only; the page says so.
- Anything about the FY28 preliminary counts or AOE's separate concern about falling
  FPL/EL counts in the Fall data collection.

## Anti-goals (fails even if it "works")

- A corrected number shown for a district whose as-AOE-computed run does not reproduce
  AOE's published LTWADM. Then we would be publishing our own rebuild error as AOE's error.
- A blank shown as zero, or a guess shown as a figure. Blocked years say why.
- Copy that asserts anyone was "overcharged" as fact. It is a model of what the statute
  would have produced with every other input held fixed, and AOE's own analysis is pending.
- Removing or overwriting the as-administered figures. They are what bills were based on.

## Scope by year (what the data allows)

The two-year average for fiscal year *N* needs the poverty and EL counts AOE used for
*N* and for *N−1*. What we found (all fetched 2026-12-12, hashes in the intake
provenance to be written):

| Count year used for | Source | Per district? | Check against AOE |
|---|---|---|---|
| FY24 | AOE "for FY24" what-if workbook, `edu-act-173-ag-fy2024-new-act-127-weights-05-01-23.xlsx` (May 2023) | yes | Poverty count 24,962 statewide vs 36,258 (FY25) and 36,734 (FY26): a different poverty measure (pre-Act 127, DCF-sourced). **Not comparable.** |
| FY25 | Redistricting Task Force, AOE response item F.13, file `F.17.-F.18.-District-Level-Data.xlsx` on map.vermont.gov | yes, 122 districts, no suppression | Sums reproduce AOE's FY25 totals as given in AOE's testimony "FY25 Weighting comparison" (Nicole Lee, House Ways and Means, 2024-02-21, legislature.vermont.gov, sha256 b063357…): LT ADM 83,368.11 exactly; econ. disadv. 36,258.06 × 1.03 = 37,345.80 (AOE 37,345.91); EL 1,873.07 × 2.49 = 4,663.94 (AOE 4,663.96). The ~0.1-pupil gaps are AOE rounding each row's weighted amount. FY25 ed spending $1,880,641,427 exactly. The 122 district IDs are identical in FY25 and FY26. |
| FY26 | AOE `FY26 Weighting FINAL summary.xlsx` | yes, every column of the calculation; rows are **towns within districts** (558 rows): counts sit on member-town rows, district rows carry the weighted totals, and each published weighted amount is rounded per row | Statewide LTWADM 142,564.12 = `warehouse/aoe-edspend/fy2026.yaml` statewide pupils |
| FY27 | AOE `FY27 LTWADM.xlsx` (2026-10-22) | yes, but poverty + EL are **one combined weighted column**; 7 of 122 suppressed | Statewide 141,361.77 = Tax Dept. FY27 LTWADM 141,362 |

So:

- **FY2026: in scope, full.** Two-year poverty and EL from FY25 (Task Force) and FY26
  (AOE summary).
- **FY2025: blocked.** It needs FY24 counts on the Act 127 measure; the only FY24 counts
  found use the old measure. Shown as "can't work out yet" with that reason. Unblocks
  if AOE publishes its own FY25 correction or the FY24 counts on the current measure.
- **FY2027: follow-on, not in this build.** Pupil counts are computable now for 115 of
  122 districts (combined column suffices, see below), but the owner has scoped this
  build to past years with full rate data. The method switch makes FY27 a data-only
  addition later.

Statewide effect, as a sanity check (computed from the totals above):
FY26 corrected ≈ 142,564.12 − 332.6 = about 142,231 (−0.23 %); FY27 corrected ≈ −60
(−0.04 %), which agrees with AOE's statement that FY27's statewide change is minimal.

### Why a combined poverty + EL column is enough

Both weights are constant across FY25–FY27 (1.03, 2.49). With weighted amount
W = 1.03·P + 2.49·E, the two-year correction is
1.03·(P̄ − Pₙ) + 2.49·(Ē − Eₙ) = (Wₙ₋₁ − Wₙ) / 2. The engine still works in counts;
this identity is only what makes FY27 (and any year published in combined form)
usable later, and it is a good cross-check on the FY26 numbers.

## Approaches considered

- **A. Adjust AOE's published LTWADM by the correction alone.** Small and traceable, but
  never rebuilds LTWADM, so the "old way" is not kept in the engine. Rejected by the owner.
- **B. Rebuild LTWADM for every district by both methods, in the engine (chosen).** Keeps
  the as-administered method testable forever, makes the statutory method run for any
  year with data, and reproducing AOE's published figure becomes a per-district golden.
  Costlier; any rebuild mismatch must be resolved or flagged before a corrected number
  is shown.
- **C. Wait for AOE's analysis and display it.** Cheap and authoritative, but not a
  parallel calculation and has no date. Kept as a future third column: when AOE
  publishes, the page shows theirs beside ours.

The owner chose **B** ("I want to ensure we keep the old way of doing this, but have a
way to model this new way for old years, and to ensure this is kept going forward").

## Design

### 1. Data intake (new)

Three new intake artifacts, each with `provenance.yaml` (sha256, URL, retrieval date,
retrieval method), following `intake/aoe-edspend/` conventions:

- `intake/aoe-weighting/fy2026/FY26 Weighting FINAL summary.xlsx`
- `intake/aoe-weighting/fy2025/F.17.-F.18.-District-Level-Data.xlsx`. Provenance notes
  that it is AOE's response to Redistricting Task Force item F.13 (the file is linked from
  the viewer under F.13's notes but named for F.17/F.18), and that the link was found in
  the map.vermont.gov viewer with a browser (it is a JS-only page), then fetched with
  `npm run vt:fetch`. The owner approved that one browser use on 2026-12-12.
- `intake/aoe-weighting/fy2027/FY27 LTWADM.xlsx` (imported now so the follow-on is
  data-only; not displayed in this build).

An importer (`npm run weighting:import`, pattern of `edspend:import`) writes
`warehouse/aoe-weighting/fy2025.yaml`, `fy2026.yaml`, `fy2027.yaml`: one record per
district keyed to the registry entity (`ud/...`, `town/...` as in
`warehouse/aoe-edspend`), with the count-year each figure belongs to, LT ADM, poverty
count, EL count (split columns kept as published, e.g. EEE / preK / K-adult in FY25),
and for FY26 every other component and AOE's LTWADM. FY27 records the combined weighted
column and suppression as published. "Do not hand-edit" header, like the other
warehouse records.

The existing town-of-residence subgroup extract (`warehouse/aoe-adm-subgroups/`) is
**not** used: SY24 has no usable poverty or EL counts, and SY25 EL is suppressed in 97
of 258 towns. The AOE weighting files are AOE's own inputs and have neither problem.

### 2. Engine (model/src/membership.ts)

- `MembershipInput` gains per-year poverty and EL counts, aligned with `adm_years`
  (each `AdmYear` gets optional `poverty_185_fpl` and `english_learners`). The existing
  top-level single values remain accepted and mean "one year only", so current goldens
  and the site's model tool keep working unchanged.
- New option `demographic_count_method: 'single_year' | 'two_year'` on the membership
  computation. `two_year` averages poverty and EL over the same window as
  `membership.long_term_membership_years`. A missing count in either year blocks the
  two-year result (no silent fallback to one year).
- Each method's result is a narratable node tree like today's, with plain labels:
  "Pupils in poverty, average of FY2025 and FY2026" vs "Pupils in poverty, FY2026 only
  (how AOE worked it out)".

### 3. Parameters (model/parameters/fy20xx.yaml)

- The statute's rule is already present (`membership.long_term_membership_years: 2`,
  § 4001(7), and the § 4010(d)(2)–(3) weights "each pupil included in long-term
  membership"). A one-line note is added to the poverty and EL weight entries that the
  count is averaged with long-term membership.
- New entry per year: `membership.demographic_counts_as_administered`, value
  `single_year` for FY2025, FY2026 and FY2027, cited to the 2026-12-11 AOE press release
  (`statute: null`; this is a record of practice, not law). FY2028 and later files, when
  created, set `two_year` per the same release. The engine always computes the statutory
  method; it additionally computes the as-administered one whenever this entry says it
  differs.
- **Revised after review (my call):** FY2025 and FY2026 parameter files are
  `status: verified`, and the parser rejects an unverified entry in a verified file. So the
  as-administered record does **not** go in the parameter files. It goes in the new
  `warehouse/aoe-weighting/fy20xx.yaml` records (`counts_as_administered: single_year`,
  citing the press release), which is where a fact about AOE's practice belongs. The
  statutory parameter files are untouched apart from the note above. This replaces the
  `membership.demographic_counts_as_administered` entry described above.

### 4. Rates (existing chain, run twice)

For each FY2026 district:
per weighted pupil = AOE education spending (`warehouse/aoe-edspend/fy2026.yaml`) ÷
LTWADM, then the existing chain: excess-spending test (frozen-base threshold $15,926),
§ 5401(13)(A) spending adjustment with the FY2026 yield, the Act 84 transition decrease
(`warehouse/aoe-act84/fy2025.yaml` × 0.80 ÷ statewide adjustment, rounded as the
goldens do), then each member town's CLA and statewide adjustment
(`warehouse/tax-rates/fy2026.yaml`). Run once with the as-administered LTWADM and once
with the statutory one.

Per-town output: published billed homestead rate (Tax Department), our as-administered
rate, our statutory rate, the difference (statutory − as-administered), and the
difference in dollars per $100,000 of home value. Showing our as-administered rate next
to the published one makes any gap in the rate chain itself visible.

Sparsity and small-school amounts are carried as AOE published them, identical in both
methods (my call): both weights apply to long-term membership, so poverty/EL averaging
cannot move them, and the density and per-school enrollment inputs the engine would need
are not on file (small-school counts are often blank where the weight is not).

Unorganized towns and gores (Buels Gore, Ferdinand, Somerset and others, which AOE counts
on a single year of ADM by statute) get no figure, with that reason (my call).

Where our as-administered town rate differs from the Tax Department's published rate by
more than 0.0001, the row is flagged "our rebuild of the published rate is off by …"; the
difference column is still shown (my call).

"Per $100,000" means $100,000 of **assessed (listed) value**, the base the billed rate is
applied to, as `billOnParcel` uses; the page says so (my call).

Town rate gaps already documented in the goldens (CLA ÷ SA rounding; Williston,
Colchester, Cornwall) apply here too; the difference column is unaffected by them, since
it compares two runs of the same chain.

### 5. The counterfactual

"Had AOE used the two-year average in FY2026, with the yield, statewide adjustment,
excess-spending threshold, Act 84 decreases, CLAs and every district's education
spending exactly as they were." Holding the yield fixed means the corrected rates do
not raise the same Education Fund total; the page says so in plain words. The yield was
set by the Legislature on projections, so re-solving it would be speculation; it is a
non-goal for v1.

### 6. Gate: reproduce before you correct

For each FY2026 district, the as-administered rebuild must match AOE's published LTWADM
within 0.01 pupils (`warehouse/aoe-edspend/fy2026.yaml` and the FY26 summary's own
total). Districts that match get a corrected figure. Districts that don't are listed
with the gap and show "we can't check this one yet" instead of a corrected number. A test asserts the per-district match and the statewide 142,564.12. It reads
`warehouse/aoe-weighting/fy2026.yaml` directly and sits outside `model/goldens/*.yaml`, so 122
districts do not become 122 fixtures or count toward the goldens publication gate (my call).
What "rebuild" takes as input is Open question 1.

### 7. Site

- New page (route builder's call; proposal `/ltwadm-error/`): what happened, in plain
  words at a 5th-grade level per AGENT.md (LTWADM glossed as "the weighted pupil count
  the State uses to set tax rates"), the counterfactual's limits, and a sortable table:
  SU → district → town, with published rate, rate with the two-year average, change,
  and change per $100,000 of home value. FY2025 and FY2027 rows/tabs say why they are
  not shown. A slot for "AOE's own figure" is reserved for when AOE publishes.
- Each SU page and town page gets one line linking to it, e.g. "In FY2026, the State's
  pupil-count mistake moved this town's rate by about 0.4 cents per $100." Only where a
  figure exists.
- Copy says "may have", cites the press release, and links to AOE's promised analysis
  page once it exists.

## What's decided, by whom

| Decision | Decided by |
|---|---|
| Answer "what it may have meant for your tax rate", SUs and towns | owner |
| Approach B: both methods in the engine, kept going forward | owner |
| Years: FY25 and FY26, not FY27 | owner; FY25 turned out blocked by data (above) |
| Open map.vermont.gov in a browser once to find the Task Force file | owner |
| New explainer page plus a line on SU and town pages | proposed, owner approved |
| Hold yield, SA, threshold, Act 84, CLAs, spending fixed | my call |
| Property rate only; income-sensitized side out of v1 | my call |
| Per-year `demographic_counts_as_administered` parameter; statute method always computed | my call |
| Use AOE weighting files, not the town subgroup extract | my call (data) |
| Import FY27 now, display later | my call |
| Show change per $100,000 of home value | my call |
| 0.01-pupil reproduction gate | my call |

## Owner's decisions on the builder-check questions (2026-12-12)

The owner answered "defaults" to all three below. So:

1. The engine takes LT ADM and the grade, sparsity and small-school amounts as AOE
   published them, and computes poverty and EL both ways from the counts. The 0.01-pupil
   gate checks that we read AOE's file correctly.
2. For towns in two districts, the blend weights stay at AOE's published values, both
   district rates are recomputed, and the page says so for those towns.
3. The change column shows the raw change, with a comparison against the statewide shift
   right beside it.

The original questions and options are kept below for the record.

## The questions as asked

1. **What "rebuild" starts from.** There is no raw FY25/FY26 ADM by grade band on file
   (`warehouse/aoe-adm` stops at ADM-24). The FY26 summary gives two-year-average band
   counts and AOE's per-row rounded weighted amounts. The reviewer rebuilt every district
   from counts × weights and found 36 of 122 still more than 0.01 pupils from AOE even
   after copying the per-row rounding (not yet re-run by me).
   - **(default) Rebuild from AOE's published components:** the engine takes LT ADM and the
     grade, sparsity and small-school amounts as AOE published them, and computes poverty
     and EL both ways from the counts. The gate (0.01 per district) then proves we read
     AOE's file correctly, not that we can redo AOE's grade weighting.
   - Get raw FY25/FY26 ADM by band from AOE (records request) and rebuild fully, as the
     original B intended. Slower; FY26 waits on AOE.
   - Rebuild from counts × weights and loosen the gate to, say, 0.5 pupils.
2. **Towns in two districts** (31 towns, e.g. Pownal and Bennington ID in Mt. Anthony UHSD
   and Southwest Vermont UESD). Their rate is a blend of two district rates weighted by the
   town's pupils in each; the correction also moves those weights, and FY25 counts exist
   only per district.
   - **(default) Hold the blend weights at AOE's published values** and recompute only the
     two district rates; the page says so for those towns.
   - Show no figure for those towns.
3. **What the "change" column means.** With the yield held, the statewide pupil count drops
   0.23 %, which nudges almost every rate up; real redistribution between districts sits on
   top of that. (The per-district size of the changes is not yet computed reliably: two
   quick scripts gave inconsistent ranges. The importer's output is the first trusted
   figure, and its sum must equal the statewide −332.6.)
   - **(default) Show both:** the raw change, and the change compared with the statewide
     shift ("more or less than the state as a whole"), with the headline sentence using the
     raw change and the comparison right beside it.
   - Show the raw change only.
   - Show only the change relative to the state.

## Left to the builder

Importer shape and schema file (registry joins: no district ID changed between FY25 and
FY26, so join on `aoe_org_id` as `warehouse/aoe-edspend` does);
page route and component structure; how the reproduction gaps are listed; test layout.
