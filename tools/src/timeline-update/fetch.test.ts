import { describe, expect, it } from 'vitest';

import { evidenceOk, makeEvidenceChecker, type EvidenceDeps } from './fetch.ts';

const publicLookup = (async () => [{ address: '93.184.216.34', family: 4 }]) as never;
const privateLookup = (async () => [{ address: '10.0.0.5', family: 4 }]) as never;
const respond = (status: number, location?: string) =>
  new Response(null, { status, headers: location ? { location } : {} });

function fetchFrom(map: Record<string, Response>) {
  const seen: string[] = [];
  const impl = (async (url: string) => {
    seen.push(url);
    return map[url] ?? respond(404);
  }) as unknown as typeof fetch;
  return { impl, seen };
}

describe('evidenceOk', () => {
  it('accepts a public https page that answers 200', async () => {
    const { impl } = fetchFrom({ 'https://news.example/a': respond(200) });
    expect(await evidenceOk('https://news.example/a', { fetchImpl: impl, lookupImpl: publicLookup })).toBe(true);
  });

  it('marks 401, 403 and 429 as blocked, and 404 as dead', async () => {
    for (const [status, want] of [[401, 'blocked'], [403, 'blocked'], [429, 'blocked'], [404, false]] as const) {
      const { impl } = fetchFrom({ 'https://news.example/a': respond(status) });
      expect(await evidenceOk('https://news.example/a', { fetchImpl: impl, lookupImpl: publicLookup })).toBe(want);
    }
  });

  it('refuses plain http, also after a redirect', async () => {
    expect(await evidenceOk('http://news.example/a', { fetchImpl: fetchFrom({}).impl, lookupImpl: publicLookup })).toBe(false);
    const { impl } = fetchFrom({ 'https://news.example/a': respond(301, 'http://news.example/b'), 'http://news.example/b': respond(200) });
    expect(await evidenceOk('https://news.example/a', { fetchImpl: impl, lookupImpl: publicLookup })).toBe(false);
  });

  it('refuses a private address and credentials in the address', async () => {
    expect(await evidenceOk('https://intranet.example/a', { fetchImpl: fetchFrom({ 'https://intranet.example/a': respond(200) }).impl, lookupImpl: privateLookup })).toBe(false);
    expect(await evidenceOk('https://user:pw@news.example/a', { fetchImpl: fetchFrom({}).impl, lookupImpl: publicLookup })).toBe(false);
    expect(await evidenceOk('https://127.0.0.1/a', { fetchImpl: fetchFrom({ 'https://127.0.0.1/a': respond(200) }).impl, lookupImpl: publicLookup })).toBe(false);
  });

  it('follows at most five redirects', async () => {
    const map: Record<string, Response> = {};
    for (let i = 0; i < 7; i += 1) map[`https://news.example/${i}`] = respond(302, `https://news.example/${i + 1}`);
    map['https://news.example/7'] = respond(200);
    expect(await evidenceOk('https://news.example/0', { fetchImpl: fetchFrom(map).impl, lookupImpl: publicLookup })).toBe(false);
  });

  it('sends vermont.gov pages through the project fetcher only', async () => {
    const calls: string[] = [];
    const { impl, seen } = fetchFrom({});
    const ok = await evidenceOk('https://education.vermont.gov/a.pdf', { fetchImpl: impl, lookupImpl: publicLookup, vermontFetch: async (u) => { calls.push(u); return { finalUrl: u }; } });
    expect(ok).toBe(true);
    expect(calls).toEqual(['https://education.vermont.gov/a.pdf']);
    expect(seen).toEqual([]);
    expect(await evidenceOk('https://education.vermont.gov/b.pdf', { lookupImpl: publicLookup, vermontFetch: async () => { throw new Error('404'); } })).toBe(false);
  });

  it('refuses a vermont.gov page that ended on plain http', async () => {
    expect(await evidenceOk('https://education.vermont.gov/c.pdf', { lookupImpl: publicLookup, vermontFetch: async () => ({ finalUrl: 'http://education.vermont.gov/c.pdf' }) })).toBe(false);
  });

  it('reads the vermont.gov answer: refusals are blocked, other non-2xx are dead, a slow server is not checked', async () => {
    const deps = (vermontFetch: NonNullable<EvidenceDeps['vermontFetch']>, timeoutMs?: number): EvidenceDeps => ({ lookupImpl: publicLookup, vermontFetch, ...(timeoutMs ? { timeoutMs } : {}) });
    expect(await evidenceOk('https://education.vermont.gov/d.pdf', deps(async () => { throw new Error('HTTP 403 fetching https://education.vermont.gov/d.pdf. Nothing was saved.'); }))).toBe('blocked');
    expect(await evidenceOk('https://education.vermont.gov/e.pdf', deps(async () => { throw new Error('HTTP 404 fetching x'); }))).toBe(false);
    expect(await evidenceOk('https://education.vermont.gov/f.pdf', deps(async (u) => ({ finalUrl: u, status: 302 })))).toBe(false);
    expect(await evidenceOk('https://education.vermont.gov/g.pdf', deps(() => new Promise(() => {}), 50))).toBe('unchecked');
  });

  it('checks each address once a run, and says "unchecked" (not dead) when the run budget is spent', async () => {
    const checker = makeEvidenceChecker({ budget: 2 });
    const { impl, seen } = fetchFrom({ 'https://news.example/a': respond(200), 'https://news.example/b': respond(200) });
    const deps = { fetchImpl: impl, lookupImpl: publicLookup };
    expect(await checker('https://news.example/a', deps)).toBe(true);
    expect(await checker('https://news.example/a#p2', deps)).toBe(true);
    expect(await checker('https://news.example/b', deps)).toBe(true);
    expect(seen).toEqual(['https://news.example/a', 'https://news.example/b']);
    expect(await checker('https://news.example/c', deps)).toBe('unchecked');
  });
});
