/**
 * AOE's own poverty (185% FPL) and English-learner counts per district, FY2025
 * and FY2026, as AOE used them. The /model tool fills its count boxes from this
 * so plain FY2026 and FY2026 (adjusted) start from the same numbers and differ
 * only by the averaging. Written to site/src/generated/aoe-counts.json.
 */
import { loadWeighting, type Fy25Record, type Fy26Record } from './aoe/weighting/record.ts';

export interface AoeCount {
  readonly poverty_185_fpl: number;
  readonly english_learners: number;
}

export interface AoeCountsData {
  /** Intake file each year's counts were transcribed from. */
  readonly sources: Readonly<Record<'2025' | '2026', string>>;
  readonly years: Readonly<Record<'2025' | '2026', Readonly<Record<string, AoeCount>>>>;
}

const round2 = (n: number): number => Math.round(n * 100) / 100;

function byEntity(districts: ReadonlyArray<{ entity: string; poverty_count: number; el_count: number }>): Record<string, AoeCount> {
  const out: Record<string, AoeCount> = {};
  for (const d of districts) out[d.entity] = { poverty_185_fpl: round2(d.poverty_count), english_learners: round2(d.el_count) };
  return out;
}

export function buildAoeCountsData(w25: Fy25Record, w26: Fy26Record): AoeCountsData {
  return {
    sources: { '2025': w25.source, '2026': w26.source },
    years: { '2025': byEntity(w25.districts), '2026': byEntity(w26.districts) },
  };
}

export function buildAoeCountsFromWarehouse(): AoeCountsData {
  return buildAoeCountsData(loadWeighting(2025), loadWeighting(2026));
}
