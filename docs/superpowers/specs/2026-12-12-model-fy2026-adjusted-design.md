# /model: a "FY2026 (adjusted)" option — short design

Status: approved by the owner in chat, 2026-12-12. Builds on
`2026-12-12-ltwadm-two-method-design.md` (PR #128).

## Intent

AOE said on 2026-12-11 that its FY2026 LTWADM used one year of poverty
(185% FPL) and English-learner counts where the law asks for a two-year
average. The `/ltwadm-error/` page shows the effect town by town. The owner
wants the `/model` what-if tool to let a reader run FY2026 both ways for
one district and see the difference: "what the 2026 calculation would have
been with the correct averaging done."

## Goals

- A picker option "Live: FY2026 (adjusted)", right under FY2026, using the
  FY2026 parameter file.
- In adjusted mode, poverty and English-learner counts are asked for twice,
  FY2025 and FY2026, and the engine averages them (existing
  `demographic_count_method: 'two_year'` path with per-year counts on
  `adm_years`).
- Loading a district in FY2026 or FY2026 (adjusted) fills AOE's own counts
  from `warehouse/aoe-weighting` (ticked), so the two options differ only by
  the averaging. Owner decision ("yes"): plain FY2026 also switches from the
  lunch-count estimate to AOE's exact one-year count.
- A notice in adjusted mode: this is not the rate the State set; link to
  `/ltwadm-error/`.
- Share links and analytics carry the adjusted mode.

## Non-goals

- No adjusted option for FY2025 (no FY2024 counts on the same measure) or
  FY2027 (only combined counts published).
- FY2025 and FY2027 keep the lunch-count prefill (my call; owner may ask to
  switch FY2025 to AOE counts later).
- No engine change. No change to grade counts, spending, CLA or density.

## Anti-goals

- Silently falling back to one year when a prior-year box is blank. The
  engine already blocks with a missing-input note; keep it.
- Presenting the adjusted rate as the State's rate.

## Approaches considered

1. **Picker option (chosen).** One clearly named choice; matches how readers
   already pick a year.
2. A "count the way the law says" checkbox for every year. Only FY2026 has the
   data, so it would be a checkbox that only works for one year.
3. A separate page. Duplicates the tool.

## Decisions (mine unless marked)

- Mode value `2026-adjusted`; one pure helper `parseMode` replaces the
  scattered `Number(modeSelect.value)` reads.
- New generated file `site/src/generated/aoe-counts.json`
  (`{ source, years: { "2025": {entity: {poverty_185_fpl, english_learners}}, "2026": … } }`),
  built from the warehouse weighting records. The combiner data is not
  touched (another page uses it).
- An SU sums the counts of its member districts that have an AOE row; the
  note names any member without one (measured: 47 of 52 SUs have every
  member; the other 5 miss only towns with no pupils of their own, e.g.
  Glastenbury, Averill, or out-of-state members). With no member row at all,
  the SU keeps the old lunch-count suggestion.
- New inputs `econ-prior`, `el-prior` (share params `econ_prior`, `el_prior`),
  shown only in adjusted mode. In adjusted mode the existing `econ`/`el`
  boxes are labelled FY2026.
- Loading a district while in adjusted mode keeps adjusted mode when the
  district's year is 2026.
- In adjusted mode the "AOE published N" comparison under weighted
  membership is replaced by a line saying AOE's figure used one year.
- The district-inputs blocker matcher learns the new two-year labels so a
  blank box still points at the right field.

## Left to the builder

Exact copy (5th-grade level per AGENT.md), CSS for the hidden rows.
