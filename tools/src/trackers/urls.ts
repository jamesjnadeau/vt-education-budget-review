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

// Every http(s) address in the text, wherever it is: in a link target, an autolink or plain text (the
// site's markdown turns all three into links). One level of balanced parentheses is allowed.
const ANY_HTTP_URL = /https?:\/\/(?:[^\s<>()\]]|\([^\s()]*\))+/gi;

function httpUrls(text: string): Set<string> {
  const found = new Set<string>();
  for (const m of text.matchAll(ANY_HTTP_URL)) found.add(normalizeUrl(m[0].replace(/[.,;:!?'"]+$/, '')));
  return found;
}

/** The http(s) links in `after` that are not in `before`, normalized and unique. */
export function urlsAddedBy(before: string, after: string): string[] {
  const had = httpUrls(before);
  return [...httpUrls(after)].filter((u) => !had.has(u));
}
