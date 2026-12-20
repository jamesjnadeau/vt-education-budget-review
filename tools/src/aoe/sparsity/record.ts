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

import { join } from 'node:path';

import type { SparsityRecord, SparsityTown, SparsityUnmatched } from '@vt-budget/model';

import { PATHS } from '../../paths.ts';
import type { RegistryEntity } from '../../registry/types.ts';
import type { JoinedMunicipality } from './parse.ts';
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
