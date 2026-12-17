import { readdirSync, readFileSync, statSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

import { describe, expect, it } from 'vitest';

/**
 * The "What-if tool" is now "Funding & Taxes". The name must not appear in any page, layout or
 * component; the common noun "what-if" (a scenario, as in "a merger what-if") stays.
 */
const SRC = join(dirname(fileURLToPath(import.meta.url)), '..');

/** Every non-test file under a folder of `site/src`, as [path relative to site/src, text]. */
function sources(folder: string): [string, string][] {
  const out: [string, string][] = [];
  const walk = (dir: string) => {
    for (const name of readdirSync(dir).sort()) {
      const path = join(dir, name);
      if (statSync(path).isDirectory()) walk(path);
      else if (!/\.test\.[cm]?[jt]s$/.test(name)) out.push([relative(SRC, path), readFileSync(path, 'utf8')]);
    }
  };
  walk(join(SRC, folder));
  return out;
}

const NAME = /(the\s+)?what-?if[\s-]+tool/gi;
const NOUN = /what-?if/gi;

const named = ['pages', 'layouts', 'components'].flatMap(sources);
const base = sources('layouts').find(([path]) => path.endsWith('Base.astro'))![1];
const modelPage = sources('pages').find(([path]) => path === join('pages', 'model', 'index.astro'))![1];

describe('the What-if tool is now Funding & Taxes', () => {
  it('no page, layout or component calls anything the what-if tool', () => {
    const hits = named.flatMap(([path, text]) => (text.match(NAME) ?? []).map((m) => `${path}: ${m}`));
    expect(hits).toEqual([]);
  });

  it("the Modeling menu starts with Funding & Taxes, then Foundation Formula Best Guess", () => {
    const list = base.match(/modelingNav[^=]*=\s*\[([\s\S]*?)\n\];/)?.[1] ?? '';
    const rows = [...list.matchAll(/\[\s*'([^']+)',\s*'([^']+)'\s*\]/g)].map((m) => [m[1], m[2]]);
    expect(rows.slice(0, 2)).toEqual([
      ['/model/', 'Funding & Taxes'],
      ['/model/foundation/', 'Foundation Formula Best Guess'],
    ]);
  });

  it("the /model/ page's title starts Funding & Taxes, and so does its h1", () => {
    expect(modelPage).toContain('title="Funding & Taxes | Vermont School Budgets"');
    expect(modelPage).toContain('h1="Funding & Taxes"');
  });

  // Measured before the rename: 14 uses of "what-if" in pages and layouts, 7 of them the tool's name
  // (Base.astro menu, the /model/ title and h1, the combiner link, the home card, one sentence in
  // methodology, one in the grouping page). The other 7 are the common noun and must stay.
  it('keeps the 7 common-noun what-if uses in pages and layouts', () => {
    const rest = ['pages', 'layouts'].flatMap(sources);
    const count = rest.reduce((n, [, text]) => n + (text.match(NOUN) ?? []).length, 0);
    expect(count).toBe(7);
  });
});
