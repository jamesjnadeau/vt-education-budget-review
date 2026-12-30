/**
 * Per-district data for the combiner: the inputs a visitor needs to pool two or
 * more taxing districts and see each town's homestead rate change. Emitted as
 * site/src/generated/combiner.json.
 *
 * Pure: everything is passed in already loaded. This module only joins and
 * labels. It never fills a gap. A district that cannot be pooled gets a plain
 * reason in `blockers`; a withheld grade count keeps its range for display but
 * is never turned into a value.
 */

import { airLowerBounds, densityYearFor, groupRanges, type IdeaCounts, type PublishedWeights, type SparsityRecord } from '@vt-budget/model';

import type { PublishedCell } from './aoe/adm-subgroups/publish.ts';
import type { Fy26Record } from './aoe/weighting/record.ts';
import { districtLongTermCounts, districtPublishedWeights, type LongTermCounts } from './combiner-long-term.ts';
import type { NotListedPlace } from './combiner-not-listed.ts';
import {
  districtDensities,
  type DensityCalculator,
  type DistrictDensity,
  type DistrictDensitySource,
} from './district-density.ts';
import type { RegistryEntity } from './registry/types.ts';

/** A town's AOE count for one subgroup: a cell as published, or null when there is no record. */
export type TownCount = PublishedCell | null;

/** One town's SY25 (fiscal year 2026) subgroup cells, or the reason it has none. */
export type CombinerSubgroupTown =
  | { readonly slug: string; readonly ell: PublishedCell; readonly nslelg: PublishedCell }
  | { readonly slug: string; readonly absent: 'no_resident_students' | 'entity_closed' };

export const COMBINER_FISCAL_YEAR = 2026;

export interface AdmBandInput {
  readonly value: number | null;
  readonly source: 'district' | 'aoe' | 'withheld' | 'unknown' | string;
  readonly range?: {
    readonly low: number | null;
    readonly low_exclusive?: boolean;
    readonly high: number | null;
  };
  readonly [key: string]: unknown;
}

export interface CombinerInputs {
  /** SY25 English-learner and free-or-reduced-lunch cells by town of residence. */
  readonly subgroupTowns?: ReadonlyArray<CombinerSubgroupTown>;
  /** IDEA child count rows (warehouse/ed-idea-618), latest year; the agency is joined by registry entity. */
  readonly ideaCounts?: undefined | {
    readonly fiscal_year: number;
    readonly leas: ReadonlyArray<{ readonly entity: string | null } & IdeaCounts>;
  };
  readonly registry: ReadonlyArray<RegistryEntity>;
  readonly resolved: {
    readonly entities: Readonly<Record<string, Readonly<Record<string, Readonly<Record<string, AdmBandInput>>>>>>;
    readonly spending: Readonly<Record<string, Readonly<Record<string, { readonly value: number }>>>>;
    readonly act84: Readonly<Record<string, { readonly value: number | null }>>;
    readonly labels: Readonly<Record<string, { readonly name: string }>>;
  };
  readonly groupings: ReadonlyArray<{ readonly number: number; readonly name: string; readonly members: readonly string[] }>;
  /** Tax Department FY2026 rows. */
  readonly taxRates: ReadonlyArray<{ readonly town: string; readonly cla: number; readonly homestead_rate?: number | null }>;
  /**
   * EdSpend `towns[]`: the union districts that serve each town. Its `homestead_rate` (AOE's copy)
   * is not read: the published rate comes from `taxRates` (owner decision Q9, 2026-12-20).
   */
  readonly edspendTowns: ReadonlyArray<{
    readonly entity: string;
    readonly homestead_rate?: number | null;
    readonly union_districts?: ReadonlyArray<{ readonly entity: string | null }>;
  }>;
  /** Census land area and population per town. Optional: without it the town carries no density figures. */
  readonly censusTowns?: ReadonlyArray<{
    readonly entity: string | null;
    readonly geoid?: string | null;
    readonly land_area_sq_mi: number | null;
    readonly population: Readonly<Record<string, number | null>>;
    /** Vermont county derived from the census GEOID — null when the geoid is missing/unknown. */
    readonly county: string | null;
  }>;
  /** Small/sparse school rows, for listing each district's schools. Informational only. */
  readonly schools?: ReadonlyArray<{
    readonly name: string;
    readonly operated_by: string | null;
    readonly grades_as_stated: string | null;
    readonly average_enrollment: number | null;
    readonly average_grade_size: number | null;
    readonly small_screen_met: boolean | null;
    readonly small_screen_blank_reason: string | null;
  }>;
  /**
   * AOE's FY2026 weighting record. A district in it is pooled on AOE's long-term counts
   * (`adm_long_term`) for every band, and its town-sum counts are kept for display only.
   */
  readonly weightingFy26?: Fy26Record;
  /**
   * Places the combiner does not list (`NOT_LISTED`). Each must be a district in the data. Their
   * records are kept as they are; only `CombinerData.not_listed` names them.
   */
  readonly notListed?: ReadonlyArray<NotListedPlace>;
  /**
   * AOE's sparsity record (`warehouse/aoe-sparsity/sbe-2025.yaml`): each town's July 1 population
   * estimates, land area and water area. The combiner's density box starts from it (plan
   * 2026-12-19-combiner-rate-today, P1). Optional: without it no town carries a State figure.
   */
  readonly sparsity?: SparsityRecord | null;
  /**
   * AOE's FY2028 LTWADM calculator (`warehouse/aoe-weighting/fy2028.yaml`, a `Fy28Record`): its own
   * district population density gives each district's FY2028 State density (plan
   * 2026-12-21-model-aoe-density, Q2). Optional.
   */
  readonly weightingFy28?: DensityCalculator | null;
}

