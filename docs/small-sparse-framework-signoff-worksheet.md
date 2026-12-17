# Small and sparse framework: sign-off worksheet

Prepared 2026-12-17 for James Nadeau. **Status: SIGNED 2026-12-17 (James Nadeau) on the ten entries ticked below (boxes 1–10). Boxes 11 and 12, the two `open_questions` entries, were not ticked and stay unverified.** For `model/parameters/fy2030-small-sparse.yaml`: the 12 `framework.*` entries that were still `verified: false`.

## Review log

**What this covers.** `npm run validate` warns that 12 of the file's 29 parameters are unverified. Those are exactly the entries listed here, all under `framework.*`. The other 17, the statutory ones from Act 170 Sec. 29 (16 V.S.A. § 4019), you countersigned on 2026-11-22 (commit `bac8e5e`). I did not touch them.

**What these entries are.** Every one is `is_law: false`. They record what the State Board of Education's special committee **proposed** on 2025-12-17, under Act 73 Sec. 8, for deciding when a school is small or sparse "by necessity". The committee called them "Possible criteria". They are not rules and not law. Act 170 Sec. 26 tells the State Board to adopt rules "on or before March 31, 2027" (unless the Legislative Committee on Administrative Rules extends it) that "shall be consistent with the work of the Small and Sparse School Committee of the State Board of Education and the recommendations of the Committee dated December 17, 2025" (`intake/vt-legislature/2026-acts/ACT170 As Enacted.txt` lines 3104–3121). So your signature on a box below says only: **this is what the committee's presentation says, and the file records it faithfully.** It does not say the State Board will adopt it.

**The source.** `intake/sbe/2025-12-17-small-sparse-framework/SBE Small Sparse presentation.pdf`, 14 pages, 118878 bytes, SHA-256 `bcb7f7d0cd2c2a97f7cf80eeaec9613a1b8bd3d53be0d56d1d709ab808f1554b`. I recomputed the hash today and it matches `provenance.yaml` (retrieved 2026-11-22 with `npm run vt:fetch`). The page excerpts below are `pdftotext -layout` output of that file, cut by script, one page at a time. The page numbers are the slides' position in the PDF.

**What I checked.** For each entry I split the file's `quote` into the parts in quotation marks and the unquoted sentences, and looked for each part, word for word (curly quotes and spacing ignored), in every page of the PDF text. The result is under each box: the pages where each part was found, and any part I could not find. A part that is not found is usually the file's own connecting words ("Examples given:", "Limbs:"), not a problem. I list them so you can see.

**What I did not check.** (a) Whether the State Board has adopted, changed or dropped any of this since 2025-12-17. I did not look for a later presentation or a draft rule. (b) Whether the committee presented a later version of these slides. (c) The engine's use of the values (see "What signing changes" below) beyond reading where it looks them up.

### Readings that need you, beyond "is the quote in the PDF"

**F1. `framework.logic` = `disjunctive`.** The file says the criteria combine as independent sufficient paths ("A school qualifies if"). In the PDF, four of the five criteria slides open with "A school qualifies if" (safe transportation, feasible consolidation, population trajectory, closure cost). The **travel time** slide does not: it says "Possible criteria: Average one-way student travel times exceeding ... or road miles ... exceed 10–15 miles". Nothing in the PDF says how the five criteria combine, or that any one is enough on its own, and the committee proposed no scoring. "Disjunctive" is our reading of the repeated "A school qualifies if". If it is wrong, a school that meets one criterion would not qualify on that alone.

**F2. The "100 students" wording is out of date.** The presentation (page 2) defines a small school as "<100 students", the Act 73 Sec. 37 wording. Act 170 Sec. 29 replaced it: a small school has "an average grade size of fewer than 12 students" and has been determined "small by necessity" (lines 3420–3424 of the Act text). The population-trajectory entry quotes the committee's rationale about schools that "temporarily fall below 100 students". That is the committee's sentence, quoted as such, but the threshold it refers to is no longer in statute.

