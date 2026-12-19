import { existsSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { describe, expect, it } from 'vitest';

const SITE = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
const read = (path: string): string => readFileSync(join(SITE, path), 'utf8');

const PAGES = [
  { file: 'src/pages/combiner/report/index.astro', page: 'combiner', built: 'dist/combiner/report/index.html' },
  { file: 'src/pages/model/foundation/report/index.astro', page: 'foundation_best_guess', built: 'dist/model/foundation/report/index.html' },
] as const;

describe('the report pages', () => {
  for (const { file, page } of PAGES) {
    it(`${page}: sends results_exported with report and print, naming only its own page`, () => {
      const src = read(file);
      const calls = [...src.matchAll(/\btrack\(([^)]*)\)/g)].map((m) => m[1] ?? '');
      expect(calls).toEqual([
        `'results_exported', { format: 'report' }, { page: '${page}' }`,
        `'results_exported', { format: 'print' }, { page: '${page}' }`,
      ]);
      expect(src.match(/\btrack\(/g)).toHaveLength(2);
      expect(src).toContain("styles/report.css';");
      expect(src).not.toMatch(/posthog/i);
      expect(src).toContain('window.print()');
      expect(src).toContain('id="report-print"');
      expect(src).toContain('id="report-body" aria-live="polite"');
      expect(src).toContain('<noscript>');
    });
  }

  it('prints on US Letter with page numbers, and leaves the print button and site chrome off paper', () => {
    const css = read('src/styles/report.css');
    expect(css).toContain('size: letter portrait');
    expect(css).toContain("counter(page)");
    expect(css).toContain("counter(pages)");
    const print = css.slice(css.indexOf('@media print'));
    for (const sel of ['.site-header', '.site-nav', '.skip-link', '.suggest-edit', '.site-footer', '.report-print', '.report-site-line']) expect(print, sel).toContain(sel);
    expect(print).toContain('display: none !important');
    expect(print).toContain('break-inside: avoid');
  });

  for (const { built, page } of PAGES) {
    it(`${page}: the built page says noindex and holds the working line`, (ctx) => {
      const path = join(SITE, built);
      if (!existsSync(path)) ctx.skip();
      const html = readFileSync(path, 'utf8');
      expect(html).toContain('<meta name="robots" content="noindex">');
      expect(html).toContain('Working out the numbers…');
      expect(html).toContain('@top-left');
      expect(html).not.toContain('posthog');
    });
  }
});
