/** URL handling for the weekly tracker job. */

/**
 * A comparison key: lowercase host, no fragment, no trailing slash on the path. Query strings are
 * kept. Text that is not a URL is returned trimmed.
 */
export function normalizeUrl(url: string): string {
  const text = url.trim();
  let u: URL;
  try {
    u = new URL(text);
  } catch {
    return text;
  }
  const path = u.pathname === '/' ? '' : u.pathname.replace(/\/$/, '');
  return `${u.protocol}//${u.host}${path}${u.search}`;
}

// `](target)`, one level of balanced parentheses allowed in the target, optional <angle brackets>.
const LINK_TARGET = /\]\(\s*<?(https?:\/\/(?:[^\s()<>]|\([^\s()]*\))+)/g;
const AUTOLINK = /<(https?:\/\/[^\s>]+)>/g;

function httpUrls(text: string): Set<string> {
  const found = new Set<string>();
  for (const m of text.matchAll(LINK_TARGET)) found.add(normalizeUrl(m[1] as string));
  for (const m of text.matchAll(AUTOLINK)) found.add(normalizeUrl(m[1] as string));
  return found;
}

/** The http(s) links in `after` that are not in `before`, normalized and unique. */
export function urlsAddedBy(before: string, after: string): string[] {
  const had = httpUrls(before);
  return [...httpUrls(after)].filter((u) => !had.has(u));
}
