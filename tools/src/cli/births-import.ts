#!/usr/bin/env node
/**
 * Imports resident births by town from the Vermont Department of Health's
 * annual vital statistics reports.
 *
 *   npm run births:import                    fetch each report, keep its town table, build the record
 *   npm run births:import -- --from-intake   rebuild from the held tables, no network and no pdftotext
 *
 * The reports are on healthvermont.gov, a State site outside vermont.gov, so
 * `vt:fetch` does not serve it and this importer fetches them itself, as the
 * Census importer does.
 *
 * The 16 PDFs are about 155 MB together, so they are not kept here. Each
 * year's intake folder holds the pages with the town table, as text, and its
 * provenance records the PDF's address, size and hash. A run needs `pdftotext`
 * (poppler) on the path.
 *
 * To add a year: add its line to REPORTS and run the import.
 */

import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { stringify as stringifyYaml } from 'yaml';

import { parseBirthReport, townTablePages, type BirthReport } from '../births/parse.ts';
import { buildBirthsRecord, type BirthsRecord } from '../births/record.ts';
import { PATHS, rel } from '../paths.ts';

const PAGE = 'https://www.healthvermont.gov/stats/vital-records/annual-vital-statistics-reports';
const FILES = 'https://www.healthvermont.gov/sites/default/files';

/** Every report from 2009 on. The 2005 to 2008 files are scans with no text in them. */
const REPORTS: Readonly<Record<number, string>> = {
  2009: `${FILES}/documents/pdf/HS_CHS_VR_Vital%20Statistics%20Bulletin%202009%20online.pdf`,
  2010: `${FILES}/documents/pdf/HS_CHS_VR_Vital%20Statistics%20Bulletin%202010%20online.pdf`,
  2011: `${FILES}/documents/pdf/HS_CHS_VR_Vital%20Statistics%20Bulletin%202011%20online.pdf`,
  2012: `${FILES}/documents/pdf/HS_CHS_VR_Vital%20Statistics%20Bulletin%202012%20online.pdf`,
  2013: `${FILES}/documents/pdf/HS_CHS_VR_Vital%20Statistics%20Bulletin%202013%20online.pdf`,
  2014: `${FILES}/documents/pdf/Vital%20Statistics%20Bulletin%202014.pdf`,
  2015: `${FILES}/documents/pdf/Vital%20Statistics%20Bulletin%202015.pdf`,
  2016: `${FILES}/documents/pdf/Vital%20Statistics%20Bulletin%202016.pdf`,
  2017: `${FILES}/documents/pdf/Vital%20Statistics%20Bulletin%202017.pdf`,
  2018: `${FILES}/documents/pdf/Vital%20Statistics%20Bulletin%202018.pdf`,
  2019: `${FILES}/2023-02/HSI-VR-2019VSB_final.pdf`,
  2020: `${FILES}/documents/pdf/Vital%20Statistics%20Bulletin%202020.pdf`,
  2021: `${FILES}/document/hsi-vital-records-2021-annual-report.pdf`,
  2022: `${FILES}/document/hsi-vital-records-2022-annual-report%20%282%29.pdf`,
  2023: `${FILES}/document/2023%20Annual%20Vital%20Statistics%20Report%20-%20Final.pdf`,
  2024: `${FILES}/document/vermont-vital-statistics-2024-annual-report_1.pdf`,
};

const INTAKE = join(PATHS.intake, 'health-vital-statistics');
const TABLE = 'town-table.txt';
const OUT = join(PATHS.warehouse, 'births', 'vt-town-births.yaml');
const USER_AGENT = 'Mozilla/5.0 (compatible; VT Budget bot)';

const sha256 = (b: Buffer | string): string => createHash('sha256').update(b).digest('hex');

