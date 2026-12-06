import { createServer, type Server } from 'node:http';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { fetchOk } from './fetch-ok.ts';

let server: Server;
let port: number;
let hits = 0;
beforeAll(async () => {
  server = createServer((_req, res) => {
    hits += 1;
    res.writeHead(200).end('ok');
  });
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
  port = (server.address() as { port: number }).port;
});
afterAll(() => void server.close());

describe('fetchOk refuses what it must not touch', () => {
  it.each([
    ['localhost', () => `http://localhost:${port}/`],
    ['a loopback address', () => `http://127.0.0.1:${port}/`],
    ['the cloud metadata address', () => 'http://169.254.169.254/latest/meta-data/'],
    ['a private address', () => 'http://10.0.0.5/'],
    ['a file: address', () => 'file:///etc/passwd'],
    ['credentials', () => 'https://user:pass@example.org/'],
    ['something that is not an address', () => 'not a url'],
  ])('%s', async (_name, url) => {
    const before = hits;
    expect(await fetchOk(url())).toBe(false);
    expect(hits).toBe(before);
  });
});

describe('fetchOk: a site that blocks automated requests is "blocked", not "dead"', () => {
  const publicLookup = (async () => [{ address: '104.20.26.136', family: 4 }]) as never;
  const answering = (status: number, location?: string) =>
    (async () => new Response(null, { status, headers: location ? { location } : {} })) as typeof fetch;
  const check = (fetchImpl: typeof fetch) => fetchOk('https://district.example/page', { fetchImpl, lookupImpl: publicLookup });

  it('2xx is true', async () => expect(await check(answering(200))).toBe(true));
  it.each([404, 410, 500, 502])('%i is false', async (status) => expect(await check(answering(status))).toBe(false));
  it.each([401, 403, 429])('%i is "blocked"', async (status) => expect(await check(answering(status))).toBe('blocked'));
  it('follows a redirect, and reports what the last page said', async () => {
    let n = 0;
    const impl = (async () => (n++ === 0 ? new Response(null, { status: 301, headers: { location: '/moved' } }) : new Response(null, { status: 403 }))) as typeof fetch;
    expect(await check(impl)).toBe('blocked');
  });
  it('a redirect to a private address is refused, even from a blocked-looking site', async () => {
    let calls = 0;
    const impl = (async () => {
      calls += 1;
      return new Response(null, { status: 302, headers: { location: 'http://169.254.169.254/latest' } });
    }) as typeof fetch;
    expect(await check(impl)).toBe(false);
    expect(calls).toBe(1);
  });
});
