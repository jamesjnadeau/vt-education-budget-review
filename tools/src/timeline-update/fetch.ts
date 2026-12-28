/**
 * Whether an evidence page a subagent cited answers. Stricter than the tracker job's shared helper
 * (which it must not change): https only at every hop, no credentials, every hop's host resolves to
 * public addresses, at most 5 redirects.
 *
 * vermont.gov pages go only through the project fetcher behind `npm run vt:fetch` (tools/src/fetch/vermont.ts),
 * run in a child process (vt-check-child.ts) so it can be killed at a 30-second deadline that also covers the
 * address lookup. That fetcher follows redirects only to vermont.gov hosts, with its own 5-redirect limit; it
 * does not re-check https or a public address at each of those hops, so for vermont.gov the job checks them
 * only for the address it hands over, plus https for the page it ends on (a narrower guarantee, documented in
 * docs/act170-timeline-update-job.md).
 *
 * Answers: true (2xx), false (dead, or refused by a rule), 'blocked' (401/403/429), 'timeout' (no answer by
 * the deadline), 'unchecked' (the run's budget was spent). Each address is checked once a run.
 */
import { spawn } from 'node:child_process';
import { lookup } from 'node:dns/promises';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { isVermontGovUrl } from '../fetch/vermont.ts';
import { resolvesPublic } from '../trackers/fetch-ok.ts';

const MAX_HOPS = 5;
export const RUN_BUDGET = 60;
const BLOCKED = new Set([401, 403, 429]);

export type EvidenceCheck = boolean | 'blocked' | 'timeout' | 'unchecked';

export interface EvidenceDeps {
  fetchImpl?: typeof fetch;
  lookupImpl?: typeof lookup;
  /** Replaces the child process (tests). Should stop when `signal` aborts. */
  vermontFetch?: (url: string, signal: AbortSignal) => Promise<{ finalUrl: string; status: number }>;
  /** The child command; `<url> <dir>` are appended (tests). */
  vermontCommand?: string[];
  /** How long a vermont.gov check may take, address lookup included. */
  timeoutMs?: number;
}

const VERMONT_TIMEOUT_MS = 30_000;
const CHILD = fileURLToPath(new URL('./vt-check-child.ts', import.meta.url));
// `--import tsx` resolves from the working directory, so the child always runs at the repo root.
const REPO_ROOT = fileURLToPath(new URL('../../../', import.meta.url));

/** Runs the check in its own process group; on abort the whole group is killed. The parent owns the folder. */
function viaChild(command: string[], url: string, signal: AbortSignal): Promise<{ finalUrl: string; status: number }> {
  const dir = mkdtempSync(join(tmpdir(), 'timeline-evidence-'));
  return new Promise((resolve, reject) => {
    const [cmd, ...args] = command;
    const child = spawn(cmd!, [...args, url, dir], { cwd: REPO_ROOT, detached: true, stdio: ['ignore', 'pipe', 'ignore'] });
    let out = '';
    child.stdout.setEncoding('utf8');
    child.stdout.on('data', (d: string) => {
      if (out.length < 10_000) out += d;
    });
    const kill = () => {
      try {
        process.kill(-child.pid!, 'SIGKILL');
      } catch {
        /* already gone */
      }
    };
    signal.addEventListener('abort', kill, { once: true });
    const done = () => {
      signal.removeEventListener('abort', kill);
      rmSync(dir, { recursive: true, force: true });
    };
    child.on('error', (e) => {
      done();
      reject(e);
    });
    child.on('close', () => {
      done();
      const line = out.trim().split('\n').pop() ?? '';
      try {
        const r = JSON.parse(line) as { status?: unknown; finalUrl?: unknown; error?: unknown };
        if (typeof r.status === 'number' && typeof r.finalUrl === 'string') resolve({ status: r.status, finalUrl: r.finalUrl });
        else reject(new Error(typeof r.error === 'string' ? r.error : 'no answer'));
      } catch {
        reject(new Error('no answer'));
      }
    });
  });
}

