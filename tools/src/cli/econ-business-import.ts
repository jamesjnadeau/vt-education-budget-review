#!/usr/bin/env node
/**
 * Business series by town for the Economics section.
 *
 *   npm run econ:business -- --zbp                ZIP Code Business Patterns 1994-2023, summed to towns,
 *                                                 plus the ZCTA-to-town crosswalk it needs
 *   npm run econ:business -- --dol                Vermont Department of Labor covered employment by town
 *   npm run econ:business -- --zbp --dol --from-intake    rebuild from the held artifacts, no network
 *   npm run econ:business -- --sos <dir> [--created 2026-11-29]
 *                                                 Secretary of State registrations (formations and endings
 *                                                 by town and year) from a folder of the eleven Weekly Full
 *                                                 Data Download workbooks
 *
 * Writes warehouse/census/zcta-town.yaml, warehouse/business/zbp-town.yaml,
 * warehouse/business/dol-qcew-town.yaml and warehouse/business/sos-town.yaml, and hashes
 * every raw file into intake/ with a provenance.yaml (intake/census/zbp, intake/census/zcta,
 * intake/vt-dol/qcew, intake/business/sos/<created>).
 *
 * The Secretary of State workbooks are about 110 MB and are NOT committed: --sos hashes them,
 * writes a provenance.yaml that says so (`held_in_repo: false`), and counts. The folder
 * intake/business/sos/<created>/ is where a copy may be kept; its *.xlsx are gitignored.
 *
 * Federal files come straight from www2.census.gov, no key. The Department of
 * Labor files come through the vermont.gov fetch tool (tools/src/fetch/vermont.ts,
 * the code behind `npm run vt:fetch`), as AGENT.md requires.
 *
 * The ZBP detail files (size classes) are 15-30 MB each. The repo keeps an
 * extract of each (header plus the all-industries row of each Vermont ZIP)
 * and records the hash of the zip it was cut from. See tools/src/census/zbp.ts.
 */

import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, join, resolve } from 'node:path';

import { Document, isScalar, parse as parseYaml, stringify as stringifyYaml, visit } from 'yaml';

import { parseGazetteer } from '../census/gazetteer.ts';
import { joinSubdivisions, type Subdivision } from '../census/town-join.ts';
import {
  extractVermontTotalRows,
  parseZbpDetail,
  parseZbpTotals,
  townEstablishments,
  type SizeBands,
  type ZbpTotalsRow,
  type ZbpYearData,
} from '../census/zbp.ts';
import { listZip, readZipEntry } from '../census/zip.ts';
import {
  MIN_ZIP_SHARE,
  assignZipsToTowns,
  parseRelationship,
  zctaToTown,
} from '../census/zcta.ts';
import { buildDolTowns, mapDolAreas, parseQcewSheet, type QcewRecord } from '../econ/dol.ts';
import {
  SOS_GROUPS,
  buildPlaceIndex,
  buildSosTowns,
  parseSosSheet,
  type SosConfig,
  type SosGroup,
  type SosRecord,
} from '../econ/sos.ts';
import { readXlsxRows } from '../econ/xlsx-rows.ts';
import { fetchToFolder } from '../fetch/vermont.ts';
import { PATHS, rel } from '../paths.ts';
import { readRegistry } from '../registry/store.ts';

const RUN_BY = 'npm run econ:business';
const TODAY = new Date().toISOString().slice(0, 10);

// --- sources ---------------------------------------------------------------

const ZCTA_FILE = 'tab20_zcta520_cousub20_natl.txt';
const ZCTA_URL = `https://www2.census.gov/geo/docs/maps-data/data/rel2020/zcta520/${ZCTA_FILE}`;
const ZCTA_DIR = join(PATHS.intake, 'census', 'zcta');
const ZCTA_WAREHOUSE = join(PATHS.warehouse, 'census', 'zcta-town.yaml');

const ZBP_FIRST_YEAR = 1994;
const ZBP_LAST_YEAR = 2023;
const ZBP_BASE = 'https://www2.census.gov/programs-surveys/cbp/datasets';
const ZBP_DIR = join(PATHS.intake, 'census', 'zbp');
const ZBP_WAREHOUSE = join(PATHS.warehouse, 'business', 'zbp-town.yaml');

const GAZETTEER_FILE = join(PATHS.intake, 'census', 'fy2023', '2023_gaz_cousubs_50.txt');

const DOL_DIR = join(PATHS.intake, 'vt-dol', 'qcew');
const DOL_WAREHOUSE = join(PATHS.warehouse, 'business', 'dol-qcew-town.yaml');
const DOL_BASE = 'https://labor.vermont.gov/sites/labor/files/documents/LMI';
const DOL_FILES = [
  { file: 'vtqcew_town_a-g.xlsx', page: 'https://labor.vermont.gov/document/vtqcewtowna-g', towns: 'A-G' },
  { file: 'vtqcew_town_h-r.xlsx', page: 'https://labor.vermont.gov/document/vtqcewtownh-r', towns: 'H-R' },
  { file: 'vtqcew_town_s-w.xlsx', page: 'https://labor.vermont.gov/document/vtqcewtowns-w', towns: 'S-W' },
] as const;

// --- small helpers ---------------------------------------------------------

function sha256(buffer: Buffer): string {
  return createHash('sha256').update(buffer).digest('hex');
}

interface Artifact {
  file: string;
  source_url: string;
  retrieved_date: string;
  retrieval_method: 'http-fetch' | 'manual-download';
  sha256: string;
  bytes: number;
  media_type: string;
  retrieved_by: string;
  document_type: 'spreadsheet' | 'other';
  publisher: string;
  title: string;
  document_page?: string;
  published_date?: string;
  /** False when the raw file is deliberately not kept in the repository (see schemas/provenance). */
  held_in_repo?: boolean;
  note: string;
}

function priorArtifacts(dir: string): Map<string, Artifact> {
  const path = join(dir, 'provenance.yaml');
  if (!existsSync(path)) return new Map();
  const doc = parseYaml(readFileSync(path, 'utf8')) as { artifacts?: Artifact[] };
  return new Map((doc.artifacts ?? []).map((a) => [a.file, a]));
}

