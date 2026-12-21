/**
 * The links on an HTML page, as absolute addresses with their text.
 *
 * `npm run vt:fetch -- <url> --links` writes these beside the page's saved text, because the text drops
 * every link target, and the Vermont Education Dashboard's files are reached only through links on its
 * pages (docs/superpowers/specs/2026-12-08-group-comparison-page-design.md). Listing a link fetches nothing:
 * the caller decides what to fetch, and `vt:fetch` still refuses any address that is not on vermont.gov.
 */

export interface PageLink {
  readonly href: string;
  readonly text: string;
}

const ANCHOR = /<a\b([^>]*)>([\s\S]*?)<\/a\s*>/gi;
const HREF = /\bhref\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/i;

function plain(html: string): string {
  return html
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/\s+/g, ' ')
    .trim();
}

/** Absolute links on the page, in page order, one per address (the first text wins, a #fragment is dropped). */
export function extractLinks(html: string, baseUrl: string): PageLink[] {
  const seen = new Set<string>();
  const out: PageLink[] = [];
  for (const match of html.matchAll(ANCHOR)) {
    const raw = HREF.exec(match[1] ?? '');
    const target = raw?.[1] ?? raw?.[2] ?? raw?.[3];
    if (target === undefined || target.trim() === '') continue;
    let url: URL;
    try {
      url = new URL(target.trim().replace(/&amp;/g, '&'), baseUrl);
    } catch {
      continue;
    }
    if (url.protocol !== 'https:' && url.protocol !== 'http:') continue;
    url.hash = '';
    const href = url.toString();
    if (href === new URL(baseUrl).toString().replace(/#.*$/, '') && target.trim().startsWith('#')) continue;
    if (seen.has(href)) continue;
    seen.add(href);
    out.push({ href, text: plain(match[2] ?? '') });
  }
  return out;
}
