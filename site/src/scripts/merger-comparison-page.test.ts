/**
 * The Merger Comparisons page: its source text, its menu entry and group-page links, and (when
 * site/dist is built) the built page. Every decision lives in the merger-comparison-* modules,
 * so this only checks the glue.
 */
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { describe, expect, it } from 'vitest';

import { gluedWords } from '../lib/glued-words.ts';
import type { CombinerData } from './combiner-view.ts';
import { mergerComparisonHref } from './merger-comparison-form.ts';

const SRC = join(dirname(fileURLToPath(import.meta.url)), '..');
const DIST = process.env.VT_DIST ?? join(SRC, '..', 'dist');
const text = (rel: string): string => readFileSync(join(SRC, rel), 'utf8');
const page = text('pages/model/merger-comparisons.astro');
const tool = text('scripts/merger-comparison-tool.ts');

const IDS = [
  'merger-group', 'merger-su-factor', 'merger-group-factor', 'merger-rate', 'merger-yield', 'merger-year',
  'merger-message', 'merger-list', 'merger-tables', 'merger-filled-in', 'merger-share', 'merger-share-status', 'merger-print',
];
const BOXES = ['merger-group', 'merger-su-factor', 'merger-group-factor', 'merger-rate', 'merger-yield', 'merger-year'];

describe('merger-comparisons.astro source', () => {
  it.each(IDS)('has id %s exactly once', (id) => {
    expect(page.split(`id="${id}"`).length - 1).toBe(1);
  });
  it.each(BOXES)('has a label for %s', (id) => {
    expect(page).toContain(`<label for="${id}"`);
  });
  it('has the title and the heading', () => {
    expect(page).toContain('Merger Comparisons | Vermont School Budgets');
    expect(page).toContain('<h1>Merger Comparisons</h1>');
  });
  it('words the boxes with the plan’s labels', () => {
    for (const l of [
      'Spending multiplier if each supervisory union merges',
      'Spending multiplier if the whole group merges',
      'State tax rate to assume',
      'Yield for extra spending',
    ]) expect(page).toContain(l);
  });
});

describe('merger-comparison-tool.ts', () => {
  it('imports no engine function: it calls compareMergers', () => {
    expect(tool).toContain('compareMergers');
    for (const line of tool.split('\n').filter((l) => /^import\b/.test(l) && l.includes('@vt-budget/model'))) {
      expect(line, line).toMatch(/^import type\b/);
    }
    expect(tool).not.toMatch(/\brunCombiner\b|\bbuildFoundation\b|\bfoundationForTowns\b/);
  });
  it('sends the three analytics events with the page id', () => {
    for (const name of ['scenario_link_shared', 'shared_link_opened', 'results_exported']) expect(tool).toContain(name);
    expect(tool).toContain("'merger_comparisons'");
  });
});

describe('the menu and the edit link', () => {
  it('lists Merger Comparisons right after Combine districts', () => {
    const lines = text('layouts/Base.astro').split('\n').map((l) => l.trim());
    const at = lines.indexOf("['/combiner/', 'Combine districts'],");
    expect(at).toBeGreaterThan(-1);
    expect(lines[at + 1]).toBe("['/model/merger-comparisons/', 'Merger Comparisons'],");
  });
  it('maps the page to its source file', () => {
    expect(text('lib/suggest-edit.ts')).toContain("'/model/merger-comparisons/': `${PAGES}/model/merger-comparisons.astro`");
  });
  it('is on the accessibility list with a group in the address', () => {
    expect(readFileSync(join(SRC, '..', '..', 'scripts', 'a11y-check.mjs'), 'utf8')).toContain("'/model/merger-comparisons/?group=2',");
  });
});

describe('mergerComparisonHref', () => {
  const data = { groupings: [1, 2, 3, 4, 5, 7, 8, 9, 10, 11, 12, 13, 14, 15, 17, 18, 19, 20].map((number) => ({ number, name: '', members: [] })) } as unknown as CombinerData;
  it('gives a link for the 18 committee groups and none for 6 and 16', () => {
    const got = Array.from({ length: 20 }, (_, i) => i + 1).filter((n) => mergerComparisonHref(n, data) !== null);
    expect(got).toHaveLength(18);
    expect(mergerComparisonHref(6, data)).toBeNull();
    expect(mergerComparisonHref(16, data)).toBeNull();
    expect(mergerComparisonHref(2, data)).toBe('/model/merger-comparisons/?group=2');
  });
  it('is used by the group page', () => {
    const g = text('pages/groupings/[number].astro');
    expect(g).toContain('mergerComparisonHref');
    expect(g).toContain('See what a merger could do to tax rates');
  });
});

describe.skipIf(!existsSync(join(DIST, 'model', 'merger-comparisons', 'index.html')))('the built page', () => {
  const html = (rel: string): string => readFileSync(join(DIST, rel), 'utf8');
  it('has 18 groups and the first option, and no glued words', () => {
    const built = html('model/merger-comparisons/index.html');
    const select = /<select id="merger-group"[\s\S]*?<\/select>/.exec(built)?.[0] ?? '';
    expect(select.split('<option').length - 1).toBe(19);
    expect(select).toContain('Pick a group');
    // The page's own text; the shared layout's footer is not this page's to fix.
    const main = /<main[\s\S]*?<\/main>/.exec(built)?.[0] ?? '';
    expect(main.length).toBeGreaterThan(1000);
    expect(gluedWords(main)).toEqual([]);
    // A sentence must not run into the link after it ("made.Read").
    expect(main.match(/[.,;:!?]<a\b/g) ?? []).toEqual([]);
  });
  it('group page 2 links to ?group=2, and group page 6 has no such link', () => {
    expect(html('groupings/2/index.html')).toContain('/model/merger-comparisons/?group=2');
    if (existsSync(join(DIST, 'groupings', '6', 'index.html'))) expect(html('groupings/6/index.html')).not.toContain('merger-comparisons/?group');
  });
});