/** One public school, with the numbers § 4019(a)'s small test uses. Not an eligibility finding. */
export interface CombinerSchool {
  readonly name: string;
  readonly grades: string | null;
  readonly average_enrollment: number | null;
  readonly average_grade_size: number | null;
  readonly small_screen_met: boolean | null;
  readonly blank_reason: string | null;
}

export interface AdmYear {
  readonly year: number;
  readonly bands: Readonly<Record<string, AdmBandInput>>;
}

export interface SpedFederal {
  readonly fiscal_year: number;
  readonly lower: [number, number, number, number];
  readonly upper: [number | null, number | null, number | null, number | null];
}

export interface CombinerDistrict {
  readonly entity: string;
  readonly label: string;
  readonly su: string | null;
  readonly towns: string[];
  readonly adm_years: AdmYear[] | null;
  readonly spending: number | null;
  readonly state_placed_fte: number | null;
  readonly poverty_185_fpl: number | null;
  readonly english_learners: number | null;
  readonly act84_decrease: number | null;
  /**
   * Federal (IDEA) December child count, ages 5 to 21, sorted into AIR's four special education cost groups
   * (low, medium, high, very high). `lower` is certain; `upper` is null where the agency's own total is hidden.
   * Null when the district has no agency of its own in the file.
   */
  readonly sped_federal?: SpedFederal | null;
  readonly schools: CombinerSchool[];
  readonly blockers: string[];
  /**
   * True only when the district has blockers, every blocker is a withheld grade
   * count, and every hidden count in the two-year window has a lower limit above 0.
   * Such a district can be pooled on those limits (as a bound, never a value).
   */
  readonly lower_limit_ok: boolean;
  /**
   * AOE's FY2026 long-term counts by band, from the weighting file, when the district is in
   * it. The combiner pools on these, not on `adm_years`, which stays for display.
   */
  readonly adm_long_term: LongTermCounts | null;
  /**
   * AOE's own FY2026 weighted amounts for the district (grade, poverty, English learner, sparsity,
   * small school) and its LTWADM, from the weighting file, when the district is in it. The
   * combiner takes them as published for each member (plan 2026-12-19-combiner-rate-today, Q42).
   */
  readonly aoe_weights: PublishedWeights | null;
  /**
   * The State's population density for the district, keyed by fiscal year (FY2025-FY2028):
   * AOE's own calculator figure where one is published, else AOE's 2025 sparsity file at July 1
   * of fiscal year − 3, else no key (`districtDensities`; plan 2026-12-21-model-aoe-density, P1).
   * Absent when the build has neither record. No page reads it yet.
   */
  readonly state_density_by_year?: Record<string, DistrictDensity>;
}

