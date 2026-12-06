#!/usr/bin/env node
/**
 * The weekly group tracker job's commands. See docs/trackers-weekly-job.md.
 *
 *   npm run trackers:weekly -- prepare [--groups 10,12,14]
 *   npm run trackers:weekly -- check <group>
 *   npm run trackers:weekly -- finish  [--groups 10,12,14]
 *   npm run trackers:weekly -- links <site address> [--depth 2]
 *
 * `prepare` and `finish` print JSON on stdout. A fatal problem prints a line starting `[CRON_FAILURE]`
 * and exits 1.
 */
import { spawnSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { basename } from 'node:path';

import { discover } from '../trackers/discover.ts';
import { fetchOk } from '../trackers/fetch-ok.ts';
import { REPO_ROOT } from '../paths.ts';
import { check, finish, prepare, type Env } from '../trackers/weekly.ts';

const env: Env = {
  root: REPO_ROOT,
  run(cmd, args, opts) {
    // The job never needs the LFS files (intake PDFs), so a checkout must not try to download them.
    const r = spawnSync(cmd, args, { cwd: opts?.cwd ?? REPO_ROOT, encoding: 'utf8', maxBuffer: 1 << 28, env: { ...process.env, GIT_LFS_SKIP_SMUDGE: '1' } });
    return { code: r.status ?? 1, stdout: r.stdout ?? '', stderr: r.stderr ?? (r.error ? String(r.error) : '') };
  },
  fetchOk,
  now: () => new Date(),
  newId: () => `${new Date().toISOString().slice(0, 10)}-${randomBytes(4).toString('hex')}`,
};

function groupsFlag(argv: string[]): number[] | undefined {
  const i = argv.indexOf('--groups');
  if (i === -1) return undefined;
  const value = argv[i + 1];
  if (!value) throw new Error('[CRON_FAILURE] --groups needs a list like 10,12,14');
  const groups = value.split(',').map((s) => Number(s.trim()));
  if (groups.some((n) => !Number.isInteger(n) || n < 1)) throw new Error(`[CRON_FAILURE] --groups "${value}" is not a list of group numbers`);
  return groups;
}

function printDiscovery(d: Awaited<ReturnType<typeof discover>>): string {
  const lines: string[] = [];
  if (d.links.length === 0) lines.push('No links about Act 170, merger groups, agendas or minutes were found in the pages fetched.');
  for (const l of d.links) lines.push(`${'  '.repeat(l.depth - 1)}${l.document ? '[file] ' : ''}${l.text || '(no text)'} -> ${l.url}`);
  lines.push('', `Pages fetched (${d.fetched.length}): ${d.fetched.join(' , ')}`);
  for (const p of d.problems) lines.push(`PROBLEM: ${p}`);
  lines.push('This lists links only. Read the pages that matter with web_extract, and files with curl then pdftotext.');
  return lines.join('\n');
}

async function main(argv: string[]): Promise<number> {
  const [command, ...rest] = argv;
  try {
    // `prepare` runs git reset --hard and git clean in the repository it is run from.
    if ((command === 'prepare' || command === 'finish') && basename(REPO_ROOT) !== 'trackers-weekly' && process.env.TRACKERS_WEEKLY_CLONE !== '1') {
      throw new Error(
        `This command rewrites the repository it runs in (git reset --hard, git clean). ${REPO_ROOT} is not the job's own clone, ` +
          'which is named trackers-weekly. To run it here on purpose, set TRACKERS_WEEKLY_CLONE=1.',
      );
    }
    if (command === 'prepare') {
      console.log(JSON.stringify(await prepare(env, { groups: groupsFlag(rest) }), null, 2));
      return 0;
    }
    if (command === 'finish') {
      console.log(JSON.stringify(await finish(env, { groups: groupsFlag(rest) }), null, 2));
      return 0;
    }
    if (command === 'links') {
      // Read-only: it only fetches pages, so it runs in any clone.
      const url = rest[0];
      if (!url || !/^https?:\/\//i.test(url)) throw new Error('usage: npm run trackers:weekly -- links <https://site-address/> [--depth 1|2|3]');
      const i = rest.indexOf('--depth');
      const depth = i === -1 ? 2 : Number(rest[i + 1]);
      if (!Number.isInteger(depth) || depth < 1 || depth > 3) throw new Error('--depth must be 1, 2 or 3');
      console.log(printDiscovery(await discover(url, { depth })));
      return 0;
    }
    if (command === 'check') {
      const group = Number(rest[0]);
      if (!Number.isInteger(group)) throw new Error('usage: npm run trackers:weekly -- check <group>');
      const r = check(env, group);
      console.log(r.message);
      return r.ok ? 0 : 1;
    }
    throw new Error('usage: npm run trackers:weekly -- prepare|check <group>|finish [--groups 10,12,14]|links <site address> [--depth 2]');
  } catch (error) {
    const message = (error as Error).message;
    console.log(message.startsWith('[CRON_FAILURE]') ? message : `[CRON_FAILURE] ${message}`);
    return 1;
  }
}

process.exit(await main(process.argv.slice(2)));