function writeProvenance(dir: string, entity: string, fiscalYear: number, artifacts: Artifact[]): void {
  const ordered = [...artifacts].sort((a, b) => a.file.localeCompare(b.file));
  writeFileSync(
    join(dir, 'provenance.yaml'),
    stringifyYaml({
      schema_version: '1.0',
      kind: 'sourced',
      entity,
      fiscal_year: fiscalYear,
      artifacts: ordered,
    }),
    'utf8',
  );
}

/**
 * Raw intake is written exactly as released. If a file is already held and the
 * publisher now serves different bytes, that is a finding, not something to overwrite.
 */
function hold(dir: string, file: string, bytes: Buffer): void {
  const path = join(dir, file);
  mkdirSync(dir, { recursive: true });
  if (existsSync(path) && sha256(readFileSync(path)) !== sha256(bytes)) {
    throw new Error(
      `${rel(path)} is already held and the publisher is now serving different bytes. Raw artifacts ` +
        `are never edited. Work out what changed and land the new file under its own name.`,
    );
  }
  writeFileSync(path, bytes);
}

async function download(url: string): Promise<Buffer> {
  const response = await fetch(url);
  if (!response.ok) throw new Error(`${url} returned HTTP ${response.status}.`);
  return Buffer.from(await response.arrayBuffer());
}

function yamlFile(path: string, header: string, record: unknown): void {
  mkdirSync(join(path, '..'), { recursive: true });
  writeFileSync(path, `${header}${stringifyYaml(record, { lineWidth: 0 })}`, 'utf8');
}

// --- registry join ---------------------------------------------------------

interface TownRef {
  geoid: string;
  entity: string;
  name: string;
}

function registryJoin(extra: readonly Subdivision[]) {
  const registry = readRegistry();
  const gazetteer = parseGazetteer(readFileSync(GAZETTEER_FILE, 'utf8')).map((r) => ({
    geoid: r.geoid,
    name: r.name,
  }));
  const seen = new Set<string>();
  const subdivisions: Subdivision[] = [];
  for (const s of [...extra, ...gazetteer]) {
    const key = `${s.geoid}|${s.name}`;
    if (seen.has(key)) continue;
    seen.add(key);
    subdivisions.push(s);
  }
  return { registry, joined: joinSubdivisions(subdivisions, registry) };
}

// --- ZCTA crosswalk --------------------------------------------------------

async function loadCrosswalk(fromIntake: boolean): Promise<{ text: string; bytes: Buffer }> {
  const path = join(ZCTA_DIR, ZCTA_FILE);
  let bytes: Buffer;
  if (fromIntake) {
    if (!existsSync(path)) throw new Error(`No held artifact at ${rel(path)}. Run without --from-intake first.`);
    bytes = readFileSync(path);
  } else {
    console.log(`Fetching ${ZCTA_URL}`);
    bytes = await download(ZCTA_URL);
    hold(ZCTA_DIR, ZCTA_FILE, bytes);
    const prior = priorArtifacts(ZCTA_DIR).get(ZCTA_FILE);
    const same = prior?.sha256 === sha256(bytes);
    writeProvenance(ZCTA_DIR, 'source/us-census-bureau', 2020, [
      {
        file: ZCTA_FILE,
        source_url: ZCTA_URL,
        retrieved_date: same ? prior.retrieved_date : TODAY,
        retrieval_method: 'http-fetch',
        sha256: sha256(bytes),
        bytes: bytes.byteLength,
        media_type: 'text/plain',
        retrieved_by: `${RUN_BY} -- --zbp`,
        document_type: 'other',
        publisher: 'U.S. Census Bureau',
        title: '2020 Census ZCTA to county subdivision relationship file (national)',
        note:
          'Pipe-delimited, UTF-8 with a byte-order mark, all states. Overlap is LAND AREA only ' +
          '(AREALAND_PART, square metres); there is no population or housing share. Vermont rows ' +
          'are those whose GEOID_COUSUB_20 starts with 50. Uses 2020 county subdivision boundaries.',
      },
    ]);
  }
  return { text: bytes.toString('utf8'), bytes };
}

// --- ZBP -------------------------------------------------------------------

const yy = (year: number) => String(year % 100).padStart(2, '0');

