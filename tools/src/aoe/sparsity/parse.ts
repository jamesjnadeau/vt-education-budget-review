/**
 * Parser for the Agency of Education's "Schools Sparsity and Population
 * Density 2025" workbook (State Board agenda item, 2025-10-10), and the join
 * that adds each municipality's water area from the Census 2023 Gazetteer.
 *
 * Pure: sheets in, typed rows out. The workbook's sheets are found by their
 * first header cell, columns by name, never by position. Every check fails
 * closed and names the sheet and row, because a silently skipped town would
 * drop its people from every district density that includes it.
 *
 * The workbook's area is land only ("Does not include water"). Water comes
 * from the Gazetteer (AWATER_SQMI), joined on the Census name the workbook
 * carries in `Geographic Area`. The join also checks the workbook's land
 * against the Gazetteer's, which proves both use the same Census boundaries.
 */

import type { GazetteerRow } from '../../census/gazetteer.ts';

export class SparsityParseError extends Error {}

export interface SheetRows {
  readonly name: string;
  readonly rows: readonly (readonly unknown[])[];
}

export interface MunicipalityRow {
  readonly geographic_area: string;
  readonly municipality: string;
  /** July 1 population estimates keyed by year ("2020"), in the workbook's column order. */
  readonly population: Readonly<Record<string, number>>;
  readonly land_sq_mi: number;
}

export interface JoinedMunicipality extends MunicipalityRow {
  readonly water_sq_mi: number;
}

const CENSUS_SHEET_FIRST_CELL = 'Geographic Area';
const REQUIRED = ['Geographic Area', 'Municipality', 'ALAND_sqm', 'ALAND_sqmi', 'Density', 'SparseArea'] as const;
const YEAR_COLUMN = /^Y(\d{4})$/;

/** Tolerance for the workbook's land against the Gazetteer's (the Gazetteer rounds to 3 places). */
export const LAND_TOLERANCE_SQ_MI = 0.001;

function findSheet(sheets: readonly SheetRows[], firstCell: string): SheetRows {
  const sheet = sheets.find((s) => String(s.rows[0]?.[0] ?? '').trim() === firstCell);
  if (!sheet) {
    throw new SparsityParseError(
      `No sheet starts with a "${firstCell}" header cell. Sheets: ${sheets.map((s) => s.name).join(', ')}.`,
    );
  }
  return sheet;
}

/** Every municipality row of the CensusPopEstimates sheet. */
export function parseCensusPopEstimates(sheets: readonly SheetRows[]): MunicipalityRow[] {
  const sheet = findSheet(sheets, CENSUS_SHEET_FIRST_CELL);
  const header = (sheet.rows[0] ?? []).map((c) => String(c ?? '').trim());
  const at: Record<string, number> = {};
  for (const column of REQUIRED) {
    const i = header.indexOf(column);
    if (i === -1) {
      throw new SparsityParseError(`Sheet ${sheet.name}: no ${column} column. Columns: ${header.join(', ')}.`);
    }
    at[column] = i;
  }
  const years = header
    .map((h, i) => ({ year: YEAR_COLUMN.exec(h)?.[1], i, h }))
    .filter((y): y is { year: string; i: number; h: string } => y.year !== undefined)
    .sort((a, b) => a.year.localeCompare(b.year));
  if (years.length === 0) {
    throw new SparsityParseError(`Sheet ${sheet.name}: no population year column (Y2020, Y2021, ...).`);
  }

  const out: MunicipalityRow[] = [];
  sheet.rows.slice(1).forEach((row, k) => {
    const where = `Sheet ${sheet.name}, row ${k + 2}`;
    const name = row[at['Municipality'] as number];
    const area = row[at['Geographic Area'] as number];
    if ((name === null || name === undefined || name === '') && (area === null || area === undefined || area === '')) return;
    if (typeof name !== 'string' || typeof area !== 'string' || !name.trim() || !area.trim()) {
      throw new SparsityParseError(`${where}: no Municipality or Geographic Area name.`);
    }
    const population: Record<string, number> = {};
    for (const y of years) {
      const v = row[y.i];
      if (typeof v !== 'number' || !Number.isInteger(v) || v < 0) {
        throw new SparsityParseError(`${where} (${name}): ${y.h} is ${JSON.stringify(v)}, not a whole number of people.`);
      }
      population[y.year] = v;
    }
    const land = row[at['ALAND_sqmi'] as number];
    if (typeof land !== 'number' || !Number.isFinite(land) || land <= 0) {
      throw new SparsityParseError(`${where} (${name}): ALAND_sqmi is ${JSON.stringify(land)}, not a positive area.`);
    }
    out.push({ geographic_area: area.trim(), municipality: name.trim(), population, land_sq_mi: land });
  });
  if (out.length === 0) throw new SparsityParseError(`Sheet ${sheet.name}: no municipality rows.`);
  const seen = new Set<string>();
  for (const r of out) {
    if (seen.has(r.municipality)) throw new SparsityParseError(`Sheet ${sheet.name}: ${r.municipality} appears twice.`);
    seen.add(r.municipality);
  }
  return out;
}

