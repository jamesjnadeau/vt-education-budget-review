#!/usr/bin/env node
// Checks the built site (dist/) for the search-visibility rules in
// docs/superpowers/specs/2026-12-15-seo-search-visibility-design.md.
//
//   SITE_URL=https://www.vermont-school-budgets.org npm run check:seo
//   npm run check:seo -- --preview      (after a build with SITE_URL unset)
//
// DIST_DIR names another folder (default: dist). Exit 1, one line per failure.
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { DEFAULT_YEAR } from '../src/lib/years-default.mjs';

const preview = process.argv.includes('--preview');
const dist = process.env.DIST_DIR ?? 'dist';
const origin = (process.env.SITE_URL ?? 'https://www.vermont-school-budgets.org').trim().replace(/\/+$/, '');
const rulesFile = new URL('../src/lib/robots-rules.txt', import.meta.url);

const failures = [];
const fail = (msg) => failures.push(msg);

function walk(dir) {
  return readdirSync(dir).flatMap((name) => {
    const full = join(dir, name);
    return statSync(full).isDirectory() ? walk(full) : [full];
  });
}

if (!existsSync(dist)) {
  console.error(`No ${dist}/ folder. Build the site first.`);
  process.exit(1);
}

const files = walk(dist);
// /contact/ pages are redirect stubs Astro writes itself (astro.config.mjs `redirects`);
// they never pass through Base, so the checks leave them out.
const exempt = (path) => path.startsWith('/contact/');

const pages = files
  .filter((f) => f.endsWith('.html'))
  .map((f) => {
    const rel = '/' + relative(dist, f).replaceAll('\\', '/');
    const path = rel.replace(/index\.html$/, '');
    const html = readFileSync(f, 'utf8');
    return {
      path,
      html,
      noindex: /<meta name="robots" content="noindex"/.test(html),
      descriptions: [...html.matchAll(/<meta name="description" content="([^"]*)"/g)].map((m) => m[1]),
      canonicals: [...html.matchAll(/<link rel="canonical" href="([^"]*)"/g)].map((m) => m[1]),
      ogUrl: /<meta property="og:url" content="([^"]*)"/.exec(html)?.[1] ?? null,
      ogTitle: /<meta property="og:title" content="([^"]*)"/.exec(html)?.[1] ?? null,
      ld: [...html.matchAll(/<script[^>]*type="application\/ld\+json"[^>]*>([\s\S]*?)<\/script>/g)].map((m) => m[1]),
    };
  })
  .filter((p) => !exempt(p.path));

const sitemapFiles = files.filter((f) => /sitemap-[^/]*\.xml$/.test(f));
const robotsPath = join(dist, 'robots.txt');
const robots = existsSync(robotsPath) ? readFileSync(robotsPath, 'utf8') : null;
const pageExists = (url) => {
  const path = new URL(url).pathname;
  return existsSync(join(dist, path, path.endsWith('/') ? 'index.html' : ''));
};

