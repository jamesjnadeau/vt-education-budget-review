import { existsSync, readFileSync } from 'node:fs';

import { describe, expect, it } from 'vitest';

import { entityLabel } from './display.ts';
import { SPARSITY_CSV_COLUMNS, sparsityWeightsCsv } from './sparsity-weights-csv.ts';
import { displayRows, formatWeight, type WeightRowData } from './sparsity-weights.ts';

const row = (over: Partial<WeightRowData>): WeightRowData => ({
  district: 'town/a',
  towns: ['town/a'],
  population: 1000,
  land_sq_mi: 20,
  water_sq_mi: 5,
  density_land: 50,
  density_land_and_water: 40,
  weight_land: 0.12,
  weight_land_and_water: 0.12,
  weight_state: 0.12,
  differs: false,
  note: 'Same weight all three ways.',
  ...over,
});
const names: Record<string, string> = { 'town/a': 'Apple', 'town/b': 'Birch "North"', 'ud/z': 'Zed  Unified', 'town/c': 'Cove' };
const name = (slug: string) => names[slug] ?? slug;

describe('displayRows', () => {
  it('sorts by district name (never by a figure) and formats every cell the way the table shows it', () => {
    const got = displayRows(
      [
        row({ district: 'ud/z', towns: ['town/b', 'town/c'], population: 12345, land_sq_mi: 66.04, water_sq_mi: 0, density_land: 186.93, density_land_and_water: 186.93, weight_land: 0, weight_land_and_water: 0, weight_state: 0 }),
        row({}),
      ],
      name,
    );
    expect(got.map((r) => r.district)).toEqual(['Apple', 'Zed Unified']);
    expect(got[1]).toMatchObject({
      towns: 'Birch "North", Cove',
      population: '12,345',
      land: '66.0',
      water: '0.0',
      densityLand: '186.9',
      densityWater: '186.9',
      weightLand: '0',
      weightWater: '0',
      weightState: '0',
    });
  });

  it('writes weights as the law does: 0.15, 0.12, 0.07, and 0 for none', () => {
    expect([0.15, 0.12, 0.07, 0].map(formatWeight)).toEqual(['0.15', '0.12', '0.07', '0']);
  });
});

describe('sparsityWeightsCsv', () => {
  it('has a header, one line per district in table order, plain digits, and quotes fields with quotes or commas', () => {
    const csv = sparsityWeightsCsv(
      [row({ district: 'ud/z', towns: ['town/b'], population: 12345 }), row({ differs: true, note: "Neither way gives the State's weight." })],
      name,
    );
    const lines = csv.trimEnd().split('\n');
    expect(lines[0]).toBe(SPARSITY_CSV_COLUMNS.join(','));
    expect(lines).toHaveLength(3);
    expect(lines[1]).toBe("Apple,Apple,1000,20.0,5.0,50.0,0.12,40.0,0.12,0.12,yes,Neither way gives the State's weight.");
    expect(lines[2]).toBe('Zed Unified,"Birch ""North""",12345,20.0,5.0,50.0,0.12,40.0,0.12,0.12,no,Same weight all three ways.');
    expect(csv.endsWith('\n')).toBe(true);
  });
});

const GENERATED = new URL('../generated/sparsity-weights.json', import.meta.url);
const REGISTRY = new URL('../generated/registry.json', import.meta.url);

describe.skipIf(!existsSync(GENERATED) || !existsSync(REGISTRY))('the real FY2026 table', () => {
  const data = existsSync(GENERATED) ? JSON.parse(readFileSync(GENERATED, 'utf8')) : null;
  const reg = existsSync(REGISTRY) ? JSON.parse(readFileSync(REGISTRY, 'utf8')) : null;
  // The page names districts and towns the same way (entityLabel: title case when the registry shouts).
  const realName = (s: string) => entityLabel(s, reg?.entities ?? []);

  it('has 122 rows, every district and town named (no raw slugs), and 6 marked as differing', () => {
    const rows = displayRows(data.rows, realName);
    expect(rows).toHaveLength(122);
    for (const r of rows) {
      expect(r.district).not.toMatch(/^(town|ud)\/|not checked yet/);
      expect(r.towns).not.toMatch(/(town|ud)\/|not checked yet/);
    }
    expect(rows.filter((r) => r.differs)).toHaveLength(6);
  });

  it('pins South Hero: 115.5 on land, 37.1 with water, 0 then 0.12, the State 0.12', () => {
    const sh = displayRows(data.rows, realName).find((r) => r.district === 'South Hero')!;
    expect([sh.densityLand, sh.weightLand, sh.densityWater, sh.weightWater, sh.weightState]).toEqual(['115.5', '0', '37.1', '0.12', '0.12']);
    const csv = sparsityWeightsCsv(data.rows, realName).trimEnd().split('\n');
    expect(csv).toHaveLength(123);
    expect(csv.find((l) => l.startsWith('South Hero,'))).toMatch(/,115\.5,0,37\.1,0\.12,0\.12,yes,/);
  });
});
