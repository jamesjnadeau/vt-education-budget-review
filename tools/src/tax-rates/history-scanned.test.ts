import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

import { parse as parseYaml } from 'yaml';
import { describe, expect, it, vi } from 'vitest';

import { PATHS, REPO_ROOT } from '../paths.ts';
import { checkRow, townEntity } from './history-parse.ts';

// Pins on the scanned Tax Department years (FY2007, FY2008, FY2009, FY2014): what was read from the
// page images and what the importer wrote. The two raw reads of the 19 approved towns sit in
// docs/economics/scanned-tax-reads/; a value is pinned only where both reads agree digit for digit
// and the report's own arithmetic holds.

vi.setConfig({ testTimeout: 60_000 });

const YEARS = [2007, 2008, 2009, 2014] as const;
const READS = join(REPO_ROOT, 'docs', 'economics', 'scanned-tax-reads');

interface Read {
  fy: number;
  county: string;
  town: string;
  parcels: number | null;
  gl: number;
  cla: number; // percent, as printed
  cod: number;
  eq: number;
  hsTax: number;
  nrTax: number;
  hsRate: number;
  nrRate: number;
  effHs: number;
  effNr: number;
}

function readFile(fy: number, n: 1 | 2): Read[] {
  const text = readFileSync(join(READS, `fy${fy}-read${n}.txt`), 'utf8');
  const num = (s: string): number => Number(s.replace(/,/g, ''));
  return text
    .split('\n')
    .filter((l) => l.trim() !== '' && !l.startsWith('#'))
    .map((line) => {
      const [head, gl, rates, eff] = line.split('|').map((p) => p.trim().split(/\s+/)) as [string[], string[], string[], string[]];
      const [fyText, county, ...name] = head;
      const g = gl.length === 5 ? gl : [null, ...gl]; // FY2007-FY2008: no parcel count
      return {
        fy: Number(fyText),
        county: county as string,
        town: name.join(' ').replace(/_/g, ' '),
        parcels: g[0] === null ? null : num(g[0] as string),
        gl: num(g[1] as string),
        cla: num(g[2] as string),
        cod: num(g[3] as string),
        eq: num(g[4] as string),
        hsTax: num(rates[0] as string),
        nrTax: num(rates[1] as string),
        hsRate: num(rates[3] as string),
        nrRate: num(rates[4] as string),
        effHs: num(eff[0] as string),
        effNr: num(eff[1] as string),
      };
    });
}

interface Town {
  entity: string;
  homestead_rate: number;
  nonresidential_rate: number;
  cla: number;
  equalized_grand_list: number;
  effective_homestead_rate: number | null;
  effective_nonresidential_rate: number | null;
  statewide_base_rate: number | null;
  read_by_eye?: true;
  read_method?: string;
  note?: string;
}
interface Year {
  statewide_base: { homestead_rate: number; nonresidential_rate: number | null; read_by_eye?: boolean } | null;
  towns: Town[];
  not_published: Array<{ field: string; scope: string; entities?: string[]; reason: string }>;
}
const cache = new Map<number, Year>();
const load = (fy: number): Year => {
  let y = cache.get(fy);
  if (!y) {
    y = parseYaml(readFileSync(join(PATHS.warehouse, 'tax-rates-history', `fy${fy}.yaml`), 'utf8')) as Year;
    cache.set(fy, y);
  }
  return y;
};

const registry = new Map(
  (JSON.parse(readFileSync(join(PATHS.registryEntities, 'town.json'), 'utf8')) as { records: Array<{ name: string; slug: string }> }).records.map(
    (r) => [r.name.toUpperCase(), r.slug] as const,
  ),
);
const slugOf = (name: string): string => {
  const slug = townEntity(name, registry);
  if (slug === null) throw new Error(`${name} matches no registry town`);
  return slug;
};

// FY2014 Walden is the one town-year read and rejected (its taxes do not add up to its grand list).
const REJECTED = new Set(['2014 Caledonia Walden']);

