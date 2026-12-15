# Search visibility Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Give every indexable page a description and one canonical address, publish a sitemap of the 773 pages we want found, add share tags and a few Schema.org JSON-LD blocks.

**Architecture:** Pure logic lives in `site/src/lib/indexing.mjs` (shared with `astro.config.mjs`, which cannot import `.ts`; same pattern as `glossary-id.mjs`) and `site/src/lib/seo.ts`. `Base.astro` derives canonical/`noindex` from `indexingFor(pathname)` and emits OG tags and breadcrumbs. `@astrojs/sitemap` is registered only when `SITE_URL` is set, filtered by `indexingFor`. `robots.txt` becomes an endpoint.

**Tech Stack:** Astro 7.1.x static, TypeScript, vitest, `@astrojs/sitemap` 3.7.8.

**Spec:** `docs/superpowers/specs/2026-12-15-seo-search-visibility-design.md` (read it first; it holds the reasons).

## Global Constraints

- Work in worktree `/workspace/scratch/wt-seo`, branch `site/seo-structured-data`. Commit after each task. Never push.
- Static output, `trailingSlash: 'always'`, no runtime server.
- `AGENT.md` reading-level rule (5th grade) applies to every description. Do not edit the AI-crawler block in `robots.txt`.
- A description may only state what the page shows. A blank figure leaves its clause out; never `$0`, `null`, `undefined`.
- Production-style build: `cd site && SITE_URL=https://www.vermont-school-budgets.org npm run build`. Preview-style build: same without `SITE_URL`. Run `npm run build:data` once from the repo root first if `site/src/generated` is stale.
- Checks before "done": root `npm run typecheck`, `npx vitest run`, `cd site && npm run build && npm run check`.
- `DEFAULT_YEAR` is 2026. Titles use `|`, not an em dash.

## Review Focus

1. `SITE_URL` with trailing slash or spaces must not yield `https://host//my/...` (Task 2 test).
2. A pathname without trailing slash (`/my/2024/town/addison`) must still map to the right canonical (Task 2 test).
3. A name containing `</script>` or a quote must not break JSON-LD (Task 6 test).
4. A blank FY2027 rate must not put `$`, `null` or `undefined` in a description (Task 5 test).
5. A year page whose default-year twin does not exist would canonical to a missing page (Task 7 check).

## File Structure

- Create `site/src/lib/years-default.mjs` (+ `.d.mts`): the one `DEFAULT_YEAR`, readable from the config.
- Create `site/src/lib/indexing.mjs` (+ `.d.mts`): site-URL helpers and `indexingFor`.
- Create `site/src/lib/seo.ts`: `describe`, JSON-LD builders, `robotsTxt`.
- Create `site/src/lib/robots-rules.txt` (moved from `site/public/robots.txt`), `site/src/pages/robots.txt.ts`.
- Create `site/scripts/check-seo.mjs`. Tests: `site/src/lib/indexing.test.ts`, `site/src/lib/seo.test.ts`.
- Modify `site/astro.config.mjs`, `site/package.json`, `site/src/layouts/Base.astro`, `site/src/components/YearRedirect.astro`, `site/src/lib/years.ts`, `site/src/lib/rate-format.ts`, `netlify.toml`, and the pages listed in Task 5 and Task 6.

### Task 1: Sitemap integration spike

**Files:** Modify `site/package.json`, `package-lock.json`, `site/astro.config.mjs`.

**Produces:** a registered, unfiltered `sitemap()` integration, only when `SITE_URL` is set.

- [ ] **Step 1:** `npm install --workspace site @astrojs/sitemap@3.7.8` (repo root). Expect a `zod` bump in the lockfile.
- [ ] **Step 2:** In `astro.config.mjs` add `integrations: process.env.SITE_URL ? [sitemap()] : []`.
- [ ] **Step 3:** Production-style build. Expected: build passes; `dist/sitemap-index.xml` and `dist/sitemap-0.xml` exist. Record the number of `<loc>` entries in the commit message (it is unfiltered, so it will be larger than 773).
- [ ] **Step 4:** Preview-style build. Expected: passes; no `dist/sitemap-*.xml`.
- [ ] **Step 5:** If either build fails, **stop and report to the owner** (spec: the endpoint fallback is weak). Otherwise commit `site: add @astrojs/sitemap behind SITE_URL`.

