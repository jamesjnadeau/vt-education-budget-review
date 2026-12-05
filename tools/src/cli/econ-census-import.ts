#!/usr/bin/env node
/**
 * Economics section: Census town series.
 *
 *   npm run econ:census -- --decennial      2000/2010/2020 age, housing, seasonal homes; 2000 income
 *   npm run econ:census -- --acs            ACS 5-year, every vintage 2009 to the latest published
 *   npm run econ:census -- --pep            yearly population estimates 2000-2025
 *   npm run econ:census -- --brackets       household income brackets: 2000 SF3 P052, ACS B19001 2009-latest
 *   npm run econ:census                     all of the above
 *   npm run econ:census -- --from-intake    rebuild the warehouse from the held artifacts, no network
 *
 * Every raw API response and file is written to intake/census/econ-<dataset>/
 * exactly as released, with a provenance.yaml entry (sha256, bytes, URL WITHOUT
 * the key). Raw artifacts are never edited: if one is already held and the
 * Bureau now serves different bytes, that is a finding and the run stops.
 *
 * The key is read from CENSUS_API_KEY and used for the request only. It is not
 * written to intake, to the warehouse, to a log or into any URL that is stored.
 * The API answers a missing or rejected key with an HTML page and HTTP 200; that
 * is detected (see api.ts) and stops the run rather than writing HTML as data.
 */

import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

import { Document, isScalar, parse as parseYaml, stringify as stringifyYaml, visit } from 'yaml';

import {
  ACS_FIRST_VINTAGE,
  acsVariables,
  assembleAcs,
  parseAcs,
  type AcsVintageInput,
} from '../census/acs.ts';
import {
  CensusApiError,
  censusUrl,
  fetchCensusRaw,
  parseCensusBody,
  type CensusRows,
} from '../census/api.ts';
import {
  DECENNIAL_CODES,
  DECENNIAL_DATASETS,
  SF3_DATASET,
  SF3_VARIABLES,
  assembleDecennial,
  decennialVariables,
  parseDecennial,
  parseDecennialSf3,
  subdivisionNames,
  type DecennialYear,
  type DecennialYearInput,
  type Sf3Town,
} from '../census/decennial.ts';
import {
  ACS_INCOME_BRACKETS,
  SF3_DATASET as BRACKETS_SF3_DATASET,
  acsBracketVariables,
  assembleBrackets,
  parseAcsBrackets,
  parseSf3Brackets,
  sf3BracketVariables,
  type BracketsAcsInput,
} from '../census/income-brackets.ts';
import { assemblePepHistory, type PepFileInput } from '../census/pep-history.ts';
import { PATHS, rel } from '../paths.ts';
import { readRegistry } from '../registry/store.ts';

const RETRIEVED_BY = 'npm run econ:census';
const CENSUS_INTAKE = join(PATHS.intake, 'census');
const WAREHOUSE_DIR = join(PATHS.warehouse, 'census');
const RAW_FILE = 'vt-county-subdivisions.json';

function sha256(buffer: Buffer | string): string {
  return createHash('sha256').update(buffer).digest('hex');
}

interface Provenance {
  artifacts: Array<{ file: string; sha256: string; retrieved_date: string; bytes?: number }>;
}

function readProvenance(dir: string): Provenance | null {
  const path = join(dir, 'provenance.yaml');
  return existsSync(path) ? (parseYaml(readFileSync(path, 'utf8')) as Provenance) : null;
}

/** A raw artifact held in intake, with what its provenance says about it. */
export interface Held {
  readonly dir: string;
  readonly file: string;
  readonly text: string;
  /** The artifact byte for byte (PEP files are not all UTF-8). */
  readonly buffer: Buffer;
  readonly sha256: string;
  readonly retrieved: string;
}

interface AcquireOptions {
  /** Directory name under intake/census, e.g. `econ-2020-dec-dhc`. */
  readonly slug: string;
  readonly file: string;
  /** Fiscal-year-like integer the provenance schema asks for: the census or vintage year. */
  readonly fiscalYear: number;
  readonly url: string;
  readonly mediaType: string;
  readonly documentType: 'spreadsheet' | 'other';
  readonly note: string;
  readonly fromIntake: boolean;
  /** Returns the body to hold. Not called with --from-intake. */
  readonly obtain: () => Promise<string | Buffer>;
}

