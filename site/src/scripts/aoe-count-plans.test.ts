import { describe, expect, it } from 'vitest';
import { existsSync, readFileSync } from 'node:fs';
import { planAoeCounts, type AoeCountsData } from './aoe-count-plans.ts';
import { parseMode } from './adjusted-mode.ts';

const counts: AoeCountsData = {
  sources: { '2025': 'a.xlsx', '2026': 'b.xlsx' },
  years: {
    '2025': { 'ud/one': { poverty_185_fpl: 100.5, english_learners: 4 }, 'ud/two': { poverty_185_fpl: 20, english_learners: 1.25 } },
    '2026': { 'ud/one': { poverty_185_fpl: 120.25, english_learners: 6 }, 'ud/two': { poverty_185_fpl: 30.1, english_learners: 0 } },
  },
};
const ctx = {
  sus: { 'su/a': { label: 'A SU', districts: ['ud/one', 'ud/two', 'town/empty'] } },
  nameOf: (s: string) => ({ 'town/empty': 'Emptytown' })[s] ?? s,
};

describe('planAoeCounts', () => {
  it('fills FY2026 with the State one-year count, ticked, and nothing for the prior year', () => {
    const p = planAoeCounts('ud/one', parseMode('2026'), counts, ctx);
    expect(p.econ).toMatchObject({ kind: 'suggest', value: 120.25, tickByDefault: true, reported: true });
    expect(p.el).toMatchObject({ kind: 'suggest', value: 6 });
    expect(p['econ-prior']).toBeUndefined();
    expect(p.econ && 'note' in p.econ && p.econ.note).toMatch(/one year the State used/);
  });

  it('fills both years in FY2026 (adjusted)', () => {
    const p = planAoeCounts('ud/one', parseMode('2026-adjusted'), counts, ctx);
    expect(p.econ).toMatchObject({ value: 120.25 });
    expect(p['econ-prior']).toMatchObject({ kind: 'suggest', value: 100.5, tickByDefault: true });
    expect(p['el-prior']).toMatchObject({ kind: 'suggest', value: 4 });
  });

  it('adds up an SU and names the member with no count', () => {
    const p = planAoeCounts('su/a', parseMode('2026-adjusted'), counts, ctx);
    expect(p.econ).toMatchObject({ value: 150.35 });
    expect(p['el-prior']).toMatchObject({ value: 5.25 });
    expect(p.econ && 'note' in p.econ && p.econ.note).toMatch(/adds up 2 districts\. The State has no count for Emptytown\./);
  });

  it('refuses a missing prior year instead of leaving the old suggestion', () => {
    const p = planAoeCounts('ud/three', parseMode('2026-adjusted'), {
      ...counts,
      years: { ...counts.years, '2026': { ...counts.years['2026'], 'ud/three': { poverty_185_fpl: 1, english_learners: 1 } } },
    }, ctx);
    expect(p.econ).toMatchObject({ value: 1 });
    expect(p['econ-prior']).toMatchObject({ kind: 'refuse' });
  });

  it('gives nothing for other years, the example, or no data', () => {
    expect(planAoeCounts('ud/one', parseMode('2027'), counts, ctx)).toEqual({});
    // FY2025 has AOE counts too, but keeps the lunch-count suggestion (design doc).
    expect(planAoeCounts('ud/one', parseMode('2025'), counts, ctx)).toEqual({});
    expect(planAoeCounts('ud/one', parseMode('example'), counts, ctx)).toEqual({});
    expect(planAoeCounts('ud/one', parseMode('2026'), null, ctx)).toEqual({});
    expect(planAoeCounts('ud/nowhere', parseMode('2026'), counts, ctx)).toEqual({});
  });
});

const FILE = new URL('../generated/aoe-counts.json', import.meta.url);
describe.skipIf(!existsSync(FILE))('against the generated counts', () => {
  const real = JSON.parse(readFileSync(FILE, 'utf8')) as AoeCountsData;
  it('pins Addison Central in both modes', () => {
    const p = planAoeCounts('ud/addison-central-55', parseMode('2026-adjusted'), real, { sus: {}, nameOf: (s) => s });
    expect(p.econ).toMatchObject({ value: 628.75 });
    expect(p['econ-prior']).toMatchObject({ value: 372.26 });
    expect(p.el).toMatchObject({ value: 22 });
    expect(p['el-prior']).toMatchObject({ value: 21.15 });
  });
});
