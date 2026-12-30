/**
 * The commands behind `npm run timeline:update`: `prepare` and `finish`. Playbook for the scheduled agent:
 * docs/act170-timeline-update-job.md. Same shape and safeguards as the tracker job (tools/src/trackers/weekly.ts):
 * functions over an injected environment, run state inside .git, subagents write only reports, and `finish`
 * decides everything from files and checks, never from what a subagent says it did.
 */
import { appendFileSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

import { parse as parseYaml } from 'yaml';

import { CONFIG } from '../config.ts';
import type { Promise170, TimelineDoc, TimelineSource } from '../timeline/timeline.ts';
import { vermontDate } from '../timeline/timeline.ts';
import type { Env as TrackerEnv } from '../trackers/weekly.ts';
import { checkTimeline } from '../validate/act170-timeline.ts';
import { validateAgainst } from '../validate/schemas.ts';
import { applyEdits, sourceFor, type PromiseEdit } from './apply.ts';
import { renderBrief } from './brief.ts';
import type { EvidenceCheck } from './fetch.ts';
import { fitBody, type EvidenceCheckShown, type RunSummary } from './pr-body.ts';
import { parseReport, type UpdateReport } from './report.ts';
import { selectForCheck } from './select.ts';

/** The tracker job's environment, except an evidence check can also be 'unchecked' (the run's budget is spent). */
export type Env = Omit<TrackerEnv, 'fetchOk'> & { fetchOk(url: string): Promise<EvidenceCheck> };

export const BRANCH_PREFIX = 'timeline/update-';
export const REGISTRY = 'registry/act170-timeline.yaml';
const WORK_DIR = '.timeline-update';
const RUN_DIR = ['.git', 'timeline-update'] as const;
const BASE_BRANCH = 'main';
const FALLBACK_REPO_URL = 'https://github.com/jamesjnadeau/vt-education-budget-review';
// A subagent can write to .git/hooks, so no hook ever runs.
const NO_HOOKS = ['-c', 'core.hooksPath=/dev/null'];

export interface Manifest {
  runId: string;
  runDate: string;
  branch: string;
  reusePr: number | null;
  otherOpenPrs: number[];
  cards: { id: string; title: string; briefPath: string; reportPath: string }[];
}

export interface FinishResult {
  status: 'no-changes' | 'pushed';
  prNumber: number | null;
  prUrl: string | null;
  branch: string;
  /** Cards with a proposed change written to the file. */
  proposed: string[];
  /** Cards checked by a valid report (their checked date moved), including those with a change. */
  checked: string[];
  /** Valid reports whose change was not written, and why. Their check is still recorded. */
  refused: { id: string; reason: string }[];
  /** Cards with no usable report: nothing about them changed. */
  failed: string[];
  otherOpenPrs: number[];
  strays: string[];
}

interface RunFile {
  runId: string;
  runDate: string;
  branch: string;
  /** The commit `prepare` left the branch on. `finish` builds on exactly this commit. */
  head: string;
  reusePr: number | null;
  otherOpenPrs: number[];
  cards: string[];
}

interface OpenPr {
  number: number;
  headRefName: string;
  updatedAt: string;
}

const fail = (message: string): never => {
  throw new Error(`[CRON_FAILURE] ${message}`);
};
const lastLines = (text: string, n = 3): string => text.trim().split('\n').slice(-n).join(' | ');
const isAllowedBranch = (name: string): boolean => name.startsWith(BRANCH_PREFIX) && name.length > BRANCH_PREFIX.length;

function git(env: Env, args: string[], what = `git ${args.join(' ')}`): string {
  const r = env.run('git', [...NO_HOOKS, ...args], { cwd: env.root });
  if (r.code !== 0) fail(`${what} failed: ${lastLines(r.stderr || r.stdout)}`);
  return r.stdout;
}

function listOpenPrs(env: Env): OpenPr[] {
  const r = env.run('gh', ['pr', 'list', '--state', 'open', '--limit', '200', '--json', 'number,headRefName,updatedAt,isCrossRepository,baseRefName'], { cwd: env.root });
  if (r.code !== 0) return fail(`gh could not list the open pull requests (${lastLines(r.stderr)}). Nothing was changed.`);
  let all: (OpenPr & { isCrossRepository?: boolean; baseRefName?: string })[];
  try {
    all = JSON.parse(r.stdout || '[]');
  } catch {
    return fail('gh printed a list of pull requests that could not be read.');
  }
  return all.filter((p) => p.isCrossRepository !== true && (p.baseRefName ?? BASE_BRANCH) === BASE_BRANCH && isAllowedBranch(p.headRefName));
}

function repoUrl(env: Env): string {
  const origin = env.run('git', ['remote', 'get-url', 'origin'], { cwd: env.root }).stdout.trim();
  const m = /github\.com[:/]([^/\s]+\/[^/\s]+?)(?:\.git)?$/.exec(origin);
  return m ? `https://github.com/${m[1]}` : (CONFIG.repositoryUrl ?? FALLBACK_REPO_URL);
}

function installedMatchesLock(env: Env): boolean {
  try {
    const want = (JSON.parse(readFileSync(join(env.root, 'package-lock.json'), 'utf8')) as { packages?: Record<string, { version?: string; link?: boolean; optional?: boolean }> }).packages ?? {};
    const have = (JSON.parse(readFileSync(join(env.root, 'node_modules', '.package-lock.json'), 'utf8')) as { packages?: Record<string, { version?: string }> }).packages ?? {};
    return Object.entries(want).every(([key, v]) => key === '' || v.link || v.optional || have[key]?.version === v.version);
  } catch {
    return false;
  }
}

const readDoc = (text: string): TimelineDoc => parseYaml(text) as TimelineDoc;

/** Gets the clone ready: clean, on the right branch, with a brief for each card due a check. */
export async function prepare(env: Env, opts: { cards?: string[] | undefined }): Promise<Manifest> {
  const work = join(env.root, WORK_DIR);
  git(env, ['config', 'user.name', 'Vermont School Budgets bot']);
  git(env, ['config', 'user.email', 'noreply@users.noreply.github.com']);
  env.run('gh', ['auth', 'setup-git'], { cwd: env.root }); // best effort; a push failure says so later

  const exclude = join(env.root, '.git', 'info', 'exclude');
  mkdirSync(join(env.root, '.git', 'info'), { recursive: true });
  const excluded = existsSync(exclude) ? readFileSync(exclude, 'utf8') : '';
  if (!excluded.split('\n').includes(`${WORK_DIR}/`)) appendFileSync(exclude, `${excluded.endsWith('\n') || excluded === '' ? '' : '\n'}${WORK_DIR}/\n`);

  rmSync(work, { recursive: true, force: true });
  git(env, ['reset', '--hard']);
  git(env, ['clean', '-fd']);
  git(env, ['fetch', 'origin', '--prune']);

  const open = listOpenPrs(env).sort((a, b) => Date.parse(b.updatedAt) - Date.parse(a.updatedAt));
  const runDate = vermontDate(env.now());
  let branch: string;
  let reusePr: number | null = null;
  const [newest, ...others] = open;
  if (newest) {
    branch = newest.headRefName;
    reusePr = newest.number;
    git(env, ['checkout', '-B', branch, `origin/${branch}`]);
    const merged = env.run('git', [...NO_HOOKS, 'merge', '--no-edit', `origin/${BASE_BRANCH}`], { cwd: env.root });
    if (merged.code !== 0) {
      env.run('git', [...NO_HOOKS, 'merge', '--abort'], { cwd: env.root });
      fail(`Merging origin/main into ${branch} conflicts. Resolve it by hand, then run again.`);
    }
  } else {
    const remote = git(env, ['ls-remote', '--heads', 'origin']).split('\n').map((l) => l.split('\t')[1]?.replace(/^refs\/heads\//, '')).filter(Boolean);
    branch = `${BRANCH_PREFIX}${runDate}`;
    for (let n = 2; remote.includes(branch); n += 1) branch = `${BRANCH_PREFIX}${runDate}-${n}`;
    git(env, ['checkout', '-B', branch, `origin/${BASE_BRANCH}`]);
  }
  if (!installedMatchesLock(env)) {
    const r = env.run('npm', ['ci', '--no-audit', '--no-fund'], { cwd: env.root });
    if (r.code !== 0) fail(`npm ci failed: ${lastLines(r.stderr)}`);
  }

  const doc = readDoc(readFileSync(join(env.root, REGISTRY), 'utf8'));
  let due = selectForCheck(doc, runDate);
  if (opts.cards && opts.cards.length > 0) {
    const notDue = opts.cards.filter((id) => !due.some((p) => p.id === id));
    if (notDue.length > 0) fail(`Card ${notDue.join(', ')} is not open and due within 30 days, so it is not checked.`);
    due = due.filter((p) => opts.cards!.includes(p.id));
  }
  const runId = env.newId();
  mkdirSync(join(work, 'briefs'), { recursive: true });
  mkdirSync(join(work, 'reports'), { recursive: true });
  const cards = due.map((p) => {
    const briefPath = join(env.root, WORK_DIR, 'briefs', `${p.id}.md`);
    const reportPath = join(env.root, WORK_DIR, 'reports', `${p.id}.json`);
    writeFileSync(briefPath, renderBrief({ promise: p, doc, runDate, runId, reportPath, root: env.root }));
    return { id: p.id, title: p.title, briefPath, reportPath };
  });
  const head = git(env, ['rev-parse', 'HEAD']).trim();
  const run: RunFile = { runId, runDate, branch, head, reusePr, otherOpenPrs: others.map((p) => p.number), cards: cards.map((c) => c.id) };
  mkdirSync(join(env.root, ...RUN_DIR), { recursive: true });
  writeFileSync(join(env.root, ...RUN_DIR, 'run.json'), JSON.stringify(run, null, 2));
  return { runId, runDate, branch, reusePr, otherOpenPrs: run.otherOpenPrs, cards };
}

function readRun(env: Env): RunFile {
  const path = join(env.root, ...RUN_DIR, 'run.json');
  if (!existsSync(path)) return fail('There is no run to finish. Run `npm run timeline:update -- prepare` first.');
  return JSON.parse(readFileSync(path, 'utf8')) as RunFile;
}

function readReport(env: Env, run: RunFile, id: string): { report: UpdateReport } | { why: string } {
  const path = join(env.root, WORK_DIR, 'reports', `${id}.json`);
  if (!existsSync(path)) return { why: 'no report was written' };
  let raw: unknown;
  try {
    raw = JSON.parse(readFileSync(path, 'utf8'));
  } catch {
    return { why: 'the report is not valid JSON' };
  }
  const parsed = parseReport(raw, run.runId, id);
  return parsed.ok ? { report: parsed.report } : { why: parsed.reason };
}

const errorsOf = (text: string, runDate: string): string[] => {
  const doc = readDoc(text);
  return [
    ...validateAgainst('act170-timeline', doc).map((e) => `${e.path} ${e.message}`),
    ...checkTimeline(doc, REGISTRY, runDate).filter((f) => f.severity === 'error').map((f) => f.message),
  ];
};

function runChecks(env: Env): string[] {
  const steps: [string, string[], string][] = [
    ['npm', ['run', 'validate', '--', '--no-hashes'], 'npm run validate -- --no-hashes: ok (file hashes were not checked)'],
    ['npm', ['run', 'build:data'], 'npm run build:data: ok'],
    ['npm', ['run', 'build:site'], 'npm run build:site: ok'],
    ['npx', ['vitest', 'run', 'tools/src/validate/act170-timeline', 'tools/src/timeline', 'site/src/lib/timeline', 'site/src/scripts/timeline'], 'timeline tests: ok'],
  ];
  return steps.map(([cmd, args, ok]) => {
    const r = env.run(cmd, args, { cwd: env.root });
    if (r.code !== 0) fail(`${cmd} ${args.join(' ')} failed: ${lastLines(r.stderr || r.stdout, 1)}. Nothing was pushed.`);
    return ok;
  });
}

/** Applies the reports to the timeline file, checks, commits, pushes, and opens or updates the pull request. */
export async function finish(env: Env, opts: { cards?: string[] | undefined }): Promise<FinishResult> {
  const run = readRun(env);
  const ids = opts.cards && opts.cards.length > 0 ? run.cards.filter((id) => opts.cards!.includes(id)) : run.cards;
  const branch = git(env, ['rev-parse', '--abbrev-ref', 'HEAD']).trim();
  if (!isAllowedBranch(run.branch) || branch !== run.branch) fail(`The clone is on "${branch}", not the run's branch "${run.branch}". Nothing was pushed.`);
  const headNow = git(env, ['rev-parse', 'HEAD']).trim();
  if (headNow !== run.head) fail(`The branch moved since prepare (${run.head.slice(0, 7)} -> ${headNow.slice(0, 7)}). Nothing was pushed.`);

  // The pull request prepare picked must still be open, on the same branch, before any clean-up or network
  // work, and again at every step that writes.
  const requirePrOpen = (what: string): void => {
    if (run.reusePr === null) return;
    const pr = listOpenPrs(env).find((p) => p.number === run.reusePr);
    if (!pr || pr.headRefName !== run.branch) fail(`Pull request ${run.reusePr} was merged or closed (or moved off ${run.branch}). ${what} Run the job again.`);
  };
  requirePrOpen('Nothing was written or pushed.');

  // Subagents write only reports (ignored by git). Any change to a tracked file, staged or not, stops the
  // run; anything else they left behind is deleted and listed.
  const entries = git(env, ['status', '--porcelain', '-z', '--untracked-files=all', '--no-renames']).split('\0').filter(Boolean).map((e) => ({ code: e.slice(0, 2), path: e.slice(3) }));
  const modified = entries.filter((e) => e.code !== '??');
  if (modified.length > 0) fail(`Unexpected changes to files in the repository: ${modified.map((e) => e.path).join(', ')}. Nothing was pushed.`);
  const strays = entries.filter((e) => e.code === '??').map((e) => e.path);
  for (const path of strays) rmSync(join(env.root, path), { recursive: true, force: true });

  const registryPath = join(env.root, REGISTRY);
  const original = readFileSync(registryPath, 'utf8');
  const doc = readDoc(original);
  const card = (id: string): Promise170 => doc.promises.find((p) => p.id === id) ?? fail(`Card ${id} is no longer in the timeline file.`);

  const reports = new Map<string, UpdateReport>();
  const failed: { id: string; why: string }[] = [];
  for (const id of ids) {
    const r = readReport(env, run, id);
    if ('report' in r) reports.set(id, r.report);
    else failed.push({ id, why: r.why });
  }

  // Every valid report moves its card's checked date. That alone must keep the file valid.
  const checks: PromiseEdit[] = [...reports.keys()].map((id) => ({ id, checked_on: run.runDate }));
  let text = checks.length > 0 ? applyEdits(original, checks, []) : original;
  const baseline = errorsOf(text, run.runDate);
  if (baseline.length > 0) fail(`The timeline file does not pass its checks after recording the checks: ${baseline[0]}. Nothing was pushed.`);

  // Then each proposed change, one at a time, kept only if its pages answer and the file still passes.
  const refused: FinishResult['refused'] = [];
  const proposals: RunSummary['proposals'] = [];
  const added: TimelineSource[] = [];
  for (const [id, report] of reports) {
    const change = report.change;
    if (!change) continue;
    const old = card(id);
    // Which citations the change would add: a page already listed reuses its source; a citation is new
    // unless the card already has the same source with the same locator.
    const newHere: TimelineSource[] = [];
    const fresh = change.evidence.map((e) => {
      const s = sourceFor(doc, e, [...added, ...newHere]);
      if (s.added) newHere.push(s.added);
      return { source: s.id, ...(e.where ? { where: e.where } : {}) };
    });
    const known = (c: { source: string; where?: string }, list: { source: string; where?: string }[]) => list.some((o) => o.source === c.source && (o.where ?? '') === (c.where ?? ''));
    const additions = fresh.filter((c, i) => !known(c, old.evidence) && !known(c, fresh.slice(0, i)));
    const sameText = change.what_happened === (old.what_happened ?? '').replace(/\s+/g, ' ').trim();
    if (change.outcome === old.outcome && change.done_on === old.done_on && sameText && additions.length === 0) continue;
    // Citations already on the card stay (a person chose them); new ones are added after them.
    const cites = [...old.evidence, ...additions];
    const usedNew = newHere.filter((s) => cites.some((c) => c.source === s.id));

    const checked: (typeof change.evidence[number] & { check: EvidenceCheckShown })[] = [];
    let dead: string | null = null;
    for (const e of change.evidence) {
      const ok = await env.fetchOk(e.url);
      if (ok === false) {
        dead = e.url;
        break;
      }
      checked.push({ ...e, check: ok });
    }
    if (dead) {
      refused.push({ id, reason: `the evidence page ${dead} did not answer` });
      continue;
    }
    let next: string;
    try {
      next = applyEdits(text, [{ id, checked_on: run.runDate, change: { outcome: change.outcome, done_on: change.done_on, what_happened: change.what_happened, evidence: cites } }], usedNew);
    } catch (error) {
      refused.push({ id, reason: (error as Error).message });
      continue;
    }
    const errors = errorsOf(next, run.runDate);
    if (errors.length > 0) {
      refused.push({ id, reason: `the timeline rules reject it: ${errors[0]}` });
      continue;
    }
    text = next;
    added.push(...usedNew);
    proposals.push({
      id, title: old.title,
      before: { outcome: old.outcome, done_on: old.done_on, what_happened: old.what_happened },
      after: { outcome: change.outcome, done_on: change.done_on, what_happened: change.what_happened },
      evidence: checked,
    });
  }

  requirePrOpen('Nothing was written or pushed.');
  const openNow = listOpenPrs(env).find((p) => p.headRefName === run.branch)?.number ?? null;
  const result: FinishResult = {
    status: 'no-changes', prNumber: openNow, prUrl: openNow ? `${repoUrl(env)}/pull/${openNow}` : null, branch: run.branch,
    proposed: proposals.map((p) => p.id), checked: [...reports.keys()], refused, failed: failed.map((f) => f.id), otherOpenPrs: run.otherOpenPrs, strays,
  };
  if (text === original) return result;

  // The open pull request's body is read before anything is written or pushed, so a gh failure leaves
  // both the branch and the body alone. It is read again after the checks and before the edit, so a
  // reviewer's change made meanwhile is kept.
  const readBody = (n: number, what: string): string => {
    const view = env.run('gh', ['pr', 'view', String(n), '--json', 'body', '--jq', '.body'], { cwd: env.root });
    if (view.code !== 0) fail(`gh could not read the body of pull request ${n} (${lastLines(view.stderr)}). ${what}`);
    return view.stdout;
  };
  if (openNow !== null) readBody(openNow, 'Nothing was written or pushed.');

  writeFileSync(registryPath, text);
  // Anything that stops the run before the commit puts the file back, so `finish` can be run again.
  const restoring = <T>(step: () => T): T => {
    try {
      return step();
    } catch (error) {
      writeFileSync(registryPath, original);
      throw error;
    }
  };
  const checksRun = restoring(() => runChecks(env));

  // The checks take minutes; the open pull request may have been merged or closed meanwhile.
  restoring(() => {
    requirePrOpen('Nothing was committed or pushed.');
    if (openNow !== null && !listOpenPrs(env).some((p) => p.number === openNow)) {
      fail(`Pull request ${openNow} was merged or closed while the checks ran. Nothing was committed or pushed; run the job again.`);
    }
  });

  // The whole body is built and proved to fit before anything is committed or pushed.
  const reasonFor = (id: string) => refused.find((r) => r.id === id)?.reason ?? failed.find((f) => f.id === id)?.why;
  const summary: RunSummary = {
    runDate: run.runDate,
    rows: ids.map((id) => {
      const result = proposals.some((p) => p.id === id) ? 'proposed' : refused.some((r) => r.id === id) ? 'refused' : reports.has(id) ? 'checked' : 'failed';
      const note = reasonFor(id);
      return { id, title: card(id).title, result, ...(note ? { note } : {}) };
    }),
    proposals,
    failedPages: [...reports.values()].flatMap((r) => r.pages.filter((p) => p.status !== 'ok').map((page) => ({ id: r.id, page }))),
    strays,
    checks: checksRun,
  };
  const tooLong = `This run does not fit in the pull request body under GitHub's limit (the text outside the run sections is too long). Shorten the body of pull request ${openNow ?? '(new)'} by hand.`;
  // Built from the body as it is now, after the checks, so edits made while they ran are kept.
  const fittedOn = openNow !== null ? restoring(() => readBody(openNow, 'Nothing was committed or pushed.')) : '';
  const body = restoring(() => fitBody(fittedOn, summary) ?? fail(`${tooLong} Nothing was committed or pushed.`));
  const bodyFile = join(env.root, ...RUN_DIR, 'pr-body.md');
  writeFileSync(bodyFile, body);

  git(env, ['add', '--', REGISTRY]);
  git(env, ['commit', '-q', '-m', `timeline: update ${run.runDate}`]);
  // Every check below and the push use this one commit id, never the branch name.
  const commitSha = git(env, ['rev-parse', 'HEAD']).trim();
  const committed = git(env, ['diff-tree', '--no-commit-id', '--raw', '-r', '--no-renames', commitSha]).split('\n').filter(Boolean);
  const parent = git(env, ['rev-parse', `${commitSha}~1`]).trim();
  const unexpected = committed.filter((line) => {
    const m = /^:(\d+) (\d+) \S+ \S+ (\S)\t(.+)$/.exec(line);
    return !m || m[1] !== '100644' || m[2] !== '100644' || m[3] !== 'M' || m[4] !== REGISTRY;
  });
  if (parent !== run.head || committed.length !== 1 || unexpected.length > 0) {
    git(env, ['reset', '-q', '--hard', run.head]);
    fail(`The commit is not exactly one edit to ${REGISTRY} on top of ${run.head.slice(0, 7)}: ${unexpected.join('; ') || `parent ${parent.slice(0, 7)}`}. Nothing was pushed.`);
  }

  try {
    requirePrOpen('The commit was undone and nothing was pushed.');
  } catch (error) {
    git(env, ['reset', '-q', '--hard', run.head]);
    throw error;
  }
  const pushed = env.run('git', [...NO_HOOKS, 'push', 'origin', `${commitSha}:refs/heads/${run.branch}`], { cwd: env.root });
  if (pushed.code !== 0) {
    // A reviewer added commits to the branch. Take them in, check again, and push the merge.
    git(env, ['fetch', 'origin', run.branch], 'fetching the pull request branch');
    const merged = env.run('git', [...NO_HOOKS, 'merge', '--no-edit', `origin/${run.branch}`], { cwd: env.root });
    if (merged.code !== 0) {
      env.run('git', [...NO_HOOKS, 'merge', '--abort'], { cwd: env.root });
      fail(`The push was rejected (${lastLines(pushed.stderr)}) and merging the branch's new commits conflicts. The commit is only local.`);
    }
    const mergeSha = git(env, ['rev-parse', 'HEAD']).trim();
    if (env.run('git', ['merge-base', '--is-ancestor', commitSha, mergeSha], { cwd: env.root }).code !== 0) fail('The merged branch does not contain the checked commit. Nothing more was pushed.');
    runChecks(env);
    requirePrOpen('The merge is only local; nothing more was pushed.');
    git(env, ['push', 'origin', `${mergeSha}:refs/heads/${run.branch}`], `pushing ${run.branch}`);
  }

  if (openNow !== null) {
    // One last read: if a reviewer edited the body during the push, fit this run into their version.
    const latest = readBody(openNow, `The commit was pushed to ${run.branch}; the body was not updated.`);
    if (latest !== fittedOn) {
      writeFileSync(bodyFile, fitBody(latest, summary) ?? fail(`${tooLong} The commit was pushed to ${run.branch}; the body was not updated.`));
    }
    const r = env.run('gh', ['pr', 'edit', String(openNow), '--body-file', bodyFile], { cwd: env.root });
    if (r.code !== 0) fail(`gh pr edit failed: ${lastLines(r.stderr)}. The commit was pushed to ${run.branch}.`);
  } else {
    const r = env.run('gh', ['pr', 'create', '--base', BASE_BRANCH, '--head', run.branch, '--title', `timeline: update ${run.runDate}`, '--body-file', bodyFile], { cwd: env.root });
    if (r.code !== 0) fail(`gh pr create failed: ${lastLines(r.stderr)}. The commit was pushed to ${run.branch}.`);
    const url = r.stdout.trim().split('\n').pop() ?? '';
    result.prUrl = url;
    result.prNumber = Number(/(\d+)\/?$/.exec(url)?.[1] ?? NaN) || null;
  }
  return { ...result, status: 'pushed' };
}