/**
 * Hold a raw artifact: from intake with --from-intake, otherwise fetched and
 * written. Refuses to overwrite held bytes with different bytes.
 */
async function acquire(o: AcquireOptions): Promise<Held> {
  const dir = join(CENSUS_INTAKE, o.slug);
  const path = join(dir, o.file);

  if (o.fromIntake) {
    if (!existsSync(path)) {
      throw new Error(`No held artifact at ${rel(path)}. Run without --from-intake first.`);
    }
    const text = readFileSync(path, 'utf8');
    const prov = readProvenance(dir)?.artifacts.find((a) => a.file === o.file);
    if (!prov) throw new Error(`${rel(dir)}/provenance.yaml has no entry for ${o.file}.`);
    const buffer = readFileSync(path);
    return { dir, file: o.file, text, buffer, sha256: sha256(buffer), retrieved: prov.retrieved_date };
  }

  const body = await o.obtain();
  const buffer = Buffer.isBuffer(body) ? body : Buffer.from(body, 'utf8');
  if (existsSync(path)) {
    if (sha256(readFileSync(path)) !== sha256(buffer)) {
      throw new Error(
        `${rel(path)} is already held and the source is now serving different bytes. Raw ` +
          `artifacts are never edited. Work out what changed, and land a revised file under ` +
          `its own name rather than over this one.`,
      );
    }
    const prov = readProvenance(dir)?.artifacts.find((a) => a.file === o.file);
    if (prov) {
      return { dir, file: o.file, text: buffer.toString('utf8'), buffer, sha256: sha256(buffer), retrieved: prov.retrieved_date };
    }
  }

  mkdirSync(dir, { recursive: true });
  writeFileSync(path, buffer);
  const retrieved = new Date().toISOString().slice(0, 10);
  const doc = {
    schema_version: '1.0',
    kind: 'sourced',
    entity: 'source/us-census-bureau',
    fiscal_year: o.fiscalYear,
    artifacts: [
      {
        file: o.file,
        source_url: o.url,
        retrieved_date: retrieved,
        retrieval_method: 'http-fetch',
        sha256: sha256(buffer),
        bytes: buffer.byteLength,
        media_type: o.mediaType,
        retrieved_by: RETRIEVED_BY,
        document_type: o.documentType,
        note: o.note,
      },
    ],
  };
  writeFileSync(join(dir, 'provenance.yaml'), stringifyYaml(doc), 'utf8');
  return { dir, file: o.file, text: buffer.toString('utf8'), buffer, sha256: sha256(buffer), retrieved };
}

/** An API table, held in intake. Throws if the API answered with a keyless page. */
async function acquireTable(
  dataset: string,
  variables: readonly string[],
  slug: string,
  fiscalYear: number,
  note: string,
  fromIntake: boolean,
  key: string,
): Promise<{ held: Held; table: CensusRows }> {
  const held = await acquire({
    slug,
    file: RAW_FILE,
    fiscalYear,
    url: censusUrl(dataset, variables),
    mediaType: 'application/json',
    documentType: 'other',
    note,
    fromIntake,
    obtain: async () => {
      const raw = await fetchCensusRaw(dataset, variables, key);
      if (parseCensusBody(raw.text) === null) {
        throw new Error(
          `${raw.url}: the API did not return JSON. This is what a missing or rejected key ` +
            `looks like -- an HTML page with HTTP 200. Check CENSUS_API_KEY. Nothing was written.`,
        );
      }
      return raw.text;
    },
  });
  const table = parseCensusBody(held.text);
  if (!table) throw new Error(`${rel(join(held.dir, held.file))} is not a Census JSON table.`);
  return { held, table };
}

const slugOf = (dataset: string) => `econ-${dataset.replace(/\//g, '-')}`;

