import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

import { EMPTY_GROUP_SOURCES, readGroupSources } from '../group-sources.ts';
import { checkGroupSources } from './group-sources.ts';
import { validateAgainst } from './schemas.ts';

const DOC_ID = 'vlc-directory-2026-10-09';

const site = (over: Record<string, unknown> = {}) => ({
  url: 'https://example.org/a',
  owner: 'Example Supervisory Union',
  districts: ['X School District'],
  listed_by: DOC_ID,
  verified: false,
  ...over,
});

const doc = (over: Record<string, unknown> = {}) => ({
  schema_version: '1.0',
  documents: [
    {
      id: DOC_ID,
      publisher: 'Vermont Learning Collaborative',
      title: 'Merger Committee Directory',
      url: 'https://example.org/directory.pdf',
      published_date: '2026-10-09',
      retrieved_date: '2026-12-06',
      retrieved_by: 'automated fetch',
    },
  ],
  groups: [
    { group: 1, sites: [site()] },
    { group: 2, sites: [site({ url: 'https://example.org/b' })] },
  ],
  ...over,
});

const schemaErrors = (d: unknown) => validateAgainst('group-sources', d);
const withSite = (s: Record<string, unknown>) => doc({ groups: [{ group: 1, sites: [s] }] });

describe('group-sources schema', () => {
  it('accepts a valid document', () => {
    expect(schemaErrors(doc())).toEqual([]);
    expect(checkGroupSources(doc(), 'f.yaml', [1, 2])).toEqual([]);
  });

  it.each(['ftp://example.org/x', 'javascript:alert(1)', '/relative/path'])('rejects the url %s', (url) => {
    expect(schemaErrors(withSite(site({ url }))).length).toBeGreaterThan(0);
  });

  it('rejects an empty districts list', () => {
    expect(schemaErrors(withSite(site({ districts: [] }))).length).toBeGreaterThan(0);
  });

  it('rejects an unknown field such as kind', () => {
    expect(schemaErrors(withSite(site({ kind: 'committee_page' }))).length).toBeGreaterThan(0);
  });

  it('needs verified_date and verified_by when verified is true', () => {
    expect(schemaErrors(withSite(site({ verified: true }))).length).toBeGreaterThan(0);
    expect(schemaErrors(withSite(site({ verified: true, verified_date: '2026-12-07', verified_by: 'James Nadeau' })))).toEqual([]);
  });

  it('rejects verified_by on an unchecked site', () => {
    expect(schemaErrors(withSite(site({ verified: false, verified_by: 'James Nadeau' }))).length).toBeGreaterThan(0);
  });
});

describe('checkGroupSources', () => {
  const errors = (d: unknown, committees: number[]) =>
    checkGroupSources(d, 'f.yaml', committees).filter((f) => f.severity === 'error');
  const warnings = (d: unknown, committees: number[]) =>
    checkGroupSources(d, 'f.yaml', committees).filter((f) => f.severity === 'warning');

  it('errors on a duplicate url within a group, naming the url', () => {
    const d = doc({ groups: [{ group: 1, sites: [site(), site({ owner: 'Other' })] }] });
    const found = errors(d, [1]);
    expect(found).toHaveLength(1);
    expect(found[0]!.message).toContain('https://example.org/a');
  });

  it('accepts the same url under two groups', () => {
    const d = doc({ groups: [{ group: 1, sites: [site()] }, { group: 2, sites: [site()] }] });
    expect(errors(d, [1, 2])).toEqual([]);
  });

  it('errors on a group that is not a published committee', () => {
    const d = doc({ groups: [{ group: 1, sites: [site()] }, { group: 6, sites: [site()] }] });
    const found = errors(d, [1]);
    expect(found).toHaveLength(1);
    expect(found[0]!.message).toContain('6');
  });

  it('errors on a group listed twice', () => {
    const d = doc({ groups: [{ group: 1, sites: [site()] }, { group: 1, sites: [site({ url: 'https://example.org/z' })] }] });
    const found = errors(d, [1]);
    expect(found).toHaveLength(1);
    expect(found[0]!.message).toContain('1');
  });

  it('errors on a listed_by with no matching document', () => {
    const found = errors(withSite(site({ listed_by: 'nope' })), [1]);
    expect(found).toHaveLength(1);
    expect(found[0]!.message).toContain('nope');
  });

  it('warns, and does not error, on a published committee with no sites', () => {
    const d = doc({ groups: [{ group: 1, sites: [site()] }] });
    expect(errors(d, [1, 3])).toEqual([]);
    const w = warnings(d, [1, 3]);
    expect(w).toHaveLength(1);
    expect(w[0]!.message).toContain('3');
    const empty = doc({ groups: [{ group: 1, sites: [] }] });
    expect(warnings(empty, [1])).toHaveLength(1);
  });
});

describe('checkGroupSources on data the schema has already rejected', () => {
  it.each([
    ['null', null],
    ['an empty object', {}],
    ['documents and groups that are not lists', { documents: {}, groups: {} }],
    ['null entries', { documents: [null], groups: [null] }],
    ['a group whose sites are not objects', { documents: [], groups: [{ group: 1, sites: [null] }] }],
  ])('does not throw on %s', (_label, data) => {
    expect(() => checkGroupSources(data, 'f.yaml', [1])).not.toThrow();
  });
});

describe('checkGroupSources with no published committees', () => {
  it('cannot judge which groups exist, so it skips the unknown-group and no-sites checks', () => {
    expect(checkGroupSources(doc({ groups: [{ group: 6, sites: [site()] }] }), 'f.yaml', [])).toEqual([]);
  });
});

describe('readGroupSources', () => {
  const dir = mkdtempSync(join(tmpdir(), 'group-sources-'));

  it('returns the empty document for a missing file', () => {
    expect(readGroupSources(join(dir, 'missing.yaml'))).toEqual(EMPTY_GROUP_SOURCES);
    expect(EMPTY_GROUP_SOURCES).toEqual({ schema_version: '1.0', documents: [], groups: [] });
  });

  it.each([
    ['an empty file', ''],
    ['a comment-only file', '# nothing yet\n'],
    ['an empty mapping', '{}\n'],
    ['lists that are not lists', 'documents: {}\ngroups: {}\n'],
  ])('returns the empty document for %s, so the build cannot crash on it', (_label, text) => {
    const path = join(dir, 'odd.yaml');
    writeFileSync(path, text);
    expect(readGroupSources(path)).toEqual(EMPTY_GROUP_SOURCES);
  });

  it('parses an existing file', () => {
    const path = join(dir, 'g.yaml');
    writeFileSync(path, 'schema_version: "1.0"\ndocuments: []\ngroups:\n  - group: 4\n    sites: []\n');
    expect(readGroupSources(path).groups).toEqual([{ group: 4, sites: [] }]);
  });
});
