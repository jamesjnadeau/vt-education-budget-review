# /model FY2026 (adjusted) Implementation Plan

> Executed natively in one session (small change; owner asked for it on PR #128).

**Goal:** A "Live: FY2026 adjusted" picker option on `/model` that averages poverty and English-learner counts over FY2025 and FY2026.

**Architecture:** No engine change. The form passes per-year counts on `adm_years` with `demographic_count_method: 'two_year'` in adjusted mode; AOE's counts come from a new generated `aoe-counts.json`.

**Spec:** `docs/superpowers/specs/2026-12-12-model-fy2026-adjusted-design.md`

## Global Constraints

- 5th-grade reading level for every visible word (AGENT.md).
- Weights come from the parameter set, never hard-coded.
- A blank older-year box blocks the result; no one-year fallback.

## Review Focus

- A share link naming `mode=2026-adjusted` reopens adjusted mode with the older-year boxes.
- Loading a district while adjusted keeps adjusted mode.
- A blank older-year box names the "(older year)" box in the blocker list.
- Switching back to FY2025 restores the lunch-count suggestion and hides the older-year boxes.
- An AOE count is not tagged as an estimate.

### Task 1: AOE counts data
- Create `tools/src/aoe-counts-data.ts` (`buildAoeCountsData(w25, w26): AoeCountsData`, `buildAoeCountsFromWarehouse()`), write `site/src/generated/aoe-counts.json` from `build-data.ts`.
- Test pins: 122 districts per year; Mount Anthony UHS 14 FY2026 992.9/16, FY2025 904.15/9; Addison Central FY2026 628.75/22, FY2025 372.26/21.15.

### Task 2: Pure helpers
- `site/src/scripts/adjusted-mode.ts`: `parseMode`, `modeValue`, `liveModeOptions`, `modeAfterLoad`, `ADJUSTED_YEARS = [2026]`.
- `site/src/scripts/aoe-count-plans.ts`: `planAoeCounts(entity, mode, counts, { sus, nameOf })` → plans for `econ`, `el`, `econ-prior`, `el-prior`; SU sums members with a row and names the rest; `reported: true`.
- `district-inputs.ts`: `emptyBoxCopy` matches `FY2025 pupils in poverty` etc.; `fieldAction` passes `reported`.

### Task 3: Wiring
- `index.astro`: notice `#adjusted-notice`, `econ-prior` / `el-prior` fields (`data-adjusted-only`), `window.__VT_AOE_COUNTS__`.
- `model-tool.ts`: picker from `liveModeOptions`; `parseMode` replaces `Number(modeSelect.value)`; per-year counts in adjusted mode; mode change redoes district inputs; adjusted comparison line; analytics `adjusted`.
- `share-link.ts`: `econ_prior`, `el_prior`.

### Verification
- Colchester FY2026: weighted membership 3,631.65 plain → 3,619.04 adjusted (−12.61), equal to `ltwadm-correction.json` (3,653.26 → 3,640.65). Rate as billed $1.8750 → $1.8818.
