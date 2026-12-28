/**
 * Whether an evidence page a subagent cited answers. Stricter than the tracker job's shared helper
 * (which it must not change): https only at every hop, no credentials, every hop's host resolves to
 * public addresses, at most 5 redirects. vermont.gov pages go only through the project fetcher behind
 * `npm run vt:fetch` (tools/src/fetch/vermont.ts): it follows redirects only to the same host or another
 * vermont.gov host, with its own 5-redirect limit, and supplies the certificate chain those sites need; the
 * page it ends on must still be https. Each address is checked once a run, and when the run's budget is
 * spent the answer is 'unchecked', never "dead".
 */
import { lookup } from 'node:dns/promises';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { fetchToFolder, isVermontGovUrl } from '../fetch/vermont.ts';
import { resolvesPublic } from '../trackers/fetch-ok.ts';

const MAX_HOPS = 5;
export const RUN_BUDGET = 60;
const BLOCKED = new Set([401, 403, 429]);

export type EvidenceCheck = boolean | 'blocked' | 'unchecked';

export interface EvidenceDeps {
  fetchImpl?: typeof fetch;
  lookupImpl?: typeof lookup;
  vermontFetch?: (url: string) => Promise<{ finalUrl: string; status?: number }>;
  /** How long a vermont.gov check may take before it counts as not checked. */
  timeoutMs?: number;
}

const VERMONT_TIMEOUT_MS = 30_000;

async function viaProjectFetcher(url: string): Promise<{ finalUrl: string; status: number }> {
  const dir = mkdtempSync(join(tmpdir(), 'timeline-evidence-'));
  try {
    return await fetchToFolder(url, dir);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

/** The project fetcher throws "HTTP <status> fetching ..." on a status of 400 or more. */
async function vermontCheck(url: string, deps: EvidenceDeps): Promise<EvidenceCheck> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const late = new Promise<'late'>((resolve) => {
    timer = setTimeout(() => resolve('late'), deps.timeoutMs ?? VERMONT_TIMEOUT_MS);
  });
  try {
    const res = await Promise.race([(deps.vermontFetch ?? viaProjectFetcher)(url), late]);
    if (res === 'late') return 'unchecked';
    const status = res.status ?? 200;
    return new URL(res.finalUrl).protocol === 'https:' && status >= 200 && status < 300;
  } catch (error) {
    const status = Number(/HTTP (\d{3})/.exec((error as Error).message ?? '')?.[1]);
    return BLOCKED.has(status) ? 'blocked' : false;
  } finally {
    clearTimeout(timer);
  }
}

/** One check of one address, with no cache or budget. */
export async function evidenceOk(url: string, deps: EvidenceDeps = {}): Promise<EvidenceCheck> {
  const fetchImpl = deps.fetchImpl ?? fetch;
  const lookupImpl = deps.lookupImpl ?? lookup;
  let current = url;
  try {
    for (let hop = 0; hop <= MAX_HOPS; hop += 1) {
      const u = new URL(current);
      if (u.protocol !== 'https:' || u.username || u.password) return false;
      if (!(await resolvesPublic(u.hostname, lookupImpl))) return false;
      if (isVermontGovUrl(current)) return await vermontCheck(current, deps);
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
  } catch {
    return false;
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
