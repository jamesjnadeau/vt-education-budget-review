import { describe, expect, it } from 'vitest';
import { existsSync, readFileSync } from 'node:fs';
import { LTWADM_CSV_COLUMNS, csvField, ltwadmCsv, type CsvDistrict, type CsvTown } from './ltwadm-csv.ts';
import { NO_FIGURE_NOTE } from './ltwadm-copy.ts';

/** A tiny CSV reader for the tests: quoted fields, doubled quotes, commas inside quotes. */
function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) {
      if (c === '"' && text[i + 1] === '"') { field += '"'; i++; }
      else if (c === '"') quoted = false;
      else field += c;
    } else if (c === '"') quoted = true;
    else if (c === ',') { row.push(field); field = ''; }
    else if (c === '\n') { row.push(field); rows.push(row); row = []; field = ''; }
    else if (c !== '\r') field += c;
  }
  if (field !== '' || row.length) { row.push(field); rows.push(row); }
  return rows;
}

const names: Record<string, string> = {
  'su/a': 'Alpha SU',
  'ud/one': 'District One',
  'ud/two': 'District Two',
  'town/x': 'Exton',
  'town/y': 'Wye, North',
  'town/g': 'Some Gore',
};
const name = (slug: string) => names[slug] ?? slug;

function town(over: Partial<CsvTown>): CsvTown {
  return {
    entity: 'town/x', su: 'su/a', districts: ['ud/one'], published_billed: 1.5, change: 0.01, change_per_100k: 10,
    billed_gap: 0, rebuild_off: false, blended: false, caveat: null, reason: null, ...over,
  };
}
const districts: CsvDistrict[] = [
  { entity: 'ud/one', su: 'su/a', pct_change: -1.5, reason: null },
  { entity: 'ud/two', su: 'su/a', pct_change: 2, reason: null },
];

describe('csvField', () => {
  it('quotes commas, quotes and line breaks, and leaves plain text alone', () => {
    expect(csvField('plain')).toBe('plain');
    expect(csvField('Wye, North')).toBe('"Wye, North"');
    expect(csvField('say "hi"')).toBe('"say ""hi"""');
    expect(csvField('a\nb')).toBe('"a\nb"');
    expect(csvField(null)).toBe('');
  });
});

describe('ltwadmCsv', () => {
  const csv = ltwadmCsv(
    [
      town({ entity: 'town/x', published_billed: 1.23456, change: 0.01234, change_per_100k: 12.34 }),
      town({ entity: 'town/y', districts: ['ud/one', 'ud/two'], blended: true, change: -0.002, change_per_100k: -2 }),
      town({ entity: 'town/g', districts: [], published_billed: 0.7, change: null, change_per_100k: null, reason: 'UTG' }),
    ],
    districts,
    -0.23,
    name,
  );
  const rows = parseCsv(csv);
  const col = (r: string[], c: (typeof LTWADM_CSV_COLUMNS)[number]) => r[LTWADM_CSV_COLUMNS.indexOf(c)];

  it('starts with the header and has one line per town', () => {
    expect(rows[0]).toEqual([...LTWADM_CSV_COLUMNS]);
    expect(rows).toHaveLength(4);
    expect(csv.endsWith('\n')).toBe(true);
  });

  it('writes the same rounded rates the table shows, and they add up', () => {
    const x = rows.find((r) => col(r, 'town') === 'Exton')!;
    expect(col(x, 'rate_state_set')).toBe('1.2346');
    expect(col(x, 'change_per_100')).toBe('0.0123');
    expect(col(x, 'rate_with_two_year_average')).toBe('1.2469');
    expect(col(x, 'change_per_100000')).toBe('12.34');
    expect(col(x, 'district_count_change_pct')).toBe('-1.50');
    expect(col(x, 'statewide_count_change_pct')).toBe('-0.23');
    expect(col(x, 'supervisory_union')).toBe('Alpha SU');
    expect(col(x, 'district')).toBe('District One');
  });

  it('names every district a blended town pays into and leaves its count cell empty', () => {
    const y = rows.find((r) => col(r, 'town') === 'Wye, North')!;
    expect(col(y, 'district')).toBe('District One; District Two');
    expect(col(y, 'district_count_change_pct')).toBe('');
    expect(col(y, 'note')).toContain('mixes two districts');
  });

  it('leaves the figures empty, never 0, for a town with no figure, and says why', () => {
    const g = rows.find((r) => col(r, 'town') === 'Some Gore')!;
    expect(col(g, 'rate_state_set')).toBe('0.7000');
    expect(col(g, 'rate_with_two_year_average')).toBe('');
    expect(col(g, 'change_per_100')).toBe('');
    expect(col(g, 'change_per_100000')).toBe('');
    expect(col(g, 'district_count_change_pct')).toBe('');
    expect(col(g, 'note')).toBe(NO_FIGURE_NOTE);
  });

  it('carries the flag and caveat words for a row whose rebuild is off', () => {
    const csv2 = ltwadmCsv(
      [town({ rebuild_off: true, billed_gap: 0.0244, caveat: 'May be too big or too small.' })],
      districts,
      -0.23,
      name,
    );
    const r = parseCsv(csv2)[1]!;
    expect(col(r, 'our_rebuild_off')).toBe('yes');
    expect(col(r, 'note')).toContain('off by $0.0244 per $100');
    expect(col(r, 'note')).toContain('May be too big or too small.');
  });
});

const file = new URL('../generated/ltwadm-correction.json', import.meta.url);
describe.skipIf(!existsSync(file))('against the generated data', () => {
  const data = JSON.parse(readFileSync(file, 'utf8')) as {
    statewide: { pct_change: number | null };
    towns: CsvTown[];
    districts: CsvDistrict[];
  };
  const rows = parseCsv(ltwadmCsv(data.towns, data.districts, data.statewide.pct_change, (s) => s));
  const col = (r: string[], c: (typeof LTWADM_CSV_COLUMNS)[number]) => r[LTWADM_CSV_COLUMNS.indexOf(c)];

  it('has every town, 250 of them with a figure', () => {
    expect(rows.length - 1).toBe(data.towns.length);
    expect(rows.slice(1).filter((r) => col(r, 'change_per_100') !== '')).toHaveLength(250);
  });

  it('adds up on every line: State rate + change = two-year rate, to the ten-thousandth', () => {
    for (const r of rows.slice(1)) {
      if (col(r, 'change_per_100') === '') continue;
      const sum = Math.round(Number(col(r, 'rate_state_set')) * 1e4) + Math.round(Number(col(r, 'change_per_100')) * 1e4);
      expect(Math.round(Number(col(r, 'rate_with_two_year_average')) * 1e4), col(r, 'town')).toBe(sum);
    }
  });

  it('pins Pownal', () => {
    const p = rows.find((r) => col(r, 'town') === 'town/pownal')!;
    expect(col(p, 'rate_state_set')).toBe('1.3945');
    expect(col(p, 'rate_with_two_year_average')).toBe('1.4130');
    expect(col(p, 'change_per_100')).toBe('0.0185');
  });
});
