import { describe, expect, it } from 'vitest';

import { defaultLiveYear, liveSets, type RawParameterSet } from './model-tool.ts';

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

describe('defaultLiveYear', () => {
  const yieldParam = (value: number | null) =>
    ({ key: 'yield.property_dollar_equivalent', value }) as unknown as RawParameterSet['parameters'][number];
  const counted = (fiscalYear: number, unverified: number, yieldValue: number | null = 9401): RawParameterSet => ({
    ...raw(`model/parameters/fy${fiscalYear}.yaml`, fiscalYear),
    unverified_count: unverified,
    parameters: [yieldParam(yieldValue)],
  });

  it('opens on the newest year with every number checked, not a newer draft year', () => {
    // FY2028 exists as a draft with nothing signed; the picker still lists it,
    // but a reader who picks nothing lands on FY2027, which can compute.
    const sets = liveSets([counted(2026, 0), counted(2027, 0), counted(2028, 25)]);
    expect(defaultLiveYear(sets)).toBe(2027);
  });

  it('skips a signed year whose yield is not set in law yet', () => {
    // FY2028 signed, but its yield is the December forecast (value null).
    const sets = liveSets([counted(2027, 0), counted(2028, 0, null)]);
    expect(defaultLiveYear(sets)).toBe(2027);
  });

  it('opens on the newest year when it is fully checked', () => {
    expect(defaultLiveYear(liveSets([counted(2027, 0), counted(2028, 0)]))).toBe(2028);
  });

  it('falls back to the newest year when no year is fully checked', () => {
    expect(defaultLiveYear(liveSets([counted(2027, 3), counted(2028, 25)]))).toBe(2028);
  });

  it('has no default without a live year', () => {
    expect(defaultLiveYear([])).toBeNull();
  });
});