function writeWarehouse(file: string, header: string, record: unknown): void {
  mkdirSync(WAREHOUSE_DIR, { recursive: true });
  writeFileSync(join(WAREHOUSE_DIR, file), header + stringifyYaml(record), 'utf8');
  console.log(`Wrote ${rel(join(WAREHOUSE_DIR, file))}`);
}

/**
 * Like writeWarehouse, but maps and lists that hold only scalars are written on
 * one line ({estimate: 19, moe: 12}, [19, 10, 28]). The bracket tables have
 * about a million numbers; block style would be 300,000 lines.
 */
function writeWarehouseCompact(file: string, header: string, record: unknown): void {
  const doc = new Document(record);
  visit(doc, {
    Map(_key, node) {
      if (node.items.every((pair) => isScalar(pair.value))) node.flow = true;
    },
    Seq(_key, node) {
      if (node.items.every((item) => isScalar(item))) node.flow = true;
    },
  });
  mkdirSync(WAREHOUSE_DIR, { recursive: true });
  writeFileSync(join(WAREHOUSE_DIR, file), header + doc.toString({ lineWidth: 0 }), 'utf8');
  console.log(`Wrote ${rel(join(WAREHOUSE_DIR, file))}`);
}

// --------------------------------------------------------------------------
// decennial
// --------------------------------------------------------------------------

const DECENNIAL_NOTES: Record<string, string> = {
  '2000/dec/sf1':
    '2000 Census Summary File 1, Vermont county subdivisions: total population (P001001), sex by age ' +
    '(P012003-P012025, P012027-P012049), housing units (H001001), and vacant for seasonal, recreational ' +
    'or occasional use (H005005).',
  '2000/dec/sf3':
    '2000 Census Summary File 3 (the long-form sample), Vermont county subdivisions: median household ' +
    'income in 1999 (P053001), poverty universe (P087001), income below poverty (P087002). SF3 counts ' +
    'differ from SF1 counts; SF1 is the population.',
  '2010/dec/sf1':
    '2010 Census Summary File 1, Vermont county subdivisions: P001001, sex by age P012003-P012049, ' +
    'H001001, and vacant for seasonal use (H005006).',
  '2020/dec/dhc':
    '2020 Census Demographic and Housing Characteristics, Vermont county subdivisions: P1_001N, sex by ' +
    'age P12_003N-P12_049N, H1_001N, and vacant for seasonal use (H5_006N).',
};

