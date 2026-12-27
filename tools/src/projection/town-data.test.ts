import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';
import { parse } from 'yaml';

import { PATHS } from '../paths.ts';
import { buildTownProjectionsFromFiles } from './site-data.ts';
import { buildTownOutlook, buildTownOutlookFromFiles, TOO_FEW_BELOW } from './town-data.ts';

const data = buildTownOutlookFromFiles();
const YEARS = ['2029', '2030', '2031', '2032', '2033', '2034'];

const growth = (g: number) => Object.fromEntries(YEARS.map((y) => [y, { mid: g, low_births: g - 0.1, high_births: g + 0.1 }]));
const small = (rows: Array<{ town_entity: string | null; lt_adm: number }>) =>
  buildTownOutlook({
    projections: {
      start: { fiscal_year: 2028 },
      compared_with_fiscal_year: 2026,
      years: YEARS.map(Number),
      units: [{ towns: ['town/a', 'town/b'], growth: growth(0.8) }],
      not_projected: [{ town: 'town/c' }],
      ranges: [
        { below: 100, by_years_ahead: [0.1, 0.1, 0.1, 0.1, 0.1, 0.5] },
        { below: null, by_years_ahead: [0, 0, 0, 0, 0, 0.2] },
      ],
    },
    fy2026: { districts: [{ rows }] },
  });

describe('projected students by town', () => {
  it('adds a town’s rows over districts, and uses the past miss for its own size', () => {
    const d = small([{ town_entity: 'town/a', lt_adm: 60 }, { town_entity: 'town/a', lt_adm: 60 }, { town_entity: 'town/b', lt_adm: 50 }]);
    expect(d.towns['town/a']).toMatchObject({ students: 120, with: ['town/b'] });
    expect(d.towns['town/a']?.by_year['2034']).toEqual({ mid: 96, low: 67.2, high: 129.6 });
    expect(d.towns['town/b']?.by_year['2034']).toEqual({ mid: 40, low: 17.5, high: 67.5 });
  });

  it('leaves out a town with too few students, but keeps the line it used', () => {
    const d = small([{ town_entity: 'town/a', lt_adm: 10.9 }, { town_entity: 'town/b', lt_adm: 11 }, { town_entity: 'town/c', lt_adm: 1 }]);
    expect(Object.keys(d.towns)).toEqual(['town/b']);
    expect(d.too_few).toEqual(['town/a', 'town/c']);
    expect(d.too_few_below).toBe(TOO_FEW_BELOW);
  });
});

describe('the real file', () => {
  it('has every projected town of 11 students or more', () => {
    expect(Object.keys(data.towns)).toHaveLength(247);
    expect(data.too_few).toEqual(['town/brunswick', 'town/buels-gore', 'town/ferdinand', 'town/granby', 'town/somerset', 'town/victory']);
    expect(data.from_year).toBe(2026);
    for (const [slug, t] of Object.entries(data.towns)) {
      expect(Object.keys(t.by_year), slug).toEqual(YEARS);
      for (const y of Object.values(t.by_year)) {
        expect(y.low, slug).toBeLessThan(y.mid);
        expect(y.high, slug).toBeGreaterThan(y.mid);
      }
    }
  });

  it('names the places projected together', () => {
    const together = Object.entries(data.towns).filter(([, t]) => t.with.length > 0).map(([slug, t]) => `${slug} ${t.with.join()}`);
    expect(together.sort()).toEqual([
      'town/barton-id town/orleans-id',
      'town/bennington-id town/north-bennington',
      'town/essex-junction town/essex-town',
      'town/essex-town town/essex-junction',
      'town/newbury town/wells-river',
      'town/north-bennington town/bennington-id',
      'town/orleans-id town/barton-id',
      'town/wells-river town/newbury',
    ]);
  });

  it('adds up to each unit’s own FY2026 count', () => {
    const file = parse(readFileSync(join(PATHS.derived, 'town-projections', 'vt-town-projections.yaml'), 'utf8')) as { units: Array<{ unit: string; towns: string[]; fy2026: number }> };
    for (const u of file.units.filter((x) => x.towns.every((t) => data.towns[t]))) {
      expect(u.towns.reduce((n, t) => n + (data.towns[t]?.students as number), 0), u.unit).toBeCloseTo(u.fy2026, 1);
    }
  });

  it('gives a one-town district the same middle number as the tools', () => {
    const tools = buildTownProjectionsFromFiles();
    for (const y of YEARS) expect(data.towns['town/stowe']?.by_year[y]?.mid).toBeCloseTo(tools.districts['town/stowe']?.students[y]?.mid as number, 1);
  });
});
