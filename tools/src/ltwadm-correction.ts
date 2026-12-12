/**
 * LTWADM two-method correction. This file starts with the reproduction gate:
 * before any corrected figure is trusted for a district, the as-administered
 * (single-year) rebuild must land on the number AOE published for it.
 */

import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import {
  createContext,
  excessSpending,
  input,
  parseParameterSet,
  perPupilEducationSpending,
  townRate,
  weightedMembershipFromComponents,
  type EngineContext,
  type ParameterSet,
  type PublishedComponents,
} from '@vt-budget/model';
import { parse as parseYaml } from 'yaml';

import { loadWeighting, publishedComponents, type Fy25Record, type Fy26Record } from './aoe/weighting/record.ts';
import { PATHS } from './paths.ts';

/** Largest gap, in weighted pupils, still counted as the same figure (AOE rounds to hundredths). */
export const GATE_TOLERANCE = 0.01;

const contexts = new Map<number, EngineContext>();

function contextFor(fiscalYear: number): EngineContext {
  let ctx = contexts.get(fiscalYear);
  if (!ctx) {
    const file = join(PATHS.parameters, `fy${fiscalYear}.yaml`);
    ctx = createContext(parseParameterSet(parseYaml(readFileSync(file, 'utf8'))));
    contexts.set(fiscalYear, ctx);
  }
  return ctx;
}

export interface GateResult {
  readonly gate: 'match' | 'mismatch';
  /** Rebuilt minus published, in weighted pupils; NaN when the rebuild has no value. */
  readonly gap: number;
}

/** Rebuilds the district's as-administered LTWADM and compares it with AOE's published figure. */
export function gateDistrict(c: PublishedComponents, published: number): GateResult {
  const rebuilt = weightedMembershipFromComponents(contextFor(c.fiscal_year), c, 'single_year').total.value;
  if (rebuilt === null) return { gate: 'mismatch', gap: Number.NaN };
  const gap = Math.round((rebuilt - published) * 100) / 100;
  return { gate: Math.abs(gap) <= GATE_TOLERANCE + 1e-9 ? 'match' : 'mismatch', gap };
}

/** Edspend town name -> Tax Department name, for the nine names that differ. */
export const TAX_NAME_ALIASES: Readonly<Record<string, string>> = {
  'Middlebury ID': 'Middlebury',
  'Bennington ID': 'Bennington',
  'North Bennington ID': 'North Bennington',
  'Mt. Tabor': 'Mount Tabor',
  'Underhill Town': 'Underhill',
  'Winooski ID': 'Winooski',
  'Bradford ID': 'Bradford',
  'Barton ID': 'Barton',
  'Mt. Holly': 'Mount Holly',
};

/** Unorganized towns and gores: AOE's LTWADM guide says it counts them on one year of ADM, so they get no figure. */
export const UNORGANIZED_TOWNS: readonly string[] = [
  'Averill',
  "Avery's Gore",
  'Buels Gore',
  'Ferdinand',
  'Glastenbury',
  'Lewis',
  'Somerset',
  "Warner's Grant",
  'Warren Gore',
];

/** A rebuilt town rate this far (or further) from the published one is flagged. */
export const REBUILD_GAP_TOLERANCE = 0.0001;

/**
 * "$0.0244 per $100", with a real minus; when the gap rounds to $0.0000 or $0.0001 it is "less than $0.0002 per
 * $100", not a figure the Tax Department's own rounding could produce. Same words as rateFlag on the site.
 */
export function gapPhrase(billedGap: number): string {
  const abs = Math.abs(billedGap).toFixed(4);
  if (abs === '0.0000' || abs === '0.0001') return 'less than $0.0002 per $100';
  return `${billedGap < 0 ? '−' : ''}$${abs} per $100`;
}

export const OVER_LINE_CAVEAT =
  'Our rebuild of this rate is off, and this district is over the spending line, so this change may be too big or too small.';

export interface DistrictCorrection {
  entity: string;
  su: string;
  ltwadm_published: number;
  ltwadm_two_year: number | null;
  pct_change: number | null;
  equalized_as_administered: number | null;
  equalized_two_year: number | null;
  /** Spending per weighted student is over the excess spending line, with AOE's one-year count. Null when no answer. */
  over_threshold_as_administered: boolean | null;
  /** The same with the two-year count; null when the district has no two-year count. */
  over_threshold_two_year: boolean | null;
  gate: 'match' | 'mismatch';
  reason: string | null;
}

