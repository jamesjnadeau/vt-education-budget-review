import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

import { describe, expect, it } from 'vitest';

/**
 * The built pages and the guided tips: the controls row is in the three tools' HTML (hidden until the
 * script shows it) and nowhere else, and no page outside the tools links driver.js. Skipped until
 * `npm run build` has made `site/dist`.
 */
const DIST = process.env.VT_DIST ?? join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..', 'dist');
const built = existsSync(join(DIST, 'model', 'index.html'));

const TOOLS = ['model/index.html', 'model/foundation/index.html', 'combiner/index.html'];
const ROW = /<div\b[^>]*\sdata-wizard-tips(?=[\s>])[^>]*>/g;

const html = (rel: string): string => readFileSync(join(DIST, rel), 'utf8');

function allHtml(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const full = join(dir, name);
    return statSync(full).isDirectory() ? allHtml(full) : name.endsWith('.html') ? [relative(DIST, full)] : [];
  });
}

describe.skipIf(!built)('built pages and the guided tips', () => {
  it.each(TOOLS)('%s has the controls row once, hidden', (rel) => {
    const rows = html(rel).match(ROW) ?? [];
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatch(/\shidden(?=[\s>])/);
  });

  it.each(['index.html', 'town/alburgh/index.html', 'methodology/index.html', 'faq/index.html'])('%s has no controls row', (rel) => {
    expect(existsSync(join(DIST, rel)), rel).toBe(true);
    expect(html(rel)).not.toMatch(/data-wizard-tips/);
  });

  it('no built page outside the three tools references a driver chunk', () => {
    const others = allHtml(DIST).filter((rel) => !TOOLS.includes(rel.split('\\').join('/')));
    expect(others.length).toBeGreaterThan(10);
    const linking = others.filter((rel) => /\/_astro\/driver[._]/.test(html(rel)));
    expect(linking).toEqual([]);
  });

  /** Every chunk a script pulls in with a static `import ... from "./x.js"`; a dynamic `import(...)` is not followed. */
  function staticGraph(entry: string): Set<string> {
    const seen = new Set<string>();
    const todo = [entry];
    while (todo.length > 0) {
      const name = todo.pop()!;
      if (seen.has(name)) continue;
      seen.add(name);
      const file = join(DIST, '_astro', name);
      if (!existsSync(file)) continue;
      const src = readFileSync(file, 'utf8');
      for (const m of src.matchAll(/(?:^|[;}\s,])(?:import|export)\s*(?:[^"'`()]*?from\s*|\s*)["']\.\/([^"'`]+\.js)["']/g)) todo.push(m[1]!);
    }
    return seen;
  }

  it.each(TOOLS)('%s does not load the driver.js script with the page', (rel) => {
    const entries = [...html(rel).matchAll(/<script[^>]*type="module"[^>]*src="\/_astro\/([^"]+\.js)"/g)].map((m) => m[1]!);
    expect(entries.length, 'the page has a module script').toBeGreaterThan(0);
    const loaded = new Set(entries.flatMap((e) => [...staticGraph(e)]));
    expect(loaded.size, 'the walk follows imports').toBeGreaterThan(entries.length);
    expect([...loaded].filter((n) => /^driver\.js\./.test(n))).toEqual([]);
    // The walk can fail: the driver chunk exists and the tips code reaches it by a dynamic import.
    const driver = readdirSync(join(DIST, '_astro')).filter((n) => /^driver\.js\..*\.js$/.test(n));
    expect(driver).toHaveLength(1);
    const tipsChunk = readdirSync(join(DIST, '_astro')).find((n) => /^tips-dom\..*\.js$/.test(n))!;
    expect(readFileSync(join(DIST, '_astro', tipsChunk), 'utf8')).toContain(`import(\`./${driver[0]}\`)`);
  });
});
