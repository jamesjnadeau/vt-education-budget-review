/**
 * Warehouse records for the AOE weighting workbooks, one per fiscal year, and
 * the loader the rest of the tools use to read them back.
 *
 * Ids join to registry entities through warehouse/aoe-edspend/fy2026.yaml
 * (`aoe_org_id` on towns[] and districts[]); no AOE ID changed between FY25
 * and FY26. An id that joins to nothing throws: a record with a missing
 * district would quietly drop it from every statewide total.
 *
 * Figures are transcribed as AOE printed them, only stripped of floating-point
 * noise (rounded to 4 decimal places; every source figure has at most 2).
 */

import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import type { PublishedComponents } from '@vt-budget/model';
import { parse as parseYaml } from 'yaml';

import { PATHS } from '../../paths.ts';
import type { Fy25Weighting, Fy26Weighting, Fy27Row, Fy28Weighting } from './parse.ts';

export const COUNTS_AS_ADMINISTERED_SOURCE =
  'intake/aoe-guidance/2026-12-11-ltwadm-calculation-error/press-release.txt';

/** An AOE organisation id (T-town or U-union district) to its registry slug. */
export type IdMap = ReadonlyMap<string, string>;

export interface BuildOptions {
  readonly source: string;
  readonly ids: IdMap;
  readonly extracted_by: string;
  readonly extracted_date: string;
}

export interface Fy26MemberRow {
  readonly town_entity: string;
  readonly town_id: string;
  readonly lt_adm: number;
  readonly grade_weighted: { prek: number; middle: number; secondary: number };
  /** Long-term grade counts (FY26 columns 9, 11, 13): prekindergarten, grades 6-8, grades 9-12. */
  readonly grade_counts: { prek: number; middle: number; secondary: number };
  readonly poverty_count: number;
  readonly poverty_weighted: number | null;
  readonly el_count: number;
  readonly el_weighted: number | null;
  readonly sparsity_weighted: number;
  readonly small_school_weighted: number;
  readonly ltwadm: number | null;
}

export interface Fy26District {
  readonly entity: string;
  readonly aoe_org_id: string;
  readonly rows: ReadonlyArray<Fy26MemberRow>;
  readonly ltwadm_published: number;
  /** Sums of the member rows. */
  readonly poverty_count: number;
  readonly el_count: number;
}

export interface Fy26Town {
  readonly entity: string;
  readonly aoe_org_id: string;
  /** Column 34: the town's LTWADM across all its districts. */
  readonly total_ltwadm: number;
  /** Column 30 of each member row: the town's share in each district. */
  readonly by_district: ReadonlyArray<{ entity: string; aoe_org_id: string; ltwadm: number }>;
}

interface RecordHead {
  readonly schema_version: '1.0';
  readonly source: string;
  readonly fiscal_year: number;
  /**
   * How AOE counted poverty and English learners in this file: one year
   * (FY2025-FY2027, the admitted error) or the two-year average the statute
   * requires (the FY2028 calculator from its Dec. 4 version on).
   */
  readonly counts_as_administered: 'single_year' | 'two_year';
  readonly counts_as_administered_source: string;
  readonly extracted_by: string;
  readonly extracted_date: string;
}

export interface Fy26Record extends RecordHead {
  readonly statewide_ltwadm: number;
  readonly districts: ReadonlyArray<Fy26District>;
  readonly towns: ReadonlyArray<Fy26Town>;
}

export interface Fy25District {
  readonly entity: string;
  readonly aoe_org_id: string;
  readonly lt_adm: number;
  readonly poverty_count: number;
  readonly el_count: number;
  readonly education_spending: number;
}

export interface Fy25Record extends RecordHead {
  readonly districts: ReadonlyArray<Fy25District>;
}

export type Suppressed = { readonly suppressed: true };
export type Figure = number | Suppressed;

export interface Fy27District {
  readonly entity: string;
  readonly aoe_org_id: string;
  readonly two_year_adm: Figure;
  readonly grade: Figure;
  readonly poverty_plus_el: Figure;
  readonly sparsity: Figure;
  readonly small_school: Figure;
  readonly ltwadm: Figure;
}

export interface Fy27Record extends RecordHead {
  /** The sheet's own "Totals:" cell. */
  readonly statewide_ltwadm_sheet_total: number;
  /** Sum of the unsuppressed district figures; the gap to the sheet total is the suppressed districts. */
  readonly statewide_ltwadm_unsuppressed_sum: number;
  readonly districts: ReadonlyArray<Fy27District>;
}