export interface TownCorrection {
  entity: string;
  su: string;
  districts: string[];
  published_billed: number | null;
  billed_as_administered: number | null;
  billed_two_year: number | null;
  change: number | null;
  change_per_100k: number | null;
  /**
   * Our as-administered equalized rate minus the published `district_rate`: a test of our rate chain.
   * Null when either is missing.
   */
  rebuild_gap: number | null;
  /**
   * Our as-administered billed rate minus the published `homestead_rate`, unrounded. Display only: it adds the
   * Tax Department's rounding of cla_over_sa and of the billed rate, which is not our chain.
   */
  billed_gap: number | null;
  /** True when |rebuild_gap| > 0.0001. */
  rebuild_off: boolean;
  blended: boolean;
  reason: string | null;
  /**
   * Said beside the change when our rebuild of this town's rate is off AND one of its districts is over the
   * excess spending line in either run: over the line, a small error in the count moves the rate more.
   * Set here, not in the template.
   */
  caveat: string | null;
}

export interface LtwadmCorrection {
  generated: string;
  fiscal_year: 2026;
  statewide: {
    published: number;
    /** Null when any district fails its gate: a total over a subset would be a different quantity. */
    two_year: number | null;
    pct_change: number | null;
    /** Entities that failed the gate; empty when every district matches. */
    unmatched: string[];
  };
  districts: DistrictCorrection[];
  towns: TownCorrection[];
  years: { 2025: 'blocked'; 2027: 'not_shown' };
  blocked_reason_2025: string;
  /** The excess spending line for FY2026 in dollars per weighted student (ratio x statewide average), from the parameter set. */
  excess_spending_threshold: number | null;
}

export interface EdspendInput {
  districts: ReadonlyArray<{ aoe_org_id: string; entity: string; su: string; pupils: number; education_spending: number }>;
  towns: ReadonlyArray<{
    aoe_org_id: string;
    entity: string | null;
    su: string;
    name_as_published: string;
    union_districts: ReadonlyArray<{ aoe_org_id: string }>;
  }>;
}

export interface TaxRatesInput {
  towns: ReadonlyArray<{ town: string; cla: number; cla_over_sa: number; district_rate: number; homestead_rate: number }>;
}

export interface Act84Input {
  districts: ReadonlyArray<{ aoe_org_id: string; fy2025_decrease: number }>;
}

export interface CorrectionInputs {
  weighting25: Fy25Record;
  weighting26: Fy26Record;
  edspend26: EdspendInput;
  taxRates26: TaxRatesInput;
  act84: Act84Input;
  parameters26: ParameterSet;
  generated: string;
}

const normalizeName = (s: string): string => s.toLowerCase().replace(/[^a-z]/g, '');

/** The tax-rate row for an edspend town name, joined through the alias map. */
export function taxRowFor<T extends { town: string }>(rows: ReadonlyArray<T>, edspendName: string): T | undefined {
  const name = normalizeName(TAX_NAME_ALIASES[edspendName] ?? edspendName);
  return rows.find((r) => normalizeName(r.town) === name);
}

const BLOCKED_2025 =
  "We can't work out FY2025 yet: we have no FY2024 counts of students from low-income families and English learners that are counted the same way as the later years, so a two-year average can't be built.";

