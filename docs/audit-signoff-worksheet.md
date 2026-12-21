# Audit sign-off worksheet: E7, C4 and D4

Prepared 2026-12-20 for James Nadeau from the merged audit (`docs/law-and-aoe-audit/README.md`, findings E7, C4 and D4, and the appendices `tax-findings.md` and `foundation-findings.md`). **Nothing here is signed.** No parameter file was edited. Every box is empty until you tick it.

One file, not three: the three items are small and independent, but they share one review sitting and one sign-off phrase. Each item has its own boxes, so you can tick one and leave the others.

## Review log (read this first)

| | E7 | C4 | D4 |
|---|---|---|---|
| **What it is** | Three entries in `model/parameters/fy2026.yaml` (a `status: verified` file) carry your 2026-08-01 signature and the right values (1.703, 8,596, 12,172), but their quotes still say the value was "Left null rather than assumed" or "has not been transcribed here". | 17 statutory entries in `model/parameters/fy2030-small-sparse.yaml` say `contingent: false`. 16 of them come from 16 V.S.A. § 4019 (Act 170 Sec. 29), which only takes effect on July 1, 2029 if the Act 73 Sec. 70(f)(1) conditions are met. | The sparse-school density test on `/small-sparse/` divides the **2020 Census count** by land area. AOE's State Board sparsity file divides the **July 1, 2024 estimate** by land area. The law names no series. |
| **Kind of decision** | Re-cite and re-sign (a signature). | Mark contingent and re-sign (a signature). | A reading (which series to use). No value changes and no signature. |
| **What a tick does** | I replace that entry's `statute`, `session_law`, `source_url` and `quote` with the text below, add a `structural_note` keeping the old text and signer, and write `verified_by: James Nadeau` with the date you sign. | For the four number entries: `contingent: true` plus a one-point range (low = high = central = the value) and a basis line, then `verified_by: James Nadeau` and the date. The text entries cannot be flipped without an engine change (see C4). | I record your choice in the `population_series` entry's `structural_note` and in `docs/follow-ups.md`. Any page or build change goes in its own PR. |
| **What changes on the site** | One wording change in the wizard: the "from the law" citation beside the property yield on the FY2026 State-figure step reads "32 V.S.A. § 5402b(b); definition at § 5401(15)" instead of "32 V.S.A. § 5401(15)". No number changes. | A "contingent" tag appears beside 3157, 1954, 12 and 55 in the small/sparse table on `/methodology/`. Nothing else renders differently (checked by building the site both ways). No school's screen result changes. | (a) nothing. (b) Newport Town School and Albert Bridge School stop showing as sparse candidates. (c) one more column and a mark on those two schools. |
| **What changes in tests** | `site/src/scripts/wizard/math-baseline.test.ts` fails and needs a proven re-pin (dry run done: new hash below). Nothing else fails. | Nothing fails (full run with the flip). | (b) needs `sparsity-pages-text.test.ts` updates and a tools change; (a) and (c) little or none. |
| **Not checked** | Whether the Tax Department's FY2026 rate tables print the same three figures (the act is the citation of record). I did not re-download the act: the snapshot is in the repo, and a copy fetched on 2026-11-28 hashes to the SHA-256 in its header. | Whether the Sec. 70(f)(1) conditions have been met (they had not been confirmed when the file was written). The quotes on the 17 entries are unchanged by this; I re-checked them: 17 of 17 are word for word in the Act 170 text. | Why Newport town's Census estimate climbs 53% from 2020 to 2024. Which year AOE will use for "the year of determination". Villages as their own "sparse area". |

All 17 quotes in this worksheet were checked word for word against their files by `/workspace/scratch/aso/quote-check.mjs` (curly quotes and dashes normalized, whitespace collapsed; both "found in the file" and "found inside the stated lines"). A negative control (one digit changed in a yield) fails as it should. Line numbers come from `grep -n`.

---

## E7. Re-cite three stale quotes in `fy2026.yaml`

**The finding.** The values are right; the quotes are not. Each quote is a note written before the FY2026 yield act was read, and it still says so:

| Entry | YAML line (key / stale quote) | Value | What the quote says now |
|---|---|---|---|
| `tax.nonhomestead_base_rate` | 345 / 358 | 1.703 | the codified § 5402(a)(1) text ("$1.59 per $100.00 divided by the statewide adjustment") and "Left null rather than assumed: read it off the FY2026 yield act" |
| `yield.property_dollar_equivalent` | 445 / 456 | 8596 | the § 5401(15) definition and "The FY2026 amount was set by the FY2026 yield act and has not been transcribed here" |
| `yield.income_dollar_equivalent` | 462 / 473 | 12172 | the § 5401(16) definition and "The FY2026 amount was set by the FY2026 yield act and has not been transcribed here" |

