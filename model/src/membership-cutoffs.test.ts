import { describe, expect, it } from 'vitest';

import {
  SMALL_SCHOOL_ENROLLMENT_CUTOFFS,
  SPARSITY_DENSITY_CUTOFFS,
  smallSchoolTier,
  sparsityBand,
} from './membership.ts';

describe('law cutoffs as constants', () => {
  it('sparsityBand keeps its bands', () => {
    expect([35.9, 36, 54.9, 55, 99.9, 100].map(sparsityBand)).toEqual([
      'weights.sparsity.density_under_36',
      'weights.sparsity.density_36_to_55',
      'weights.sparsity.density_36_to_55',
      'weights.sparsity.density_55_to_100',
      'weights.sparsity.density_55_to_100',
      null,
    ]);
  });

  it('smallSchoolTier keeps its tiers', () => {
    expect([99.9, 100, 249.9, 250].map(smallSchoolTier)).toEqual([
      'weights.small_school.enrollment_under_100',
      'weights.small_school.enrollment_100_to_250',
      'weights.small_school.enrollment_100_to_250',
      null,
    ]);
  });

  it('exports the sparsity cutoffs', () => {
    expect(SPARSITY_DENSITY_CUTOFFS).toEqual([36, 55, 100]);
  });

  it('exports the small-school cutoffs', () => {
    expect(SMALL_SCHOOL_ENROLLMENT_CUTOFFS).toEqual([100, 250]);
  });
});
