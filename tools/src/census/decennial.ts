/**
 * Decennial census, by Vermont town: population, age bands, housing units,
 * homes kept for seasonal use, and (2000 only) income and poverty.
 *
 * SOURCES (docs/economics/sources-reachability.md, section 2.2)
 *
 *   2000  api.census.gov/data/2000/dec/sf1   age, housing, seasonal homes
 *         api.census.gov/data/2000/dec/sf3   median household income, poverty (1999)
 *   2010  api.census.gov/data/2010/dec/sf1
 *   2020  api.census.gov/data/2020/dec/dhc
 *
 * The three censuses use DIFFERENT variable codes for the same thing, and the
 * seasonal-homes row moves: H005005 in 2000 (rented and sold-not-occupied are
 * one row), H005006 in 2010 and H5_006N in 2020 (that row is split in two). A
 * hard-coded code from one year silently reads "vacant, other" in another, so
 * the codes are a table keyed by year, never inferred.
 *
 * AGE BANDS are fixed: under 5, 5-17, 18-34, 35-64, 65 and over. They are sums
 * of the sex-by-age cells (P012 / P12): 49 cells, identical layout in all three
 * censuses. Cell 001 is the total, 002 male total, 003-025 the 23 male age
 * groups, 026 female total, 027-049 the same 23 groups for women. The totals
 * are not requested (they would push a request past the API's 50-variable
 * limit); instead every row's bands must add up to its total population, and a
 * row that does not is an error, not a rounding.
 *
 *   under 5  male 003      female 027
 *   5-17     male 004-006  female 028-030
 *   18-34    male 007-012  female 031-036
 *   35-64    male 013-019  female 037-043
 *   65+      male 020-025  female 044-049
 *
 * SF3 is a sample of the long form, so its population (Plymouth 560) differs
 * from SF1's count (555). SF1 is the population; SF3 supplies only the 1999
 * income and the poverty counts, and its universe is kept beside them.
 */

import type { RegistryEntity } from '../registry/types.ts';
import { rowGeoid, type CensusRows } from './api.ts';
import { joinSubdivisions } from './town-join.ts';

export type DecennialYear = 2000 | 2010 | 2020;

export interface AgeBands {
  under5: number;
  a5_17: number;
  a18_34: number;
  a35_64: number;
  a65plus: number;
}

export interface DecennialTown {
  total: number;
  age: AgeBands;
  housing_units: number;
  seasonal_vacant: number;
  median_hh_income?: number;
  poverty_universe?: number;
  below_poverty?: number;
}

export interface DecennialCodes {
  readonly total: string;
  /** The 23 male age groups, cells 003-025, in order. */
  readonly maleAge: readonly string[];
  /** The 23 female age groups, cells 027-049, in order. */
  readonly femaleAge: readonly string[];
  readonly housingUnits: string;
  readonly seasonalVacant: string;
}

function cells(prefix: string, suffix: string, from: number, to: number): string[] {
  const out: string[] = [];
  for (let n = from; n <= to; n++) out.push(`${prefix}${String(n).padStart(3, '0')}${suffix}`);
  return out;
}

export const DECENNIAL_CODES: Readonly<Record<DecennialYear, DecennialCodes>> = {
  2000: {
    total: 'P001001',
    maleAge: cells('P012', '', 3, 25),
    femaleAge: cells('P012', '', 27, 49),
    housingUnits: 'H001001',
    seasonalVacant: 'H005005',
  },
  2010: {
    total: 'P001001',
    maleAge: cells('P012', '', 3, 25),
    femaleAge: cells('P012', '', 27, 49),
    housingUnits: 'H001001',
    seasonalVacant: 'H005006',
  },
  2020: {
    total: 'P1_001N',
    maleAge: cells('P12_', 'N', 3, 25),
    femaleAge: cells('P12_', 'N', 27, 49),
    housingUnits: 'H1_001N',
    seasonalVacant: 'H5_006N',
  },
};

/** API dataset paths, and the variables each answers for. */
export const DECENNIAL_DATASETS: Readonly<Record<DecennialYear, string>> = {
  2000: '2000/dec/sf1',
  2010: '2010/dec/sf1',
  2020: '2020/dec/dhc',
};
export const SF3_DATASET = '2000/dec/sf3';
export const SF3_VARIABLES = ['P053001', 'P087001', 'P087002'] as const;

/** Offsets into the 23 age groups where each band starts; the last band runs to 23. */
const BAND_STARTS = [0, 1, 4, 10, 17, 23] as const;

/** Variables for one request: total, housing, seasonal homes, and the 46 age cells. */
export function decennialVariables(codes: DecennialCodes): string[] {
  return [codes.total, codes.housingUnits, codes.seasonalVacant, ...codes.maleAge, ...codes.femaleAge];
}

function indexer(table: CensusRows, where: string): (name: string) => number {
  return (name) => {
    const at = table.header.indexOf(name);
    if (at < 0) {
      throw new Error(
        `${where}: the table has no ${name} column. Columns present: ${table.header.join(', ')}. ` +
          `Not falling back to a positional read -- a shifted column would put one measure in another.`,
      );
    }
    return at;
  };
}

function count(cell: string | null | undefined, what: string, where: string): number {
  const n = cell === null || cell === undefined || cell === '' ? NaN : Number(cell);
  if (!Number.isFinite(n) || n < 0) {
    throw new Error(`${where}: ${what} is "${String(cell)}", not a count.`);
  }
  return n;
}

