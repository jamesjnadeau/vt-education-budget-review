/**
 * Yearly population estimates for Vermont towns, 2000-2025, stitched from the
 * Census Population Estimates Program's county-subdivision files.
 *
 * FILES (docs/economics/sources-reachability.md, section 2.4), oldest first:
 *
 *   sub-est00int.csv      2000-2010 intercensal. NATIONAL (all states), so rows
 *                         are filtered to STATE 50.
 *   sub-est2020int.csv    2010-2020 intercensal. National. Has no POPESTIMATE2020:
 *                         its CENSUS2020POP is the April 2020 count restated, not
 *                         a July 1 estimate, and is not used.
 *   sub-est2025_50.csv    2020-2025 vintage 2025, Vermont only (already held in
 *                         intake/census/pep2025/, used by the density screen).
 *
 * WHERE YEARS OVERLAP (2010, 2020) the LATER file's value is kept, and the file
 * every year came from is recorded. The files disagree: Plymouth 2010 is 619 in
 * the first and 620 in the second. The later file is the one built with the
 * 2020 census in hand.
 *
 * ONLY POPESTIMATE<year> COLUMNS ARE READ. ESTIMATESBASE*, CENSUS2010POP and
 * CENSUS2020POP are different quantities and would put a count in a series of
 * estimates. Every number here is a modelled estimate, and none equals the
 * decennial count (Plymouth 2020: 637 here, 641 counted), so the warehouse says so
 * in `series_notes` and the site must label the series as estimates.
 *
 * SUMLEV 061 is county subdivision (towns); villages and other places have other
 * summary levels and are skipped, so a village is never taken for its town.
 */

import type { RegistryEntity } from '../registry/types.ts';
import { joinSubdivisions } from './town-join.ts';

export interface PepFileInput {
  readonly file: string;
  readonly text: string;
}

export interface PepRow {
  readonly name: string;
  /** year -> July 1 estimate. */
  readonly years: Record<number, number>;
}

/** Splits one CSV line, honouring double-quoted fields that contain commas. */
export function splitCsvLine(line: string): string[] {
  const out: string[] = [];
  let field = '';
  let quoted = false;
  for (let i = 0; i < line.length; i++) {
    const c = line[i] as string;
    if (quoted) {
      if (c === '"' && line[i + 1] === '"') {
        field += '"';
        i++;
      } else if (c === '"') quoted = false;
      else field += c;
    } else if (c === '"') quoted = true;
    else if (c === ',') {
      out.push(field);
      field = '';
    } else field += c;
  }
  out.push(field);
  return out;
}

/** Vermont county-subdivision rows of one PEP file, by GEOID. */
export function parsePepFile(text: string, file: string): Map<string, PepRow> {
  const lines = text.replace(/^\uFEFF/, '').split(/\r?\n/).filter((l) => l.length > 0);
  const header = splitCsvLine(lines[0] ?? '');
  const col = (name: string): number => {
    const at = header.indexOf(name);
    if (at < 0) throw new Error(`${file}: no ${name} column. Columns: ${header.join(', ')}.`);
    return at;
  };
  const sumlev = col('SUMLEV');
  const state = col('STATE');
  const county = col('COUNTY');
  const cousub = col('COUSUB');
  const name = col('NAME');
  const yearCols = header
    .map((h, at) => ({ year: /^POPESTIMATE(\d{4})$/.exec(h)?.[1], at }))
    .filter((c): c is { year: string; at: number } => c.year !== undefined);
  if (yearCols.length === 0) throw new Error(`${file}: no POPESTIMATE<year> columns.`);

  const out = new Map<string, PepRow>();
  for (const line of lines.slice(1)) {
    const f = splitCsvLine(line);
    if (f[sumlev] !== '061' || f[state] !== '50') continue;
    const geoid = `${f[state]}${f[county]}${f[cousub]}`;
    const years: Record<number, number> = {};
    for (const { year, at } of yearCols) {
      const cell = f[at];
      if (cell === undefined || cell === '') continue;
      const n = Number(cell);
      if (!Number.isInteger(n) || n < 0) {
        throw new Error(`${file}: ${geoid} POPESTIMATE${year} is "${cell}", not a count.`);
      }
      years[Number(year)] = n;
    }
    out.set(geoid, { name: f[name] ?? geoid, years });
  }
  return out;
}

export interface PepWarehouseTown {
  entity: string;
  /** The GEOID in the most recent file that carries this town. */
  geoid: string;
  /** Files whose GEOID differs from `geoid` (respelled towns), by file name. */
  other_geoids?: Record<string, string>;
  years: Record<string, number>;
}

