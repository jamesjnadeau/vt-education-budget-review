/**
 * The list of every source document the site is built from.
 *
 * Two places record where a document came from, and this reads both so the
 * /admin/coverage/ page can show the whole list in one place:
 *
 *   intake/<dir>/.../provenance.yaml   one record per raw file we saved (a
 *                                       `sourced` record; `derived` ones are
 *                                       things we computed, not documents)
 *   model/statute/<date>/*.txt         statute and act text, whose header
 *                                       carries CITATION / SOURCE / RETRIEVED
 *
 * Nothing here is typed by hand per document. A file only shows up if its
 * provenance record exists, which is the same record CI already requires.
 */

import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { join, relative, sep } from 'node:path';

import { parse as parseYaml } from 'yaml';

import { walkFiles } from './fs-walk.ts';
import { PATHS, REPO_ROOT } from './paths.ts';
import type { RegistryEntity } from './registry/types.ts';

export interface SourceDocument {
  /** Repo-relative path of the saved file, e.g. `intake/su-barre/fy2025/budget.pdf`. */
  readonly path: string;
  readonly file: string;
  /** The published title when the record has one; otherwise null (show the file name). */
  readonly title: string | null;
  readonly publisher: string | null;
  /** The supervisory union (or school) this document is about, when it is about one. */
  readonly entityName: string | null;
  readonly fiscalYear: number | null;
  readonly documentType: string;
  readonly retrievedDate: string | null;
  readonly publishedDate: string | null;
  /** Where the file was fetched from; null when it came by email or in person. */
  readonly sourceUrl: string | null;
  /** The publisher's web page for the document, when different from `sourceUrl`. */
  readonly documentPage: string | null;
  readonly retrievalMethod: string;
  /** False when the repo records the file but deliberately does not keep a copy. */
  readonly heldInRepo: boolean;
}

export interface SourceGroup {
  readonly id: string;
  readonly label: string;
  readonly documents: readonly SourceDocument[];
}

export interface SourceDocumentsReport {
  readonly generated: string;
  readonly totals: { readonly documents: number; readonly groups: number };
  readonly groups: readonly SourceGroup[];
}

interface ProvenanceArtifact {
  file: string;
  source_url?: string | null;
  retrieved_date?: string | Date | null;
  retrieval_method?: string;
  document_type?: string | null;
  publisher?: string | null;
  title?: string | null;
  published_date?: string | Date | null;
  document_page?: string | null;
  held_in_repo?: boolean;
}

interface ProvenanceFile {
  kind?: 'sourced' | 'derived';
  entity?: string;
  fiscal_year?: number;
  artifacts?: ProvenanceArtifact[];
}

/** Public names for the intake folders that are not a supervisory union. */
const GROUP_LABELS: ReadonlyArray<{ test: RegExp; id: string; label: string }> = [
  { test: /^aoe-/, id: 'aoe', label: 'Agency of Education (AOE)' },
  { test: /^tax-rates/, id: 'tax', label: 'Department of Taxes' },
  { test: /^vt-legislature$/, id: 'legislature', label: 'Vermont Legislature (acts)' },
  { test: /^sbe$/, id: 'sbe', label: 'State Board of Education' },
  { test: /^census$/, id: 'census', label: 'US Census Bureau' },
  { test: /^business$/, id: 'business', label: 'Secretary of State (business filings)' },
  { test: /^vt-dol$/, id: 'labor', label: 'Department of Labor' },
  { test: /^bea-deflator$/, id: 'bea', label: 'BEA price series' },
  { test: /^vlc-act170$/, id: 'vlc', label: 'Vermont League of Cities and Towns (Act 170)' },
  { test: /^closed-schools-/, id: 'closed-schools', label: 'Closed schools (news and board records)' },
];

export const SU_GROUP = { id: 'su', label: 'Supervisory union budgets and reports' } as const;
export const STATUTE_GROUP = { id: 'statute', label: 'Vermont statutes and acts (text we saved)' } as const;

function titleFromSlug(dir: string): string {
  return dir
    .split('-')
    .map((w) => (w ? w.charAt(0).toUpperCase() + w.slice(1) : w))
    .join(' ');
}

/** Which group an intake folder belongs to. `dir` is the top-level folder under intake/. */
export function groupFor(dir: string): { id: string; label: string } {
  if (dir.startsWith('su-')) return SU_GROUP;
  const known = GROUP_LABELS.find((g) => g.test.test(dir));
  return known ? { id: known.id, label: known.label } : { id: dir, label: titleFromSlug(dir) };
}

const isoDate = (v: string | Date | null | undefined): string | null =>
  v == null ? null : v instanceof Date ? v.toISOString().slice(0, 10) : String(v);