export interface Fy28MemberRow {
  readonly town_entity: string;
  readonly town_id: string;
  readonly lt_adm: number;
  readonly grade_weighted: { prek: number; middle: number; secondary: number };
  /** Long-term grade counts, with K-5 (which carries no weight). */
  readonly grade_counts: { prek: number; k5: number; middle: number; secondary: number };
  /** Two-year average, then the two years it averages. */
  readonly poverty_count: number;
  readonly poverty_counts_by_year: { prior: number; current: number };
  readonly poverty_weighted: number;
  readonly el_count: number;
  readonly el_counts_by_year: { prior: number; current: number };
  readonly el_weighted: number;
  readonly sparsity_weighted: number;
  /** Small-school two-year enrollment counts as printed; union member rows can carry a weight with count 0. */
  readonly small_school_counts: { under_100: number; from_100_to_250: number };
  readonly small_school_weighted: number;
  /** The calculator's town area (VCGI, includes water) and population. */
  readonly town_area_sq_mi: number;
  readonly town_population: number;
  readonly ltwadm: number;
}

export interface Fy28District {
  readonly entity: string;
  readonly aoe_org_id: string;
  readonly rows: ReadonlyArray<Fy28MemberRow>;
  readonly ltwadm_published: number;
  readonly poverty_count: number;
  readonly el_count: number;
  readonly area_sq_mi: number;
  readonly population: number;
  readonly persons_per_square_mile: number;
}

export interface Fy28Record extends RecordHead {
  /** AOE has not certified FY2028 LTWADM; the calculator is re-posted as data are verified. */
  readonly status: 'preliminary';
  /** The calculator's "Data as of" date. */
  readonly data_as_of: string;
  /** The calculator's population header, e.g. "2025 census". */
  readonly population_basis: string;
  readonly statewide_ltwadm: number;
  readonly districts: ReadonlyArray<Fy28District>;
  readonly towns: ReadonlyArray<Fy26Town>;
}

export type WeightingRecord = Fy25Record | Fy26Record | Fy27Record | Fy28Record;

const round = (n: number, places = 4): number => {
  const f = 10 ** places;
  return Math.round(n * f) / f;
};

function resolver(ids: IdMap, label: string): (id: string) => string {
  return (id) => {
    const e = ids.get(id);
    if (!e) throw new Error(`${label}: AOE ID "${id}" matches no entity in warehouse/aoe-edspend/fy2026.yaml`);
    return e;
  };
}

function head(fiscal_year: number, o: BuildOptions, counts: RecordHead['counts_as_administered'] = 'single_year'): RecordHead {
  return {
    schema_version: '1.0',
    source: o.source,
    fiscal_year,
    counts_as_administered: counts,
    counts_as_administered_source: COUNTS_AS_ADMINISTERED_SOURCE,
    extracted_by: o.extracted_by,
    extracted_date: o.extracted_date,
  };
}

export function buildFy26(parsed: Fy26Weighting, o: BuildOptions): Fy26Record {
  const entityOf = resolver(o.ids, 'FY26 weighting');
  const byDistrict = new Map<string, Fy26MemberRow[]>();
  const townShares = new Map<string, { entity: string; aoe_org_id: string; ltwadm: number }[]>();

  for (const r of parsed.rows) {
    const districtEntity = entityOf(r.district_id);
    const townEntity = entityOf(r.town_id as string);
    if (!r.grade_counts) throw new Error(`FY26 weighting: member row ${r.town_id} in ${r.district_id} has no grade counts`);
    const row: Fy26MemberRow = {
      town_entity: townEntity,
      town_id: r.town_id as string,
      lt_adm: round(r.lt_adm),
      grade_weighted: {
        prek: round(r.grade_weighted.prek),
        middle: round(r.grade_weighted.middle),
        secondary: round(r.grade_weighted.secondary),
      },
      grade_counts: {
        prek: round(r.grade_counts.prek),
        middle: round(r.grade_counts.middle),
        secondary: round(r.grade_counts.secondary),
      },
      poverty_count: round(r.poverty_count),
      poverty_weighted: r.poverty_weighted === null ? null : round(r.poverty_weighted),
      el_count: round(r.el_count),
      el_weighted: r.el_weighted === null ? null : round(r.el_weighted),
      sparsity_weighted: round(r.sparsity_weighted),
      small_school_weighted: round(r.small_school_weighted),
      ltwadm: r.ltwadm === null ? null : round(r.ltwadm),
    };
    byDistrict.set(r.district_id, [...(byDistrict.get(r.district_id) ?? []), row]);
    if (r.ltwadm !== null) {
      townShares.set(r.town_id as string, [
        ...(townShares.get(r.town_id as string) ?? []),
        { entity: districtEntity, aoe_org_id: r.district_id, ltwadm: round(r.ltwadm) },
      ]);
    }
  }

  const districts: Fy26District[] = [...byDistrict.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([id, rows]) => {
      const published = parsed.district_ltwadm[id];
      if (published === undefined) throw new Error(`FY26 weighting: district ${id} has no published LTWADM total`);
      return {
        entity: entityOf(id),
        aoe_org_id: id,
        rows,
        ltwadm_published: round(published),
        poverty_count: round(rows.reduce((a, r) => a + r.poverty_count, 0)),
        el_count: round(rows.reduce((a, r) => a + r.el_count, 0)),
      };
    });

  const towns: Fy26Town[] = Object.entries(parsed.town_total_ltwadm)
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([id, total]) => ({
      entity: entityOf(id),
      aoe_org_id: id,
      total_ltwadm: round(total),
      by_district: (townShares.get(id) ?? []).sort((a, b) => a.aoe_org_id.localeCompare(b.aoe_org_id)),
    }));

  return {
    ...head(2026, o),
    statewide_ltwadm: round(parsed.statewide_ltwadm),
    districts,
    towns,
  };
}

