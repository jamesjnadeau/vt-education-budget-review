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

export type DescribeKind =
  | 'my-town'
  | 'my-district'
  | 'my-union'
  | 'my-grouping'
  | 'town'
  | 'su'
  | 'grouping'
  | 'tracker';

export interface DescribeFacts {
  name: string;
  /** Fiscal year; required for the my-* kinds. */
  year?: number;
  /** The town's rate, already written out for the page (ratePerHundredText); blank leaves it out. */
  rate?: string | null | undefined;
  /** Town pages: the school district and supervisory union names the page shows; blank leaves the clause out. */
  district?: string | null | undefined;
  union?: string | null | undefined;
  /** Supervisory union pages: how many member districts the page lists. */
  members?: number | null | undefined;
}

/**
 * The meta description for a generated page. Each sentence says only what the page
 * shows, and a blank figure drops its clause: it never prints $0, null or undefined.
 * Written for a 5th-grade reader (see AGENT.md).
 */
export function describe(kind: DescribeKind, facts: DescribeFacts): string {
  const { name, year, rate } = facts;
  if (kind.startsWith('my-') && year === undefined) {
    throw new Error(`describe('${kind}') needs a year`);
  }
  switch (kind) {
    case 'my-town':
      return rate
        ? `${name}'s school tax rate for fiscal year ${year} is ${rate}. See student counts, people who live there, and the source for each number.`
        : `See ${name}'s school tax rate, student counts, and people who live there for fiscal year ${year}, with the source for each number.`;
    case 'my-district':
    case 'my-union':
    case 'my-grouping':
      return `${name}: school tax rates, student counts, and people who live in its towns, for fiscal year ${year}. Each number shows its source.`;
    case 'town': {
      const where = [
        facts.district ? `School district: ${facts.district}.` : null,
        facts.union ? `Supervisory union: ${facts.union}.` : null,
      ].filter(Boolean);
      return where.length === 0
        ? `See the state's ID numbers for ${name}.`
        : `${name} is a Vermont town. ${where.join(' ')} See the state's ID numbers for it.`;
    }
    case 'su':
      return facts.members
        ? `${name}: see its member districts, towns, schools, and budget documents, and where each number comes from.`
        : `See what the state's records say about ${name}, including its status and where each number comes from.`;
    case 'grouping':
      return `${name}, a Vermont school district merger study group. See who is in it, its budgets where we have them, and where each number comes from.`;
    case 'tracker':
      return `Where the ${name} merger study stands: who is in the group, how it is doing, when it meets next, and what it has done so far.`;
  }
}

const SITE_NAME = 'Vermont School Budgets';

/** A breadcrumb step: `path` has no base prefix and ends in a slash. */
export interface Crumb {
  name: string;
  path: string;
}

/** JSON for a <script type="application/ld+json"> block. Every "<" is escaped so no value can close the tag. */
export function ldScript(obj: object): string {
  return JSON.stringify(obj).replace(/</g, '\\u003c');
}

export function websiteJsonLd(origin: string): object {
  return { '@context': 'https://schema.org', '@type': 'WebSite', name: SITE_NAME, url: `${origin}/` };
}

export function organizationJsonLd(origin: string, repositoryUrl: string | null): object {
  return {
    '@context': 'https://schema.org',
    '@type': 'Organization',
    name: SITE_NAME,
    url: `${origin}/`,
    ...(repositoryUrl ? { sameAs: [repositoryUrl] } : {}),
  };
}

export function breadcrumbJsonLd(origin: string, crumbs: Crumb[]): object {
  return {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: crumbs.map((c, i) => ({
      '@type': 'ListItem',
      position: i + 1,
      name: c.name,
      item: `${origin}${c.path}`,
    })),
  };
}
