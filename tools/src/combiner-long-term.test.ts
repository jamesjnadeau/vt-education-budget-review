import { describe, expect, it } from 'vitest';

import { loadWeighting, type Fy26District } from './aoe/weighting/record.ts';
import { AOE_COUNT_SOURCE, districtLongTermCounts } from './combiner-long-term.ts';

describe('districtLongTermCounts on the FY2026 weighting record', () => {
  const rec = loadWeighting(2026);
  const byEntity = new Map(rec.districts.map((d) => [d.entity, d] as const));
  const hasCounts = rec.districts.every((d) => d.rows.every((r) => r.grade_counts !== undefined));
  const SKIP = 'warehouse/aoe-weighting/fy2026.yaml has no grade_counts: run `npm run weighting:import`';
  const bands = (entity: string) => {
    const d = byEntity.get(entity);
    expect(d, entity).toBeDefined();
    const c = districtLongTermCounts(d!);
    return [c.bands.prekindergarten, c.bands.kindergarten_through_5, c.bands.grades_6_through_8, c.bands.grades_9_through_12];
  };

  it.each([
    ['ud/north-country-union-high', [0, 0, 0, 679.02]],
    ['town/derby', [67.63, 272.56, 45.5, 0]],
    ['town/stannard', [0, 0, 3, 4.25]],
    ['ud/northeast-kingdom-choice', [17.92, 121.5, 74.99, 97.75]],
    ['ud/kingdom-east-64', [125.06, 675.05, 377.1, 555.8]],
    ['ud/mount-anthony-union-high-14', [0, 0, 472.16, 885.74]],
    ['ud/maple-run-57', [218.84, 947.31, 537.37, 687.04]],
  ] as const)('%s: prek, K-5, 6-8, 9-12 = %j', (entity, want, ctx) => {
    if (!hasCounts) ctx.skip(SKIP);
    expect(bands(entity)).toEqual(want);
  });

  it('labels the counts with their source and says State-placed students are in them', (ctx) => {
    if (!hasCounts) ctx.skip(SKIP);
    const c = districtLongTermCounts(byEntity.get('town/derby')!);
    expect(c).toMatchObject({ fiscal_year: 2026, source: AOE_COUNT_SOURCE, includes_state_placed: true });
    expect(AOE_COUNT_SOURCE).toBe('AOE FY2026 weighting file');
  });

  it('for all 122 districts the four bands sum to total within 0.01, and no K-5 is below 0', (ctx) => {
    if (!hasCounts) ctx.skip(SKIP);
    expect(rec.districts).toHaveLength(122);
    for (const d of rec.districts) {
      const c = districtLongTermCounts(d);
      const sum = c.bands.prekindergarten + c.bands.kindergarten_through_5 + c.bands.grades_6_through_8 + c.bands.grades_9_through_12;
      expect(Math.abs(sum - c.total), d.entity).toBeLessThanOrEqual(0.01);
      expect(c.bands.kindergarten_through_5, d.entity).toBeGreaterThanOrEqual(0);
      const lt = d.rows.reduce((a, r) => a + r.lt_adm, 0);
      expect(Math.abs(c.total - lt), d.entity).toBeLessThanOrEqual(0.01);
    }
  });
});

describe('districtLongTermCounts on a fixture', () => {
  const row = (lt_adm: number, prek: number, middle: number, secondary: number) => ({
    town_entity: 'town/one',
    town_id: 'T001',
    lt_adm,
    grade_weighted: { prek: 0, middle: 0, secondary: 0 },
    grade_counts: { prek, middle, secondary },
    poverty_count: 0,
    poverty_weighted: 0,
    el_count: 0,
    el_weighted: 0,
    sparsity_weighted: 0,
    small_school_weighted: 0,
    ltwadm: 0,
  });
  const district = (rows: ReturnType<typeof row>[]): Fy26District => ({
    entity: 'ud/fixture',
    aoe_org_id: 'U999',
    rows,
    ltwadm_published: 1,
    poverty_count: 0,
    el_count: 0,
  });

  it('sums the member rows and rounds to 2 places', () => {
    const c = districtLongTermCounts(district([row(100.004, 10.001, 20, 30), row(50, 5, 10.333, 0)]));
    expect(c.bands).toEqual({ prekindergarten: 15, kindergarten_through_5: 74.67, grades_6_through_8: 30.33, grades_9_through_12: 30 });
    expect(c.total).toBe(150);
  });

  it('throws, naming the district, when the counts exceed its lt_adm (K-5 below 0)', () => {
    expect(() => districtLongTermCounts(district([row(10, 5, 5, 5)]))).toThrow(/ud\/fixture.*K-5 below 0/);
  });
});