**The source.** 2025 Acts and Resolves No. 24 (H.491), the FY2026 yield act, Sec. 1. It is already snapshotted at `model/statute/2026-11-28/act-2025-024-secs-1-3.txt` (header: retrieved 2026-11-28, SHA-256 `6b667124…9de2dc8`). No new fetch was needed: a copy of the PDF fetched with `npm run vt:fetch` on 2026-11-28 is still in `/workspace/scratch/vtfetch/` and hashes to the same SHA-256, and each quoted sentence is also found word for word in that PDF's text. I rendered page 1: all of Sec. 1 is underlined (new text) and nothing is struck. Sec. 3 makes the act effective July 1, 2025:

> Sec. 3. EFFECTIVE DATE This act shall take effect on July 1, 2025.

<sub>`model/statute/2026-11-28/act-2025-024-secs-1-3.txt`, lines 42–43. Checked word for word by script.</sub>

**How the replacement is built.** It follows the FY2027 file, which you re-cited the same way on 2026-12-07 (`fy2027.yaml`, `yield.*` and `tax.nonhomestead_base_rate`). The quote is the act's words, then a pointer to the snapshot lines. The `structural_note` keeps the old citation and your 2026-08-01 signature on record.

**What re-citing does to the file.** Re-citing changes the quoted text, so your old signature no longer covers it. `fy2026.yaml` is `status: verified`, and the loader refuses a verified file with any unsigned entry. So each "replace" box below both re-cites **and** signs, in the same commit. The file stays `status: verified` only because every re-cited entry is re-signed in that same change; I will never re-cite one and leave it awaiting. (I dry-ran the change: the edited file loads, `npm run params` still reports FY2026 25/25 verified.)

**The wizard test.** The wizard prints each entry's `statute` beside the value, and `site/src/scripts/wizard/math-baseline.test.ts` hashes that markup. Dry run, with the three blocks below applied:

- The current file's markup hashes to the pinned value (`f4e9a930…`), so the dump is the same one the test takes.
- With the change, 7 of 414 parts differ: the State-figure step of the seven "FY2026 file" scenarios. Every difference is the property yield's citation, 21 times: "32 V.S.A. § 5401(15) (Vermont law, title 32, section 5401)" becomes "32 V.S.A. § 5402b(b); definition at § 5401(15) (Vermont law, title 32, section 5402)". Nothing else moves. The nonhomestead rate and the income yield are not printed in the wizard.
- New hash: `301e80dec447ec7cbc9c9a4c1c547ff7a2dceb01b7fe54c299c8e93d52226c2c`. The signing commit re-pins it with a comment saying why, as the 2026-12-19 re-pin did.
- A full `npx vitest run` with the change: 1 failure (that test), 5,247 passed.

**Docs that would change with it:** the E7 row in `docs/law-and-aoe-audit/README.md` and the line in `tax-findings.md`; section 4 of `docs/yield-year-signoff-worksheet.md` (its two FY2026 boxes); the FY2026 paragraph in `docs/fy2027-signoff-worksheet.md` (line 45); a sign-off line in `docs/fy2026-signoff-worksheet.md` (not regenerated, so your hand edits stay).

### E7.1 `tax.nonhomestead_base_rate` = 1.703

Act text (two parts, joined with " ... "):

> For fiscal year 2026 only:

<sub>`model/statute/2026-11-28/act-2025-024-secs-1-3.txt`, line 20. Checked word for word by script.</sub>

> (3) Notwithstanding 32 V.S.A. § 5402(a)(1) and any other provision of law to the contrary, the nonhomestead property tax rate shall be $1.703 per $100.00 of equalized education property value.

<sub>`model/statute/2026-11-28/act-2025-024-secs-1-3.txt`, lines 25–27. Checked word for word by script.</sub>

Proposed YAML (the date is the day you sign):

```yaml
  tax.nonhomestead_base_rate:
    value: 1.703
    # unit, description, applies_to unchanged
    structural_note: >-
      Re-cited YYYY-MM-DD. The citation used to be the codified § 5402(a)(1)
      text ("$1.59 per $100.00 divided by the statewide adjustment") and "Left
      null rather than assumed: read it off the FY2026 yield act", signed by
      James Nadeau 2026-08-01. The value was already 1.703; the source is the
      FY2026 yield act, 2025 Acts and Resolves No. 24, Sec. 1(3). The old
      signature was dropped because the quoted text changed; James Nadeau
      re-read and signed YYYY-MM-DD.
    citation:
      statute: "2025 Acts and Resolves No. 24 (H.491), Sec. 1(3), overriding 32 V.S.A. § 5402(a)(1)"
      session_law: "2025 Acts and Resolves No. 24 (H.491), Sec. 1(3), eff. July 1, 2025 (Sec. 3)"
      source_url: "https://legislature.vermont.gov/Documents/2026/Docs/ACTS/ACT024/ACT024%20As%20Enacted.pdf"
      quote: >-
        For fiscal year 2026 only: ... (3) Notwithstanding 32 V.S.A. §
        5402(a)(1) and any other provision of law to the contrary, the
        nonhomestead property tax rate shall be $1.703 per $100.00 of equalized
        education property value. (Snapshot:
        model/statute/2026-11-28/act-2025-024-secs-1-3.txt, lines 20 and 25-27.)
      verified: true
      verified_date: "YYYY-MM-DD"
      verified_by: James Nadeau
```

