import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { parseParameterSet } from '@vt-budget/model';
import { parse as parseYaml } from 'yaml';
import { describe, expect, it } from 'vitest';

import { loadWeighting } from './aoe/weighting/record.ts';
import {
  buildLtwadmCorrection,
  gapPhrase,
  TAX_NAME_ALIASES,
  taxRowFor,
  UNORGANIZED_TOWNS,
  type Act84Input,
  type CorrectionInputs,
  type EdspendInput,
  type TaxRatesInput,
} from './ltwadm-correction.ts';
import { PATHS } from './paths.ts';

const read = (...p: string[]): unknown => parseYaml(readFileSync(join(...p), 'utf8'));
const edspend26 = read(PATHS.warehouse, 'aoe-edspend', 'fy2026.yaml') as EdspendInput;
const taxRates26 = read(PATHS.warehouse, 'tax-rates', 'fy2026.yaml') as TaxRatesInput;
const act84 = read(PATHS.warehouse, 'aoe-act84', 'fy2025.yaml') as Act84Input;
const inputs: CorrectionInputs = {
  weighting25: loadWeighting(2025),
  weighting26: loadWeighting(2026),
  edspend26,
  taxRates26,
  act84,
  parameters26: parseParameterSet(read(PATHS.parameters, 'fy2026.yaml')),
  generated: '2026-12-12T00:00:00.000Z',
};
const result = buildLtwadmCorrection(inputs);
const town = (name: string) => {
  const i = edspend26.towns.findIndex((t) => t.name_as_published === name);
  if (i < 0) throw new Error(`no edspend town ${name}`);
  return result.towns[i]!;
};
const withFigure = result.towns.filter((t) => t.change !== null);
// Independently derived: the 25 towns whose rebuild is off (225 of 250 within 0.0001) whose districts are over the line in either run.
const PINNED_CAVEAT_SET = [
  'town/barnard',
  'town/bridgewater',
  'town/brookline',
  'town/canaan',
  'town/hartford',
  'town/jamaica',
  'town/killington',
  'town/newfane',
  'town/norwich',
  'town/plymouth',
  'town/pomfret',
  'town/reading',
  'town/townshend',
  'town/windham',
  'town/woodstock',
];