async function runDecennial(fromIntake: boolean, key: string): Promise<void> {
  const registry = readRegistry();
  const inputs: DecennialYearInput[] = [];
  const sources: Array<Record<string, unknown>> = [];
  let sf3 = new Map<string, Sf3Town>();

  for (const year of [2000, 2010, 2020] as DecennialYear[]) {
    const dataset = DECENNIAL_DATASETS[year];
    const codes = DECENNIAL_CODES[year];
    const variables = decennialVariables(codes);
    console.log(`Decennial ${year} (${dataset}) ...`);
    const { held, table } = await acquireTable(
      dataset, variables, slugOf(dataset), year, DECENNIAL_NOTES[dataset] as string, fromIntake, key,
    );
    inputs.push({ year, towns: parseDecennial(table, year, codes), names: subdivisionNames(table) });
    sources.push({
      year,
      dataset: `${'https://api.census.gov/data'}/${dataset}`,
      variables,
      retrieved: held.retrieved,
      artifact: rel(join(held.dir, held.file)),
      sha256: held.sha256,
    });
    console.log(`  ${table.rows.length} county subdivisions`);

    if (year === 2000) {
      console.log(`Decennial 2000 SF3 (${SF3_DATASET}) ...`);
      const sf = await acquireTable(
        SF3_DATASET, SF3_VARIABLES, slugOf(SF3_DATASET), 2000,
        DECENNIAL_NOTES[SF3_DATASET] as string, fromIntake, key,
      );
      sf3 = parseDecennialSf3(sf.table);
      sources.push({
        year,
        dataset: `https://api.census.gov/data/${SF3_DATASET}`,
        variables: [...SF3_VARIABLES],
        retrieved: sf.held.retrieved,
        artifact: rel(join(sf.held.dir, sf.held.file)),
        sha256: sf.held.sha256,
      });
    }
  }

  const { towns, unjoined } = assembleDecennial(inputs, sf3, registry);
  writeWarehouse(
    'decennial-town.yaml',
    `# Decennial census 2000, 2010, 2020 by Vermont town: age bands, housing, seasonal homes,\n` +
      `# and (2000 only, from SF3) median household income in 1999 and poverty.\n` +
      `#\n` +
      `# Built by npm run econ:census -- --decennial from the hashed artifacts under\n` +
      `# intake/census/econ-*/. Do not hand-edit; re-run the import.\n` +
      `#\n` +
      `# Age bands: under5, a5_17, a18_34, a35_64, a65plus -- sums of the sex-by-age cells, and\n` +
      `# they add up to \`total\` in every row (the importer refuses a row where they do not).\n` +
      `# \`seasonal_vacant\` is "vacant, for seasonal, recreational, or occasional use": H005005\n` +
      `# (2000), H005006 (2010), H5_006N (2020) -- the code differs because the table does.\n` +
      `# SF3 (income, poverty) is a sample; its poverty_universe is not the SF1 population.\n` +
      `# \`geoid\` is the latest census's; \`geoid_by_year\` records the one each census used,\n` +
      `# because Ferrisburgh, Alburgh and Enosburgh were respelled and their GEOIDs changed.\n` +
      `# \`unjoined\` lists every county subdivision with no registry town, by name.\n`,
    {
      schema_version: '1.0',
      sources,
      towns,
      unjoined,
      extracted_by: RETRIEVED_BY,
    },
  );
  console.log(`  ${towns.length} towns joined to the registry`);
  console.log(`  ${unjoined.length} unjoined subdivision-years:`);
  for (const u of unjoined) console.log(`      ${u.year} ${u.geoid} ${u.name}`);
}


// --------------------------------------------------------------------------
// ACS 5-year
// --------------------------------------------------------------------------

const acsNote = (vintage: number) =>
  `${vintage - 4}-${vintage} American Community Survey 5-year estimates (vintage ${vintage}), Vermont ` +
  `county subdivisions: B01003 population, B19013 median household income, B17001 poverty, ` +
  `${vintage >= 2010 ? 'B19083 Gini index, ' : ''}B25004_006 vacant for seasonal use, B25001 housing ` +
  `units; each estimate with its margin of error. Dollar figures are in this vintage's own dollars.`;

/** Vintages already held in intake, for --from-intake. */
function heldAcsVintages(): number[] {
  return readdirSync(CENSUS_INTAKE)
    .map((d) => /^econ-(\d{4})-acs-acs5$/.exec(d)?.[1])
    .filter((v): v is string => v !== undefined)
    .map(Number)
    .sort((a, b) => a - b);
}

