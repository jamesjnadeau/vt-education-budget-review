import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

import { buildSourceDocuments, groupFor, parseStatuteHeader } from './source-documents.ts';
import type { RegistryEntity } from './registry/types.ts';

const registry = new Map<string, RegistryEntity>([
  ['su/barre', { slug: 'su/barre', name: 'BARRE', type: 'su' } as unknown as RegistryEntity],
]);

function write(root: string, path: string, text: string): void {
  const full = join(root, path);
  mkdirSync(join(full, '..'), { recursive: true });
  writeFileSync(full, text);
}

const artifact = (file: string, extra = '') =>
  `  - file: ${file}\n    source_url: https://example.org/${file}\n    retrieved_date: 2026-07-31\n` +
  `    retrieval_method: http-fetch\n    sha256: ${'a'.repeat(64)}\n    retrieved_by: t\n${extra}`;

function fixture(): string {
  const root = mkdtempSync(join(tmpdir(), 'src-docs-'));
  write(
    root,
    'intake/su-barre/fy2025/provenance.yaml',
    `schema_version: "1.0"\nentity: su/barre\nfiscal_year: 2025\nartifacts:\n` +
      artifact('budget.pdf', '    document_type: budget_book\n') +
      `  - file: sent.pdf\n    source_url: null\n    retrieved_date: 2026-08-01\n    retrieval_method: email\n` +
      `    sha256: ${'b'.repeat(64)}\n    retrieved_by: t\n    note: by email\n`,
  );
  write(
    root,
    'intake/tax-rates/fy2026/provenance.yaml',
    `schema_version: "1.0"\nentity: source/tax-ed-rates\nfiscal_year: 2026\nartifacts:\n` +
      artifact('rates.xlsx', '    title: FY2026 rates\n    publisher: Vermont Department of Taxes\n    document_page: https://example.org/page\n'),
  );
  // A derived record is something we computed, not a document we pulled.
  write(
    root,
    'intake/su-barre/fy2025/derived/provenance.yaml',
    `schema_version: "1.0"\nkind: derived\nentity: su/barre\nderivation: {}\n`,
  );
  write(
    root,
    'model/statute/2026-07-29/16-vsa-4001.txt',
    'CITATION: 16 V.S.A. § 4001\nSOURCE:   https://legislature.vermont.gov/statutes/section/16/133/04001\nRETRIEVED:2026-07-29T22:30:01.055Z\nHTTP:     200\n\ntext',
  );
  // No header: not a source record, so not listed.
  write(root, 'model/statute/2026-07-29/notes.txt', 'just notes');
  return root;
}

describe('buildSourceDocuments', () => {
  const root = fixture();
  const report = buildSourceDocuments(registry, {
    today: new Date('2026-12-01T00:00:00Z'),
    repoRoot: root,
    intakeDir: join(root, 'intake'),
    statuteDir: join(root, 'model', 'statute'),
  });

  it('lists every artifact in every sourced provenance record, and skips derived ones', () => {
    const paths = report.groups.flatMap((g) => g.documents.map((d) => d.path));
    expect(paths.sort()).toEqual([
      'intake/su-barre/fy2025/budget.pdf',
      'intake/su-barre/fy2025/sent.pdf',
      'intake/tax-rates/fy2026/rates.xlsx',
      'model/statute/2026-07-29/16-vsa-4001.txt',
    ]);
    expect(report.totals).toEqual({ documents: 4, groups: 3 });
  });

  it('puts supervisory unions first and statutes last', () => {
    expect(report.groups.map((g) => g.id)).toEqual(['su', 'tax', 'statute']);
  });

  it('names the supervisory union from the registry and keeps a null link null', () => {
    const [budget, sent] = report.groups[0]!.documents;
    expect(budget).toMatchObject({ entityName: 'BARRE', fiscalYear: 2025, documentType: 'budget_book', heldInRepo: true });
    expect(sent!.sourceUrl).toBeNull();
    expect(sent!.retrievalMethod).toBe('email');
  });

  it('carries title, publisher and page when the record has them', () => {
    expect(report.groups[1]!.documents[0]).toMatchObject({
      title: 'FY2026 rates',
      publisher: 'Vermont Department of Taxes',
      documentPage: 'https://example.org/page',
    });
  });

  it('reads a statute snapshot header', () => {
    expect(report.groups[2]!.documents[0]).toMatchObject({
      title: '16 V.S.A. § 4001',
      sourceUrl: 'https://legislature.vermont.gov/statutes/section/16/133/04001',
      retrievedDate: '2026-07-29',
    });
  });
});

describe('groupFor', () => {
  it('groups every su-* folder together and names known publishers', () => {
    expect(groupFor('su-barre').id).toBe('su');
    expect(groupFor('aoe-adm-subgroups').id).toBe('aoe');
    expect(groupFor('tax-rates-history').id).toBe('tax');
  });
  it('falls back to a readable name for a folder it has never seen', () => {
    expect(groupFor('new-thing')).toEqual({ id: 'new-thing', label: 'New Thing' });
  });
  it('names the BEA price series folder instead of title-casing its slug', () => {
    expect(groupFor('bea-deflator')).toEqual({ id: 'bea', label: 'BEA price series' });
  });
});

describe('parseStatuteHeader', () => {
  it('returns null without a SOURCE line', () => {
    expect(parseStatuteHeader('CITATION: x\n')).toBeNull();
  });
});
