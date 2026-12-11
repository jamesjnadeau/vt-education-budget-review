#!/usr/bin/env node
/**
 * Reads one full state test-results file (2026 CSV, or a zip holding the 2023-24
 * spreadsheet), keeps the all-students English and math rows, and writes the small
 * extract and its entry in warehouse/aoe-assessment/sources.json.
 *
 *   npm run compare:assessment-extract -- --year 2024 --file <path> --url <source_url> --page <document_page>
 *
 * The full file is never committed. The 2024 sheet has 645,000 rows: reading it takes
 * about 22 seconds and 1.4 GB, and needs the larger stack the npm script sets.
 */

import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync, mkdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, join } from 'node:path';

import { readSheetRows } from '../aoe/adm/xlsx.ts';
import { EXTRACTOR_VERSION, extractRows, toCsvText, type AssessmentSource } from '../compare/assessment-extract.ts';
import { PATHS, rel } from '../paths.ts';
import { parseCsv } from '../small-sparse/enrollment.ts';

const sha256 = (buf: Buffer): string => createHash('sha256').update(buf).digest('hex');

function parseArgs(argv: string[]): { year: number; file: string; url: string; page: string } {
  const get = (flag: string): string => {
    const i = argv.indexOf(flag);
    const v = i >= 0 ? argv[i + 1] : undefined;
    if (!v) throw new Error(`missing ${flag} <value>`);
    return v;
  };
  const year = Number(get('--year'));
  if (!Number.isInteger(year)) throw new Error('--year must be a whole number');
  return { year, file: get('--file'), url: get('--url'), page: get('--page') };
}

async function main(): Promise<void> {
  const { year, file, url, page } = parseArgs(process.argv.slice(2));
  const dir = PATHS.assessmentDir;
  const sourcesPath = join(dir, 'sources.json');
  const existing: { schema_version: string; files: AssessmentSource[] } = existsSync(sourcesPath)
    ? JSON.parse(readFileSync(sourcesPath, 'utf8'))
    : { schema_version: '1.0', files: [] };

  const bytes = readFileSync(file);
  const downloadHash = sha256(bytes);
  const prior = existing.files.find((f) => f.file_year === year);
  if (prior && prior.download.sha256 !== downloadHash) {
    throw new Error(
      `sources.json already has ${year} with download hash ${prior.download.sha256}; this file is ${downloadHash}. Stopping.`,
    );
  }

  let rows: (string | number | null)[][];
  let inner: AssessmentSource['inner'] = null;
  if (/\.zip$/i.test(file)) {
    const tmp = mkdtempSync(join(tmpdir(), 'assessment-'));
    try {
      execFileSync('unzip', ['-q', file, '-d', tmp]);
      const innerPath = join(tmp, `Assessment ${year}`, `Math_ELA_General_Assessment_${year}.xlsx`);
      inner = { name: `Assessment ${year}/${basename(innerPath)}`, sha256: sha256(readFileSync(innerPath)) };
      rows = await readSheetRows(innerPath);
    } finally {
      // The zip stores its folder read-only, which would stop the clean-up.
      execFileSync('chmod', ['-R', 'u+w', tmp]);
      rmSync(tmp, { recursive: true, force: true });
    }
  } else {
    rows = parseCsv(bytes.toString('utf8'));
  }

  const out = extractRows(rows);
  const extractName = `${year}-all-students-ela-math.csv`;
  const extractText = toCsvText(out);
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, extractName), extractText);

  const entry: AssessmentSource = {
    file_year: year,
    source_url: url,
    document_page: page,
    // Kept from the first run so that re-running the same download changes nothing.
    retrieved_date: prior?.retrieved_date ?? new Date().toISOString().slice(0, 10),
    retrieved_by: 'npm run vt:fetch',
    download: { name: basename(file), bytes: bytes.length, sha256: downloadHash },
    inner,
    extract: { file: extractName, rows: out.length - 1, sha256: sha256(Buffer.from(extractText)) },
    extractor_version: EXTRACTOR_VERSION,
  };
  const files = [...existing.files.filter((f) => f.file_year !== year), entry].sort((a, b) => a.file_year - b.file_year);
  writeFileSync(sourcesPath, JSON.stringify({ schema_version: '1.0', files }, null, 2) + '\n');
  const schools = new Set(out.slice(1).map((r) => r[1]));
  console.log(`${year}: ${out.length - 1} rows, ${schools.size} schools -> ${rel(join(dir, extractName))}`);
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});