**F3. A range kept as a range.** `road_miles_to_nearest_same_grade_span` has no value, only a range of 10 to 15 miles ("depending on terrain", which the committee left undefined). The engine reports against both ends and says "indeterminate" in between. That is a modeling choice, not the committee's.

**F4. Two entries have no quote at all** (`framework.open_questions.capital_cost_basis` and `framework.open_questions.grade_span_straddling`). They carry no value and never will. They exist so the engine can name an open question when it declines to answer. A signature on them means you agree the question is real and the file states it fairly. The PDF does not mention either.

### What signing changes

The engine refuses to compute from an unverified parameter. These keys are read in `model/src/small-sparse.ts` (the travel-time thresholds and the road-miles range around lines 553 and 677–679, the criteria around lines 734–761). After you sign, the small and sparse pages (`/small-sparse/`, `/methodology/small-sparse/`) can draw figures measured against the committee's proposed standard, labeled as proposed and not law. I have not built the site to see exactly which cells change. If you sign only some boxes, only those criteria compute.

## The entries

### 1. `framework.logic` = "disjunctive" enum

- [X] **how the five proposed necessity criteria combine.**

Source: Framework for Considering Small/Sparse Schools That Operate by Necessity — Committee Report to the Vermont State Board of Education, 2025-12-17. `is_law: false`.

**Quote in file:**

> A school qualifies if

**Found in the PDF:** 1 of 1 parts.

- pages 8, 9, 10, 11: "A school qualifies if"

<details><summary>PDF page 8 (pdftotext)</summary>

```
Safe transportation limitations
Possible criteria:
    • A school qualifies if:
    • Terrain, winter road conditions, unpaved routes, or mountain gaps create unsafe or unreliable transportation,
      as certified by the supervisory union or AOE. For example:
         •   Bus routes requiring travel over roads closed in winter
         •   Mountain passes that cause 60+ minute detours
         •   Only one road in/out of town (“single ingress”) prone to closures
Rationale:
    • Provides additional consideration for specific geography that can impact travel times and student safety.
```

</details>

<details><summary>PDF page 9 (pdftotext)</summary>

```
Lack of Feasible Consolidation Options
Possible criteria:
• A school qualifies if:
    1. Nearby schools – both within and outside the existing district boundary - lack capacity to absorb students and
       still meet the State’s Educational Quality Standards, including class size minimums, or
    2. Costs of renovation or addition at receiving schools exceed projected savings from closure ,or
    3. Tuitioning out raises per-pupil costs or creates inequities in program access, especially students with
       disabilities who require special education services and other students whose learning needs cannot be met by
       nearby non-public schools.
• Rationale:
    • Addresses the feasibility of consolidating students into nearby schools.
    • These criteria are the most commonly used in state “necessary small school” calculations.
```

</details>

<details><summary>PDF page 10 (pdftotext)</summary>

```
Community Population Trajectory
Possible criteria:
    • A school qualifies if:
    • The census block or town catchment area is projected to remain below an enrollment that would support a
      viable larger school, even with consolidation.
• Rationale:
    • Provides flexibility in places where schools may temporarily fall below 100 students.
    • Recognizes the state’s interest in maintaining small schools in geographic areas where there may be future
      demographic and economic changes that would result in an increase in the number of students in a school.
```

</details>

<details><summary>PDF page 11 (pdftotext)</summary>

```
Closure or Consolidation Would
Impose Substantial Increases in Cost
Possible Criteria:
A school qualifies if closure or consolidation would create substantial, measurable increases the district’s average
per student expenditure, including but not limited to:
• Tuitioning Costs: Reassigning students to non-public tuition schools would lead to significantly higher per-pupil
  expenditures than continuing to operate the school.
• Transportation Costs: Consolidation would require additional buses, longer routes, more driver hours, or
  substantial new operational transportation expenses, resulting in a sustained increase in district transportation
  costs.
• Capital Costs at Receiving Schools: Accommodating reassigned students would necessitate major
  renovations, additions, safety upgrades, or new classrooms, and these capital expenses would exceed any
  projected savings from closure.
• New Facility Requirements: Closure would require new school construction or major facility expansions
  elsewhere in the school’s existing district or nearby district where students would be reassigned, imposing
  a material tax burden on the community.
Rationale:
• These conditions recognize the interest to taxpayers in controlling education spending.
```

