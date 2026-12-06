import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { isMap, isSeq, parse, parseDocument, type YAMLMap, type YAMLSeq } from 'yaml';
import { PATHS } from '../paths.ts';
import { validateAgainst } from '../validate/schemas.ts';
import { JOB_DOCUMENT_ID, addLinks, screenProposals, type LinkProposal } from './links.ts';

/**
 * The live registry, without anything the weekly job itself has written. These tests are about the job
 * adding its first links to a registry like the seeded one; once a weekly run has been merged the live
 * file already has the job's document and sites, which would make "adds the document" untrue.
 */
function withoutJobEntries(text: string): string {
  const doc = parseDocument(text);
  const documents = doc.get('documents');
  if (isSeq(documents)) documents.items = documents.items.filter((d) => !(isMap(d) && d.get('id') === JOB_DOCUMENT_ID));
  const groups = doc.get('groups');
  if (isSeq(groups)) {
    for (const g of groups.items) {
      const sites = isMap(g) ? (g as YAMLMap).get('sites') : null;
      if (isSeq(sites)) (sites as YAMLSeq).items = (sites as YAMLSeq).items.filter((x) => !(isMap(x) && x.get('listed_by') === JOB_DOCUMENT_ID));
    }
  }
  return doc.toString({ lineWidth: 0 });
}

const real = withoutJobEntries(readFileSync(PATHS.groupSources, 'utf8'));
const PUBLISHED = [1, 2, 3, 4, 5, 7, 8, 9, 10, 11, 12, 13, 14, 15, 17, 18, 19, 20];
const ctx = {
  runDate: '2026-12-13',
  publishedGroups: PUBLISHED,
  documentUrl: 'https://github.com/example/repo/blob/main/docs/trackers-weekly-job.md',
};
const proposal = (over: Partial<LinkProposal> = {}): LinkProposal => ({
  group: 14,
  url: 'https://example.org/act170',
  owner: 'Example Supervisory Union',
  districts: ['Essex Westford Educational Community Unified Union School District'],
  found_on: 'https://www.ewsd.org/',
  ...over,
});

const SMALL = `schema_version: "1.0"
documents:
  - id: vlc-directory-2026-10-09
    publisher: Vermont Learning Collaborative
    title: Directory
    url: https://example.org/d.pdf
    published_date: 2026-10-09
    retrieved_date: 2026-12-06
    retrieved_by: test
groups:
  - group: 1
    sites:
      - url: https://example.org/a
        owner: Owner A
        districts:
          - District A
        listed_by: vlc-directory-2026-10-09
        verified: true
        verified_date: 2026-12-01
        verified_by: James Nadeau
`;

const isSubsequence = (small: string[], big: string[]): boolean => {
  let i = 0;
  for (const line of big) if (i < small.length && line === small[i]) i += 1;
  return i === small.length;
};

describe('addLinks on the real file', () => {
  it('writes nothing for no proposals: byte-identical', () => {
    const r = addLinks(real, [], ctx);
    expect(r.text).toBe(real);
    expect(r.added).toEqual([]);
  });

  it('adds one site by inserting lines only, and the result is valid', () => {
    const r = addLinks(real, [proposal()], ctx);
    expect(r.added).toHaveLength(1);
    expect(isSubsequence(real.split('\n'), r.text.split('\n'))).toBe(true);
    expect(validateAgainst('group-sources', parse(r.text))).toEqual([]);
    const doc = parse(r.text) as { documents: { id: string; url: string; retrieved_by: string }[]; groups: { group: number; sites: Record<string, unknown>[] }[] };
    const site = doc.groups.find((g) => g.group === 14)!.sites.at(-1)!;
    expect(site).toMatchObject({
      url: 'https://example.org/act170',
      owner: 'Example Supervisory Union',
      listed_by: 'weekly-tracker-job',
      verified: false,
      note: 'Found on https://www.ewsd.org/ by the weekly tracker job, 2026-12-13.',
    });
    const job = doc.documents.find((d) => d.id === 'weekly-tracker-job')!;
    expect(job.url).toBe(ctx.documentUrl);
    expect(job.retrieved_by).toBe('automated by the weekly tracker job (Claude Haiku); not read by a person');
  });

  it('creates the weekly-tracker-job document once, however many times links are added', () => {
    const once = addLinks(real, [proposal()], ctx).text;
    const twice = addLinks(once, [proposal({ url: 'https://example.org/second' })], ctx).text;
    expect(twice.match(/id: weekly-tracker-job/g)).toHaveLength(1);
    expect(validateAgainst('group-sources', parse(twice))).toEqual([]);
  });

  it('treats a URL differing only by trailing slash, fragment or host case as already listed', () => {
    for (const url of [
      'https://www.ccsuvt.net/act-170-school-transformation/',
      'https://WWW.CCSUVT.NET/act-170-school-transformation',
      'https://www.ccsuvt.net/act-170-school-transformation#top',
    ]) {
      const r = addLinks(real, [proposal({ group: 10, url })], ctx);
      expect(r.alreadyListed).toHaveLength(1);
      expect(r.added).toEqual([]);
      expect(r.text).toBe(real); // no document is added when nothing is
    }
  });

  it('adds a URL that another group already lists', () => {
    const r = addLinks(real, [proposal({ group: 14, url: 'https://www.ccsuvt.net/act-170-school-transformation' })], ctx);
    expect(r.added).toHaveLength(1);
  });

  it('keeps names with #, & and colons exactly', () => {
    const names = ['Mount Anthony Union High School District #14', 'Lamoille North MUSD & Lamoille USD', 'Odd: name'];
    const r = addLinks(real, [proposal({ owner: 'Owner #1: A & B', districts: names })], ctx);
    const doc = parse(r.text) as { groups: { group: number; sites: { owner: string; districts: string[] }[] }[] };
    const site = doc.groups.find((g) => g.group === 14)!.sites.at(-1)!;
    expect(site.owner).toBe('Owner #1: A & B');
    expect(site.districts).toEqual(names);
  });
});

