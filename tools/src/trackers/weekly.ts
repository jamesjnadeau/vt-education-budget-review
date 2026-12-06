/**
 * The commands behind `npm run trackers:weekly`: `prepare`, `check` and `finish`. They are functions
 * over an injected environment (git/gh/npm runner, network check, clock) so they can be tested against
 * throwaway repositories. Design: docs/superpowers/specs/2026-12-06-trackers-weekly-job-design.md.
 */
import { createHash } from 'node:crypto';
import { appendFileSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

import { parse as parseYaml } from 'yaml';

import { CONFIG } from '../config.ts';
import { readGroupSources } from '../group-sources.ts';
import { chooseBranch, isAllowedBranch, type OpenPr } from './branch.ts';
import { renderBrief } from './brief.ts';
import { judgeGroup, type Verdict } from './judge.ts';
import { addLinks, type LinkProposal } from './links.ts';
import { mergeBody, renderWeek, type WeekSummary } from './pr-body.ts';
import { parseReport, type WeeklyReport } from './report.ts';
import { checkTrackerFile } from './tracker.ts';

export interface Env {
  /** The repository root (the job's clone). */
  root: string;
  run(cmd: string, args: string[], opts?: { cwd?: string }): { code: number; stdout: string; stderr: string };
  /** True when a GET of the URL answers 2xx. */
  fetchOk(url: string): Promise<boolean>;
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
}

const WORK_DIR = '.trackers-weekly';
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

function git(env: Env, args: string[], what = `git ${args.join(' ')}`): string {
  const r = env.run('git', args, { cwd: env.root });
  if (r.code !== 0) fail(`${what} failed: ${(r.stderr || r.stdout).trim().split('\n')[0] ?? ''}`);
  return r.stdout;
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

function ensureDependencies(env: Env): void {
  const lock = join(env.root, 'package-lock.json');
  const hash = createHash('sha256').update(existsSync(lock) ? readFileSync(lock) : '').digest('hex');
  const marker = join(env.root, 'node_modules', '.trackers-weekly-lock');
  if (existsSync(marker) && readFileSync(marker, 'utf8') === hash) return;
  const r = env.run('npm', ['ci'], { cwd: env.root });
  if (r.code !== 0) fail('npm ci failed.');
  mkdirSync(join(env.root, 'node_modules'), { recursive: true });
  writeFileSync(marker, hash);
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

  const listed = env.run('gh', ['pr', 'list', '--state', 'open', '--json', 'number,headRefName,updatedAt'], { cwd: env.root });
  let openPrs: OpenPr[] = [];
  try {
    openPrs = JSON.parse(listed.stdout || '[]') as OpenPr[];
  } catch {
    fail('Could not read the list of open pull requests from gh.');
  }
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
  writeFileSync(join(work, 'run.json'), JSON.stringify(run, null, 2));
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
  const path = join(env.root, WORK_DIR, 'run.json');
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

function changedPaths(env: Env): string[] {
  return git(env, ['status', '--porcelain', '--untracked-files=all'])
    .split('\n')
    .filter((l) => l.trim() !== '')
    .map((l) => l.slice(3).replace(/^"|"$/g, ''));
}

/** Judges every group, applies the verdicts, adds proposed links, checks, commits, pushes, and opens or updates the PR. */
export async function finish(env: Env, opts: { groups?: number[] | undefined }): Promise<FinishResult> {
  const run = readRun(env);
  const groups = opts.groups && opts.groups.length > 0 ? run.groups.filter((g) => opts.groups!.includes(g)) : run.groups;
  const branch = git(env, ['rev-parse', '--abbrev-ref', 'HEAD']).trim();
  if (!isAllowedBranch(run.branch) || branch !== run.branch) fail(`The clone is on "${branch}", not the run's branch "${run.branch}". Nothing was pushed.`);

  // Nothing outside the groups' tracker files may have changed: not other groups, not the registry, not code.
  const allowed = new Set(groups.map(trackerPathOf));
  const stray = changedPaths(env).filter((p) => !allowed.has(p));
  if (stray.length > 0) fail(`Unexpected changes outside this run's tracker files: ${stray.join(', ')}. Nothing was pushed.`);

  const verdicts: Verdict[] = [];
  const reports = new Map<number, WeeklyReport>();
  const why = new Map<number, string>();
  for (const group of groups) {
    const path = trackerPathOf(group);
    const before = git(env, ['show', `HEAD:${path}`]);
    const after = readFileSync(join(env.root, path), 'utf8');
    const { report, why: reason } = readReport(env, run, group);
    if (report) reports.set(group, report);
    else if (reason) why.set(group, reason);
    const verdict = await judgeGroup({ group, before, after, report, runDate: run.runDate, fetchOk: (u) => env.fetchOk(u) });
    verdicts.push(verdict);
    if (verdict.status === 'changed') writeFileSync(join(env.root, path), verdict.text);
    else if (after !== before) git(env, ['checkout', '--', path]);
  }

  // New links proposed by valid reports, whatever happened to that group's file.
  const proposals: LinkProposal[] = [...reports.values()].flatMap((r) => r.new_links.map((l) => ({ group: r.group, ...l })));
  const sourcesPath = join(env.root, SOURCES_PATH);
  const links = addLinks(readFileSync(sourcesPath, 'utf8'), proposals, {
    runDate: run.runDate,
    publishedGroups: publishedCommittees(env).map((g) => g.group),
    documentUrl: `${repoUrl(env)}/blob/main/docs/trackers-weekly-job.md`,
  });
  if (links.added.length > 0) writeFileSync(sourcesPath, links.text);

  const changed = verdicts.filter((v): v is Extract<Verdict, { status: 'changed' }> => v.status === 'changed');
  const restored = verdicts.flatMap((v) => (v.status === 'restored' ? [{ group: v.group, reasons: v.reasons }] : []));
  const failed = groups.filter((g) => !reports.has(g));
  const result: FinishResult = {
    status: 'no-changes', prNumber: run.reusePr, prUrl: run.reusePr ? `${repoUrl(env)}/pull/${run.reusePr}` : null, branch: run.branch,
    changed: changed.map((v) => v.group), restored, failed, linksAdded: links.added.length, otherOpenPrs: run.otherOpenPrs,
  };
  if (changed.length === 0 && links.added.length === 0) return result;

  // The checks, before anything leaves this machine. File hashes are not checked: the sandbox has no LFS copies.
  const checks: string[] = [];
  for (const args of [['run', 'validate', '--', '--no-hashes'], ['run', 'build:data'], ['run', 'build:site']]) {
    const r = env.run('npm', args, { cwd: env.root });
    const name = `npm ${args.join(' ')}`;
    if (r.code !== 0) fail(`${name} failed: ${(r.stderr || r.stdout).trim().split('\n').slice(-1)[0] ?? ''}. Nothing was pushed.`);
    checks.push(args[2] === 'validate' ? `${name}: ok (file hashes were not checked)` : `${name}: ok`);
  }

  const files = [...changed.map((v) => trackerPathOf(v.group)), ...(links.added.length > 0 ? [SOURCES_PATH] : [])];
  git(env, ['add', '--', ...files]);
  git(env, ['commit', '-m', `trackers: weekly update ${run.runDate}`]);
  git(env, ['push', 'origin', run.branch]);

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
    notAdded: links.notAdded.map((n) => ({ url: n.proposal.url, reason: n.reason })),
    checks,
  };
  const section = renderWeek(summary);
  const bodyFile = join(env.root, WORK_DIR, 'pr-body.md');

  if (run.reusePr !== null) {
    const existing = env.run('gh', ['pr', 'view', String(run.reusePr), '--json', 'body', '--jq', '.body'], { cwd: env.root }).stdout;
    writeFileSync(bodyFile, mergeBody(existing, run.runDate, section));
    const r = env.run('gh', ['pr', 'edit', String(run.reusePr), '--body-file', bodyFile], { cwd: env.root });
    if (r.code !== 0) fail(`gh pr edit failed: ${r.stderr.trim()}. The commit was pushed to ${run.branch}.`);
  } else {
    writeFileSync(bodyFile, section);
    const r = env.run('gh', ['pr', 'create', '--base', 'main', '--head', run.branch, '--title', `trackers: weekly update ${run.runDate}`, '--body-file', bodyFile], { cwd: env.root });
    if (r.code !== 0) fail(`gh pr create failed: ${r.stderr.trim()}. The commit was pushed to ${run.branch}.`);
    const url = r.stdout.trim().split('\n').pop() ?? '';
    result.prUrl = url;
    result.prNumber = Number(/(\d+)\/?$/.exec(url)?.[1] ?? NaN) || null;
  }
  return { ...result, status: 'pushed' };
}
