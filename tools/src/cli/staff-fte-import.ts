#!/usr/bin/env node
/**
 * Imports AOE's public Teacher and Staff FTE Report: FTE, salary and benefits
 * by school (or central office), job function and staff category, one school
 * year per warehouse record.
 *
 *   npm run staff-fte:import              write one warehouse record per school year
 *   npm run staff-fte:import -- --check   write nothing; fail if a file on disk is not
 *                                         byte for byte what the import would write
 *
 * The workbook is fetched by a person with `npm run vt:fetch` and filed under
 * intake/aoe-staff-fte/ with its provenance. Everything after that is
 * deterministic: the record carries no run date.
 */

import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

import { parseWorkbook } from '../aoe/staff-fte/parse.ts';
import { buildYear, splitYears } from '../aoe/staff-fte/record.ts';
import { provenanceEntry, renderRecord, verifyArtifactHash } from '../aoe/staff-fte/files.ts';
import { walkFiles } from '../fs-walk.ts';
import { PATHS, rel } from '../paths.ts';
import { readRegistry } from '../registry/store.ts';

const INTAKE = join(PATHS.intake, 'aoe-staff-fte');
const WAREHOUSE = join(PATHS.warehouse, 'aoe-staff-fte');

async function main(): Promise<number> {
  const check = process.argv.slice(2).includes('--check');
  const files = walkFiles(INTAKE, (n) => /\.xlsx$/i.test(n));
  if (files.length !== 1) {
    console.error(
      `Expected exactly one workbook under ${rel(INTAKE)}, found ${files.length}. ` +
        `A later release should supersede the first in provenance before it is imported.`,
    );
    return 1;
  }
  const file = files[0] as string;
  console.log(`\n${rel(file)}`);
  verifyArtifactHash(file);
  const extracted_by = provenanceEntry(file)?.retrieved_by;
  if (!extracted_by) throw new Error(`${rel(file)} has no provenance entry naming who retrieved it.`);

  const lines = await parseWorkbook(file);
  const registry = readRegistry();
  let stale = 0;
  for (const [year, yearLines] of [...splitYears(lines)].sort((a, b) => a[0] - b[0])) {
    const record = buildYear(yearLines, { source: rel(file), registry, extracted_by });
    const path = join(WAREHOUSE, `fy${year}.yaml`);
    const text = renderRecord(record);
    console.log(
      `  FY${year}  ${record.statewide.lines} lines, ${record.statewide.orgs} orgs ` +
        `(${record.unresolved_orgs.length} unresolved), ${record.statewide.staff_fte} staff FTE, ` +
        `${record.discrepancies.length} discrepancy(ies)`,
    );
    if (check) {
      if (!existsSync(path) || readFileSync(path, 'utf8') !== text) {
        console.error(`  ${rel(path)} is missing or differs from what the import writes`);
        stale++;
      }
      continue;
    }
    mkdirSync(WAREHOUSE, { recursive: true });
    writeFileSync(path, text, 'utf8');
    console.log(`  wrote ${rel(path)}`);
  }
  if (stale > 0) return 1;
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
