#!/usr/bin/env node
/**
 * Projects each town's students through FY2034.
 *
 *   npm run project:towns
 *
 * Reads only files already in the repository, so the same files give the same
 * answer. Rerun it when one of them changes: AOE certifies the FY2028 counts,
 * or a new year of births is imported. It first tests the method on past years,
 * and writes nothing if the method no longer passes.
 *
 * How it works, and how far off it has been: docs/town-projections/README.md.
 */

import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

import { stringify as stringifyYaml } from 'yaml';

import { PATHS, rel } from '../paths.ts';
import { INPUT_FILES, loadProjectionInputs } from '../projection/inputs.ts';
import { ALGORITHM, ALGORITHM_VERSION, BIRTH_CASES, buildTownProjections } from '../projection/output.ts';

const OUTPUT_DIR = join(PATHS.derived, 'town-projections');
const OUTPUT_FILE = 'vt-town-projections.yaml';

const sha256 = (b: Buffer | string): string => createHash('sha256').update(b).digest('hex');

function main(): number {
  const result = buildTownProjections(loadProjectionInputs());
  if (!result.gate.pass) {
    console.error('The method does not pass its test on past years, so nothing was written:');
    for (const f of result.gate.failures) console.error(`  ${f}`);
    return 1;
  }

  const body = stringifyYaml(result);
  mkdirSync(OUTPUT_DIR, { recursive: true });
  writeFileSync(join(OUTPUT_DIR, OUTPUT_FILE), body, 'utf8');
  writeFileSync(
    join(OUTPUT_DIR, 'provenance.yaml'),
    stringifyYaml({
      schema_version: '1.0',
      kind: 'derived',
      entity: 'source/vt-budget-pipeline',
      derivation: {
        algorithm: ALGORITHM,
        algorithm_version: ALGORITHM_VERSION,
        engine: 'tools/src/projection',
        inputs: Object.values(INPUT_FILES).map((file) => ({ ref: rel(file), pinned_by: 'sha256', pin: sha256(readFileSync(file)) })),
        parameters: { method: result.method, birth_cases: BIRTH_CASES },
        run_id: `${new Date().toISOString()}/${sha256(body).slice(0, 6)}`,
        run_by: 'npm run project:towns',
        output_file: OUTPUT_FILE,
        output_sha256: sha256(body),
        note: 'Our estimate, not the State\u2019s. The method, its limits and its record on past years are in docs/town-projections/README.md.',
      },
    }),
    'utf8',
  );

  console.log(`Wrote ${rel(join(OUTPUT_DIR, OUTPUT_FILE))}: ${result.units.length} units, method ${result.method}`);
  for (const year of result.years) {
    const n = result.units.reduce((sum, u) => sum + u.fy2026 * (u.growth[year]?.mid ?? 0), 0);
    console.log(`  FY${year}: about ${Math.round(n)} students`);
  }
  for (const x of result.not_projected) console.log(`  not projected: ${x.town}. ${x.reason}`);
  return 0;
}

process.exit(main());