async function runZbp(fromIntake: boolean): Promise<void> {
  const crosswalk = await loadCrosswalk(fromIntake);
  const relRows = parseRelationship(crosswalk.text);

  // Subdivisions as the 2020 file names them, then the registry join.
  const fromCrosswalk = new Map<string, Subdivision>();
  for (const r of relRows) fromCrosswalk.set(r.cousubGeoid, { geoid: r.cousubGeoid, name: r.cousubName });
  const { registry, joined } = registryJoin([...fromCrosswalk.values()]);
  const entityByGeoid = new Map<string, string | null>(joined.map((j) => [j.geoid, j.entity]));

  const shares = zctaToTown(relRows, entityByGeoid);
  const assigned = assignZipsToTowns(shares);

  // --- ZBP files, year by year --------------------------------------------
  const prior = priorArtifacts(ZBP_DIR);
  const artifacts: Artifact[] = [];
  const yearData = new Map<number, ZbpYearData>();
  const vermontZips = new Map<number, Map<string, ZbpTotalsRow>>();
  const sizeChecks = { compared: 0, mismatched: [] as string[] };
  mkdirSync(ZBP_DIR, { recursive: true });

  for (let year = ZBP_FIRST_YEAR; year <= ZBP_LAST_YEAR; year += 1) {
    const totalsName = `zbp${yy(year)}totals.zip`;
    const totalsUrl = `${ZBP_BASE}/${year}/${totalsName}`;
    const totalsPath = join(ZBP_DIR, totalsName);
    let zipBytes: Buffer;
    if (fromIntake) {
      if (!existsSync(totalsPath)) throw new Error(`No held artifact at ${rel(totalsPath)}.`);
      zipBytes = readFileSync(totalsPath);
    } else {
      zipBytes = await download(totalsUrl);
      hold(ZBP_DIR, totalsName, zipBytes);
    }
    const before = prior.get(totalsName);
    artifacts.push({
      file: totalsName,
      source_url: totalsUrl,
      retrieved_date: before?.sha256 === sha256(zipBytes) ? before.retrieved_date : TODAY,
      retrieval_method: 'http-fetch',
      sha256: sha256(zipBytes),
      bytes: zipBytes.byteLength,
      media_type: 'application/zip',
      retrieved_by: `${RUN_BY} -- --zbp`,
      document_type: 'spreadsheet',
      publisher: 'U.S. Census Bureau',
      title: `ZIP Code Business Patterns ${year}, totals by ZIP Code`,
      note:
        `One text file, zbp${yy(year)}totals.txt, all states. \`est\` is the number of establishments. ` +
        'Vermont rows are those whose name ends in ", VT".',
    });

    const entry = listZip(zipBytes).find((e) => /totals\.txt$/i.test(e.name));
    if (!entry) throw new Error(`${totalsName} holds no totals.txt.`);
    const totals = parseZbpTotals(readZipEntry(zipBytes, entry).toString('utf8'));
    const vt = new Map([...totals].filter(([, r]) => r.vermont));
    vermontZips.set(year, vt);

    // Size classes: the committed extract of the detail file.
    const detailName = `zbp${yy(year)}detail-vt.txt`;
    const detailPath = join(ZBP_DIR, detailName);
    const detailUrl = `${ZBP_BASE}/${year}/zbp${yy(year)}detail.zip`;
    const have = existsSync(detailPath) && prior.has(detailName);
    if (!have) {
      if (fromIntake) throw new Error(`No held extract at ${rel(detailPath)}. Run without --from-intake first.`);
      // Held in memory only: /tmp is a small tmpfs here, and the zips are not kept.
      console.log(`Fetching ${detailUrl}`);
      const detailZip = await download(detailUrl);
      const inner = listZip(detailZip).find((e) => /detail\.txt$/i.test(e.name));
      if (!inner) throw new Error(`${detailUrl} holds no detail.txt.`);
      const extract = extractVermontTotalRows(readZipEntry(detailZip, inner), new Set(vt.keys()));
      const extractBytes = Buffer.from(extract, 'utf8');
      hold(ZBP_DIR, detailName, extractBytes);
      artifacts.push({
        file: detailName,
        source_url: detailUrl,
        retrieved_date: TODAY,
        retrieval_method: 'http-fetch',
        sha256: sha256(extractBytes),
        bytes: extractBytes.byteLength,
        media_type: 'text/plain',
        retrieved_by: `${RUN_BY} -- --zbp`,
        document_type: 'spreadsheet',
        publisher: 'U.S. Census Bureau',
        title: `ZIP Code Business Patterns ${year}, detail: size classes (Vermont extract)`,
        note:
          `Extract, not the raw file. Cut from ${inner.name} in zbp${yy(year)}detail.zip ` +
          `(zip sha256 ${sha256(detailZip)}, ${detailZip.byteLength} bytes; the text file inside is ` +
          `${inner.uncompressedSize} bytes): the header, then the all-industries row of every ZIP the ` +
          `totals file marks as Vermont, lines unchanged, line endings written as LF. The zip is not ` +
          `kept because the full set is about 500 MB.`,
      });
    } else {
      artifacts.push(prior.get(detailName) as Artifact);
    }
    const detail = parseZbpDetail(readFileSync(detailPath, 'utf8'));

    const sizes = new Map<string, SizeBands>();
    for (const [zip, d] of detail) {
      const t = totals.get(zip);
      sizes.set(zip, d.bands);
      if (t) {
        sizeChecks.compared += 1;
        if (t.establishments !== d.establishments) sizeChecks.mismatched.push(`${year}:${zip}`);
      }
    }
    yearData.set(year, {
      totals: new Map([...vt].map(([z, r]) => [z, r.establishments])),
      sizes,
    });
  }
  writeProvenance(ZBP_DIR, 'source/us-census-bureau', ZBP_LAST_YEAR, artifacts);

  // --- towns ----------------------------------------------------------------
  const universe = new Map<string, TownRef & { inCrosswalk: boolean }>();
  for (const j of joined) {
    if (!j.entity) continue;
    const inCw = fromCrosswalk.has(j.geoid);
    const existing = universe.get(j.entity);
    if (!existing || (inCw && !existing.inCrosswalk)) {
      universe.set(j.entity, { geoid: j.geoid, entity: j.entity, name: j.name, inCrosswalk: inCw });
    }
  }

  const years = Array.from({ length: ZBP_LAST_YEAR - ZBP_FIRST_YEAR + 1 }, (_, i) => ZBP_FIRST_YEAR + i);
  const round = (x: number) => Math.round(x * 1e6) / 1e6;
  const towns = [...universe.values()]
    .sort((a, b) => a.entity.localeCompare(b.entity))
    .map((t) => {
      const a = assigned.get(t.geoid);
      const included = a?.included ?? [];
      const out: Record<string, unknown> = {
        entity: t.entity,
        geoid: t.geoid,
        name_as_published: t.name,
        zips: included.map((z) => ({ zip: z.zip, share_of_zip_area: round(z.share_of_zip_area) })),
        excluded_zips: (a?.excluded ?? []).map((z) => ({ zip: z.zip, share_of_zip_area: round(z.share_of_zip_area) })),
      };
      if (!t.inCrosswalk) {
        out['note'] =
          'This county subdivision is not in the 2020 relationship file (it came into being after the ' +
          '2020 boundaries). Its ZIPs are counted under the subdivision it was part of in 2020.';
      }
      const byYear: Record<string, unknown> = {};
      for (const year of years) {
        const r = townEstablishments(
          included.map((z) => z.zip),
          year,
          yearData.get(year),
        );
        byYear[String(year)] = {
          establishments: r.establishments,
          by_size: r.by_size,
          zips: r.zips,
          ...(r.gap_reason ? { gap_reason: r.gap_reason } : {}),
          ...(r.by_size_gap_reason ? { by_size_gap_reason: r.by_size_gap_reason } : {}),
        };
      }
      out['years'] = byYear;
      return out;
    });

  // Vermont ZIPs in the business file that have no ZCTA in the crosswalk.
  const zctas = new Set(shares.keys());
  const noZcta = new Map<string, { zip: string; name: string; years: number[] }>();
  for (const [year, vt] of vermontZips) {
    for (const [zip, r] of vt) {
      if (zctas.has(zip)) continue;
      const e = noZcta.get(zip) ?? { zip, name: r.name, years: [] };
      e.years.push(year);
      noZcta.set(zip, e);
    }
  }

  const unjoined = joined
    .filter((j) => !j.entity && fromCrosswalk.has(j.geoid))
    .map((j) => ({ geoid: j.geoid, name: j.name }));

  const zipCounts = years.map((y) => ({ year: y, vermont_zips: vermontZips.get(y)?.size ?? 0 }));

  yamlFile(
    ZBP_WAREHOUSE,
    `# ZIP Code Business Patterns establishments, summed to Vermont towns.\n#\n` +
      `# Written by ${RUN_BY} -- --zbp from ${rel(ZBP_DIR)}/. Do not hand-edit.\n` +
      `# A ZIP counts toward a town only if at least ${MIN_ZIP_SHARE * 100} percent of the ZIP's LAND AREA is inside it\n` +
      `# (the Census relationship file has no population shares). A year with no row for an included\n` +
      `# ZIP is a gap with a reason, never 0.\n`,
    {
      schema_version: '1.0',
      first_year: ZBP_FIRST_YEAR,
      last_year: ZBP_LAST_YEAR,
      share_rule: {
        basis: 'land_area_of_zip_inside_town',
        min_share: MIN_ZIP_SHARE,
        crosswalk: rel(join(ZCTA_DIR, ZCTA_FILE)),
        crosswalk_geography: '2020 ZCTA and county subdivision boundaries, applied to every year',
      },
      source_dir: rel(ZBP_DIR),
      measure: 'establishments',
      size_bands_note:
        'Size classes are establishments by number of employees: 1-4, 5-9, 10-19 and 20 or more. From 2017 ' +
        'the Census Bureau withholds some cells; 20+ is then the total minus the three smaller classes, ' +
        'and a smaller class that is withheld stays null.',
      vermont_zip_counts: zipCounts,
      size_totals_checked: { compared: sizeChecks.compared, differing: sizeChecks.mismatched.length },
      zips_without_zcta: [...noZcta.values()].sort((a, b) => a.zip.localeCompare(b.zip)),
      unjoined,
      towns,
      extracted_by: RUN_BY,
      extracted_date: TODAY,
    },
  );

  // --- zcta-town.yaml --------------------------------------------------------
  const zctaRecords = [...shares.keys()].sort().map((zcta) => {
    const first = relRows.find((r) => r.zcta === zcta);
    return {
      zcta,
      land_area_m2: first?.zctaLandM2 ?? 0,
      towns: (shares.get(zcta) ?? [])
        .slice()
        .sort((a, b) => b.share_of_zip_area - a.share_of_zip_area || a.geoid.localeCompare(b.geoid))
        .map((s) => ({
          geoid: s.geoid,
          entity: s.entity,
          name: s.name,
          area_inside_m2: s.area_inside_m2,
          share_of_zip_area: round(s.share_of_zip_area),
          counts_toward_town: s.share_of_zip_area >= MIN_ZIP_SHARE,
        })),
    };
  });
  yamlFile(
    ZCTA_WAREHOUSE,
    `# Which Vermont towns each ZIP Code Tabulation Area (ZCTA) lies in.\n#\n` +
      `# Written by ${RUN_BY} -- --zbp from ${rel(join(ZCTA_DIR, ZCTA_FILE))}. Do not hand-edit.\n` +
      `# Shares are of the ZCTA's LAND AREA, because that is all the Census file carries.\n`,
    {
      schema_version: '1.0',
      source: rel(join(ZCTA_DIR, ZCTA_FILE)),
      source_sha256: sha256(crosswalk.bytes),
      geography: '2020 ZCTA and county subdivision boundaries',
      share_basis: 'land_area_of_zip_inside_town',
      min_share: MIN_ZIP_SHARE,
      zctas: zctaRecords,
      unjoined,
      extracted_by: RUN_BY,
      extracted_date: TODAY,
    },
  );

  const included = towns.filter((t) => (t['zips'] as unknown[]).length > 0).length;
  console.log(`\nWrote ${rel(ZCTA_WAREHOUSE)}  (${zctaRecords.length} ZCTAs touch Vermont)`);
  console.log(`Wrote ${rel(ZBP_WAREHOUSE)}  (${towns.length} towns, ${years.length} years, ${included} towns with at least one ZIP >= ${MIN_ZIP_SHARE * 100}% inside)`);
  console.log(`  Vermont ZIPs per year: ${zipCounts.map((z) => `${z.year}:${z.vermont_zips}`).join(' ')}`);
  console.log(`  ${noZcta.size} Vermont ZIPs in the business file have no ZCTA in the crosswalk`);
  console.log(`  ${unjoined.length} crosswalk subdivisions joined no registry town: ${unjoined.map((u) => u.name).join(', ') || 'none'}`);
  console.log(
    `  size-class totals vs totals file: ${sizeChecks.compared} compared, ${sizeChecks.mismatched.length} differ` +
      (sizeChecks.mismatched.length ? ` (${sizeChecks.mismatched.slice(0, 8).join(', ')}...)` : ''),
  );
  void registry;
}

