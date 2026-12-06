import { describe, expect, it } from 'vitest';

import { discover, extractLinks, getPage, isInteresting, type Page } from './discover.ts';

const html = (...anchors: string[]) => `<html><body><nav>${anchors.join('')}</nav><p>text</p></body></html>`;
const a = (href: string, text: string) => `<a class="x" href="${href}">${text}</a>`;

describe('extractLinks', () => {
  it('resolves relative links against the page, strips tags and entities from the text, and drops non-web links', () => {
    const links = extractLinks(
      html(a('/apps/pages/x?id=1&amp;b=2', ' Merger <b>Study</b>\n Group &amp; Act 170 '), a('mailto:a@b.org', 'mail'), a('javascript:void(0)', 'js'), a('#top', 'top'), a('tel:555', 'tel'), a('https://other.example/p', 'Other')),
      'https://www.svsu.org/home/',
    );
    expect(links).toEqual([
      { url: 'https://www.svsu.org/apps/pages/x?id=1&b=2', text: 'Merger Study Group & Act 170' },
      { url: 'https://other.example/p', text: 'Other' },
    ]);
  });
  it('lists a link once, with the first text that has words', () => {
    const links = extractLinks(html(a('/p', ''), a('/p', 'Agenda'), a('/p#frag', 'Again')), 'https://x.example/');
    expect(links).toEqual([{ url: 'https://x.example/p', text: 'Agenda' }]);
  });
  it('copes with single quotes, unquoted hrefs and upper-case tags', () => {
    const links = extractLinks(`<A HREF='/one'>One</A> <a href=/two>Two</a>`, 'https://x.example/');
    expect(links.map((l) => l.url)).toEqual(['https://x.example/one', 'https://x.example/two']);
  });
});

describe('isInteresting', () => {
  it.each([
    ['Merger Study Group - Act 170', '/apps/pages/a'],
    ['Education Transformation', '/x'],
    ['Minutes_11/19/26', '/files/a.pdf'],
    ['Agendas', '/x'],
    ['Click here', '/o/oesu/page/act-170-merger-committee'],
    ['Study Committee', '/x'],
    ['Merger Study Group', '/x'],
    ['Group 4', '/y'],
  ])('%s is', (text, path) => expect(isInteresting({ url: `https://x.example${path}`, text })).toBe(true));
  it.each([
    ['Lunch menu', '/menu'],
    ['Staff directory', '/staff'],
    ['Calendar', '/calendar'],
    ['SVSU Policy Drafting Committee Meeting', '/apps/events/2026/12/7/1'],
    ['Facilities Ad Hoc Committee', '/apps/pages/x'],
    ['Study hall schedule', '/study-hall'],
  ])('%s is not', (text, path) => expect(isInteresting({ url: `https://x.example${path}`, text })).toBe(false));
});

