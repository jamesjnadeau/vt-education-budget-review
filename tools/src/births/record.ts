/** The warehouse record of resident births by town: one row per town, one figure per year. */

import type { BirthReport } from './parse.ts';

export interface BirthsRecord {
  readonly schema_version: '1.0';
  readonly source: string;
  readonly measure: 'resident_births';
  readonly years: readonly number[];
  readonly towns: ReadonlyArray<{
    readonly key: string;
    readonly name: string;
    readonly county: string;
    /** Null when that year's report does not list the town. */
    readonly births: Readonly<Record<number, number | null>>;
  }>;
  readonly extracted_by: string;
  readonly extracted_date: string;
}

/** A town name as a plain key: `BUEL'S GORE` is `buels-gore`. */
export function birthKey(name: string): string {
  return name
    .toLowerCase()
    .replaceAll(/['.]/g, '')
    .replaceAll(/[^a-z]+/g, '-')
    .replaceAll(/^-|-$/g, '');
}

export function buildBirthsRecord(reports: ReadonlyMap<number, BirthReport>): Pick<BirthsRecord, 'years' | 'towns'> {
  const years = [...reports.keys()].sort((a, b) => a - b);
  const rows = new Map<string, { key: string; name: string; county: string; births: Record<number, number | null> }>();
  for (const year of years) {
    for (const t of (reports.get(year) as BirthReport).towns) {
      const key = birthKey(t.name);
      const row = rows.get(key) ?? { key, name: t.name, county: t.county, births: Object.fromEntries(years.map((y) => [y, null])) };
      if (row.county !== t.county) throw new Error(`${t.name} is in ${row.county} County in one report and ${t.county} in ${year}`);
      row.births[year] = t.births;
      rows.set(key, row);
    }
  }
  return { years, towns: [...rows.values()].sort((a, b) => a.key.localeCompare(b.key)) };
}
