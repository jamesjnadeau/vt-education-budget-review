/**
 * Resident births by town, read from the Vermont Department of Health's annual
 * vital statistics report (the text `pdftotext -layout` makes of the PDF).
 *
 * The table lists each county, then its towns from A to Z. The first number in
 * a row is population and the second is resident births: babies whose mother
 * lives in the town, wherever they were born. (The third is births that took
 * place there, which is large in a hospital town.)
 *
 * The layout changes from year to year, so nothing is taken on trust: the
 * towns in every county must add up to the county's own row, or this throws.
 */

export interface TownBirths {
  /** The town as the report names it, in capitals, without a footnote mark. */
  readonly name: string;
  readonly county: string;
  readonly births: number;
}

export interface BirthReport {
  readonly towns: readonly TownBirths[];
  /** The report's own county rows. */
  readonly counties: Readonly<Record<string, number>>;
  /** Births in a county whose town is not known; only counties with some. */
  readonly unplaced: Readonly<Record<string, number>>;
}

const VERMONT_COUNTIES = 14;
/** The report lists counties from A to Z, so this one ends the table. */
const LAST_COUNTY = 'WINDSOR';

/** A name, an optional footnote mark, then six to ten numbers. A stray page number can add one. */
const ROW = /^\s*([A-Za-z][A-Za-z'. -]+?)(\(1\))?\s{2,}((?:[\d,]+\s+){5,9}[\d,]+)\s*$/;
/** Numbers in a full row: population, two births, two deaths, marriages, two divorces. */
const FULL_ROW = 8;

/** The report's row for births whose town is not known. */
const UNKNOWN = 'UNKNOWN';

interface Row {
  readonly name: string;
  readonly births: number;
}

function readRow(line: string): Row | null {
  const m = ROW.exec(line.replaceAll('\u2019', "'"));
  if (!m) return null;
  const numbers = (m[3] as string).trim().split(/\s+/).map((n) => Number(n.replaceAll(',', '')));
  // A footnoted town can have no population of its own (Essex Junction in 2022, its first year as
  // a city), which moves births to the front of the row.
  // The "Unknown" row has none either: it is not a place.
  const noPopulation = numbers.length === FULL_ROW - 1 && (m[2] !== undefined || (m[1] as string).trim().toUpperCase() === UNKNOWN);
  return { name: (m[1] as string).trim().toUpperCase(), births: numbers[noPopulation ? 0 : 1] as number };
}

/** Parses the town table. `counties` is how many the text must hold; only a test's cut has fewer than 14. */
export function parseBirthReport(text: string, options: { counties?: number } = {}): BirthReport {
  const wanted = options.counties ?? VERMONT_COUNTIES;
  const towns: TownBirths[] = [];
  const counties: Record<string, number> = {};
  const unplaced: Record<string, number> = {};
  let county: string | null = null;
  let previous = '';

  for (const line of text.split('\n')) {
    const row = readRow(line);
    if (!row) continue;
    if (row.name.endsWith(' COUNTY')) {
      const name = row.name.slice(0, -' COUNTY'.length);
      // A county seen twice is a later table that repeats the county rows.
      if (name in counties) break;
      county = name;
      counties[name] = row.births;
      previous = '';
      continue;
    }
    if (county === null) continue;
    if (row.name === UNKNOWN) {
      if (row.births > 0) unplaced[county] = (unplaced[county] ?? 0) + row.births;
      continue;
    }
    // Nothing marks the end of the table but the names starting over from A.
    if (county === LAST_COUNTY && row.name < previous) break;
    towns.push({ name: row.name, county, births: row.births });
    previous = row.name;
  }

  const found = Object.keys(counties).length;
  if (found !== wanted) throw new Error(`the birth report has ${found} of ${wanted} counties`);
  for (const [name, stated] of Object.entries(counties)) {
    const sum = towns.filter((t) => t.county === name).reduce((n, t) => n + t.births, unplaced[name] ?? 0);
    if (sum !== stated) throw new Error(`${name}: the report says ${stated} births but its towns add up to ${sum}`);
  }
  return { towns, counties, unplaced };
}

/**
 * The pages that hold the town table. A report is about 185 pages and the table
 * is about six, so only those are kept in the repository.
 */
export function townTablePages(text: string): { text: string; firstPage: number; lastPage: number } {
  const pages = text.split('\f');
  const has = (page: string, test: (name: string) => boolean): boolean =>
    page.split('\n').some((line) => {
      const row = readRow(line);
      return row !== null && test(row.name);
    });
  const first = pages.findIndex((p) => has(p, (n) => n.endsWith(' COUNTY')));
  if (first < 0) throw new Error('no town table found in the birth report');
  const lastCounty = pages.findIndex((p) => has(p, (n) => n === `${LAST_COUNTY} COUNTY`));
  const last = lastCounty < 0 ? first : pages.findIndex((p, i) => i >= lastCounty && has(p, (n) => n === 'WOODSTOCK'));
  if (last < 0) throw new Error('the town table has no last page (no Woodstock row)');
  return { text: pages.slice(first, last + 1).join('\f'), firstPage: first + 1, lastPage: last + 1 };
}
