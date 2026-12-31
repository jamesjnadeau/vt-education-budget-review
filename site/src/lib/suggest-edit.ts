/**
 * Where "Suggest an edit to this page" should send a visitor.
 *
 * Pages backed by one editable file (static pages, explanations, group trackers) go to GitHub's
 * web editor. Pages generated from data (su, town, groupings, my/...) and anything unmapped go to
 * a pre-filled issue, because the template is rarely where a wrong number lives.
 */

export const FALLBACK_REPO_URL = 'https://github.com/jamesjnadeau/vt-education-budget-review';

const PAGES = 'site/src/pages';

/** Pathname (trailing slash, no base) -> repo-relative source file. */
export const STATIC_PAGE_SOURCES: Record<string, string> = {
  '/': `${PAGES}/index.astro`,
  '/admin/coverage/': `${PAGES}/admin/coverage.astro`,
  '/changelog/': `${PAGES}/changelog/index.astro`,
  '/combiner/': `${PAGES}/combiner/index.astro`,
  '/combiner/how-to/': `${PAGES}/combiner/how-to/index.astro`,
  '/contribute/': `${PAGES}/contribute/index.astro`,
  '/contribute/thanks/': `${PAGES}/contribute/thanks/index.astro`,
  '/explanations/': `${PAGES}/explanations/index.astro`,
  '/groupings/': `${PAGES}/groupings/index.astro`,
  '/methodology/': `${PAGES}/methodology/index.astro`,
  '/methodology/small-sparse/': `${PAGES}/methodology/small-sparse.astro`,
  // Most of /model/'s words live in the shared wizard page, not in the thin page file.
  '/model/': 'site/src/components/ModelWizardPage.astro',
  '/model/foundation/': `${PAGES}/model/foundation/index.astro`,
  '/model/merger-comparisons/': `${PAGES}/model/merger-comparisons.astro`,
  '/my/': `${PAGES}/my/index.astro`,
  '/small-sparse/': `${PAGES}/small-sparse/index.astro`,
  '/su/': `${PAGES}/su/index.astro`,
  '/who-made-this/': `${PAGES}/who-made-this/index.astro`,
  '/who-made-this/thanks/': `${PAGES}/who-made-this/thanks/index.astro`,
};

export type SuggestEdit = { kind: 'edit' | 'issue'; href: string; generated: boolean };

export interface SuggestEditInput {
  pathname: string;
  title: string;
  pageUrl: string;
  repoUrl: string | null;
  base?: string;
  explanationIds: readonly string[];
  /** Group numbers that have a tracker file (site/src/content/trackers/<id>.md). */
  trackerIds: readonly string[];
}

function normalize(pathname: string, base: string): string {
  let p = pathname.split(/[?#]/)[0] ?? '';
  const b = base.replace(/\/$/, '');
  if (b && (p === b || p.startsWith(`${b}/`))) p = p.slice(b.length);
  if (!p.startsWith('/')) p = `/${p}`;
  if (!p.endsWith('/')) p = `${p}/`;
  return p;
}

export function suggestEdit(input: SuggestEditInput): SuggestEdit {
  const repo = (input.repoUrl ?? FALLBACK_REPO_URL).replace(/\/$/, '');
  const path = normalize(input.pathname, input.base ?? '');

  const edit = (file: string): SuggestEdit => ({
    kind: 'edit',
    generated: false,
    href: `${repo}/edit/main/${file}`,
  });

  const staticFile = STATIC_PAGE_SOURCES[path];
  if (staticFile) return edit(staticFile);

  const m = /^\/explanations\/([^/]+)\/$/.exec(path);
  const id = m?.[1];
  if (id && input.explanationIds.includes(id)) {
    return edit(`site/src/content/explanations/${id}.md`);
  }

  const t = /^\/groupings\/([^/]+)\/tracker\/$/.exec(path);
  const groupId = t?.[1];
  if (groupId && input.trackerIds.includes(groupId)) {
    return edit(`site/src/content/trackers/${groupId}.md`);
  }

  const params = new URLSearchParams({
    template: 'page-correction.yml',
    title: `Page correction: ${path}`,
    page_url: input.pageUrl,
  });
  return { kind: 'issue', generated: true, href: `${repo}/issues/new?${params.toString()}` };
}
