/**
 * The poverty and English-learner boxes, filled from AOE's own counts
 * (warehouse/aoe-weighting, via site/src/generated/aoe-counts.json).
 *
 * In FY2026 the boxes get AOE's FY2026 count, the one-year count AOE used.
 * In FY2026 (adjusted) they also get the FY2025 count, so the engine can
 * average the two years the way the law says. Both options then start from the
 * same numbers and differ only by the averaging. Other years get nothing here
 * and keep the lunch-count suggestion from planDistrictInputs.
 *
 * An SU adds up its member districts that have an AOE count, and the note
 * names any member without one. This is pure.
 */

import type { InputPlan } from './district-inputs.ts';
import { ADJUSTED_YEARS, type Mode } from './adjusted-mode.ts';

export type CountField = 'econ' | 'el' | 'econ-prior' | 'el-prior';

export interface AoeCountsData {
  readonly sources: Readonly<Record<string, string>>;
  readonly years: Readonly<Record<string, Readonly<Record<string, { poverty_185_fpl: number; english_learners: number }>>>>;
}

interface Ctx {
  readonly sus: Readonly<Record<string, { label: string; districts: readonly string[] }>>;
  readonly nameOf: (slug: string) => string;
}

const round2 = (n: number): number => Math.round(n * 100) / 100;

type Kind = 'poverty_185_fpl' | 'english_learners';
const WHAT: Record<Kind, string> = {
  poverty_185_fpl: 'students in families at or below 185% of the poverty line',
  english_learners: 'students learning English',
};

function plan(entity: string, counts: AoeCountsData, ctx: Ctx, year: number, kind: Kind, used: string): InputPlan | null {
  const rows = counts.years[String(year)];
  if (!rows) return null;
  const members = ctx.sus[entity]?.districts ?? [entity];
  const have = members.filter((m) => rows[m] !== undefined);
  if (have.length === 0) return null;
  const value = round2(have.reduce((sum, m) => sum + (rows[m] as { [k in Kind]: number })[kind], 0));
  const missing = members.filter((m) => rows[m] === undefined).map(ctx.nameOf);
  const added = ctx.sus[entity] ? ` This adds up ${have.length} district${have.length === 1 ? '' : 's'}.` : '';
  const gap = missing.length > 0 ? ` The State has no count for ${missing.join(', ')}.` : '';
  return {
    kind: 'suggest',
    value,
    note: `The State's own FY${year} count of ${WHAT[kind]}: ${value}. ${used}${added}${gap}`,
    tickByDefault: true,
    reported: true,
  };
}

/**
 * Plans that replace the lunch-count suggestions for the selected mode, keyed by
 * form box. Empty for years with no AOE counts (and for the example).
 */
export function planAoeCounts(
  entity: string,
  mode: Mode,
  counts: AoeCountsData | null,
  ctx: Ctx,
): Partial<Record<CountField, InputPlan>> {
  // Only the years with an adjusted option, so both options start from the same counts.
  if (!counts || mode.kind !== 'live' || !ADJUSTED_YEARS.includes(mode.year) || !counts.years[String(mode.year)]) return {};
  const out: Partial<Record<CountField, InputPlan>> = {};
  const now = mode.adjusted
    ? `This is the newer of the two years that get averaged.`
    : `This is the one year the State used, though the law says to average two years.`;
  const econ = plan(entity, counts, ctx, mode.year, 'poverty_185_fpl', now);
  const el = plan(entity, counts, ctx, mode.year, 'english_learners', now);
  if (econ) out.econ = econ;
  if (el) out.el = el;
  if (mode.adjusted) {
    const prior = mode.year - 1;
    const before = `This is the older of the two years that get averaged.`;
    const missing = (what: string): InputPlan => ({ kind: 'refuse', reason: `The State has no FY${prior} count of ${what} for this district.` });
    out['econ-prior'] = plan(entity, counts, ctx, prior, 'poverty_185_fpl', before) ?? missing(WHAT.poverty_185_fpl);
    out['el-prior'] = plan(entity, counts, ctx, prior, 'english_learners', before) ?? missing(WHAT.english_learners);
  }
  return out;
}
