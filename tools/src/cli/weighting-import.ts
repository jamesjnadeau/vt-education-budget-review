#!/usr/bin/env node
/**
 * Imports the AOE weighting workbooks filed under intake/aoe-weighting/
 * (FY25, FY26, FY27 and the preliminary FY28 LTWADM calculator) into one
 * warehouse record per fiscal year.
 *
 *   npm run weighting:import                     write every record
 *   npm run weighting:import -- --only 2028      write one year's record
 *   npm run weighting:import -- --check          parse and report, write nothing
 *
 * Each workbook is checked against the sha256 in its provenance first. AOE
 * re-posts the FY28 calculator under a new dated name; each version is kept,
 * and the import reads the one no other artifact supersedes.
 */

import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { basename, dirname, join } from 'node:path';

import { parse as parseYaml, stringify as stringifyYaml } from 'yaml';

import { readAllSheetRows } from '../aoe/adm/xlsx.ts';
import { parseFy25, parseFy26, parseFy27, parseFy28 } from '../aoe/weighting/parse.ts';
import {
  buildFy25,
  buildFy26,
  buildFy27,
  buildFy28,
  edspendIdMap,
  weightingPath,
  type BuildOptions,
} from '../aoe/weighting/record.ts';
import { PATHS, rel } from '../paths.ts';
import { currentWorkbook } from '../tax-rates/workbook.ts';

const INTAKE = join(PATHS.intake, 'aoe-weighting');

const WORKBOOKS = {
  2025: join(INTAKE, 'fy2025', 'F.17.-F.18.-District-Level-Data.xlsx'),
  2026: join(INTAKE, 'fy2026', 'FY26 Weighting FINAL summary.xlsx'),
  2027: join(INTAKE, 'fy2027', 'FY27 LTWADM.xlsx'),
  2028: currentWorkbook(join(INTAKE, 'fy2028')),
} as const;

type Year = keyof typeof WORKBOOKS;

interface ProvenanceArtifact {
  readonly file?: string;
  readonly retrieved_by?: string;
  readonly sha256?: string;
}

function provenanceEntry(file: string): ProvenanceArtifact {
  const provenance = join(dirname(file), 'provenance.yaml');
  const data = existsSync(provenance)
    ? (parseYaml(readFileSync(provenance, 'utf8')) as { artifacts?: ProvenanceArtifact[] })
    : {};
  const entry = data.artifacts?.find((a) => a.file === basename(file));
  if (!entry?.sha256 || !entry.retrieved_by) {
    throw new Error(`${rel(file)} has no provenance entry with a sha256 and retrieved_by. Record the artifact first.`);
  }
  return entry;
}

function verifyHash(file: string): ProvenanceArtifact {
  const entry = provenanceEntry(file);
  const actual = createHash('sha256').update(readFileSync(file)).digest('hex');
  if (entry.sha256 !== actual) {
    throw new Error(
      `${rel(file)} does not match the sha256 in its provenance. A raw artifact is never ` +
        `edited, so a mismatch means the file changed after it was recorded.`,
    );
  }
  return entry;
}

/** The FY27 sheet's own statewide total: row 1, "Totals:" in column E, LTWADM in column K. */
async function fy27SheetTotal(file: string): Promise<number> {
  const sheet = (await readAllSheetRows(file)).find((s) => s.name === 'FY27 LTWADM');
  const row = sheet?.rows[0];
  if (!row || row[4] !== 'Totals:' || typeof row[10] !== 'number') {
    throw new Error(`${rel(file)}: the "Totals:" cell moved from row 1, columns E and K`);
  }
  return row[10];
}

function write(path: string, header: string, data: unknown): void {
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, `${header}\n${stringifyYaml(data, { lineWidth: 88, aliasDuplicateObjects: false })}`, 'utf8');
  console.log(`  wrote ${rel(path)}`);
}

const HEADERS: Record<number, string> = {
  2025:
    'AOE FY2025 district weighting inputs: long-term ADM, poverty and English learner counts,\n' +
    'and education spending, from the Redistricting Task Force data response.',
  2026:
    'AOE FY2026 weighting by town within district: every published component of LTWADM,\n' +
    "AOE's district and town totals, as administered (counts_as_administered: single_year).",
  2027:
    'AOE FY2027 LTWADM by district (imported, not shown on the site). Suppressed figures\n' +
    'are kept as { suppressed: true }.',
  2028:
    "AOE's PRELIMINARY FY2028 LTWADM calculator (not certified; not shown on the site), by\n" +
    'town within district, with the two-year poverty and EL counts it averages. AOE re-posts\n' +
    'the calculator as fall data are verified; this record is the newest version on file.',
};

async function main(): Promise<number> {
  const args = process.argv.slice(2);
  const check = args.includes('--check');
  const onlyAt = args.indexOf('--only');
  const only = onlyAt >= 0 ? Number(args[onlyAt + 1]) : null;
  if (only !== null && !(only in WORKBOOKS)) throw new Error(`--only takes one of ${Object.keys(WORKBOOKS).join(', ')}`);
  const wanted = (fy: Year): boolean => only === null || only === fy;
  const ids = edspendIdMap();
  const today = new Date().toISOString().slice(0, 10);
  const opts = (fy: Year): BuildOptions => {
    const file = WORKBOOKS[fy];
    console.log(`\n${rel(file)}`);
    const entry = verifyHash(file);
    return { source: rel(file), ids, extracted_by: entry.retrieved_by as string, extracted_date: today };
  };

  const records = [
    ...(wanted(2025) ? [buildFy25(await parseFy25(WORKBOOKS[2025]), opts(2025))] : []),
    ...(wanted(2026) ? [buildFy26(await parseFy26(WORKBOOKS[2026]), opts(2026))] : []),
    ...(wanted(2027)
      ? [buildFy27(await parseFy27(WORKBOOKS[2027]), await fy27SheetTotal(WORKBOOKS[2027]), opts(2027))]
      : []),
    ...(wanted(2028) ? [buildFy28(await parseFy28(WORKBOOKS[2028]), opts(2028))] : []),
  ];

  for (const record of records) {
    console.log(`  FY${record.fiscal_year}: ${record.districts.length} district(s)`);
    if (check) continue;
    write(
      weightingPath(record.fiscal_year),
      `# ${HEADERS[record.fiscal_year]?.split('\n').join('\n# ')}\n#\n` +
        `# Transcribed from ${record.source}\n` +
        `# by npm run weighting:import. Do not hand-edit: re-run the import instead, so the\n` +
        `# record always matches the hashed artifact.`,
      record,
    );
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
