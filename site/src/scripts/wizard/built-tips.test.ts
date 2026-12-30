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

  it.each(['index.html', 'town/alburgh/index.html', 'methodology/index.html', 'combiner/how-to/index.html'])(
    '%s has no controls row',
    (rel) => {
      if (!existsSync(join(DIST, rel))) return; // a page this build does not have
      expect(html(rel)).not.toMatch(/data-wizard-tips/);
    },
  );

  it('no built page outside the three tools references a driver chunk', () => {
    const others = allHtml(DIST).filter((rel) => !TOOLS.includes(rel.split('\\').join('/')));
    expect(others.length).toBeGreaterThan(10);
    const linking = others.filter((rel) => /\/_astro\/driver[._]/.test(html(rel)));
    expect(linking).toEqual([]);
  });

  it.each(TOOLS)('%s does not load the driver.js script with the page', (rel) => {
    expect(html(rel)).not.toMatch(/\/_astro\/driver\.js\.[^"']*\.js/);
  });
});
