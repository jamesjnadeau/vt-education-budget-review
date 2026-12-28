/**
 * Whether an evidence page a subagent cited answers. Stricter than the tracker job's shared helper
 * (which it must not change): https only at every hop, no credentials, every hop's host resolves to
 * public addresses, at most 5 redirects, at most 60 pages a run. vermont.gov pages go only through the
 * project fetcher behind `npm run vt:fetch` (tools/src/fetch/vermont.ts), which keeps redirects on
 * vermont.gov hosts and supplies the certificate chain those sites need.
 */
import { lookup } from 'node:dns/promises';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { fetchToFolder, isVermontGovUrl } from '../fetch/vermont.ts';
import { resolvesPublic } from '../trackers/fetch-ok.ts';

const MAX_HOPS = 5;
const MAX_PER_RUN = 60;
const BLOCKED = new Set([401, 403, 429]);
let used = 0;

export interface EvidenceDeps {
  fetchImpl?: typeof fetch;
  lookupImpl?: typeof lookup;
  vermontFetch?: (url: string) => Promise<unknown>;
}

async function viaProjectFetcher(url: string): Promise<void> {
  const dir = mkdtempSync(join(tmpdir(), 'timeline-evidence-'));
  try {
    await fetchToFolder(url, dir);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

export async function evidenceOk(url: string, deps: EvidenceDeps = {}): Promise<boolean | 'blocked'> {
  const fetchImpl = deps.fetchImpl ?? fetch;
  const lookupImpl = deps.lookupImpl ?? lookup;
  if (used >= MAX_PER_RUN) return false;
  used += 1;
  let current = url;
  try {
    for (let hop = 0; hop <= MAX_HOPS; hop += 1) {
      const u = new URL(current);
      if (u.protocol !== 'https:' || u.username || u.password) return false;
      if (!(await resolvesPublic(u.hostname, lookupImpl))) return false;
      if (isVermontGovUrl(current)) {
        try {
          await (deps.vermontFetch ?? viaProjectFetcher)(current);
          return true;
        } catch {
          return false;
        }
      }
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
