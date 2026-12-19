#!/usr/bin/env node
/**
 * How many districts the combiner can pool today.
 *
 *   npm run combiner:coverage                      print the coverage as JSON
 *   npm run combiner:coverage -- --csv <path>      also write one row per blocked district
 *
 * Reads site/src/generated/combiner.json, so run `npm run build:data` first.
 */

import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

import { blockedCsv, combinerCoverage } from '../combiner-coverage.ts';
import type { CombinerData } from '../combiner-data.ts';
import { REPO_ROOT } from '../paths.ts';

const file = join(REPO_ROOT, 'site', 'src', 'generated', 'combiner.json');
if (!existsSync(file)) {
  console.error(`${file} is missing: run npm run build:data first`);
  process.exit(1);
}
const data = JSON.parse(readFileSync(file, 'utf8')) as CombinerData;
console.log(JSON.stringify(combinerCoverage(data), null, 2));

const at = process.argv.indexOf('--csv');
if (at !== -1) {
  const out = process.argv[at + 1];
  if (!out) {
    console.error('--csv needs a file path');
    process.exit(1);
  }
  writeFileSync(out, blockedCsv(data));
  console.error(`wrote ${out}`);
}
