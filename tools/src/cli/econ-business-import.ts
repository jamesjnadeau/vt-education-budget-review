#!/usr/bin/env node
/**
 * Business series by town for the Economics section.
 *
 *   npm run econ:business -- --zbp                ZIP Code Business Patterns 1994-2023, summed to towns,
 *                                                 plus the ZCTA-to-town crosswalk it needs
 *   npm run econ:business -- --dol                Vermont Department of Labor covered employment by town
 *   npm run econ:business -- --zbp --dol --from-intake    rebuild from the held artifacts, no network
 *   npm run econ:business -- --sos <download>     NOT IMPLEMENTED: needs the Secretary of State download
 *
 * Writes warehouse/census/zcta-town.yaml, warehouse/business/zbp-town.yaml and
 * warehouse/business/dol-qcew-town.yaml, and hashes every raw file into intake/
 * with a provenance.yaml (intake/census/zbp, intake/census/zcta, intake/vt-dol/qcew).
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
import { join } from 'node:path';

import { parse as parseYaml, stringify as stringifyYaml } from 'yaml';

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
  retrieval_method: 'http-fetch';
  sha256: string;
  bytes: number;
  media_type: string;
  retrieved_by: string;
  document_type: 'spreadsheet' | 'other';
  publisher: string;
  title: string;
  document_page?: string;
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

// --- entry -----------------------------------------------------------------

async function main(): Promise<number> {
  const argv = process.argv.slice(2);
  const has = (f: string) => argv.includes(f);
  const fromIntake = has('--from-intake');

  if (has('--sos')) {
    console.error(
      '--sos is not implemented: it needs the Secretary of State bulk download, which sits behind a login ' +
        '(https://bizfilings.vermont.gov). Save the login with the browser vault and download the file first; ' +
        'plan Task 8 writes this step. Nothing was run.',
    );
    return 2;
  }
  if (!has('--zbp') && !has('--dol')) {
    console.error('usage: npm run econ:business -- [--zbp] [--dol] [--from-intake]   (--sos is not implemented)');
    return 1;
  }
  if (has('--zbp')) await runZbp(fromIntake);
  if (has('--dol')) await runDol(fromIntake);
  return 0;
}

process.exit(await main());