### Task 2: Site-URL and indexing rules

**Files:** Create `site/src/lib/years-default.mjs`, `site/src/lib/years-default.d.mts`, `site/src/lib/indexing.mjs`, `site/src/lib/indexing.d.mts`; Modify `site/src/lib/years.ts`; Test `site/src/lib/indexing.test.ts`.

**Produces** (Tasks 3, 4, 5 use these):
```ts
// years-default.mjs
export const DEFAULT_YEAR: number; // 2026; years.ts imports and re-exports it, unchanged for callers
// indexing.mjs
export const PLACEHOLDER_ORIGIN: string; // 'https://example.invalid'
export function normalizeSiteUrl(raw: string | null | undefined): string | null; // trim, strip trailing '/', null if empty
export function realOrigin(site: string | URL | null | undefined): string | null; // origin without trailing '/'; null if missing or host is example.invalid
export interface Indexing { index: boolean; canonicalPath: string; sitemap: boolean }
export function indexingFor(pathname: string, defaultYear?: number): Indexing;
```

- [ ] **Step 1: Write `indexing.test.ts`.** `indexingFor` cases (`{index, canonicalPath, sitemap}`):
  - `/my/2026/town/addison/` → `true, same, true`
  - `/my/2024/town/addison/` → `true, '/my/2026/town/addison/', false`
  - `/my/2024/grouping/12/` → `true, '/my/2026/grouping/12/', false`
  - `/my/2024/town/addison` (no slash) → `true, '/my/2026/town/addison/', false`
  - `/my/town/addison/` → `false, '/my/2026/town/addison/', false` (also `district`, `union`, `grouping`)
  - `/contact/` → `false, '/who-made-this/', false`; `/contact/thanks/` → `false, '/who-made-this/thanks/', false`
  - `/who-made-this/thanks/` and `/contribute/thanks/` → `false, same, false`
  - `/my/`, `/faq/`, `/su/addison-central/`, `/admin/coverage/` → `true, same, true`

  `normalizeSiteUrl`: `'https://x.org/'` → `'https://x.org'`; `'  https://x.org// '` → `'https://x.org'`; `''`, `'  '`, `undefined` → `null`. `realOrigin`: `'https://example.invalid'` → `null`; `new URL('https://www.vermont-school-budgets.org/')` → `'https://www.vermont-school-budgets.org'`; `undefined` → `null`. Add one test that `DEFAULT_YEAR` from `years.ts` equals the `.mjs` value.
- [ ] **Step 2:** `cd /workspace/scratch/wt-seo && npx vitest run site/src/lib/indexing.test.ts`. Expected: FAIL (modules missing).
- [ ] **Step 3:** Implement the two `.mjs` files with `.d.mts` declarations; change `years.ts` to `import { DEFAULT_YEAR } from './years-default.mjs'; export { DEFAULT_YEAR };` keeping its doc comment. Stub patterns: `^/my/(town|district|union|grouping)/[^/]+/$`, `/contact/`, `/contact/thanks/`.
- [ ] **Step 4:** Run the test plus `site/src/lib/years.test.ts`, then root `npm run typecheck`. Expected: PASS.
- [ ] **Step 5:** Commit `site: indexing rules and site-URL helpers`.

### Task 3: Base layout tags

**Files:** Modify `site/astro.config.mjs`, `site/src/layouts/Base.astro`, `site/src/components/YearRedirect.astro`.

**Consumes:** `indexingFor`, `realOrigin`, `PLACEHOLDER_ORIGIN`, `normalizeSiteUrl` (Task 2).

- [ ] **Step 1:** `astro.config.mjs`: `const site = normalizeSiteUrl(process.env.SITE_URL) ?? PLACEHOLDER_ORIGIN;`.
- [ ] **Step 2:** `Base.astro`: compute `origin = realOrigin(Astro.site)`, `path = Astro.url.pathname.slice(base.length)`, `ix = indexingFor(path)`. Emit in `<head>`:
  - `<link rel="canonical" href={origin + base + ix.canonicalPath}>` only when `origin`.
  - `<meta name="robots" content="noindex">` when `!ix.index || !origin`.
  - `og:title` (= `title`), `og:description` (only when `description`), `og:url` (canonical, only when `origin`), `og:site_name` ("Vermont School Budgets"), `og:type` (`ogType` prop, default `website`), `twitter:card` = `summary`.
  - New optional prop `ogType?: 'website' | 'article'`.
