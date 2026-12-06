/**
 * The commands behind `npm run trackers:weekly`: `prepare`, `check` and `finish`. They are functions
 * over an injected environment (git/gh/npm runner, network check, clock) so they can be tested against
 * throwaway repositories. Design: docs/superpowers/specs/2026-12-06-trackers-weekly-job-design.md.
 */
import { appendFileSync, existsSync, lstatSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

import { parse as parseYaml } from 'yaml';

import { CONFIG } from '../config.ts';
import { readGroupSources } from '../group-sources.ts';
import { chooseBranch, isAllowedBranch, type OpenPr } from './branch.ts';
import { renderBrief } from './brief.ts';
import { judgeGroup, type Verdict } from './judge.ts';
import { addLinks, screenProposals, type LinkProposal } from './links.ts';
import { mergeBody, renderWeek, type WeekSummary } from './pr-body.ts';
import { parseReport, type WeeklyReport } from './report.ts';
import { checkTrackerFile } from './tracker.ts';

export interface Env {
  /** The repository root (the job's clone). */
  root: string;
  run(cmd: string, args: string[], opts?: { cwd?: string }): { code: number; stdout: string; stderr: string };
  /** True when a GET of the URL answers 2xx. */
  fetchOk(url: string): Promise<boolean | 'blocked'>;
  now(): Date;
  newId(): string;
}

export interface Manifest {
  runId: string;
  runDate: string;
  branch: string;
  reusePr: number | null;
  otherOpenPrs: number[];
  groups: { group: number; name: string; trackerPath: string; briefPath: string; reportPath: string; siteCount: number }[];
}

export interface FinishResult {
  status: 'no-changes' | 'pushed';
  prNumber: number | null;
  prUrl: string | null;
  branch: string;
  changed: number[];
  restored: { group: number; reasons: string[] }[];
  failed: number[];
  linksAdded: number;
  otherOpenPrs: number[];
  /** Untracked files a subagent left in the clone, deleted by `finish`. */
  strays: string[];
}

const WORK_DIR = '.trackers-weekly';
/** Run state lives inside .git, away from the working files a subagent is pointed at. */
const RUN_FILE = ['.git', 'trackers-weekly', 'run.json'] as const;
const BASE_BRANCH = 'main';
const SOURCES_PATH = 'registry/group-sources.yaml';
const FALLBACK_REPO_URL = 'https://github.com/jamesjnadeau/vt-education-budget-review';

const fail = (message: string): never => {
  throw new Error(`[CRON_FAILURE] ${message}`);
};

export const trackerPathOf = (group: number): string => `site/src/content/trackers/${group}.md`;

/** The New York calendar day of `d`, as YYYY-MM-DD. */
export function easternDate(d: Date): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/New_York', year: 'numeric', month: '2-digit', day: '2-digit' }).format(d);
}

// A subagent can write to .git/hooks, so no hook ever runs.
const NO_HOOKS = ['-c', 'core.hooksPath=/dev/null'];

const lastLines = (text: string, n = 3): string => text.trim().split('\n').slice(-n).join(' | ');

function git(env: Env, args: string[], what = `git ${args.join(' ')}`): string {
  const r = env.run('git', [...NO_HOOKS, ...args], { cwd: env.root });
  if (r.code !== 0) fail(`${what} failed: ${lastLines(r.stderr || r.stdout)}`);
  return r.stdout;
}

/** The open pull requests the job may add to: from this repository, into the base branch. */
function listOpenPrs(env: Env): OpenPr[] {
  const r = env.run('gh', ['pr', 'list', '--state', 'open', '--limit', '200', '--json', 'number,headRefName,updatedAt,isCrossRepository,baseRefName'], { cwd: env.root });
  if (r.code !== 0) return fail(`gh could not list the open pull requests (${lastLines(r.stderr)}). Nothing was changed.`);
  let all: (OpenPr & { isCrossRepository?: boolean; baseRefName?: string })[];
  try {
    all = JSON.parse(r.stdout || '[]');
  } catch {
    return fail('gh printed a list of pull requests that could not be read.');
  }
  return all.filter((p) => p.isCrossRepository !== true && (p.baseRefName ?? BASE_BRANCH) === BASE_BRANCH);
}

function repoUrl(env: Env): string {
  const origin = env.run('git', ['remote', 'get-url', 'origin'], { cwd: env.root }).stdout.trim();
  const m = /github\.com[:/]([^/\s]+\/[^/\s]+?)(?:\.git)?$/.exec(origin);
  return m ? `https://github.com/${m[1]}` : (CONFIG.repositoryUrl ?? FALLBACK_REPO_URL);
}

