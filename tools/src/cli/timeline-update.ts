#!/usr/bin/env node
/**
 * The timeline update job's commands. See docs/act170-timeline-update-job.md.
 *
 *   npm run timeline:update -- prepare [--cards id,id]
 *   npm run timeline:update -- finish  [--cards id,id]
 *   npm run timeline:update -- due     # read-only: which cards a run today would check
 *
 * `prepare` and `finish` print JSON on stdout. A fatal problem prints a line starting `[CRON_FAILURE]`
 * and exits 1.
 */
import { spawnSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { basename } from 'node:path';

import { PATHS, REPO_ROOT } from '../paths.ts';
import { readTimeline } from '../timeline/read.ts';
import { effectiveDue, vermontDate } from '../timeline/timeline.ts';
import { finish, prepare, type Env } from '../timeline-update/job.ts';
import { selectForCheck } from '../timeline-update/select.ts';
import { makeEvidenceChecker } from '../timeline-update/fetch.ts';

const CLONE = 'timeline-update';

const env: Env = {
  root: REPO_ROOT,
  run(cmd, args, opts) {
    // The job never needs the LFS files (intake PDFs), so a checkout must not try to download them.
    const r = spawnSync(cmd, args, { cwd: opts?.cwd ?? REPO_ROOT, encoding: 'utf8', maxBuffer: 1 << 28, env: { ...process.env, GIT_LFS_SKIP_SMUDGE: '1' } });
    return { code: r.status ?? 1, stdout: r.stdout ?? '', stderr: r.stderr ?? (r.error ? String(r.error) : '') };
  },
  fetchOk: makeEvidenceChecker(),
  now: () => new Date(),
  newId: () => `${new Date().toISOString().slice(0, 10)}-${randomBytes(4).toString('hex')}`,
};

function cardsFlag(argv: string[]): string[] | undefined {
  const i = argv.indexOf('--cards');
  if (i === -1) return undefined;
  const value = argv[i + 1];
  if (!value || !/^[a-z0-9-]+(,[a-z0-9-]+)*$/.test(value)) throw new Error('[CRON_FAILURE] --cards needs a list of card ids like quality-framework,met-twice');
  return value.split(',');
}

async function main(argv: string[]): Promise<number> {
  const [command, ...rest] = argv;
  try {
    if ((command === 'prepare' || command === 'finish') && basename(REPO_ROOT) !== CLONE && process.env.TIMELINE_UPDATE_CLONE !== '1') {
      throw new Error(
        `This command rewrites the repository it runs in (git reset --hard, git clean). ${REPO_ROOT} is not the job's own clone, ` +
          `which is named ${CLONE}. To run it here on purpose, set TIMELINE_UPDATE_CLONE=1.`,
      );
    }
    if (command === 'prepare') {
      console.log(JSON.stringify(await prepare(env, { cards: cardsFlag(rest) }), null, 2));
      return 0;
    }
    if (command === 'finish') {
      console.log(JSON.stringify(await finish(env, { cards: cardsFlag(rest) }), null, 2));
      return 0;
    }
    if (command === 'due') {
      const today = vermontDate(new Date());
      for (const p of selectForCheck(readTimeline(PATHS.act170Timeline), today)) console.log(`${p.id}\t${effectiveDue(p)}\t${p.outcome}\tchecked ${p.checked_on}`);
      return 0;
    }
    throw new Error('usage: npm run timeline:update -- prepare|finish [--cards id,id] | due');
  } catch (error) {
    const message = (error as Error).message;
    console.log(message.startsWith('[CRON_FAILURE]') ? message : `[CRON_FAILURE] ${message}`);
    return 1;
  }
}

process.exit(await main(process.argv.slice(2)));