async function runAcs(fromIntake: boolean, key: string): Promise<void> {
  const registry = readRegistry();
  const inputs: AcsVintageInput[] = [];
  const sources: Array<Record<string, unknown>> = [];

  const fetchVintage = async (vintage: number) => {
    const dataset = `${vintage}/acs/acs5`;
    const variables = acsVariables(vintage);
    const { held, table } = await acquireTable(
      dataset, variables, slugOf(dataset), vintage, acsNote(vintage), fromIntake, key,
    );
    inputs.push({ vintage, towns: parseAcs(table, vintage), names: subdivisionNames(table) });
    sources.push({
      vintage,
      dataset: `https://api.census.gov/data/${dataset}`,
      variables,
      retrieved: held.retrieved,
      artifact: rel(join(held.dir, held.file)),
      sha256: held.sha256,
    });
    console.log(`  ACS ${vintage}: ${table.rows.length} county subdivisions`);
  };

  if (fromIntake) {
    for (const vintage of heldAcsVintages()) await fetchVintage(vintage);
  } else {
    // Walk forward until the Bureau has no such vintage. 2025 answers 404 today.
    for (let vintage = ACS_FIRST_VINTAGE; vintage <= new Date().getFullYear(); vintage++) {
      try {
        await fetchVintage(vintage);
      } catch (error) {
        if (error instanceof CensusApiError && error.status === 404 && inputs.length > 0) {
          console.log(`  ACS ${vintage}: not published (HTTP 404); the latest vintage is ${vintage - 1}.`);
          break;
        }
        throw error;
      }
    }
  }
  if (inputs.length === 0) throw new Error('No ACS vintage was retrieved.');

  const { towns, unjoined } = assembleAcs(inputs, registry);
  writeWarehouse(
    'acs5-town.yaml',
    `# American Community Survey 5-year estimates by Vermont town, vintages 2009 onward:\n` +
      `# population, median household income, poverty, Gini index, seasonal homes, housing units.\n` +
      `#\n` +
      `# Built by npm run econ:census -- --acs from the hashed artifacts under\n` +
      `# intake/census/econ-<vintage>-acs-acs5/. Do not hand-edit; re-run the import.\n` +
      `#\n` +
      `# A vintage V covers years V-4 to V. Every measure is {estimate, moe}. Census sentinels\n` +
      `# (-666666666, -999999999, -888888888, -222222222 ...) are never stored as numbers: the\n` +
      `# estimate is null with a blank_reason ('suppressed': too little sample; 'not_computed':\n` +
      `# not applicable, or the vintage does not publish it -- no Gini in 2009). A real estimate\n` +
      `# whose margin Census did not give keeps the estimate and has moe: null.\n` +
      `# Dollars are each vintage's own inflation-adjusted dollars.\n` +
      `# \`geoid\` is the latest vintage's; \`geoid_by_vintage\` has the one each vintage used\n` +
      `# (Alburgh from 2012, Enosburgh from 2013). Essex Junction city exists from vintage 2023.\n` +
      `# \`unjoined\` lists every county subdivision with no registry town, by name.\n`,
    {
      schema_version: '1.0',
      latest_vintage: Math.max(...inputs.map((i) => i.vintage)),
      sources,
      towns,
      unjoined,
      extracted_by: RETRIEVED_BY,
    },
  );
  const blanks = towns.reduce(
    (n, t) =>
      n +
      Object.values(t.vintages).reduce(
        (m, v) => m + Object.values(v).filter((x) => x.estimate === null).length,
        0,
      ),
    0,
  );
  console.log(`  ${towns.length} towns joined to the registry, ${inputs.length} vintages`);
  console.log(`  ${blanks} blank estimates (null with a blank_reason)`);
  console.log(`  ${unjoined.length} unjoined subdivision-vintages:`);
  const byName = new Map<string, number[]>();
  for (const u of unjoined) byName.set(u.name, [...(byName.get(u.name) ?? []), u.vintage]);
  for (const [name, vintages] of byName) console.log(`      ${name}: ${vintages.join(', ')}`);
}

// --------------------------------------------------------------------------
// household income brackets (2000 SF3 P052, ACS B19001)
// --------------------------------------------------------------------------

const BRACKETS_SF3_NOTE =
  '2000 Census Summary File 3 (the long-form sample), Vermont county subdivisions: households by ' +
  'household income in 1999, P052001 (total) and the 16 brackets P052002-P052017. Needed to combine ' +
  'towns: medians cannot be summed, the brackets can.';

const bracketsAcsNote = (vintage: number) =>
  `${vintage - 4}-${vintage} American Community Survey 5-year estimates (vintage ${vintage}), Vermont ` +
  `county subdivisions: B19001 households by household income, total and the 16 brackets, each ` +
  `estimate with its margin of error, in this vintage's own dollars. Needed to combine towns: ` +
  `medians cannot be summed, the brackets can.`;

const bracketsSlug = (dataset: string) => `econ-brackets-${dataset.replace(/\//g, '-')}`;

function heldBracketVintages(): number[] {
  return readdirSync(CENSUS_INTAKE)
    .map((d) => /^econ-brackets-(\d{4})-acs-acs5$/.exec(d)?.[1])
    .filter((v): v is string => v !== undefined)
    .map(Number)
    .sort((a, b) => a - b);
}