describe('addLinks on small documents', () => {
  it('never modifies an existing verified entry', () => {
    const r = addLinks(SMALL, [proposal({ group: 1, url: 'https://example.org/a/' })], { ...ctx, publishedGroups: [1] });
    expect(r.alreadyListed).toHaveLength(1);
    expect(r.text).toBe(SMALL);
  });

  it('puts a new site after the existing ones and leaves the verified entry as it was', () => {
    const r = addLinks(SMALL, [proposal({ group: 1, url: 'https://example.org/new' })], { ...ctx, publishedGroups: [1] });
    expect(r.text).toContain('id: weekly-tracker-job');
    expect(isSubsequence(SMALL.split('\n'), r.text.split('\n'))).toBe(true);
    expect(parse(r.text).groups[0].sites.map((s: { url: string }) => s.url)).toEqual(['https://example.org/a', 'https://example.org/new']);
  });

  it('creates a published group that is missing from the file', () => {
    const r = addLinks(SMALL, [proposal({ group: 2, url: 'https://example.org/two' })], { ...ctx, publishedGroups: [1, 2] });
    expect(r.added).toHaveLength(1);
    const doc = parse(r.text);
    expect(doc.groups.map((g: { group: number }) => g.group)).toEqual([1, 2]);
    expect(validateAgainst('group-sources', doc)).toEqual([]);
  });

  it('fills a group whose sites list is empty', () => {
    const empty = SMALL.replace(/    sites:\n[\s\S]*$/, '    sites: []\n');
    const r = addLinks(empty, [proposal({ group: 1 })], { ...ctx, publishedGroups: [1] });
    expect(r.added).toHaveLength(1);
    expect(validateAgainst('group-sources', parse(r.text))).toEqual([]);
    expect(r.text).toContain('    sites:\n      - url: https://example.org/act170\n');
  });

  it('refuses a group that is not a published committee', () => {
    const r = addLinks(SMALL, [proposal({ group: 6 })], { ...ctx, publishedGroups: [1] });
    expect(r.notAdded).toHaveLength(1);
    expect(r.notAdded[0]!.reason).toContain('6');
    expect(r.text).toBe(SMALL);
  });

  it.each([
    ['an empty owner', { owner: '  ' }],
    ['no districts', { districts: [] }],
    ['a non-http url', { url: 'ftp://example.org/x' }],
    ['a javascript url', { url: 'javascript:alert(1)' }],
  ])('refuses a proposal with %s', (_label, over) => {
    const r = addLinks(SMALL, [proposal({ group: 1, ...over })], { ...ctx, publishedGroups: [1] });
    expect(r.notAdded).toHaveLength(1);
    expect(r.added).toEqual([]);
    expect(r.text).toBe(SMALL);
  });

  it('adds the first of two proposals for the same group and URL, and reports the second as already listed', () => {
    const r = addLinks(SMALL, [proposal({ group: 1, url: 'https://example.org/x' }), proposal({ group: 1, url: 'https://example.org/x/' })], { ...ctx, publishedGroups: [1] });
    expect(r.added).toHaveLength(1);
    expect(r.alreadyListed).toHaveLength(1);
  });
});

describe('screenProposals', () => {
  const ok = { group: 10, url: 'https://example.org/a', owner: 'Owner', districts: ['District'], found_on: 'https://example.org/' };
  it('accepts a normal proposal', () => expect(screenProposals([ok]).accepted).toEqual([ok]));
  it.each([
    ['a space in the address', { url: 'https://example.org/a b' }],
    ['an upper-case scheme', { url: 'HTTPS://example.org/a' }],
    ['credentials', { url: 'https://u:p@example.org/a' }],
    ['localhost', { url: 'http://localhost:8080/admin' }],
    ['the metadata address', { url: 'http://169.254.169.254/latest' }],
    ['a javascript address', { url: 'javascript:alert(1)' }],
    ['a line break in the owner', { owner: 'A\n  - evil: true' }],
    ['a long owner', { owner: 'x'.repeat(201) }],
    ['no districts', { districts: [] }],
    ['a district with a line break', { districts: ['A\nB'] }],
    ['an internal found_on', { found_on: 'http://10.0.0.5/' }],
  ])('refuses %s', (_name, over) => {
    const r = screenProposals([{ ...ok, ...over }]);
    expect(r.accepted).toEqual([]);
    expect(r.rejected).toHaveLength(1);
  });
  it('accepts at most 5 per group, and counts each group on its own', () => {
    const many = Array.from({ length: 7 }, (_, i) => ({ ...ok, url: `https://example.org/${i}` }));
    expect(screenProposals(many).accepted).toHaveLength(5);
    expect(screenProposals([...many.slice(0, 5), { ...ok, group: 12 }]).accepted).toHaveLength(6);
  });
});
