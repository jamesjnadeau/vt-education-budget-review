/**
 * Search-engine helpers: the robots.txt text, the page descriptions and the
 * Schema.org JSON-LD blocks. Pure functions, so vitest can pin them.
 */

/**
 * robots.txt: the crawler rules as written, then (when the site has a real
 * address) a Sitemap line. Previews get the rules alone: no Sitemap line, and no
 * blanket Disallow, because a crawler that cannot fetch a page cannot see its noindex.
 */
export function robotsTxt(rules: string, origin: string | null): string {
  return origin ? `${rules}\nSitemap: ${origin}/sitemap-index.xml\n` : rules;
}