export interface CombinerTown {
  readonly label: string;
  readonly cla: number | null;
  readonly cla_source: string | null;
  /**
   * The Tax Department table's FY2026 homestead rate, matched with `taxRateRowName` (the rule
   * the /my/ pages use), so it equals journey-years.json's rate for the town.
   */
  readonly published_homestead_rate: number | null;
  /** Census land area (not total area), square miles. Null when the Census file has no row. */
  readonly land_area_sq_mi: number | null;
  /** Census 2020 count and July 1, 2025 estimate. */
  readonly population_2020: number | null;
  readonly population_2025: number | null;
  /** Vermont county from the census GEOID; null when the geoid is missing/unknown. */
  readonly county: string | null;
  /** AOE SY25 English-learner count for students resident in the town (cells under 11 are withheld). */
  readonly ell_sy25: TownCount;
  /** AOE SY25 free-or-reduced-lunch count for students resident in the town. Not the 185% poverty count. */
  readonly frl_sy25: TownCount;
  /**
   * From AOE's sparsity record, at the July 1 estimate `CombinerData.state_density` names
   * (`densityYearFor(COMBINER_FISCAL_YEAR)`): the population, the Census land and water area, and
   * the municipality whose figures these are. Null when the record has no row for the town.
   * A village (Orleans ID, Wells River, ...) carries its whole town's figures; `state_part_of`
   * names that town, and is null for every other town. Optional only so callers that build a town
   * by hand need not list them; `buildCombinerData` always writes all five.
   */
  readonly state_population?: number | null;
  readonly state_land_sq_mi?: number | null;
  readonly state_water_sq_mi?: number | null;
  readonly state_municipality?: string | null;
  readonly state_part_of?: string | null;
  readonly districts: string[];
  /**
   * The districts the State's FY2026 books bill this town through: the districts AOE's weighting
   * file lists for the town with some of its weighted pupils (`stateDistrictsByTown`). Null when the
   * build has no weighting record or AOE lists no row for the town (the unorganized gores without
   * pupils, Orford NH). Can differ from `districts`, which is the registry's membership: Norwich is
   * a member of the Dresden interstate union there, and Fairfield of Maple Run, but AOE bills each
   * through one district. Optional only so callers that build a town by hand need not list it;
   * `buildCombinerData` always writes it.
   */
  readonly state_districts?: string[] | null;
}

/**
 * Each town's districts on the State's FY2026 books, from AOE's weighting file town table
 * (`towns[].by_district`): the districts that carry some of the town's weighted pupils (LTWADM
 * above 0; a district with none has no weight in the town's blended rate), sorted. A town AOE does
 * not list is absent. Pure.
 */
export function stateDistrictsByTown(record: Pick<Fy26Record, 'towns'> | undefined): Map<string, string[]> {
  const out = new Map<string, string[]>();
  for (const town of record?.towns ?? []) {
    const districts = town.by_district.filter((b) => b.ltwadm > 0).map((b) => b.entity);
    out.set(town.entity, [...new Set(districts)].sort());
  }
  return out;
}

/** Where the towns' State density figures come from. Absent when the build has no sparsity record for the year. */
export interface CombinerStateDensity {
  /** The July 1 estimate used: `densityYearFor(fiscal_year)` (FY2026: 2023). */
  readonly population_year: number;
  /** The Census estimates series (Vintage 2024). */
  readonly census_vintage: number;
  readonly source: string;
  /** Area is land plus water, the way AOE measures (`sparsityArea`; the owner's ruling Q43). */
  readonly area: 'land_plus_water';
  readonly water_source: string;
}

export const STATE_DENSITY_SOURCE = 'Agency of Education, Schools Sparsity and Population Density 2025';

export interface CombinerData {
  readonly fiscal_year: 2026;
  readonly districts: Record<string, CombinerDistrict>;
  readonly towns: Record<string, CombinerTown>;
  readonly sus: Record<string, { label: string; districts: string[] }>;
  readonly groupings: { number: number; name: string; members: string[] }[];
  /**
   * Districts the combiner does not list, with why (Q28, Q32). Their records stay in `districts`
   * and their towns in `towns`, because /model/, /su/ and /my/ read them.
   */
  readonly not_listed: NotListedPlace[];
  /** Where the towns' `state_*` figures come from; absent when there are none. */
  readonly state_density?: CombinerStateDensity;
  /** Where each fiscal year's `districts[*].state_density_by_year` figures come from; absent when there are none. */
  readonly district_density_sources?: Record<string, DistrictDensitySource>;
}

