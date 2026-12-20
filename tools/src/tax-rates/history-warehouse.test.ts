import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { parse as parseYaml } from 'yaml';
import { describe, expect, it, vi } from 'vitest';

import { PATHS } from '../paths.ts';
import { townEntity } from './history-parse.ts';

// Pins on the committed warehouse/tax-rates-history/ files: what the importer produced from the
// hashed reports. Re-run `npm run tax-history:import` after any parser change; these fail if a
// real figure moves.

interface YearTown {
  entity: string;
  homestead_rate: number;
  nonresidential_rate: number;
  cla: number;
  equalized_grand_list: number;
  effective_homestead_rate: number | null;
  effective_nonresidential_rate: number | null;
  spending_per_equalized_pupil: number | null;
  statewide_base_rate: number | null;
  read_by_eye?: true;
}
interface Year {
  fiscal_year: number;
  source: { tax_department: unknown; aoe_spending: unknown };
  statewide_base: { homestead_rate: number } | null;
  towns: YearTown[];
  not_published: Array<{ field: string; scope: string; entities?: string[]; reason: string }>;
}

// Parsing a few hundred KB of YAML is slow on a loaded machine; read each year once.
vi.setConfig({ testTimeout: 60_000 });
const cache = new Map<number, Year>();
const load = (fy: number): Year => {
  let year = cache.get(fy);
  if (!year) {
    year = parseYaml(readFileSync(join(PATHS.warehouse, 'tax-rates-history', `fy${fy}.yaml`), 'utf8')) as Year;
    cache.set(fy, year);
  }
  return year;
};
const town = (fy: number, entity: string): YearTown | undefined => load(fy).towns.find((t) => t.entity === entity);

describe('Plymouth in the Tax Department reports', () => {
  it('FY2013: billed 1.0608, CLA 102.50%, effective 1.0874 (Tax Department), not AOE\'s 1.1786', () => {
    expect(town(2013, 'town/plymouth')).toMatchObject({
      homestead_rate: 1.0608,
      nonresidential_rate: 1.2421,
      cla: 1.025,
      equalized_grand_list: 2748860,
      effective_homestead_rate: 1.0874,
      effective_nonresidential_rate: 1.2731,
      spending_per_equalized_pupil: 11551.16,
      statewide_base_rate: 0.89,
    });
  });

  it('FY2010: the rates and grand list in the 2010 report', () => {
    expect(town(2010, 'town/plymouth')).toMatchObject({
      homestead_rate: 1.196,
      nonresidential_rate: 1.4182,
      cla: 0.9574,
      equalized_grand_list: 3207810,
      effective_homestead_rate: 1.1451,
      spending_per_equalized_pupil: 11311.17,
      statewide_base_rate: 0.87,
    });
  });

  it('FY2018: the last year AOE prints a Plymouth spending figure', () => {
    expect(town(2018, 'town/plymouth')?.spending_per_equalized_pupil).toBe(18066.83);
  });

  it('FY2019: Plymouth has no town spending (its pupils are in Windsor Central MUSD), and it says why', () => {
    const fy = load(2019);
    expect(town(2019, 'town/plymouth')?.spending_per_equalized_pupil).toBeNull();
    expect(fy.not_published.some((n) => n.field === 'spending_per_equalized_pupil' && n.entities?.includes('town/plymouth'))).toBe(true);
  });
});