export function buildFy25(parsed: Fy25Weighting, o: BuildOptions): Fy25Record {
  const entityOf = resolver(o.ids, 'FY25 weighting');
  const districts = [...parsed.rows]
    .sort((a, b) => a.district_id.localeCompare(b.district_id))
    .map((r) => {
      const spend = parsed.ed_spending[r.district_id];
      if (spend === undefined) throw new Error(`FY25 weighting: ${r.district_id} has no education spending`);
      return {
        entity: entityOf(r.district_id),
        aoe_org_id: r.district_id,
        lt_adm: round(r.lt_adm),
        poverty_count: round(r.poverty_count),
        el_count: round(r.el_count),
        education_spending: round(spend),
      };
    });
  return { ...head(2025, o), districts };
}

export function buildFy27(rows: ReadonlyArray<Fy27Row>, sheetTotal: number, o: BuildOptions): Fy27Record {
  const entityOf = resolver(o.ids, 'FY27 weighting');
  const fig = (v: number | 'suppressed'): Figure => (v === 'suppressed' ? { suppressed: true } : round(v));
  const districts = [...rows]
    .sort((a, b) => a.district_id.localeCompare(b.district_id))
    .map((r) => ({
      entity: entityOf(r.district_id),
      aoe_org_id: r.district_id,
      two_year_adm: fig(r.two_year_adm),
      grade: fig(r.grade),
      poverty_plus_el: fig(r.poverty_plus_el),
      sparsity: fig(r.sparsity),
      small_school: fig(r.small_school),
      ltwadm: fig(r.ltwadm),
    }));
  return {
    ...head(2027, o),
    statewide_ltwadm_sheet_total: round(sheetTotal, 2),
    statewide_ltwadm_unsuppressed_sum: round(
      rows.reduce((a, r) => a + (typeof r.ltwadm === 'number' ? r.ltwadm : 0), 0),
      2,
    ),
    districts,
  };
}