async function runBrackets(fromIntake: boolean, key: string): Promise<void> {
  const registry = readRegistry();
  const sources: Array<Record<string, unknown>> = [];
  const acsInputs: BracketsAcsInput[] = [];

  console.log(`Income brackets 2000 SF3 (${BRACKETS_SF3_DATASET}) ...`);
  const sf3Variables = sf3BracketVariables();
  const sf3 = await acquireTable(
    BRACKETS_SF3_DATASET, sf3Variables, bracketsSlug(BRACKETS_SF3_DATASET), 2000, BRACKETS_SF3_NOTE, fromIntake, key,
  );
  const decennial2000 = { towns: parseSf3Brackets(sf3.table), names: subdivisionNames(sf3.table) };
  sources.push({
    period: '2000',
    dataset: `https://api.census.gov/data/${BRACKETS_SF3_DATASET}`,
    variables: sf3Variables,
    retrieved: sf3.held.retrieved,
    artifact: rel(join(sf3.held.dir, sf3.held.file)),
    sha256: sf3.held.sha256,
  });
  console.log(`  ${sf3.table.rows.length} county subdivisions`);

  const fetchVintage = async (vintage: number) => {
    const dataset = `${vintage}/acs/acs5`;
    const variables = acsBracketVariables();
    const { held, table } = await acquireTable(
      dataset, variables, bracketsSlug(dataset), vintage, bracketsAcsNote(vintage), fromIntake, key,
    );
    acsInputs.push({ vintage, towns: parseAcsBrackets(table, vintage), names: subdivisionNames(table) });
    sources.push({
      period: `acs-${vintage}`,
      dataset: `https://api.census.gov/data/${dataset}`,
      variables,
      retrieved: held.retrieved,
      artifact: rel(join(held.dir, held.file)),
      sha256: held.sha256,
    });
    console.log(`  ACS ${vintage}: ${table.rows.length} county subdivisions`);
  };

  if (fromIntake) {
    for (const vintage of heldBracketVintages()) await fetchVintage(vintage);
  } else {
    for (let vintage = ACS_FIRST_VINTAGE; vintage <= new Date().getFullYear(); vintage++) {
      try {
        await fetchVintage(vintage);
      } catch (error) {
        if (error instanceof CensusApiError && error.status === 404 && acsInputs.length > 0) {
          console.log(`  ACS ${vintage}: not published (HTTP 404); the latest vintage is ${vintage - 1}.`);
          break;
        }
        throw error;
      }
    }
  }
  if (acsInputs.length === 0) throw new Error('No ACS vintage was retrieved.');

  const { towns, unjoined } = assembleBrackets({ decennial2000, acs: acsInputs }, registry);
  writeWarehouseCompact(
    'income-brackets-town.yaml',
    `# Households by household-income bracket, by Vermont town: 2000 census long form (SF3 P052,\n` +
      `# 1999 incomes) and every ACS 5-year vintage from 2009 (B19001, with margins of error).\n` +
      `#\n` +
      `# Built by npm run econ:census -- --brackets from the hashed artifacts under\n` +
      `# intake/census/econ-brackets-*/. Do not hand-edit; re-run the import.\n` +
      `#\n` +
      `# Why: a combined case (Granville-Hancock) has no median to sum. Sum these brackets across\n` +
      `# the towns, then interpolate the median inside the bracket holding the 50th-percentile\n` +
      `# household (tools/src/census/income-median.ts; sumMargins for the margin of a sum).\n` +
      `#\n` +
      `# \`bracket_bounds\` are the 16 brackets in table order, the same in SF3 and in every ACS\n` +
      `# vintage; each town's \`brackets\` list is in that order. Dollars are the data year's own:\n` +
      `# 1999 for SF3, each vintage's own year for ACS. Do not combine brackets across periods.\n` +
      `# ACS cells are {estimate, moe}. Census sentinels are never stored as numbers: the estimate\n` +
      `# is null with a blank_reason ('suppressed' or 'not_computed'); a real estimate whose margin\n` +
      `# Census did not give keeps the estimate and has moe: null.\n` +
      `# \`geoid_by_period\` records the GEOID each period used (Ferrisburgh, Alburgh, Enosburgh\n` +
      `# were respelled). \`unjoined\` lists every county subdivision with no registry town.\n`,
    {
      schema_version: '1.0',
      latest_vintage: Math.max(...acsInputs.map((i) => i.vintage)),
      bracket_bounds: ACS_INCOME_BRACKETS.map((b) => ({ lower: b.lower, upper: b.upper })),
      sources,
      towns,
      unjoined,
      extracted_by: RETRIEVED_BY,
    },
  );
  const blanks = towns.reduce(
    (n, t) =>
      n +
      Object.values(t.acs).reduce(
        (m, v) => m + [v.total, ...v.brackets].filter((x) => x.estimate === null).length,
        0,
      ),
    0,
  );
  console.log(`  ${towns.length} towns joined to the registry, 2000 + ${acsInputs.length} ACS vintages`);
  console.log(`  ${blanks} blank estimates (null with a blank_reason)`);
  console.log(`  ${unjoined.length} unjoined subdivision-periods:`);
  const byName = new Map<string, string[]>();
  for (const u of unjoined) byName.set(u.name, [...(byName.get(u.name) ?? []), u.period]);
  for (const [name, periods] of byName) console.log(`      ${name}: ${periods.join(', ')}`);
}

