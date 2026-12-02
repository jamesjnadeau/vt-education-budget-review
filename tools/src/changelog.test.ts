import { describe, expect, it } from 'vitest';
import { buildEntries, tagsForPaths, titleOf, type RawCommit } from './changelog.ts';

describe('tagsForPaths', () => {
  it('tags parameter files as Numbers', () => {
    expect(tagsForPaths(['model/parameters/fy2025.yaml'])).toEqual(['Numbers']);
  });

  it('returns several tags in the fixed tag order, deduped', () => {
    expect(
      tagsForPaths(['registry/corrections.yaml', 'model/src/engine.ts', 'model/src/other.ts']),
    ).toEqual(['Formulas', 'Corrections']);
  });

  it('tags the district list paths', () => {
    expect(tagsForPaths(['registry/groupings.yaml'])).toEqual(['District list']);
    expect(tagsForPaths(['registry/entities/su-barre.yaml'])).toEqual(['District list']);
  });

  it('ignores test files and markdown notes inside tagged directories', () => {
    expect(tagsForPaths(['model/src/engine.test.ts'])).toEqual([]);
    expect(tagsForPaths(['warehouse/su-barre/import-findings.md'])).toEqual([]);
  });

  it('ignores paths outside the tagged directories', () => {
    expect(tagsForPaths(['site/src/pages/x.astro', 'docs/a.md', '.github/workflows/a.yml'])).toEqual([]);
  });

  it('counts news-log markdown files as School data', () => {
    expect(tagsForPaths(['news-log/2026-11-22.md'])).toEqual(['School data']);
  });
});

describe('titleOf', () => {
  it('strips a trailing PR number from a squash subject', () => {
    expect(titleOf({ subject: 'site: FAQ page with 14 sourced answers (#99)', parents: ['p'], body: '' })).toEqual({
      title: 'site: FAQ page with 14 sourced answers',
      pr: 99,
    });
  });

  it('leaves a subject with no PR number alone', () => {
    expect(titleOf({ subject: 'Fix typo in glossary', parents: ['p'], body: '' })).toEqual({
      title: 'Fix typo in glossary',
      pr: null,
    });
  });

  it('uses the first body line of a pull request merge as the title', () => {
    expect(
      titleOf({
        subject: 'Merge pull request #91 from jamesjnadeau/docs/x',
        parents: ['a', 'b'],
        body: 'FY2027 parameter sign-off worksheet\n',
      }),
    ).toEqual({ title: 'FY2027 parameter sign-off worksheet', pr: 91 });
  });

  it('falls back to the whole subject for a pull request merge with an empty body', () => {
    expect(
      titleOf({ subject: 'Merge pull request #12 from jamesjnadeau/docs/x', parents: ['a', 'b'], body: '' }),
    ).toEqual({ title: 'Merge pull request #12 from jamesjnadeau/docs/x', pr: 12 });
  });

  it('strips a trailing PR number from a merge body title', () => {
    expect(
      titleOf({ subject: 'Merge pull request #7 from o/b', parents: ['a', 'b'], body: 'params: fix (#7)\n' }),
    ).toEqual({ title: 'params: fix', pr: 7 });
  });

  it('takes the title after the colon of a non-PR branch merge', () => {
    expect(
      titleOf({
        subject: "Merge branch 'feat/grouping-adm': show AOE pupil counts on grouping pages",
        parents: ['a', 'b'],
        body: '',
      }),
    ).toEqual({ title: 'show AOE pupil counts on grouping pages', pr: null });
  });

  it('takes the title after the colon of a local-branch merge with no quotes', () => {
    expect(
      titleOf({
        subject: 'Merge registry-corrections: send corrections back to AOE',
        parents: ['a', 'b'],
        body: '',
      }),
    ).toEqual({ title: 'send corrections back to AOE', pr: null });
  });

  it('drops merges that carry no title', () => {
    expect(titleOf({ subject: 'Merge origin/main', parents: ['a', 'b'], body: '' })).toBeNull();
    expect(titleOf({ subject: "Merge branch 'main' into feat/x", parents: ['a', 'b'], body: '' })).toBeNull();
  });
});

function commit(over: Partial<RawCommit>): RawCommit {
  return { sha: 'a'.repeat(40), parents: ['p'], date: '2026-11-29', subject: 's', body: '', paths: [], ...over };
}

describe('buildEntries', () => {
  it('keeps order, copies sha and date, and drops untagged and untitled commits', () => {
    const entries = buildEntries([
      commit({ sha: '1'.repeat(40), date: '2026-11-29', subject: 'params: a (#5)', paths: ['model/parameters/x.yaml'] }),
      commit({ sha: '2'.repeat(40), subject: 'site: only site', paths: ['site/src/a.astro'] }),
      commit({ sha: '3'.repeat(40), subject: 'Merge origin/main', parents: ['a', 'b'], paths: ['model/src/x.ts'] }),
      commit({ sha: '4'.repeat(40), date: '2026-11-01', subject: 'engine: b', paths: ['model/src/x.ts'] }),
    ]);
    expect(entries).toEqual([
      { sha: '1'.repeat(40), date: '2026-11-29', pr: 5, title: 'params: a', tags: ['Numbers'] },
      { sha: '4'.repeat(40), date: '2026-11-01', pr: null, title: 'engine: b', tags: ['Formulas'] },
    ]);
  });
});

describe('buildEntries: merges that carry no title of their own', () => {
  const side = (subject: string, body = '', parents: string[] = ['x']) => ({ subject, body, parents });

  it('takes the headline from the newest titled commit on the merged side', () => {
    const entries = buildEntries([
      commit({
        sha: '5'.repeat(40),
        parents: ['a', 'b'],
        subject: "Merge branch 'main' into release/must-fix",
        paths: ['model/parameters/fy2026.yaml'],
        mergedSide: [
          side("Merge branch 'feedback/persona-reviews': FY2026 parameter sign-off", '', ['a', 'b']),
          side('FY2026 parameters: countersign against statute'),
        ],
      }),
      commit({
        sha: '6'.repeat(40),
        parents: ['a', 'b'],
        subject: 'Merge origin/main',
        paths: ['news-log/2026-11-15.md'],
        mergedSide: [side('Merge pull request #65 from o/news-log/2026-11-15', 'news-log: watch, 2026-11-15\n', ['a', 'b'])],
      }),
    ]);
    expect(entries.map((e) => [e.title, e.pr])).toEqual([
      ['FY2026 parameter sign-off', null],
      ['news-log: watch, 2026-11-15', 65],
    ]);
    expect(entries[0]?.sha).toBe('5'.repeat(40));
  });

  it('still drops an untitled merge when nothing on the merged side has a title', () => {
    expect(
      buildEntries([
        commit({
          parents: ['a', 'b'],
          subject: 'Merge origin/main',
          paths: ['model/src/x.ts'],
          mergedSide: [side('Merge origin/main', '', ['a', 'b'])],
        }),
      ]),
    ).toEqual([]);
  });
});

describe('buildEntries: long titles', () => {
  it('cuts a title longer than 140 characters and marks the cut', () => {
    const [e] = buildEntries([commit({ subject: 'x'.repeat(300), paths: ['model/src/a.ts'] })]);
    expect(e?.title.length).toBe(140);
    expect(e?.title.endsWith('…')).toBe(true);
  });

  it('leaves a title of exactly 140 characters alone', () => {
    const [e] = buildEntries([commit({ subject: 'y'.repeat(140), paths: ['model/src/a.ts'] })]);
    expect(e?.title).toBe('y'.repeat(140));
  });
});