Changes: `statute` "32 V.S.A. § 5402(a)(1)" → "2025 Acts and Resolves No. 24 (H.491), Sec. 1(3), overriding 32 V.S.A. § 5402(a)(1)"; `session_law` null → "2025 Acts and Resolves No. 24 (H.491), Sec. 1(3), eff. July 1, 2025 (Sec. 3)"; `source_url` → the act PDF; the quote → the act's words.

- [X] **E7.1 Replace the citation as proposed and sign as me**
- [ ] **E7.1 Leave as is** (the stale quote stays under your 2026-08-01 signature)

### E7.2 `yield.property_dollar_equivalent` = 8596

Act text (one passage):

> For fiscal year 2026 only: (1) Pursuant to 32 V.S.A. § 5402b(b), the property dollar equivalent yield shall be $8,596.00.

<sub>`model/statute/2026-11-28/act-2025-024-secs-1-3.txt`, lines 20–22. Checked word for word by script.</sub>

Proposed YAML (the date is the day you sign):

```yaml
  yield.property_dollar_equivalent:
    value: 8596
    # unit, description, applies_to unchanged
    structural_note: >-
      Re-cited YYYY-MM-DD. The citation used to be the § 5401(15) definition and
      "The FY2026 amount was set by the FY2026 yield act and has not been
      transcribed here", signed by James Nadeau 2026-08-01. The value was
      already 8596; the source is the FY2026 yield act, 2025 Acts and Resolves
      No. 24, Sec. 1(1). The old signature was dropped because the quoted text
      changed; James Nadeau re-read and signed YYYY-MM-DD.
    citation:
      statute: "32 V.S.A. § 5402b(b); definition at § 5401(15)"
      session_law: "2025 Acts and Resolves No. 24 (H.491), Sec. 1(1), eff. July 1, 2025 (Sec. 3)"
      source_url: "https://legislature.vermont.gov/Documents/2026/Docs/ACTS/ACT024/ACT024%20As%20Enacted.pdf"
      quote: >-
        For fiscal year 2026 only: (1) Pursuant to 32 V.S.A. § 5402b(b), the
        property dollar equivalent yield shall be $8,596.00. (Snapshot:
        model/statute/2026-11-28/act-2025-024-secs-1-3.txt, lines 20-22.)
      verified: true
      verified_date: "YYYY-MM-DD"
      verified_by: James Nadeau
```

Changes: `statute` "32 V.S.A. § 5401(15)" → "32 V.S.A. § 5402b(b); definition at § 5401(15)"; `session_law` null → "2025 Acts and Resolves No. 24 (H.491), Sec. 1(1), eff. July 1, 2025 (Sec. 3)"; `source_url` → the act PDF; the quote → the act's words.

- [X] **E7.2 Replace the citation as proposed and sign as me**
- [ ] **E7.2 Leave as is** (the stale quote stays under your 2026-08-01 signature)

### E7.3 `yield.income_dollar_equivalent` = 12172

Act text (two parts, joined with " ... "):

> For fiscal year 2026 only:

<sub>`model/statute/2026-11-28/act-2025-024-secs-1-3.txt`, line 20. Checked word for word by script.</sub>

> (2) Pursuant to 32 V.S.A. § 5402b(b), the income dollar equivalent yield shall be $12,172.00.

<sub>`model/statute/2026-11-28/act-2025-024-secs-1-3.txt`, lines 23–24. Checked word for word by script.</sub>

Proposed YAML (the date is the day you sign):

```yaml
  yield.income_dollar_equivalent:
    value: 12172
    # unit, description, applies_to unchanged
    structural_note: >-
      Re-cited YYYY-MM-DD. The citation used to be the § 5401(16) definition and
      "The FY2026 amount was set by the FY2026 yield act and has not been
      transcribed here", signed by James Nadeau 2026-08-01. The value was
      already 12172; the source is the FY2026 yield act, 2025 Acts and Resolves
      No. 24, Sec. 1(2). The old signature was dropped because the quoted text
      changed; James Nadeau re-read and signed YYYY-MM-DD.
    citation:
      statute: "32 V.S.A. § 5402b(b); definition at § 5401(16)"
      session_law: "2025 Acts and Resolves No. 24 (H.491), Sec. 1(2), eff. July 1, 2025 (Sec. 3)"
      source_url: "https://legislature.vermont.gov/Documents/2026/Docs/ACTS/ACT024/ACT024%20As%20Enacted.pdf"
      quote: >-
        For fiscal year 2026 only: ... (2) Pursuant to 32 V.S.A. § 5402b(b), the
        income dollar equivalent yield shall be $12,172.00. (Snapshot:
        model/statute/2026-11-28/act-2025-024-secs-1-3.txt, lines 20 and 23-24.)
      verified: true
      verified_date: "YYYY-MM-DD"
      verified_by: James Nadeau
```

