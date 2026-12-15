# Search visibility: canonicals, sitemap, descriptions, structured data

Status: draft for owner approval. Branch `site/seo-structured-data`, cut from `origin/main` at 6572d7b.

## Intent

The owner wants the site to "show up in people's search results" (their words). The first
idea was Schema.org markup. Measurement showed markup is the smaller lever: the pages that
matter most are the generated town, district and union pages, and almost none of them has
the basic things a search engine reads (a description, a canonical address, a sitemap entry).
This design fixes those first and adds a small amount of Schema.org JSON-LD on top.

## Facts that shaped this (measured on a production-style build of `origin/main`, `SITE_URL=https://www.vermont-school-budgets.org`)

- 3,833 pages built. 384 are redirect stubs: 382 from `YearRedirect.astro` (`/my/<kind>/<slug>/` with no year)
  and 2 from `astro.config.mjs` `redirects` (`/contact/`, `/contact/thanks/`). All carry `noindex` and a canonical
  to their target. The `YearRedirect` canonical is a relative path; the config-redirect one is absolute.
- 3,449 pages are indexable (this includes the 2 `thanks` pages, which today have no `noindex`).
  3,413 of those have **no meta description**. Every title is unique.
- `/my/<year>/<kind>/<slug>/` exists for 8 fiscal years (FY2020-FY2027): 382 pages per year,
  3,056 in all. `DEFAULT_YEAR` is 2026 (`site/src/lib/years.ts`). The 7 other years add 2,674 pages
  with the same layout and different year figures.
- No sitemap, no canonical on normal pages, no Open Graph tags. `netlify.toml` already says
  `SITE_URL` feeds "the sitemap" but nothing builds one.
- Only `/faq/` has JSON-LD (a hand-built `FAQPage`, `src/lib/faq.ts`, injected via the `head` slot).
- `site/public/robots.txt` exists (added in 6572d7b): it blocks AI crawlers and agents and allows
  everyone else. It has no `Sitemap:` line.
- `astro.config.mjs` falls back to `https://example.invalid` when `SITE_URL` is unset (previews, local).
- `Base.astro` is the one layout; it already has a `head` slot, `title`, `description`, `feedHref`.
- 36 pages already pass a description (63 to 200 characters).

## Goals

1. Every indexable page has a useful, plain-language meta description.
2. Every page has one canonical address; year pages other than the default year point to the default-year page.
3. A sitemap lists the pages we want found and `robots.txt` points to it. Expected today: 773 URLs
   (3,449 indexable, minus 2,674 non-default-year pages, minus 2 `thanks` pages).
4. Share previews (Open Graph / Twitter card) show the right title and description.
5. Small, correct Schema.org JSON-LD where it applies: `WebSite`, `Organization`, `BreadcrumbList`, and the existing `FAQPage`.
6. Nothing a visitor sees changes, except what is in `<head>`.

## Non-goals

- Page-type markup (`Dataset`, `Place`, `Article`). Considered and deferred: little rich-result payoff. Dataset markup is a later add-on if the owner wants Google Dataset Search.
- Visibility in AI tools. The owner's `robots.txt` blocks them on purpose. Do not touch that block.
- Backlinks, content strategy, speed work, rank tracking.
- A share image (`og:image`): no image asset exists; see open questions.

## Anti-goals (failure even if it "works")

- A description or markup that states a number the page doesn't show, or a blank rendered as a value. The site's rule is "never invent a number".
- Descriptions above 5th-grade level (AGENT.md applies to meta descriptions).
- Deploy previews or local builds telling search engines their `example.invalid` URLs are canonical, or being indexed.
- Any change to the AI-crawler block in `robots.txt`.
- JSON-LD that differs from the visible page.

## Approaches considered

1. **Basics plus an indexing plan, with small JSON-LD. (Chosen by owner.)** Canonicals, sitemap, descriptions, OG tags, indexing rules, a few JSON-LD blocks.
2. Option 1 plus `Dataset`/`Place`/`Article` per page type. More work, little visible gain. Deferred.
3. JSON-LD only. Quickest; leaves the 3,413 description gaps and no sitemap. Rejected.