// --- DOL -------------------------------------------------------------------

async function runDol(fromIntake: boolean): Promise<void> {
  mkdirSync(DOL_DIR, { recursive: true });
  const prior = priorArtifacts(DOL_DIR);
  const artifacts: Artifact[] = [];
  const records: QcewRecord[] = [];

  for (const f of DOL_FILES) {
    const path = join(DOL_DIR, f.file);
    const url = `${DOL_BASE}/${f.file}`;
    if (!fromIntake) {
      console.log(`Fetching ${url}`);
      // /tmp is a small tmpfs here: fetch into a scratch directory and remove it straight away.
      const tmp = mkdtempSync(join(tmpdir(), 'vt-econ-dol-'));
      try {
        const result = await fetchToFolder(url, tmp);
        hold(DOL_DIR, f.file, readFileSync(result.savedPath));
      } finally {
        rmSync(tmp, { recursive: true, force: true });
      }
    } else if (!existsSync(path)) {
      throw new Error(`No held artifact at ${rel(path)}. Run without --from-intake first.`);
    }
    const bytes = readFileSync(path);
    const before = prior.get(f.file);
    artifacts.push({
      file: f.file,
      source_url: url,
      retrieved_date: before?.sha256 === sha256(bytes) ? before.retrieved_date : TODAY,
      retrieval_method: 'http-fetch',
      sha256: sha256(bytes),
      bytes: bytes.byteLength,
      media_type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      retrieved_by: `${RUN_BY} -- --dol`,
      document_type: 'spreadsheet',
      publisher: 'Vermont Department of Labor',
      title: `Quarterly Census of Employment and Wages by town, ${f.towns}`,
      document_page: f.page,
      note:
        'One sheet, one row per town, period, ownership and industry; annual rows for every year from 2000 ' +
        'and quarterly rows through 2026 Q2. The importer reads the annual, all-industries rows (industry_code 10). ' +
        'Fetched through the vermont.gov fetch tool code (tools/src/fetch/vermont.ts).',
    });
    console.log(`Reading ${rel(path)} `);
    const rows = readXlsxRows(bytes);
    const parsed = parseQcewSheet(rows);
    console.log(`  ${rows.length - 1} rows, ${parsed.length} annual all-industries rows`);
    records.push(...parsed);
  }
  writeProvenance(DOL_DIR, 'source/vt-department-of-labor', 2025, artifacts);

  // Name -> registry town, from the 2020 relationship file's names and the 2023 Gazetteer's.
  const crosswalkPath = join(ZCTA_DIR, ZCTA_FILE);
  const extra: Subdivision[] = existsSync(crosswalkPath)
    ? [
        ...new Map(
          parseRelationship(readFileSync(crosswalkPath, 'utf8')).map((r) => [
            r.cousubGeoid,
            { geoid: r.cousubGeoid, name: r.cousubName },
          ]),
        ).values(),
      ]
    : [];
  const { registry, joined } = registryJoin(extra);
  const byName = new Map<string, string | null>();
  for (const j of joined) {
    const prev = byName.get(j.name);
    if (!prev) byName.set(j.name, j.entity);
  }
  const areas = [...new Set(records.map((r) => r.area))].sort();
  const areaEntity = mapDolAreas(areas, byName);

  const registryTowns = [...registry.values()]
    .filter((e) => e.type === 'town' && !e.reporting_only)
    .map((e) => e.slug)
    // A registry "town" that is really an out-of-state or unknown residency bucket is not a place.
    .filter((s) => !/^town\/(other-|unknown)/.test(s));

  const annualYears = records.map((r) => r.year);
  const range = { first: Math.min(...annualYears), last: Math.max(...annualYears) };
  const result = buildDolTowns(records, areaEntity, registryTowns, range);

  yamlFile(
    DOL_WAREHOUSE,
    `# Vermont Department of Labor covered employment and wages (QCEW), by town, annual.\n#\n` +
      `# Written by ${RUN_BY} -- --dol from ${rel(DOL_DIR)}/. Do not hand-edit.\n` +
      `# A town with no row is absent; a year with no row is listed in missing_years. Neither is 0.\n`,
    {
      schema_version: '1.0',
      first_year: range.first,
      last_year: range.last,
      source_dir: rel(DOL_DIR),
      sources: artifacts.map((a) => ({ artifact: `${rel(DOL_DIR)}/${a.file}`, sha256: a.sha256, url: a.source_url })),
      measure_notes: {
        establishments: 'Covered establishments (employers under Vermont unemployment insurance), annual.',
        employment: 'Annual average of monthly employment.',
        total_wages: 'Total wages paid in the year, nominal dollars.',
        ownership:
          'Top-level figures are Total Covered (private plus government). `private` is the Private ownership row.',
        not_comparable_with:
          'ZIP Code Business Patterns counts a different set of establishments; do not put both on one chart.',
      },
      towns: result.towns,
      towns_without_rows: result.towns_without_rows,
      unmatched_areas: result.unmatched_areas,
      extracted_by: RUN_BY,
      extracted_date: TODAY,
    },
  );

  const withGaps = result.towns.filter((t) => t.missing_years.length > 0);
  console.log(`\nWrote ${rel(DOL_WAREHOUSE)}`);
  console.log(`  ${result.towns.length} towns with rows, years ${range.first}-${range.last}`);
  console.log(`  ${result.towns_without_rows.length} registry towns with no DOL row: ${result.towns_without_rows.join(', ')}`);
  console.log(`  ${result.unmatched_areas.length} DOL areas joined no registry town: ${result.unmatched_areas.join(', ') || 'none'}`);
  console.log(`  ${withGaps.length} towns have at least one missing year`);
}

