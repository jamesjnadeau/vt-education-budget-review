/**
 * The FY2026 district sparsity weights, worked out two ways: dividing each
 * district's people by its land only, and by its land plus water. Beside each,
 * the weight the Agency of Education actually applied. Published at
 * /methodology/sparsity-weights/ (site/src/generated/sparsity-weights.json).
 *
 *   warehouse/aoe-sparsity/sbe-2025.yaml   July 1 population, land (AOE file), water (Census 2023 Gazetteer)
 *   warehouse/aoe-weighting/fy2026.yaml    each district's towns, long-term ADM and sparsity amount
 *   model/parameters/fy2026.yaml           the § 4010(d)(4) band weights (verified)
 *
 * Every density goes through `bandCheck` (and so through `sparsityArea` for
 * land + water), so this table and the band-check tests can never disagree.
 * Districts stay in entity order: the page sorts by name and never by size of
 * any figure.
 */

import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { parse as parseYaml } from 'yaml';

import { densityYearFor, type ParameterSet, type SparsityRecord } from '@vt-budget/model';

import { PATHS, REPO_ROOT, rel } from '../../paths.ts';
import type { Fy26Record } from '../weighting/record.ts';
import { bandCheck, nearestWeight, weightForDensity } from './band-check.ts';
import { SPARSITY_INTAKE_DIR, SPARSITY_RECORD_PATH } from './record.ts';
import { weightingPath } from '../weighting/record.ts';

export interface SparsityWeightRow {
  readonly district: string;
  /** The district's town entities, in AOE's row order, each once. */
  readonly towns: readonly string[];
  /** July 1 people in the population year, each municipality counted once. */
  readonly population: number;
  readonly land_sq_mi: number;
  readonly water_sq_mi: number;
  readonly density_land: number;
  readonly density_land_and_water: number;
  readonly weight_land: number;
  readonly weight_land_and_water: number;
  /** AOE's weight: its sparsity amount over its long-term ADM, to the nearest band. */
  readonly weight_state: number;
  readonly weight_state_exact: number;
  readonly lt_adm: number;
  readonly ltwadm_published: number;
  /** True when any of the three weights differs from the others. */
  readonly differs: boolean;
  readonly note: string;
}

export interface ChangedDistrict {
  readonly district: string;
  readonly density_land: number;
  readonly density_land_and_water: number;
  readonly weight_land: number;
  readonly weight_land_and_water: number;
  readonly weight_state: number;
  /** (land + water weight − land weight) × long-term ADM. */
  readonly extra_weighted_pupils: number;
  /** That, as a percent of the district's published LTWADM. */
  readonly extra_pct_of_ltwadm: number;
}

export interface SparsityBand {
  readonly parameter: string | null;
  readonly weight: number;
  /** Lower bound, inclusive (null = from 0). */
  readonly min: number | null;
  /** Upper bound, exclusive (null = no top). */
  readonly max: number | null;
  readonly statute: string | null;
  readonly source_url: string | null;
}

export interface SourceRef {
  readonly path: string;
  readonly url: string | null;
  readonly title: string | null;
  readonly published: string | null;
  readonly sha256: string | null;
}

export interface SparsityWeightsPublication {
  readonly generated: string;
  readonly fiscal_year: number;
  readonly population_year: number;
  readonly census_vintage: number;
  readonly sources: {
    readonly aoe_file: SourceRef;
    readonly guidance: SourceRef;
    readonly water: { readonly path: string; readonly vintage: string; readonly sha256: string };
    readonly weighting: { readonly path: string };
    readonly record: { readonly path: string };
    readonly statute: { readonly statute: string; readonly url: string; readonly quote: string; readonly path: string };
  };
  readonly bands: readonly SparsityBand[];
  readonly counts: {
    readonly districts: number;
    readonly same_as_state_land: number;
    readonly same_as_state_land_and_water: number;
    readonly water_changes_weight: number;
    readonly neither_matches_state: number;
  };
  readonly changed: readonly ChangedDistrict[];
  readonly extra_weighted_pupils_total: number;
  readonly statewide_lt_adm: number;
  readonly not_compared: readonly string[];
  readonly rows: readonly SparsityWeightRow[];
}

