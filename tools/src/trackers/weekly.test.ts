import { execFileSync, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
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
  openPrs: { number: number; headRefName: string; updatedAt: string; isCrossRepository?: boolean; baseRefName?: string }[];
  ghFail: string | null;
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
    root, remote, gh: [], npm: [], openPrs: [], ghFail: null, prBody: '', failNpm: null,
    fetchOk: async () => true,
    env: undefined as unknown as Env,
  };
  harness.env = {
    root,
    run(cmd, args, opts) {
      if (cmd === 'gh') {
        harness.gh.push({ cmd, args });
        if (harness.ghFail !== null && args.join(' ').includes(harness.ghFail)) return { code: 1, stdout: '', stderr: 'gh: boom' };
        if (args[0] === 'pr' && args[1] === 'list') {
          const withDefaults = harness.openPrs.map((p) => ({ isCrossRepository: false, baseRefName: 'main', ...p }));
          return { code: 0, stdout: JSON.stringify(withDefaults), stderr: '' };
        }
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
    expect(h.npm.map((c) => c.args.join(' '))).toContain('ci --no-audit --no-fund');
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

describe('finish: a subagent that breaks the rules loses only its own group', () => {
  const edit = (n: number) => {
    write(h.root, trackerPath(n), tracker(n, { summary: `Group ${n} met.` }));
    report(h.root, n, { changes: [summaryChange] });
  };
  const pushedMode = (n: number): string => git(h.remote, 'ls-tree', 'trackers/weekly-2026-12-13', trackerPath(n)).split(' ')[0]!;

  it('a symlink at a tracker path is put back, and the other groups still go', async () => {
    await prepare(h.env, {});
    edit(12);
    write(h.root, '.trackers-weekly/valid.md', tracker(10, { summary: 'From a link.' }));
    rmSync(join(h.root, trackerPath(10)));
    symlinkSync(join(h.root, '.trackers-weekly/valid.md'), join(h.root, trackerPath(10)));
    report(h.root, 10, { changes: [summaryChange] });
    const r = await finish(h.env, {});
    expect(r.changed).toEqual([12]);
    expect(r.restored.find((x) => x.group === 10)!.reasons.join(' ')).toMatch(/symbolic link/);
    expect(pushedMode(10)).toBe('100644');
    expect(git(h.remote, 'show', `trackers/weekly-2026-12-13:${trackerPath(10)}`)).toBe(tracker(10).trimEnd());
  });
  it('a deleted tracker file, a directory in its place, and a file with the execute bit are put back', async () => {
    await prepare(h.env, {});
    edit(14);
    rmSync(join(h.root, trackerPath(10)));
    report(h.root, 10, { changes: [summaryChange] });
    rmSync(join(h.root, trackerPath(12)));
    mkdirSync(join(h.root, trackerPath(12)));
    write(h.root, `${trackerPath(12)}/x`, 'x');
    const r = await finish(h.env, {});
    expect(r.changed).toEqual([14]);
    expect(r.restored.map((x) => x.group).sort()).toEqual([10, 12]);
    expect(git(h.root, 'status', '--porcelain')).toBe('');
  });
  it('a tracker file that is not valid UTF-8 is put back', async () => {
    await prepare(h.env, {});
    edit(14);
    writeFileSync(join(h.root, trackerPath(10)), Buffer.concat([Buffer.from(tracker(10, { summary: 'Bad ' })), Buffer.from([0xff, 0xfe]), Buffer.from(' bytes.\n')]));
    report(h.root, 10, { changes: [summaryChange] });
    const r = await finish(h.env, {});
    expect(r.restored.map((x) => x.group)).toContain(10);
    expect(r.changed).toEqual([14]);
  });
  it('a stray untracked file is deleted and does not stop the run; a changed tracked file elsewhere does', async () => {
    await prepare(h.env, {});
    edit(10);
    write(h.root, 'curl-output.html', '<html>');
    write(h.root, 'notes/scratch.txt', 'x');
    const r = await finish(h.env, {});
    expect(r.changed).toEqual([10]);
    expect(r.strays.sort()).toEqual(['curl-output.html', 'notes/scratch.txt']);
    expect(existsSync(join(h.root, 'curl-output.html'))).toBe(false);
  });
  it('a file staged or renamed with git is still seen as a change outside the run', async () => {
    await prepare(h.env, { groups: [10] });
    edit(10);
    git(h.root, 'mv', 'README.md', 'README2.md');
    expect(await message(finish(h.env, { groups: [10] }))).toMatch(/^\[CRON_FAILURE\].*README/);
  });
});

describe('finish and prepare: what gh says', () => {
  it('stops when gh cannot list pull requests, rather than starting a second branch', async () => {
    h.ghFail = 'pr list';
    expect(await message(prepare(h.env, {}))).toMatch(/^\[CRON_FAILURE\].*pull request/i);
  });
  it('ignores a pull request from a fork or into another base', async () => {
    h.openPrs = [
      { number: 3, headRefName: 'trackers/weekly-evil', updatedAt: '2026-12-12T00:00:00Z', isCrossRepository: true },
      { number: 4, headRefName: 'trackers/weekly-other', updatedAt: '2026-12-12T00:00:00Z', baseRefName: 'release' },
    ];
    expect(await prepare(h.env, {})).toMatchObject({ branch: 'trackers/weekly-2026-12-13', reusePr: null });
  });
  it('asks for enough pull requests to see them all', async () => {
    await prepare(h.env, {});
    const list = h.gh.find((c) => c.args[1] === 'list')!;
    expect(list.args).toContain('--limit');
  });
  it('does not overwrite the body when it cannot read the existing one', async () => {
    git(h.root, 'checkout', '-b', 'trackers/weekly-2026-12-06');
    git(h.root, 'push', '-u', 'origin', 'trackers/weekly-2026-12-06');
    git(h.root, 'checkout', 'main');
    h.openPrs = [{ number: 7, headRefName: 'trackers/weekly-2026-12-06', updatedAt: '2026-12-07T00:00:00Z' }];
    await prepare(h.env, {});
    write(h.root, trackerPath(14), tracker(14, { summary: 'Met.' }));
    report(h.root, 14, { changes: [summaryChange] });
    h.ghFail = 'pr view';
    expect(await message(finish(h.env, {}))).toMatch(/^\[CRON_FAILURE\].*(body|view)/i);
    expect(h.gh.some((c) => c.args[1] === 'edit')).toBe(false);
  });
  it('decides which pull request to edit from gh, not from the run file', async () => {
    await prepare(h.env, {});
    const runFile = join(h.root, '.git/trackers-weekly/run.json');
    const run = JSON.parse(readFileSync(runFile, 'utf8'));
    writeFileSync(runFile, JSON.stringify({ ...run, reusePr: 7 }));
    write(h.root, trackerPath(14), tracker(14, { summary: 'Met.' }));
    report(h.root, 14, { changes: [summaryChange] });
    await finish(h.env, {});
    expect(h.gh.some((c) => c.args[1] === 'edit' && c.args[2] === '7')).toBe(false);
    expect(h.gh.some((c) => c.args[1] === 'create')).toBe(true);
  });
  it('catches up with commits a reviewer pushed to the pull request branch after prepare', async () => {
    git(h.root, 'checkout', '-b', 'trackers/weekly-2026-12-06');
    git(h.root, 'push', '-u', 'origin', 'trackers/weekly-2026-12-06');
    git(h.root, 'checkout', 'main');
    h.openPrs = [{ number: 7, headRefName: 'trackers/weekly-2026-12-06', updatedAt: '2026-12-07T00:00:00Z' }];
    h.prBody = '<!-- week 2026-12-06 -->\nold\n<!-- /week -->';
    await prepare(h.env, {});
    const other = join(base, 'reviewer');
    execFileSync('git', ['clone', '-q', '-b', 'trackers/weekly-2026-12-06', h.remote, other]);
    git(other, 'config', 'user.name', 'R');
    git(other, 'config', 'user.email', 'r@example.org');
    write(other, 'notes.md', 'reviewer fix\n');
    git(other, 'add', '-A');
    git(other, 'commit', '-m', 'reviewer');
    git(other, 'push', 'origin', 'trackers/weekly-2026-12-06');
    write(h.root, trackerPath(14), tracker(14, { summary: 'Met.' }));
    report(h.root, 14, { changes: [summaryChange] });
    const r = await finish(h.env, {});
    expect(r.status).toBe('pushed');
    expect(git(h.remote, 'show', 'trackers/weekly-2026-12-06:notes.md')).toBe('reviewer fix');
    expect(git(h.remote, 'show', `trackers/weekly-2026-12-06:${trackerPath(14)}`)).toContain('Met.');
  });
});

describe('finish: proposed links are screened', () => {
  it('refuses a link to an internal address and one with a line break, and still pushes the tracker change', async () => {
    await prepare(h.env, {});
    write(h.root, trackerPath(10), tracker(10, { summary: 'Met.' }));
    report(h.root, 10, {
      changes: [summaryChange],
      new_links: [
        { url: 'http://169.254.169.254/x', owner: 'O', districts: ['D'], found_on: 'https://example.org/' },
        { url: 'https://example.org/ok', owner: 'A\n  - evil: true', districts: ['D'], found_on: 'https://example.org/' },
      ],
    });
    const r = await finish(h.env, {});
    expect(r.status).toBe('pushed');
    expect(r.linksAdded).toBe(0);
    expect(git(h.remote, 'show', 'trackers/weekly-2026-12-13:registry/group-sources.yaml')).toBe(sources.trimEnd());
    const create = h.gh.find((c) => c.args[1] === 'create')!;
    const body = readFileSync(create.args[create.args.indexOf('--body-file') + 1]!, 'utf8');
    expect(body).toContain('169.254.169.254');
    expect(body).toContain('npm run validate -- --no-hashes: ok (file hashes were not checked)');
  });
});

describe('prepare: dependencies', () => {
  it('does not reinstall when node_modules already matches the lock file', async () => {
    write(h.root, 'package-lock.json', JSON.stringify({ packages: { '': {}, 'node_modules/a': { version: '1.0.0' } } }));
    write(h.root, 'node_modules/.package-lock.json', JSON.stringify({ packages: { 'node_modules/a': { version: '1.0.0' } } }));
    git(h.root, 'add', 'package-lock.json');
    git(h.root, 'commit', '-m', 'lock');
    git(h.root, 'push', 'origin', 'main');
    await prepare(h.env, {});
    expect(h.npm.map((c) => c.args.join(' '))).not.toContain('ci --no-audit --no-fund');
  });
});