// --- Secretary of State ----------------------------------------------------

const SOS_PAGE = 'https://bizfilings.vermont.gov/bulk-download';
const SOS_API = 'https://api.bizfilings.vermont.gov/api/DataSales/bulkdownloadfile';
const SOS_SHEET = 'Business Details';
const SOS_WAREHOUSE = join(PATHS.warehouse, 'business', 'sos-town.yaml');
const VILLAGE_LIST = join(PATHS.registry, 'village-to-town.yaml');
const ZCTA_WAREHOUSE_FILE = join(PATHS.warehouse, 'census', 'zcta-town.yaml');

const SOS_FILES: readonly { file: string; group: SosGroup; title: string }[] = [
  { file: 'Domestic_Limited_Liability_Company.xlsx', group: 'entity', title: 'Domestic Limited Liability Company' },
  { file: 'Foreign_Limited_Liability_Company.xlsx', group: 'entity', title: 'Foreign Limited Liability Company' },
  { file: 'Domestic_Business_Corporation.xlsx', group: 'entity', title: 'Domestic Business Corporation' },
  { file: 'Foreign_Business_Corporation.xlsx', group: 'entity', title: 'Foreign Business Corporation' },
  { file: 'Domestic_Nonprofit_Corporation.xlsx', group: 'entity', title: 'Domestic Nonprofit Corporation' },
  { file: 'Foreign_Nonprofit_Corporation.xlsx', group: 'entity', title: 'Foreign Nonprofit Corporation' },
  { file: 'Domestic_Mutual_Benefit_EnterPrise.xlsx', group: 'entity', title: 'Domestic Mutual Benefit Enterprise' },
  { file: 'Foreign_Mutual_Benefit_Enterprise.xlsx', group: 'entity', title: 'Foreign Mutual Benefit Enterprise' },
  { file: 'Partnerships.xlsx', group: 'entity', title: 'Partnerships (domestic and foreign)' },
  { file: 'LimitedLiabilityPartnership.xlsx', group: 'entity', title: 'Limited partnerships (domestic and foreign; the file is named LimitedLiabilityPartnership)' },
  { file: 'Assumed_Name.xlsx', group: 'assumed_name', title: 'Assumed Names (trade names)' },
];