</details>

**The file's note on this entry:** Each criterion is framed this way, so they read as independent sufficient paths rather than as a checklist to be scored. Unverified because the presentation is not yet a hashed intake artifact.

### 2. `framework.organizing_principle` = no value

- [X] **the committee's stated organizing principle for necessity.** (Carries no value.)

Source: Framework for Considering Small/Sparse Schools That Operate by Necessity — Committee Report to the Vermont State Board of Education, 2025-12-17. `is_law: false`.

**Quote in file:**

> By necessity should be a function of unavoidable or demographic circumstances, since the criteria for small and sparse are already defined in statute. The operative test: a school cannot reasonably increase enrollment or consolidate without creating undue hardship for students, specifically in terms of travel time, safety, or lack of feasible alternatives. Eligible side: "Schools that are small/sparse because of geography or isolation". Ineligible side: "Schools that are small/sparse due to local organizational decisions, preferences, or policy choices".

**Found in the PDF:** 4 of 5 parts.

- page 5: "Schools that are small/sparse because of geography or isolation"
- page 5: "Schools that are small/sparse due to local organizational decisions, preferences, or policy choices"
- page 5: "By necessity should be a function of unavoidable or demographic circumstances, since the criteria for small..."
- page 5: "a school cannot reasonably increase enrollment or consolidate without creating undue hardship for students,..."

**Not found word for word:**

- "The operative test:"

**My reading of the gap:** The label "The operative test:" is the file's, not the slide's. Page 5 calls the same sentence "The committee's starting point". The words of the test itself are on page 5 word for word.

<details><summary>PDF page 5 (pdftotext)</summary>

```
Definitional Considerations
• By necessity should be a function of unavoidable or demographic
  circumstances, since the criteria for small and sparse are already defined in
  statute
• A by necessity definition should distinguish then between:
   • Schools that are small/sparse because of geography or isolation (funding eligible), and
   • Schools that are small/sparse due to local organizational decisions, preferences, or
     policy choices (funding ineligible)
  The committee’s starting point, then, was to define a school as small or
    sparse “by necessity” where a school cannot reasonably increase
 enrollment or consolidate without creating undue hardship for students,
 specifically in terms of travel time, safety, or lack of feasible alternatives.
```

</details>

**The file's note on this entry:** Carries no value: it is the framing the criteria hang off, quoted so a reader can see the line the committee drew between circumstance and choice.

### 3. `framework.criteria.travel_time_or_distance.travel_time_one_way_minutes.elementary` = 45 minutes

- [X] **proposed one-way travel time threshold for elementary pupils.**

Source: Framework for Considering Small/Sparse Schools That Operate by Necessity — Committee Report to the Vermont State Board of Education, 2025-12-17. `is_law: false`.

**Quote in file:**

> 45 minutes for elementary students

**Found in the PDF:** 1 of 1 parts.

- page 7: "45 minutes for elementary students"

<details><summary>PDF page 7 (pdftotext)</summary>

```
Travel Time or Distance Threshold
Possible criteria:
    •   Average one-way student travel times exceeding:
    •   45 minutes for elementary students or 60 minutes for grades 7–12; or
    •   Road miles to the nearest school of the same grade span exceed 10–15 miles, depending on
    •   terrain.
• Rationale:
    • Vermont geography makes travel time the most sensitive and equity-relevant measure.
    • Most rural states rely on travel time for necessity determinations. The suggested thresholds are consistent with
      existing research on the effects of travel time on student outcomes4 and criteria that have been used in other
      states.
    • The Committee received testimony that existing bus times for children exceed 60 minutes in many places in
      Vermont
```