- [ ] **Step 3:** `YearRedirect.astro`: delete its `canonical` link and `robots` meta from the `head` slot; keep `http-equiv="refresh"`.
- [ ] **Step 4:** Production-style build, then check with grep over `dist/`:
  - `my/2024/town/addison/index.html` has exactly one canonical, `https://www.vermont-school-budgets.org/my/2026/town/addison/`, and no `noindex`.
  - `my/town/addison/index.html` has exactly one canonical (same target), one `noindex`, and the refresh tag.
  - `who-made-this/thanks/index.html` has `noindex`; `faq/index.html` has `og:title`, a self-canonical, and no `noindex`.
  - Preview-style build: `index.html` has `noindex` and no `rel="canonical"`.
- [ ] **Step 5:** `cd site && npm run check`. Expected: 0 errors. Commit `site: canonical, noindex and share tags in Base`.

### Task 4: Sitemap filter, robots.txt endpoint

**Files:** Move `site/public/robots.txt` → `site/src/lib/robots-rules.txt` (use `git mv`; bytes unchanged); Create `site/src/pages/robots.txt.ts`; Modify `site/src/lib/seo.ts` (create), `site/astro.config.mjs`, `netlify.toml`; Test `site/src/lib/seo.test.ts`.

**Produces:** `export function robotsTxt(rules: string, origin: string | null): string`.

- [ ] **Step 1: Write failing tests** in `seo.test.ts`:
  - `robotsTxt('A\n', 'https://x.org')` → `'A\n\nSitemap: https://x.org/sitemap-index.xml\n'`.
  - `robotsTxt('A\n', null)` → `'A\n'` (no `Sitemap:`, nothing added).
  - sha256 of `robots-rules.txt` read from disk equals `f8979c9e62e1789bbc54186520bd909ee64b5544e2dddbacc8c007eef947edb0`.