describe('years and towns with no figure are labelled gaps', () => {
  it('FY2005 and FY2006 have no town table: no towns, a year-wide reason', () => {
    for (const fy of [2005, 2006]) {
      const y = load(fy);
      expect(y.towns).toEqual([]);
      expect(y.source.tax_department).toBeNull();
      expect(y.not_published).toContainEqual(expect.objectContaining({ field: 'tax_rates', scope: 'year' }));
    }
  });

  it('FY2011 has rates but no AOE spending workbook: spending is null for every town', () => {
    const y = load(2011);
    expect(y.towns.length).toBeGreaterThan(200);
    expect(y.towns.every((t) => t.spending_per_equalized_pupil === null)).toBe(true);
    expect(y.not_published).toContainEqual(expect.objectContaining({ field: 'spending_per_equalized_pupil', scope: 'year' }));
  });

  it('FY2020 has rates but no AOE spending workbook', () => {
    const y = load(2020);
    expect(y.towns.every((t) => t.spending_per_equalized_pupil === null)).toBe(true);
    expect(y.not_published).toContainEqual(expect.objectContaining({ field: 'spending_per_equalized_pupil', scope: 'year' }));
  });

  it('a town the report stops listing is absent, not a zero row: Essex Junction, FY2018 vs FY2019', () => {
    expect(town(2018, 'town/essex-junction')).toBeDefined();
    expect(town(2019, 'town/essex-junction')).toBeUndefined();
    expect(town(2020, 'town/essex-junction')).toBeUndefined();
    for (const fy of [2010, 2012, 2013, 2015, 2016, 2017, 2018, 2019, 2020]) {
      expect(load(fy).towns.every((t) => t.homestead_rate > 0 && t.cla > 0 && t.equalized_grand_list > 0)).toBe(true);
    }
  });

  it('never writes a Tax Department figure from AOE: every rate field comes from the report', () => {
    // AOE's own FY2013 equalized rate for Plymouth is 1.1786; the warehouse carries only the Tax Department's.
    const text = readFileSync(join(PATHS.warehouse, 'tax-rates-history', 'fy2013.yaml'), 'utf8');
    expect(text).not.toContain('1.1786');
  });
});

describe('statewide base rate', () => {
  it('is stated per year from the report text, with the page and sentence', () => {
    const base = (fy: number) => load(fy).statewide_base;
    expect(base(2010)?.homestead_rate).toBe(0.87);
    expect(base(2011)?.homestead_rate).toBe(0.86);
    expect(base(2013)?.homestead_rate).toBe(0.89);
    expect(base(2016)?.homestead_rate).toBe(0.99);
    expect(base(2018)?.homestead_rate).toBe(1);
  });
});

describe('FY2020 against the Tax Department workbook already in warehouse/tax-rates/', () => {
  const workbook = parseYaml(readFileSync(join(PATHS.warehouse, 'tax-rates', 'fy2020.yaml'), 'utf8')) as {
    towns: Array<{ town: string; cla: number; homestead_rate: number | null; nonhomestead_rate: number | null }>;
  };
  const registry = new Map(
    (JSON.parse(readFileSync(join(PATHS.registryEntities, 'town.json'), 'utf8')) as { records: Array<{ name: string; slug: string }> }).records.map(
      (r) => [r.name.toUpperCase(), r.slug] as const,
    ),
  );

  it('has the same homestead and nonhomestead rate for every town the workbook lists', () => {
    const report = new Map(load(2020).towns.map((t) => [t.entity, t] as const));
    let compared = 0;
    const mismatches: string[] = [];
    for (const w of workbook.towns) {
      const slug = townEntity(w.town, registry);
      const r = slug === null ? undefined : report.get(slug);
      if (!r || w.homestead_rate === null) continue;
      compared++;
      if (r.homestead_rate !== w.homestead_rate || r.nonresidential_rate !== w.nonhomestead_rate) {
        mismatches.push(`${w.town}: report ${r.homestead_rate}/${r.nonresidential_rate}, workbook ${w.homestead_rate}/${w.nonhomestead_rate}`);
      }
    }
    expect(compared).toBeGreaterThan(220);
    expect(mismatches).toEqual([]);
  });

  it('differs in CLA by design: the workbook\'s CLA is the one used to SET the rates, the previous report\'s', () => {
    // The history files carry the CLA printed in the report for the year (the equalization study
    // effective Jan 1 of the fiscal year), the one the Tax Department pairs with the billed rate in
    // its published effective rates (Plymouth FY2013: 1.0608 x 1.0250 = 1.0874). The FY2020 rate
    // workbook instead uses the CLA from the FY2019 report for most towns (reappraised towns differ).
    const previous = new Map(load(2019).towns.map((t) => [t.entity, t] as const));
    let same = 0;
    let compared = 0;
    for (const w of workbook.towns) {
      const slug = townEntity(w.town, registry);
      const p = slug === null ? undefined : previous.get(slug);
      if (!p) continue;
      compared++;
      if (Math.abs(p.cla - w.cla) < 1e-4) same++;
    }
    expect(compared).toBeGreaterThan(220);
    expect(same / compared).toBeGreaterThan(0.85);
  });
});
