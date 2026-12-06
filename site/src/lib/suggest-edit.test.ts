import { existsSync, readdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { FALLBACK_REPO_URL, STATIC_PAGE_SOURCES, suggestEdit } from './suggest-edit.ts';

const repoRoot = resolve(import.meta.dirname, '../../..');
const REPO = 'https://github.com/jamesjnadeau/vt-education-budget-review';

const base = {
  title: 'Page',
  pageUrl: 'https://example.test/x/',
  repoUrl: REPO as string | null,
  explanationIds: ['vt-4-glossary'],
  trackerIds: ['7'],
};

describe('suggestEdit', () => {
  it('static page maps to edit URL', () => {
    const r = suggestEdit({ ...base, pathname: '/methodology/' });
    expect(r).toEqual({
      kind: 'edit',
      generated: false,
      href: `${REPO}/edit/main/site/src/pages/methodology/index.astro`,
    });
  });

  it('every static source exists on disk', () => {
    for (const file of Object.values<string>(STATIC_PAGE_SOURCES)) {
      expect(existsSync(resolve(repoRoot, file)), file).toBe(true);
    }
  });

  it('known explanation maps to its markdown', () => {
    const r = suggestEdit({ ...base, pathname: '/explanations/vt-4-glossary/' });
    expect(r.kind).toBe('edit');
    expect(r.href).toBe(`${REPO}/edit/main/site/src/content/explanations/vt-4-glossary.md`);
    expect(existsSync(resolve(repoRoot, 'site/src/content/explanations/vt-4-glossary.md'))).toBe(true);
  });

  it('a group with a tracker file maps to that markdown file', () => {
    const r = suggestEdit({ ...base, pathname: '/groupings/7/tracker/' });
    expect(r).toEqual({ kind: 'edit', generated: false, href: `${REPO}/edit/main/site/src/content/trackers/7.md` });
  });

  it('a tracker with no file falls back to an issue', () => {
    const r = suggestEdit({ ...base, pathname: '/groupings/6/tracker/' });
    expect(r.kind).toBe('issue');
    expect(r.generated).toBe(true);
  });

  it('the grouping page itself is still generated, so it keeps the issue link', () => {
    expect(suggestEdit({ ...base, pathname: '/groupings/7/' }).kind).toBe('issue');
  });

  it('every real tracker file is reachable from its page', () => {
    for (const name of readdirSync(resolve(repoRoot, 'site/src/content/trackers'))) {
      const id = name.replace(/\.md$/, '');
      const r = suggestEdit({ ...base, trackerIds: [id], pathname: `/groupings/${id}/tracker/` });
      expect(r.kind, id).toBe('edit');
      expect(existsSync(resolve(repoRoot, r.href.split('/edit/main/')[1]!)), id).toBe(true);
    }
  });

  it('unknown explanation falls back to issue', () => {
    const r = suggestEdit({ ...base, pathname: '/explanations/nope/' });
    expect(r.kind).toBe('issue');
    expect(r.generated).toBe(true);
  });

  it('generated page gets issue link', () => {
    const r = suggestEdit({ ...base, pathname: '/su/addison-central/' });
    expect(r.kind).toBe('issue');
    expect(r.generated).toBe(true);
    expect(r.href.startsWith(`${REPO}/issues/new?template=page-correction.yml`)).toBe(true);
  });

  it('base path is stripped', () => {
    const r = suggestEdit({ ...base, pathname: '/vsb/changelog/', base: '/vsb' });
    expect(r.href).toBe(`${REPO}/edit/main/site/src/pages/changelog/index.astro`);
  });

  it('missing trailing slash and query are normalized', () => {
    const r = suggestEdit({ ...base, pathname: '/changelog?x=1#top' });
    expect(r.href).toBe(`${REPO}/edit/main/site/src/pages/changelog/index.astro`);
  });

  it('issue link encodes special characters', () => {
    const pageUrl = 'https://x.test/su/é/?a=1&b=2';
    const r = suggestEdit({ ...base, pathname: '/su/é/', title: 'A & B?', pageUrl });
    const p = new URL(r.href).searchParams;
    expect(p.get('template')).toBe('page-correction.yml');
    expect(p.get('page_url')).toBe(pageUrl);
    expect(p.get('title')).toBe('Page correction: /su/é/');
  });

  it('null repoUrl uses fallback', () => {
    const r = suggestEdit({ ...base, repoUrl: null, pathname: '/model/' });
    expect(r.href.startsWith(FALLBACK_REPO_URL)).toBe(true);
  });
});
