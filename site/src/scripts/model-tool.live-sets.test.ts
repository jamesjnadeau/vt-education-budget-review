import { describe, expect, it } from 'vitest';

import { liveSets, type RawParameterSet } from './model-tool.ts';

function raw(file: string | undefined, fiscalYear: number): RawParameterSet {
  return { fiscal_year: fiscalYear, status: 'draft', note: null, parameters: [], ...(file === undefined ? {} : { file }) };
}

describe('liveSets', () => {
  it('keeps only the main formula year file, so the year picker labels do not change', () => {
    const sets = [
      raw('model/parameters/fy2027.yaml', 2027),
      raw('model/parameters/fy2030-foundation.yaml', 2030),
      raw('model/parameters/fy2030-small-sparse.yaml', 2030),
    ];
    const live = liveSets(sets);
    expect(live).toHaveLength(1);
    expect(live[0]?.file).toBe('model/parameters/fy2027.yaml');
  });

  it('lists the main year files newest first', () => {
    const live = liveSets([
      raw('model/parameters/fy2025.yaml', 2025),
      raw('model/parameters/fy2027.yaml', 2027),
      raw('model/parameters/fy2030-foundation.yaml', 2030),
    ]);
    expect(live.map((s) => s.fiscal_year)).toEqual([2027, 2025]);
  });
});
