import { describe, expect, it } from 'vitest';
import { mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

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
    const ok = await evidenceOk('https://education.vermont.gov/a.pdf', { fetchImpl: impl, lookupImpl: publicLookup, vermontFetch: async (u) => { calls.push(u); return { finalUrl: u, status: 200 }; } });
    expect(ok).toBe(true);
    expect(calls).toEqual(['https://education.vermont.gov/a.pdf']);
    expect(seen).toEqual([]);
    expect(await evidenceOk('https://education.vermont.gov/b.pdf', { lookupImpl: publicLookup, vermontFetch: async () => { throw new Error('404'); } })).toBe(false);
  });

  it('refuses a vermont.gov page that ended on plain http', async () => {
    expect(await evidenceOk('https://education.vermont.gov/c.pdf', { lookupImpl: publicLookup, vermontFetch: async () => ({ finalUrl: 'http://education.vermont.gov/c.pdf', status: 200 }) })).toBe(false);
  });

  it('reads the vermont.gov answer: refusals are blocked, other non-2xx are dead, a slow server is not checked', async () => {
    const deps = (vermontFetch: NonNullable<EvidenceDeps['vermontFetch']>, timeoutMs?: number): EvidenceDeps => ({ lookupImpl: publicLookup, vermontFetch, ...(timeoutMs ? { timeoutMs } : {}) });
    expect(await evidenceOk('https://education.vermont.gov/d.pdf', deps(async () => { throw new Error('HTTP 403 fetching https://education.vermont.gov/d.pdf. Nothing was saved.'); }))).toBe('blocked');
    expect(await evidenceOk('https://education.vermont.gov/e.pdf', deps(async () => { throw new Error('HTTP 404 fetching x'); }))).toBe(false);
    expect(await evidenceOk('https://education.vermont.gov/f.pdf', deps(async (u) => ({ finalUrl: u, status: 302 })))).toBe(false);
    let aborted = false;
    const hang: NonNullable<EvidenceDeps['vermontFetch']> = (_u, signal) => new Promise(() => signal.addEventListener('abort', () => { aborted = true; }));
    expect(await evidenceOk('https://education.vermont.gov/g.pdf', deps(hang, 50))).toBe('timeout');
    expect(aborted).toBe(true);
  });

  it('counts a slow address lookup inside the vermont.gov deadline', async () => {
    const slowLookup = (() => new Promise(() => {})) as never;
    const r = await evidenceOk('https://education.vermont.gov/h.pdf', { lookupImpl: slowLookup, timeoutMs: 50, vermontFetch: async (u) => ({ finalUrl: u, status: 200 }) });
    expect(r).toBe('timeout');
  });

  it('kills the vermont.gov check process when it runs past the deadline', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'vt-child-'));
    const pidFile = join(dir, 'pid');
    const script = join(dir, 'hang.mjs');
    writeFileSync(script, `import { writeFileSync } from 'node:fs'; writeFileSync(${JSON.stringify(pidFile)}, String(process.pid)); setInterval(() => {}, 1000);\n`);
    const started = Date.now();
    const leftovers = () => readdirSync(tmpdir()).filter((n) => n.startsWith('timeline-evidence-')).length;
    const before = leftovers();
    const r = await evidenceOk('https://education.vermont.gov/i.pdf', { lookupImpl: publicLookup, timeoutMs: 1500, vermontCommand: [process.execPath, script] });
    expect(r).toBe('timeout');
    expect(leftovers()).toBe(before);
    expect(Date.now() - started).toBeLessThan(5000);
    const pid = Number(readFileSync(pidFile, 'utf8'));
    await new Promise((resolve) => setTimeout(resolve, 200));
    expect(() => process.kill(pid, 0)).toThrow();
    rmSync(dir, { recursive: true, force: true });
  });

  it('runs the real check process, which itself refuses an address that is not vermont.gov (no request made)', async () => {
    const child = new URL('./vt-check-child.ts', import.meta.url).pathname;
    const { spawnSync } = await import('node:child_process');
    const dir = mkdtempSync(join(tmpdir(), 'vt-child-'));
    const out = spawnSync(process.execPath, ['--import', 'tsx', child, 'https://example.org/', dir], { encoding: 'utf8', cwd: new URL('../../../', import.meta.url).pathname });
    rmSync(dir, { recursive: true, force: true });
    expect(out.status).toBe(1);
    expect(JSON.parse(out.stdout.trim())).toEqual({ error: 'refused: https://example.org/ is not a vermont.gov address' });
  }, 30_000);

  it('reads the status and final address the vermont.gov check process prints', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'vt-child-'));
    const script = join(dir, 'answer.mjs');
    writeFileSync(script, `console.log(JSON.stringify({ status: 200, finalUrl: process.argv[2] }));\n`);
    expect(await evidenceOk('https://education.vermont.gov/j.pdf', { lookupImpl: publicLookup, vermontCommand: [process.execPath, script] })).toBe(true);
    writeFileSync(script, `console.log(JSON.stringify({ error: 'HTTP 429 fetching x' })); process.exit(1);\n`);
    expect(await evidenceOk('https://education.vermont.gov/k.pdf', { lookupImpl: publicLookup, vermontCommand: [process.execPath, script] })).toBe('blocked');
    rmSync(dir, { recursive: true, force: true });
  });

  it('says "timeout", not dead, when a site other than vermont.gov does not answer in time', async () => {
    const slow = (async () => {
      throw new DOMException('The operation timed out.', 'TimeoutError');
    }) as unknown as typeof fetch;
    expect(await evidenceOk('https://news.example/slow', { fetchImpl: slow, lookupImpl: publicLookup })).toBe('timeout');
    const connect = (async () => {
      throw Object.assign(new TypeError('fetch failed'), { cause: Object.assign(new Error('Connect Timeout Error'), { code: 'UND_ERR_CONNECT_TIMEOUT' }) });
    }) as unknown as typeof fetch;
    expect(await evidenceOk('https://news.example/slow2', { fetchImpl: connect, lookupImpl: publicLookup })).toBe('timeout');
  });

  it('sends a vermont.gov address written with a final dot through the project fetcher, also after a redirect', async () => {
    const calls: string[] = [];
    const vermontFetch = async (u: string) => {
      calls.push(u);
      return { finalUrl: u, status: 200 };
    };
    const { impl, seen } = fetchFrom({ 'https://news.example/r': respond(302, 'https://education.vermont.gov./b.pdf') });
    expect(await evidenceOk('https://education.vermont.gov./a.pdf', { fetchImpl: impl, lookupImpl: publicLookup, vermontFetch })).toBe(true);
    expect(await evidenceOk('https://news.example/r', { fetchImpl: impl, lookupImpl: publicLookup, vermontFetch })).toBe(true);
    expect(calls).toEqual(['https://education.vermont.gov/a.pdf', 'https://education.vermont.gov/b.pdf']);
    expect(seen).toEqual(['https://news.example/r']);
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