/** `pdftotext -layout` keeps the columns lined up, which the parser reads. */
function pdfText(pdf: Buffer): string {
  const dir = mkdtempSync(join(tmpdir(), 'births-'));
  try {
    const file = join(dir, 'report.pdf');
    writeFileSync(file, pdf);
    return execFileSync('pdftotext', ['-layout', file, '-'], {
      encoding: 'utf8',
      maxBuffer: 64 * 1024 * 1024,
      stdio: ['ignore', 'pipe', 'ignore'],
    });
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

async function fetchYear(year: number, url: string, today: string): Promise<string> {
  const response = await fetch(url, { headers: { 'user-agent': USER_AGENT } });
  if (!response.ok) throw new Error(`${url} returned HTTP ${response.status}.`);
  const pdf = Buffer.from(await response.arrayBuffer());
  const cut = townTablePages(pdfText(pdf));

  const dir = join(INTAKE, String(year));
  const file = join(dir, TABLE);
  if (existsSync(file) && readFileSync(file, 'utf8') !== cut.text) {
    throw new Error(
      `${rel(file)} is already held and the ${year} report now reads differently. Raw text is never ` +
        `overwritten: find out what changed, then land the new version beside the old one.`,
    );
  }
  mkdirSync(dir, { recursive: true });
  writeFileSync(file, cut.text, 'utf8');

  const name = decodeURIComponent(url.slice(url.lastIndexOf('/') + 1));
  const common = {
    source_url: url,
    retrieved_date: today,
    retrieval_method: 'http-fetch',
    retrieved_by: 'npm run births:import',
    document_type: 'annual_report',
    publisher: 'Vermont Department of Health',
    title: `Vermont vital statistics annual report, ${year}`,
    document_page: PAGE,
  };
  writeFileSync(
    join(dir, 'provenance.yaml'),
    stringifyYaml({
      schema_version: '1.0',
      kind: 'sourced',
      entity: 'source/vt-department-of-health',
      fiscal_year: year,
      artifacts: [
        {
          file: TABLE,
          ...common,
          sha256: sha256(cut.text),
          bytes: Buffer.byteLength(cut.text),
          media_type: 'text/plain',
          note:
            `Pages ${cut.firstPage} to ${cut.lastPage} of the PDF below, as \`pdftotext -layout\` text: the table of ` +
            `births, deaths, marriages and divorces by town for calendar year ${year}. fiscal_year here is that calendar year.`,
        },
        {
          file: name,
          ...common,
          sha256: sha256(pdf),
          bytes: pdf.byteLength,
          media_type: 'application/pdf',
          held_in_repo: false,
          note: 'The full report. Not kept here because of its size. Download it again from source_url and check it against this hash.',
        },
      ],
    }),
    'utf8',
  );
  return cut.text;
}

async function main(): Promise<number> {
  const fromIntake = process.argv.includes('--from-intake');
  const today = new Date().toISOString().slice(0, 10);
  const reports = new Map<number, BirthReport>();
  for (const [key, url] of Object.entries(REPORTS)) {
    const year = Number(key);
    const text = fromIntake ? readFileSync(join(INTAKE, key, TABLE), 'utf8') : await fetchYear(year, url, today);
    const report = parseBirthReport(text);
    reports.set(year, report);
    const total = Object.values(report.counties).reduce((n, b) => n + b, 0);
    console.log(`  ${year}: ${total} births, ${report.towns.length} towns`);
    if (Object.keys(report.unplaced).length > 0) console.log(`    town not known: ${JSON.stringify(report.unplaced)}`);
  }

  const record: BirthsRecord = {
    schema_version: '1.0',
    source: rel(INTAKE),
    measure: 'resident_births',
    ...buildBirthsRecord(reports),
    extracted_by: 'npm run births:import',
    extracted_date: today,
  };
  mkdirSync(join(PATHS.warehouse, 'births'), { recursive: true });
  writeFileSync(
    OUT,
    '# Births to people living in each Vermont town, by calendar year.\n' +
      '#\n' +
      '# From the Department of Health annual reports in intake/health-vital-statistics/, by\n' +
      '# npm run births:import. Do not hand-edit: re-run the import. A null means that year\u2019s report\n' +
      '# does not list the place. Before 2022, Essex includes Essex Junction.\n' +
      stringifyYaml(record),
    'utf8',
  );
  console.log(`Wrote ${rel(OUT)}: ${record.towns.length} towns, ${record.years[0]} to ${record.years.at(-1)}`);
  return 0;
}

process.exit(await main());
