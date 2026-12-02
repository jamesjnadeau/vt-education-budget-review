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
import { buildEntries, titleOf, type ChangelogData, type RawCommit } from './changelog.ts';
import { REPO_ROOT } from './paths.ts';

/**
 * A complete history reaches the project's first commit. That holds for any
 * branch or deploy preview, however old its base, and needs no hand-kept count.
 */
export function historyProblem(h: { reachesRoot: boolean; shallow: boolean }): string | null {
  if (h.shallow) {
    return 'The git clone is shallow, so the change history is incomplete. Fetch the full history (git fetch --unshallow).';
  }
  if (!h.reachesRoot) {
    return 'The git history does not reach the first commit, so the clone looks truncated.';
  }
  return null;
}

function reachesRoot(cwd: string): boolean {
  return git(['rev-list', '--max-parents=0', 'HEAD'], cwd).trim() !== '';
}

function git(args: string[], cwd: string): string {
  return execFileSync('git', args, { cwd, encoding: 'utf8', maxBuffer: 256 * 1024 * 1024 });
}

function isShallow(cwd: string): boolean {
  return git(['rev-parse', '--is-shallow-repository'], cwd).trim() === 'true';
}

/** The commits a merge brought in, newest first, following only the merged side's first parents. */
function readMergedSide(first: string, second: string, cwd: string): NonNullable<RawCommit['mergedSide']> {
  const FIELD = '\x1f';
  const RECORD = '\x1e';
  const log = git(['log', '--first-parent', `--format=%P${FIELD}%B${RECORD}`, `${first}..${second}`], cwd);
  return log
    .split(RECORD)
    .filter((r) => r.trim() !== '')
    .map((r) => {
      const [parents = '', message = ''] = r.replace(/^\n/, '').split(FIELD);
      const [subject = '', ...bodyLines] = message.split('\n');
      return { parents: parents.split(' ').filter(Boolean), subject, body: bodyLines.join('\n').trim() };
    });
}

export function readFirstParentCommits(cwd: string = REPO_ROOT): RawCommit[] {
  const FIELD = '\x1f';
  const RECORD = '\x1e';
  // %B (the whole message), split below: %s joins the first paragraph into one
  // line when a message has no blank line after its first line.
  const log = git(['log', '--first-parent', `--format=%H${FIELD}%P${FIELD}%cs${FIELD}%B${RECORD}`], cwd);
  const commits: RawCommit[] = [];
  for (const record of log.split(RECORD)) {
    const text = record.replace(/^\n/, '');
    if (text.trim() === '') continue;
    const [sha = '', parents = '', date = '', message = ''] = text.split(FIELD);
    const [subject = '', ...bodyLines] = message.split('\n');
    const parentList = parents.split(' ').filter(Boolean);
    const first = parentList[0];
    const names = first
      ? git(['diff', '--name-only', first, sha], cwd)
      : git(['show', '--name-only', '--format=', sha], cwd);
    const commit: RawCommit = {
      sha,
      parents: parentList,
      date,
      subject,
      body: bodyLines.join('\n').trim(),
      paths: names.split('\n').filter(Boolean),
    };
    const second = parentList[1];
    if (first && second && titleOf(commit) === null) commit.mergedSide = readMergedSide(first, second, cwd);
    commits.push(commit);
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
  const problem = historyProblem({ reachesRoot: reachesRoot(cwd), shallow: isShallow(cwd) });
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