/**
 * The Census population vintage the dictionary names for the CensusPopEstimates
 * year columns ("Vintage 2024 Population Estimates"). Every year column must
 * name the same vintage.
 */
export function censusVintage(sheets: readonly SheetRows[]): number {
  const dict = findSheet(sheets, 'Table');
  const vintages = new Set<number>();
  for (const row of dict.rows.slice(1)) {
    if (String(row[0] ?? '').trim() !== 'CensusPopEstimates' || !YEAR_COLUMN.test(String(row[1] ?? '').trim())) continue;
    const m = /Vintage (\d{4})/.exec(String(row[2] ?? ''));
    if (!m) throw new SparsityParseError(`Sheet ${dict.name}: ${String(row[1])} names no Census Vintage.`);
    vintages.add(Number(m[1]));
  }
  if (vintages.size !== 1) {
    throw new SparsityParseError(
      `Sheet ${dict.name}: the population columns name ${vintages.size === 0 ? 'no Census Vintage' : `vintages ${[...vintages].join(' and ')}`}.`,
    );
  }
  return [...vintages][0] as number;
}

/**
 * Adds each municipality's water area from the Census Gazetteer, matching the
 * workbook's `Geographic Area` to the Gazetteer `NAME` exactly. Throws naming
 * any municipality with no Gazetteer row, and any whose land differs from the
 * Gazetteer's by more than 0.001 sq mi.
 */
export function joinWater(rows: readonly MunicipalityRow[], gazetteer: readonly GazetteerRow[]): JoinedMunicipality[] {
  const byName = new Map<string, GazetteerRow>();
  for (const g of gazetteer) byName.set(g.name, g);
  const missing = rows.filter((r) => !byName.has(r.geographic_area)).map((r) => r.geographic_area);
  if (missing.length > 0) {
    throw new SparsityParseError(`No Census Gazetteer row for: ${missing.join(', ')}. The water join is by exact Census name.`);
  }
  return rows.map((r) => {
    const g = byName.get(r.geographic_area) as GazetteerRow;
    if (!(Math.abs(g.landAreaSqMi - r.land_sq_mi) <= LAND_TOLERANCE_SQ_MI)) {
      throw new SparsityParseError(
        `${r.geographic_area}: the workbook's land area ${r.land_sq_mi} sq mi differs from the Gazetteer's ` +
          `${g.landAreaSqMi} by more than ${LAND_TOLERANCE_SQ_MI}; they are not the same boundaries.`,
      );
    }
    if (!(g.waterAreaSqMi >= 0)) throw new SparsityParseError(`${r.geographic_area}: Gazetteer water area ${g.waterAreaSqMi} is negative.`);
    return { ...r, water_sq_mi: g.waterAreaSqMi };
  });
}