describe('discover', () => {
  const site: Record<string, Page> = {
    'https://www.svsu.org/': { status: 200, url: 'https://www.svsu.org/', text: html(a('/et', 'Education Transformation'), a('/lunch', 'Lunch'), a('https://www.facebook.com/svsu', 'Facebook')) },
    'https://www.svsu.org/et': { status: 200, url: 'https://www.svsu.org/et', text: html(a('/merger', 'Merger Study Group - Act 170'), a('https://www.brsu.org/o/cesa', 'Southwest CESA website')) },
    'https://www.svsu.org/merger': { status: 200, url: 'https://www.svsu.org/merger', text: html(a('https://4.files.edl.io/x/min.pdf', 'Minutes_11/19/26'), a('https://4.files.edl.io/x/ag.pdf', 'Agenda_11/19/26')) },
  };
  const get = async (url: string): Promise<Page> => site[url] ?? { status: 404, url, text: '' };

  it('follows interesting links on the same site to the depth asked, and lists documents it does not open', async () => {
    const r = await discover('https://www.svsu.org/', { depth: 3, get });
    expect(r.links.map((l) => [l.depth, l.text])).toEqual([
      [1, 'Education Transformation'],
      [2, 'Merger Study Group - Act 170'],
      [2, 'Southwest CESA website'],
      [3, 'Minutes_11/19/26'],
      [3, 'Agenda_11/19/26'],
    ]);
    expect(r.links.find((l) => l.text.startsWith('Minutes'))).toMatchObject({ document: true, from: 'https://www.svsu.org/merger' });
    expect(r.fetched).toEqual(['https://www.svsu.org/', 'https://www.svsu.org/et', 'https://www.svsu.org/merger']);
  });
  it('depth 1 reads only the start page', async () => {
    const r = await discover('https://www.svsu.org/', { depth: 1, get });
    expect(r.links.map((l) => l.text)).toEqual(['Education Transformation']);
    expect(r.fetched).toEqual(['https://www.svsu.org/']);
  });
  it('lists a calendar event but does not open it', async () => {
    const pages: Record<string, Page> = {
      'https://x.example/': { status: 200, url: 'https://x.example/', text: html(a('/apps/events/2026/12/17/9', 'Act 170 Merger Committee meeting'), a('/m', 'Merger Study Group')) },
      'https://x.example/m': { status: 200, url: 'https://x.example/m', text: html() },
    };
    const r = await discover('https://x.example/', { depth: 2, get: async (u) => pages[u] ?? { status: 403, url: u, text: '' } });
    expect(r.links.map((l) => l.text)).toEqual(['Act 170 Merger Committee meeting', 'Merger Study Group']);
    expect(r.fetched).toEqual(['https://x.example/', 'https://x.example/m']);
  });
  it('never follows a link to another site, but still lists it', async () => {
    const r = await discover('https://www.svsu.org/', { depth: 3, get });
    expect(r.fetched.some((u) => u.includes('brsu.org'))).toBe(false);
  });
  it('stops at the page budget', async () => {
    const r = await discover('https://www.svsu.org/', { depth: 3, maxPages: 2, get });
    expect(r.fetched).toHaveLength(2);
  });
  it('says so when a page is blocked, answers with an error, or is a challenge stub', async () => {
    const blocked = await discover('https://b.example/', { get: async (url) => ({ status: 403, url, text: '' }) });
    expect(blocked.problems[0]).toMatch(/403.*web_extract/s);
    const stub = await discover('https://c.example/', { get: async (url) => ({ status: 200, url, text: '<html>Client Challenge JavaScript is disabled in your browser.</html>' }) });
    expect(stub.problems[0]).toMatch(/challenge|JavaScript/i);
    const gone = await discover('https://d.example/', { get: async (url) => ({ status: 404, url, text: '' }) });
    expect(gone.problems[0]).toMatch(/404/);
  });
  it('does not loop on a page that links to itself', async () => {
    const loop = async (url: string): Promise<Page> => ({ status: 200, url, text: html(a('/', 'Merger home'), a('/again', 'Agenda')) });
    const r = await discover('https://x.example/', { depth: 3, get: loop });
    expect(new Set(r.fetched).size).toBe(r.fetched.length);
  });
});

describe('getPage: only public web addresses, redirects checked at every hop', () => {
  const publicLookup = (async () => [{ address: '104.20.26.136', family: 4 }]) as never;
  const reply = (status: number, body = '', headers: Record<string, string> = {}) => new Response(body, { status, headers });

  it('returns the text of a page', async () => {
    const p = await getPage('https://x.example/', { fetchImpl: (async () => reply(200, '<a href="/a">Agenda</a>', { 'content-type': 'text/html' })) as typeof fetch, lookupImpl: publicLookup });
    expect(p).toMatchObject({ status: 200, url: 'https://x.example/' });
    expect(p.text).toContain('Agenda');
  });
  it.each([
    ['localhost', 'http://localhost:8080/'],
    ['a link-local address', 'http://169.254.169.254/latest'],
    ['a private address', 'http://10.1.2.3/'],
    ['a file: address', 'file:///etc/passwd'],
    ['credentials', 'https://u:p@x.example/'],
    ['a vermont.gov page (it has its own fetcher)', 'https://education.vermont.gov/x'],
  ])('refuses %s without a request', async (_name, url) => {
    let calls = 0;
    const p = await getPage(url, { fetchImpl: (async () => (calls += 1, reply(200))) as typeof fetch, lookupImpl: publicLookup });
    expect(p.status).toBe(0);
    expect(calls).toBe(0);
  });
  it('follows a redirect, and refuses one that leads somewhere private', async () => {
    let n = 0;
    const ok = (async () => (n++ === 0 ? reply(301, '', { location: '/moved' }) : reply(200, 'hi', { 'content-type': 'text/html' }))) as typeof fetch;
    expect((await getPage('https://x.example/a', { fetchImpl: ok, lookupImpl: publicLookup })).url).toBe('https://x.example/moved');
    const bad = (async () => reply(302, '', { location: 'http://10.0.0.5/' })) as typeof fetch;
    expect((await getPage('https://x.example/a', { fetchImpl: bad, lookupImpl: publicLookup })).status).toBe(0);
  });
  it('does not read a PDF or an error body', async () => {
    const pdf = await getPage('https://x.example/a.pdf', { fetchImpl: (async () => reply(200, '%PDF', { 'content-type': 'application/pdf' })) as typeof fetch, lookupImpl: publicLookup });
    expect(pdf.text).toBe('');
    expect((await getPage('https://x.example/', { fetchImpl: (async () => reply(403, 'no')) as typeof fetch, lookupImpl: publicLookup })).status).toBe(403);
  });
});