</details>

### 4. `framework.criteria.travel_time_or_distance.travel_time_one_way_minutes.grades_7_12` = 60 minutes

- [X] **proposed one-way travel time threshold for grades 7 through 12.**

Source: Framework for Considering Small/Sparse Schools That Operate by Necessity — Committee Report to the Vermont State Board of Education, 2025-12-17. `is_law: false`.

**Quote in file:**

> 60 minutes for grades 7–12

**Found in the PDF:** 1 of 1 parts.

- page 7: "60 minutes for grades 7–12"

<details><summary>PDF page 7 (pdftotext)</summary>

```
Travel Time or Distance Threshold
Possible criteria:
    •   Average one-way student travel times exceeding:
    •   45 minutes for elementary students or 60 minutes for grades 7–12; or
    •   Road miles to the nearest school of the same grade span exceed 10–15 miles, depending on
    •   terrain.
• Rationale:
    • Vermont geography makes travel time the most sensitive and equity-relevant measure.
    • Most rural states rely on travel time for necessity determinations. The suggested thresholds are consistent with
      existing research on the effects of travel time on student outcomes4 and criteria that have been used in other
      states.
    • The Committee received testimony that existing bus times for children exceed 60 minutes in many places in
      Vermont
```

</details>

**The file's note on this entry:** The thresholds split at grade 7 and the framework says nothing about a K-8 or K-12 school, of which Vermont has many. The engine applies the stricter elementary threshold to a straddling span and flags it rather than picking the one that produces a more convenient answer. This is a rulemaking comment.

### 5. `framework.criteria.travel_time_or_distance.road_miles_to_nearest_same_grade_span` = no value miles (range 10 to 15 miles)

- [X] **proposed road distance to the nearest school of the same grade span.**

Source: Framework for Considering Small/Sparse Schools That Operate by Necessity — Committee Report to the Vermont State Board of Education, 2025-12-17. `is_law: false`.

**Quote in file:**

> Road miles to the nearest school of the same grade span exceed 10–15 miles, depending on terrain.

**Found in the PDF:** 1 of 1 parts.

- page 7: "Road miles to the nearest school of the same grade span exceed 10–15 miles, depending on terrain."

<details><summary>PDF page 7 (pdftotext)</summary>

```
Travel Time or Distance Threshold
Possible criteria:
    •   Average one-way student travel times exceeding:
    •   45 minutes for elementary students or 60 minutes for grades 7–12; or
    •   Road miles to the nearest school of the same grade span exceed 10–15 miles, depending on
    •   terrain.
• Rationale:
    • Vermont geography makes travel time the most sensitive and equity-relevant measure.
    • Most rural states rely on travel time for necessity determinations. The suggested thresholds are consistent with
      existing research on the effects of travel time on student outcomes4 and criteria that have been used in other
      states.
    • The Committee received testimony that existing bus times for children exceed 60 minutes in many places in
      Vermont
```

</details>

**The file's note on this entry:** A range with an undefined basis, and it keeps a range rather than becoming a point value, exactly as the verification checklist prescribes for the JFO ranges. The engine reports against both ends and returns indeterminate in between; picking 12.5 would invent the terrain rule the committee declined to write.

### 6. `framework.criteria.safe_transportation` = no value

- [X] **proposed criterion, unsafe or unreliable transportation.** (Carries no value.)

Source: Framework for Considering Small/Sparse Schools That Operate by Necessity — Committee Report to the Vermont State Board of Education, 2025-12-17. `is_law: false`.

**Quote in file:**

> Terrain, winter road conditions, unpaved routes, or mountain gaps create unsafe or unreliable transportation, as certified by the supervisory union or AOE. Examples given: "Bus routes requiring travel over roads closed in winter"; "Mountain passes that cause 60+ minute detours"; "Only one road in/out of town (\"single ingress\") prone to closures".

