import { describe, expect, it } from 'vitest';

import { SIZE_CLASSES, gate, percentile80, prekTest, rangeTable, runBacktest, type Window } from './backtest.ts';
import { loadProjectionInputs } from './inputs.ts';
import { SHIPPED_METHOD } from './method.ts';

const inputs = loadProjectionInputs();
const windows = runBacktest(inputs);
const pct = (n: number): number => Number(n.toFixed(2));
const row = (w: Window): number[] => [w.from, w.to, w.units, pct(w.median.none), pct(w.median.share), pct(w.median.aged), pct(w.median.average)];

describe('runBacktest', () => {
  it('gives the six school-year tests of the approved gate', () => {
    expect(windows.filter((w) => w.basis === 'school').map(row)).toEqual([
      // from, to, units, no change, share, aged, average
      [2021, 2023, 247, 6.04, 5.11, 4.62, 5.07],
      [2023, 2026, 167, 6.22, 3.83, 4.01, 3.93],
      [2019, 2023, 248, 7.0, 6.46, 6.26, 6.19],
      [2021, 2026, 167, 9.03, 5.89, 5.7, 5.38],
      [2020, 2026, 167, 9.58, 6.63, 5.67, 5.89],
      [2019, 2026, 167, 10.89, 7.4, 7.08, 5.66],
    ]);
  });

  it('gives the 19 two-year-average tests, up to six years ahead', () => {
    const fiscal = windows.filter((w) => w.basis === 'fiscal');
    expect(fiscal).toHaveLength(19);
    const six = fiscal.find((w) => w.from === 2021 && w.to === 2027) as Window;
    expect([six.units, six.median.none, six.median.share, six.median.aged, six.median.average].map((n) => Number(n.toFixed(1)))).toEqual([157, 9.2, 5.8, 5.9, 5.1]);
    // A start that would average one older two-group year with one four-group year is not used.
    expect(fiscal.some((w) => w.from === 2025)).toBe(false);
  });

  it('has the average beat the share in every two-year test of four years or more', () => {
    const long = windows.filter((w) => w.basis === 'fiscal' && w.to - w.from >= 4);
    expect(long).toHaveLength(6);
    for (const w of long) expect(w.median.average, `${w.from} to ${w.to}`).toBeLessThan(w.median.share);
  });

  it('puts the statewide total within 2% in every test, where no change is up to 9% high', () => {
    for (const w of windows) expect(Math.abs(w.total.average), `${w.from} to ${w.to}`).toBeLessThan(2);
    expect(Math.max(...windows.map((w) => w.total.none))).toBeGreaterThan(8);
  });
});

const PREK_OK = { units: 157, none: 16, heldShare: 14 };

describe('gate', () => {
  it('fails when the prekindergarten method does no better than no change', () => {
    expect(gate([], 'average', { units: 157, none: 16, heldShare: 16 })).toEqual({
      pass: false,
      failures: ['prekindergarten, SY2024 to SY2026: 16.00 is not below no change 16.00'],
    });
  });

  it('passes the method that ships', () => {
    expect(gate(windows, SHIPPED_METHOD, prekTest(inputs))).toEqual({ pass: true, failures: [] });
  });

  it('fails an average that does worse than the share in a test of four years, and lets a shorter one go', () => {
    const w = (to: number): Window => ({ ...(windows[0] as Window), from: 2020, to, median: { none: 9, share: 5.67, aged: 6, average: 5.89 } });
    expect(gate([w(2026)], 'average', PREK_OK)).toEqual({ pass: false, failures: ['SY2020 to SY2026: average 5.89 is above share 5.67'] });
    expect(gate([w(2023)], 'average', PREK_OK).pass).toBe(true);
  });

  it('fails a method that does no better than assuming no change', () => {
    const w: Window = { ...(windows[0] as Window), median: { none: 3, share: 3, aged: 3, average: 2 } };
    expect(gate([w], 'share', PREK_OK).failures).toEqual(['SY2021 to SY2023: share 3.00 is not below no change 3.00']);
  });
});

describe('prekTest', () => {
  it('beats no change when each town keeps its prekindergarten share', () => {
    const t = prekTest(inputs);
    expect([t.units, pct(t.none), pct(t.heldShare)]).toEqual([157, 16.15, 14.3]);
  });
});

describe('rangeTable', () => {
  const one = (t: number[][]): number[][] => t.map((r) => r.map((n) => Number((100 * n).toFixed(1))));

  it('gives the reference ranges, with thin cells filled from the steadier ones', () => {
    expect(one(rangeTable(inputs, 'average'))).toEqual([
      [8.7, 13.6, 19.7, 25.6, 31.5, 31.5],
      [4.8, 8.3, 10.4, 12.2, 14.2, 14.9],
      [2.7, 4.6, 5.5, 6.4, 7.1, 7.2],
      [1.9, 3.0, 3.8, 4.7, 4.9, 5.3],
    ]);
    expect(one(rangeTable(inputs, 'share'))).toEqual([
      [9.1, 14.3, 19.7, 24.6, 27.3, 29.2],
      [5.0, 9.1, 11.1, 13.9, 15.1, 16.5],
      [2.7, 4.7, 5.9, 7.1, 7.8, 8.4],
      [1.9, 3.1, 4.0, 4.7, 5.7, 6.0],
    ]);
  });

  it('never gets narrower further out, or wider for a bigger place', () => {
    const t = rangeTable(inputs, SHIPPED_METHOD);
    expect(t).toHaveLength(SIZE_CLASSES.length);
    for (const r of t) for (let h = 1; h < r.length; h++) expect(r[h]).toBeGreaterThanOrEqual(r[h - 1] as number);
    for (let c = 1; c < t.length; c++) t[c]?.forEach((n, h) => expect(n).toBeLessThanOrEqual(t[c - 1]?.[h] as number));
  });
});

describe('percentile80', () => {
  it('is the value four fifths of the way up', () => expect(percentile80([5, 1, 4, 2, 3])).toBe(5));
});