- [ ] **Step 2:** Run `npx vitest run site/src/lib/seo.test.ts`. Expected: FAIL.
- [ ] **Step 3:** Implement `robotsTxt` in `seo.ts`; `git mv` the file; write `robots.txt.ts` exporting `GET` that returns `robotsTxt(rules, realOrigin(site))` (`import rules from '../lib/robots-rules.txt?raw'`) with `Content-Type: text/plain; charset=utf-8`. In `astro.config.mjs` pass `sitemap({ filter: (page) => indexingFor(new URL(page).pathname).sitemap })`. In `netlify.toml` fix the last comment ("fine for previews") to say previews are marked `noindex` and publish no sitemap.
- [ ] **Step 4:** Tests pass. Production-style build. Expected: `dist/sitemap-0.xml` has **773** `<loc>` (re-derive if data changed: Task 7's check recomputes it); none match `/my/(2020..2025|2027)/`, `/thanks/`, `/contact/`, or `/my/(town|district|union|grouping)/`. `head -c "$(wc -c < site/src/lib/robots-rules.txt)" dist/robots.txt | sha256sum` equals the sha above; `dist/robots.txt` has one `Sitemap:` line. Preview-style build: `dist/robots.txt` is byte-identical to `robots-rules.txt`.
- [ ] **Step 5:** Commit `site: filtered sitemap and robots.txt endpoint`.

### Task 5: Descriptions

**Files:** Modify `site/src/lib/seo.ts`, `site/src/lib/rate-format.ts`, `site/src/lib/rate-format.test.ts`, `site/src/lib/seo.test.ts`, and the pages below.

**Produces:**
```ts
export type DescribeKind = 'my-town' | 'my-district' | 'my-union' | 'my-grouping' | 'town' | 'su' | 'grouping' | 'tracker';
export interface DescribeFacts { name: string; year?: number; rate?: string | null }
export function describe(kind: DescribeKind, facts: DescribeFacts): string; // throws if a my-* kind has no year
// rate-format.ts
export function ratePerHundredText(rate: number): string; // 1.8916 -> '$1.8916 per $100 of value'
```
- [ ] **Step 1: Write failing tests.** `ratePerHundredText(1.8916)` = `'$1.8916 per $100 of value'`. `describe` with name `Addison`, year 2026 returns exactly:
  - `my-town`, rate `'$1.8916 per $100 of value'`: `Addison's school tax rate for fiscal year 2026 is $1.8916 per $100 of value. See student counts, people who live there, and the source for each number.`
  - `my-town`, rate `null`, `undefined` or `''`: `See Addison's school tax rate, student counts, and people who live there for fiscal year 2026, with the source for each number.`
  - `my-district`, `my-union`, `my-grouping`: `Addison: school tax rates, student counts, and people who live in its towns, for fiscal year 2026. Each number shows its source.`
  - `town`: `Addison is a Vermont town. See which school district and supervisory union it belongs to, and the ID numbers the state uses for it.`
  - `su`: `Addison is a group of Vermont school districts that share staff and services. See its towns, schools, budget documents, and numbers.`
  - `grouping`: `Addison is a group of Vermont school districts studying a merger. See who is in it, how its budgets add up, and where each number comes from.`
  - `tracker`: `Where the Addison merger study stands: who is in the group, how it is doing, when it meets next, and what it has done so far.`

  Also: every kind with name `Addison` is 100 to 155 characters; with `rate` blank no result contains `$`, `null` or `undefined`; `describe('my-town', { name: 'Addison' })` throws.
- [ ] **Step 2:** Run both test files. Expected: FAIL.
- [ ] **Step 3:** Implement `ratePerHundredText` (export a thin wrapper over the existing private `perHundred`) and `describe` with exactly these strings.
- [ ] **Step 4:** Tests pass. Wire `description={describe(...)}` into: `my/[year]/town` (rate = `ratePerHundredText(page.rate.value)` only when `page.rate.kind === 'value'`), `my/[year]/district`, `my/[year]/union`, `my/[year]/grouping` (all with `year`), `town/[slug]` (`titleCase(town.name)`), `su/[slug]` (`titleCase(su.name)`), `groupings/[number]` (the group's name as its h1 shows it; use the shortest existing name variable), `groupings/[number]/tracker` (`committee.name`). Add these literal descriptions:
  - `su/index`: `Every Vermont supervisory union and supervisory district, with its towns, schools, budget documents, and where each number comes from.`
  - `groupings/index`: `The Vermont school district merger study groups, with a page for each one that shows who is in it and where each number comes from.`
  - `methodology/index`: `What this site holds, how it does the math, and what it refuses to do.`
  - `admin/coverage`: `Which school budget documents this site has, and which it does not. We show what is missing because that makes the rest easier to trust.`
  - `admin/compare-coverage`: `COVERAGE_WORDS.lede`.
  - `changelog/index`: `Every change to this site's numbers, formulas, school data, and district list is saved. See what changed and when.`
  Do not change any description a page already has.
- [ ] **Step 5:** Production-style build. Expected: every non-redirect, non-`noindex` page has a `<meta name="description">`; list any that still do not (`grep -L`) and give each a description in the same plain style, then rebuild. Commit `site: descriptions for generated and index pages`.

### Task 6: JSON-LD

**Files:** Modify `site/src/lib/seo.ts`, `site/src/lib/seo.test.ts`, `Base.astro`, `site/src/pages/index.astro`, `su/[slug].astro`, `groupings/[number].astro`, `groupings/[number]/tracker.astro`, `groupings/[number]/compare.astro`, `explanations/[slug].astro`, `my/[year]/{town,district,union,grouping}/*.astro`.

**Produces:**
```ts
export interface Crumb { name: string; path: string } // path: base-less, with trailing slash
export function ldScript(obj: object): string; // JSON.stringify with every '<' written as \u003c
export function websiteJsonLd(origin: string): object;
export function organizationJsonLd(origin: string, repositoryUrl: string | null): object;
export function breadcrumbJsonLd(origin: string, crumbs: Crumb[]): object;
```
- [ ] **Step 1: Write failing tests.** `websiteJsonLd('https://x.org')` deep-equals `{ '@context': 'https://schema.org', '@type': 'WebSite', name: 'Vermont School Budgets', url: 'https://x.org/' }`. `organizationJsonLd('https://x.org', 'https://github.com/a/b')` equals the same shape with `'@type': 'Organization'` and `sameAs: ['https://github.com/a/b']`; with `null` there is no `sameAs` key. `breadcrumbJsonLd('https://x.org', [{name:'Home',path:'/'},{name:'FAQ',path:'/faq/'}])` has `'@type': 'BreadcrumbList'` and `itemListElement` `[{'@type':'ListItem', position:1, name:'Home', item:'https://x.org/'}, {… position:2, name:'FAQ', item:'https://x.org/faq/'}]`. `ldScript({ name: '</script><b>"' })` contains neither `</script>` nor a raw `<`, and `JSON.parse` of it returns the original.
- [ ] **Step 2:** Run. Expected: FAIL.
- [ ] **Step 3:** Implement. In `Base.astro` add optional `breadcrumbs?: Crumb[]`; when set and `origin` exists, emit a `BreadcrumbList` script with `{name:'Home',path:'/'}` first. Pass crumbs: `su/[slug]` (Supervisory unions `/su/`, then the page), `groupings/[number]` (Merger study groups `/groupings/`, then the page), tracker and compare (Merger study groups, the group, then "Tracker" / "Compare"), `explanations/[slug]` (Explanations `/explanations/`, then the page) plus `ogType="article"`, `my/[year]/*` (Find your town `/my/`, then the page). Home page: two `<script type="application/ld+json" slot="head" set:html={ldScript(...)}>` for website and organization using `CONFIG.repositoryUrl`, only when `realOrigin(Astro.site)` is set. Leave `faq/index.astro` as is.
- [ ] **Step 4:** Tests pass. Production-style build. Expected: every `application/ld+json` block in `dist/**/*.html` parses with `JSON.parse`; `dist/index.html` has `WebSite` and `Organization`; `dist/su/<any>/index.html` has a `BreadcrumbList` with 3 items; `dist/faq/index.html` still has its one `FAQPage`. Preview-style build: no `BreadcrumbList` anywhere.
- [ ] **Step 5:** `cd site && npm run check`; commit `site: WebSite, Organization and BreadcrumbList JSON-LD`.

### Task 7: Built-site check and final run

**Files:** Create `site/scripts/check-seo.mjs`; Modify `site/package.json` (script `"check:seo": "node scripts/check-seo.mjs"`).

**Produces:** `node scripts/check-seo.mjs [--preview]`, run from `site/` after a build, exit 1 with one line per failure. `SITE_URL` env (default `https://www.vermont-school-budgets.org`) names the origin; optional `DIST_DIR` env (default `dist`) names the folder. No dependencies; read `dist/**/*.html` with `fs` and regex.

- [ ] **Step 1:** Write the script. Production mode, over every `dist` page except `dist/contact/**` (Astro-generated redirects):
  1. every page without `noindex` has a non-empty `<meta name="description">`;
  2. each page has exactly one canonical;
  3. every canonical target exists as `dist/<path>/index.html`;
  4. the set of `<loc>` URLs in `dist/sitemap-0.xml` equals the set of pages with no `noindex` whose canonical is their own URL; print the count;
  5. `dist/robots.txt` has exactly one `Sitemap:` line, equal to `<origin>/sitemap-index.xml`;
  6. every `application/ld+json` block parses.
  `--preview`: every page except `dist/contact/**` has `noindex`; no canonical contains `example.invalid`; no `dist/sitemap-*.xml`.
- [ ] **Step 2:** Production-style build, `npm run check:seo`. Expected: exit 0, check 4 prints **773**. Preview-style build, `npm run check:seo -- --preview`: exit 0.
- [ ] **Step 3:** Sanity-check the checker: copy `dist` to `/tmp/dist-bad`, delete one `<meta name="description">` there, run the script against it (use an optional `DIST_DIR` env var). Expected: exit 1 naming that page.
- [ ] **Step 4:** Run the full checks: root `npm run typecheck`, `npx vitest run`, `cd site && npm run build && npm run check`. Record the output.
- [ ] **Step 5:** Commit `site: check-seo script`. Report what ran, and that Google's Rich Results Test, validator.schema.org and Search Console were not run (owner's step in the spec).