const BAND_LABELS: Record<string, string> = {
  prekindergarten: 'prekindergarten',
  kindergarten_through_5: 'kindergarten through 5',
  grades_6_through_8: 'grades 6 through 8',
  grades_9_through_12: 'grades 9 through 12',
};

/**
 * Town names are written differently in the Tax Department table and the
 * registry ("Mount Holly" / "MT HOLLY", "Isle La Motte" / "ISLE LAMOTTE").
 */
export function normalizeTown(name: string): string {
  return name
    .toLowerCase()
    .replace(/\./g, '')
    .replace(/\bmt\b/g, 'mount')
    .replace(/lamotte/g, 'la motte')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

// Registry towns the Tax Department lists under a different name, where the
// match is certain. The three "ID" towns are the town itself (the table has
// one row for each, with no "ID" in the name). Underhill ID closed in 2015,
// so the one "Underhill" row in the table can only be Underhill Town from
// FY2020 on; the alias is not needed. Orford NH has no row at all.
export const TAX_NAME_ALIASES: Record<string, string> = {
  'barton id': 'barton',
  'bennington id': 'bennington',
  'bradford id': 'bradford',
  'warrens grant': 'warren gore',
};

/** Apostrophes come and go between years ("Avery's Gore" in FY2023, "Averys Gore" after). */
export function taxKey(name: string): string {
  return normalizeTown(name.replace(/['\u2019]/g, ''));
}

/**
 * Names a registry town's row may carry beyond the combiner's aliases, where
 * the match is certain for every year the Tax tables on file cover (FY2020 on).
 * Used for the published homestead rate (here and in journey-years.ts), not for
 * the combiner's CLA, which keeps TAX_NAME_ALIASES only.
 *
 * - Underhill: the table has one "Underhill" row. The registry's other
 *   candidate, Underhill ID, closed on 2015-07-01, so from FY2020 the row can
 *   only be Underhill Town. The CLA join uses the same row (via `taxRateRowName`)
 *   because `TAX_NAME_ALIASES` does not carry "underhill town" as a key — adding
 *   it there would change the label, which must stay "Underhill Town".
 * - Warrens Grant: printed "Warren Gore" in most years, "Warren's Gore" in FY2023.
 */
export const TAX_RATE_EXTRA_NAMES: Record<string, string[]> = {
  'underhill town': ['underhill'],
  'warrens grant': ['warrens gore'],
};

/**
 * The Tax table row name (a `taxKey`) that holds a registry town's published
 * rate: its own key or alias first, then its extra names; the first one the
 * table has. `own` is `taxKey(registry name)`.
 */
export function taxRateRowName(own: string, has: (name: string) => boolean): string | undefined {
  return [TAX_NAME_ALIASES[own] ?? own, ...(TAX_RATE_EXTRA_NAMES[own] ?? [])].find(has);
}

function isDistrictLike(e: RegistryEntity): boolean {
  return e.type === 'ud' || (e.type === 'town' && !e.operated_by && !e.reporting_only);
}

function latestSpending(
  spending: CombinerInputs['resolved']['spending'][string] | undefined,
): number | null {
  const v = spending?.[String(COMBINER_FISCAL_YEAR)]?.value;
  return typeof v === 'number' && v > 0 ? v : null;
}

/** One grade count the state hides (or does not give) in the two-year window the average uses. */
export interface AdmHiddenCount {
  readonly year: number;
  readonly band: string;
  readonly source: 'withheld' | 'unavailable';
  /** The published lower limit of a withheld count; null when there is none, and for an unavailable count. */
  readonly low: number | null;
}

/**
 * The hidden grade counts in the two latest years up to the fiscal year, oldest
 * year first. Later years are preliminary counts for a year that has not been
 * taxed yet. `admBlockers` words each one; `lower_limit_ok` reads the limits.
 */
export function admHiddenCounts(years: AdmYear[] | null): ReadonlyArray<AdmHiddenCount> {
  if (!years || years.length === 0) return [];
  const out: AdmHiddenCount[] = [];
  const usable = years.filter((y) => y.year <= COMBINER_FISCAL_YEAR);
  for (const y of [...usable].sort((a, b) => b.year - a.year).slice(0, 2).sort((a, b) => a.year - b.year)) {
    for (const [band, b] of Object.entries(y.bands)) {
      if (b.source === 'withheld') {
        const low = b.range?.low;
        out.push({ year: y.year, band, source: 'withheld', low: typeof low === 'number' ? low : null });
      } else if (b.source === 'unknown' || b.value === null) {
        out.push({ year: y.year, band, source: 'unavailable', low: null });
      }
    }
  }
  return out;
}

function admBlockers(years: AdmYear[] | null): string[] {
  if (!years || years.length === 0) {
    return ['No average daily membership (students counted) is available.'];
  }
  return admHiddenCounts(years).map((h) =>
    h.source === 'withheld'
      ? `Average daily membership for ${BAND_LABELS[h.band] ?? h.band} in ${h.year} is withheld by the state.`
      : `Average daily membership for ${BAND_LABELS[h.band] ?? h.band} in ${h.year} is not available.`,
  );
}

function spedFederalFor(slug: string, idea: CombinerInputs['ideaCounts']): SpedFederal | null {
  const lea = idea?.leas.find((l) => l.entity === slug);
  if (!idea || !lea) return null;
  const g = groupRanges(lea).groups;
  const four = [g.low, g.medium, g.high, g.very_high];
  return {
    fiscal_year: idea.fiscal_year,
    lower: airLowerBounds(lea),
    upper: four.map((x) => x.max) as SpedFederal['upper'],
  };
}

export function buildCombinerData(inputs: CombinerInputs): CombinerData {
  const bySlug = new Map(inputs.registry.map((e) => [e.slug, e] as const));
  const { resolved } = inputs;

  // Towns served by each district: the registry's member towns, plus whatever
  // EdSpend says. A town that runs its own school is its own district.
  const memberTowns = new Map<string, Set<string>>();
  const addMember = (district: string, town: string): void => {
    (memberTowns.get(district) ?? memberTowns.set(district, new Set()).get(district)!).add(town);
  };
  for (const e of inputs.registry) {
    if (!isDistrictLike(e)) continue;
    if (e.type === 'ud') for (const t of e.member_towns ?? []) addMember(e.slug, t);
    else addMember(e.slug, e.slug);
  }
  for (const t of inputs.edspendTowns) {
    const own = bySlug.get(t.entity);
    if (own && own.type === 'town' && !own.operated_by && !t.union_districts?.length) addMember(t.entity, t.entity);
    for (const ud of t.union_districts ?? []) if (ud.entity) addMember(ud.entity, t.entity);
  }

  const schoolsByDistrict = new Map<string, CombinerSchool[]>();
  for (const sc of inputs.schools ?? []) {
    if (!sc.operated_by) continue;
    (schoolsByDistrict.get(sc.operated_by) ?? schoolsByDistrict.set(sc.operated_by, []).get(sc.operated_by)!).push({
      name: sc.name,
      grades: sc.grades_as_stated,
      average_enrollment: sc.average_enrollment,
      average_grade_size: sc.average_grade_size,
      small_screen_met: sc.small_screen_met,
      blank_reason: sc.small_screen_blank_reason,
    });
  }
  for (const list of schoolsByDistrict.values()) list.sort((a, b) => a.name.localeCompare(b.name));

  const districts: Record<string, CombinerDistrict> = {};
  const slugs = new Set<string>();
  for (const e of inputs.registry) {
    if (!isDistrictLike(e)) continue;
    // Keep districts that still exist or that the build has any figures for;
    // a long-closed district with nothing published is not a choice.
    const hasData =
      e.slug in resolved.entities || e.slug in resolved.spending || !e.effective_to;
    if (hasData) slugs.add(e.slug);
  }
  // A town that EdSpend lists as a district of its own (an elementary school
  // district) is one even when the registry says a union district operates it.
  for (const slug of [...Object.keys(resolved.spending), ...Object.keys(resolved.entities)]) {
    const e = bySlug.get(slug);
    if (e && (e.type === 'ud' || (e.type === 'town' && !e.reporting_only))) slugs.add(slug);
  }
  for (const g of inputs.groupings) for (const m of g.members) if (bySlug.has(m)) slugs.add(m);
  // A town district serves its own town.
  for (const slug of slugs) if (bySlug.get(slug)!.type === 'town') addMember(slug, slug);

  const weightingByEntity = new Map((inputs.weightingFy26?.districts ?? []).map((d) => [d.entity, d] as const));

  for (const slug of [...slugs].sort()) {
    const e = bySlug.get(slug)!;
    const raw = resolved.entities[slug];
    const adm_years: AdmYear[] | null = raw
      ? Object.entries(raw)
          .map(([year, bands]) => ({ year: Number(year), bands }))
          .sort((a, b) => a.year - b.year)
      : null;
    const spending = latestSpending(resolved.spending[slug]);
    const weightingRow = weightingByEntity.get(slug);
    const adm_long_term = weightingRow ? districtLongTermCounts(weightingRow) : null;
    const blockers: string[] = [];
    if (spending === null) blockers.push('No published education spending.');
    // AOE's long-term counts stand in for the town sums, so their hidden counts block nothing.
    if (!adm_long_term) blockers.push(...admBlockers(adm_years));
    if (!memberTowns.get(slug)?.size) blockers.push('No member towns are listed for it.');
    // Every blocker must be a withheld grade count with a limit above 0. The
    // blocker count check rules out the spending, no-count and no-town blockers;
    // the source check rules out the unavailable counts.
    const hidden = adm_long_term ? [] : admHiddenCounts(adm_years);
    const lower_limit_ok =
      blockers.length > 0 &&
      blockers.length === hidden.length &&
      hidden.every((h) => h.source === 'withheld' && h.low !== null && h.low > 0);
    districts[slug] = {
      entity: slug,
      label: resolved.labels[slug]?.name ?? e.name,
      su: e.supervisory_union ?? null,
      towns: [...(memberTowns.get(slug) ?? [])].sort(),
      adm_years,
      spending,
      // Not published per district outside AOE's weighting file: the subgroup table is by town of
      // residence. A district in the weighting file takes AOE's own counts (sums of its member
      // rows, Q42); for any other the page sums the picked towns' cells (CombinerTown.ell_sy25 /
      // frl_sy25) as a labeled estimate. The free-or-reduced-lunch count is not the 185% poverty
      // count the law uses.
      state_placed_fte: null,
      poverty_185_fpl: weightingRow ? weightingRow.poverty_count : null,
      english_learners: weightingRow ? weightingRow.el_count : null,
      act84_decrease: resolved.act84[slug]?.value ?? null,
      sped_federal: spedFederalFor(slug, inputs.ideaCounts),
      schools: schoolsByDistrict.get(slug) ?? [],
      blockers,
      lower_limit_ok,
      adm_long_term,
      aoe_weights: weightingRow ? districtPublishedWeights(weightingRow) : null,
    };
  }

  // Tax Department rows by normalised name.
  const taxByName = new Map(inputs.taxRates.map((r) => [normalizeTown(r.town), r] as const));
  // The published homestead rate comes from the same table, read with the name rule
  // the /my/ pages use (journey-years.ts), so both pages compare with one rate.
  const taxByRateKey = new Map(inputs.taxRates.map((r) => [taxKey(r.town), r] as const));

  const districtsOfTown = new Map<string, string[]>();
  for (const d of Object.values(districts)) {
    for (const t of d.towns) {
      (districtsOfTown.get(t) ?? districtsOfTown.set(t, []).get(t)!).push(d.entity);
    }
  }

  const censusByTown = new Map((inputs.censusTowns ?? []).map((t) => [t.entity, t] as const));
  // AOE's sparsity record at the July 1 estimate the fiscal year uses. No fallback to another
  // year: a record without it gives no State figure at all.
  const densityYear = densityYearFor(COMBINER_FISCAL_YEAR);
  const sparsity = inputs.sparsity?.population_years.includes(densityYear) ? inputs.sparsity : null;
  if (sparsity && sparsity.area_measure !== 'aland_plus_awater') {
    throw new Error(`buildCombinerData: the sparsity record's area is ${sparsity.area_measure}, expected aland_plus_awater`);
  }
  const sparsityByTown = new Map((sparsity?.towns ?? []).map((t) => [t.entity, t] as const));
  const stateDistricts = stateDistrictsByTown(inputs.weightingFy26);
  const subgroupByTown = new Map((inputs.subgroupTowns ?? []).map((t) => [t.slug, t] as const));
  const subgroupCell = (slug: string, kind: 'ell' | 'nslelg'): TownCount => {
    const t = subgroupByTown.get(slug);
    if (!t) return null;
    if ('absent' in t) return t.absent === 'no_resident_students' ? { value: 0 } : null;
    return t[kind];
  };
  const towns: Record<string, CombinerTown> = {};
  for (const [slug, serving] of [...districtsOfTown].sort(([a], [b]) => a.localeCompare(b))) {
    const e = bySlug.get(slug);
    if (!e) continue;
    const key = normalizeTown(e.name);
    const row = taxByName.get(TAX_NAME_ALIASES[key] ?? key);
    const rateName = taxRateRowName(taxKey(e.name), (n) => taxByRateKey.has(n));
    const rate = rateName === undefined ? undefined : taxByRateKey.get(rateName)?.homestead_rate;
    const claRow = row ?? (rateName !== undefined ? taxByRateKey.get(rateName) : undefined);
    const st = sparsityByTown.get(slug);
    const statePopulation = st?.population[String(densityYear)];
    const hasState = st !== undefined && typeof statePopulation === 'number';
    towns[slug] = {
      label: row?.town ?? e.name,
      cla: claRow ? claRow.cla : null,
      cla_source: claRow ? `Vermont Tax Department FY${COMBINER_FISCAL_YEAR} education tax rates table, row "${claRow.town}"` : null,
      published_homestead_rate: typeof rate === 'number' ? rate : null,
      land_area_sq_mi: censusByTown.get(slug)?.land_area_sq_mi ?? null,
      population_2020: censusByTown.get(slug)?.population?.['decennial_2020'] ?? null,
      population_2025: censusByTown.get(slug)?.population?.['pep_july1_2025'] ?? null,
      county: censusByTown.get(slug)?.county ?? null,
      ell_sy25: subgroupCell(slug, 'ell'),
      frl_sy25: subgroupCell(slug, 'nslelg'),
      state_population: hasState ? statePopulation : null,
      state_land_sq_mi: hasState ? st.land_sq_mi : null,
      state_water_sq_mi: hasState ? st.water_sq_mi : null,
      state_municipality: hasState ? st.municipality : null,
      state_part_of: hasState ? (st.part_of ?? null) : null,
      districts: serving.sort(),
      state_districts: stateDistricts.get(slug) ?? null,
    };
  }

  const sus: CombinerData['sus'] = {};
  for (const d of Object.values(districts)) {
    if (!d.su) continue;
    (sus[d.su] ??= { label: bySlug.get(d.su)?.name ?? d.su, districts: [] }).districts.push(d.entity);
  }
  for (const s of Object.values(sus)) s.districts.sort();

  const not_listed = (inputs.notListed ?? []).map((n) => {
    if (!(n.entity in districts)) throw new Error(`buildCombinerData: not-listed place ${n.entity} is not a district in the data`);
    return { ...n };
  });

  // Each district's State density per fiscal year, added after every other field is built.
  const densities =
    inputs.sparsity || inputs.weightingFy28
      ? districtDensities({
          districts: Object.values(districts),
          sparsity: inputs.sparsity ?? null,
          calculators: inputs.weightingFy28 ? [inputs.weightingFy28] : [],
        })
      : null;
  if (densities) {
    for (const [slug, d] of Object.entries(districts)) {
      districts[slug] = { ...d, state_density_by_year: densities.byDistrict[slug] ?? {} };
    }
  }

  return {
    fiscal_year: COMBINER_FISCAL_YEAR,
    districts,
    towns,
    sus,
    groupings: inputs.groupings.map((g) => ({ number: g.number, name: g.name, members: [...g.members] })),
    not_listed,
    ...(sparsity
      ? {
          state_density: {
            population_year: densityYear,
            census_vintage: sparsity.census_vintage,
            source: STATE_DENSITY_SOURCE,
            area: 'land_plus_water' as const,
            water_source: sparsity.water_source.vintage,
          },
        }
      : {}),
    ...(densities && Object.keys(densities.sources).length > 0 ? { district_density_sources: densities.sources } : {}),
  };
}
