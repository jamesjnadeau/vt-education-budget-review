# Search visibility: canonicals, sitemap, descriptions, structured data

Status: draft for owner approval. Branch `site/seo-structured-data`, cut from `origin/main` at 6572d7b.

## Intent

The owner wants the site to "show up in people's search results" (their words). The first
idea was Schema.org markup. Measurement showed markup is the smaller lever: the pages that
matter most are the generated town, district and union pages, and almost none of them has
the basic things a search engine reads (a description, a canonical address, a sitemap entry).
This design fixes those first and adds a small amount of Schema.org JSON-LD on top.

## Facts that shaped this (measured on a production-style build of `origin/main`, `SITE_URL=https://www.vermont-school-budgets.org`)

- 3,833 pages built. 384 are redirect stubs (`/my/<kind>/<slug>/` with no year, and `/contact/`);
  they already carry `noindex` and a canonical to their target (`YearRedirect.astro`).
- 3,449 pages are indexable. 3,413 of those have **no meta description**. Every title is unique.
- `/my/<year>/<kind>/<slug>/` exists for 8 fiscal years (FY2020-FY2027): 382 pages per year,
  3,056 in all. `DEFAULT_YEAR` is 2026 (`site/src/lib/years.ts`). The 7 other years add 2,674 pages
  whose content is the same layout with different year figures.
- No sitemap, no canonical on normal pages, no Open Graph tags. `netlify.toml` already says
  `SITE_URL` feeds "the sitemap" but nothing builds one.
- Only `/faq/` has JSON-LD (a hand-built `FAQPage`, `src/lib/faq.ts`, injected via the `head` slot).
- `site/public/robots.txt` exists (added in 6572d7b): it blocks AI crawlers and agents and allows
  everyone else. It has no `Sitemap:` line.
- `astro.config.mjs` falls back to `https://example.invalid` when `SITE_URL` is unset (previews, local).
- `Base.astro` is the one layout; it already has a `head` slot, `title`, `description`, `feedHref`.

## Goals

1. Every indexable page has a useful, plain-language meta description.
2. Every page has one canonical address; year pages other than the default year point to the default-year page.
3. A sitemap lists the pages we want found (expected: 773 URLs today) and `robots.txt` points to it.
4. Share previews (Open Graph / Twitter card) show the right title and description.
5. Small, correct Schema.org JSON-LD where it applies: `WebSite`, `Organization`, `BreadcrumbList`, and the existing `FAQPage`.
6. Nothing a visitor sees changes, except what is in `<head>`.

## Non-goals

- Page-type markup (`Dataset`, `Place`, `Article`). Considered and deferred: little rich-result payoff. Dataset markup is a later add-on if the owner wants Google Dataset Search.
- Visibility in AI tools. The owner's `robots.txt` blocks them on purpose. Do not touch that block.
- Backlinks, content strategy, speed work, rank tracking.
- A share image (`og:image`): no image asset exists; see open questions.

## Anti-goals (failure even if it "works")

- A description or markup that states a number the page doesn't show, or a blank rendered as a value. The site's rule is "never invent a number"; a blank figure must not appear in a description.
- Descriptions above 5th-grade level (AGENT.md applies to meta descriptions).
- Deploy previews or local builds telling search engines their `example.invalid` URLs are canonical, or being indexed.
- Any change to the AI-crawler block in `robots.txt`.
- Marking up FAQ answers or anything else in a way that diverges from the visible page (Google penalises that).

## Approaches considered

1. **Basics plus an indexing plan, with small JSON-LD. (Chosen by owner.)** Canonicals, sitemap, descriptions, OG tags, indexing rules, a few JSON-LD blocks.
2. Option 1 plus `Dataset`/`Place`/`Article` per page type. More work, little visible gain. Deferred.
3. JSON-LD only. Quickest; leaves the 3,413 description gaps and no sitemap. Rejected.

Owner decision on years: **one canonical page per town/district/union/grouping, for the default year (FY2026).**
Other years stay reachable through the year switcher but are not in the sitemap and canonical to FY2026.
Known trade-off: someone searching "Addison school tax rate 2024" lands on the FY2026 page. Because Google treats
canonical as a hint, and these pages differ in their figures, Google may still index some other years. To reverse
the choice later, change one rule (see Design, indexing rules).

## Design

All in `site/`. Pure helpers in `src/lib/seo.ts` (testable with vitest, like `faq.ts`); `Base.astro` wires them in.