Changes: `statute` "32 V.S.A. § 5401(16)" → "32 V.S.A. § 5402b(b); definition at § 5401(16)"; `session_law` null → "2025 Acts and Resolves No. 24 (H.491), Sec. 1(2), eff. July 1, 2025 (Sec. 3)"; `source_url` → the act PDF; the quote → the act's words.

- [X] **E7.3 Replace the citation as proposed and sign as me**
- [ ] **E7.3 Leave as is** (the stale quote stays under your 2026-08-01 signature)

### E7.4 Housekeeping in the same file (no signature involved)

The header comment (line 28, "Still outstanding ... the annually set amounts") and the `note:` (lines 38-39, "should be filled in from the FY2026 yield act ... Awaiting human countersignature") are stale whatever you pick above: every entry already carries your name. The `note:` is built into the page data of `/model/`, `/model/foundation/`, `/combiner/` and their report pages (checked in the built site). I would rewrite both to say the yields and the nonhomestead rate come from 2025 Acts No. 24, Sec. 1, and that the file is countersigned. I have not dry-run this one against the page tests.

- [X] **E7.4 Refresh the stale header comment and note**
- [ ] **E7.4 Leave them**

---

## C4. Mark the § 4019 small/sparse entries contingent

**The finding.** All 17 statutory entries in `model/parameters/fy2030-small-sparse.yaml` say `contingent: false`, though the file's own header says § 4019 starts only if conditions are met. The foundation file (`fy2030-foundation.yaml`) marks its 21 entries `contingent: true` for the same reason. They carry "automated read ... countersigned by James Nadeau, 2026-11-22".

**When § 4019 takes effect.** Act 170 Sec. 86 (effective dates) opens:

> Sec. 86. EFFECTIVE DATES This act shall take effect on July 1, 2026, except as follows:

<sub>`intake/vt-legislature/2026-acts/ACT170 As Enacted.txt`, lines 7223–7225. Checked word for word by script.</sub>

and lists § 4019 (Sec. 29) among the contingent sections:

> (6) Sec. 24 (16 V.S.A. § 828(e)), Sec. 29 (16 V.S.A. § 4019), Secs. 58 and 59 (tax classifications), Sec. 64 (homestead definition), Sec. 74 (legacy debt aid), Sec. 76 (education payments), Sec. 77 (supplemental district spending definition), and Secs. 80–82 (foundation formula transitions) shall take effect on July 1, 2029, provided that the conditions under 2025 Acts and Resolves No. 73, Sec. 70(f)(1), as amended by this act, have been met.

<sub>`intake/vt-legislature/2026-acts/ACT170 As Enacted.txt`, lines 7265–7275. Checked word for word by script.</sub>

**The conditions: Act 73 Sec. 70(f)(1), as amended by Act 170 Sec. 18.**

> Sec. 18. 2025 Acts and Resolves No. 73, Sec. 70 is amended to read: Sec. 70. EFFECTIVE DATES

<sub>`intake/vt-legislature/2026-acts/ACT170 As Enacted.txt`, lines 2393–2395. Checked word for word by script.</sub>

`pdftotext` merges struck and inserted words. The opening sentence as the text file prints it (struck words included):

> (f)(1) The following sections enumerated in subdivision (2) of this subsection shall take effect on July 1, 2028 2029, provided that the new school districts contemplated by this act have assumed responsibility for the education of all resident students and that the expert tasked with developing a cost-factor foundation formula has provided to the General Assembly the report pursuant to Sec. 45a to provide the General Assembly an opportunity to enact legislation in consideration of the report following conditions have been met:

<sub>`intake/vt-legislature/2026-acts/ACT170 As Enacted.txt`, lines 2403–2419 (crosses a page break; the page header and footer lines are left out). Checked word for word by script.</sub>

I rendered PDF pages 50 and 51. Struck: "following" (the first one), "2028", and "new school districts contemplated by this act have assumed responsibility ... in consideration of the report". Underlined (new): "(1)", "enumerated in subdivision (2) of this subsection", "2029" and "following conditions have been met:". So as amended it reads: *"(f)(1) The sections enumerated in subdivision (2) of this subsection shall take effect on July 1, 2029, provided that the following conditions have been met:"* (that sentence is my reading of the struck and underlined words, not a quote). The conditions are all new text:

> (A) the General Assembly has received the following reports: (i) the foundation formula report submitted pursuant to Sec. 45a of this act; and (ii) the facilitator report on the results of the merger committee process submitted pursuant to Sec. 15 of legislation enacted by the General Assembly in 2026 that requires each school board to participate in a merger committee to study the advisability of forming a unified union school district; and (B) legislation has been enacted that expresses clear legislative intent to satisfy this condition by addressing: (i) each of the following components of the report submitted pursuant to Sec. 45a of this act: CTE, special education funding, sparsity measures, empirically supported secondary student weighting, and geographic cost differences; (ii) the implementation of a pre-K funding mechanism; and (iii) measures for satisfying legacy collective bargaining agreements and capital indebtedness held by school districts.

