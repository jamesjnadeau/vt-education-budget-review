import { describe, expect, it } from 'vitest';
import type { GroupSite, GroupSourceDocument, GroupSourcesDoc } from '../../../tools/src/group-sources.ts';
import { endSentence, joinNames, sourcesForGroup } from './group-sources.ts';

const document = (id: string): GroupSourceDocument => ({
  id,
  publisher: 'Vermont Learning Collaborative',
  title: `Directory ${id}`,
  url: `https://example.org/${id}.pdf`,
  published_date: '2026-10-09',
  retrieved_date: '2026-12-06',
  retrieved_by: 'test',
});
const site = (url: string, listed_by = 'a'): GroupSite => ({
  url,
  owner: `Owner of ${url}`,
  districts: ['X School District'],
  listed_by,
  verified: false,
});
const doc = (groups: GroupSourcesDoc['groups'], documents = [document('a'), document('b')]): GroupSourcesDoc => ({
  schema_version: '1.0',
  documents,
  groups,
});

describe('sourcesForGroup', () => {
  it('returns null for a group that is not in the file', () => {
    expect(sourcesForGroup(doc([{ group: 1, sites: [site('https://e.org/1')] }]), 2)).toBeNull();
  });

  it('returns null for a group with no sites', () => {
    expect(sourcesForGroup(doc([{ group: 1, sites: [] }]), 1)).toBeNull();
  });

  it('returns null for the empty document, so a missing data file shows no section', () => {
    expect(sourcesForGroup({ schema_version: '1.0', documents: [], groups: [] }, 1)).toBeNull();
  });

  it('returns the sites in file order and only the documents they cite, once each, in first-use order', () => {
    const view = sourcesForGroup(
      doc([
        { group: 3, sites: [site('https://e.org/x', 'b'), site('https://e.org/y', 'a'), site('https://e.org/z', 'b')] },
        { group: 4, sites: [site('https://e.org/other')] },
      ]),
      3,
    );
    expect(view!.sites.map((s) => s.url)).toEqual(['https://e.org/x', 'https://e.org/y', 'https://e.org/z']);
    expect(view!.documents.map((d) => d.id)).toEqual(['b', 'a']);
  });
});

describe('joinNames', () => {
  it('joins in plain words', () => {
    expect(joinNames([])).toBe('');
    expect(joinNames(['A'])).toBe('A');
    expect(joinNames(['A', 'B'])).toBe('A and B');
    expect(joinNames(['A', 'B', 'C'])).toBe('A, B and C');
  });
});

describe('endSentence', () => {
  it('adds a period, but not a second one', () => {
    expect(endSentence('Waits River Valley Union School District #36')).toBe('Waits River Valley Union School District #36.');
    expect(endSentence('Waits River Valley Union School District #36.')).toBe('Waits River Valley Union School District #36.');
  });
});