**Base.astro** gains optional props: `canonical?: string` (path), `noindex?: boolean`, `ogType?: 'website' | 'article'`,
`breadcrumbs?: {name: string; href: string}[]`. It emits:
- `<link rel="canonical">` = `Astro.site` + path (default: the page's own path). Only when `SITE_URL` is a real host (not `example.invalid`).
- `<meta name="robots" content="noindex">` when `noindex` is set, **and on every page when `SITE_URL` is unset** (previews and local builds).
- `og:title`, `og:description`, `og:url`, `og:type`, `og:site_name`, `twitter:card=summary`.
- JSON-LD: `BreadcrumbList` when `breadcrumbs` is passed.
`YearRedirect.astro` moves from its own `head` slot tags to these props, so a page never gets two canonicals.

**Home page** adds `WebSite` (name, url; no `SearchAction`, the site has no search) and `Organization`
(name "Vermont School Budgets", url, `sameAs` the GitHub repository when `CONFIG.repositoryUrl` is set). No logo, no legal name, no address: none is on record.

**Descriptions.** `describe(kind, figures)` in `seo.ts`, used by the pages that have none today:
`/my/<year>/{town,district,union,grouping}`, `/town/<slug>`, `/su/<slug>`, `/groupings/<n>`, `/groupings/` and the other index pages.
Shape (examples, not final copy): "Addison's school tax rate, student counts and population, with a source for each number. Fiscal year 2026." A figure is included
only when its `Figure.kind === 'value'`; a blank leaves the clause out. Target 130-155 characters. Copy follows AGENT.md.

**Indexing rules** (one function, `indexingFor(pathname)`, one place to change):
- `/my/<year>/...` where year is not `DEFAULT_YEAR`: indexable, canonical to the same path with `DEFAULT_YEAR`; excluded from the sitemap.
- Redirect stubs: unchanged (`noindex`, canonical to target); excluded from the sitemap.
- `/contribute/thanks/`, `/who-made-this/thanks/`: `noindex`; excluded from the sitemap.
- Everything else: self-canonical, in the sitemap. (`/town/<slug>/` and `/my/2026/town/<slug>/` are different pages with different content; each is self-canonical. My call.)

**Sitemap.** `@astrojs/sitemap` with a `filter` built from `indexingFor`. Fallback if it does not support Astro 7: a hand-written
`sitemap.xml` endpoint (the site already has `rss.xml.ts`). `site/public/robots.txt` becomes an endpoint (or gets a `Sitemap:` line) so the sitemap URL
follows `SITE_URL`; its existing rules must come out byte-for-byte unchanged. My call.

**FAQPage** stays as it is; it only moves to the shared JSON-LD helper if that is a one-line change.

## Constraints

- Static output, `trailingSlash: 'always'`, no runtime server.
- `AGENT.md` reading-level rule for any visitor-facing text, including descriptions.
- Build time was about 56 s; the sitemap and descriptions must not add more than a few seconds.
- Checks to run: root `npm run typecheck`, `npx vitest run`, `cd site && npm run build && npm run check`.

## Verification (what "done" means)

- After a production-style build (`SITE_URL=https://www.vermont-school-budgets.org`): script over `dist/` shows 0 indexable pages without a description, 0 pages with two canonicals, sitemap URL count equals the indexable-and-canonical set (773 today, recomputed by script), no redirect, `noindex` or non-default-year URL in the sitemap.
- Same build without `SITE_URL`: every page has `noindex`, none has a canonical on `example.invalid`.
- `dist/robots.txt` still disallows every crawler it did before and now has one `Sitemap:` line.
- JSON-LD parses, and passes Google's Rich Results Test and validator.schema.org for the home page and `/faq/` (run by the owner or by hand against a preview; the sandbox cannot call them).
- Unit tests for `indexingFor`, `describe` (blank figures leave no clause; length bounds), and the JSON-LD builders.

## After deploy (owner's side; needs their Google/Bing login)

Verify the domain in Google Search Console and Bing Webmaster Tools, submit `/sitemap.xml`, and use URL Inspection on one town page,
one year-variant page (expect "Duplicate, Google chose different canonical" or "Alternate page with proper canonical") and `/faq/`.
Indexing takes days to weeks; nothing in this change guarantees ranking.

## Left to the builder

Exact description wording per page kind; breadcrumb names; helper file layout; whether the sitemap is the integration or an endpoint; test fixtures.

## Open questions

1. Is there a logo or share image the owner wants on shared links (`og:image`)? Default: none for now.