/**
 * The years each group is trusted for. Chosen from the profile in docs/economics/sos-profile.md:
 *
 *  entity formed 1999   the latest onset among the forms in the group: LLCs begin in 1996 (140 that
 *                       year), limited partnerships in 1996, general partnerships in 1999; mutual
 *                       benefit enterprises in 2014 (the form is new, so 0 earlier is real).
 *  entity ended 2010    administrative terminations, most of the endings, carry a date only from
 *                       about 2008 (corporations) and 2010 (LLCs, nonprofits). Earlier endings
 *                       exist as a status with no date.
 *  assumed name formed 1979   1978 is the first, partial, year (1,126 against 2,122).
 *  assumed name formed to 2023  assumed names registered from December 2024 carry no address
 *                       (99.9% blank in 2025), so they cannot be placed in a town; 2024 is
 *                       held back because its December is blank.
 *  assumed name ended 1989    registrations ran ten years, the first expiries in volume are 1988.
 *  assumed name ended to 2024  2025 shows a 50% jump on 2024 with 1.7% of records unplaced for
 *                       want of an address: not trusted yet.
 *  entity to 2025       complete but for general partnerships made from December 2024, which
 *                       also carry no address (68 of 76 in 2025: under 1% of the group).
 *  2026 is partial (files made 2026-11-29) for every group.
 */
const SOS_COVERAGE: SosConfig['groups'] = {
  entity: { formed: { first_year: 1999, last_year: 2025 }, ended: { first_year: 2010, last_year: 2025 } },
  assumed_name: { formed: { first_year: 1979, last_year: 2023 }, ended: { first_year: 1989, last_year: 2024 } },
};

const SOS_COVERAGE_BASIS: Record<SosGroup, string> = {
  entity:
    'Formed from 1999: LLCs and limited partnerships begin in 1996 and general partnerships in 1999, so 1999 is the first ' +
    'year every kind is present. Ended from 2010: administrative terminations (about two thirds of endings) carry a date only ' +
    'from about 2008 (corporations) and 2010 (LLCs, nonprofits). To 2025: 2026 is a partial year. General partnerships made from ' +
    'December 2024 carry no address (68 of 76 in 2025), so 2025 leaves out about 60 of roughly 8,800 formations.',
  assumed_name:
    'Formed from 1979: the registry starts in 1978 with half a year (1,126 against 2,122 in 1979). Formed to 2023: names ' +
    'registered from December 2024 carry no address (99.9 percent blank in 2025), so they cannot be placed, and 2024 is held back ' +
    'because its December is blank. Ended from 1989: registrations ran ten years, so the first expiries in volume are 1988 and 1989 ' +
    'is the first full year. Ended to 2024: 2025 is up 50 percent on 2024 with 1.7 percent of records lacking an address, and is not trusted yet.',
};

const SOS_NOTES: readonly string[] = [
  'Counts of registrations, not of businesses or jobs. A business may hold several registrations (an LLC and a trade name) and many sole proprietors hold none.',
  'Foreign registrations (companies formed elsewhere) are left out of every count. Their DateOfIncorporation is the home-state date, and 51 to 68 percent of their ended Vermont-office registrations have no end date.',
  'A town is the principal-office city or ZIP of a record whose principal-office state is VT, matched to a town, to a village or post-office name in registry/village-to-town.yaml, or to a ZIP code that lies 80 percent or more in one town. Records that match none are counted under unplaced, never guessed.',
  'Essex Junction became a city in 2022. A record that says Essex Junction is in town/essex-junction and one that says Essex Center is in town/essex-town; add the two on purpose for a combined Essex.',
  'An ending needs a status that says inactive. A TerminationDate on an Active record is the date a late annual report started the clock, and is not an ending. TermDate is the stated lifetime of the entity and is never read.',
  'ended_administrative counts the endings whose status begins "Inactive - Administratively" (administrative terminations, dissolutions and revocations); they are also in ended. Bare "Revoked" is not counted as administrative.',
  'Administrative terminations were stopped in 2020 to 2022 and resumed in 2025 and 2026, so ended jumps in 2025 with no change in the towns. Read ended beside ended_administrative.',
  'Assumed names end by expiry. The registration term fell from ten years to five, so 2009 to 2013 carries two groups of expiries at once. The end date is the date the owner stopped (DissolvedDate) when there is one, otherwise ExpirationDate.',
  'Merged, converted and domesticated registrations are not endings: the business carried on under another registration. Records that ended with no usable date are counted in undated_end, not placed in a year.',
  'Assumed names and general partnerships registered from December 2024 carry no principal-office address in these files, so they cannot be placed. That is why assumed names stop at 2023 for formations and at 2024 for endings, and why the entity series for 2025 leaves out about 60 partnerships. A shortfall in the latest years of these two kinds is the file, not the town.',
  'Towns are placed by present boundaries and names. A year with no entry is a gap, not zero.',
];

