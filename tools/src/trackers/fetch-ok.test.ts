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