// --------------------------------------------------------------------------
// PEP yearly population
// --------------------------------------------------------------------------

const PEP_BASE = 'https://www2.census.gov/programs-surveys/popest/datasets';

/** The two intercensal files fetched here; the vintage-2025 file is already held. */
const PEP_FILES = [
  {
    file: 'sub-est00int.csv',
    url: `${PEP_BASE}/2000-2010/intercensal/cities/sub-est00int.csv`,
    fiscalYear: 2010,
    note:
      'Census Population Estimates Program, 2000-2010 intercensal estimates, all states (national file), ' +
      'county subdivisions and places. Only Vermont SUMLEV 061 rows (towns) are used, and only ' +
      'POPESTIMATE2000-POPESTIMATE2010.',
  },
  {
    file: 'sub-est2020int.csv',
    url: `${PEP_BASE}/2010-2020/intercensal/cities/sub-est2020int.csv`,
    fiscalYear: 2020,
    note:
      'Census Population Estimates Program, 2010-2020 intercensal estimates, all states (national file). ' +
      'Only Vermont SUMLEV 061 rows (towns) are used, and only POPESTIMATE2010-POPESTIMATE2019; the file ' +
      'has no 2020 estimate (CENSUS2020POP is a count and is not used).',
  },
] as const;

const PEP_HELD = { slug: 'pep2025', file: 'sub-est2025_50.csv' } as const;

