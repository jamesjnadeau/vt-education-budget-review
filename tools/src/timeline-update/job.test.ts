import { execFileSync, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';

import { parse as parseYaml } from 'yaml';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import type { TimelineDoc } from '../timeline/timeline.ts';
import type { Env } from './job.ts';
import { finish, prepare } from './job.ts';

// Real git against throwaway repositories; `gh` and `npm` are stubbed and recorded.

const RUN_ID = 'run-1';
const NOW = new Date('2027-01-10T12:00:00Z'); // Sunday 07:00 in Vermont
const REGISTRY = 'registry/act170-timeline.yaml';

const card = (id: string, due: string, evidence = '[]') => `  - id: ${id}
    title: Card ${id}
    by: aoe
    owner: aoe
    kind: plan
    due: ${due}
    promised: { source: plan-doc, where: "Page 2" }
    later_dues: []
    applies_if: null
    outcome: none-found
    done_on: null
    what_happened: >-
      We found no public record of this as of the last check. The plan says it is due soon.
    evidence: ${evidence}
    checked_on: 2026-12-28
    related: []
`;

const timeline = `schema_version: "1.0"
sources:
  - { id: plan-doc, title: "The plan", publisher: Agency of Education, url: "https://education.vermont.gov/plan.pdf", date: 2026-10-01 }
promises:
${card('grant', '2026-12-09')}${card('framework', '2026-12', '[{ source: plan-doc, where: "Page 9" }]')}${card('outline', '2027-01')}${card('far-off', '2027-09-01')}`;

interface Harness {
  root: string;
  remote: string;
  env: Env;
  gh: string[][];
  npm: string[][];
  openPrs: { number: number; headRefName: string; updatedAt: string }[];
  prBody: string;
  bodies: string[];
  fetch: Record<string, boolean | 'blocked' | 'timeout' | 'unchecked'>;
  failNpm: string | null;
  ghFail: string | null;
  onNpm: ((args: string[]) => void) | null;
}

const git = (cwd: string, ...args: string[]): string => execFileSync('git', args, { cwd, encoding: 'utf8' }).trim();
const write = (root: string, path: string, text: string): void => {
  mkdirSync(dirname(join(root, path)), { recursive: true });
  writeFileSync(join(root, path), text);
};
const read = (root: string, path: string): string => readFileSync(join(root, path), 'utf8');
const registryOn = (ref: string): TimelineDoc => parseYaml(git(h.remote, 'show', `${ref}:${REGISTRY}`)) as TimelineDoc;
const cardOn = (ref: string, id: string) => registryOn(ref).promises.find((p) => p.id === id)!;

const pages = [{ url: 'https://education.vermont.gov/plan.pdf', status: 'ok' }, { url: 'https://education.vermont.gov/framework.pdf', status: 'ok' }];
const report = (id: string, over: Record<string, unknown> = {}): void =>
  write(h.root, `.timeline-update/reports/${id}.json`, JSON.stringify({ run_id: RUN_ID, id, result: 'no-change', pages, problems: [], ...over }));
const doneChange = {
  outcome: 'done',
  done_on: '2026-12-20',
  what_happened: 'AOE posted the framework on December 20, 2026. Its web page links the full document.',
  evidence: [{ url: 'https://education.vermont.gov/framework.pdf', title: 'Educational quality framework', publisher: 'Vermont Agency of Education', date: '2026-12-20', where: 'Page 1', quote: 'This framework sets out the measures of educational quality.' }],
};

let base: string;
let h: Harness;

function setup(): Harness {
  const remote = join(base, 'remote.git');
  const root = join(base, 'timeline-update');
  execFileSync('git', ['init', '--bare', '-b', 'main', remote]);
  execFileSync('git', ['init', '-b', 'main', root]);
  git(root, 'config', 'user.name', 'Test');
  git(root, 'config', 'user.email', 'test@example.org');
  write(root, REGISTRY, timeline);
  write(root, 'README.md', 'hello\n');
  write(root, '.gitignore', 'node_modules/\n');
  git(root, 'add', '-A');
  git(root, 'commit', '-m', 'init');
  git(root, 'remote', 'add', 'origin', remote);
  git(root, 'push', '-u', 'origin', 'main');

  const harness: Harness = { root, remote, gh: [], npm: [], openPrs: [], prBody: '', bodies: [], fetch: {}, failNpm: null, ghFail: null, onNpm: null, env: undefined as unknown as Env };
  harness.env = {
    root,
    run(cmd, args, opts) {
      if (cmd === 'gh') {
        harness.gh.push(args);
        if (harness.ghFail !== null && args.join(' ').includes(harness.ghFail)) return { code: 1, stdout: '', stderr: 'gh: boom' };
        if (args[0] === 'pr' && args[1] === 'list') return { code: 0, stdout: JSON.stringify(harness.openPrs.map((p) => ({ isCrossRepository: false, baseRefName: 'main', ...p }))), stderr: '' };
        if (args[0] === 'pr' && args[1] === 'view') return { code: 0, stdout: harness.prBody, stderr: '' };
        const file = args[args.indexOf('--body-file') + 1];
        if (args.includes('--body-file') && file) harness.bodies.push(readFileSync(file, 'utf8'));
        if (args[0] === 'pr' && args[1] === 'create') return { code: 0, stdout: 'https://github.com/o/r/pull/77\n', stderr: '' };
        return { code: 0, stdout: '', stderr: '' };
      }
      if (cmd === 'npm' || cmd === 'npx') {
        harness.npm.push([cmd, ...args]);
        harness.onNpm?.(args);
        const failing = harness.failNpm !== null && args.join(' ').includes(harness.failNpm);
        return { code: failing ? 1 : 0, stdout: '', stderr: failing ? 'boom' : '' };
      }
      const r = spawnSync(cmd, args, { cwd: opts?.cwd ?? root, encoding: 'utf8' });
      return { code: r.status ?? 1, stdout: r.stdout, stderr: r.stderr };
    },
    fetchOk: async (url) => harness.fetch[url] ?? true,
    now: () => NOW,
    newId: () => RUN_ID,
  };
  return harness;
}

const message = async (p: Promise<unknown>): Promise<string> => {
  try {
    await p;
  } catch (e) {
    return (e as Error).message;
  }
  return '';
};

beforeEach(() => {
  base = mkdtempSync(join(tmpdir(), 'timeline-update-'));
  h = setup();
});
afterEach(() => rmSync(base, { recursive: true, force: true }));

describe('prepare', () => {
  it('starts a dated branch and writes a brief for each card that is past due or due within 30 days', async () => {
    const m = await prepare(h.env, {});
    expect(m).toMatchObject({ runId: RUN_ID, runDate: '2027-01-10', branch: 'timeline/update-2027-01-10', reusePr: null });
    expect(m.cards.map((c) => c.id)).toEqual(['grant', 'framework', 'outline']);
    expect(git(h.root, 'rev-parse', '--abbrev-ref', 'HEAD')).toBe('timeline/update-2027-01-10');
    expect(m.cards[0]!.briefPath).toBe(join(h.root, '.timeline-update/briefs/grant.md'));
    const brief = readFileSync(m.cards[0]!.briefPath, 'utf8');
    expect(brief).toContain(`cd ${h.root}`);
    expect(brief).toContain('Card grant');
    expect(brief).toContain(RUN_ID);
    expect(read(h.root, '.git/info/exclude')).toContain('.timeline-update/');
    expect(existsSync(join(h.root, '.git/timeline-update/run.json'))).toBe(true);
  });

  it('can be limited to named cards and refuses one that is not due', async () => {
    expect((await prepare(h.env, { cards: ['outline'] })).cards.map((c) => c.id)).toEqual(['outline']);
    expect(await message(prepare(h.env, { cards: ['far-off'] }))).toMatch(/^\[CRON_FAILURE\].*far-off/);
  });

  it('adds to the open update pull request and merges main into it', async () => {
    git(h.root, 'checkout', '-b', 'timeline/update-2026-12-27');
    write(h.root, 'NOTE.md', 'reviewer\n');
    git(h.root, 'add', '-A');
    git(h.root, 'commit', '-m', 'reviewer note');
    git(h.root, 'push', '-u', 'origin', 'timeline/update-2026-12-27');
    git(h.root, 'checkout', 'main');
    h.openPrs = [{ number: 70, headRefName: 'timeline/update-2026-12-27', updatedAt: '2026-12-27T12:00:00Z' }];
    const m = await prepare(h.env, {});
    expect(m).toMatchObject({ branch: 'timeline/update-2026-12-27', reusePr: 70 });
    expect(existsSync(join(h.root, 'NOTE.md'))).toBe(true);
  });
});

describe('finish', () => {
  it('moves the checked date for each card a subagent checked, writes proposed changes, and opens one pull request', async () => {
    await prepare(h.env, {});
    report('grant');
    report('framework', { result: 'change', change: doneChange });
    report('outline', { run_id: 'someone-else' });
    const r = await finish(h.env, {});

    expect(r).toMatchObject({ status: 'pushed', prNumber: 77, branch: 'timeline/update-2027-01-10', proposed: ['framework'], checked: ['grant', 'framework'], failed: ['outline'] });
    const ref = 'timeline/update-2027-01-10';
    expect(cardOn(ref, 'grant')).toMatchObject({ checked_on: '2027-01-10', outcome: 'none-found' });
    expect(cardOn(ref, 'framework')).toMatchObject({ checked_on: '2027-01-10', outcome: 'done', done_on: '2026-12-20', what_happened: doneChange.what_happened });
    const added = registryOn(ref).sources.find((s) => s.url === doneChange.evidence[0]!.url);
    expect(added).toMatchObject({ publisher: 'Vermont Agency of Education', title: 'Educational quality framework' });
    // Citations a person added stay; the new page is added after them.
    expect(cardOn(ref, 'framework').evidence).toEqual([{ source: 'plan-doc', where: 'Page 9' }, { source: added!.id, where: 'Page 1' }]);
    expect(cardOn(ref, 'outline').checked_on).toBe('2026-12-28');
    expect(git(h.remote, 'show', '--name-only', '--format=', ref).split('\n').filter(Boolean)).toEqual([REGISTRY]);

    const create = h.gh.find((a) => a[1] === 'create')!;
    expect(create).toContain('timeline: update 2027-01-10');
    const body = h.bodies[0]!;
    expect(body).toContain('<!-- week 2027-01-10 -->');
    expect(body.indexOf('Proposed changes')).toBeLessThan(body.indexOf('| Card |'));
    expect(body).toContain('This framework sets out the measures of educational quality.');
    expect(body).toContain('none-found → done');
    expect(body).toMatch(/outline.*run id/);
    expect(h.npm.map((c) => c.join(' '))).toEqual(expect.arrayContaining(['npm run validate -- --no-hashes', 'npm run build:data']));
  });

  it('refuses a change whose evidence page does not answer, but still records the check', async () => {
    await prepare(h.env, {});
    h.fetch[doneChange.evidence[0]!.url] = false;
    report('framework', { result: 'change', change: doneChange });
    const r = await finish(h.env, {});
    expect(r.refused).toEqual([{ id: 'framework', reason: expect.stringMatching(/did not answer/) }]);
    expect(cardOn(r.branch, 'framework')).toMatchObject({ outcome: 'none-found', checked_on: '2027-01-10' });
    expect(h.bodies[0]).toMatch(/did not answer/);
  });

  it('lists evidence on a site that refuses automated requests for the reviewer to open', async () => {
    await prepare(h.env, {});
    h.fetch[doneChange.evidence[0]!.url] = 'blocked';
    report('framework', { result: 'change', change: doneChange });
    const r = await finish(h.env, {});
    expect(r.proposed).toEqual(['framework']);
    expect(h.bodies[0]).toMatch(/could not check/i);
  });

  it('lists evidence the run had no budget left to check, without calling it dead', async () => {
    await prepare(h.env, {});
    h.fetch[doneChange.evidence[0]!.url] = 'unchecked';
    report('framework', { result: 'change', change: doneChange });
    const r = await finish(h.env, {});
    expect(r.proposed).toEqual(['framework']);
    expect(h.bodies[0]).toMatch(/Not checked: the run reached its page limit/);
  });

  it('refuses a change the timeline rules reject and keeps the rest of the run', async () => {
    await prepare(h.env, {});
    report('grant');
    // A done date after the run day breaks the timeline rules (timeline-future-done).
    report('framework', { result: 'change', change: { ...doneChange, done_on: '2027-02-01' } });
    const r = await finish(h.env, {});
    expect(r.refused.map((x) => x.id)).toEqual(['framework']);
    expect(r.checked).toEqual(['grant', 'framework']);
    expect(cardOn(r.branch, 'framework').outcome).toBe('none-found');
  });

  it('treats a proposed change that matches the card as a plain check', async () => {
    await prepare(h.env, {});
    const current = parseYaml(read(h.root, REGISTRY)) as TimelineDoc;
    const fw = current.promises.find((p) => p.id === 'framework')!;
    const sameCite = { ...doneChange.evidence[0]!, url: 'https://education.vermont.gov/plan.pdf', where: 'Page 9', quote: 'The plan says the framework is due in December.' };
    report('framework', { result: 'change', change: { outcome: 'none-found', done_on: null, what_happened: fw.what_happened, evidence: [sameCite] } });
    const r = await finish(h.env, {});
    expect(r).toMatchObject({ proposed: [], checked: ['framework'] });
    expect(cardOn(r.branch, 'framework').evidence).toEqual([{ source: 'plan-doc', where: 'Page 9' }]);
  });

  it('puts the timeline file back when a check fails, so finish can run again', async () => {
    await prepare(h.env, {});
    report('grant');
    h.failNpm = 'build:data';
    expect(await message(finish(h.env, {}))).toMatch(/^\[CRON_FAILURE\].*build:data/);
    expect(read(h.root, REGISTRY)).toBe(timeline);
    h.failNpm = null;
    expect((await finish(h.env, {})).status).toBe('pushed');
  });

  it('stops when the branch moved after prepare, even with a clean tree', async () => {
    await prepare(h.env, {});
    report('grant');
    write(h.root, 'EXTRA.md', 'sneaked in\n');
    git(h.root, 'add', 'EXTRA.md');
    git(h.root, '-c', 'core.hooksPath=/dev/null', 'commit', '-q', '-m', 'extra');
    expect(await message(finish(h.env, {}))).toMatch(/^\[CRON_FAILURE\].*moved/);
    expect(git(h.remote, 'for-each-ref', '--format=%(refname:short)', 'refs/heads')).toBe('main');
  });

  it('stops on a change that is only staged', async () => {
    await prepare(h.env, {});
    report('grant');
    write(h.root, 'staged.txt', 'x\n');
    git(h.root, 'add', 'staged.txt');
    expect(await message(finish(h.env, {}))).toMatch(/^\[CRON_FAILURE\].*staged\.txt/);
  });

  it('stops before writing anything when gh cannot list pull requests', async () => {
    await prepare(h.env, {});
    report('grant');
    h.ghFail = 'pr list';
    expect(await message(finish(h.env, {}))).toMatch(/^\[CRON_FAILURE\].*gh could not list/);
    expect(read(h.root, REGISTRY)).toBe(timeline);
    expect(git(h.remote, 'for-each-ref', '--format=%(refname:short)', 'refs/heads')).toBe('main');
  });

  it('reads the open pull request body before pushing, and stops if it cannot', async () => {
    git(h.root, 'checkout', '-b', 'timeline/update-2026-12-27');
    git(h.root, 'push', '-q', '-u', 'origin', 'timeline/update-2026-12-27');
    git(h.root, 'checkout', 'main');
    h.openPrs = [{ number: 70, headRefName: 'timeline/update-2026-12-27', updatedAt: '2026-12-27T12:00:00Z' }];
    await prepare(h.env, {});
    report('grant');
    const before = git(h.remote, 'rev-parse', 'timeline/update-2026-12-27');
    h.ghFail = 'pr view';
    expect(await message(finish(h.env, {}))).toMatch(/^\[CRON_FAILURE\].*body/);
    expect(git(h.remote, 'rev-parse', 'timeline/update-2026-12-27')).toBe(before);
  });

  it('takes in a reviewer push to the branch and pushes again', async () => {
    await prepare(h.env, {});
    report('grant');
    const other = join(base, 'other');
    execFileSync('git', ['clone', '-q', h.remote, other]);
    git(other, 'config', 'user.name', 'Reviewer');
    git(other, 'config', 'user.email', 'r@example.org');
    git(other, 'checkout', '-q', '-b', 'timeline/update-2027-01-10');
    write(other, 'REVIEW.md', 'note\n');
    git(other, 'add', '-A');
    git(other, 'commit', '-q', '-m', 'reviewer');
    git(other, 'push', '-q', 'origin', 'timeline/update-2027-01-10');
    const r = await finish(h.env, {});
    expect(r.status).toBe('pushed');
    const files = git(h.remote, 'ls-tree', '-r', '--name-only', 'timeline/update-2027-01-10');
    expect(files).toContain('REVIEW.md');
    expect(cardOn('timeline/update-2027-01-10', 'grant').checked_on).toBe('2027-01-10');
    // The pushed head is the local merge, which contains both the reviewer's commit and the job's.
    expect(git(h.remote, 'rev-parse', 'timeline/update-2027-01-10')).toBe(git(h.root, 'rev-parse', 'HEAD'));
    expect(git(h.root, 'log', '--format=%s', '-3')).toContain('timeline: update 2027-01-10');
  });

  it('keeps the first run of the day in the body when a second run lands the same day', async () => {
    git(h.root, 'checkout', '-b', 'timeline/update-2027-01-10');
    git(h.root, 'push', '-q', '-u', 'origin', 'timeline/update-2027-01-10');
    git(h.root, 'checkout', 'main');
    h.openPrs = [{ number: 71, headRefName: 'timeline/update-2027-01-10', updatedAt: '2027-01-10T12:00:00Z' }];
    h.prBody = '<!-- week 2027-01-10 -->\n## Run of 2027-01-10\nFIRST RUN EVIDENCE\n<!-- /week -->';
    await prepare(h.env, {});
    report('grant');
    await finish(h.env, {});
    const body = h.bodies[0]!;
    expect(body).toContain('FIRST RUN EVIDENCE');
    expect(body).toMatch(/Earlier run on the same day/);
    expect(body.match(/<!-- week 2027-01-10 -->/g)).toHaveLength(1);
  });

  it('proposes a card when only new evidence is added, and keeps a second locator on the same source', async () => {
    await prepare(h.env, {});
    const current = parseYaml(read(h.root, REGISTRY)) as TimelineDoc;
    const fw = current.promises.find((p) => p.id === 'framework')!;
    const samePlan = { ...doneChange.evidence[0]!, url: 'https://education.vermont.gov/plan.pdf', where: 'Page 12', quote: 'The framework will follow in the new year.' };
    report('framework', { result: 'change', change: { outcome: 'none-found', done_on: null, what_happened: fw.what_happened, evidence: [samePlan] } });
    const r = await finish(h.env, {});
    expect(r.proposed).toEqual(['framework']);
    expect(cardOn(r.branch, 'framework').evidence).toEqual([{ source: 'plan-doc', where: 'Page 9' }, { source: 'plan-doc', where: 'Page 12' }]);
  });

  it('leaves alone a card that was not in the run, even with a report for it', async () => {
    await prepare(h.env, { cards: ['grant'] });
    report('grant');
    report('framework', { result: 'change', change: doneChange });
    const r = await finish(h.env, {});
    expect(r.checked).toEqual(['grant']);
    expect(cardOn(r.branch, 'framework')).toMatchObject({ outcome: 'none-found', checked_on: '2026-12-28' });
  });

  it('stops before pushing when the open pull request closed while the checks ran', async () => {
    git(h.root, 'checkout', '-b', 'timeline/update-2026-12-27');
    git(h.root, 'push', '-q', '-u', 'origin', 'timeline/update-2026-12-27');
    git(h.root, 'checkout', 'main');
    h.openPrs = [{ number: 70, headRefName: 'timeline/update-2026-12-27', updatedAt: '2026-12-27T12:00:00Z' }];
    await prepare(h.env, {});
    report('grant');
    const before = git(h.remote, 'rev-parse', 'timeline/update-2026-12-27');
    h.onNpm = (args) => {
      if (args.includes('build:data')) h.openPrs = [];
    };
    expect(await message(finish(h.env, {}))).toMatch(/^\[CRON_FAILURE\].*closed/);
    expect(git(h.remote, 'rev-parse', 'timeline/update-2026-12-27')).toBe(before);
    expect(read(h.root, REGISTRY)).toBe(timeline);
  });

  it('stops before cleaning up or fetching anything when the pull request prepare picked is already closed', async () => {
    git(h.root, 'checkout', '-b', 'timeline/update-2026-12-27');
    git(h.root, 'push', '-q', '-u', 'origin', 'timeline/update-2026-12-27');
    git(h.root, 'checkout', 'main');
    h.openPrs = [{ number: 70, headRefName: 'timeline/update-2026-12-27', updatedAt: '2026-12-27T12:00:00Z' }];
    await prepare(h.env, {});
    report('framework', { result: 'change', change: doneChange });
    write(h.root, 'stray.txt', 'left by a subagent\n');
    let fetched = 0;
    h.env.fetchOk = async () => {
      fetched += 1;
      return true;
    };
    h.openPrs = [];
    expect(await message(finish(h.env, {}))).toMatch(/^\[CRON_FAILURE\].*70/);
    expect(fetched).toBe(0);
    expect(existsSync(join(h.root, 'stray.txt'))).toBe(true);
  });

  it('keeps a reviewer\'s edit to the pull request body made while the checks ran', async () => {
    git(h.root, 'checkout', '-b', 'timeline/update-2026-12-27');
    git(h.root, 'push', '-q', '-u', 'origin', 'timeline/update-2026-12-27');
    git(h.root, 'checkout', 'main');
    h.openPrs = [{ number: 70, headRefName: 'timeline/update-2026-12-27', updatedAt: '2026-12-27T12:00:00Z' }];
    h.prBody = 'Intro.\n';
    await prepare(h.env, {});
    report('grant');
    h.onNpm = (args) => {
      if (args.includes('build:data')) h.prBody = 'Intro.\n\nCORRECTION FROM A REVIEWER.\n';
    };
    const r = await finish(h.env, {});
    expect(r.status).toBe('pushed');
    expect(h.bodies.at(-1)).toContain('CORRECTION FROM A REVIEWER.');
  });

  it('stops before writing anything when the pull request prepare picked is no longer open', async () => {
    git(h.root, 'checkout', '-b', 'timeline/update-2026-12-27');
    git(h.root, 'push', '-q', '-u', 'origin', 'timeline/update-2026-12-27');
    git(h.root, 'checkout', 'main');
    h.openPrs = [{ number: 70, headRefName: 'timeline/update-2026-12-27', updatedAt: '2026-12-27T12:00:00Z' }];
    await prepare(h.env, {});
    report('grant');
    h.openPrs = [];
    expect(await message(finish(h.env, {}))).toMatch(/^\[CRON_FAILURE\].*70.*(merged or closed)/);
    expect(read(h.root, REGISTRY)).toBe(timeline);
    expect(h.npm.some((c) => c.includes('build:data'))).toBe(false);
  });

  it('stops before the second push when the pull request closed during the second round of checks', async () => {
    git(h.root, 'checkout', '-b', 'timeline/update-2026-12-27');
    git(h.root, 'push', '-q', '-u', 'origin', 'timeline/update-2026-12-27');
    git(h.root, 'checkout', 'main');
    h.openPrs = [{ number: 70, headRefName: 'timeline/update-2026-12-27', updatedAt: '2026-12-27T12:00:00Z' }];
    await prepare(h.env, {});
    report('grant');
    const other = join(base, 'other2');
    execFileSync('git', ['clone', '-q', '-b', 'timeline/update-2026-12-27', h.remote, other]);
    git(other, 'config', 'user.name', 'Reviewer');
    git(other, 'config', 'user.email', 'r@example.org');
    write(other, 'REVIEW.md', 'note\n');
    git(other, 'add', '-A');
    git(other, 'commit', '-q', '-m', 'reviewer');
    git(other, 'push', '-q', 'origin', 'timeline/update-2026-12-27');
    const reviewer = git(h.remote, 'rev-parse', 'timeline/update-2026-12-27');
    let builds = 0;
    h.onNpm = (args) => {
      if (args.includes('build:data') && ++builds === 2) h.openPrs = [];
    };
    expect(await message(finish(h.env, {}))).toMatch(/^\[CRON_FAILURE\].*70.*(merged or closed)/);
    expect(git(h.remote, 'rev-parse', 'timeline/update-2026-12-27')).toBe(reviewer);
  });

  it('stops before pushing when the run cannot fit in the pull request body', async () => {
    git(h.root, 'checkout', '-b', 'timeline/update-2026-12-27');
    git(h.root, 'push', '-q', '-u', 'origin', 'timeline/update-2026-12-27');
    git(h.root, 'checkout', 'main');
    h.openPrs = [{ number: 70, headRefName: 'timeline/update-2026-12-27', updatedAt: '2026-12-27T12:00:00Z' }];
    h.prBody = `${'x'.repeat(59_900)}\n`;
    await prepare(h.env, {});
    report('grant');
    const before = git(h.remote, 'rev-parse', 'timeline/update-2026-12-27');
    expect(await message(finish(h.env, {}))).toMatch(/^\[CRON_FAILURE\].*body/);
    expect(git(h.remote, 'rev-parse', 'timeline/update-2026-12-27')).toBe(before);
    expect(read(h.root, REGISTRY)).toBe(timeline);
  });

  it('stops when a subagent changed a file in the repository, and pushes nothing', async () => {
    await prepare(h.env, {});
    report('grant');
    write(h.root, 'README.md', 'changed by a subagent\n');
    expect(await message(finish(h.env, {}))).toMatch(/^\[CRON_FAILURE\].*README\.md/);
    expect(git(h.remote, 'for-each-ref', '--format=%(refname:short)', 'refs/heads')).toBe('main');
  });

  it('stops when a subagent edited the timeline file itself', async () => {
    await prepare(h.env, {});
    report('grant');
    write(h.root, REGISTRY, read(h.root, REGISTRY).replace('outcome: none-found', 'outcome: done'));
    expect(await message(finish(h.env, {}))).toMatch(/^\[CRON_FAILURE\].*act170-timeline\.yaml/);
  });

  it('deletes files a subagent left lying around and reports them', async () => {
    await prepare(h.env, {});
    report('grant');
    write(h.root, 'stray.pdf', 'x');
    const r = await finish(h.env, {});
    expect(r.strays).toEqual(['stray.pdf']);
    expect(existsSync(join(h.root, 'stray.pdf'))).toBe(false);
  });

  it('pushes nothing when no subagent wrote a usable report', async () => {
    await prepare(h.env, {});
    const r = await finish(h.env, {});
    expect(r).toMatchObject({ status: 'no-changes', failed: ['grant', 'framework', 'outline'] });
    expect(h.gh.some((a) => a[1] === 'create' || a[1] === 'edit')).toBe(false);
  });

  it('updates the open pull request body, newest run first', async () => {
    git(h.root, 'checkout', '-b', 'timeline/update-2026-12-27');
    git(h.root, 'push', '-u', 'origin', 'timeline/update-2026-12-27');
    git(h.root, 'checkout', 'main');
    h.openPrs = [{ number: 70, headRefName: 'timeline/update-2026-12-27', updatedAt: '2026-12-27T12:00:00Z' }];
    h.prBody = 'Intro\n\n<!-- week 2026-12-27 -->\n## Run of 2026-12-27\nold\n<!-- /week -->';
    await prepare(h.env, {});
    report('grant');
    const r = await finish(h.env, {});
    expect(r).toMatchObject({ status: 'pushed', prNumber: 70 });
    const body = h.bodies[0]!;
    expect(body.indexOf('2027-01-10')).toBeLessThan(body.indexOf('2026-12-27'));
    expect(h.gh.some((a) => a[1] === 'edit' && a.includes('70'))).toBe(true);
  });
});