export interface PepUnjoined {
  geoid: string;
  name: string;
  file: string;
}

export interface PepHistory {
  towns: PepWarehouseTown[];
  /** The file the value for each year was taken from (the latest file that has the year). */
  year_sources: Record<string, string>;
  /** Town-years that came from a different file than `year_sources` says (town absent from the winning file). */
  source_exceptions: Array<{ entity: string; year: number; file: string }>;
  unjoined: PepUnjoined[];
  series_notes: string[];
}

const SERIES_NOTES = [
  'Every figure is a modelled July 1 estimate from the Census Population Estimates Program, not a count. ' +
    'None equals a decennial census count (Plymouth 2020: 637 estimated here against 641 counted).',
  'Where two files cover the same year (2010, 2020) the later file is used. 2010 comes from the 2010-2020 ' +
    'intercensal file (sub-est2020int.csv), not from the 2000-2010 one.',
  '2020 comes from the vintage-2025 file (sub-est2025_50.csv). The 2010-2020 intercensal file has no 2020 ' +
    'estimate; its CENSUS2020POP column is a count and is not used.',
  'The files were built at different times, so a small step between 2009 and 2010, or 2019 and 2020, can be ' +
    'the change of file and not a change in the town.',
  'Essex Junction city is its own county subdivision only from the vintage-2025 file (2020 onward); earlier ' +
    'years of Essex town include it.',
];

/** Files parsed and ordered by the first year each covers, so a later file overwrites an earlier one. */
function parseOrdered(
  files: readonly PepFileInput[],
): Array<{ input: PepFileInput; rows: Map<string, PepRow> }> {
  return files
    .map((input) => {
      const rows = parsePepFile(input.text, input.file);
      let first = Infinity;
      for (const r of rows.values()) for (const y of Object.keys(r.years)) first = Math.min(first, Number(y));
      return { input, rows, first };
    })
    .sort((a, b) => a.first - b.first);
}

export function assemblePepHistory(
  files: readonly PepFileInput[],
  registry: ReadonlyMap<string, RegistryEntity>,
): PepHistory {
  const ordered = parseOrdered(files);
  const byEntity = new Map<
    string,
    { geoid: string; other: Record<string, string>; years: Map<number, { n: number; file: string }> }
  >();
  const unjoined: PepUnjoined[] = [];

  for (const { input, rows } of ordered) {
    const subdivisions = [...rows.entries()].map(([geoid, r]) => ({ geoid, name: r.name }));
    for (const joined of joinSubdivisions(subdivisions, registry)) {
      if (!joined.entity) {
        unjoined.push({ geoid: joined.geoid, name: joined.name, file: input.file });
        continue;
      }
      let rec = byEntity.get(joined.entity);
      if (!rec) {
        rec = { geoid: joined.geoid, other: {}, years: new Map() };
        byEntity.set(joined.entity, rec);
      }
      rec.geoid = joined.geoid;
      rec.other[input.file] = joined.geoid;
      for (const [year, n] of Object.entries((rows.get(joined.geoid) as PepRow).years)) {
        rec.years.set(Number(year), { n, file: input.file }); // later file overwrites
      }
    }
  }

  // The file each year came from: the latest file (in order) that has the year at all.
  const yearSources = new Map<number, string>();
  for (const { input, rows } of ordered) {
    for (const r of rows.values()) for (const y of Object.keys(r.years)) yearSources.set(Number(y), input.file);
  }

  const exceptions: PepHistory['source_exceptions'] = [];
  const towns: PepWarehouseTown[] = [...byEntity.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([entity, rec]) => {
      const years: Record<string, number> = {};
      for (const year of [...rec.years.keys()].sort((a, b) => a - b)) {
        const v = rec.years.get(year) as { n: number; file: string };
        years[String(year)] = v.n;
        if (v.file !== yearSources.get(year)) exceptions.push({ entity, year, file: v.file });
      }
      const other = Object.fromEntries(Object.entries(rec.other).filter(([, g]) => g !== rec.geoid));
      return {
        entity,
        geoid: rec.geoid,
        ...(Object.keys(other).length > 0 ? { other_geoids: other } : {}),
        years,
      };
    });

  return {
    towns,
    year_sources: Object.fromEntries(
      [...yearSources.entries()].sort(([a], [b]) => a - b).map(([y, f]) => [String(y), f]),
    ),
    source_exceptions: exceptions,
    unjoined,
    series_notes: SERIES_NOTES,
  };
}
