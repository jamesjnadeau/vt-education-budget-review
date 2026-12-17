import { createHash } from 'node:crypto';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { parse as parseYaml } from 'yaml';
import { describe, expect, it } from 'vitest';

import { isFetched } from '../lfs.ts';
import { PATHS } from '../paths.ts';
import { validateAgainst } from '../validate/schemas.ts';
import { readAllSheetRows } from '../aoe/adm/xlsx.ts';
import { parseDeflatorSheet, parseReleased, SHEET_NAME } from './parse.ts';
import { buildDeflatorRecord, deflatorPath, loadDeflatorRecord, verifyArtifactHash } from './record.ts';

const FILE = join(PATHS.intake, 'bea-deflator', 'fy2027', 'Section1All_xls.xlsx');
const OPTS = {
  source: 'intake/bea-deflator/fy2027/Section1All_xls.xlsx',
  released: '2026-11-25',
  extracted_by: 'James Nadeau',
  extracted_date: '2026-12-16',
};
const PARSED = {
  quarters: { '2025Q3': 133.1, '2025Q4': 134.2 },
  seriesId: 'A829RD',
  lineLabel: 'State and local',
};

describe('buildDeflatorRecord', () => {
  it('carries the series, release, credit and quarters', () => {
    const record = buildDeflatorRecord(PARSED, OPTS);
    expect(record.schema_version).toBe('1.0');
    expect(record.series).toEqual({
      id: 'A829RD',
      table: 'NIPA Table 1.1.9, line 26',
      name: 'Implicit price deflator, state and local government consumption expenditures and gross investment',
      base: '2017=100',
    });
    expect(record.released).toBe('2026-11-25');
    expect(record.credit).toBe('Source: U.S. Bureau of Economic Analysis');
    expect(record.source).toBe(OPTS.source);
    expect(record.quarters).toEqual(PARSED.quarters);
  });

  it('builds a record the schema accepts', () => {
    expect(validateAgainst('bea-deflator', buildDeflatorRecord(PARSED, OPTS))).toEqual([]);
  });

  it('refuses a series that is not A829RD', () => {
    expect(() => buildDeflatorRecord({ ...PARSED, seriesId: 'A191RD' }, OPTS)).toThrow(/A829RD/);
  });
});

describe('the bea-deflator schema', () => {
  const good = () => buildDeflatorRecord(PARSED, OPTS) as unknown as Record<string, unknown>;

  it('fails a record with a bad quarter key', () => {
    const bad = { ...good(), quarters: { '2025Q5': 133.1 } };
    const errors = validateAgainst('bea-deflator', bad);
    expect(errors.length).toBeGreaterThan(0);
    expect(errors.map((e) => e.path + e.message).join(' ')).toMatch(/quarters/);
  });

  it('fails a quarter that is not a number above 0', () => {
    expect(validateAgainst('bea-deflator', { ...good(), quarters: { '2025Q3': 0 } }).length).toBeGreaterThan(0);
    expect(validateAgainst('bea-deflator', { ...good(), quarters: { '2025Q3': '133' } }).length).toBeGreaterThan(0);
  });

  it('fails a record with no quarters at all', () => {
    expect(validateAgainst('bea-deflator', { ...good(), quarters: {} }).length).toBeGreaterThan(0);
  });

  for (const key of ['schema_version', 'source', 'series', 'released', 'credit', 'quarters']) {
    it(`requires ${key}`, () => {
      const bad = good();
      delete bad[key];
      expect(validateAgainst('bea-deflator', bad).length).toBeGreaterThan(0);
    });
  }

  it('fails a release date that is not a date', () => {
    expect(validateAgainst('bea-deflator', { ...good(), released: 'November 25, 2026' }).length).toBeGreaterThan(0);
  });
});

describe('the committed warehouse record', () => {
  it('validates against the schema', () => {
    const data = parseYaml(readFileSync(deflatorPath(), 'utf8'));
    expect(validateAgainst('bea-deflator', data)).toEqual([]);
  });

  it('loads with the pinned release and 319 quarters', () => {
    const record = loadDeflatorRecord();
    expect(record.released).toBe('2026-11-25');
    expect(Object.keys(record.quarters)).toHaveLength(319);
    expect(record.quarters['2026Q3']).toBe(142.997);
    expect(record.series.id).toBe('A829RD');
  });

  it.skipIf(!isFetched(FILE))('matches a fresh read of the hashed workbook', async () => {
    const sheet = (await readAllSheetRows(FILE)).find((s) => s.name === SHEET_NAME);
    expect(sheet).toBeDefined();
    const fresh = buildDeflatorRecord(parseDeflatorSheet(sheet!.rows), {
      ...OPTS,
      released: parseReleased(sheet!.rows),
    });
    expect(loadDeflatorRecord().quarters).toEqual(fresh.quarters);
  });
});

describe('verifyArtifactHash (no network, temp files)', () => {
  function setup(sha: string | null, withEntry = true): string {
    const dir = mkdtempSync(join(tmpdir(), 'bea-prov-'));
    writeFileSync(join(dir, 'book.xlsx'), 'pretend workbook');
    const entry = sha && withEntry ? `artifacts:\n  - file: book.xlsx\n    sha256: "${sha}"\n    retrieved_by: Tester\n` : 'artifacts: []\n';
    writeFileSync(join(dir, 'provenance.yaml'), entry);
    return join(dir, 'book.xlsx');
  }
  const SHA = createHash('sha256').update('pretend workbook').digest('hex');

  it('returns the entry when the hash matches', () => {
    expect(verifyArtifactHash(setup(SHA)).retrieved_by).toBe('Tester');
  });

  it('refuses a file that changed after it was recorded', () => {
    expect(() => verifyArtifactHash(setup('0'.repeat(64)))).toThrow(/does not match the sha256/);
  });

  it('refuses a file with no provenance entry', () => {
    expect(() => verifyArtifactHash(setup(SHA, false))).toThrow(/no provenance entry/);
  });
});

describe('the real intake file', () => {
  it.skipIf(!isFetched(FILE))('matches the sha256 in its provenance', () => {
    expect(verifyArtifactHash(FILE).retrieved_by).toBe('Hermes agent (dev profile), on behalf of @jamesjnadeau');
  });
});
