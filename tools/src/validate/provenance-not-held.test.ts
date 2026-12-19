import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

import { checkProvenanceDoc } from './rules.ts';
import { validateAgainst } from './schemas.ts';

// A raw file the repo deliberately does not keep (too large, not wanted in LFS) is still
// recorded: name, hash, size, URL and date. `held_in_repo: false` says so, out loud.
const NOTE = 'raw file not committed; held in scratch and re-downloadable from the page while signed in';

function doc(artifact: Record<string, unknown>) {
  return {
    schema_version: '1.0',
    kind: 'sourced',
    entity: 'source/vt-secretary-of-state',
    fiscal_year: 2026,
    artifacts: [
      {
        file: 'Assumed_Name.xlsx',
        source_url: 'https://bizfilings.vermont.gov/bulk-download',
        retrieved_date: '2026-12-05',
        retrieval_method: 'manual-download',
        sha256: 'a'.repeat(64),
        retrieved_by: 'test',
        ...artifact,
      },
    ],
  };
}

describe('provenance entries for raw files the repo does not hold', () => {
  const dir = mkdtempSync(join(tmpdir(), 'prov-not-held-'));
  const opts = { verifyHashes: true, requireFetched: new Set<string>() };

  it('an absent file is still an error unless the entry says it is not held', () => {
    const findings = checkProvenanceDoc(doc({}) as never, 'f.yaml', dir, opts);
    expect(findings.some((f) => f.severity === 'error' && f.rule === 'artifact-exists')).toBe(true);
  });

  it('held_in_repo: false with a note passes with no finding, and verifies nothing it cannot see', () => {
    const findings = checkProvenanceDoc(doc({ held_in_repo: false, note: NOTE }) as never, 'f.yaml', dir, opts);
    expect(findings).toEqual([]);
  });

  it('held_in_repo: false without a note is an error: say where the file went', () => {
    const findings = checkProvenanceDoc(doc({ held_in_repo: false }) as never, 'f.yaml', dir, opts);
    expect(findings.some((f) => f.severity === 'error' && f.rule === 'provenance-completeness')).toBe(true);
  });

  it('held_in_repo: false without a source URL is an error: a hash with no origin proves nothing', () => {
    const findings = checkProvenanceDoc(
      doc({ held_in_repo: false, note: NOTE, source_url: null }) as never,
      'f.yaml',
      dir,
      opts,
    );
    expect(findings.some((f) => f.severity === 'error' && f.rule === 'provenance-completeness')).toBe(true);
  });

  it('the provenance schema accepts held_in_repo, and only a boolean', () => {
    expect(validateAgainst('provenance', doc({ held_in_repo: false, note: NOTE, bytes: 10 }))).toEqual([]);
    expect(validateAgainst('provenance', doc({ held_in_repo: 'no' })).length).toBeGreaterThan(0);
  });
});
