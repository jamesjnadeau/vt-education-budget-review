/**
 * ACS 5-year estimates by Vermont town, vintages 2009 to the latest published.
 *
 * Source: api.census.gov/data/<vintage>/acs/acs5, `for=county subdivision:*&in=state:50`
 * (docs/economics/sources-reachability.md, section 2.3). A vintage V covers
 * years V-4 to V. Dollar figures are in that vintage's own inflation-adjusted
 * dollars, so a median income is comparable across vintages only after the
 * reader has thought about that; the warehouse does not adjust.
 *
 * AT TOWN SCALE THE MARGINS ARE LARGE (Plymouth: 528 +/-117 against a census
 * count of 641). Every measure therefore carries its margin of error, and the
 * margin is never dropped to make a number look firmer.
 *
 * SENTINELS ARE NOT NUMBERS. The API puts codes in numeric cells:
 *
 *   -666666666   estimate could not be computed: too few sample cases
 *   -999999999   no sample cases / data not available
 *   -222222222   (margin of error) median in an open-ended interval; with an
 *                estimate of -666666666 it is the pair Census sends for a
 *                median income it will not publish
 *   -333333333   (margin of error) median in the lowest or highest interval
 *   -555555555   (margin of error) estimate is controlled, so there is no margin
 *   -888888888   not applicable
 *
 * Read as numbers they wreck a median without raising an error. So:
 *   - a sentinel (or null) ESTIMATE becomes `estimate: null` with a
 *     `blank_reason`: 'suppressed' (Census withheld it for want of sample) or
 *     'not_computed' (not applicable, or the vintage does not publish the
 *     measure at all -- the Gini index is absent from vintage 2009);
 *   - a sentinel or null MARGIN beside a REAL estimate keeps the estimate and
 *     sets `moe: null`. The estimate is real; only its error bound is missing,
 *     and the site says so rather than inventing a bound.
 * Any other non-numeric or negative cell is an error: it is a layout change, and
 * guessing at it is how a wrong number gets into a chart.
 */

import type { RegistryEntity } from '../registry/types.ts';
import { rowGeoid, type CensusRows } from './api.ts';
import type { Unjoined } from './decennial.ts';
import { joinSubdivisions } from './town-join.ts';

export const ACS_MEASURES = [
  'population',
  'median_hh_income',
  'poverty_universe',
  'below_poverty',
  'gini',
  'seasonal_vacant',
  'housing_units',
] as const;
export type AcsMeasure = (typeof ACS_MEASURES)[number];

/** Table cell for each measure; the estimate is `<cell>E`, the margin `<cell>M`. */
export const ACS_CELLS: Readonly<Record<AcsMeasure, string>> = {
  population: 'B01003_001',
  median_hh_income: 'B19013_001',
  poverty_universe: 'B17001_001',
  below_poverty: 'B17001_002',
  gini: 'B19083_001',
  seasonal_vacant: 'B25004_006',
  housing_units: 'B25001_001',
};

export const ACS_FIRST_VINTAGE = 2009;
/** Vintage 2009 has no table B19083 (Gini index). */
const GINI_FIRST_VINTAGE = 2010;

export type BlankReason = 'suppressed' | 'not_computed';

export interface AcsValue {
  estimate: number | null;
  moe: number | null;
  blank_reason?: BlankReason;
}
export type AcsTown = Record<AcsMeasure, AcsValue>;

export function acsMeasuresFor(vintage: number): AcsMeasure[] {
  return ACS_MEASURES.filter((m) => m !== 'gini' || vintage >= GINI_FIRST_VINTAGE);
}

/** Estimate and margin variables for one vintage. */
export function acsVariables(vintage: number): string[] {
  return acsMeasuresFor(vintage).flatMap((m) => [`${ACS_CELLS[m]}E`, `${ACS_CELLS[m]}M`]);
}

/**
 * -666666666 and its relatives: a negative nine-digit number of one repeated
 * digit. Written as "-666666666.000" in the Gini column, which is a float.
 */
const SENTINEL = /^-(\d)\1{8}(?:\.0+)?$/;

export type Cell = { kind: 'number'; value: number } | { kind: 'sentinel'; reason: BlankReason };