**Found in the PDF:** 5 of 5 parts.

- page 8: "Bus routes requiring travel over roads closed in winter"
- page 8: "Mountain passes that cause 60+ minute detours"
- page 8: "Only one road in/out of town ("
- page 8: ") prone to closures"
- page 8: "Terrain, winter road conditions, unpaved routes, or mountain gaps create unsafe or unreliable transportatio..."

<details><summary>PDF page 8 (pdftotext)</summary>

```
Safe transportation limitations
Possible criteria:
    • A school qualifies if:
    • Terrain, winter road conditions, unpaved routes, or mountain gaps create unsafe or unreliable transportation,
      as certified by the supervisory union or AOE. For example:
         •   Bus routes requiring travel over roads closed in winter
         •   Mountain passes that cause 60+ minute detours
         •   Only one road in/out of town (“single ingress”) prone to closures
Rationale:
    • Provides additional consideration for specific geography that can impact travel times and student safety.
```

</details>

**The file's note on this entry:** Terminal: not computable from public data, and correctly so. Single ingress is arguably detectable from a road network, but detecting a candidate is not certifying a condition, and publishing the former as the latter would substitute our judgment for the supervisory union's.

### 7. `framework.criteria.feasible_consolidation` = no value

- [X] **proposed criterion, no feasible consolidation.** (Carries no value.)

Source: Framework for Considering Small/Sparse Schools That Operate by Necessity — Committee Report to the Vermont State Board of Education, 2025-12-17. `is_law: false`.

**Quote in file:**

> "Nearby schools – both within and outside the existing district boundary - lack capacity to absorb students and still meet the State's Educational Quality Standards, including class size minimums"; "Costs of renovation or addition at receiving schools exceed projected savings from closure"; "Tuitioning out raises per-pupil costs or creates inequities in program access, especially students with disabilities who require special education services and other students whose learning needs cannot be met by nearby non-public schools".

**Found in the PDF:** 3 of 3 parts.

- page 9: "Nearby schools – both within and outside the existing district boundary - lack capacity to absorb students ..."
- page 9: "Costs of renovation or addition at receiving schools exceed projected savings from closure"
- page 9: "Tuitioning out raises per-pupil costs or creates inequities in program access, especially students with dis..."

<details><summary>PDF page 9 (pdftotext)</summary>

```
Lack of Feasible Consolidation Options
Possible criteria:
• A school qualifies if:
    1. Nearby schools – both within and outside the existing district boundary - lack capacity to absorb students and
       still meet the State’s Educational Quality Standards, including class size minimums, or
    2. Costs of renovation or addition at receiving schools exceed projected savings from closure ,or
    3. Tuitioning out raises per-pupil costs or creates inequities in program access, especially students with
       disabilities who require special education services and other students whose learning needs cannot be met by
       nearby non-public schools.
• Rationale:
    • Addresses the feasibility of consolidating students into nearby schools.
    • These criteria are the most commonly used in state “necessary small school” calculations.
```

</details>

**The file's note on this entry:** Requires a local model: building capacity and project estimates are local and not published statewide. The second limb also depends on framework.open_questions.capital_cost_basis, which the framework does not resolve.

### 8. `framework.criteria.population_trajectory` = no value

- [X] **proposed criterion, projected enrollment stays below viability.** (Carries no value.)

Source: Framework for Considering Small/Sparse Schools That Operate by Necessity — Committee Report to the Vermont State Board of Education, 2025-12-17. `is_law: false`.

**Quote in file:**

> The census block or town catchment area is projected to remain below an enrollment that would support a viable larger school, even with consolidation. Rationale given: "Provides flexibility in places where schools may temporarily fall below 100 students."

**Found in the PDF:** 2 of 2 parts.

- page 10: "Provides flexibility in places where schools may temporarily fall below 100 students."
- page 10: "The census block or town catchment area is projected to remain below an enrollment that would support a via..."

<details><summary>PDF page 10 (pdftotext)</summary>

