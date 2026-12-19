/**
 * Which workbook in an intake/tax-rates/fy<YEAR>/ folder is the current one.
 *
 * The Department of Taxes sometimes re-issues a year's rate table (FY2027 on
 * 2026-12-07). A raw artifact is never deleted: the re-issue goes in beside the
 * original, and its provenance entry names the original in `supersedes`
 * (schemas/provenance-1.0.schema.json: "The earlier file stays in the repo").
 * The current workbook is the one no other artifact supersedes; there must be
 * exactly one.
 */

import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

import { parse as parseYaml } from 'yaml';

interface Artifact {
  readonly file?: string;
  readonly supersedes?: string | null;
}

export function currentWorkbook(dir: string): string {
  const provenance = join(dir, 'provenance.yaml');
  const artifacts: Artifact[] = existsSync(provenance)
    ? ((parseYaml(readFileSync(provenance, 'utf8')) as { artifacts?: Artifact[] } | null)?.artifacts ?? [])
    : [];
  const superseded = new Set(artifacts.map((a) => a.supersedes).filter((s): s is string => typeof s === 'string'));
  const books = readdirSync(dir)
    .filter((n) => /\.xlsx$/i.test(n) && !superseded.has(n))
    .sort();
  if (books.length !== 1) {
    throw new Error(
      `${dir} holds ${books.length} current workbooks; expected exactly one. ` +
        `A re-issued table names the file it replaces in provenance.yaml (supersedes).`,
    );
  }
  return join(dir, books[0] as string);
}