function readIntake(
  intakeDir: string,
  repoRoot: string,
  registry: ReadonlyMap<string, RegistryEntity>,
): Array<{ group: { id: string; label: string }; doc: SourceDocument }> {
  const out: Array<{ group: { id: string; label: string }; doc: SourceDocument }> = [];
  for (const file of walkFiles(intakeDir, (n) => n === 'provenance.yaml')) {
    const record = parseYaml(readFileSync(file, 'utf8')) as ProvenanceFile;
    if (record.kind === 'derived') continue;
    const dirPath = relative(repoRoot, join(file, '..')).split(sep).join('/');
    const topDir = relative(intakeDir, file).split(sep)[0]!;
    const group = groupFor(topDir);
    const entity = record.entity ? registry.get(record.entity) : undefined;
    for (const a of record.artifacts ?? []) {
      out.push({
        group,
        doc: {
          path: `${dirPath}/${a.file}`,
          file: a.file,
          title: a.title ?? null,
          publisher: a.publisher ?? null,
          entityName: entity?.name ?? null,
          fiscalYear: record.fiscal_year ?? null,
          documentType: a.document_type ?? 'other',
          retrievedDate: isoDate(a.retrieved_date),
          publishedDate: isoDate(a.published_date),
          sourceUrl: a.source_url ?? null,
          documentPage: a.document_page ?? null,
          retrievalMethod: a.retrieval_method ?? 'unknown',
          heldInRepo: a.held_in_repo !== false,
        },
      });
    }
  }
  return out;
}

/** Reads the CITATION / SOURCE / RETRIEVED header of a statute snapshot. */
export function parseStatuteHeader(
  text: string,
): { citation: string; source: string; retrieved: string | null } | null {
  const citation = /^CITATION:\s*(.+)$/m.exec(text)?.[1]?.trim();
  const source = /^SOURCE:\s*(\S+)/m.exec(text)?.[1];
  if (!citation || !source) return null;
  const retrieved = /^RETRIEVED:\s*(\d{4}-\d{2}-\d{2})/m.exec(text)?.[1] ?? null;
  return { citation, source, retrieved };
}

function readStatutes(statuteDir: string, repoRoot: string): SourceDocument[] {
  if (!existsSync(statuteDir)) return [];
  const out: SourceDocument[] = [];
  for (const dateDir of readdirSync(statuteDir).sort()) {
    for (const file of walkFiles(join(statuteDir, dateDir), (n) => n.endsWith('.txt'))) {
      const header = parseStatuteHeader(readFileSync(file, 'utf8'));
      if (!header) continue;
      out.push({
        path: relative(repoRoot, file).split(sep).join('/'),
        file: file.slice(file.lastIndexOf(sep) + 1),
        title: header.citation,
        publisher: 'Vermont General Assembly',
        entityName: null,
        fiscalYear: null,
        documentType: 'statute',
        retrievedDate: header.retrieved ?? dateDir,
        publishedDate: null,
        sourceUrl: header.source,
        documentPage: null,
        retrievalMethod: 'http-fetch',
        heldInRepo: true,
      });
    }
  }
  return out;
}

const byText = (a: string | null, b: string | null) => (a ?? '').localeCompare(b ?? '');

export interface SourceDocumentsOptions {
  readonly today: Date;
  /** Overrides for tests; default to the real repository folders. */
  readonly intakeDir?: string;
  readonly statuteDir?: string;
  readonly repoRoot?: string;
}

export function buildSourceDocuments(
  registry: ReadonlyMap<string, RegistryEntity>,
  options: SourceDocumentsOptions,
): SourceDocumentsReport {
  const repoRoot = options.repoRoot ?? REPO_ROOT;
  const intakeDir = options.intakeDir ?? PATHS.intake;
  const statuteDir = options.statuteDir ?? join(REPO_ROOT, 'model', 'statute');

  const byGroup = new Map<string, { label: string; docs: SourceDocument[] }>();
  const add = (g: { id: string; label: string }, doc: SourceDocument) => {
    const entry = byGroup.get(g.id) ?? { label: g.label, docs: [] };
    entry.docs.push(doc);
    byGroup.set(g.id, entry);
  };
  for (const { group, doc } of readIntake(intakeDir, repoRoot, registry)) add(group, doc);
  for (const doc of readStatutes(statuteDir, repoRoot)) add(STATUTE_GROUP, doc);

  // Supervisory unions first (the budgets are what the site is for), then the
  // other publishers A to Z, then the statutes.
  const rank = (id: string) => (id === SU_GROUP.id ? 0 : id === STATUTE_GROUP.id ? 2 : 1);
  const groups: SourceGroup[] = [...byGroup]
    .map(([id, { label, docs }]) => ({
      id,
      label,
      documents: docs.sort(
        (a, b) =>
          byText(a.entityName, b.entityName) ||
          (a.fiscalYear ?? 0) - (b.fiscalYear ?? 0) ||
          byText(a.path, b.path),
      ),
    }))
    .sort((a, b) => rank(a.id) - rank(b.id) || a.label.localeCompare(b.label));

  return {
    generated: options.today.toISOString(),
    totals: { documents: groups.reduce((n, g) => n + g.documents.length, 0), groups: groups.length },
    groups,
  };
}
