import { describe, expect, it } from 'vitest';

import { formatValue, type Unit } from '@vt-budget/model';

import { BOM, csvDocument, csvField, csvNumber, csvText } from './csv.ts';

const UNITS: Unit[] = ['usd', 'usd_per_pupil', 'rate_per_100', 'pupils', 'fte', 'ratio', 'multiplier', 'count', 'persons_per_square_mile', 'years'];
const VALUES = [0, 1.23456, 1234567.5, 12.345, 0.98765, 13497, -0.75];

describe('csvNumber', () => {
  it('csvNumber writes the digits formatValue shows, with no $ or commas', () => {
    for (const unit of UNITS) {
      for (const value of VALUES) {
        const shown = formatValue(value, unit).replace(/[$,]/g, '').replace(/^-(?=[0.]*$)/, '');
        expect(csvNumber(value, unit), `${value} ${unit}`).toBe(shown);
      }
    }
    expect(csvNumber(1.23456, 'rate_per_100')).toBe('1.2346');
    expect(csvNumber(1234567.5, 'usd')).toBe('1234568');
  });

  it('csvNumber writes 0.0000, not -0.0000', () => {
    expect(csvNumber(-0.00001, 'rate_per_100')).toBe('0.0000');
    expect(csvNumber(-0.4, 'usd')).toBe('0');
  });

  it('csvNumber leaves null and non-finite values empty', () => {
    expect(csvNumber(null, 'usd')).toBe('');
    expect(csvNumber(Number.NaN, 'usd')).toBe('');
    expect(csvNumber(Number.POSITIVE_INFINITY, 'rate_per_100')).toBe('');
  });
});

describe('csvText', () => {
  it('csvText puts an apostrophe before text a spreadsheet would run', () => {
    expect(csvText('=SUM(A1)')).toBe("'=SUM(A1)");
    expect(csvText('+$0.05 (goes up)')).toBe("'+$0.05 (goes up)");
    expect(csvText('-2')).toBe("'-2");
    expect(csvText('@x')).toBe("'@x");
    expect(csvText('\tx')).toBe("'\tx");
    expect(csvText('\rx')).toBe("'\rx");
    expect(csvText('Barre')).toBe('Barre');
    expect(csvText('−$0.05 (goes down)')).toBe('−$0.05 (goes down)');
  });
});

describe('csvDocument', () => {
  it('csvDocument starts with a byte order mark, quotes fields and ends with a newline', () => {
    expect(BOM).toBe('\uFEFF');
    expect(csvDocument(['a', 'b'], [['x,y', '1']])).toBe('\uFEFFa,b\n"x,y",1\n');
    expect(csvDocument(['a'], [])).toBe('\uFEFFa\n');
  });
});

describe('csvField', () => {
  it('quotes commas, quotes and line breaks, and leaves plain text alone', () => {
    expect(csvField('plain')).toBe('plain');
    expect(csvField('Wye, North')).toBe('"Wye, North"');
    expect(csvField('say "hi"')).toBe('"say ""hi"""');
    expect(csvField('a\nb')).toBe('"a\nb"');
    expect(csvField(null)).toBe('');
    expect(csvField('a\rb')).toBe('"a\rb"');
  });
});
