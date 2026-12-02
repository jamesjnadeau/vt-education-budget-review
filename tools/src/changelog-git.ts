/**
 * Reads this repository's first-parent history for the /changelog page.
 *
 * The history is the data, so a truncated clone must never turn into a short
 * page that looks complete. Netlify builds from its own clone; if that clone is
 * shallow we try to deepen it, and if the history is still short the build
 * fails (in CI) rather than publishing a partial record.
 */

import { execFileSync } from 'node:child_process';

import { CONFIG } from './config.ts';
import { buildEntries, type ChangelogData, type RawCommit } from './changelog.ts';
import { REPO_ROOT } from './paths.ts';

/** First-parent commits on main when this was written was 302; history only grows. */
export const MIN_FIRST_PARENT_COMMITS = 300;

export function historyProblem(h: { firstParentCount: number; shallow: boolean }): string | null {
  if (h.shallow) {
    return 'The git clone is shallow, so the change history is incomplete. Fetch the full history (git fetch --unshallow).';
  }
  if (h.firstParentCount < MIN_FIRST_PARENT_COMMITS) {
    return `Only ${h.firstParentCount} commits of history were found; expected at least ${MIN_FIRST_PARENT_COMMITS}. The clone looks truncated.`;
  }
  return null;
}

function git(args: string[], cwd: string): string {
  return execFileSync('git', args, { cwd, encoding: 'utf8', maxBuffer: 256 * 1024 * 1024 });
}

function isShallow(cwd: string): boolean {
  return git(['rev-parse', '--is-shallow-repository'], cwd).trim() === 'true';
}

export function readFirstParentCommits(cwd: string = REPO_ROOT): RawCommit[] {
  const FIELD = '\x1f';
  const RECORD = '\x1e';
  const log = git(['log', '--first-parent', `--format=%H${FIELD}%P${FIELD}%cs${FIELD}%s${FIELD}%b${RECORD}`], cwd);
  const commits: RawCommit[] = [];
  for (const record of log.split(RECORD)) {
    const text = record.replace(/^\n/, '');
    if (text.trim() === '') continue;
    const [sha = '', parents = '', date = '', subject = '', ...rest] = text.split(FIELD);
    const parentList = parents.split(' ').filter(Boolean);
    const first = parentList[0];
    const names = first
      ? git(['diff', '--name-only', first, sha], cwd)
      : git(['show', '--name-only', '--format=', sha], cwd);
    commits.push({
      sha,
      parents: parentList,
      date,
      subject,
      body: rest.join(FIELD),
      paths: names.split('\n').filter(Boolean),
    });
  }
  return commits;
}

export interface LoadOptions {
  /** Throw on a truncated history. Defaults to true under CI (Netlify sets CI). */
  strict?: boolean;
  cwd?: string;
}

export function loadChangelog(opts: LoadOptions = {}): ChangelogData {
  const cwd = opts.cwd ?? REPO_ROOT;
  const strict = opts.strict ?? Boolean(process.env['CI']);

  if (isShallow(cwd)) {
    try {
      git(['fetch', '--unshallow', '--quiet'], cwd);
    } catch {
      // Falls through to the check below, which reports it.
    }
  }

  const commits = readFirstParentCommits(cwd);
  const problem = historyProblem({ firstParentCount: commits.length, shallow: isShallow(cwd) });
  if (problem) {
    if (strict) throw new Error(`changelog: ${problem}`);
    console.warn(`changelog: ${problem} The /changelog page will be incomplete.`);
  }

  return {
    generated: new Date().toISOString(),
    repositoryUrl: CONFIG.repositoryUrl,
    entries: buildEntries(commits),
  };
}
