import { execFileSync, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';

import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { check, easternDate, finish, prepare, type Env } from './weekly.ts';

// Real git against throwaway repositories; `gh` and `npm` are stubbed and recorded.

const GROUPS = [10, 12, 14];
const RUN_ID = 'run-1';
const NOW = new Date('2026-12-13T11:00:00Z'); // 06:00 in New York

const tracker = (group: number, over: { updated?: string; summary?: string; log?: string } = {}) =>
  `---\ngroup: ${group}\nlast_updated: ${over.updated ?? '2026-11-29'}\n---\n` +
  `## People\nNot yet collected.\n\n## Summary\n${over.summary ?? 'Not yet collected.'}\n\n## Next Meeting\nNot yet collected.\n\n` +
  `## Log\n${over.log ?? 'Not yet collected.'}\n`;

const groupings = `reassignment:\n  roster_published: true\n  committees:\n${GROUPS.map((n) => `    - number: ${n}\n      name: Group ${n}`).join('\n')}\n`;
const sources = `schema_version: "1.0"
documents:
  - id: vlc-directory-2026-10-09
    publisher: Vermont Learning Collaborative
    title: Directory
    url: https://example.org/d.pdf
    published_date: 2026-10-09
    retrieved_date: 2026-12-06
    retrieved_by: test
groups:
${GROUPS.map((n) => `  - group: ${n}
    sites:
      - url: https://example.org/site-${n}
        owner: Owner ${n}
        districts:
          - District ${n}
        listed_by: vlc-directory-2026-10-09
        verified: false
`).join('')}`;

interface Call { cmd: string; args: string[] }
interface Harness {
  root: string;
  remote: string;
  env: Env;
  gh: Call[];
  npm: Call[];
  openPrs: { number: number; headRefName: string; updatedAt: string }[];
  prBody: string;
  failNpm: string | null;
  fetchOk: (url: string) => Promise<boolean>;
}

const git = (cwd: string, ...args: string[]): string => execFileSync('git', args, { cwd, encoding: 'utf8' }).trim();
const write = (root: string, path: string, text: string): void => {
  mkdirSync(dirname(join(root, path)), { recursive: true });
  writeFileSync(join(root, path), text);
};
const read = (root: string, path: string): string => readFileSync(join(root, path), 'utf8');
const trackerPath = (n: number) => `site/src/content/trackers/${n}.md`;
const report = (root: string, group: number, over: Record<string, unknown> = {}): void =>
  write(root, `.trackers-weekly/reports/${group}.json`, JSON.stringify({
    run_id: RUN_ID, group, changes: [], new_links: [], pages: [], problems: [], ...over,
  }));
const summaryChange = { section: 'Summary', kind: 'add', description: 'Added a summary', quote: 'The group met.', evidence: ['https://example.org/a'] };

let base: string;
let h: Harness;

function setup(): Harness {
  const remote = join(base, 'remote.git');
  const root = join(base, 'clone');
  execFileSync('git', ['init', '--bare', '-b', 'main', remote]);
  execFileSync('git', ['init', '-b', 'main', root]);
  git(root, 'config', 'user.name', 'Test');
  git(root, 'config', 'user.email', 'test@example.org');
  write(root, 'registry/groupings.yaml', groupings);
  write(root, 'registry/group-sources.yaml', sources);
  for (const n of GROUPS) write(root, trackerPath(n), tracker(n));
  write(root, 'README.md', 'hello\n');
  write(root, '.gitignore', 'node_modules/\n'); // as in the real repository
  git(root, 'add', '-A');
  git(root, 'commit', '-m', 'init');
  git(root, 'remote', 'add', 'origin', remote);
  git(root, 'push', '-u', 'origin', 'main');

  const harness: Harness = {
    root, remote, gh: [], npm: [], openPrs: [], prBody: '', failNpm: null,
    fetchOk: async () => true,
    env: undefined as unknown as Env,
  };
  harness.env = {
    root,
    run(cmd, args, opts) {
      if (cmd === 'gh') {
        harness.gh.push({ cmd, args });
        if (args[0] === 'pr' && args[1] === 'list') return { code: 0, stdout: JSON.stringify(harness.openPrs), stderr: '' };
        if (args[0] === 'pr' && args[1] === 'view') return { code: 0, stdout: harness.prBody, stderr: '' };
        if (args[0] === 'pr' && args[1] === 'create') return { code: 0, stdout: 'https://github.com/o/r/pull/42\n', stderr: '' };
        return { code: 0, stdout: '', stderr: '' };
      }
      if (cmd === 'npm') {
        harness.npm.push({ cmd, args });
        const failing = harness.failNpm !== null && args.join(' ').includes(harness.failNpm);
        return { code: failing ? 1 : 0, stdout: '', stderr: failing ? 'boom' : '' };
      }
      const r = spawnSync(cmd, args, { cwd: opts?.cwd ?? root, encoding: 'utf8' });
      return { code: r.status ?? 1, stdout: r.stdout, stderr: r.stderr };
    },
    fetchOk: (url) => harness.fetchOk(url),
    now: () => NOW,
    newId: () => RUN_ID,
  };
  return harness;
}

const remoteBranches = (): string[] => git(h.remote, 'for-each-ref', '--format=%(refname:short)', 'refs/heads').split('\n');
const lastCommitFiles = (ref: string): string[] => git(h.remote, 'show', '--name-only', '--format=', ref).split('\n').filter(Boolean);
const message = async (p: Promise<unknown>): Promise<string> => {
  try { await p; } catch (e) { return (e as Error).message; }
  return '';
};

beforeEach(() => {
  base = mkdtempSync(join(tmpdir(), 'trackers-weekly-'));
  h = setup();
});
afterEach(() => rmSync(base, { recursive: true, force: true }));

describe('easternDate', () => {
  it('is the New York calendar day', () => {
    expect(easternDate(new Date('2026-12-13T11:00:00Z'))).toBe('2026-12-13');
    expect(easternDate(new Date('2026-12-14T03:00:00Z'))).toBe('2026-12-13');
  });
});

describe('prepare', () => {
  it('starts a dated branch from origin/main, writes a brief per group and the run file', async () => {
    const m = await prepare(h.env, {});
    expect(m).toMatchObject({ runId: RUN_ID, runDate: '2026-12-13', branch: 'trackers/weekly-2026-12-13', reusePr: null, otherOpenPrs: [] });
    expect(m.groups.map((g) => g.group)).toEqual(GROUPS);
    expect(git(h.root, 'rev-parse', '--abbrev-ref', 'HEAD')).toBe('trackers/weekly-2026-12-13');
    const brief = read(h.root, m.groups[0]!.briefPath);
    expect(brief).toContain('https://example.org/site-10');
    expect(brief).toContain('run-1');
    expect(read(h.root, '.git/info/exclude')).toContain('.trackers-weekly/');
    expect(h.npm.map((c) => c.args.join(' '))).toContain('ci');
  });

  it('restricts to the groups it is given and rejects one that is not a published committee', async () => {
    const m = await prepare(h.env, { groups: [14] });
    expect(m.groups.map((g) => g.group)).toEqual([14]);
    expect(await message(prepare(h.env, { groups: [99] }))).toMatch(/^\[CRON_FAILURE\].*99/);
  });

  it('discards a dirty tracker file and a stale report left from an earlier run', async () => {
    write(h.root, trackerPath(10), tracker(10, { summary: 'Left over.' }));
    report(h.root, 10, { run_id: 'old' });
    await prepare(h.env, {});
    expect(read(h.root, trackerPath(10))).toBe(tracker(10));
    expect(existsSync(join(h.root, '.trackers-weekly/reports/10.json'))).toBe(false);
  });

  it('reuses the newest open weekly PR branch and merges origin/main into it', async () => {
    git(h.root, 'checkout', '-b', 'trackers/weekly-2026-12-06');
    write(h.root, trackerPath(10), tracker(10, { summary: 'From last week.' }));
    git(h.root, 'commit', '-am', 'week 1');
    git(h.root, 'push', '-u', 'origin', 'trackers/weekly-2026-12-06');
    git(h.root, 'checkout', 'main');
    write(h.root, 'README.md', 'changed on main\n');
    git(h.root, 'commit', '-am', 'main moves');
    git(h.root, 'push', 'origin', 'main');
    h.openPrs = [{ number: 7, headRefName: 'trackers/weekly-2026-12-06', updatedAt: '2026-12-07T00:00:00Z' }, { number: 3, headRefName: 'feat/x', updatedAt: '2026-12-12T00:00:00Z' }];
    const m = await prepare(h.env, {});
    expect(m).toMatchObject({ branch: 'trackers/weekly-2026-12-06', reusePr: 7 });
    expect(read(h.root, trackerPath(10))).toContain('From last week.');
    expect(read(h.root, 'README.md')).toBe('changed on main\n');
  });

  it('stops with [CRON_FAILURE] when the merge conflicts, leaving a clean tree', async () => {
    git(h.root, 'checkout', '-b', 'trackers/weekly-2026-12-06');
    write(h.root, trackerPath(10), tracker(10, { summary: 'Branch text.' }));
    git(h.root, 'commit', '-am', 'branch');
    git(h.root, 'push', '-u', 'origin', 'trackers/weekly-2026-12-06');
    git(h.root, 'checkout', 'main');
    write(h.root, trackerPath(10), tracker(10, { summary: 'Main text.' }));
    git(h.root, 'commit', '-am', 'main');
    git(h.root, 'push', 'origin', 'main');
    h.openPrs = [{ number: 7, headRefName: 'trackers/weekly-2026-12-06', updatedAt: '2026-12-07T00:00:00Z' }];
    expect(await message(prepare(h.env, {}))).toMatch(/^\[CRON_FAILURE\].*conflict/i);
    expect(git(h.root, 'status', '--porcelain')).toBe('');
  });
});

describe('check', () => {
  it('says ok for a good file and gives the line for a broken one', async () => {
    await prepare(h.env, {});
    expect(check(h.env, 10)).toEqual({ ok: true, message: 'ok' });
    write(h.root, trackerPath(10), tracker(10, { log: '- 11/20/2026 — Met.' }));
    const r = check(h.env, 10);
    expect(r.ok).toBe(false);
    expect(r.message).toMatch(/line \d+/);
  });
});

describe('finish', () => {
  const subagentEdits = (n: number, summary = 'The group met on December 3.', extra: Record<string, unknown> = {}) => {
    write(h.root, trackerPath(n), tracker(n, { summary }));
    report(h.root, n, { changes: [{ ...summaryChange, section: 'Summary' }], ...extra });
  };

  it('commits only the changed tracker, with last_updated set, pushes the branch and opens the PR', async () => {
    await prepare(h.env, {});
    subagentEdits(10);
    const r = await finish(h.env, {});
    expect(r).toMatchObject({ status: 'pushed', prNumber: 42, prUrl: 'https://github.com/o/r/pull/42', branch: 'trackers/weekly-2026-12-13', changed: [10], linksAdded: 0 });
    expect(remoteBranches()).toContain('trackers/weekly-2026-12-13');
    expect(lastCommitFiles('trackers/weekly-2026-12-13')).toEqual([trackerPath(10)]);
    expect(git(h.remote, 'show', 'trackers/weekly-2026-12-13:' + trackerPath(10))).toContain('last_updated: 2026-12-13');
    const create = h.gh.find((c) => c.args[1] === 'create')!;
    expect(create.args).toContain('trackers: weekly update 2026-12-13');
    expect(create.args).toContain('main');
    const bodyFile = create.args[create.args.indexOf('--body-file') + 1]!;
    expect(readFileSync(bodyFile, 'utf8')).toContain('<!-- week 2026-12-13 -->');
    expect(h.npm.map((c) => c.args.join(' ')).slice(-3)).toEqual(['run validate -- --no-hashes', 'run build:data', 'run build:site']);
  });

  it('pushes and opens nothing when only last_updated or whitespace changed', async () => {
    await prepare(h.env, {});
    write(h.root, trackerPath(10), tracker(10, { updated: '2026-12-13' }));
    write(h.root, trackerPath(12), tracker(12).replace('## Log', '\n## Log'));
    const r = await finish(h.env, {});
    expect(r.status).toBe('no-changes');
    expect(remoteBranches()).not.toContain('trackers/weekly-2026-12-13');
    expect(h.gh.some((c) => c.args[1] === 'create' || c.args[1] === 'edit')).toBe(false);
    expect(git(h.root, 'status', '--porcelain')).toBe('');
  });

  it('fails the run with nothing pushed when a path outside the run changed', async () => {
    await prepare(h.env, { groups: [10] });
    subagentEdits(10);
    write(h.root, trackerPath(12), tracker(12, { summary: 'Not mine.' })); // a group that is not in this run
    expect(await message(finish(h.env, { groups: [10] }))).toMatch(/^\[CRON_FAILURE\].*12\.md/);
    expect(remoteBranches()).not.toContain('trackers/weekly-2026-12-13');

    await prepare(h.env, { groups: [10] });
    subagentEdits(10);
    write(h.root, 'README.md', 'tampered\n');
    expect(await message(finish(h.env, { groups: [10] }))).toMatch(/^\[CRON_FAILURE\].*README\.md/);

    await prepare(h.env, { groups: [10] });
    subagentEdits(10);
    write(h.root, 'registry/group-sources.yaml', sources + '# edited\n');
    expect(await message(finish(h.env, { groups: [10] }))).toMatch(/^\[CRON_FAILURE\].*group-sources/);
    expect(remoteBranches()).not.toContain('trackers/weekly-2026-12-13');
  });

  it('restores a group whose report is from an earlier run, and lists it as failed', async () => {
    await prepare(h.env, {});
    subagentEdits(10, 'Unbacked.', {});
    report(h.root, 10, { run_id: 'old-run', changes: [summaryChange] });
    const r = await finish(h.env, {});
    expect(r.status).toBe('no-changes');
    expect(r.failed).toContain(10);
    expect(r.restored.map((x) => x.group)).toContain(10);
    expect(read(h.root, trackerPath(10))).toBe(tracker(10));
  });

  it('restores a file whose report names another group', async () => {
    await prepare(h.env, {});
    write(h.root, trackerPath(10), tracker(10, { summary: 'Edit.' }));
    report(h.root, 10, { group: 12, changes: [summaryChange] });
    expect((await finish(h.env, {})).restored.map((x) => x.group)).toContain(10);
  });

  it('restores a group whose added link is not in the evidence or does not answer, and keeps the others', async () => {
    await prepare(h.env, {});
    subagentEdits(10);
    write(h.root, trackerPath(12), tracker(12, { log: '- [2026-12-03](https://example.org/m1) — Voted.' }));
    report(h.root, 12, { changes: [{ ...summaryChange, section: 'Log', evidence: ['https://example.org/m1'] }] });
    h.fetchOk = async (u) => u !== 'https://example.org/m1';
    const r = await finish(h.env, {});
    expect(r.changed).toEqual([10]);
    expect(r.restored.find((x) => x.group === 12)!.reasons.join(' ')).toContain('https://example.org/m1');
    expect(lastCommitFiles('trackers/weekly-2026-12-13')).toEqual([trackerPath(10)]);
  });

  it('adds proposed links to group-sources.yaml in the same commit', async () => {
    await prepare(h.env, {});
    subagentEdits(10, 'The group met on December 3.', {
      new_links: [{ url: 'https://example.org/new', owner: 'Owner X', districts: ['District X'], found_on: 'https://example.org/site-10' }],
    });
    const r = await finish(h.env, {});
    expect(r.linksAdded).toBe(1);
    expect(lastCommitFiles('trackers/weekly-2026-12-13').sort()).toEqual(['registry/group-sources.yaml', trackerPath(10)].sort());
    const text = git(h.remote, 'show', 'trackers/weekly-2026-12-13:registry/group-sources.yaml');
    expect(text).toContain('https://example.org/new');
    expect(text).toContain('weekly-tracker-job');
    expect(text).toContain('/blob/main/docs/trackers-weekly-job.md');
  });

  it('adds to the open PR instead of creating one, keeping the earlier weeks in the body', async () => {
    git(h.root, 'checkout', '-b', 'trackers/weekly-2026-12-06');
    git(h.root, 'push', '-u', 'origin', 'trackers/weekly-2026-12-06');
    git(h.root, 'checkout', 'main');
    h.openPrs = [{ number: 7, headRefName: 'trackers/weekly-2026-12-06', updatedAt: '2026-12-07T00:00:00Z' }];
    h.prBody = '<!-- week 2026-12-06 -->\nold week\n<!-- /week -->';
    await prepare(h.env, {});
    subagentEdits(14);
    const r = await finish(h.env, {});
    expect(r).toMatchObject({ status: 'pushed', prNumber: 7, branch: 'trackers/weekly-2026-12-06' });
    expect(h.gh.some((c) => c.args[1] === 'create')).toBe(false);
    const edit = h.gh.find((c) => c.args[1] === 'edit')!;
    const body = readFileSync(edit.args[edit.args.indexOf('--body-file') + 1]!, 'utf8');
    expect(body.indexOf('week 2026-12-13')).toBeLessThan(body.indexOf('week 2026-12-06'));
    expect(body).toContain('old week');
    expect(edit.args).not.toContain('--title');
  });

  it('refuses to push from a branch that is not the run branch', async () => {
    await prepare(h.env, {});
    subagentEdits(10);
    git(h.root, 'checkout', '-b', 'feature/other');
    expect(await message(finish(h.env, {}))).toMatch(/^\[CRON_FAILURE\]/);
    expect(remoteBranches()).not.toContain('feature/other');
  });

  it('stops before pushing when a check fails, naming the command', async () => {
    await prepare(h.env, {});
    subagentEdits(10);
    h.failNpm = 'build:data';
    expect(await message(finish(h.env, {}))).toMatch(/^\[CRON_FAILURE\].*build:data/);
    expect(remoteBranches()).not.toContain('trackers/weekly-2026-12-13');
  });

  it('needs prepare to have run', async () => {
    expect(await message(finish(h.env, {}))).toMatch(/^\[CRON_FAILURE\].*prepare/);
  });
});
