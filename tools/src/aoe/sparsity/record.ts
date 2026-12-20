/**
 * The warehouse record for the AOE sparsity workbook
 * (`warehouse/aoe-sparsity/sbe-2025.yaml`): every municipality's July 1
 * population estimates and land area from the workbook, plus its water area
 * from the Census 2023 Gazetteer, keyed by registry town entity.
 *
 * One entry per registry town the workbook has a row for, plus one per
 * incorporated village (`SPARSITY_VILLAGES`) carrying its town's figures with
 * `part_of`. A workbook municipality no registry town matches is kept in
 * `not_matched` with the reason (only Warren's gore), never dropped.
 */

import { createHash } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { basename, dirname, join } from 'node:path';

import type { SparsityRecord, SparsityTown, SparsityUnmatched } from '@vt-budget/model';
import { parse as parseYaml, stringify as stringifyYaml } from 'yaml';

import { parseGazetteer } from '../../census/gazetteer.ts';
import { PATHS, rel } from '../../paths.ts';
import { readRegistry } from '../../registry/store.ts';
import type { RegistryEntity } from '../../registry/types.ts';
import { readAllSheetRows } from '../adm/xlsx.ts';
import { censusVintage, joinWater, parseCensusPopEstimates, type JoinedMunicipality } from './parse.ts';
import { municipalityFor, SPARSITY_VILLAGES } from './towns.ts';

export const SPARSITY_INTAKE_DIR = join(PATHS.intake, 'sbe', '2025-10-10-schools-sparsity-pop-density');
export const SPARSITY_XLSX = join(SPARSITY_INTAKE_DIR, 'edu-sbe-schools-sparsity-pop-density-2025.xlsx');
export const SPARSITY_GAZETTEER = join(PATHS.intake, 'census', 'fy2023', '2023_gaz_cousubs_50.txt');
export const SPARSITY_RECORD_PATH = join(PATHS.warehouse, 'aoe-sparsity', 'sbe-2025.yaml');
export const GAZETTEER_VINTAGE = '2023 Census Gazetteer, county subdivisions';

export interface RecordHead {
  readonly source: string;
  readonly document_date: string;
  readonly census_vintage: number;
}

/** Registry town entities that are places (reporting buckets such as UNKNOWN are not). */
export function registryTownEntities(registry: ReadonlyMap<string, RegistryEntity>): string[] {
  return [...registry.values()]
    .filter((e) => e.type === 'town' && !e.reporting_only)
    .map((e) => e.slug)
    .sort();
}

const UNMATCHED_REASON: Readonly<Record<string, string>> = {
  "Warren's gore":
    "No registry town is named Warren's Gore. The registry's WARRENS GRANT is not matched to it by guess: " +
    "Vermont also has a Warner's Grant (tools/src/census/gazetteer.ts keeps the same pair apart).",
};

export function buildSparsityRecord(
  rows: readonly JoinedMunicipality[],
  head: RecordHead,
  waterSource: SparsityRecord['water_source'],
  registryTowns: readonly string[],
): SparsityRecord {
  const first = rows[0];
  if (!first) throw new Error('AOE sparsity: no municipality rows.');
  const years = Object.keys(first.population);
  for (const r of rows) {
    const ys = Object.keys(r.population);
    if (ys.length !== years.length || ys.some((y, i) => y !== years[i])) {
      throw new Error(`AOE sparsity: ${r.municipality} has population years ${ys.join(', ')}, not ${years.join(', ')}.`);
    }
  }

  const byName = new Map(rows.map((r) => [r.municipality, r]));
  const names = new Set(byName.keys());
  const claimedBy = new Map<string, string>();
  const towns: SparsityTown[] = [];
  for (const entity of [...registryTowns].sort()) {
    const name = municipalityFor(entity, names);
    if (name === null) continue;
    const r = byName.get(name) as JoinedMunicipality;
    const village = SPARSITY_VILLAGES[entity] !== undefined;
    if (!village) {
      const other = claimedBy.get(name);
      if (other) throw new Error(`AOE sparsity: ${name} is claimed by both ${other} and ${entity}.`);
      claimedBy.set(name, entity);
    }
    towns.push({
      entity,
      municipality: r.municipality,
      geographic_area: r.geographic_area,
      population: { ...r.population },
      land_sq_mi: r.land_sq_mi,
      water_sq_mi: r.water_sq_mi,
      ...(village ? { part_of: r.municipality } : {}),
    });
  }

  const carried = new Set(towns.map((t) => t.municipality));
  const not_matched: SparsityUnmatched[] = rows
    .filter((r) => !carried.has(r.municipality))
    .map((r) => ({
      municipality: r.municipality,
      geographic_area: r.geographic_area,
      population: { ...r.population },
      land_sq_mi: r.land_sq_mi,
      water_sq_mi: r.water_sq_mi,
      reason:
        UNMATCHED_REASON[r.municipality] ??
        `No registry town matches "${r.municipality}". Resolve by hand in tools/src/aoe/sparsity/towns.ts.`,
    }));

  return {
    schema_version: '1.0',
    source: head.source,
    document_date: head.document_date,
    census_vintage: head.census_vintage,
    area_measure: 'aland_plus_awater',
    water_source: { ...waterSource },
    population_years: years.map(Number),
    towns,
    not_matched,
  };
}

