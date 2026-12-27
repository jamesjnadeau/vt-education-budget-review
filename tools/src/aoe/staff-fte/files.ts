/**
 * File-level helpers for the staff FTE import: the hash check and the exact
 * bytes written to the warehouse. Kept out of the CLI so tests can reach them.
 */

import { createHash } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { basename, dirname, join } from 'node:path';

import { Document, isMap, isPair, isScalar, isSeq, parse as parseYaml, visit } from 'yaml';

import type { StaffFteRecord } from './record.ts';

export interface ProvenanceArtifact {
  readonly file?: string;
  readonly retrieved_by?: string;
  readonly sha256?: string;
}

export function provenanceEntry(file: string): ProvenanceArtifact | null {
  const provenance = join(dirname(file), 'provenance.yaml');
  if (!existsSync(provenance)) return null;
  const data = parseYaml(readFileSync(provenance, 'utf8')) as { artifacts?: ProvenanceArtifact[] };
  return data.artifacts?.find((a) => a.file === basename(file)) ?? null;
}

/** Throws unless the file's sha256 equals the one in its provenance entry. */
export function verifyArtifactHash(file: string): void {
  const entry = provenanceEntry(file);
  if (!entry?.sha256) {
    throw new Error(`${file} has no provenance entry with a sha256. Record the artifact first.`);
  }
  const actual = createHash('sha256').update(readFileSync(file)).digest('hex');
  if (entry.sha256 !== actual) {
    throw new Error(
      `${file} does not match the sha256 in its provenance. A raw artifact is never ` +
        `edited, so a mismatch means the file changed after it was recorded.`,
    );
  }
}

export function renderRecord(record: StaffFteRecord): string {
  const header =
    `# AOE Teacher and Staff FTE Report, school year ${record.school_year_as_published} (FY${record.fiscal_year}).\n` +
    `#\n` +
    `# Transcribed from tab ${record.sheet} of ${record.source}\n` +
    `# by npm run staff-fte:import. Do not hand-edit: re-run the import instead, so the\n` +
    `# record always matches the hashed artifact.\n` +
    `#\n` +
    `# One line per organization, job function and staff category, as AOE printed it.\n` +
    `# total_fte counts every line; staff_fte leaves out categories 601, 602 and 605.\n` +
    `# Salary and benefits are the dollars for the whole line, not per person. Lines\n` +
    `# that look wrong are kept and named under discrepancies.`;
  // Each staff line goes on one row of the file, and so does each list of sheet rows;
  // otherwise a year runs to 60,000 lines.
  const doc = new Document(record);
  visit(doc, {
    Seq(_key, node) {
      if (node.items.every((i) => isScalar(i) && typeof i.value === 'number')) node.flow = true;
    },
    Map(_key, node, path) {
      const parent = path[path.length - 1];
      const pair = path[path.length - 2];
      if (isSeq(parent) && isPair(pair) && isScalar(pair.key) && pair.key.value === 'lines' && isMap(node)) {
        node.flow = true;
      }
    },
  });
  return `${header}\n${doc.toString({ lineWidth: 0 })}`;
}
