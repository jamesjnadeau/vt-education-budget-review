/**
 * The public "what changed" list, built from the repository's own history.
 *
 * This file is the pure part: it turns raw commits into tagged entries. Reading
 * git, and guarding against a truncated clone, live in changelog-git.ts.
 *
 * An entry exists only when a change touches something the /changelog page
 * promises to show: legal numbers, formulas, source data, the district list, or
 * a correction. Site-only, tooling, docs and CI changes are left out.
 */

export const CHANGELOG_TAGS = ['Numbers', 'Formulas', 'School data', 'District list', 'Corrections'] as const;
export type ChangelogTag = (typeof CHANGELOG_TAGS)[number];

/** Repo-relative path prefixes (or exact paths) that give a change each tag. */
const TAG_PATHS: Record<ChangelogTag, readonly string[]> = {
  Numbers: ['model/parameters/', 'model/statute/', 'model/goldens/'],
  Formulas: ['model/src/'],
  'School data': ['warehouse/', 'intake/', 'collectors/', 'news-log/'],
  'District list': ['registry/entities/', 'registry/groupings.yaml', 'registry/raw/'],
  Corrections: ['registry/corrections.yaml'],
};

export interface RawCommit {
  sha: string;
  parents: string[];
  /** Committer date, YYYY-MM-DD. */
  date: string;
  subject: string;
  body: string;
  /** Repo-relative files changed against the first parent. */
  paths: string[];
  /**
   * For a merge: the commits it brought in (newest first, first-parent walk of the
   * merged side). Read only when the merge has no title of its own.
   */
  mergedSide?: Array<Pick<RawCommit, 'subject' | 'body' | 'parents'>>;
}

export interface ChangelogEntry {
  sha: string;
  date: string;
  pr: number | null;
  title: string;
  tags: ChangelogTag[];
}

export interface ChangelogData {
  generated: string;
  repositoryUrl: string | null;
  entries: ChangelogEntry[];
}

/**
 * Notes and tests inside a data directory are not data changes. The news log is
 * the exception: it is nothing but markdown, and each file is a record.
 */
function countsAsChange(path: string): boolean {
  if (path.endsWith('.test.ts')) return false;
  if (path.endsWith('.md')) return path.startsWith('news-log/');
  return true;
}

export function tagsForPaths(paths: readonly string[]): ChangelogTag[] {
  const counted = paths.filter(countsAsChange);
  return CHANGELOG_TAGS.filter((tag) => counted.some((p) => TAG_PATHS[tag].some((prefix) => p.startsWith(prefix))));
}

const TRAILING_PR = /\s+\(#(\d+)\)\s*$/;

function stripPr(text: string): { title: string; pr: number | null } {
  const m = TRAILING_PR.exec(text);
  return m ? { title: text.slice(0, m.index), pr: Number(m[1]) } : { title: text, pr: null };
}

/** The headline and PR number for a commit, or null when the commit should not be listed. */
export function titleOf(c: Pick<RawCommit, 'subject' | 'body' | 'parents'>): { title: string; pr: number | null } | null {
  const isMerge = c.parents.length > 1;
  if (!isMerge) return stripPr(c.subject);

  const prMerge = /^Merge pull request #(\d+) from /.exec(c.subject);
  if (prMerge) {
    const pr = Number(prMerge[1]);
    const first = c.body.split('\n').find((l) => l.trim() !== '');
    return { title: first ? stripPr(first.trim()).title : c.subject, pr };
  }

  // "Merge branch 'x': what it did" and "Merge x: what it did" carry a title
  // after the colon; plain branch syncs ("Merge origin/main") carry none and
  // are not changes.
  const branch = /^Merge (?:branch )?(?:'[^']*'|[^\s:]+): (.+)$/.exec(c.subject);
  return branch?.[1] ? { title: branch[1].trim(), pr: null } : null;
}

export const MAX_TITLE_LENGTH = 140;

function clip(title: string): string {
  return title.length <= MAX_TITLE_LENGTH ? title : `${title.slice(0, MAX_TITLE_LENGTH - 1).trimEnd()}…`;
}

/**
 * A plain branch sync ("Merge origin/main") has no title, but when the branch was
 * fast-forwarded into main it is the only first-parent commit that records what
 * arrived. Dropping it would hide real changes, so it takes the headline of the
 * newest titled commit on the side it merged in.
 */
function headlineOf(c: RawCommit): { title: string; pr: number | null } | null {
  const own = titleOf(c);
  if (own) return own;
  for (const m of c.mergedSide ?? []) {
    const t = titleOf(m);
    if (t) return t;
  }
  return null;
}

export function buildEntries(commits: readonly RawCommit[]): ChangelogEntry[] {
  const entries: ChangelogEntry[] = [];
  for (const c of commits) {
    const tags = tagsForPaths(c.paths);
    if (tags.length === 0) continue;
    const t = headlineOf(c);
    if (!t) continue;
    entries.push({ sha: c.sha, date: c.date, pr: t.pr, title: clip(t.title), tags });
  }
  return entries;
}
