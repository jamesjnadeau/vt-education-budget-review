# SU spending chart: fill earlier years from AOE (design)

## Request

On `/su/addison-central/` the education-spending chart shows only FY2026 and FY2027. The user asked why
FY2023–FY2025 are missing and whether AOE already gives us those years.

## Findings (measured 2026-12-15 against `origin/main` 6572d7b)

- The chart reads only each SU's own budget records, `warehouse/su-<slug>/fy*.yaml` (`tools/src/su-spending.ts`).
  Addison Central's FY2023–FY2025 records are `proposed` with `education_spending: null` (not yet transcribed).
- `warehouse/aoe-edspend/fy2023–fy2026.yaml` (AOE EdSpend, Data Request #853) lists every district with
  `su`, `education_spending`, `pupils`. Addison Central: $34,563,318 / $36,997,236 / $40,041,512 / $41,372,610.
- AOE covers 52 of the 53 SUs in the registry (`su/battenkill-valley` has no AOE rows); 51 of them have all four
  years (`su/lincoln` has no FY2023 rows).
  22 SU pages have a chart today (2+ points); 52 would after this change.
- Cross-check: where an SU's own record and the AOE sum both exist, 55 of 57 pairs are identical to the dollar.
  The two that differ: `su/essex-westford` FY2026 (own $76,570,170, AOE $76,570,171) and `su/hartford`
  FY2025 (own approved $29,464,131, AOE $29,849,518, 1.3% apart).
- 25 SUs have more than one district, so an SU figure is the sum of its districts' rows.
- Two rows are $0 in FY2026 (Ferdinand in `su/essex-north`, Somerset in `su/windham-southwest`): AOE lists them as
  pupils without spending, so those two SU sums would be too low.
- Member towns change in two SUs (found in review; the first draft wrongly compared district entities):
  `town/lincoln` is in `su/mt-abraham` in FY2023 and in its own `su/lincoln` from FY2024, and `town/essex-junction`
  appears in `su/essex-westford` from FY2024. `su/lamoille-south` only changes districts: Stowe's FY2023 spending is
  already inside the single Lamoille South district row, so its FY2023 figure is sound.
- AOE's pupil count is equalized pupils before FY2025 and LTWADM from FY2025. Spending is the same measure all
  four years. Pupil counts are not charted.

Throwaway script that reproduces every number above: `/workspace/scratch/su-spending-pins.py`.

## Approach

Add AOE as a second source for the same chart (not a new chart). A pure builder sums AOE rows per SU per year and a
merge step combines them with the existing own-record series. Everything downstream (the page, `SpendingHistory`)
keeps its shape; the component learns one new status, `aoe`.

Rules:

1. AOE figure for an SU and year = sum of `education_spending` over that year's rows whose `su` is that SU.
2. Withhold an SU's year (no point, not a zero) when any of its rows that year has `education_spending` of 0 or
   null, or has no resolved `entity`, or when the SU's set of member towns (`towns[]` with that `su`) that year
   differs from its set in the latest AOE year. A district merging or splitting inside the same towns does not matter.
3. When AOE and the SU's own record both have a figure for a year, AOE wins. The build prints every pair that differs.
4. An AOE point has `status: 'aoe'`, is drawn as a filled dot (a published figure, not a proposal) and is named
   in the caption and tooltip.
5. Own-record points for years AOE does not cover (FY2027) are unchanged.

## Calls I made that you should check

1. AOE wins over the district's own approved figure on a disagreement (Hartford FY2025 shows $29.8M, not $29.5M).
2. An AOE figure is drawn as a filled dot, like approved. FY2026's AOE sheet labels its tax rates "unofficial";
   the spending column is the same as the district's own warned FY2026 figure at Addison Central.
3. A withheld year is a gap named in the caption, not an estimate (essex-north and windham-southwest FY2026;
   mt-abraham and essex-westford FY2023). The town rule is strict: Essex Junction's FY2024 arrival may only be a
   city split out of Essex Town, in which case essex-westford FY2023 is sound and is being withheld needlessly.
4. SUs with no FY2027 record keep an empty FY2027 slot on the axis, with the existing "No figure is on file for
   FY2027" caption, because every SU page shares one axis.
5. Pupil counts and per-pupil spending stay off the SU page. Only spending is added.

## Out of scope

Transcribing the FY2023–FY2025 budget books; tax rates and CLA on SU pages; changing the shared x-axis.
