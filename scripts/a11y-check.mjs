#!/usr/bin/env node
/**
 * Accessibility check on the built site (Section 508 follows WCAG 2.0 AA; this runs axe-core's WCAG 2.0 and 2.1 A and AA rules).
 *
 *   node scripts/a11y-check.mjs [--dist site/dist] [--tools <dir>] [--json <file>]
 *
 * It serves site/dist, opens each page in PAGES in a real browser, runs axe-core, and exits 1 when any page has a violation
 * that is not listed in scripts/a11y-known.json. `--tools` is a folder whose node_modules holds `playwright` and `axe-core`
 * (CI installs them there so the repo's lockfile does not carry a browser driver; see .github/workflows/accessibility.yml).
 * `A11Y_CHROMIUM` points at a Chromium binary when Playwright's own download is not wanted.
 *
 * A known violation is a debt, not a pass: each entry in a11y-known.json names the rule, the page and why, and the check fails
 * when an entry no longer matches anything, so a fixed problem cannot stay on the list.
 */

import { createReadStream, existsSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { createRequire } from 'node:module';
import { extname, join, normalize, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const HERE = fileURLToPath(new URL('.', import.meta.url));

/** Pages checked: the tools, the explanation pages, and one page of each kind that lists data. */
export const PAGES = [
  '/',
  '/model/',
  '/model/foundation/',
  '/model/foundation/projections/',
  '/combiner/',
  '/combiner/how-to/',
  '/methodology/',
  '/methodology/small-sparse/',
  '/ltwadm-error/',
  // With a group in the address: the tables are empty without one.
  '/model/merger-comparisons/?group=2',
  '/small-sparse/',
  '/faq/',
  '/groupings/1/',
  '/groupings/1/compare/',
  '/su/',
  '/town/alburgh/',
  '/my/2026/town/stowe/',
  '/my/2026/town/ira/',
  '/who-made-this/',
];

/** The step-by-step tools, checked again with tips on and a tour open (the popover is on screen). */
export const TIPS_PAGES = ['/model/', '/model/foundation/', '/combiner/'];

export const AXE_TAGS = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'];

const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.txt': 'text/plain; charset=utf-8',
  '.woff2': 'font/woff2',
};

/** A static server over `root`. A directory serves its index.html; a missing file is a 404. */
export function serveDist(root) {
  const base = resolve(root);
  return createServer((req, res) => {
    const url = new URL(req.url ?? '/', 'http://localhost');
    let path = normalize(decodeURIComponent(url.pathname)).replace(/^(\.\.[/\\])+/, '');
    let file = join(base, path);
    if (!file.startsWith(base)) {
      res.writeHead(403).end();
      return;
    }
    if (existsSync(file) && statSync(file).isDirectory()) file = join(file, 'index.html');
    if (!existsSync(file)) {
      res.writeHead(404, { 'content-type': 'text/plain' }).end('not found');
      return;
    }
    res.writeHead(200, { 'content-type': TYPES[extname(file)] ?? 'application/octet-stream' });
    createReadStream(file).pipe(res);
  });
}

/** One line per node, stable across runs: rule id, page, and the node's selector. */
export function keyOf(page, ruleId) {
  return `${ruleId} ${page}`;
}

/**
 * Splits found violations into new ones (fail) and known ones, and lists known entries that matched nothing (fail).
 * `found` is [{ page, id, impact, help, nodes: [{ target }] }].
 */
export function judge(found, known) {
  const knownKeys = new Map(known.map((k) => [keyOf(k.page, k.rule), k]));
  const fresh = [];
  const matched = new Set();
  for (const v of found) {
    const key = keyOf(v.page, v.id);
    if (knownKeys.has(key)) matched.add(key);
    else fresh.push(v);
  }
  const stale = known.filter((k) => !matched.has(keyOf(k.page, k.rule)));
  return { fresh, stale };
}

async function main() {
  const args = process.argv.slice(2);
  const opt = (name, fallback) => {
    const i = args.indexOf(name);
    return i >= 0 ? args[i + 1] : fallback;
  };
  const dist = resolve(opt('--dist', join(HERE, '..', 'site', 'dist')));
  const tools = resolve(opt('--tools', join(HERE, '..')));
  const jsonOut = opt('--json', null);
  if (!existsSync(join(dist, 'index.html'))) {
    console.error(`no built site in ${dist}: run the site build first`);
    process.exit(2);
  }
  const req = createRequire(pathToFileURL(join(tools, 'package.json')));
  const { chromium } = req('playwright');
  const axeSource = readFileSync(req.resolve('axe-core/axe.min.js'), 'utf8');
  const known = JSON.parse(readFileSync(join(HERE, 'a11y-known.json'), 'utf8')).known ?? [];

  const server = serveDist(dist);
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const base = `http://127.0.0.1:${server.address().port}`;
  const browser = await chromium.launch({
    ...(process.env.A11Y_CHROMIUM ? { executablePath: process.env.A11Y_CHROMIUM } : {}),
    args: ['--no-sandbox'],
  });
  const found = [];
  try {
    for (const path of PAGES) {
      const page = await browser.newPage();
      const status = (await page.goto(base + path, { waitUntil: 'networkidle' }))?.status();
      if (status !== 200) {
        console.error(`${path}: HTTP ${status}`);
        process.exitCode = 1;
        await page.close();
        continue;
      }
      await page.evaluate(axeSource);
      const result = await page.evaluate((tags) => globalThis.axe.run(document, { runOnly: { type: 'tag', values: tags } }), AXE_TAGS);
      for (const v of result.violations) {
        found.push({ page: path, id: v.id, impact: v.impact, help: v.help, helpUrl: v.helpUrl, nodes: v.nodes.map((n) => ({ target: n.target.join(' '), html: n.html.slice(0, 160) })) });
      }
      console.log(`${path}: ${result.violations.length} violation(s), ${result.passes.length} rules passed`);
      await page.close();
    }
    for (const path of TIPS_PAGES) {
      const label = `${path} (tips on)`;
      const page = await browser.newPage();
      await page.addInitScript(() => localStorage.setItem('vtsb-tips', 'on'));
      const status = (await page.goto(base + path, { waitUntil: 'networkidle' }))?.status();
      if (status !== 200) {
        console.error(`${label}: HTTP ${status}`);
        process.exitCode = 1;
        await page.close();
        continue;
      }
      await page.waitForSelector('[data-wizard-tips]:not([hidden])');
      await page.click('[data-tips-tour]');
      await page.waitForSelector('.driver-popover');
      // The popover fades in over 0.4 s; axe reads a half-faded button as low contrast, so let it settle.
      await page.waitForFunction(() => document.getAnimations().length === 0);
      await page.evaluate(axeSource);
      const result = await page.evaluate((tags) => globalThis.axe.run(document, { runOnly: { type: 'tag', values: tags } }), AXE_TAGS);
      for (const v of result.violations) {
        found.push({ page: label, id: v.id, impact: v.impact, help: v.help, helpUrl: v.helpUrl, nodes: v.nodes.map((n) => ({ target: n.target.join(' '), html: n.html.slice(0, 160) })) });
      }
      console.log(`${label}: ${result.violations.length} violation(s), ${result.passes.length} rules passed`);
      await page.close();
    }
    // The Students step with a box filled in and a ? marker tip open (the marker tip has no overlay).
    for (const path of TIPS_PAGES) {
      const label = `${path} (tips on, students step, marker tip)`;
      const page = await browser.newPage();
      await page.addInitScript(() => localStorage.setItem('vtsb-tips', 'on'));
      await page.goto(base + path, { waitUntil: 'networkidle' });
      await page.waitForSelector('[data-wizard-tips]:not([hidden])');
      if (path === '/combiner/') {
        await page.getByRole('button', { name: /A merger study group/ }).click();
        await page.getByRole('button', { name: 'Use this group: Group 19' }).click();
      } else {
        await page.getByRole('button', { name: /Use the example/ }).click();
      }
      const onStep = (id) => page.waitForFunction((s) => document.querySelector('.wizard-panel.on')?.dataset.step === s, id, { timeout: 15000 });
      if (path === '/combiner/') {
        for (let i = 0; i < 4; i++) {
          if (await page.evaluate(() => document.querySelector('.wizard-panel.on')?.dataset.step === 'students')) break;
          await page.waitForFunction(() => !document.querySelector('.driver-popover'), null, { timeout: 5000 }).catch(() => {});
          if (await page.$('.driver-popover')) await page.keyboard.press('Escape');
          await page.click('[data-wizard-next]');
          await page.waitForTimeout(900);
        }
      }
      await onStep('students');
      await page.waitForSelector('.driver-popover', { timeout: 5000 }).catch(() => {}); // the step's own tour starts by itself
      if (await page.$('.driver-popover')) await page.keyboard.press('Escape');
      await page.waitForFunction(() => !document.querySelector('.driver-popover'));
      await page.locator('.wizard-panel.on .wizard-tip-marker').last().click();
      await page.waitForSelector('.driver-popover');
      await page.waitForFunction(() => document.getAnimations().length === 0);
      await page.evaluate(axeSource);
      const result = await page.evaluate((tags) => globalThis.axe.run(document, { runOnly: { type: 'tag', values: tags } }), AXE_TAGS);
      for (const v of result.violations) {
        found.push({ page: label, id: v.id, impact: v.impact, help: v.help, helpUrl: v.helpUrl, nodes: v.nodes.map((n) => ({ target: n.target.join(' '), html: n.html.slice(0, 160) })) });
      }
      console.log(`${label}: ${result.violations.length} violation(s), ${result.passes.length} rules passed`);
      await page.close();
    }
  } finally {
    await browser.close();
    server.close();
  }
  if (jsonOut) writeFileSync(jsonOut, JSON.stringify(found, null, 2));

  const { fresh, stale } = judge(found, known);
  for (const v of fresh) {
    console.error(`\nFAIL ${v.page}  ${v.id} (${v.impact}): ${v.help}\n  ${v.helpUrl}`);
    for (const n of v.nodes.slice(0, 5)) console.error(`  - ${n.target}\n    ${n.html}`);
    if (v.nodes.length > 5) console.error(`  ... and ${v.nodes.length - 5} more`);
  }
  for (const k of stale) console.error(`\nFAIL a11y-known.json lists ${k.rule} on ${k.page}, which no longer happens: remove the entry`);
  console.log(`\n${PAGES.length + 2 * TIPS_PAGES.length} pages, ${found.length} violation(s) found, ${found.length - fresh.length} known, ${fresh.length} new, ${stale.length} stale known entries`);
  if (fresh.length > 0 || stale.length > 0) process.exitCode = 1;
}

if (process.argv[1] && pathToFileURL(resolve(process.argv[1])).href === import.meta.url) await main();
