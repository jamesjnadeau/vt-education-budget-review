import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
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

  it("the Modeling menu starts with Funding & Taxes, then the two Best Guess pages", () => {
    const list = base.match(/modelingNav[^=]*=\s*\[([\s\S]*?)\n\];/)?.[1] ?? '';
    const rows = [...list.matchAll(/\[\s*'([^']+)',\s*'([^']+)'\s*\]/g)].map((m) => [m[1], m[2]]);
    expect(rows.slice(0, 3)).toEqual([
      ['/model/', 'Funding & Taxes'],
      ['/model/foundation/', 'Foundation Formula Best Guess'],
      ['/model/foundation/projections/', 'Student Population Best Guess'],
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

describe('the renamed link keeps a space before it', () => {
  // Astro trims the whitespace at the end of a source line before a tag, so a link that starts its own
  // line after a line of words glues to the last word ("in" + "Funding & Taxes") unless the line ends
  // with {' '}. The old text had the same fault.
  const LINK = "<a href={`${base}/model/`}>Funding & Taxes</a>";
  const files = ['pages/groupings/[number].astro', 'pages/combiner/index.astro', 'pages/index.astro'];

  it.each(files)('%s: a link that starts its line follows a tag or {\' \'}, not bare words', (file) => {
    const lines = readFileSync(join(SRC, file), 'utf8').split('\n');
    const at = lines.flatMap((line, i) => (line.includes(LINK) ? [i] : []));
    expect(at.length, `${file} has the link`).toBeGreaterThan(0);
    for (const i of at) {
      if (!lines[i]!.trim().startsWith(LINK)) continue;
      const before = lines[i - 1]!.trimEnd();
      expect(/>$|\{' '\}$/.test(before), `${file}:${i + 1} follows "${before.slice(-30)}"`).toBe(true);
    }
  });

  const dist = join(SRC, '..', 'dist', 'groupings');
  const grouping = (existsSync(dist) ? readdirSync(dist, { withFileTypes: true }) : []).find((d) => d.isDirectory() && /^\d+$/.test(d.name))?.name;
  it.skipIf(!grouping)('the built grouping page reads "in <a>Funding & Taxes</a>"', () => {
    const html = readFileSync(join(dist, grouping!, 'index.html'), 'utf8');
    expect(html).toMatch(/Adjust the factor in <a [^>]*href="\/model\/"[^>]*>Funding (?:&amp;|&) Taxes<\/a>/);
  });
});
