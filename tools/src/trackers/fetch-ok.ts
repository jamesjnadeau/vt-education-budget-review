import { lookup } from 'node:dns/promises';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { fetchToFolder, isVermontGovUrl } from '../fetch/vermont.ts';
import { isPrivateAddress, isPublicHostname } from './urls.ts';

const MAX_FETCHES = 100;
const MAX_HOPS = 5;
let fetches = 0;

/** True when every address the host resolves to is public. */
async function resolvesPublic(host: string): Promise<boolean> {
  if (!isPublicHostname(host) && !/^\d{1,3}(?:\.\d{1,3}){3}$/.test(host)) return false;
  try {
    const found = await lookup(host, { all: true });
    return found.length > 0 && found.every((a) => !isPrivateAddress(a.address));
  } catch {
    return false;
  }
}

/**
 * Whether a GET of the URL answers 2xx. The URL came from a subagent that read a web page, so: only
 * http(s) to a public address (checked again at every redirect), at most 5 redirects, at most 100 URLs
 * a run. vermont.gov pages go through the project's own fetcher, which education.vermont.gov and the
 * legislature's certificate chain need.
 */
export async function fetchOk(url: string): Promise<boolean> {
  if (fetches >= MAX_FETCHES) return false;
  fetches += 1;
  let current = url;
  try {
    for (let hop = 0; hop <= MAX_HOPS; hop += 1) {
      const u = new URL(current);
      if (u.protocol !== 'http:' && u.protocol !== 'https:') return false;
      if (u.username || u.password) return false;
      if (!(await resolvesPublic(u.hostname))) return false;
      if (isVermontGovUrl(current)) {
        const dir = mkdtempSync(join(tmpdir(), 'trackers-fetch-'));
        try {
          await fetchToFolder(current, dir);
          return true;
        } catch {
          return false;
        } finally {
          rmSync(dir, { recursive: true, force: true });
        }
      }
      const res = await fetch(current, {
        method: 'GET', redirect: 'manual', signal: AbortSignal.timeout(20_000),
        headers: { 'user-agent': 'Mozilla/5.0 (compatible; vt-school-budgets-weekly-job)' },
      });
      await res.body?.cancel();
      if (res.status >= 300 && res.status < 400) {
        const next = res.headers.get('location');
        if (!next) return false;
        current = new URL(next, current).href;
        continue;
      }
      return res.status >= 200 && res.status < 300;
    }
    return false;
  } catch {
    return false;
  }
}
