import { createHash } from 'node:crypto';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';
import { parse as parseYaml } from 'yaml';

import { renderRecord, verifyArtifactHash } from './files.ts';
import type { StaffFteRecord } from './record.ts';

function folder(bytes: string, recordedHash: string | null): string {
  const dir = mkdtempSync(join(tmpdir(), 'staff-fte-'));
  writeFileSync(join(dir, 'book.xlsx'), bytes);
  const entry = recordedHash ? `\n    sha256: ${recordedHash}` : '';
  writeFileSync(join(dir, 'provenance.yaml'), `artifacts:\n  - file: book.xlsx${entry}\n`);
  return join(dir, 'book.xlsx');
}

describe('verifyArtifactHash', () => {
  const sha = (s: string) => createHash('sha256').update(s).digest('hex');

  it('accepts a file that matches its provenance', () => {
    expect(() => verifyArtifactHash(folder('abc', sha('abc')))).not.toThrow();
  });
  it('rejects a file that changed after it was recorded', () => {
    expect(() => verifyArtifactHash(folder('abd', sha('abc')))).toThrow(/does not match the sha256/);
  });
  it('rejects a file with no recorded hash', () => {
    expect(() => verifyArtifactHash(folder('abc', null))).toThrow(/no provenance entry with a sha256/);
  });
});

describe('renderRecord', () => {
  const record: StaffFteRecord = {
    schema_version: '1.0',
    source: 'intake/aoe-staff-fte/fy2026/book.xlsx',
    sheet: 'DATA1',
    fiscal_year: 2026,
    school_year_as_published: '2025-2026',
    statewide: { lines: 1, orgs: 1, total_fte: 1, staff_fte: 1, salary: 1, benefits: 1 },
    orgs: [
      {
        org_id: 'PS001',
        name: 'ALPHA',
        su_id: 'SU001',
        su_name: 'FIRST',
        entity: null,
        lines: [{ row: 2, subclass: 'Teacher', function: '0-', category_no: 102, category: 'K', total_fte: 1, staff_fte: 1, salary: 1, benefits: 1 }],
      },
    ],
    discrepancies: [{ kind: 'repeated_line', org_id: 'PS001', rows: [2, 3], note: 'x' }],
    unresolved_orgs: [{ org_id: 'PS001', name: 'ALPHA', note: 'y' }],
    extracted_by: 'Test',
  };

  it('writes one row per line and round-trips through YAML', () => {
    const text = renderRecord(record);
    expect(text.split('\n').filter((s) => s.includes('category_no'))).toHaveLength(1);
    expect(parseYaml(text)).toEqual(record);
  });
  it('is deterministic: no run date', () => {
    expect(renderRecord(record)).toBe(renderRecord(record));
    expect(renderRecord(record)).not.toMatch(/extracted_date/);
  });
});