async function runPep(fromIntake: boolean): Promise<void> {
  const registry = readRegistry();
  const inputs: PepFileInput[] = [];
  const sources: Array<Record<string, unknown>> = [];

  for (const f of PEP_FILES) {
    console.log(`PEP ${f.file} ...`);
    const held = await acquire({
      slug: `econ-pep-${f.file.replace(/\.csv$/, '')}`,
      file: f.file,
      fiscalYear: f.fiscalYear,
      url: f.url,
      mediaType: 'text/csv',
      documentType: 'spreadsheet',
      note: f.note,
      fromIntake,
      obtain: async () => {
        const response = await fetch(f.url);
        if (!response.ok) throw new Error(`${f.url} returned HTTP ${response.status}.`);
        return Buffer.from(await response.arrayBuffer());
      },
    });
    inputs.push({ file: f.file, text: held.buffer.toString('latin1') });
    sources.push({
      file: f.file,
      url: f.url,
      retrieved: held.retrieved,
      artifact: rel(join(held.dir, held.file)),
      sha256: held.sha256,
    });
  }

  // The 2020-2025 file belongs to `npm run census:import` and is read as held.
  const heldDir = join(CENSUS_INTAKE, PEP_HELD.slug);
  const heldPath = join(heldDir, PEP_HELD.file);
  const heldProv = readProvenance(heldDir)?.artifacts.find((a) => a.file === PEP_HELD.file) as
    | (Provenance['artifacts'][number] & { source_url?: string })
    | undefined;
  if (!existsSync(heldPath) || !heldProv) {
    throw new Error(`${rel(heldPath)} is not held. Run \`npm run census:import\` first.`);
  }
  const heldBytes = readFileSync(heldPath);
  if (sha256(heldBytes) !== heldProv.sha256) {
    throw new Error(`${rel(heldPath)} does not match its recorded hash. Raw artifacts are never edited.`);
  }
  inputs.push({ file: PEP_HELD.file, text: heldBytes.toString('latin1') });
  sources.push({
    file: PEP_HELD.file,
    url: heldProv.source_url,
    retrieved: heldProv.retrieved_date,
    artifact: rel(heldPath),
    sha256: heldProv.sha256,
  });

  const history = assemblePepHistory(inputs, registry);
  writeWarehouse(
    'pep-town-yearly.yaml',
    `# Yearly population estimates by Vermont town, 2000-2025, from the Census Population\n` +
      `# Estimates Program county-subdivision files (SUMLEV 061).\n` +
      `#\n` +
      `# Built by npm run econ:census -- --pep from the hashed files under intake/census/.\n` +
      `# Do not hand-edit; re-run the import.\n` +
      `#\n` +
      `# MODELLED ESTIMATES, not counts: none equals a decennial census figure. Where two files\n` +
      `# cover one year the later file wins; \`year_sources\` says which file each year came from.\n` +
      `# \`unjoined\` lists every subdivision with no registry town, by name and file.\n`,
    {
      schema_version: '1.0',
      sources,
      year_sources: history.year_sources,
      source_exceptions: history.source_exceptions,
      towns: history.towns,
      unjoined: history.unjoined,
      series_notes: history.series_notes,
      extracted_by: RETRIEVED_BY,
    },
  );
  const years = Object.keys(history.year_sources);
  console.log(`  ${history.towns.length} towns joined, years ${years[0]}-${years[years.length - 1]} (${years.length} years)`);
  console.log(`  ${history.source_exceptions.length} town-years from a file other than the year's file`);
  console.log(`  ${history.unjoined.length} unjoined subdivision-files:`);
  const byName = new Map<string, string[]>();
  for (const u of history.unjoined) byName.set(u.name, [...(byName.get(u.name) ?? []), u.file]);
  for (const [name, fs] of byName) console.log(`      ${name}: ${fs.join(', ')}`);
}

// --------------------------------------------------------------------------

async function main(): Promise<number> {
  const args = new Set(process.argv.slice(2));
  const fromIntake = args.has('--from-intake');
  const known = new Set(['--decennial', '--acs', '--pep', '--brackets', '--from-intake']);
  for (const a of args) {
    if (!known.has(a)) {
      console.error(`Unknown flag ${a}. Flags: ${[...known].join(' ')}`);
      return 1;
    }
  }
  const any = args.has('--decennial') || args.has('--acs') || args.has('--pep') || args.has('--brackets');
  const want = (flag: string) => !any || args.has(flag);

  const key = process.env['CENSUS_API_KEY'] ?? '';
  if (!fromIntake && !key && (want('--decennial') || want('--acs') || want('--brackets'))) {
    console.error(
      'CENSUS_API_KEY is not set. The Census API needs a key for county-subdivision queries. ' +
        'Load it with `set -a; . /workspace/.env; set +a` (never echo it), or use --from-intake.',
    );
    return 1;
  }

  try {
    if (want('--decennial')) await runDecennial(fromIntake, key);
    if (want('--acs')) await runAcs(fromIntake, key);
    if (want('--brackets')) await runBrackets(fromIntake, key);
    if (want('--pep')) await runPep(fromIntake);
  } catch (error) {
    console.error(error instanceof Error ? error.message.split(key || '\u0000').join('REDACTED') : error);
    return 1;
  }
  return 0;
}

process.exit(await main());