Owner decision on years: **one canonical page per town/district/union/grouping, for the default year (FY2026).**
Other years stay reachable through the year switcher but are not in the sitemap and canonical to FY2026.
Known trade-off: someone searching "Addison school tax rate 2024" lands on the FY2026 page. Canonical is only a hint to Google,
and these pages differ in their figures, so Google may still index some other years. To reverse the choice later, change one rule
(`indexingFor`, below).

## Design

All in `site/`. Pure helpers in `src/lib/seo.ts` (testable with vitest, like `faq.ts`); `Base.astro` wires them in.

**Base.astro** gains optional props: `canonical?: string` (path), `noindex?: boolean`, `ogType?: 'website' | 'article'`,
`breadcrumbs?: {name: string; href: string}[]`. It emits:
- `<link rel="canonical">` = `Astro.site` + path (default: the page's own path), absolute. Only when `SITE_URL` is a real host (not `example.invalid`).
  The `example.invalid` sentinel lives in one `.mjs` constant that both `astro.config.mjs` and `seo.ts` read. `SITE_URL` is normalised for a trailing slash.
- `<meta name="robots" content="noindex">` when `noindex` is set, **and on every page when `SITE_URL` is unset** (previews and local builds).
- `og:title`, `og:description`, `og:url`, `og:type`, `og:site_name`, `twitter:card=summary`.
- JSON-LD: `BreadcrumbList` when `breadcrumbs` is passed.

`YearRedirect.astro` moves its canonical and `noindex` to these props (so its canonical becomes absolute and a page never gets two);
it keeps `http-equiv=refresh` in the `head` slot. The 2 config-generated `/contact/` stubs never touch Base; the checks exempt them.

**Home page** adds `WebSite` (name, url; no `SearchAction`, the site has no search) and `Organization`
(name "Vermont School Budgets", url, `sameAs` the GitHub repository when `CONFIG.repositoryUrl` is set, otherwise omitted).
No logo, no legal name, no address: none is on record.

**Descriptions.** `describe(kind, facts)` in `seo.ts` takes **pre-formatted, nullable strings** that each page builds with the formatters it already
uses (`rate-format.ts`, `display.ts`), so a number in a description is the number on the page. A null leaves its clause out. Pages that get one:
- `/my/<year>/{town,district,union,grouping}`, every year. The fiscal year is in the text. FY2027 often has blanks and falls back to wording with no figures.
- `/town/<slug>` and `/su/<slug>`: no figures; they state facts the page shows (district, supervisory union, number of towns).
- `/groupings/<n>` and its `tracker` page, and the index/admin pages that have none (`/su/`, `/groupings/`, `/methodology/`, `/admin/*`, `/changelog/`).

Example (not final copy): "Addison's school tax rate, student counts and population, with a source for each number. Fiscal year 2026."
Target 130-155 characters. The 36 pages that already have a description keep theirs (gaps only).
Reading level: fixed templates written by hand and read aloud against AGENT.md; a unit test checks length and that no blank leaks. No readability-score gate.

**Indexing rules** (one function, `indexingFor(pathname)`, one place to change):
- `/my/<year>/...` where year is not `DEFAULT_YEAR`: indexable, canonical to the same path with `DEFAULT_YEAR`; excluded from the sitemap.
- Redirect stubs (`/my/(town|district|union|grouping)/<x>/`, `/contact/`, `/contact/thanks/`): `noindex` and canonical to target, as today; excluded from the sitemap.
- `/contribute/thanks/`, `/who-made-this/thanks/`: **new** `noindex`; excluded from the sitemap.
- Admin/coverage, compare and tracker pages: indexable and in the sitemap (they are linked in public navigation). My call.
- Everything else: self-canonical, in the sitemap. `/town/<slug>/` and `/my/2026/town/<slug>/` are different pages with different content; see open question 1.

**Sitemap.** `@astrojs/sitemap` 3.7.x with a `filter` built from `indexingFor` (the filter receives absolute URLs; strip the origin first).
It declares no peer dependency and reads as compatible with the installed Astro 7 hooks, and it adds a `zod` upgrade to the lockfile.
It has **not been run** here, so the plan starts with a build spike. It writes `sitemap-index.xml` (plus `sitemap-0.xml`), not `sitemap.xml`;
this design, the checks and the owner's Search Console step all use `sitemap-index.xml`. Register the integration only when `SITE_URL` is set.
The hand-written endpoint fallback is weak (an endpoint cannot list generated pages), so if the spike fails we come back to the owner.

**robots.txt** becomes `src/pages/robots.txt.ts`. Today's text moves to a `?raw` file; the output is that text byte-for-byte
(the test is today's sha256), then a `Sitemap:` line when `SITE_URL` is set. `public/robots.txt` is deleted so the two do not collide.
In previews, serve the same rules with no `Sitemap:` line and **no** `Disallow: /` (a crawler that cannot fetch a page cannot see its `noindex`).
Update the stale "fine for previews" comment in `netlify.toml`.

**Breadcrumbs / OG type.** Breadcrumbs only on pages with a parent index: `/su/*`, `/groupings/*` and sub-pages,
`/explanations/<slug>`, `/my/<year>/*`. (`/town/*` has no `/town/` index page, so no breadcrumb. Corrected while planning.) `og:type=article` only for `explanations/[slug]`; all else `website`.

**FAQPage** stays as it is; it only moves to the shared JSON-LD helper if that is a one-line change.

## Constraints

- Static output, `trailingSlash: 'always'`, no runtime server.
- `AGENT.md` reading-level rule for any visitor-facing text, including descriptions.
- Build time was about 56 s; the sitemap and descriptions should not add more than a few seconds.
- Checks to run: root `npm run typecheck`, `npx vitest run`, `cd site && npm run build && npm run check`.

## Verification (what "done" means)

- After a production-style build (`SITE_URL=https://www.vermont-school-budgets.org`), `site/scripts/check-seo.mjs` over `dist/` shows:
  0 indexable pages without a description; 0 pages with two canonicals; `sitemap-index.xml` URL count equals the indexable-and-canonical set
  (773 today, recomputed by script); no redirect, `noindex` or non-default-year URL in the sitemap.
- Same build without `SITE_URL`: every page has `noindex`, none has a canonical on `example.invalid` (the 2 `/contact/` stubs are exempt).
- `dist/robots.txt` starts with today's exact bytes and now has one `Sitemap:` line.
- JSON-LD parses, and passes Google's Rich Results Test and validator.schema.org for the home page and `/faq/` (the sandbox cannot call them: the owner runs them against a preview).
- Unit tests in `site/src/lib/seo.test.ts` for `indexingFor`, `describe` (blank figures leave no clause; length bounds), and the JSON-LD builders.
  A test fails if a built route is in the sitemap but not allowed by `indexingFor`. Root typecheck skips `.astro` files, so the build and `astro check` are the only cover for the Base wiring.

## After deploy (owner's side; needs their Google/Bing login)

Verify the domain in Google Search Console and Bing Webmaster Tools, submit `/sitemap-index.xml`, and use URL Inspection on one town page,
one year-variant page (expect "Alternate page with proper canonical" or "Duplicate, Google chose different canonical") and `/faq/`.
Indexing takes days to weeks; nothing in this change guarantees ranking.

## Left to the builder

Exact description wording per page kind; breadcrumb names; helper file layout; test fixtures.

## Owner decisions on the open questions (2026-12-15, "defaults")

1. `/town/<slug>/` (facts: district, supervisory union) and `/my/2026/town/<slug>/` (the tax-rate page) are different pages for the same town;
   same for `/su/` vs `/my/.../union/` and `/groupings/<n>/` vs `/my/.../grouping/<n>/`. **Decided: keep both indexable and in the sitemap**,
   each with its own title and description.
2. Share image (`og:image`): **Decided: none for now**; `twitter:card=summary`.