function sha256File(path: string): { sha256: string; bytes: number } {
  const b = readFileSync(path);
  return { sha256: sha256(b), bytes: b.byteLength };
}

function flowYears(doc: Document): void {
  // One line per year: "2012": {formed: 1, ended: 1, ended_administrative: 1}.
  visit(doc, {
    Map(_key, node) {
      if (node.items.length > 0 && node.items.every((p) => isScalar(p.value) && typeof p.value.value === 'number')) {
        node.flow = true;
      }
    },
  });
}

async function runSos(dirArg: string, createdArg: string | undefined): Promise<void> {
  const dir = resolve(dirArg);
  const created = createdArg ?? (/^\d{4}-\d{2}-\d{2}$/.test(basename(dir)) ? basename(dir) : '');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(created)) {
    throw new Error('--sos needs the date the registry made the files: --created YYYY-MM-DD (or a folder named for it).');
  }
  const intakeDir = join(PATHS.intake, 'business', 'sos', created);
  mkdirSync(intakeDir, { recursive: true });

  // MANIFEST.json, if the download folder has one, is the record made at download time.
  const manifestPath = join(dir, 'MANIFEST.json');
  const manifest = existsSync(manifestPath)
    ? (JSON.parse(readFileSync(manifestPath, 'utf8')) as { retrieved?: string; files?: Record<string, string> })
    : null;
  const retrieved = manifest?.retrieved ?? TODAY;

  const sources: {
    file: string;
    group: SosGroup;
    sha256: string;
    bytes: number;
    title: string;
    records: number;
  }[] = [];
  const records: SosRecord[] = [];

  for (const f of SOS_FILES) {
    const path = join(dir, f.file);
    if (!existsSync(path)) throw new Error(`No ${f.file} in ${dir}.`);
    const bytes = readFileSync(path);
    const digest = sha256(bytes);
    const expected = manifest?.files?.[f.file];
    if (expected && expected !== digest) {
      throw new Error(`${f.file} hashes to ${digest} but MANIFEST.json recorded ${expected}.`);
    }
    console.log(`Reading ${f.file} (${(bytes.byteLength / 1e6).toFixed(1)} MB)`);
    const rows = readXlsxRows(bytes, { sheet: SOS_SHEET });
    const parsed = parseSosSheet(rows, f.file, f.group);
    console.log(`  ${parsed.length} records`);
    sources.push({ file: f.file, group: f.group, sha256: digest, bytes: bytes.byteLength, title: f.title, records: parsed.length });
    for (const r of parsed) records.push(r);
    // A copy may be kept beside the provenance record; it is gitignored.
    if (resolve(intakeDir) !== dir && !existsSync(join(intakeDir, f.file))) {
      writeFileSync(join(intakeDir, f.file), bytes);
    }
  }

  // --- provenance: the raw files are not committed ---------------------------------
  const artifacts: Artifact[] = sources.map((s): Artifact => ({
    file: s.file,
    source_url: SOS_PAGE,
    retrieved_date: retrieved,
    retrieval_method: 'manual-download',
    sha256: s.sha256,
    bytes: s.bytes,
    media_type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    retrieved_by: `${RUN_BY} -- --sos (file saved from the signed-in page; see note)`,
    document_type: 'spreadsheet',
    publisher: 'Vermont Secretary of State, Business Services Division',
    title: `Weekly Full Data Download: ${s.title}`,
    document_page: SOS_PAGE,
    published_date: created,
    held_in_repo: false,
    note:
      'raw file not committed; held in scratch and re-downloadable from the page while signed in. ' +
      `Made by the registry ${created} and rebuilt every Sunday, so a later download differs. ` +
      `The page button POSTs to ${SOS_API.replace('https://', '')}/NAME and the browser saves the response as ${s.file}. ` +
      `The workbook has two sheets, ${SOS_SHEET} (read) and Principal List (people, never read). ` +
      `${s.records} rows in ${SOS_SHEET}.`,
  }));
  writeProvenance(intakeDir, 'source/vt-secretary-of-state', Number(created.slice(0, 4)), artifacts);

  // --- town index ------------------------------------------------------------------
  const crosswalkPath = join(ZCTA_DIR, ZCTA_FILE);
  const extra: Subdivision[] = existsSync(crosswalkPath)
    ? [
        ...new Map(
          parseRelationship(readFileSync(crosswalkPath, 'utf8')).map((r) => [
            r.cousubGeoid,
            { geoid: r.cousubGeoid, name: r.cousubName },
          ]),
        ).values(),
      ]
    : [];
  const { joined } = registryJoin(extra);
  const names = new Map<string, Set<string>>();
  for (const j of joined) {
    if (!j.entity) continue;
    const set = names.get(j.entity) ?? new Set<string>();
    set.add(j.name.split(',')[0]?.trim() ?? j.name);
    names.set(j.entity, set);
  }
  const townList = [...names.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([entity, set]) => ({ entity, names: [...set] }));

  const zcta = parseYaml(readFileSync(ZCTA_WAREHOUSE_FILE, 'utf8')) as {
    zctas: { zcta: string; towns: { entity: string; share_of_zip_area: number }[] }[];
  };
  const zips = new Map(
    zcta.zctas.map((z) => [z.zcta, z.towns.map((t) => ({ entity: t.entity, share: t.share_of_zip_area }))]),
  );
  const villages = parseYaml(readFileSync(VILLAGE_LIST, 'utf8')) as { villages: { name: string; town: string }[] };
  const index = buildPlaceIndex({
    towns: townList,
    zips,
    aliases: new Map(villages.villages.map((v) => [v.name, v.town])),
  });

  const config: SosConfig = { fileDate: created, towns: townList.map((t) => t.entity), groups: SOS_COVERAGE };
  const result = buildSosTowns(records, index, config);

  // --- warehouse -------------------------------------------------------------------
  const groupFiles = (g: SosGroup) => SOS_FILES.filter((f) => f.group === g).map((f) => f.file);
  const doc = new Document({
    schema_version: '1.0',
    file_created: created,
    retrieved,
    source_page: SOS_PAGE,
    source_dir: `intake/business/sos/${created}`,
    sources: sources.map((s) => ({
      artifact: `intake/business/sos/${created}/${s.file}`,
      sha256: s.sha256,
      bytes: s.bytes,
      group: s.group,
      records: s.records,
      held_in_repo: false,
    })),
    file_groups: {
      entity: {
        description:
          'LLCs, business corporations, nonprofit corporations, partnerships, limited partnerships and mutual benefit enterprises. Domestic registrations only.',
        files: groupFiles('entity'),
        coverage: SOS_COVERAGE.entity,
        coverage_basis: SOS_COVERAGE_BASIS.entity,
      },
      assumed_name: {
        description:
          'Assumed (trade) names. Where sole proprietors appear. A registration lasts a term and is then renewed or lapses, so an ending is an expiry or an owner closing it.',
        files: groupFiles('assumed_name'),
        coverage: SOS_COVERAGE.assumed_name,
        coverage_basis: SOS_COVERAGE_BASIS.assumed_name,
      },
    },
    partial_year: {
      year: Number(created.slice(0, 4)),
      through: created,
      note: 'The files were made on this date, so this year is incomplete and has no entry.',
    },
    excluded_foreign: {
      reason:
        'DateOfIncorporation on a Foreign registration is the home-state date, not the date it began in Vermont, so no formations are counted. Endings are not counted either: 51 to 68 percent of the ended Foreign registrations with a Vermont principal office have no usable end date.',
      ...result.excluded_foreign,
    },
    placed: result.placed,
    unplaced: result.unplaced,
    out_of_town_address_count: result.out_of_town_address_count,
    undated_end: result.undated_end,
    continued_elsewhere: result.continued_elsewhere,
    unusable_formation_date: result.unusable_formation_date,
    events_outside_coverage: result.events_outside_coverage,
    ...(Object.keys(result.unrecognized_status).length > 0 ? { unrecognized_status: result.unrecognized_status } : {}),
    unmatched_cities: result.unmatched_cities,
    notes: [...SOS_NOTES],
    towns: result.towns,
    extracted_by: RUN_BY,
    extracted_date: TODAY,
  });
  flowYears(doc);
  mkdirSync(join(SOS_WAREHOUSE, '..'), { recursive: true });
  writeFileSync(
    SOS_WAREHOUSE,
    `# Secretary of State business registrations: formed and ended per Vermont town per year.\n#\n` +
      `# Written by ${RUN_BY} -- --sos from the Weekly Full Data Downloads made ${created}. Do not hand-edit.\n` +
      `# Counts only. The raw workbooks are not committed (see ${rel(intakeDir)}/provenance.yaml).\n` +
      `# Inside a group's covered years a town with nothing is 0; a year outside has no entry. Read the notes.\n` +
      doc.toString({ lineWidth: 0 }),
    'utf8',
  );

  // --- report ----------------------------------------------------------------------
  console.log(`\nWrote ${rel(SOS_WAREHOUSE)}  (${result.towns.length} towns)`);
  console.log(`Wrote ${rel(join(intakeDir, 'provenance.yaml'))}`);
  for (const g of SOS_GROUPS) {
    const p = result.placed[g];
    const u = result.unplaced[g];
    console.log(`\n${g}: ${p.records} records placed (${JSON.stringify(p.by)})`);
    console.log(`  unplaced ${u.records}: ${JSON.stringify(u.by_reason)}`);
    console.log(`  unplaced events in covered years: formed ${u.formed_events}, ended ${u.ended_events}`);
    console.log(`  out-of-state principal office: ${result.out_of_town_address_count[g]}`);
    console.log(`  ended with no usable date: ${JSON.stringify(result.undated_end[g])}; continued elsewhere: ${result.continued_elsewhere[g]}`);
    console.log(`  unusable formation date: ${result.unusable_formation_date[g]}; events outside coverage: ${JSON.stringify(result.events_outside_coverage[g])}`);
  }
  console.log(`\nForeign set aside: ${JSON.stringify(result.excluded_foreign)}`);
  if (Object.keys(result.unrecognized_status).length > 0) {
    console.log(`UNRECOGNIZED STATUS VALUES: ${JSON.stringify(result.unrecognized_status)}`);
  }
  console.log(`Top unmatched cities: ${result.unmatched_cities.slice(0, 15).map((c) => `${c.city}(${c.records})`).join(', ')}`);
}

// --- entry -----------------------------------------------------------------

async function main(): Promise<number> {
  const argv = process.argv.slice(2);
  const has = (f: string) => argv.includes(f);
  const fromIntake = has('--from-intake');

  const arg = (flag: string): string | undefined => {
    const i = argv.indexOf(flag);
    return i >= 0 ? argv[i + 1] : undefined;
  };
  if (has('--sos')) {
    const dir = arg('--sos');
    if (!dir || dir.startsWith('--')) {
      console.error('usage: npm run econ:business -- --sos <folder with the 11 workbooks> [--created YYYY-MM-DD]');
      return 1;
    }
    await runSos(dir, arg('--created'));
    if (!has('--zbp') && !has('--dol')) return 0;
  }
  if (!has('--zbp') && !has('--dol')) {
    console.error('usage: npm run econ:business -- [--zbp] [--dol] [--sos <folder> [--created YYYY-MM-DD]] [--from-intake]');
    return 1;
  }
  if (has('--zbp')) await runZbp(fromIntake);
  if (has('--dol')) await runDol(fromIntake);
  return 0;
}

process.exit(await main());
