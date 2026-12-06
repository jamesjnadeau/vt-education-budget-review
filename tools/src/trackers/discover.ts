/**
 * Finds the pages on a district's site that are about Act 170, merger study groups, agendas and minutes.
 *
 * Why this exists: `web_extract` returns a page's text and drops its navigation menus, and the pages a
 * merger study group posts to are usually two clicks down a menu ("Education Transformation", then
 * "Merger Study Group - Act 170"). A subagent that only reads the home page never sees them. This reads
 * the raw HTML, so menu links are visible, and follows the ones that look relevant.
 */
import { lookup } from 'node:dns/promises';

import { isVermontGovUrl } from '../fetch/vermont.ts';
import { resolvesPublic } from './fetch-ok.ts';

export interface Page {
  /** 0 when the page could not be fetched at all (`text` then says why). */
  status: number;
  url: string;
  text: string;
}

export interface Link {
  url: string;
  text: string;
}

export interface FoundLink extends Link {
  depth: number;
  from: string;
  /** A file (PDF, Google Drive, ...): listed, never opened here. */
  document: boolean;
}

export interface Discovery {
  links: FoundLink[];
  fetched: string[];
  problems: string[];
}

const ENTITIES: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' };

function decode(text: string): string {
  return text.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (whole, name: string) => {
    if (name.startsWith('#x') || name.startsWith('#X')) return String.fromCodePoint(parseInt(name.slice(2), 16));
    if (name.startsWith('#')) return String.fromCodePoint(Number(name.slice(1)));
    return ENTITIES[name.toLowerCase()] ?? whole;
  });
}

const ANCHOR = /<a\b[^>]*?\bhref\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))[^>]*>([\s\S]*?)<\/a\s*>/gi;

/** Every web link on the page, once each, with its visible text. */
export function extractLinks(html: string, base: string): Link[] {
  const byUrl = new Map<string, string>();
  for (const m of html.matchAll(ANCHOR)) {
    const raw = decode((m[1] ?? m[2] ?? m[3] ?? '').trim());
    if (raw === '' || raw.startsWith('#') || /^(?:mailto|tel|javascript|data):/i.test(raw)) continue;
    let url: URL;
    try {
      url = new URL(raw, base);
    } catch {
      continue;
    }
    if (url.protocol !== 'http:' && url.protocol !== 'https:') continue;
    url.hash = '';
    const text = decode((m[4] ?? '').replace(/<[^>]*>/g, ' ')).replace(/\s+/g, ' ').trim();
    const had = byUrl.get(url.href);
    if (had === undefined || (had === '' && text !== '')) byUrl.set(url.href, text);
  }
  return [...byUrl].map(([url, text]) => ({ url, text }));
}

const INTEREST = /merger|act[\s_-]?170|group[\s_-]?(?:\d|one|two|three|four|five|six|seven|eight|nine|ten)|study[\s_-]?(?:group|committee)|transformation|agenda|minutes|warning|recording|cesa/i;

/** Whether the link's text or address suggests merger study information. */
export function isInteresting(link: Link): boolean {
  let path = link.url;
  try {
    const u = new URL(link.url);
    path = decodeURIComponent(u.pathname + u.search);
  } catch {
    // keep the raw text
  }
  return INTEREST.test(link.text) || INTEREST.test(path);
}

const DOCUMENT = /\.(?:pdf|docx?|xlsx?|pptx?|zip|csv)(?:$|\?)|\/\/(?:\d+\.)?files\.edl\.io\/|\/\/drive\.google\.com\/(?:file|drive)|\/\/docs\.google\.com\//i;
const isDocument = (url: string): boolean => DOCUMENT.test(url);

/** Calendar entries are listed but never opened: they hold a time and place, and many sites refuse them. */
const isEvent = (url: string): boolean => /\/(?:events?|calendar)(?:\/|\?|$)/i.test(new URL(url).pathname);

const sameSite = (a: string, b: string): boolean => new URL(a).hostname.replace(/^www\./, '') === new URL(b).hostname.replace(/^www\./, '');

const CHALLENGE = /client challenge|javascript is disabled|just a moment|attention required|enable javascript and cookies/i;

/**
 * Starting at `startUrl`, lists the interesting links on it and, down to `depth` levels, on the
 * interesting same-site pages it links to. At most `maxPages` pages are fetched.
 */