export interface ProvenanceArtifact {
  readonly file: string;
  readonly sha256: string;
  readonly retrieved_by: string;
  readonly published_date?: string | null;
}

/**
 * Checks `file` against the sha256 its folder's provenance.yaml records and
 * returns that entry. Throws when there is no entry or the bytes differ: a raw
 * artifact is never edited, so a mismatch means the file changed after it was
 * recorded, and the import must not run on it.
 */
export function verifyArtifactHash(file: string): ProvenanceArtifact {
  const provenance = join(dirname(file), 'provenance.yaml');
  const data = existsSync(provenance)
    ? (parseYaml(readFileSync(provenance, 'utf8')) as { artifacts?: Partial<ProvenanceArtifact>[] })
    : {};
  const entry = data.artifacts?.find((a) => a.file === basename(file));
  if (!entry?.sha256 || !entry.retrieved_by) {
    throw new Error(`${basename(file)} has no provenance entry with a sha256 and retrieved_by in ${provenance}.`);
  }
  const actual = createHash('sha256').update(readFileSync(file)).digest('hex');
  if (actual !== entry.sha256) {
    throw new Error(
      `${basename(file)} does not match the sha256 in its provenance (${entry.sha256}; the file is ${actual}). ` +
        `A raw artifact is never edited, so a mismatch means the file changed after it was recorded.`,
    );
  }
  return entry as ProvenanceArtifact;
}

/**
 * Reads the hashed artifacts and builds the record. Both hashes are checked
 * before either file is parsed.
 */
export async function importSparsity(
  paths: { readonly xlsx: string; readonly gazetteer: string } = { xlsx: SPARSITY_XLSX, gazetteer: SPARSITY_GAZETTEER },
): Promise<SparsityRecord> {
  const workbook = verifyArtifactHash(paths.xlsx);
  const gazetteer = verifyArtifactHash(paths.gazetteer);
  if (!workbook.published_date) throw new Error(`${rel(paths.xlsx)}: provenance has no published_date.`);

  const sheets = await readAllSheetRows(paths.xlsx);
  const rows = joinWater(parseCensusPopEstimates(sheets), parseGazetteer(readFileSync(paths.gazetteer, 'utf8')));
  return buildSparsityRecord(
    rows,
    { source: rel(paths.xlsx), document_date: String(workbook.published_date), census_vintage: censusVintage(sheets) },
    { file: rel(paths.gazetteer), sha256: gazetteer.sha256, vintage: GAZETTEER_VINTAGE },
    registryTownEntities(readRegistry()),
  );
}

const HEADER = [
  "AOE's \"Schools Sparsity and Population Density 2025\" (State Board of Education, 2025-10-10):",
  'every municipality\'s July 1 population estimates (Census Vintage 2024) and land area, plus',
  'water area from the Census 2023 Gazetteer, keyed by registry town entity. A sparsity density',
  'divides by land + water (sparsityArea in model/src/population-density.ts; owner ruling Q43).',
  'Villages carry their whole town\'s figures and say so in part_of.',
  '',
  'Transcribed by npm run sparsity:import. Do not hand-edit: re-run the import instead, so the',
  'record always matches the hashed artifacts.',
];

/** The exact text `npm run sparsity:import` writes. */
export function renderSparsityRecord(record: SparsityRecord): string {
  const head = HEADER.map((l) => (l ? `# ${l}` : '#')).join('\n');
  return `${head}\n${stringifyYaml(record, { lineWidth: 88, aliasDuplicateObjects: false })}`;
}

/**
 * The record as the import wrote it, for readers (the build's combiner data); null when the file
 * is missing. Never re-derives anything: `npm run validate` checks the file against its schema.
 */
export function loadSparsityRecord(path: string = SPARSITY_RECORD_PATH): SparsityRecord | null {
  if (!existsSync(path)) return null;
  return parseYaml(readFileSync(path, 'utf8')) as SparsityRecord;
}