describe('FY2026 rates both ways', () => {
  it('259 edspend towns give 250 rows with a figure; the nine UTGs give none, with a reason', () => {
    expect(result.towns).toHaveLength(259);
    expect(withFigure).toHaveLength(250);
    for (const name of UNORGANIZED_TOWNS) {
      const t = town(name);
      expect(t.change, name).toBeNull();
      expect(t.reason, name).toMatch(/AOE counts unorganized towns and gores on one year of students, not two/);
      expect(t.reason, name).not.toMatch(/the law/i);
    }
  });

  it('every alias resolves to a distinct tax row and no two edspend towns share one', () => {
    for (const [from, to] of Object.entries(TAX_NAME_ALIASES)) {
      expect(edspend26.towns.some((t) => t.name_as_published === from), from).toBe(true);
      expect(taxRowFor(taxRates26.towns, from)?.town, from).toBe(to);
    }
    const used = edspend26.towns
      .map((t) => taxRowFor(taxRates26.towns, t.name_as_published)?.town)
      .filter((x): x is string => x !== undefined);
    expect(new Set(used).size).toBe(used.length);
  });

  it('Pownal blends two districts: eq 1.36579 -> 1.38393, billed 1.3945 -> 1.4130', () => {
    const p = town('Pownal');
    expect(p.blended).toBe(true);
    expect(p.districts).toHaveLength(2);
    expect(p.published_billed).toBe(1.3945);
    expect(p.billed_as_administered).toBeCloseTo(1.3945, 3);
    expect(p.billed_two_year).toBeCloseTo(1.413, 3);
    expect(Math.abs((p.billed_as_administered as number) - 1.3945)).toBeLessThanOrEqual(0.0001);
    expect(Math.abs((p.billed_two_year as number) - 1.413)).toBeLessThanOrEqual(0.0001);
    expect(p.change_per_100k).toBeCloseTo(18.52, 1);
    expect(p.change_per_100k).toBeCloseTo((p.change as number) * 1000, 10);
  });

  // Re-pinned for the State's rounding (CLA over SA and the equalized rate to 4 places): 1.36579 and
  // 1.38393 before.
  it('Pownal district equalized rates: 1.36582 as administered, 1.38392 ± 0.00002 two-year (blend)', () => {
    // Pownal's town rate is the blend of U014 and U087; check through the town's billed ratio.
    const p = town('Pownal');
    const cla = taxRates26.towns.find((r) => r.town === 'Pownal')!.cla_over_sa;
    expect(Math.abs((p.billed_as_administered as number) * cla - 1.36582)).toBeLessThanOrEqual(0.00002);
    expect(Math.abs((p.billed_two_year as number) * cla - 1.38392)).toBeLessThanOrEqual(0.00002);
  });

  it.each([
    ['Arlington', 1.6221, 1.6413],
    ['Bristol', 1.8984, 1.8959],
    ['Granville', 1.6908, 1.8289],
  ])('%s billed %f -> %f', (name, before, after) => {
    const t = town(name);
    expect(Math.abs((t.billed_as_administered as number) - before)).toBeLessThanOrEqual(0.0001);
    expect(Math.abs((t.billed_two_year as number) - after)).toBeLessThanOrEqual(0.0001);
  });

  it('Bristol is a decrease', () => {
    expect(town('Bristol').change as number).toBeLessThan(0);
  });

  // Re-pinned for the State's rounding: 225 of 250 and 25 flagged (Troy among them) before.
  it('rebuild_gap is within 0.0001 for 229 of 250 towns; Canaan, Hartford, Woodstock are flagged, Troy is not', () => {
    const ok = withFigure.filter((t) => Math.abs(t.rebuild_gap as number) <= 0.0001);
    expect(ok).toHaveLength(229);
    expect(withFigure.filter((t) => t.rebuild_off)).toHaveLength(21);
    for (const n of ['Canaan', 'Hartford', 'Woodstock']) expect(town(n).rebuild_off, n).toBe(true);
    expect(town('Troy').rebuild_off).toBe(false);
  });

  it('Charleston: rebuild_gap (equalized vs district_rate) is within tolerance, billed_gap is not', () => {
    const c = town('Charleston');
    expect(Math.abs(c.rebuild_gap as number)).toBeLessThanOrEqual(0.0001);
    expect(c.rebuild_off).toBe(false);
    expect(Math.abs(c.billed_gap as number)).toBeGreaterThan(0.0001);
  });

  it('Hartford still shows a change alongside its rebuild gap', () => {
    const h = town('Hartford');
    expect(h.change).not.toBeNull();
    expect(h.rebuild_gap).not.toBeNull();
    expect(h.reason).toMatch(/off by/);
  });

  it('a flagged town\'s reason prints billed_gap, not rebuild_gap: Canaan says $0.0244, never 0.0300', () => {
    const c = town('Canaan');
    expect(c.reason).toContain('$0.0244 per $100');
    expect(c.reason).not.toContain('0.0300');
    for (const t of withFigure.filter((x) => x.rebuild_off)) {
      expect(t.reason, t.entity).toContain(gapPhrase(t.billed_gap as number));
    }
  });

  it('gapPhrase: signed 4-place dollars, or "less than $0.0002" when it would round to 0.0000 or 0.0001', () => {
    expect(gapPhrase(0.0244)).toBe('$0.0244 per $100');
    expect(gapPhrase(-0.0013)).toBe('−$0.0013 per $100');
    expect(gapPhrase(-0.0001)).toBe('less than $0.0002 per $100');
    expect(gapPhrase(0.00004)).toBe('less than $0.0002 per $100');
    expect(gapPhrase(-0.00014)).toBe('less than $0.0002 per $100');
    expect(gapPhrase(0.0002)).toBe('$0.0002 per $100');
    const tiny = withFigure.filter((t) => t.rebuild_off && ['0.0000', '0.0001'].includes(Math.abs(t.billed_gap as number).toFixed(4)));
    for (const t of tiny) expect(t.reason, t.entity).toContain('less than $0.0002 per $100');
  });

  it('a missing blend-weight row gives Pownal no figure and a reason', () => {
    const w26 = inputs.weighting26;
    const broken = {
      ...w26,
      towns: w26.towns.map((t) =>
        t.entity === 'town/pownal' ? { ...t, by_district: t.by_district.filter((b) => b.aoe_org_id !== 'U087') } : t,
      ),
    };
    const r = buildLtwadmCorrection({ ...inputs, weighting26: broken });
    const i = edspend26.towns.findIndex((t) => t.name_as_published === 'Pownal');
    expect(r.towns[i]!.change).toBeNull();
    expect(r.towns[i]!.reason).toMatch(/blend weights/);
  });

  it('a district whose gate fails gets no two-year figure and its towns get no change', () => {
    const w26 = inputs.weighting26;
    const target = w26.districts.find((d) => d.aoe_org_id === 'U061')!;
    const broken = {
      ...w26,
      districts: w26.districts.map((d) => (d === target ? { ...d, ltwadm_published: d.ltwadm_published + 5 } : d)),
    };
    const r = buildLtwadmCorrection({ ...inputs, weighting26: broken });
    const dist = r.districts.find((d) => d.entity === target.entity)!;
    expect(dist.gate).toBe('mismatch');
    expect(dist.ltwadm_two_year).toBeNull();
    const i = edspend26.towns.findIndex((t) => t.name_as_published === 'Bristol');
    expect(r.towns[i]!.change).toBeNull();
    expect(r.towns[i]!.reason).toMatch(/can't check/);
  });

  it('statewide: published 142564.12, two-year is the sum of district figures, pct ≈ -0.233', () => {
    expect(result.statewide.published).toBe(142564.12);
    const sum = result.districts.reduce((a, d) => a + (d.ltwadm_two_year as number), 0);
    expect(result.statewide.two_year).toBe(Math.round(sum * 100) / 100);
    expect(result.statewide.pct_change).toBeCloseTo(-0.233, 3);
    expect(result.districts).toHaveLength(122);
    expect(result.districts.every((d) => d.gate === 'match')).toBe(true);
    expect(result.years).toEqual({ 2025: 'blocked', 2027: 'not_shown' });
    expect(result.statewide.unmatched).toEqual([]);
  });

  describe('caveat on flagged towns in districts over the spending line', () => {
    const caveated = () => withFigure.filter((t) => t.caveat !== null).map((t) => t.entity);
    const CAVEAT =
      'Our rebuild of this rate is off, and this district is over the spending line, so this change may be too big or too small.';

    it('Norwich, Hartford, Killington and Canaan get it, word for word; Pownal does not', () => {
      for (const n of ['Norwich', 'Hartford', 'Killington', 'Canaan']) expect(town(n).caveat, n).toBe(CAVEAT);
      expect(town('Pownal').caveat).toBeNull();
    });

    it('only towns whose rebuild is off get one, and every one is in a district over the line in either run', () => {
      const over = new Set(
        result.districts.filter((d) => d.over_threshold_as_administered || d.over_threshold_two_year).map((d) => d.entity),
      );
      for (const t of result.towns) {
        if (t.caveat === null) continue;
        expect(t.rebuild_off, t.entity).toBe(true);
        expect(t.districts.some((x) => over.has(x)), t.entity).toBe(true);
      }
      for (const t of result.towns) {
        if (t.rebuild_off && t.districts.some((x) => over.has(x))) expect(t.caveat, t.entity).toBe(CAVEAT);
      }
    });

    it('pins the set the data gives', () => {
      expect(caveated().sort()).toEqual(PINNED_CAVEAT_SET);
    });
  });

  it('FY2025 reason says it in plain words', () => {
    expect(result.blocked_reason_2025).toContain('students from low-income families and English learners');
    expect(result.blocked_reason_2025).not.toMatch(/poverty|same measure/);
  });

  it('statewide two-year and pct are null when any district fails its gate, and unmatched names it', () => {
    const w26 = inputs.weighting26;
    const target = w26.districts.find((d) => d.aoe_org_id === 'U061')!;
    const broken = {
      ...w26,
      districts: w26.districts.map((d) => (d === target ? { ...d, ltwadm_published: d.ltwadm_published + 5 } : d)),
    };
    const r = buildLtwadmCorrection({ ...inputs, weighting26: broken });
    expect(r.statewide.two_year).toBeNull();
    expect(r.statewide.pct_change).toBeNull();
    expect(r.statewide.unmatched).toEqual([target.entity]);
    expect(r.statewide.published).toBeCloseTo(142564.12 + 5, 2);
  });
});

const dist = (entity: string) => result.districts.find((d) => d.entity === entity)!;

describe('the excess spending line, as administered and with the two-year count', () => {
  const both = [
    'town/canaan',
    'town/thetford',
    'town/jay',
    'town/marlboro',
    'ud/west-river-valley-union-education-district-a-72',
    'ud/mountain-views',
    'town/hartland',
    'town/hartford',
    'town/norwich',
  ];
  const intoLine = ['town/peacham', 'town/craftsbury', 'ud/windham-southeast-96'];
  const outOfLine = ['ud/west-river-valley-union-education-district-b-72'];

  it('reads the line from the parameter set: 1.18 x 13,497 = 15,926.46', () => {
    expect(result.excess_spending_threshold).toBeCloseTo(15926.46, 2);
  });

  it('Thetford is over the line both ways', () => {
    expect(dist('town/thetford').over_threshold_as_administered).toBe(true);
    expect(dist('town/thetford').over_threshold_two_year).toBe(true);
  });

  it('Peacham, Craftsbury and Windham Southeast cross into it; West River B drops under it', () => {
    for (const e of intoLine) {
      expect(dist(e).over_threshold_as_administered, e).toBe(false);
      expect(dist(e).over_threshold_two_year, e).toBe(true);
    }
    for (const e of outOfLine) {
      expect(dist(e).over_threshold_as_administered, e).toBe(true);
      expect(dist(e).over_threshold_two_year, e).toBe(false);
    }
  });

  it('exactly 13 districts are over in either run: 9 both, 3 into, 1 out; the other 109 are never over', () => {
    const over = result.districts.filter((d) => d.over_threshold_as_administered || d.over_threshold_two_year);
    expect(over.map((d) => d.entity).sort()).toEqual([...both, ...intoLine, ...outOfLine].sort());
    for (const e of both) {
      expect(dist(e).over_threshold_as_administered, e).toBe(true);
      expect(dist(e).over_threshold_two_year, e).toBe(true);
    }
  });

  it('a district whose gate fails has no two-year answer, only the as-administered one', () => {
    const w26 = inputs.weighting26;
    const target = w26.districts.find((d) => d.aoe_org_id === 'U061')!;
    const broken = {
      ...w26,
      districts: w26.districts.map((d) => (d === target ? { ...d, ltwadm_published: d.ltwadm_published + 5 } : d)),
    };
    const r = buildLtwadmCorrection({ ...inputs, weighting26: broken });
    const d = r.districts.find((x) => x.entity === target.entity)!;
    expect(d.over_threshold_two_year).toBeNull();
    expect(typeof d.over_threshold_as_administered).toBe('boolean');
  });
});