export function buildLtwadmCorrection(inp: CorrectionInputs): LtwadmCorrection {
  const { weighting25, weighting26, edspend26, taxRates26, act84, parameters26 } = inp;
  const base = parameters26.inputs.get('statewide_average_per_pupil')?.value;
  if (typeof base !== 'number') throw new Error('FY2026 parameter set has no statewide_average_per_pupil input');
  const decreaseOf = new Map(act84.districts.map((d) => [d.aoe_org_id, d.fy2025_decrease]));
  const edDistrict = new Map(edspend26.districts.map((d) => [d.aoe_org_id, d]));
  const ctx = createContext(parameters26);

  /** Whether spending per weighted student is over the excess spending line, by the engine's own rule. */
  const overLine = (spending: number, l: number): boolean | null => {
    const src = 'warehouse/aoe-edspend/fy2026.yaml';
    const spend = input(ctx, 'Education spending', spending, 'usd', { source: src });
    const m = input(ctx, 'Weighted long-term membership', l, 'pupils', { source: src });
    const excess = excessSpending(ctx, perPupilEducationSpending(ctx, spend, m), base).value;
    return excess === null ? null : excess > 0;
  };
  /** The line itself, in dollars per weighted student; null in a year the penalty is suspended. */
  const ratio = parameters26.parameters.get('tax.excess_spending_threshold_ratio')?.value;
  const suspended = parameters26.parameters.get('tax.excess_spending_suspended')?.value === true;
  const excessThreshold = typeof ratio === 'number' && !suspended ? ratio * base : null;

  const equalized = (spending: number, l: number, orgId: string): number | null => {
    const src = 'warehouse/aoe-edspend/fy2026.yaml';
    const spend = input(ctx, 'Education spending', spending, 'usd', { source: src });
    const m = input(ctx, 'Weighted long-term membership', l, 'pupils', { source: src });
    const pp = perPupilEducationSpending(ctx, spend, m);
    const r = townRate(
      ctx,
      pp,
      { town: orgId, cla: 1, cla_source: 'held at 1 to get the equalized rate' },
      base,
      { weightedMembership: m },
      { fy2025RateDecrease: decreaseOf.get(orgId) ?? 0, source: 'warehouse/aoe-act84/fy2025.yaml' },
    );
    return r.equalizedRate.value;
  };

  const r2 = (n: number) => Math.round(n * 100) / 100;
  const districts: DistrictCorrection[] = [];
  const byOrg = new Map<string, DistrictCorrection>();
  let twoYearTotal = 0;
  let publishedTotal = 0;
  for (const d of weighting26.districts) {
    const ed = edDistrict.get(d.aoe_org_id);
    if (!ed) throw new Error(`${d.entity}: no FY2026 edspend row for ${d.aoe_org_id}`);
    const c = publishedComponents(d, weighting25);
    const gate = gateDistrict(c, d.ltwadm_published);
    publishedTotal += d.ltwadm_published;
    const two = gate.gate === 'match' ? weightedMembershipFromComponents(ctx, c, 'two_year').total.value : null;
    if (two !== null) twoYearTotal += two;
    const row: DistrictCorrection = {
      entity: d.entity,
      su: ed.su,
      ltwadm_published: d.ltwadm_published,
      ltwadm_two_year: two,
      pct_change: two === null ? null : ((two - d.ltwadm_published) / d.ltwadm_published) * 100,
      equalized_as_administered: equalized(ed.education_spending, d.ltwadm_published, d.aoe_org_id),
      equalized_two_year: two === null ? null : equalized(ed.education_spending, two, d.aoe_org_id),
      over_threshold_as_administered: overLine(ed.education_spending, d.ltwadm_published),
      over_threshold_two_year: two === null ? null : overLine(ed.education_spending, two),
      gate: gate.gate,
      reason:
        gate.gate === 'match'
          ? two === null
            ? "We can't work out the two-year count for this district."
            : null
          : `We can't check this one yet: our rebuild of AOE's count is off by ${gate.gap} pupils.`,
    };
    districts.push(row);
    byOrg.set(d.aoe_org_id, row);
  }

  const w26Town = new Map(weighting26.towns.map((t) => [t.aoe_org_id, t]));
  const towns: TownCorrection[] = [];
  for (const t of edspend26.towns) {
    const ids = [...(edDistrict.has(t.aoe_org_id) ? [t.aoe_org_id] : []), ...t.union_districts.map((u) => u.aoe_org_id)];
    const tax = taxRowFor(taxRates26.towns, t.name_as_published);
    const out: TownCorrection = {
      entity: t.entity ?? t.name_as_published,
      su: t.su,
      districts: ids.map((id) => byOrg.get(id)?.entity ?? id),
      published_billed: tax?.homestead_rate ?? null,
      billed_as_administered: null,
      billed_two_year: null,
      change: null,
      change_per_100k: null,
      rebuild_gap: null,
      billed_gap: null,
      rebuild_off: false,
      blended: ids.length > 1,
      reason: null,
      caveat: null,
    };
    towns.push(out);
    if (UNORGANIZED_TOWNS.includes(t.name_as_published)) {
      out.reason =
        'AOE counts unorganized towns and gores on one year of students, not two (its LTWADM guide says so), so we did not work them out.';
      continue;
    }
    if (!tax) {
      out.reason = 'No Tax Department rate row matches this town.';
      continue;
    }
    if (ids.length === 0) {
      out.reason = 'No school district serves this town.';
      continue;
    }
    let weights: number[];
    if (ids.length === 1) weights = [1];
    else {
      const wt = w26Town.get(t.aoe_org_id);
      const parts = ids.map((id) => wt?.by_district.find((b) => b.aoe_org_id === id)?.ltwadm);
      if (!wt || !(wt.total_ltwadm > 0) || parts.some((p) => p === undefined)) {
        out.reason = "AOE's blend weights for this town in each district are missing, so we can't work out a figure.";
        continue;
      }
      weights = parts.map((p) => (p as number) / wt.total_ltwadm);
    }
    const rows = ids.map((id) => byOrg.get(id));
    const eqA = rows.map((r) => r?.equalized_as_administered ?? null);
    if (eqA.some((v) => v === null)) {
      out.reason = "We can't work out this town's rate as AOE did.";
      continue;
    }
    const blend = (vals: (number | null)[]): number | null =>
      vals.some((v) => v === null) ? null : vals.reduce<number>((a, v, i) => a + (v as number) * (weights[i] as number), 0);
    const eqBlendA = blend(eqA) as number;
    const billedA = eqBlendA / tax.cla_over_sa;
    out.billed_as_administered = billedA;
    out.rebuild_gap = eqBlendA - tax.district_rate;
    out.billed_gap = billedA - tax.homestead_rate;
    out.rebuild_off = Math.abs(out.rebuild_gap) > REBUILD_GAP_TOLERANCE;
    if (out.rebuild_off && rows.some((r) => r?.over_threshold_as_administered || r?.over_threshold_two_year)) {
      out.caveat = OVER_LINE_CAVEAT;
    }
    const eqS = blend(rows.map((r) => r?.equalized_two_year ?? null));
    if (eqS === null) {
      const bad = rows.find((r) => r?.gate !== 'match');
      out.reason = bad?.reason ?? "We can't work out the two-year rate for this town.";
      continue;
    }
    out.billed_two_year = eqS / tax.cla_over_sa;
    out.change = out.billed_two_year - billedA;
    out.change_per_100k = out.change * 1000;
    if (out.rebuild_off) {
      out.reason = `Our rebuild of this town's published rate is off by ${gapPhrase(out.billed_gap)}; the change is still shown.`;
    }
  }

  const published = r2(publishedTotal);
  const unmatched = districts.filter((d) => d.gate !== 'match' || d.ltwadm_two_year === null).map((d) => d.entity);
  const two = unmatched.length === 0 ? r2(twoYearTotal) : null;
  return {
    generated: inp.generated,
    fiscal_year: 2026,
    statewide: {
      published,
      two_year: two,
      pct_change: two === null ? null : ((two - published) / published) * 100,
      unmatched,
    },
    districts,
    towns,
    years: { 2025: 'blocked', 2027: 'not_shown' },
    blocked_reason_2025: BLOCKED_2025,
    excess_spending_threshold: excessThreshold,
  };
}

/** Reads the real warehouse and parameter files and builds the FY2026 correction. */
export function buildLtwadmCorrectionFromWarehouse(generated: string): LtwadmCorrection {
  const read = (...p: string[]): unknown => parseYaml(readFileSync(join(...p), 'utf8'));
  return buildLtwadmCorrection({
    weighting25: loadWeighting(2025),
    weighting26: loadWeighting(2026),
    edspend26: read(PATHS.warehouse, 'aoe-edspend', 'fy2026.yaml') as EdspendInput,
    taxRates26: read(PATHS.warehouse, 'tax-rates', 'fy2026.yaml') as TaxRatesInput,
    act84: read(PATHS.warehouse, 'aoe-act84', 'fy2025.yaml') as Act84Input,
    parameters26: parseParameterSet(read(PATHS.parameters, 'fy2026.yaml')),
    generated,
  });
}