```
Community Population Trajectory
Possible criteria:
    • A school qualifies if:
    • The census block or town catchment area is projected to remain below an enrollment that would support a
      viable larger school, even with consolidation.
• Rationale:
    • Provides flexibility in places where schools may temporarily fall below 100 students.
    • Recognizes the state’s interest in maintaining small schools in geographic areas where there may be future
      demographic and economic changes that would result in an increase in the number of students in a school.
```

</details>

**The file's note on this entry:** CONSEQUENCE FOR THE UI. This criterion decouples eligibility from current headcount: a school above the enrollment threshold today is not thereby excluded. The enrollment screen is therefore a candidate filter and not a gate, and the site must not present it as one. "Viable larger school" is undefined. Requires a projection.

### 9. `framework.criteria.closure_cost_increase` = no value

- [X] **proposed criterion, closure raises per-student cost.** (Carries no value.)

Source: Framework for Considering Small/Sparse Schools That Operate by Necessity — Committee Report to the Vermont State Board of Education, 2025-12-17. `is_law: false`.

**Quote in file:**

> A school qualifies if closure or consolidation would create substantial, measurable increases the district's average per student expenditure. Limbs: "Tuitioning Costs: Reassigning students to non-public tuition schools would lead to significantly higher per-pupil expenditures than continuing to operate the school."; "Transportation Costs: Consolidation would require additional buses, longer routes, more driver hours, or substantial new operational transportation expenses, resulting in a sustained increase in district transportation costs."; "Capital Costs at Receiving Schools: Accommodating reassigned students would necessitate major renovations, additions, safety upgrades, or new classrooms, and these capital expenses would exceed any projected savings from closure."; "New Facility Requirements: Closure would require new school construction or major facility expansions elsewhere in the school's existing district or nearby district where students would be reassigned, imposing a material tax burden on the community."

**Found in the PDF:** 5 of 5 parts.

- page 11: "Tuitioning Costs: Reassigning students to non-public tuition schools would lead to significantly higher per..."
- page 11: "Transportation Costs: Consolidation would require additional buses, longer routes, more driver hours, or su..."
- page 11: "Capital Costs at Receiving Schools: Accommodating reassigned students would necessitate major renovations, ..."
- page 11: "New Facility Requirements: Closure would require new school construction or major facility expansions elsew..."
- page 11: "A school qualifies if closure or consolidation would create substantial, measurable increases the district'..."

<details><summary>PDF page 11 (pdftotext)</summary>

```
Closure or Consolidation Would
Impose Substantial Increases in Cost
Possible Criteria:
A school qualifies if closure or consolidation would create substantial, measurable increases the district’s average
per student expenditure, including but not limited to:
• Tuitioning Costs: Reassigning students to non-public tuition schools would lead to significantly higher per-pupil
  expenditures than continuing to operate the school.
• Transportation Costs: Consolidation would require additional buses, longer routes, more driver hours, or
  substantial new operational transportation expenses, resulting in a sustained increase in district transportation
  costs.
• Capital Costs at Receiving Schools: Accommodating reassigned students would necessitate major
  renovations, additions, safety upgrades, or new classrooms, and these capital expenses would exceed any
  projected savings from closure.
• New Facility Requirements: Closure would require new school construction or major facility expansions
  elsewhere in the school’s existing district or nearby district where students would be reassigned, imposing
  a material tax burden on the community.
Rationale:
• These conditions recognize the interest to taxpayers in controlling education spending.
```

</details>

**The file's note on this entry:** Requires a local model. The quoted limbs contain the phrase "projected savings from closure"; the word appears in this repository only inside that quotation. The engine's field is a signed closure cost delta presented in both directions, per README rule 3.

### 10. `framework.determination_process` = no value

- [X] **the committee's recommended determination process.** (Carries no value.)

Source: Framework for Considering Small/Sparse Schools That Operate by Necessity — Committee Report to the Vermont State Board of Education, 2025-12-17. `is_law: false`.

