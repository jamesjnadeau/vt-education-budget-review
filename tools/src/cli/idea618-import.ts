#!/usr/bin/env node
/**
 * Imports the Vermont rows of the IDEA Section 618 Part B child count files
 * (federal special education counts by disability type) into the warehouse,
 * one record per school year.
 *
 *   npm run idea618:import              write warehouse/ed-idea-618/fyNNNN.yaml
 *   npm run idea618:import -- --check   write nothing; fail if a file on disk is not
 *                                       byte for byte what the import would write
 *
 * The CSVs under intake/federal-gap-data/ are Vermont-only cuts of national
 * files; their provenance records the national file too. Each is hash-checked
 * against provenance first. The state file exists for 2024-25 only.
 */

import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

import { provenanceEntry, verifyArtifactHash } from '../aoe/staff-fte/files.ts';
import { renderRecord } from '../idea618/files.ts';
import { parseLeaFile, parseStateFile } from '../idea618/parse.ts';
import { buildYear } from '../idea618/record.ts';
import { PATHS, rel } from '../paths.ts';
import { readRegistry } from '../registry/store.ts';

const LEA_DIR = join(PATHS.intake, 'federal-gap-data', 'idea-618-lea');
const STATE_DIR = join(PATHS.intake, 'federal-gap-data', 'idea-618-state');
const WAREHOUSE = join(PATHS.warehouse, 'ed-idea-618');

const YEARS = ['2023-24', '2024-25'] as const;

function leaFile(year: string): string {
  return join(LEA_DIR, `bchildcountdisabilitycategorylea${year}_VT.csv`);
}
function stateFile(year: string): string {
  return join(STATE_DIR, `bchildcountandedenvironment${year}_VT.csv`);
}

async function main(): Promise<number> {
  const check = process.argv.slice(2).includes('--check');
  const registry = readRegistry();
  let stale = 0;
  for (const year of YEARS) {
    const lf = leaFile(year);
    verifyArtifactHash(lf);
    const sf = existsSync(stateFile(year)) ? stateFile(year) : null;
    if (sf) verifyArtifactHash(sf);
    const extracted_by = provenanceEntry(lf)?.retrieved_by;
    if (!extracted_by) throw new Error(`${rel(lf)} has no provenance entry naming who retrieved it.`);

    const lea = parseLeaFile(readFileSync(lf, 'utf8'));
    const state = sf ? parseStateFile(readFileSync(sf, 'utf8')) : null;
    const record = buildYear(lea, state, {
      lea_source: rel(lf),
      state_source: sf ? rel(sf) : null,
      registry,
      extracted_by,
    });
    const path = join(WAREHOUSE, `fy${record.fiscal_year}.yaml`);
    const text = renderRecord(record);
    console.log(
      `  FY${record.fiscal_year}  ${record.leas.length} agencies (${record.unresolved_leas.length} unresolved), ` +
        `statewide ${record.statewide ? record.statewide.school_age_total : 'not in the file'}, ` +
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
