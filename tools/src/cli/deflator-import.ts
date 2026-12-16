#!/usr/bin/env node
/**
 * Imports the BEA state and local price series filed under
 * intake/bea-deflator/ into one warehouse record.
 *
 *   npm run deflator:import              write the record
 *   npm run deflator:import -- --check   parse and report, write nothing
 *
 * The workbook is checked against the sha256 in its provenance first.
 */

import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';

import { stringify as stringifyYaml } from 'yaml';

import { readAllSheetRows } from '../aoe/adm/xlsx.ts';
import { parseDeflatorSheet, parseReleased, SHEET_NAME } from '../bea/parse.ts';
import { buildDeflatorRecord, deflatorPath, verifyArtifactHash } from '../bea/record.ts';
import { PATHS, rel } from '../paths.ts';

const WORKBOOK = join(PATHS.intake, 'bea-deflator', 'fy2027', 'Section1All_xls.xlsx');

const HEADER =
  'BEA state and local price deflator: NIPA Table 1.1.9, line 26 ("State and local", A829RD),\n' +
  'index 2017=100, one value per calendar quarter.';

async function main(): Promise<number> {
  const check = process.argv.slice(2).includes('--check');
  console.log(`\n${rel(WORKBOOK)}`);
  const entry = verifyArtifactHash(WORKBOOK, rel(WORKBOOK));

  const sheet = (await readAllSheetRows(WORKBOOK)).find((s) => s.name === SHEET_NAME);
  if (!sheet) throw new Error(`${rel(WORKBOOK)} has no sheet named ${SHEET_NAME}.`);

  const parsed = parseDeflatorSheet(sheet.rows);
  const record = buildDeflatorRecord(parsed, {
    source: rel(WORKBOOK),
    released: parseReleased(sheet.rows),
    extracted_by: entry.retrieved_by as string,
    extracted_date: new Date().toISOString().slice(0, 10),
  });

  const keys = Object.keys(record.quarters);
  console.log(`  ${keys.length} quarters, ${keys[0]} to ${keys[keys.length - 1]}, published ${record.released}`);

  if (!check) {
    const path = deflatorPath();
    mkdirSync(dirname(path), { recursive: true });
    writeFileSync(
      path,
      `# ${HEADER.split('\n').join('\n# ')}\n#\n` +
        `# Transcribed from ${record.source}\n` +
        `# by npm run deflator:import. Do not hand-edit: re-run the import instead, so the\n` +
        `# record always matches the hashed artifact.\n` +
        `${stringifyYaml(record, { lineWidth: 88, aliasDuplicateObjects: false })}`,
      'utf8',
    );
    console.log(`  wrote ${rel(path)}`);
  }
  console.log(`\n${check ? 'checked' : 'imported'}.`);
  return 0;
}

main().then(
  (code) => process.exit(code),
  (error) => {
    console.error(`\n${error instanceof Error ? error.message : String(error)}`);
    process.exit(1);
  },
);
