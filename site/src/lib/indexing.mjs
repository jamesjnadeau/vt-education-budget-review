/**
 * Which pages search engines should index, and which address is the canonical
 * one for each. A plain .mjs file so astro.config.mjs (sitemap filter) and
 * Base.astro (canonical and noindex tags) read the same rule.
 *
 * Pathnames here have no base prefix and are written with a trailing slash.
 */
import { DEFAULT_YEAR } from './years-default.mjs';

/** What astro.config.mjs uses for `site` when SITE_URL is not set. */
export const PLACEHOLDER_ORIGIN = 'https://example.invalid';

/** SITE_URL with spaces and trailing slashes removed; null when there is nothing. */
export function normalizeSiteUrl(raw) {
  const trimmed = (raw ?? '').trim().replace(/\/+$/, '');
  return trimmed === '' ? null : trimmed;
}

/** The site's origin with no trailing slash, or null when it is missing or the placeholder. */
export function realOrigin(site) {
  if (!site) return null;
  let url;
  try {
    url = new URL(String(site));
  } catch {
    return null;
  }
  return url.hostname === new URL(PLACEHOLDER_ORIGIN).hostname ? null : url.origin;
}

const YEARLESS_STUB = /^\/my\/(town|district|union|grouping)\/([^/]+)\/$/;
const YEAR_PAGE = /^\/my\/(\d{4})\/(.+)$/;
const THANKS = new Set(['/who-made-this/thanks/', '/contribute/thanks/']);
/** The printable report pages: rebuilt in the browser from a link, so there is nothing to index. */
const REPORTS = new Set(['/combiner/report/', '/model/foundation/report/']);

/**
 * @param {string} pathname
 * @param {number} [defaultYear]
 * @returns {{ index: boolean, canonicalPath: string, sitemap: boolean }}
 */
export function indexingFor(pathname, defaultYear = DEFAULT_YEAR) {
  const path = pathname.endsWith('/') ? pathname : `${pathname}/`;

  const stub = YEARLESS_STUB.exec(path);
  if (stub) {
    return { index: false, canonicalPath: `/my/${defaultYear}/${stub[1]}/${stub[2]}/`, sitemap: false };
  }
  if (path === '/contact/') return { index: false, canonicalPath: '/who-made-this/', sitemap: false };
  if (path === '/contact/thanks/') return { index: false, canonicalPath: '/who-made-this/thanks/', sitemap: false };
  if (THANKS.has(path)) return { index: false, canonicalPath: path, sitemap: false };
  if (REPORTS.has(path)) return { index: false, canonicalPath: path, sitemap: false };

  const yearPage = YEAR_PAGE.exec(path);
  if (yearPage && Number(yearPage[1]) !== defaultYear) {
    return { index: true, canonicalPath: `/my/${defaultYear}/${yearPage[2]}`, sitemap: false };
  }
  return { index: true, canonicalPath: path, sitemap: true };
}
