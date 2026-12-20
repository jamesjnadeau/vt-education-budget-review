#!/usr/bin/env node
/**
 * Imports AOE's "Schools Sparsity and Population Density 2025" workbook
 * (intake/sbe/2025-10-10-schools-sparsity-pop-density/) and the Census 2023
 * Gazetteer's water area (intake/census/fy2023/) into
 * warehouse/aoe-sparsity/sbe-2025.yaml.
 *
 *   npm run sparsity:import              write the record
 *   npm run sparsity:import -- --check   build it and compare with the file; write nothing
 *
 * Both artifacts are checked against the sha256 in their provenance first.
 * `--check` fails when the file on disk differs from what the import would
 * write (a hand edit, or an import not re-run after a code change).
 */

import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';

import { importSparsity, renderSparsityRecord, SPARSITY_RECORD_PATH } from '../aoe/sparsity/record.ts';
import { rel } from '../paths.ts';

async function main(): Promise<number> {
  const check = process.argv.slice(2).includes('--check');
  const record = await importSparsity();
  const text = renderSparsityRecord(record);
  const villages = record.towns.filter((t) => t.part_of).length;
  console.log(
    `${record.towns.length} town entries (${villages} villages carrying their town), ` +
      `${record.not_matched.length} municipality not matched to a registry town` +
      (record.not_matched.length ? ` (${record.not_matched.map((m) => m.municipality).join(', ')})` : '') +
      `; July 1 estimates ${record.population_years.join(', ')}; Census Vintage ${record.census_vintage}.`,
  );

  if (check) {
    const current = existsSync(SPARSITY_RECORD_PATH) ? readFileSync(SPARSITY_RECORD_PATH, 'utf8') : null;
    if (current !== text) {
      console.error(
        `\n${rel(SPARSITY_RECORD_PATH)} ${current === null ? 'is missing' : 'differs from what the import writes'}. ` +
          `Re-run npm run sparsity:import; never hand-edit the record.`,
      );
      return 1;
    }
    console.log(`\n${rel(SPARSITY_RECORD_PATH)} matches the import. checked.`);
    return 0;
  }

  mkdirSync(dirname(SPARSITY_RECORD_PATH), { recursive: true });
  writeFileSync(SPARSITY_RECORD_PATH, text, 'utf8');
  console.log(`\n  wrote ${rel(SPARSITY_RECORD_PATH)}\nimported.`);
  return 0;
}

main().then(
  (code) => process.exit(code),
  (error) => {
    console.error(`\n${error instanceof Error ? error.message : String(error)}`);
    process.exit(1);
  },
);