export function buildFy28(parsed: Fy28Weighting, o: BuildOptions): Fy28Record {
  const entityOf = resolver(o.ids, 'FY28 LTWADM calculator');
  const byDistrict = new Map<string, Fy28MemberRow[]>();
  const townShares = new Map<string, { entity: string; aoe_org_id: string; ltwadm: number }[]>();

  for (const r of parsed.rows) {
    const districtEntity = entityOf(r.district_id);
    const row: Fy28MemberRow = {
      town_entity: entityOf(r.town_id),
      town_id: r.town_id,
      lt_adm: round(r.lt_adm),
      grade_weighted: {
        prek: round(r.grade_weighted.prek),
        middle: round(r.grade_weighted.middle),
        secondary: round(r.grade_weighted.secondary),
      },
      grade_counts: {
        prek: round(r.grade_counts.prek),
        k5: round(r.grade_counts.k5),
        middle: round(r.grade_counts.middle),
        secondary: round(r.grade_counts.secondary),
      },
      poverty_count: round(r.poverty_count),
      poverty_counts_by_year: { prior: round(r.poverty_counts_by_year.prior), current: round(r.poverty_counts_by_year.current) },
      poverty_weighted: round(r.poverty_weighted as number),
      el_count: round(r.el_count),
      el_counts_by_year: { prior: round(r.el_counts_by_year.prior), current: round(r.el_counts_by_year.current) },
      el_weighted: round(r.el_weighted as number),
      sparsity_weighted: round(r.sparsity_weighted),
      small_school_counts: {
        under_100: round(r.small_school_counts.under_100),
        from_100_to_250: round(r.small_school_counts.from_100_to_250),
      },
      small_school_weighted: round(r.small_school_weighted),
      town_area_sq_mi: round(r.town_area_sq_mi),
      town_population: round(r.town_population),
      ltwadm: round(r.ltwadm),
    };
    byDistrict.set(r.district_id, [...(byDistrict.get(r.district_id) ?? []), row]);
    townShares.set(r.town_id, [
      ...(townShares.get(r.town_id) ?? []),
      { entity: districtEntity, aoe_org_id: r.district_id, ltwadm: round(r.ltwadm) },
    ]);
  }

  const districts: Fy28District[] = [...byDistrict.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([id, rows]) => {
      const d = parsed.districts[id];
      if (d === undefined) throw new Error(`FY28 LTWADM calculator: district ${id} has no published LTWADM total`);
      return {
        entity: entityOf(id),
        aoe_org_id: id,
        rows,
        ltwadm_published: round(d.ltwadm),
        poverty_count: round(rows.reduce((a, r) => a + r.poverty_count, 0)),
        el_count: round(rows.reduce((a, r) => a + r.el_count, 0)),
        area_sq_mi: round(d.area_sq_mi),
        population: round(d.population),
        persons_per_square_mile: round(d.persons_per_square_mile),
      };
    });

  const towns: Fy26Town[] = Object.entries(parsed.town_total_ltwadm)
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([id, total]) => ({
      entity: entityOf(id),
      aoe_org_id: id,
      total_ltwadm: round(total),
      by_district: (townShares.get(id) ?? []).sort((a, b) => a.aoe_org_id.localeCompare(b.aoe_org_id)),
    }));

  return {
    ...head(2028, o, 'two_year'),
    status: 'preliminary',
    data_as_of: parsed.data_as_of,
    population_basis: parsed.population_basis,
    statewide_ltwadm: round(parsed.statewide_ltwadm),
    districts,
    towns,
  };
}

/** AOE id -> entity, from the FY26 edspend record's towns[] and districts[]. */
export function edspendIdMap(): IdMap {
  const doc = parseYaml(readFileSync(join(PATHS.warehouse, 'aoe-edspend', 'fy2026.yaml'), 'utf8')) as {
    towns: { entity: string | null; aoe_org_id: string }[];
    districts: { entity: string | null; aoe_org_id: string }[];
  };
  const out = new Map<string, string>();
  for (const e of [...doc.towns, ...doc.districts]) {
    if (!e.entity) continue;
    const seen = out.get(e.aoe_org_id);
    if (seen && seen !== e.entity) throw new Error(`AOE ID ${e.aoe_org_id} maps to both ${seen} and ${e.entity}`);
    out.set(e.aoe_org_id, e.entity);
  }
  return out;
}

export function weightingPath(fy: number): string {
  return join(PATHS.warehouse, 'aoe-weighting', `fy${fy}.yaml`);
}

const cache = new Map<number, WeightingRecord>();

export function loadWeighting(fy: 2025): Fy25Record;
export function loadWeighting(fy: 2026): Fy26Record;
export function loadWeighting(fy: 2027): Fy27Record;
export function loadWeighting(fy: 2028): Fy28Record;
export function loadWeighting(fy: 2025 | 2026 | 2027 | 2028): WeightingRecord {
  const hit = cache.get(fy);
  if (hit) return hit;
  const rec = parseYaml(readFileSync(weightingPath(fy), 'utf8')) as WeightingRecord;
  if (rec.fiscal_year !== fy) throw new Error(`${weightingPath(fy)} is FY${rec.fiscal_year}, expected FY${fy}`);
  cache.set(fy, rec);
  return rec;
}

/**
 * The Task 3 engine input for one FY26 district. Prior-year counts are the
 * district's FY25 totals; null when FY25 has no row for it.
 */
export function publishedComponents(district: Fy26District, fy25: Fy25Record): PublishedComponents {
  const prior = fy25.districts.find((d) => d.entity === district.entity);
  return {
    entity: district.entity,
    fiscal_year: 2026,
    source: `warehouse/aoe-weighting/fy2026.yaml (${district.aoe_org_id})`,
    rows: district.rows.map((r) => ({
      lt_adm: r.lt_adm,
      grade_weighted: r.grade_weighted.prek + r.grade_weighted.middle + r.grade_weighted.secondary,
      sparsity_weighted: r.sparsity_weighted,
      small_school_weighted: r.small_school_weighted,
      poverty_count: r.poverty_count,
      el_count: r.el_count,
    })),
    prior_year_counts: {
      poverty_185_fpl: prior ? prior.poverty_count : null,
      english_learners: prior ? prior.el_count : null,
    },
  };
}