function publishedCommittees(env: Env): { group: number; name: string }[] {
  const doc = parseYaml(readFileSync(join(env.root, 'registry/groupings.yaml'), 'utf8')) as {
    reassignment?: { roster_published?: boolean; committees?: { number: number; name: string }[] };
  };
  const r = doc.reassignment;
  if (!r?.roster_published || !r.committees?.length) return fail('The facilitators\' committee roster is not published, so there are no trackers.');
  return r.committees.map((c) => ({ group: c.number, name: c.name })).sort((a, b) => a.group - b.group);
}

function selectGroups(all: { group: number; name: string }[], wanted?: number[]): { group: number; name: string }[] {
  if (!wanted || wanted.length === 0) return all;
  const unknown = wanted.filter((n) => !all.some((g) => g.group === n));
  if (unknown.length > 0) fail(`Group ${unknown.join(', ')} is not a published committee.`);
  return all.filter((g) => wanted.includes(g.group));
}

interface RunFile {
  runId: string;
  runDate: string;
  branch: string;
  reusePr: number | null;
  otherOpenPrs: number[];
  groups: number[];
  names: Record<string, string>;
}

/** True when what is in node_modules is what the lock file asks for (optional packages may be absent). */
function installedMatchesLock(env: Env): boolean {
  try {
    const want = (JSON.parse(readFileSync(join(env.root, 'package-lock.json'), 'utf8')) as { packages?: Record<string, { version?: string; link?: boolean; optional?: boolean }> }).packages ?? {};
    const have = (JSON.parse(readFileSync(join(env.root, 'node_modules', '.package-lock.json'), 'utf8')) as { packages?: Record<string, { version?: string }> }).packages ?? {};
    return Object.entries(want).every(([key, v]) => key === '' || v.link || v.optional || have[key]?.version === v.version);
  } catch {
    return false;
  }
}

function ensureDependencies(env: Env): void {
  if (installedMatchesLock(env)) return;
  const r = env.run('npm', ['ci', '--no-audit', '--no-fund'], { cwd: env.root });
  if (r.code !== 0) fail(`npm ci failed: ${lastLines(r.stderr)}`);
}