<sub>`intake/vt-legislature/2026-acts/ACT170 As Enacted.txt`, lines 2421–2453. Checked word for word by script.</sub>

**The loader rule.** `model/src/parameters/parse.ts` (line 165) refuses an entry that is `contingent: true` and holds a value but no `range`, and a `range` must have numeric `low` and `high` (line 64) and a `basis`. A number the law fixes but that only starts on a contingency therefore gets a one-point range: `low` = `high` = `central` = the value, with a basis line saying the law fixes it. The engine treats low = high as no range (it never shows a band). I dry-ran every entry through the real parser:

- the four **number** entries load with a one-point range;
- the twelve **text** entries (for example `two_year_average`, `lt`, `land_area`) are refused when marked contingent, with or without a range, because a text value cannot have a numeric range. Flipping them needs a loader change first (for example: a contingent text value needs no range, since it cannot pretend to be a precise estimate). That is engine work for its own PR, not part of this sign-off.

**The entries, by script** (`node` + `yaml` over the file; the YAML line is the key's line):

| # | Entry | YAML line | Value | Section | Contingent under Sec. 86? | Can the loader take `contingent: true`? |
|---|---|---|---|---|---|---|
| 1 | `statutory.grants.small_school.per_pupil` | 92 | 3157 | § 4019(b) | yes, Sec. 86(6) | yes, with a one-point range |
| 2 | `statutory.grants.small_school.pupil_count_basis` | 111 | `two_year_average` | § 4019(b), (a)(6) | yes, Sec. 86(6) | no, not without a loader change |
| 3 | `statutory.grants.small_school.inflation_index` | 144 | `nipa_state_local_government_implicit_price_deflator` | § 4019(d) | yes, Sec. 86(6) | no, not without a loader change |
| 4 | `statutory.grants.sparse_school.per_pupil` | 173 | 1954 | § 4019(c) | yes, Sec. 86(6) | yes, with a one-point range |
| 5 | `statutory.grants.sparse_school.pupil_count_basis` | 192 | `two_year_average` | § 4019(c), (a)(6) | yes, Sec. 86(6) | no, not without a loader change |
| 6 | `statutory.grants.sparse_school.inflation_index` | 220 | `nipa_state_local_government_implicit_price_deflator` | § 4019(d) | yes, Sec. 86(6) | no, not without a loader change |
| 7 | `statutory.grants.stacking_rule` | 244 | `additive` | § 4019(b), (c) | yes, Sec. 86(6) | no, not without a loader change |
| 8 | `statutory.screens.small_enrollment.threshold` | 279 | 12 | § 4019(a)(3)(A) | yes, Sec. 86(6) | yes, with a one-point range |
| 9 | `statutory.screens.small_enrollment.comparator` | 298 | `lt` | § 4019(a)(3)(A) | yes, Sec. 86(6) | no, not without a loader change |
| 10 | `statutory.screens.small_enrollment.basis` | 323 | `two_year_average` | § 4019(a)(1) | yes, Sec. 86(6) | no, not without a loader change |
| 11 | `statutory.screens.sparse_density.threshold` | 348 | 55 | § 4019(a)(4) | yes, Sec. 86(6) | yes, with a one-point range |
| 12 | `statutory.screens.sparse_density.comparator` | 367 | `lt` | § 4019(a)(4) | yes, Sec. 86(6) | no, not without a loader change |
| 13 | `statutory.screens.sparse_density.geography` | 386 | `municipality_of_school_location` | § 4019(a)(5)(A) | yes, Sec. 86(6) | no, not without a loader change |
| 14 | `statutory.screens.sparse_density.area_measure` | 414 | `land_area` | § 4019(a)(4) | yes, Sec. 86(6) | no, not without a loader change |
| 15 | `statutory.screens.sparse_density.population_series` | 440 | `unspecified_in_statute` | § 4019(a)(4) | yes, Sec. 86(6) | no, not without a loader change |
| 16 | `statutory.determination.authority` | 480 | `agency_of_education_annually` | § 4019(a)(3)(B), (a)(5)(B) | yes, Sec. 86(6) | no, not without a loader change |
| 17 | `statutory.determination.rules_due_date` | 499 | `2027-03-31` | Act 170 Sec. 26 | **no**: Sec. 26 is not in any exception, so it took effect July 1, 2026 | n/a (leave false) |

`statutory.determination.rules_due_date` (2027-03-31) is right as `contingent: false`. Its source is Sec. 26, which is in force now:

> Sec. 26. SMALL AND SPARSE SCHOOLS; STATE BOARD OF EDUCATION; EDUCATION QUALITY STANDARDS; RULEMAKING The State Board of Education shall, unless extended by the Legislative Committee on Administrative Rules, adopt updates to Agency of Education, State Board Rule 2000 Education Quality Standards (CVR 22-000-003) to establish criteria for identifying schools as small by necessity or sparse by necessity, or both, pursuant to 3 V.S.A. § 843 on or before March 31, 2027.

<sub>`intake/vt-legislature/2026-acts/ACT170 As Enacted.txt`, lines 3104–3124. Checked word for word by script.</sub>

**What changes if the four number entries are flipped** (dry run: edited the file, ran `npm run validate`, `npm run build:data`, built the site before and after, and ran the full test suite):

- `npm run validate`: 0 errors (the same 1 warning as today, for the two unsigned framework open questions).
- Generated data: in `parameters.json` the four entries gain `contingent: true` and the range. In `small-sparse.json` every located school's `enrollment_status` and `density_status` (275 each) go from `ok` to `contingent`. No page reads those two fields. Every school's screen result (`small_screen_met`, `sparse_screen_met`) is unchanged. Grant amounts stay blank as now ("Eligibility is undetermined").
- Built pages: only `/methodology/` shows something new, a "contingent" tag under 3157, 1954, 12 and 55 in the small/sparse table. `/small-sparse/` and `/methodology/small-sparse/` are byte-for-byte the same. `/model/`, `/model/foundation/`, `/combiner/` and the two report pages embed the parameter data, so their files differ, but nothing on them reads this set.
- Tests: none fail because of the flip. (Two unrelated tests timed out under load in the full run, `tools/src/bea/parse.test.ts` and `tools/src/changelog-git.test.ts`, and pass when run alone.)
- One sentence on `/methodology/` (`site/src/pages/methodology/index.astro`, about line 286) says a contingent number "holds no value at all". It already makes an exception for the foundation table; the signing PR would widen that exception to the small/sparse grants so the page does not contradict its own table.

The one-point range block the signing commit would add to each of the four (shown for the small-school grant):

```yaml
    contingent: true
    range:
      low: 3157
      high: 3157
      central: 3157
      basis: >-
        The law fixes this figure, so the range is one point (low equals high).
        The parser requires a range on any contingent value; this value is
        contingent because 16 V.S.A. § 4019 (2026 Acts and Resolves No. 170,
        Sec. 29) takes effect on July 1, 2029 only if the conditions in 2025
        Acts and Resolves No. 73, Sec. 70(f)(1), as amended by 2026 Acts and
        Resolves No. 170, Sec. 18, are met (Act 170, Sec. 86(6)).
```

**C3, for the record.** § 4019(d) adjusts both grant amounts for inflation every year:

> (d) Inflationary adjustment. Each dollar amount under subsections (b) and (c) of this section shall be adjusted for inflation annually on or before November 15 by the Secretary. As used in this subsection, “adjusted for inflation” means adjusting the dollar amount by the National Income and Product Accounts (NIPA) implicit price deflator for state and local government consumption expenditures and gross investment published by the U.S. Department of Commerce, Bureau of Economic Analysis, from fiscal year 2025 through the fiscal year for which the amount is being determined, and rounding upward to the nearest whole dollar amount.

<sub>`intake/vt-legislature/2026-acts/ACT170 As Enacted.txt`, lines 3473–3489. Checked word for word by script.</sub>

Since #176 the site labels $3,157 and $1,954 as FY2025 dollars before that adjustment, on `/methodology/` and `/methodology/small-sparse/`. The engine still does not apply it. Marking the entries contingent does not change that.

### C4 boxes

**C4.1 The four number entries** (`statutory.grants.small_school.per_pupil` 3157, `statutory.grants.sparse_school.per_pupil` 1954, `statutory.screens.small_enrollment.threshold` 12, `statutory.screens.sparse_density.threshold` 55):

- [X] **C4.1 Mark all four contingent with a one-point range and re-sign them as me**
- [ ] **C4.1 Leave them `contingent: false`.** Why: ______

If you want only some of the four, tick the first box and strike the ones to leave out.

**C4.2 The twelve text entries** (rows marked "no, not without a loader change"):

- [X] **C4.2 Leave them `contingent: false` for now, and say in the file's header comment that they are contingent with § 4019 but the loader cannot mark a text value contingent** *(recommended: nothing reads `contingent` on these, and the header and page text already say § 4019 starts only if the conditions are met)*
- [ ] **C4.2 Change the loader first (its own PR), then mark them contingent and re-sign them as me**

**C4.3 `statutory.determination.rules_due_date`:**

- [X] **C4.3 Leave it `contingent: false`** *(recommended: Sec. 26 is in force)*
- [ ] **C4.3 Something else:** ______

---

## D4. Which population count the sparse-school test uses

**This is a reading, not a value.** `statutory.screens.sparse_density.population_series` stays `unspecified_in_statute` (signed 2026-11-22) whatever you pick. The choice lives in the build: `tools/src/cli/build-data.ts` line 413, `populationSeries: 'decennial_2020'`.

**What the law says.** § 4019(a)(4) (not (a)(3), which defines "small school"):

> (4) “Sparse area” means a city, town, or incorporated village where the number of persons per square mile residing within the land area of the geographic boundaries of the city, town, or incorporated village as of July 1 of the year of determination is fewer than 55 persons.

<sub>`intake/vt-legislature/2026-acts/ACT170 As Enacted.txt`, lines 3428–3434. Checked word for word by script.</sub>

It names a date ("as of July 1 of the year of determination") but no Census product. July 1 is the reference date of the Census Bureau's yearly estimates; the 2020 count is as of April 1. "Best available U.S. Census data" appears in today's § 4010 for the sparsity **weights**, not in § 4019:

> (2)(A) Identify all school districts that have low population density, measured by the number of persons per square mile residing within the land area of the geographic boundaries of the district as of July 1 of the year of determination, equaling:

<sub>`model/statute/2026-11-29/16-vsa-4010.txt`, lines 30–32. Checked word for word by script.</sub>

> (B) Population density data shall be based on the best available U.S. Census data as provided to the Agency of Education by the Vermont Center for Geographic Information.

<sub>`model/statute/2026-11-29/16-vsa-4010.txt`, lines 36–37. Checked word for word by script.</sub>

The words "best available" and "Census" appear 0 times in the Act 170 text (grep).

**Your earlier decision.** The entry's `structural_note` (lines 465-476) records that on 2026-11-22 you chose the 2020 count for the screen, with the July 1, 2025 estimate shown beside it "for comparison and ... never used for a determination". AOE's State Board file (`warehouse/aoe-sparsity/sbe-2025.yaml`, Census Vintage 2024, dated 2025-10-10) came into the repo later. The audit found that its sparse flags are exactly "July 1, 2024 estimate ÷ land area < 55" for all 256 towns (FOUNDATION-6; I did not re-run that).

**Which schools flip at the 55 line** (`/workspace/scratch/aso/d4-flips.mjs`: each school's town from `site/src/generated/small-sparse.json`, land area from `warehouse/census/vt-town-land-and-population.yaml` as the screen uses it, the 2020 count from the same file, the July 1, 2024 estimate from `sbe-2025.yaml`; the script also confirms the screen's own density equals 2020 count ÷ land for every school):

| School | Town | Land (sq mi) | 2020 count | Density | AOE July 1, 2024 | Density | Census July 1, 2025 (shown on the page) | Density |
|---|---|---|---|---|---|---|---|---|
| Newport Town School | newport-town | 41.527 | 1,526 | **36.75** sparse | 2,421 | **58.30** not sparse | 2,583 | 62.20 not sparse |
| Albert Bridge School (West Windsor) | west-windsor | 24.72 | 1,344 | **54.37** sparse | 1,363 | **55.14** not sparse | 1,355 | 54.81 sparse |

Both are the two the audit named. With AOE's own land area instead of the Census figure the densities are the same to two places (58.30 and 55.14). Today Albert Bridge passes both screens (small and sparse); Newport Town School passes only the sparse one (average grade size 13). Of the 180 town entries that hold a school, 99 are sparse on the 2020 count, 97 on the July 1, 2024 estimate and 98 on the July 1, 2025 estimate.

Two things to know about these numbers:

- **West Windsor is a hair over the line in 2024.** 55 × 24.72 sq mi = 1359.6 people, so 1,360 or more is "not fewer than 55". The 2024 estimate is 1,363; the 2025 estimate is 1,355. So it flips on the year, not the method: on the newest estimate it is sparse again.
- **Newport town's estimate climbs fast.** AOE's file has 1,582 (July 2020) rising to 2,421 (July 2024), up 53% in four years; Census Vintage 2025 has 2,583 for 2025. The 2020 count is 1,526. I did not check why. AOE's own FY2028 density for the Newport Town district is 59.3 (audit A4), which agrees with the estimate.

**None of these is the statute's year.** For FY2030 grants "the year of determination" falls around 2029, and that estimate does not exist yet. Whatever you pick is a stand-in until AOE says which year it will use.

### The options

**(a) Keep the 2020 count as the screen** (today). Reasons: the statute names no series; "best available U.S. Census data" is only in § 4010 for the weights; a count is a count, not a model, and does not move between releases; Newport town's estimate is moving fast; you already decided this on 2026-11-22. Effect: nothing changes. The page keeps disagreeing with the State Board's file on these two schools, and Albert Bridge is not marked as a toss-up (it flips only on the 2024 estimate, which the page does not show).

**(b) Switch the screen to AOE's July 1 estimate.** Which year: AOE's file holds July 1, 2024 (Census Vintage 2024); that is the newest AOE has published for this test. Census has since published July 1, 2025 (already in the repo as `pep_july1_2025`), which AOE has not used yet. Reasons: the statute says "as of July 1", which fits an estimate and not an April 1 count; it matches what the State Board used for this exact section, so the page's sparse list would agree with the State's; it fits how you ruled for the weights (follow AOE where the law leaves a gap, Q43 and A8). Effect: Newport Town School and Albert Bridge School stop showing as sparse candidates. Work: the build would read `sbe-2025.yaml` (the census record does not hold 2024), the page text naming "the 2020 count" changes (`site/src/pages/small-sparse/index.astro` lines 155, 230, 264-272 and the table headings at 294-296), and two strings pinned in `site/src/lib/sparsity-pages-text.test.ts` change. (Using July 1, 2025 instead would be a one-line build change, since that estimate is already held. It would flip only Newport Town School, so it would agree with AOE on Newport but not on Albert Bridge.)

**(c) Keep one series as the screen and show the other beside it for every school**, the way #170 shows land and land + water. The page already shows the 2020 count and the July 1, 2025 estimate, and lists the 7 school towns that flip across 2020 / 2019-2023 ACS / 2025 (Guilford, Londonderry, Newport Town, Richford, Wallingford, Westford, Wilmington). It does not show AOE's July 1, 2024 figure, so Albert Bridge is not on that list. (c) adds AOE's figure as a column and marks the two schools that flip against it. It goes with (a) or (b).

**My recommendation: (a) with (c).** Keep the 2020 count as the screen, add AOE's July 1, 2024 density beside it, mark Newport Town School and Albert Bridge School as flipping on it, and ask AOE which year it will use for "the year of determination" (the audit's suggestion). Why: no series we hold is the statute's year, so the screen is a stand-in either way; the 2020 count is stable and is already your ruling; the two schools are close calls driven by a single year's estimate (Albert Bridge is sparse again in 2025; Newport's estimate rises 53% in four years), so showing both is more honest than switching; and it is a small page change with no new data path. The strongest case for (b) is the statute's "July 1" wording plus matching the State's list. If agreeing with AOE matters more to you than stability, pick (b) with July 1, 2024.

### D4 boxes (tick one of (a) or (b); (c) can go with either)

- [ ] **D4 (a) Keep the 2020 count as the screen**
- [X] **D4 (b) Switch the screen to AOE's July 1 estimate, year:** [X] 2024 (AOE's file)  [ ] 2025 (newest Census)
- [X] **D4 (c) Show AOE's July 1, 2024 density beside the screen's and mark the schools that flip**
- [X] **D4 Ask AOE which year it will use** (add to the AOE question list)

