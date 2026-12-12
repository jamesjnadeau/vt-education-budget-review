import { describe, expect, it } from 'vitest';
import { liveModeOptions, modeAfterLoad, modeValue, parseMode } from './adjusted-mode.ts';

describe('parseMode', () => {
  it('reads a plain year, an adjusted year and the example', () => {
    expect(parseMode('2026')).toEqual({ kind: 'live', year: 2026, adjusted: false });
    expect(parseMode('2026-adjusted')).toEqual({ kind: 'live', year: 2026, adjusted: true });
    expect(parseMode('example')).toEqual({ kind: 'example' });
  });
  it('never makes an adjusted mode for a year without the counts', () => {
    expect(parseMode('2025-adjusted')).toEqual({ kind: 'live', year: 2025, adjusted: false });
    expect(parseMode('2027-adjusted')).toEqual({ kind: 'live', year: 2027, adjusted: false });
  });
  it('treats junk and blanks as the example, never as year NaN', () => {
    expect(parseMode('nonsense')).toEqual({ kind: 'example' });
    expect(parseMode('')).toEqual({ kind: 'example' });
    expect(parseMode(undefined)).toEqual({ kind: 'example' });
  });
  it('round-trips through modeValue', () => {
    for (const v of ['2026', '2026-adjusted', '2025', 'example']) expect(modeValue(parseMode(v))).toBe(v);
  });
});

describe('liveModeOptions', () => {
  it('puts FY2026 (adjusted) right under FY2026 and nowhere else', () => {
    const opts = liveModeOptions([
      { fiscal_year: 2027, label: 'Live: FY2027' },
      { fiscal_year: 2026, label: 'Live: FY2026' },
      { fiscal_year: 2025, label: 'Live: FY2025' },
    ]);
    expect(opts.map((o) => o.value)).toEqual(['2027', '2026', '2026-adjusted', '2025']);
    expect(opts[2]!.text).toMatch(/^Live: FY2026 adjusted \(/);
  });
});

describe('modeAfterLoad', () => {
  it('keeps the adjusted mode when the loaded year is the same year', () => {
    expect(modeAfterLoad('2026', '2026-adjusted')).toBe('2026-adjusted');
  });
  it('moves to the loaded year otherwise', () => {
    expect(modeAfterLoad('2025', '2026-adjusted')).toBe('2025');
    expect(modeAfterLoad('2026', '2027')).toBe('2026');
    expect(modeAfterLoad('2026', 'example')).toBe('2026');
  });
});