/** Gets the clone ready: clean, on the right branch, with a brief for each group. */
export async function prepare(env: Env, opts: { groups?: number[] | undefined }): Promise<Manifest> {
  const work = join(env.root, WORK_DIR);

  git(env, ['config', 'user.name', 'Vermont School Budgets bot']);
  git(env, ['config', 'user.email', 'noreply@users.noreply.github.com']);
  env.run('gh', ['auth', 'setup-git'], { cwd: env.root }); // best effort; a push failure says so later

  const exclude = join(env.root, '.git', 'info', 'exclude');
  mkdirSync(join(env.root, '.git', 'info'), { recursive: true });
  const excluded = existsSync(exclude) ? readFileSync(exclude, 'utf8') : '';
  if (!excluded.split('\n').includes(`${WORK_DIR}/`)) appendFileSync(exclude, `${excluded.endsWith('\n') || excluded === '' ? '' : '\n'}${WORK_DIR}/\n`);

  // Whatever an earlier run left behind is discarded.
  rmSync(work, { recursive: true, force: true });
  git(env, ['reset', '--hard']);
  git(env, ['clean', '-fd']);
  git(env, ['fetch', 'origin', '--prune']);

  const openPrs = listOpenPrs(env);
  const remoteBranches = git(env, ['ls-remote', '--heads', 'origin'])
    .split('\n')
    .map((l) => l.split('\t')[1]?.replace(/^refs\/heads\//, ''))
    .filter((b): b is string => Boolean(b));

  const runDate = easternDate(env.now());
  const chosen = chooseBranch({ runDate, openPrs, remoteBranches });
  if (chosen.reusePr !== null) {
    git(env, ['checkout', '-B', chosen.branch, `origin/${chosen.branch}`]);
    const merged = env.run('git', ['merge', '--no-edit', 'origin/main'], { cwd: env.root });
    if (merged.code !== 0) {
      env.run('git', ['merge', '--abort'], { cwd: env.root });
      fail(`Merging origin/main into ${chosen.branch} conflicts. Resolve it by hand, then run again.`);
    }
  } else {
    git(env, ['checkout', '-B', chosen.branch, 'origin/main']);
  }
  ensureDependencies(env);

  const groups = selectGroups(publishedCommittees(env), opts.groups);
  const sources = readGroupSources(join(env.root, SOURCES_PATH));
  const runId = env.newId();
  mkdirSync(join(work, 'briefs'), { recursive: true });
  mkdirSync(join(work, 'reports'), { recursive: true });

  const manifestGroups: Manifest['groups'] = groups.map((g) => {
    const trackerPath = trackerPathOf(g.group);
    if (!existsSync(join(env.root, trackerPath))) fail(`There is no tracker file for group ${g.group} (${trackerPath}).`);
    const sites = sources.groups.find((s) => s.group === g.group)?.sites ?? [];
    const briefPath = `${WORK_DIR}/briefs/${g.group}.md`;
    const reportPath = `${WORK_DIR}/reports/${g.group}.json`;
    writeFileSync(
      join(env.root, briefPath),
      renderBrief({ group: g.group, name: g.name, runDate, runId, trackerPath, reportPath, sites: sites.map((s) => ({ url: s.url, owner: s.owner, districts: s.districts })) }),
    );
    return { group: g.group, name: g.name, trackerPath, briefPath, reportPath, siteCount: sites.length };
  });

  const run: RunFile = {
    runId, runDate, branch: chosen.branch, reusePr: chosen.reusePr, otherOpenPrs: chosen.otherOpenPrs,
    groups: groups.map((g) => g.group), names: Object.fromEntries(groups.map((g) => [String(g.group), g.name])),
  };
  mkdirSync(join(env.root, '.git', 'trackers-weekly'), { recursive: true });
  writeFileSync(join(env.root, ...RUN_FILE), JSON.stringify(run, null, 2));
  return { runId, runDate, branch: chosen.branch, reusePr: chosen.reusePr, otherOpenPrs: chosen.otherOpenPrs, groups: manifestGroups };
}

/** Runs every tracker check on one group's file; the line-numbered error is what a subagent fixes. */
export function check(env: Env, group: number): { ok: boolean; message: string } {
  const path = join(env.root, trackerPathOf(group));
  if (!existsSync(path)) return { ok: false, message: `There is no file ${trackerPathOf(group)}.` };
  const r = checkTrackerFile(String(group), readFileSync(path, 'utf8'));
  return r.ok ? { ok: true, message: 'ok' } : { ok: false, message: r.error };
}

function readRun(env: Env): RunFile {
  const path = join(env.root, ...RUN_FILE);
  if (!existsSync(path)) return fail('There is no run to finish. Run `npm run trackers:weekly -- prepare` first.');
  return JSON.parse(readFileSync(path, 'utf8')) as RunFile;
}

function readReport(env: Env, run: RunFile, group: number): { report: WeeklyReport | null; why: string | null } {
  const path = join(env.root, WORK_DIR, 'reports', `${group}.json`);
  if (!existsSync(path)) return { report: null, why: 'no report was written' };
  let raw: unknown;
  try {
    raw = JSON.parse(readFileSync(path, 'utf8'));
  } catch {
    return { report: null, why: 'the report is not valid JSON' };
  }
  const parsed = parseReport(raw, run.runId, group);
  return parsed.ok ? { report: parsed.report, why: null } : { report: null, why: parsed.reason };
}

/** What `git status` reports, one entry per path, with the two-letter code. Index changes are undone first. */
function statusEntries(env: Env): { code: string; path: string }[] {
  git(env, ['reset', '-q']);
  const raw = git(env, ['status', '--porcelain', '-z', '--untracked-files=all', '--no-renames']);
  return raw.split('\0').filter((e) => e !== '').map((e) => ({ code: e.slice(0, 2), path: e.slice(3) }));
}

/** The text of a tracker file, or why it cannot be used: gone, a link, a directory, executable, not UTF-8. */
function readTrackerFile(env: Env, path: string): { ok: true; text: string } | { ok: false; reason: string } {
  const full = join(env.root, path);
  let st;
  try {
    st = lstatSync(full);
  } catch {
    return { ok: false, reason: 'the file was deleted' };
  }
  if (st.isSymbolicLink()) return { ok: false, reason: 'the file was replaced by a symbolic link' };
  if (!st.isFile()) return { ok: false, reason: 'the path is not a regular file' };
  if ((st.mode & 0o111) !== 0) return { ok: false, reason: 'the file was given execute permission' };
  try {
    return { ok: true, text: new TextDecoder('utf-8', { fatal: true }).decode(readFileSync(full)) };
  } catch {
    return { ok: false, reason: 'the file is not valid UTF-8' };
  }
}

function restoreFile(env: Env, path: string): void {
  rmSync(join(env.root, path), { recursive: true, force: true });
  git(env, ['checkout', '--', path]);
}

function runChecks(env: Env): string[] {
  const checks: string[] = [];
  // File hashes are not checked: the sandbox has no copies of the large intake files.
  for (const args of [['run', 'validate', '--', '--no-hashes'], ['run', 'build:data'], ['run', 'build:site']]) {
    const r = env.run('npm', args, { cwd: env.root });
    const name = `npm ${args.join(' ')}`;
    if (r.code !== 0) fail(`${name} failed: ${lastLines(r.stderr || r.stdout, 1)}. Nothing was pushed.`);
    checks.push(args[1] === 'validate' ? `${name}: ok (file hashes were not checked)` : `${name}: ok`);
  }
  return checks;
}

/** Judges every group, applies the verdicts, adds proposed links, checks, commits, pushes, and opens or updates the PR. */
export async function finish(env: Env, opts: { groups?: number[] | undefined }): Promise<FinishResult> {
  const run = readRun(env);
  const groups = opts.groups && opts.groups.length > 0 ? run.groups.filter((g) => opts.groups!.includes(g)) : run.groups;
  const branch = git(env, ['rev-parse', '--abbrev-ref', 'HEAD']).trim();
  if (!isAllowedBranch(run.branch) || branch !== run.branch) fail(`The clone is on "${branch}", not the run's branch "${run.branch}". Nothing was pushed.`);

  // Only the groups' tracker files may differ from the branch. A changed tracked file anywhere else
  // stops the run; a file a subagent left lying around (untracked) is deleted and reported.
  const allowed = new Set(groups.map(trackerPathOf));
  const entries = statusEntries(env);
  const modified = entries.filter((e) => e.code !== '??' && !allowed.has(e.path));
  if (modified.length > 0) fail(`Unexpected changes outside this run's tracker files: ${modified.map((e) => e.path).join(', ')}. Nothing was pushed.`);
  const strays = entries.filter((e) => e.code === '??' && !allowed.has(e.path)).map((e) => e.path);
  for (const path of strays) rmSync(join(env.root, path), { recursive: true, force: true });

  const verdicts: Verdict[] = [];
  const reports = new Map<number, WeeklyReport>();
  const why = new Map<number, string>();
  for (const group of groups) {
    const path = trackerPathOf(group);
    const before = git(env, ['show', `HEAD:${path}`]);
    const { report, why: reason } = readReport(env, run, group);
    if (report) reports.set(group, report);
    else if (reason) why.set(group, reason);
    const file = readTrackerFile(env, path);
    if (!file.ok) {
      restoreFile(env, path);
      verdicts.push({ group, status: 'restored', reasons: [`The tracker file was put back: ${file.reason}.`] });
      continue;
    }
    const verdict = await judgeGroup({ group, before, after: file.text, report, runDate: run.runDate, fetchOk: (u) => env.fetchOk(u) });
    verdicts.push(verdict);
    if (verdict.status === 'changed') writeFileSync(join(env.root, path), verdict.text);
    else if (file.text !== before) restoreFile(env, path);
  }

  // New links proposed by valid reports, whatever happened to that group's file, after screening.
  const proposals: LinkProposal[] = [...reports.values()].flatMap((r) => r.new_links.map((l) => ({ group: r.group, ...l })));
  const screened = screenProposals(proposals);
  const sourcesPath = join(env.root, SOURCES_PATH);
  const links = addLinks(readFileSync(sourcesPath, 'utf8'), screened.accepted, {
    runDate: run.runDate,
    publishedGroups: publishedCommittees(env).map((g) => g.group),
    documentUrl: `${repoUrl(env)}/blob/main/docs/trackers-weekly-job.md`,
  });
  if (links.added.length > 0) writeFileSync(sourcesPath, links.text);
  const notAdded = [...screened.rejected, ...links.notAdded].map((n) => ({ url: n.proposal.url, reason: n.reason }));

  const changed = verdicts.filter((v): v is Extract<Verdict, { status: 'changed' }> => v.status === 'changed');
  const restored = verdicts.flatMap((v) => (v.status === 'restored' ? [{ group: v.group, reasons: v.reasons }] : []));
  const failed = groups.filter((g) => !reports.has(g));

  // Which pull request to add to comes from gh now, not from a file a subagent could have edited.
  const reusePr = listOpenPrs(env).find((p) => p.headRefName === run.branch)?.number ?? null;
  const result: FinishResult = {
    status: 'no-changes', prNumber: reusePr, prUrl: reusePr ? `${repoUrl(env)}/pull/${reusePr}` : null, branch: run.branch,
    changed: changed.map((v) => v.group), restored, failed, linksAdded: links.added.length, otherOpenPrs: run.otherOpenPrs, strays,
  };
  if (changed.length === 0 && links.added.length === 0) return result;

  // The checks, before anything leaves this machine.
  let checks = runChecks(env);

  const files = [...changed.map((v) => trackerPathOf(v.group)), ...(links.added.length > 0 ? [SOURCES_PATH] : [])];
  git(env, ['add', '--', ...files]);
  git(env, ['commit', '-q', '-m', `trackers: weekly update ${run.runDate}`]);
  // Only the expected files, only edited, never a link or a changed mode.
  const committed = git(env, ['diff-tree', '--no-commit-id', '--raw', '-r', '--no-renames', 'HEAD']).split('\n').filter(Boolean);
  const unexpected = committed.filter((line) => {
    const m = /^:(\d+) (\d+) \S+ \S+ (\S)\t(.+)$/.exec(line);
    return !m || m[1] !== '100644' || m[2] !== '100644' || m[3] !== 'M' || !files.includes(m[4]!);
  });
  if (unexpected.length > 0) {
    git(env, ['reset', '-q', '--hard', 'HEAD~1']);
    fail(`The commit would contain something other than edits to ${files.join(', ')}: ${unexpected.join('; ')}. Nothing was pushed.`);
  }

  const pushed = env.run('git', [...NO_HOOKS, 'push', 'origin', run.branch], { cwd: env.root });
  if (pushed.code !== 0) {
    // Someone (a reviewer) may have added to the branch since prepare. Take their commits in and try once more.
    git(env, ['fetch', 'origin', run.branch], 'fetching the pull request branch');
    const merged = env.run('git', [...NO_HOOKS, 'merge', '--no-edit', `origin/${run.branch}`], { cwd: env.root });
    if (merged.code !== 0) {
      env.run('git', [...NO_HOOKS, 'merge', '--abort'], { cwd: env.root });
      fail(`The push was rejected (${lastLines(pushed.stderr)}) and merging the branch's new commits conflicts. The commit is only local.`);
    }
    checks = runChecks(env);
    git(env, ['push', 'origin', run.branch], `pushing ${run.branch}`);
  }

  const summary: WeekSummary = {
    runDate: run.runDate,
    rows: groups.map((group) => {
      const v = verdicts.find((x) => x.group === group)!;
      const status = !reports.has(group) ? 'failed' : v.status;
      const note = v.status === 'restored' ? v.reasons.join(' ') : !reports.has(group) ? (why.get(group) ?? '') : undefined;
      return { group, status, ...(note ? { note } : {}) };
    }),
    changes: changed.flatMap((v) => v.changes.map((change) => ({ group: v.group, change }))),
    failedPages: [...reports.values()].flatMap((r) => r.pages.filter((p) => p.status !== 'ok').map((p) => ({ group: r.group, ...p }))),
    proposed: links.added.map((p) => ({ group: p.group, url: p.url, owner: p.owner })),
    alreadyListed: links.alreadyListed.length,
    unchecked: changed.flatMap((v) => v.unchecked.map((url) => ({ group: v.group, url }))),
    notAdded,
    checks,
  };
  const section = renderWeek(summary);
  const bodyFile = join(env.root, WORK_DIR, 'pr-body.md');
  mkdirSync(join(env.root, WORK_DIR), { recursive: true });

  if (reusePr !== null) {
    const view = env.run('gh', ['pr', 'view', String(reusePr), '--json', 'body', '--jq', '.body'], { cwd: env.root });
    if (view.code !== 0) fail(`gh could not read the body of pull request ${reusePr} (${lastLines(view.stderr)}). It was left alone. The commit was pushed to ${run.branch}.`);
    writeFileSync(bodyFile, mergeBody(view.stdout, run.runDate, section));
    const r = env.run('gh', ['pr', 'edit', String(reusePr), '--body-file', bodyFile], { cwd: env.root });
    if (r.code !== 0) fail(`gh pr edit failed: ${lastLines(r.stderr)}. The commit was pushed to ${run.branch}.`);
  } else {
    writeFileSync(bodyFile, section);
    const r = env.run('gh', ['pr', 'create', '--base', BASE_BRANCH, '--head', run.branch, '--title', `trackers: weekly update ${run.runDate}`, '--body-file', bodyFile], { cwd: env.root });
    if (r.code !== 0) fail(`gh pr create failed: ${lastLines(r.stderr)}. The commit was pushed to ${run.branch}.`);
    const url = r.stdout.trim().split('\n').pop() ?? '';
    result.prUrl = url;
    result.prNumber = Number(/(\d+)\/?$/.exec(url)?.[1] ?? NaN) || null;
  }
  return { ...result, status: 'pushed' };
}
