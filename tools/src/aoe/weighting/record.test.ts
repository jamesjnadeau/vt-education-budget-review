import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { parse as parseYaml } from 'yaml';
import { describe, expect, it } from 'vitest';

import { PATHS } from '../../paths.ts';
import { buildFy25, buildFy26, buildFy27, loadWeighting, publishedComponents } from './record.ts';
import type { Fy25Weighting, Fy26Weighting, Fy27Row } from './parse.ts';

const EDSPEND = parseYaml(readFileSync(join(PATHS.warehouse, 'aoe-edspend', 'fy2026.yaml'), 'utf8')) as {
  towns: { entity: string; aoe_org_id: string }[];
  districts: { entity: string; aoe_org_id: string }[];
};

describe('FY26 warehouse record', () => {
  const rec = loadWeighting(2026);

  it('states how AOE administered the counts', () => {
    expect(rec.counts_as_administered).toBe('single_year');
    expect(rec.counts_as_administered_source).toBe(
      'intake/aoe-guidance/2026-12-11-ltwadm-calculation-error/press-release.txt',
    );
  });

  it('resolves all 122 districts and every member town to an edspend entity', () => {
    const known = new Map([...EDSPEND.towns, ...EDSPEND.districts].map((e) => [e.aoe_org_id, e.entity]));
    expect(rec.districts).toHaveLength(122);
    for (const d of rec.districts) {
      expect(known.get(d.aoe_org_id), d.aoe_org_id).toBe(d.entity);
      for (const r of d.rows) expect(known.get(r.town_id), r.town_id).toBe(r.town_entity);
    }
  });

  it('gives Pownal both districts, summing to its total', () => {
    const t = rec.towns.find((x) => x.entity === 'town/pownal');
    expect(t).toBeDefined();
    const by = Object.fromEntries(t!.by_district.map((b) => [b.aoe_org_id, b.ltwadm]));
    expect(by.U014).toBe(363.45);
    expect(by.U087).toBe(459.37);
    expect(t!.total_ltwadm).toBe(822.82);
  });

  it('every town total equals the sum of its by_district parts', () => {
    for (const t of rec.towns) {
      const sum = t.by_district.reduce((a, b) => a + b.ltwadm, 0);
      expect(Math.abs(sum - t.total_ltwadm), t.entity).toBeLessThanOrEqual(0.011);
    }
  });

  it('carries grade_counts on every FY26 member row; U061 sums to prek 143.23, middle 239.12, secondary 344.6', () => {
    for (const d of rec.districts) {
      for (const r of d.rows) {
        expect(r.grade_counts, `${r.town_id} in ${d.aoe_org_id}`).toBeDefined();
        expect(Object.keys(r.grade_counts).sort()).toEqual(['middle', 'prek', 'secondary']);
      }
    }
    const u061 = rec.districts.find((d) => d.aoe_org_id === 'U061')!;
    const total = (k: 'prek' | 'middle' | 'secondary') =>
      Math.round(u061.rows.reduce((a, r) => a + r.grade_counts[k], 0) * 100) / 100;
    expect(total('prek')).toBe(143.23);
    expect(total('middle')).toBe(239.12);
    expect(total('secondary')).toBe(344.6);
  });

  it('builds PublishedComponents with the FY25 district totals as prior-year counts', () => {
    const d = rec.districts[0]!;
    const c = publishedComponents(d, loadWeighting(2025));
    expect(c.fiscal_year).toBe(2026);
    expect(c.rows).toHaveLength(d.rows.length);
    expect(c.prior_year_counts.poverty_185_fpl).not.toBeNull();
    expect(c.rows[0]!.grade_weighted).toBeCloseTo(
      d.rows[0]!.grade_weighted.prek + d.rows[0]!.grade_weighted.middle + d.rows[0]!.grade_weighted.secondary,
      6,
    );
  });
});

describe('FY25 and FY27 warehouse records', () => {
  it('FY25 carries district counts and spending only', () => {
    const r = loadWeighting(2025);
    expect(r.districts).toHaveLength(122);
    expect(r.districts[0]).toHaveProperty('education_spending');
    expect(r.districts[0]).not.toHaveProperty('rows');
  });

  it('FY27 records both statewide totals and keeps suppression explicit', () => {
    const r = loadWeighting(2027);
    expect(r.statewide_ltwadm_sheet_total).toBe(141361.77);
    expect(r.statewide_ltwadm_unsuppressed_sum).toBe(141350.95);
    const sup = r.districts.filter((d) => typeof d.ltwadm === 'object');
    expect(sup).toHaveLength(3);
    for (const d of sup) expect(d.ltwadm).toEqual({ suppressed: true });
  });
});

describe('record builders refuse unmapped ids', () => {
  const ids = new Map([['U001', 'ud/one'], ['T001', 'town/one']]);
  const sheet26: Fy26Weighting = {
    rows: [
      {
        district_id: 'U001', town_id: 'T999', lt_adm: 1, grade_weighted: { prek: 0, middle: 0, secondary: 0 },
        grade_counts: { prek: 0, middle: 0, secondary: 0 },
        poverty_count: 0, poverty_weighted: 0, el_count: 0, el_weighted: 0, sparsity_weighted: 0,
        small_school_weighted: 0, ltwadm: 1,
      },
    ],
    district_ltwadm: { U001: 1 },
    town_total_ltwadm: {},
    statewide_ltwadm: 1,
  };
  const OPTS = { source: 'intake/aoe-weighting/fy2026/x.xlsx', ids, extracted_by: 'T', extracted_date: '2026-12-12' };

  it('FY26: unknown member town', () => {
    expect(() => buildFy26(sheet26, OPTS)).toThrow(/T999/);
  });
  it('FY26: member row with no grade counts', () => {
    const { grade_counts: _drop, ...row } = sheet26.rows[0]!;
    expect(() => buildFy26({ ...sheet26, rows: [{ ...row, town_id: 'T001' }] }, OPTS)).toThrow(/T001 in U001 has no grade counts/);
  });
  it('FY26: district with no published total', () => {
    expect(() => buildFy26({ ...sheet26, district_ltwadm: {}, rows: [{ ...sheet26.rows[0]!, town_id: 'T001' }] }, OPTS)).toThrow(/U001/);
  });
  it('FY25: unknown district', () => {
    const s: Fy25Weighting = { rows: [{ district_id: 'U404', lt_adm: 1, poverty_count: 0, el_count: 0 }], ed_spending: { U404: 5 } };
    expect(() => buildFy25(s, OPTS)).toThrow(/U404/);
  });
  it('FY27: unknown district', () => {
    const r: Fy27Row = { district_id: 'U404', two_year_adm: 1, grade: 1, poverty_plus_el: 1, sparsity: 0, small_school: 0, ltwadm: 2 };
    expect(() => buildFy27([r], 2, OPTS)).toThrow(/U404/);
  });
});