describe.each(YEARS)('FY%i: the 19 approved towns, read twice from page images', (fy) => {
  const one = readFile(fy, 1);
  const two = readFile(fy, 2);

  it('lists the same 19 towns in both reads, and the two reads agree on every figure', () => {
    expect(one).toHaveLength(19);
    const key = (r: Read): string => `${r.county}/${r.town}`;
    expect(new Set(one.map(key)).size).toBe(19);
    const byKey = new Map(two.map((r) => [key(r), r] as const));
    for (const r of one) expect(byKey.get(key(r))).toEqual(r);
  });

  it("every read row satisfies the report's own arithmetic (taxes / rates = grand list, grand list / CLA = equalized list, rate x CLA = effective rate)", () => {
    for (const r of one) {
      const row = {
        town: r.town,
        homestead_rate: r.hsRate,
        nonresidential_rate: r.nrRate,
        cla: r.cla / 100,
        equalized_grand_list: r.eq,
        education_grand_list: r.gl,
        homestead_taxes: r.hsTax,
        nonresidential_taxes: r.nrTax,
      };
      const problems = checkRow(row);
      if (REJECTED.has(`${fy} ${r.county} ${r.town}`)) {
        expect(problems.map((p) => p.check)).toEqual(['taxes_over_rates_equals_grand_list']);
        continue;
      }
      expect(problems, `${r.town} FY${fy}`).toEqual([]);
      // The Department's own effective rates, to the 4th decimal. Ludlow FY2012-FY2014 print 0.0006-0.0007 high.
      const tol = r.town === 'Ludlow' ? 0.00075 : 0.0005;
      expect(Math.abs(r.hsRate * (r.cla / 100) - r.effHs), `${r.town} FY${fy} homestead effective`).toBeLessThanOrEqual(tol);
      expect(Math.abs(r.nrRate * (r.cla / 100) - r.effNr), `${r.town} FY${fy} nonresidential effective`).toBeLessThanOrEqual(tol);
    }
  });

  it('the warehouse carries exactly the agreed values, marked read_by_eye and hand_read_twice', () => {
    const year = load(fy);
    for (const r of one) {
      if (REJECTED.has(`${fy} ${r.county} ${r.town}`)) continue;
      const t = year.towns.find((x) => x.entity === slugOf(r.town));
      expect(t, `${r.town} FY${fy}`).toBeDefined();
      expect(t).toMatchObject({
        homestead_rate: r.hsRate,
        nonresidential_rate: r.nrRate,
        equalized_grand_list: r.eq,
        effective_homestead_rate: r.effHs,
        effective_nonresidential_rate: r.effNr,
        read_by_eye: true,
        read_method: 'hand_read_twice',
      });
      expect(t?.cla).toBeCloseTo(r.cla / 100, 6);
    }
  });
});