/** The plain marker for one district: how its land, land + water and State weights compare. */
export function weightNote(land: number, landAndWater: number, state: number): string {
  const water = land !== landAndWater ? 'Counting water changes the weight. ' : '';
  if (land === landAndWater && land === state) return 'Same weight all three ways.';
  if (landAndWater === state) return `${water}The State's weight matches land and water.`;
  if (land === state) return `${water}The State's weight matches land only.`;
  return `${water}Neither way gives the State's weight.`;
}

const BAND_KEYS = [
  ['weights.sparsity.density_under_36', null, 36],
  ['weights.sparsity.density_36_to_55', 36, 55],
  ['weights.sparsity.density_55_to_100', 55, 100],
] as const;

function bandsFrom(parameters: ParameterSet): SparsityBand[] {
  const bands: SparsityBand[] = BAND_KEYS.map(([key, min, max]) => {
    const p = parameters.parameters.get(key);
    if (!p || typeof p.value !== 'number') throw new Error(`${key} is missing from the FY${parameters.fiscal_year} parameters.`);
    if (!p.citation.verified) throw new Error(`${key} is not verified; the table will not publish an unverified weight.`);
    // band-check.ts carries the same weights; a parameter change must reach both.
    const mid = min === null ? 0 : min;
    if (weightForDensity(mid) !== p.value) {
      throw new Error(`${key} is ${p.value} in the parameters but band-check.ts gives ${weightForDensity(mid)}.`);
    }
    return { parameter: key, weight: p.value, min, max, statute: p.citation.statute, source_url: p.citation.source_url };
  });
  bands.push({ parameter: null, weight: 0, min: 100, max: null, statute: null, source_url: null });
  return bands;
}

interface ProvenanceFile {
  artifacts: Array<{ file: string; source_url?: string; title?: string; published_date?: string; sha256?: string; note?: string }>;
}

function provenanceRef(dir: string, file: string, published: string | null = null): SourceRef {
  const prov = parseYaml(readFileSync(join(dir, 'provenance.yaml'), 'utf8')) as ProvenanceFile;
  const a = prov.artifacts.find((x) => x.file === file);
  if (!a) throw new Error(`${rel(dir)}/provenance.yaml has no artifact ${file}.`);
  return {
    path: rel(join(dir, file)),
    url: a.source_url ?? null,
    title: a.title ?? null,
    published: a.published_date ?? published,
    sha256: a.sha256 ?? null,
  };
}

export const GUIDANCE_DIR = join(PATHS.intake, 'aoe-guidance', 'ltwadm-calculation-steps');
/** The statute snapshot the FY2026 weights were verified against. */
export const STATUTE_4010 = join(REPO_ROOT, 'model', 'statute', '2026-11-29', '16-vsa-4010.txt');

/** § 4010(d)(4)'s own words for what the density measures, read from the statute snapshot. */
function landAreaSentence(): string {
  const text = readFileSync(STATUTE_4010, 'utf8').replace(/\s+/g, ' ');
  const m = /Each pupil included in long-term membership residing in a low population density school district, measured by the number of persons per square mile residing within the land area of the geographic boundaries of the district as of July 1 of the year of determination/.exec(text);
  if (!m) throw new Error(`${rel(STATUTE_4010)} no longer holds the § 4010(d)(4) "land area" sentence.`);
  return m[0];
}

