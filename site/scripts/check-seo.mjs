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

const preview = process.argv.includes('--preview');
const dist = process.env.DIST_DIR ?? 'dist';
const origin = (process.env.SITE_URL ?? 'https://www.vermont-school-budgets.org').replace(/\/+$/, '');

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
      description: /<meta name="description" content="([^"]*)"/.exec(html)?.[1] ?? '',
      canonicals: [...html.matchAll(/<link rel="canonical" href="([^"]*)"/g)].map((m) => m[1]),
    };
  })
  .filter((p) => !exempt(p.path));

const sitemapFiles = files.filter((f) => /sitemap-[^/]*\.xml$/.test(f));

if (preview) {
  for (const p of pages) {
    if (!p.noindex) fail(`${p.path}: preview page is missing noindex`);
    for (const c of p.canonicals) if (c.includes('example.invalid')) fail(`${p.path}: canonical names example.invalid`);
  }
  if (sitemapFiles.length > 0) fail(`preview build wrote ${sitemapFiles.length} sitemap file(s)`);
  const robots = readFileSync(join(dist, 'robots.txt'), 'utf8');
  if (/^Sitemap:/m.test(robots)) fail('preview robots.txt has a Sitemap line');
} else {
  const exists = (target) => {
    const path = new URL(target).pathname;
    return existsSync(join(dist, path, path.endsWith('/') ? 'index.html' : ''));
  };
  for (const p of pages) {
    if (!p.noindex && p.description.trim() === '') fail(`${p.path}: no meta description`);
    if (p.canonicals.length !== 1) {
      fail(`${p.path}: ${p.canonicals.length} canonical links (want 1)`);
      continue;
    }
    const target = p.canonicals[0];
    if (!target.startsWith(origin + '/')) fail(`${p.path}: canonical ${target} is not on ${origin}`);
    else if (!exists(target)) fail(`${p.path}: canonical ${target} is not a page in ${dist}/`);
  }

  // The sitemap should hold exactly the pages that are indexable and their own canonical.
  const wanted = new Set(pages.filter((p) => !p.noindex && p.canonicals[0] === origin + p.path).map((p) => p.canonicals[0]));
  const listed = new Set();
  for (const f of sitemapFiles.filter((f) => !f.endsWith('sitemap-index.xml'))) {
    for (const m of readFileSync(f, 'utf8').matchAll(/<loc>([^<]*)<\/loc>/g)) listed.add(m[1]);
  }
  if (sitemapFiles.length === 0) fail('no sitemap files in dist/');
  for (const u of wanted) if (!listed.has(u)) fail(`sitemap is missing ${u}`);
  for (const u of listed) if (!wanted.has(u)) fail(`sitemap lists ${u}, which is not an indexable page that is its own canonical`);
  console.log(`sitemap: ${listed.size} URLs; indexable canonical pages: ${wanted.size}`);

  const robots = readFileSync(join(dist, 'robots.txt'), 'utf8');
  const lines = robots.split('\n').filter((l) => l.startsWith('Sitemap:'));
  if (lines.length !== 1 || lines[0] !== `Sitemap: ${origin}/sitemap-index.xml`) {
    fail(`robots.txt Sitemap lines: ${JSON.stringify(lines)}`);
  }
}

for (const p of pages) {
  for (const m of p.html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)) {
    try {
      JSON.parse(m[1]);
    } catch (e) {
      fail(`${p.path}: JSON-LD does not parse (${e.message})`);
    }
  }
}

console.log(`${pages.length} pages checked (${preview ? 'preview' : 'production'} mode)`);
if (failures.length > 0) {
  for (const f of failures.slice(0, 50)) console.error('FAIL ' + f);
  if (failures.length > 50) console.error(`... and ${failures.length - 50} more`);
  process.exit(1);
}
console.log('check-seo: ok');