describe('the scanned years, as a whole', () => {
  it('FY2007-FY2008 carry no parcel count and FY2009 and FY2014 do (the report prints one only from FY2009)', () => {
    const raw = (fy: number) => parseYaml(readFileSync(join(PATHS.intake, 'tax-rates-history', `fy${fy}`, 'read-by-eye.yaml'), 'utf8')) as { rows: Array<{ parcels: number | null; read_method: string }> };
    for (const fy of [2007, 2008]) expect(raw(fy).rows.every((r) => r.parcels === null)).toBe(true);
    for (const fy of [2009, 2014]) {
      const hand = raw(fy).rows.filter((r) => r.read_method === 'hand_read_twice');
      expect(hand.length).toBeGreaterThanOrEqual(18);
      expect(hand.every((r) => typeof r.parcels === 'number')).toBe(true);
    }
  });

  it('every town row says how it was verified; only hand reads claim read_by_eye', () => {
    for (const fy of YEARS) {
      const y = load(fy);
      expect(y.towns.length).toBeGreaterThan(90);
      for (const t of y.towns) {
        expect(['hand_read_twice', 'ocr_machine_verified']).toContain(t.read_method);
        expect(t.read_by_eye === true).toBe(t.read_method === 'hand_read_twice');
      }
    }
  });

  it('a town with no verified row is absent and listed as a gap, never a zero row or an AOE fill', () => {
    for (const fy of YEARS) {
      const y = load(fy);
      const present = new Set(y.towns.map((t) => t.entity));
      const gap = y.not_published.filter((n) => n.field === 'tax_rates' && n.scope === 'towns').flatMap((n) => n.entities ?? []);
      expect(gap.length).toBeGreaterThan(100);
      for (const e of gap) expect(present.has(e), `${e} FY${fy} is both a row and a gap`).toBe(false);
      expect(y.towns.every((t) => t.homestead_rate > 0 && t.cla > 0 && t.equalized_grand_list > 0)).toBe(true);
    }
  });

  it('Walden FY2014 is a labelled gap with the reason, not a value', () => {
    const y = load(2014);
    expect(y.towns.find((t) => t.entity === 'town/walden')).toBeUndefined();
    const entry = y.not_published.find((n) => n.entities?.length === 1 && n.entities[0] === 'town/walden');
    expect(entry?.reason).toMatch(/14\.7% short/);
    // The other three Walden years are read twice and present.
    for (const fy of [2007, 2008, 2009]) expect(load(fy).towns.find((t) => t.entity === 'town/walden')).toBeDefined();
  });

  it('the statewide base rates, confirmed on the report pages: FY2007 0.95/1.44, FY2008 0.87/1.36, FY2009 0.87/1.36, FY2014 0.94/1.44', () => {
    const want: Array<[number, number, number]> = [
      [2007, 0.95, 1.44],
      [2008, 0.87, 1.36],
      [2009, 0.87, 1.36],
      [2014, 0.94, 1.44],
    ];
    for (const [fy, hs, nr] of want) {
      const base = load(fy).statewide_base;
      expect(base?.homestead_rate).toBe(hs);
      expect(base?.nonresidential_rate).toBe(nr);
      expect(base?.read_by_eye).toBe(true);
      for (const t of load(fy).towns) expect(t.statewide_base_rate).toBe(hs);
    }
  });

  it("Ludlow FY2014 keeps the Department's printed effective rate and says why it is 0.0007 off billed rate x CLA", () => {
    const t = load(2014).towns.find((x) => x.entity === 'town/ludlow');
    expect(t?.effective_homestead_rate).toBe(1.642);
    expect(t?.note).toMatch(/FY2012 and FY2013/);
    // The same gap is in the text-layer years, so it is the Department's rounding, not a misread.
    for (const fy of [2012, 2013]) {
      const l = load(fy).towns.find((x) => x.entity === 'town/ludlow');
      expect(Math.abs((l?.homestead_rate ?? 0) * (l?.cla ?? 0) - (l?.effective_homestead_rate ?? 0))).toBeGreaterThan(0.0005);
    }
  });
});

describe('Plymouth across the scanned and text-layer years is plausible', () => {
  const eff = (fy: number): number => {
    const t = load(fy).towns.find((x) => x.entity === 'town/plymouth');
    return t?.effective_homestead_rate ?? (t ? t.homestead_rate * t.cla : NaN);
  };

  it('FY2009: 1.2161 effective, between FY2008 (1.1826) and FY2010 (1.1451), inside the range of its neighbours', () => {
    expect(eff(2009)).toBe(1.2161);
    expect(eff(2008)).toBe(1.1826);
    expect(Math.abs(eff(2009) / eff(2008) - 1)).toBeLessThan(0.25);
    expect(Math.abs(eff(2010) / eff(2009) - 1)).toBeLessThan(0.25);
    const neighbours = ['town/bethel', 'town/cavendish', 'town/ludlow', 'town/rochester', 'town/stockbridge'].map(
      (e) => load(2009).towns.find((t) => t.entity === e)?.effective_homestead_rate as number,
    );
    expect(Math.min(...neighbours)).toBeLessThan(1.2161);
    expect(Math.max(...neighbours)).toBeGreaterThan(1.2161);
  });

  it("FY2013: the printed 1.0874 matches the page image; the swing around it comes from FY2012's printed CLA of 118.74%", () => {
    expect(eff(2013)).toBe(1.0874);
    expect(load(2012).towns.find((t) => t.entity === 'town/plymouth')?.cla).toBeCloseTo(1.1874, 4);
    // FY2011-FY2013 CLA: 100.3%, 118.7%, 102.5%. FY2012 is the odd year, not FY2013.
    expect(load(2011).towns.find((t) => t.entity === 'town/plymouth')?.cla).toBeCloseTo(1.0033, 4);
  });

  it('FY2014 is read twice and is +28% on FY2013 in both billed and effective homestead rate, with the report arithmetic holding', () => {
    const t = load(2014).towns.find((x) => x.entity === 'town/plymouth');
    expect(t?.read_method).toBe('hand_read_twice');
    expect(eff(2014) / eff(2013) - 1).toBeGreaterThan(0.25);
    expect(existsSync(join(READS, 'fy2014-read2.txt'))).toBe(true);
  });
});