*The (b) box and its 2024 year box were ticked by the session on 2026-12-21 at the owner's instruction in chat ("(b) Switch to AOE's July 1, 2024 estimate"), after his commit left (a) and (b) unticked. With (b) as the screen, (c) means the page shows the 2020 count beside it and marks the two schools that flip.*

**Signed: James Nadeau, 2026-12-21** (in chat: "Yes, sign all 7 as me"): E7.1, E7.2, E7.3 and the four C4.1 numbers. E7.4 is a comment/`note` refresh, not a signature. C4.2 and C4.3 leave their entries as they are (C4.2 adds a header note).

**Applied 2026-12-21** on branch `params/audit-signoff-2026-12-21`: E7.1-E7.3 re-cited and signed as proposed, E7.4 header and `note:` refreshed, the four C4.1 numbers marked contingent with one-point ranges and signed, the C4.2 header note added, `rules_due_date` left as is (C4.3), and the D4 choice recorded in the `population_series` `structural_note` (the page change is #191). `math-baseline.test.ts` was re-pinned on top of #184's re-pin, so the hashes differ from the dry run above: the old dump reproduced `de2768f3…` and the new one is `97e13c58…`, with the same 7 parts and 21 citation strings changed. The four C4.1 entries keep their old signer line in a YAML comment, not a `structural_note`, because `/methodology/small-sparse/` prints every `structural_note` as a shape warning.

Not covered here (audit D4, second sentence): `/model/` and the foundation page use Census land while the combiner uses AOE land + water, so one pool can show different densities on different pages. That is a separate follow-up.

---

## How to sign

1. Tick the boxes you agree with (`[x]`; `[X]` is fine). Write a reason on any "leave" line if you like.
2. Save the file (or commit it to this branch).
3. Tell me: **"I've countersigned what I ticked."**

Then, in one new PR from `origin/main`:

- **E7:** only the ticked entries are re-cited and signed `James Nadeau` with that day's date, in one commit, so `fy2026.yaml` stays `status: verified`; the wizard hash is re-pinned with the before/after proof; the docs listed under E7 are updated.
- **C4:** if C4.1 is ticked, the four entries get `contingent: true`, the one-point range and your signature, and the `/methodology/` sentence is widened. C4.2 and C4.3 change nothing unless you tick the other box.
- **D4:** your choice goes into the `population_series` `structural_note` (the value stays `unspecified_in_statute`) and `docs/follow-ups.md`; any page or build change follows in its own PR.
- Checks: `npm run params`, `npm run validate`, `npm run typecheck`, the full test suite and a site build.

Saying "I'm done, please review" gets an audit of your ticks, not a signature. Only the phrase above signs.

Scripts behind this worksheet (not committed): `/workspace/scratch/aso/quote-check.mjs`, `quotes.mjs`, `e7-proposal.mjs`, `e7-apply.mjs`, `c4-enum.mjs`, `c4-dryrun.mts`, `c4-apply.mjs`, `c4-quotes.mjs`, `c4-site.sh`, `d4-flips.mjs`, `make-worksheet.mjs`.
