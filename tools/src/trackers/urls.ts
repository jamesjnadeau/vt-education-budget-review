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

/**
 * False for a host that is not a public internet name: localhost and internal names, IP literals in
 * private, loopback, link-local or other reserved ranges, and any IPv6 literal. A name that resolves
 * to a private address is caught where the address is known (the fetcher), not here.
 */
export function isPublicHostname(host: string): boolean {
  const h = host.toLowerCase().replace(/\.$/, '');
  if (h === '' || h.includes(':') || h.startsWith('[')) return false;
  if (h === 'localhost' || /\.(?:localhost|local|internal|lan|home|corp|intranet|test|invalid)$/.test(h)) return false;
  if (!h.includes('.')) return false;
  return /^\d{1,3}(?:\.\d{1,3}){3}$/.test(h) ? !isPrivateAddress(h) : true;
}

/** True for an address that is not public: IPv4 in a private, loopback, link-local, carrier-grade NAT, multicast or reserved range, or IPv6 outside global unicast. */
export function isPrivateAddress(address: string): boolean {
  const m = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(address);
  // IPv6: only global unicast (2000::/3) counts as public. Loopback, link-local, unique-local, mapped IPv4 and the rest do not.
  if (!m) return address.includes(':') ? !/^[23][0-9a-f]{3}:/i.test(address) : true;
  const [a, b] = [Number(m[1]), Number(m[2])];
  return (
    a === 0 || a === 10 || a === 127 || a >= 224 ||
    (a === 100 && b >= 64 && b <= 127) || (a === 169 && b === 254) ||
    (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) || (a === 192 && b === 0)
  );
}
