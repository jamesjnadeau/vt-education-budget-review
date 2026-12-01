import { describe, expect, it } from 'vitest';
import { millions, spendingAxis, tickMillions } from './spending-axis.ts';

describe('spendingAxis', () => {
  it('starts at zero with three equal round gaps that clear the largest value', () => {
    const a = spendingAxis(47_276_483);
    expect(a.ticks).toEqual([0, 20_000_000, 40_000_000, 60_000_000]);
    expect(a.hi).toBeGreaterThanOrEqual(47_276_483);
  });
  it('uses fine steps for a small SU', () => {
    expect(spendingAxis(4_424_457).ticks).toEqual([0, 2_000_000, 4_000_000, 6_000_000]);
    expect(spendingAxis(1_800_000).ticks).toEqual([0, 1_000_000, 2_000_000, 3_000_000]);
  });
  it('survives a non-positive maximum', () => {
    expect(spendingAxis(0).ticks).toHaveLength(4);
  });
});

describe('labels', () => {
  it('writes millions with one decimal', () => {
    expect(millions(41_372_610)).toBe('$41.4M');
  });
  it('writes ticks without decimals when the gap is whole millions', () => {
    expect(tickMillions(20_000_000, 20_000_000)).toBe('$20M');
    expect(tickMillions(0, 20_000_000)).toBe('$0');
    expect(tickMillions(500_000, 500_000)).toBe('$0.5M');
  });
});
