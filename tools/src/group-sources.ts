/**
 * `registry/group-sources.yaml`: where each merger study group's information is posted.
 * Schema: schemas/group-sources-1.0.schema.json. Design:
 * docs/superpowers/specs/2026-12-06-group-sources-design.md.
 */
import { readFileSync } from 'node:fs';

import { parse as parseYaml } from 'yaml';

export interface GroupSite {
  url: string;
  owner: string;
  districts: string[];
  listed_by: string;
  verified: boolean;
  verified_date?: string;
  verified_by?: string;
  note?: string;
}

export interface GroupSourceDocument {
  id: string;
  publisher: string;
  title: string;
  url: string;
  published_date: string;
  retrieved_date: string;
  retrieved_by: string;
  note?: string;
}

export interface GroupSourcesDoc {
  schema_version: '1.0';
  documents: GroupSourceDocument[];
  groups: { group: number; sites: GroupSite[] }[];
}

export const EMPTY_GROUP_SOURCES: GroupSourcesDoc = { schema_version: '1.0', documents: [], groups: [] };

/** The parsed file, or the empty document when it does not exist. */
export function readGroupSources(path: string): GroupSourcesDoc {
  try {
    return parseYaml(readFileSync(path, 'utf8')) as GroupSourcesDoc;
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return { ...EMPTY_GROUP_SOURCES, documents: [], groups: [] };
    throw error;
  }
}