/** The project fetcher throws "HTTP <status> fetching ..." on a status of 400 or more. */
async function vermontCheck(url: string, deps: EvidenceDeps, lookupImpl: typeof lookup): Promise<EvidenceCheck> {
  const controller = new AbortController();
  let timer: ReturnType<typeof setTimeout> | undefined;
  const late = new Promise<'late'>((resolve) => {
    timer = setTimeout(() => {
      controller.abort();
      resolve('late');
    }, deps.timeoutMs ?? VERMONT_TIMEOUT_MS);
  });
  const attempt = async (): Promise<EvidenceCheck> => {
    const u = new URL(url);
    if (u.protocol !== 'https:' || u.username || u.password) return false;
    // The child process looks the address up itself (inside the deadline it can be killed at); only the
    // test stand-in needs the lookup here.
    if (deps.vermontFetch && !(await resolvesPublic(u.hostname, lookupImpl))) return false;
    if (controller.signal.aborted) return 'timeout';
    try {
      const res = deps.vermontFetch
        ? await deps.vermontFetch(url, controller.signal)
        : await viaChild(deps.vermontCommand ?? [process.execPath, '--import', 'tsx', CHILD], url, controller.signal);
      return new URL(res.finalUrl).protocol === 'https:' && res.status >= 200 && res.status < 300;
    } catch (error) {
      if (controller.signal.aborted) return 'timeout';
      const status = Number(/HTTP (\d{3})/.exec((error as Error).message ?? '')?.[1]);
      return BLOCKED.has(status) ? 'blocked' : false;
    }
  };
  const running = attempt();
  try {
    const r = await Promise.race([running, late]);
    if (r !== 'late') return r;
    // Killed with SIGKILL, the child always closes; wait for that so its temporary folder is gone first.
    if (!deps.vermontFetch) await running.catch(() => undefined);
    return 'timeout';
  } catch {
    return false;
  } finally {
    clearTimeout(timer);
  }
}

/** The same address with any final dot dropped from the host name, so `education.vermont.gov.` routes as vermont.gov. */
function canonical(url: string): string {
  const u = new URL(url);
  if (u.hostname.endsWith('.')) u.hostname = u.hostname.replace(/\.+$/, '');
  return u.href;
}

/** One check of one address, with no cache or budget. */
export async function evidenceOk(url: string, deps: EvidenceDeps = {}): Promise<EvidenceCheck> {
  const fetchImpl = deps.fetchImpl ?? fetch;
  const lookupImpl = deps.lookupImpl ?? lookup;
  let current = url;
  try {
    for (let hop = 0; hop <= MAX_HOPS; hop += 1) {
      current = canonical(current);
      const u = new URL(current);
      if (isVermontGovUrl(current)) return await vermontCheck(current, deps, lookupImpl);
      if (u.protocol !== 'https:' || u.username || u.password) return false;
      if (!(await resolvesPublic(u.hostname, lookupImpl))) return false;
      const res = await fetchImpl(current, {
        method: 'GET', redirect: 'manual', signal: AbortSignal.timeout(20_000),
        headers: { 'user-agent': 'Mozilla/5.0 (compatible; vt-school-budgets-timeline-job)' },
      });
      await res.body?.cancel();
      if (res.status >= 300 && res.status < 400) {
        const next = res.headers.get('location');
        if (!next) return false;
        current = new URL(next, current).href;
        continue;
      }
      if (BLOCKED.has(res.status)) return 'blocked';
      return res.status >= 200 && res.status < 300;
    }
    return false;
  } catch (error) {
    const e = error as Error & { cause?: { code?: string } };
    const timedOut = e?.name === 'TimeoutError' || e?.cause?.code === 'UND_ERR_CONNECT_TIMEOUT' || e?.cause?.code === 'UND_ERR_HEADERS_TIMEOUT';
    return timedOut ? 'timeout' : false;
  }
}

const key = (url: string): string => {
  try {
    const u = new URL(url);
    u.hash = '';
    return u.href;
  } catch {
    return url;
  }
};

/** A checker for one run: each address once (ignoring the fragment), and 'unchecked' past the budget. */
export function makeEvidenceChecker(opts: { budget?: number } = {}): (url: string, deps?: EvidenceDeps) => Promise<EvidenceCheck> {
  const budget = opts.budget ?? RUN_BUDGET;
  const seen = new Map<string, Promise<EvidenceCheck>>();
  return (url, deps) => {
    const k = key(url);
    const known = seen.get(k);
    if (known) return known;
    if (seen.size >= budget) return Promise.resolve('unchecked');
    const result = evidenceOk(url, deps);
    seen.set(k, result);
    return result;
  };
}
