import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

import { currentWorkbook } from './workbook.ts';

function folder(files: string[], provenance: string | null): string {
  const dir = mkdtempSync(join(tmpdir(), 'tax-rates-'));
  mkdirSync(dir, { recursive: true });
  for (const f of files) writeFileSync(join(dir, f), 'x');
  if (provenance !== null) writeFileSync(join(dir, 'provenance.yaml'), provenance);
  return dir;
}

describe('currentWorkbook', () => {
  it('returns the only workbook in the folder', () => {
    const dir = folder(['FY27EdTaxRates_072926.xlsx'], null);
    expect(currentWorkbook(dir)).toBe(join(dir, 'FY27EdTaxRates_072926.xlsx'));
  });

  it('skips a workbook a later artifact supersedes (the earlier file stays in the repo)', () => {
    const dir = folder(
      ['FY27EdTaxRates_072926.xlsx', 'FY27EdTaxRates_120726.xlsx'],
      [
        'artifacts:',
        '  - file: FY27EdTaxRates_072926.xlsx',
        '    supersedes: null',
        '  - file: FY27EdTaxRates_120726.xlsx',
        '    supersedes: FY27EdTaxRates_072926.xlsx',
        '',
      ].join('\n'),
    );
    expect(currentWorkbook(dir)).toBe(join(dir, 'FY27EdTaxRates_120726.xlsx'));
  });

  it('refuses two workbooks when neither supersedes the other', () => {
    const dir = folder(['a.xlsx', 'b.xlsx'], 'artifacts:\n  - file: a.xlsx\n  - file: b.xlsx\n');
    expect(() => currentWorkbook(dir)).toThrow(/2 current workbooks; expected exactly one/);
  });

  it('refuses a folder with no workbook', () => {
    const dir = folder([], null);
    expect(() => currentWorkbook(dir)).toThrow(/0 current workbooks/);
  });
});