export function parseDecennial(
  table: CensusRows,
  year: DecennialYear,
  codes: DecennialCodes,
): Map<string, DecennialTown> {
  const where = `${year} decennial`;
  const col = indexer(table, where);
  const totalAt = col(codes.total);
  const housingAt = col(codes.housingUnits);
  const seasonalAt = col(codes.seasonalVacant);
  const maleAt = codes.maleAge.map(col);
  const femaleAt = codes.femaleAge.map(col);

  const out = new Map<string, DecennialTown>();
  for (const row of table.rows) {
    const geoid = rowGeoid(table, row);
    const label = `${where} ${geoid}`;
    const total = count(row[totalAt], codes.total, label);
    const bandSums: number[] = [];
    for (let b = 0; b < 5; b++) {
      let sum = 0;
      for (let i = BAND_STARTS[b] as number; i < (BAND_STARTS[b + 1] as number); i++) {
        sum += count(row[maleAt[i] as number], codes.maleAge[i] as string, label);
        sum += count(row[femaleAt[i] as number], codes.femaleAge[i] as string, label);
      }
      bandSums.push(sum);
    }
    const [under5, a5_17, a18_34, a35_64, a65plus] = bandSums as [number, number, number, number, number];
    const bandTotal = under5 + a5_17 + a18_34 + a35_64 + a65plus;
    if (bandTotal !== total) {
      throw new Error(
        `${label}: the age bands add up to ${bandTotal} but the total population is ${total}. ` +
          `A band boundary or a cell code is wrong.`,
      );
    }
    out.set(geoid, {
      total,
      age: { under5, a5_17, a18_34, a35_64, a65plus },
      housing_units: count(row[housingAt], codes.housingUnits, label),
      seasonal_vacant: count(row[seasonalAt], codes.seasonalVacant, label),
    });
  }
  return out;
}

export interface Sf3Town {
  median_hh_income?: number;
  poverty_universe?: number;
  below_poverty?: number;
}

/**
 * 2000 SF3: median household income in 1999 (P053001), the poverty universe
 * (P087001) and people below the poverty line (P087002). A median of 0, or no
 * value, is "no households to take a median of" and is left out rather than
 * stored as an income of zero.
 */
export function parseDecennialSf3(table: CensusRows): Map<string, Sf3Town> {
  const col = indexer(table, '2000 SF3');
  const medianAt = col('P053001');
  const universeAt = col('P087001');
  const belowAt = col('P087002');
  const out = new Map<string, Sf3Town>();
  for (const row of table.rows) {
    const geoid = rowGeoid(table, row);
    const label = `2000 SF3 ${geoid}`;
    const town: Sf3Town = {};
    const medianCell = row[medianAt];
    if (medianCell !== null && medianCell !== undefined && medianCell !== '') {
      const median = Number(medianCell);
      if (!Number.isFinite(median)) throw new Error(`${label}: P053001 is "${medianCell}", not a number.`);
      if (median > 0) town.median_hh_income = median;
    }
    town.poverty_universe = count(row[universeAt], 'P087001', label);
    town.below_poverty = count(row[belowAt], 'P087002', label);
    out.set(geoid, town);
  }
  return out;
}

/** Each subdivision's name as the API published it, by GEOID. */
export function subdivisionNames(table: CensusRows): Map<string, string> {
  const nameAt = indexer(table, 'names')('NAME');
  return new Map(table.rows.map((row) => [rowGeoid(table, row), row[nameAt] as string]));
}

export interface DecennialYearInput {
  readonly year: DecennialYear;
  readonly towns: ReadonlyMap<string, DecennialTown>;
  readonly names: ReadonlyMap<string, string>;
}

export interface DecennialWarehouseTown {
  entity: string;
  /** The most recent census's GEOID. Earlier ones are in `geoid_by_year`. */
  geoid: string;
  geoid_by_year: Record<string, string>;
  years: Record<string, DecennialTown>;
}

export interface Unjoined {
  geoid: string;
  name: string;
  year: number;
}

/**
 * One row per registry town across all censuses.
 *
 * Joins by NAME through the registry (with the respelled-town map), not by
 * GEOID, because the GEOID of Ferrisburgh, Alburgh and Enosburgh changes
 * between censuses. A subdivision with no registry town is listed in `unjoined`
 * with its name and year. It is never dropped: an unexplained absence from a
 * town's series would read as "the town had no data".
 */
export function assembleDecennial(
  perYear: readonly DecennialYearInput[],
  sf3: ReadonlyMap<string, Sf3Town>,
  registry: ReadonlyMap<string, RegistryEntity>,
): { towns: DecennialWarehouseTown[]; unjoined: Unjoined[] } {
  const byEntity = new Map<string, DecennialWarehouseTown>();
  const unjoined: Unjoined[] = [];

  for (const { year, towns, names } of [...perYear].sort((a, b) => a.year - b.year)) {
    const subdivisions = [...towns.keys()].map((geoid) => ({ geoid, name: names.get(geoid) ?? geoid }));
    for (const joined of joinSubdivisions(subdivisions, registry)) {
      if (!joined.entity) {
        unjoined.push({ geoid: joined.geoid, name: joined.name, year });
        continue;
      }
      let record = byEntity.get(joined.entity);
      if (!record) {
        record = { entity: joined.entity, geoid: joined.geoid, geoid_by_year: {}, years: {} };
        byEntity.set(joined.entity, record);
      }
      record.geoid = joined.geoid;
      record.geoid_by_year[String(year)] = joined.geoid;
      const town: DecennialTown = { ...(towns.get(joined.geoid) as DecennialTown) };
      if (year === 2000) Object.assign(town, sf3.get(joined.geoid) ?? {});
      record.years[String(year)] = town;
    }
  }

  unjoined.sort((a, b) => a.year - b.year || a.geoid.localeCompare(b.geoid));
  return {
    towns: [...byEntity.values()].sort((a, b) => a.entity.localeCompare(b.entity)),
    unjoined,
  };
}
