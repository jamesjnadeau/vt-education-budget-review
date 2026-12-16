/**
 * The warehouse record for the BEA state and local price series, and the
 * loader the rest of the tools use to read it back.
 *
 * The record type itself lives in the model package (`DeflatorRecord`), because
 * the pure deflator functions read it. The file adds three bookkeeping fields
 * the model does not need: `schema_version`, `extracted_by`, `extracted_date`.
 */

import { createHash } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { basename, dirname, join } from 'node:path';

import type { DeflatorRecord } from '@vt-budget/model';
import { parse as parseYaml } from 'yaml';

import { PATHS } from '../paths.ts';
import { SERIES_ID, type ParsedDeflator } from './parse.ts';

export const CREDIT = 'Source: U.S. Bureau of Economic Analysis';

export interface DeflatorFile extends DeflatorRecord {
  readonly schema_version: '1.0';
  readonly extracted_by: string;
  readonly extracted_date: string;
}

export interface BuildOptions {
  readonly source: string;
  readonly released: string;
  readonly extracted_by: string;
  readonly extracted_date: string;
}

export function deflatorPath(): string {
  return join(PATHS.warehouse, 'bea-deflator', 'state-local-deflator.yaml');
}

export function buildDeflatorRecord(parsed: ParsedDeflator, opts: BuildOptions): DeflatorFile {
  if (parsed.seriesId !== SERIES_ID) {
    throw new Error(`Expected BEA series ${SERIES_ID} but got ${parsed.seriesId}.`);
  }
  return {
    schema_version: '1.0',
    source: opts.source,
    series: {
      id: parsed.seriesId,
      table: 'NIPA Table 1.1.9, line 26',
      name: 'Implicit price deflator, state and local government consumption expenditures and gross investment',
      base: '2017=100',
    },
    released: opts.released,
    credit: CREDIT,
    extracted_by: opts.extracted_by,
    extracted_date: opts.extracted_date,
    quarters: { ...parsed.quarters },
  };
}

export function loadDeflatorRecord(): DeflatorRecord {
  return parseYaml(readFileSync(deflatorPath(), 'utf8')) as DeflatorRecord;
}

export interface ProvenanceArtifact {
  readonly file?: string;
  readonly retrieved_by?: string;
  readonly sha256?: string;
}

/**
 * Checks `file` against the sha256 in the provenance.yaml beside it and returns
 * its entry. Throws when there is no entry (with a sha256 and retrieved_by) or
 * when the bytes differ: a raw artifact is never edited.
 */
export function verifyArtifactHash(file: string, relPath: string = file): ProvenanceArtifact {
  const provenance = join(dirname(file), 'provenance.yaml');
  const data = existsSync(provenance)
    ? (parseYaml(readFileSync(provenance, 'utf8')) as { artifacts?: ProvenanceArtifact[] })
    : {};
  const entry = data.artifacts?.find((a) => a.file === basename(file));
  if (!entry?.sha256 || !entry.retrieved_by) {
    throw new Error(`${relPath} has no provenance entry with a sha256 and retrieved_by. Record the artifact first.`);
  }
  const actual = createHash('sha256').update(readFileSync(file)).digest('hex');
  if (entry.sha256 !== actual) {
    throw new Error(
      `${relPath} does not match the sha256 in its provenance. A raw artifact is never ` +
        `edited, so a mismatch means the file changed after it was recorded.`,
    );
  }
  return entry;
}