if (preview) {
  for (const p of pages) {
    if (!p.noindex) fail(`${p.path}: preview page is missing noindex`);
    for (const c of p.canonicals) if (c.includes('example.invalid')) fail(`${p.path}: canonical names example.invalid`);
  }
  if (sitemapFiles.length > 0) fail(`preview build wrote ${sitemapFiles.length} sitemap file(s)`);
  if (robots === null) fail('no robots.txt in dist/');
  else if (/^Sitemap:/m.test(robots)) fail('preview robots.txt has a Sitemap line');
} else {
  const yearPage = /^\/my\/(\d{4})\/(.*)$/;
  for (const p of pages) {
    // Descriptions: at most one tag, always present on an indexable page, and no leaked blanks.
    if (p.descriptions.length > 1) fail(`${p.path}: ${p.descriptions.length} description tags`);
    if (!p.noindex && (p.descriptions[0] ?? '').trim() === '') fail(`${p.path}: no meta description`);
    for (const d of p.descriptions) {
      if (/null|undefined|NaN|\$(?!\d)/.test(d)) fail(`${p.path}: description leaks a blank: ${d}`);
    }

    // Canonical: exactly one, absolute, on this site, with a trailing slash, pointing at a real page.
    if (p.canonicals.length !== 1) {
      fail(`${p.path}: ${p.canonicals.length} canonical links (want 1)`);
      continue;
    }
    const target = p.canonicals[0];
    if (!target.startsWith(origin + '/')) fail(`${p.path}: canonical ${target} is not on ${origin}`);
    else if (!target.endsWith('/')) fail(`${p.path}: canonical ${target} has no trailing slash`);
    else if (!pageExists(target)) fail(`${p.path}: canonical ${target} is not a page in ${dist}/`);

    // Years other than the default point at the default-year page.
    const m = yearPage.exec(p.path);
    if (m && Number(m[1]) !== DEFAULT_YEAR && target !== `${origin}/my/${DEFAULT_YEAR}/${m[2]}`) {
      fail(`${p.path}: canonical ${target} should be the ${DEFAULT_YEAR} page`);
    }

    // Share tags describe the page itself, not its canonical.
    if (p.ogUrl !== origin + p.path) fail(`${p.path}: og:url is ${p.ogUrl}, want ${origin + p.path}`);
    if (!p.ogTitle) fail(`${p.path}: no og:title`);
  }

  // The sitemap lists exactly the pages that are indexable and their own canonical,
  // and never a year other than the default.
  const wanted = new Set(pages.filter((p) => !p.noindex && p.canonicals[0] === origin + p.path).map((p) => p.canonicals[0]));
  const listed = new Set();
  for (const f of sitemapFiles.filter((f) => !f.endsWith('sitemap-index.xml'))) {
    for (const m of readFileSync(f, 'utf8').matchAll(/<loc>([^<]*)<\/loc>/g)) listed.add(m[1]);
  }
  if (sitemapFiles.length === 0) fail('no sitemap files in dist/');
  for (const u of wanted) if (!listed.has(u)) fail(`sitemap is missing ${u}`);
  for (const u of listed) {
    if (!wanted.has(u)) fail(`sitemap lists ${u}, which is not an indexable page that is its own canonical`);
    const y = /\/my\/(\d{4})\//.exec(u);
    if (y && Number(y[1]) !== DEFAULT_YEAR) fail(`sitemap lists a ${y[1]} page: ${u}`);
  }
  console.log(`sitemap: ${listed.size} URLs; indexable canonical pages: ${wanted.size}`);

  // robots.txt: the crawler rules are untouched and there is one Sitemap line.
  if (robots === null) fail('no robots.txt in dist/');
  else {
    const rules = readFileSync(rulesFile, 'utf8');
    if (!robots.startsWith(rules)) fail('robots.txt no longer starts with the rules in src/lib/robots-rules.txt');
    const lines = robots.split('\n').filter((l) => l.startsWith('Sitemap:'));
    if (lines.length !== 1 || lines[0] !== `Sitemap: ${origin}/sitemap-index.xml`) {
      fail(`robots.txt Sitemap lines: ${JSON.stringify(lines)}`);
    }
  }

  // The home page names the site and the project.
  const home = pages.find((p) => p.path === '/');
  const homeTypes = (home?.ld ?? []).flatMap((t) => {
    try {
      return [JSON.parse(t)['@type']];
    } catch {
      return [];
    }
  });
  for (const t of ['WebSite', 'Organization']) if (!homeTypes.includes(t)) fail(`home page has no ${t} JSON-LD`);
}

// JSON-LD parses everywhere, and every breadcrumb points at a real page.
for (const p of pages) {
  for (const text of p.ld) {
    let data;
    try {
      data = JSON.parse(text);
    } catch (e) {
      fail(`${p.path}: JSON-LD does not parse (${e.message})`);
      continue;
    }
    if (!preview && data['@type'] === 'BreadcrumbList') {
      for (const item of data.itemListElement) {
        if (!item.item.startsWith(origin + '/') || !pageExists(item.item)) fail(`${p.path}: breadcrumb ${item.item} is not a page`);
      }
    }
  }
}

console.log(`${pages.length} pages checked (${preview ? 'preview' : 'production'} mode)`);
if (failures.length > 0) {
  for (const f of failures.slice(0, 50)) console.error('FAIL ' + f);
  if (failures.length > 50) console.error(`... and ${failures.length - 50} more`);
  console.error(`${failures.length} failure(s)`);
  process.exit(1);
}
console.log('check-seo: ok');