**Quote in file:**

> Recommends that AOE determine, annually, that schools "be designated as small/sparse by necessity annually, on a timeline that aligns with district budgeting and annual town meeting decisions", with the rules folded into the Education Quality Standards.

**Found in the PDF:** 1 of 2 parts.

- page 14: "be designated as small/sparse by necessity annually, on a timeline that aligns with district budgeting and ..."

**Not found word for word:**

- "Recommends that AOE determine, annually, that schools  , with the rules folded into the Education Quality Standards."

**My reading of the gap:** The file's first words, "Recommends that AOE determine, annually, that schools", join two slides. Page 13 says "Committee recommends that AOE be charged with the responsibility for determining whether a school qualifies as small/sparse 'by necessity'" and that the rules be "incorporated in the EQS". Page 14 has the quoted timing sentence. So the quoted part is verbatim and the rest is a paraphrase of pages 13 and 14.

<details><summary>PDF page 13 (pdftotext)</summary>

```
Determination
• Committee recommends that AOE be charged with the
  responsibility for determining whether a school qualifies as
  small/sparse ”by necessity”
• The specific criteria, documentation requirements, timeline for
  review, and data elements used by AOE to make this
  determination should be established in rule and incorporated in
  the EQS, so expectations are transparent and consistently applied
```

</details>

<details><summary>PDF page 14 (pdftotext)</summary>

```
Timing for Designation
• Committee recommends that schools be designated as
  small/sparse by necessity annually, on a timeline that aligns with
  district budgeting and annual town meeting decisions
   • Districts should have a clear determination of eligibility in advance of
     developing and adopting budgets for the following school year and can
     plan responsibly
```

</details>

**The file's note on this entry:** No rules exist and no determinations have been published. The determination status is `undetermined` for every school in Vermont as of this file's drafting, and that is the State's position rather than a gap in our data.

### 11. `framework.open_questions.capital_cost_basis` = no value enum

- [ ] **whether receiving-school renovation cost is measured gross or net of construction aid.** (Carries no value.)

Source: Framework for Considering Small/Sparse Schools That Operate by Necessity — Committee Report to the Vermont State Board of Education, 2025-12-17 (the framework does not resolve this). `is_law: false`.

**Quote in file:** none. The entry states an open question and quotes no source.

**The file's note on this entry:** HIGH SEVERITY, and the best rulemaking comment available. Act 170 pays up to 75% of construction costs for merged districts against 30% otherwise. On a NET-of-aid basis, merging shrinks the district's cost of expanding a receiving school, makes closure look cheaper, and thereby weakens the case that the district's own small schools exist by necessity. On a GROSS basis the merger decision does not touch the test. Same school, same numbers, opposite answer. Legal values are gross_project_cost and net_of_construction_aid; there is no default, the scenario states which it used, and the result displays it.

### 12. `framework.open_questions.grade_span_straddling` = no value enum

- [ ] **which travel-time threshold applies to a school spanning grade 7.** (Carries no value.)

Source: Framework for Considering Small/Sparse Schools That Operate by Necessity — Committee Report to the Vermont State Board of Education, 2025-12-17 (silent on straddling spans). `is_law: false`.

**Quote in file:** none. The entry states an open question and quotes no source.

**The file's note on this entry:** The engine applies the stricter elementary threshold and flags the school. Recorded as an open question rather than silently resolved, because Vermont has many K-8 and K-12 schools and the choice is not ours to make.

## How to sign

1. Tick the boxes you have read and agree with. Add a note beside any you do not.
2. Tell me "I've countersigned" or "sign off on what I ticked". Only then do I write `verified: true`, `verified_by: James Nadeau` and the date on exactly those entries. Everything else stays "awaiting". A box ticked now is a reading note, not a signature, until you say so.
3. The file stays `status: draft`: it has no golden fixtures, and `model/src/goldens.test.ts` requires them before `verified`.

Boxes at generation: 12 to tick, 0 ticked.
