import { describe, expect, it } from 'vitest';

import { pickEarlierYear } from './earlier-year.ts';

const all = Array.from({ length: 23 }, (_, i) => 2004 + i); // 2004..2026

describe('pickEarlierYear', () => {
  it('fall count: fall 2019 is file year 2020', () =>
    expect(pickEarlierYear(all, 'fall', 2026)).toEqual({ file_year: 2020, basis: 'anchor' }));
  it('full-year measure: 2018-19 is file year 2019', () =>
    expect(pickEarlierYear(all, 'full_year', 2026)).toEqual({ file_year: 2019, basis: 'anchor' }));
  it('anchor missing: nearest earlier year within three years', () =>
    expect(pickEarlierYear([2016, 2018, 2021, 2023, 2026], 'fall', 2026)).toEqual({ file_year: 2018, basis: 'earlier' }));
  it('nothing within three years before: nearest year from 2021-22 on', () =>
    expect(pickEarlierYear([2015, 2021, 2023, 2024, 2026], 'fall', 2026)).toEqual({ file_year: 2023, basis: 'after_pandemic' }));
  it('2020-21 only as the last resort', () =>
    expect(pickEarlierYear([2021, 2026], 'fall', 2026)).toEqual({ file_year: 2021, basis: 'pandemic_year' }));
  it('full-year: 2019-20 is pandemic-affected, used only before 2020-21', () =>
    expect(pickEarlierYear([2020, 2021, 2026], 'full_year', 2026)).toEqual({ file_year: 2020, basis: 'pandemic_year' }));
  it('never returns the latest year, and null when there is no other year', () => {
    expect(pickEarlierYear([2022, 2026], 'fall', 2026)).toEqual({ file_year: 2022, basis: 'after_pandemic' });
    expect(pickEarlierYear([2026], 'fall', 2026)).toBeNull();
  });
});
