import { describe, expect, it } from 'vitest';
import { loadWeighting } from './aoe/weighting/record.ts';
import { buildAoeCountsData } from './aoe-counts-data.ts';

describe('buildAoeCountsData', () => {
  const data = buildAoeCountsData(loadWeighting(2025), loadWeighting(2026));

  it('has every district for both years', () => {
    expect(Object.keys(data.years['2025'])).toHaveLength(122);
    expect(Object.keys(data.years['2026'])).toHaveLength(122);
  });

  it('carries AOE counts as used, to the cent', () => {
    expect(data.years['2026']['ud/mount-anthony-union-high-14']).toEqual({ poverty_185_fpl: 992.9, english_learners: 16 });
    expect(data.years['2025']['ud/mount-anthony-union-high-14']).toEqual({ poverty_185_fpl: 904.15, english_learners: 9 });
    expect(data.years['2026']['ud/addison-central-55']).toEqual({ poverty_185_fpl: 628.75, english_learners: 22 });
    expect(data.years['2025']['ud/addison-central-55']).toEqual({ poverty_185_fpl: 372.26, english_learners: 21.15 });
  });

  it('names the source file of each year', () => {
    expect(data.sources['2026']).toMatch(/FY26 Weighting FINAL summary\.xlsx$/);
    expect(data.sources['2025']).toMatch(/\.xlsx$/);
  });
});