export function buildSparsityWeights(input: {
  readonly record: SparsityRecord;
  readonly weighting: Fy26Record;
  readonly parameters: ParameterSet;
  readonly generated: string;
}): SparsityWeightsPublication {
  const { record, weighting, parameters } = input;
  if (weighting.fiscal_year !== 2026) throw new Error('The sparsity weights table is built for FY2026 only.');
  const year = densityYearFor(weighting.fiscal_year);
  const bands = bandsFrom(parameters);
  const land = bandCheck(record, weighting, year, { area: 'land' });
  const both = bandCheck(record, weighting, year, { area: 'land_plus_water' });

  const ltwadmOf = new Map(weighting.districts.map((d) => [d.entity, d.ltwadm_published]));
  const ltAdmOf = new Map(weighting.districts.map((d) => [d.entity, d.rows.reduce((a, r) => a + r.lt_adm, 0)]));

  const rows: SparsityWeightRow[] = Object.keys(both.parts)
    .sort()
    .map((entity) => {
      const p = both.parts[entity]!;
      const dl = land.density[entity]!;
      const dw = both.density[entity]!;
      const wl = weightForDensity(dl);
      const ww = weightForDensity(dw);
      const ws = nearestWeight(p.implied);
      return {
        district: entity,
        towns: p.towns,
        population: p.people,
        land_sq_mi: p.land_sq_mi,
        water_sq_mi: p.water_sq_mi,
        density_land: dl,
        density_land_and_water: dw,
        weight_land: wl,
        weight_land_and_water: ww,
        weight_state: ws,
        weight_state_exact: p.implied,
        lt_adm: ltAdmOf.get(entity)!,
        ltwadm_published: ltwadmOf.get(entity)!,
        differs: !(wl === ww && wl === ws),
        note: weightNote(wl, ww, ws),
      };
    });

  const changed: ChangedDistrict[] = rows
    .filter((r) => r.weight_land !== r.weight_land_and_water)
    .map((r) => {
      const extra = (r.weight_land_and_water - r.weight_land) * r.lt_adm;
      return {
        district: r.district,
        density_land: r.density_land,
        density_land_and_water: r.density_land_and_water,
        weight_land: r.weight_land,
        weight_land_and_water: r.weight_land_and_water,
        weight_state: r.weight_state,
        extra_weighted_pupils: extra,
        extra_pct_of_ltwadm: (100 * extra) / r.ltwadm_published,
      };
    });

  const water = record.water_source;
  return {
    generated: input.generated,
    fiscal_year: weighting.fiscal_year,
    population_year: year,
    census_vintage: record.census_vintage,
    sources: {
      aoe_file: provenanceRef(SPARSITY_INTAKE_DIR, 'edu-sbe-schools-sparsity-pop-density-2025.xlsx'),
      // The guide's own date is in its provenance note ("issued August 22, 2024"), not a field.
      guidance: provenanceRef(GUIDANCE_DIR, 'edu-calculation-steps-for-long-term-weighted-average-daily-membership.pdf', '2024-08-22'),
      water: { path: water.file, vintage: water.vintage, sha256: water.sha256 },
      weighting: { path: rel(weightingPath(2026)) },
      record: { path: rel(SPARSITY_RECORD_PATH) },
      statute: {
        statute: '16 V.S.A. § 4010(d)(4)',
        url: bands[0]!.source_url ?? 'https://legislature.vermont.gov/statutes/section/16/133/04010',
        quote: landAreaSentence(),
        path: rel(STATUTE_4010),
      },
    },
    bands,
    counts: {
      districts: rows.length,
      same_as_state_land: rows.filter((r) => r.weight_land === r.weight_state).length,
      same_as_state_land_and_water: rows.filter((r) => r.weight_land_and_water === r.weight_state).length,
      water_changes_weight: changed.length,
      neither_matches_state: rows.filter((r) => r.weight_land !== r.weight_state && r.weight_land_and_water !== r.weight_state).length,
    },
    changed,
    extra_weighted_pupils_total: changed.reduce((a, c) => a + c.extra_weighted_pupils, 0),
    statewide_lt_adm: [...ltAdmOf.values()].reduce((a, b) => a + b, 0),
    not_compared: [...both.notCompared].sort(),
    rows,
  };
}