export async function discover(
  startUrl: string,
  opts: { depth?: number; maxPages?: number; get?: (url: string) => Promise<Page> } = {},
): Promise<Discovery> {
  const depth = Math.min(Math.max(opts.depth ?? 2, 1), 3);
  const maxPages = opts.maxPages ?? 12;
  const get = opts.get ?? getPage;
  const result: Discovery = { links: [], fetched: [], problems: [] };
  const seenLinks = new Set<string>();
  const seenPages = new Set<string>();
  let level: string[] = [startUrl];

  for (let d = 1; d <= depth && level.length > 0; d += 1) {
    const next: string[] = [];
    for (const pageUrl of level) {
      if (seenPages.has(pageUrl) || result.fetched.length >= maxPages) continue;
      seenPages.add(pageUrl);
      result.fetched.push(pageUrl);
      const page = await get(pageUrl);
      const problem = problemWith(page);
      if (problem) {
        result.problems.push(problem);
        continue;
      }
      for (const link of extractLinks(page.text, page.url)) {
        if (!isInteresting(link) || seenLinks.has(link.url)) continue;
        seenLinks.add(link.url);
        const document = isDocument(link.url);
        result.links.push({ ...link, depth: d, from: pageUrl, document });
        if (!document && !isEvent(link.url) && sameSite(link.url, startUrl) && !seenPages.has(link.url)) next.push(link.url);
      }
    }
    level = next;
  }
  return result;
}

function problemWith(page: Page): string | null {
  if (page.status === 0) return `${page.url}: ${page.text}`;
  if ([401, 403, 429].includes(page.status)) {
    return `${page.url}: the site refused an automated request (${page.status}). Read this page with web_extract instead, and look for the links there.`;
  }
  if (page.status < 200 || page.status >= 300) return `${page.url}: HTTP ${page.status}.`;
  if (CHALLENGE.test(page.text.slice(0, 5000)) && page.text.length < 6000) {
    return `${page.url}: the site answered with a JavaScript challenge, not the page. Read it with web_extract.`;
  }
  return null;
}

const MAX_BYTES = 2_000_000;
const MAX_HOPS = 5;

/** A GET that follows redirects by hand, refusing anything that is not a public web address. */
export async function getPage(url: string, deps: { fetchImpl?: typeof fetch; lookupImpl?: typeof lookup } = {}): Promise<Page> {
  const fetchImpl = deps.fetchImpl ?? fetch;
  const lookupImpl = deps.lookupImpl ?? lookup;
  let current = url;
  try {
    for (let hop = 0; hop <= MAX_HOPS; hop += 1) {
      const u = new URL(current);
      if (u.protocol !== 'http:' && u.protocol !== 'https:') return { status: 0, url: current, text: 'not an http(s) address.' };
      if (u.username || u.password) return { status: 0, url: current, text: 'addresses with a user name or password are refused.' };
      if (isVermontGovUrl(current)) return { status: 0, url: current, text: 'this is a vermont.gov page. Use `npm run vt:fetch -- <url> --out <dir>` for it.' };
      if (!(await resolvesPublic(u.hostname, lookupImpl))) return { status: 0, url: current, text: 'not a public web address.' };
      const res = await fetchImpl(current, {
        method: 'GET', redirect: 'manual', signal: AbortSignal.timeout(25_000),
        headers: {
          'user-agent': 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36',
          accept: 'text/html,application/xhtml+xml',
        },
      });
      if (res.status >= 300 && res.status < 400) {
        await res.body?.cancel();
        const location = res.headers.get('location');
        if (!location) return { status: res.status, url: current, text: '' };
        current = new URL(location, current).href;
        continue;
      }
      const type = res.headers.get('content-type') ?? '';
      if (res.status < 200 || res.status >= 300 || (type !== '' && !/html|xml|text/i.test(type))) {
        await res.body?.cancel();
        return { status: res.status, url: current, text: '' };
      }
      const buffer = Buffer.from(await res.arrayBuffer());
      return { status: res.status, url: current, text: buffer.subarray(0, MAX_BYTES).toString('utf8') };
    }
    return { status: 0, url: current, text: 'too many redirects.' };
  } catch (error) {
    return { status: 0, url: current, text: `could not be fetched (${(error as Error).message}).` };
  }
}