/** One API cell as a number or a blank with its reason. Shared with income-brackets.ts. */
export function readCell(raw: string | null | undefined, code: string, where: string): Cell {
  if (raw === null || raw === undefined || raw === '') return { kind: 'sentinel', reason: 'suppressed' };
  if (SENTINEL.test(raw)) {
    return { kind: 'sentinel', reason: raw.startsWith('-888888888') ? 'not_computed' : 'suppressed' };
  }
  const n = Number(raw);
  if (!Number.isFinite(n) || n < 0) {
    throw new Error(`${where}: ${code} is "${raw}", which is neither a number nor a known Census sentinel.`);
  }
  return { kind: 'number', value: n };
}

export function parseAcs(table: CensusRows, vintage: number): Map<string, AcsTown> {
  const published = acsMeasuresFor(vintage);
  const col = (code: string): number => {
    const at = table.header.indexOf(code);
    if (at < 0) {
      throw new Error(
        `ACS ${vintage}: the table has no ${code} column. Columns present: ${table.header.join(', ')}. ` +
          `Not falling back to a positional read.`,
      );
    }
    return at;
  };

  // A measure the vintage does not publish has no column; every other measure
  // must have both, or the layout changed and the run stops.
  const columns = new Map<AcsMeasure, { e: number; m: number } | null>();
  for (const measure of ACS_MEASURES) {
    const e = `${ACS_CELLS[measure]}E`;
    const m = `${ACS_CELLS[measure]}M`;
    columns.set(
      measure,
      !published.includes(measure) && !table.header.includes(e) ? null : { e: col(e), m: col(m) },
    );
  }

  const out = new Map<string, AcsTown>();
  for (const row of table.rows) {
    const geoid = rowGeoid(table, row);
    const where = `ACS ${vintage} ${geoid}`;
    const town = {} as AcsTown;
    for (const measure of ACS_MEASURES) {
      const at = columns.get(measure);
      if (!at) {
        town[measure] = { estimate: null, moe: null, blank_reason: 'not_computed' };
        continue;
      }
      const estimate = readCell(row[at.e], `${ACS_CELLS[measure]}E`, where);
      if (estimate.kind === 'sentinel') {
        town[measure] = { estimate: null, moe: null, blank_reason: estimate.reason };
        continue;
      }
      const moe = readCell(row[at.m], `${ACS_CELLS[measure]}M`, where);
      town[measure] = { estimate: estimate.value, moe: moe.kind === 'number' ? moe.value : null };
    }
    out.set(geoid, town);
  }
  return out;
}

export interface AcsVintageInput {
  readonly vintage: number;
  readonly towns: ReadonlyMap<string, AcsTown>;
  readonly names: ReadonlyMap<string, string>;
}

export interface AcsWarehouseTown {
  entity: string;
  /** The latest vintage's GEOID. */
  geoid: string;
  geoid_by_vintage: Record<string, string>;
  vintages: Record<string, AcsTown>;
}

export interface AcsUnjoined extends Omit<Unjoined, 'year'> {
  vintage: number;
}

/** One row per registry town across vintages; unjoined subdivisions listed by name. */
export function assembleAcs(
  perVintage: readonly AcsVintageInput[],
  registry: ReadonlyMap<string, RegistryEntity>,
): { towns: AcsWarehouseTown[]; unjoined: AcsUnjoined[] } {
  const byEntity = new Map<string, AcsWarehouseTown>();
  const unjoined: AcsUnjoined[] = [];

  for (const { vintage, towns, names } of [...perVintage].sort((a, b) => a.vintage - b.vintage)) {
    const subdivisions = [...towns.keys()].map((geoid) => ({ geoid, name: names.get(geoid) ?? geoid }));
    for (const joined of joinSubdivisions(subdivisions, registry)) {
      if (!joined.entity) {
        unjoined.push({ geoid: joined.geoid, name: joined.name, vintage });
        continue;
      }
      let record = byEntity.get(joined.entity);
      if (!record) {
        record = { entity: joined.entity, geoid: joined.geoid, geoid_by_vintage: {}, vintages: {} };
        byEntity.set(joined.entity, record);
      }
      record.geoid = joined.geoid;
      record.geoid_by_vintage[String(vintage)] = joined.geoid;
      record.vintages[String(vintage)] = towns.get(joined.geoid) as AcsTown;
    }
  }

  unjoined.sort((a, b) => a.vintage - b.vintage || a.geoid.localeCompare(b.geoid));
  return {
    towns: [...byEntity.values()].sort((a, b) => a.entity.localeCompare(b.entity)),
    unjoined,
  };
}
