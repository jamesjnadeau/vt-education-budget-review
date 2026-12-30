/**
 * Source-text pins for the Download Excel buttons' markup and styling (the page cannot run in node).
 * The built pages are checked in wizard/built-model-pages.test.ts.
 */
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { describe, expect, it } from 'vitest';

const SRC = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const read = (path: string): string => readFileSync(join(SRC, path), 'utf8');

const page = read('components/ModelWizardPage.astro');

/** One step panel's source text: from its `<section … data-step="id">` to its `</section>`. */
function panel(id: string): string {
  const start = page.indexOf(`data-step="${id}">`);
  expect(start, id).toBeGreaterThanOrEqual(0);
  return page.slice(start, page.indexOf('</section>', start));
}

const count = (text: string, re: RegExp): number => text.match(re)?.length ?? 0;

describe('the Download Excel markup', () => {
  for (const [id, which] of [['result', 'result'], ['compare', 'compare']] as const) {
    it(`the ${id} panel holds one button and one status line`, () => {
      const p = panel(id);
      expect(count(p, /\sdata-excel="/g)).toBe(1);
      expect(count(p, /\sdata-excel="(\w+)"/g)).toBe(1);
      expect(p).toContain(`data-excel="${which}"`);
      expect(p).toContain(`id="excel-${which}"`);
      expect(p).toContain(`aria-describedby="excel-${which}-status"`);
      expect(count(p, /class="excel-status"/g)).toBe(1);
      expect(p).toContain(`id="excel-${which}-status"`);
      expect(p).toMatch(/role="status"/);
      expect(p).toContain('>Download Excel</button>');
    });

    it(`the ${id} panel's h2 stays inside it with tabindex -1, in the head`, () => {
      const p = panel(id);
      expect(p).toMatch(/<div class="excel-head">\s*<h2 tabindex="-1">/);
      expect(count(p, /<h2\b/g)).toBe(1);
    });
  }

  it('/model/ has both ids and /model/foundation/ gets the compare one only (the Result panel is not on it)', () => {
    expect(count(page, /id="excel-result"/g)).toBe(1);
    expect(count(page, /id="excel-compare"/g)).toBe(1);
    expect(panel('result')).not.toContain('excel-compare');
    expect(panel('compare')).not.toContain('excel-result');
    // The Result panel only renders where the page has the step.
    expect(page).toMatch(/\{hasStep\('result'\) && \(\s*<section[^>]*data-step="result"/);
  });

  it('does not use ResultsActions', () => {
    expect(page).not.toMatch(/ResultsActions|results-actions\.css/);
  });
});

describe('the styles and the script', () => {
  it('the page imports model-excel.css', () => {
    expect(page).toContain("import '../styles/model-excel.css';");
    expect(count(page, /model-excel\.css/g)).toBe(1);
  });

  it('model-excel.css styles the head and the button, and hides both in print', () => {
    const css = read('styles/model-excel.css');
    expect(css).toMatch(/\.excel-head\s*\{[^}]*display:\s*flex/);
    expect(css).toMatch(/\.excel-head\s*\{[^}]*justify-content:\s*space-between/);
    expect(css).toMatch(/\.excel-head\s*\{[^}]*flex-wrap:\s*wrap/);
    expect(css).toMatch(/\.excel-head\s+h2\s*\{[^}]*margin-top:\s*0/);
    expect(css).toMatch(/\.excel-button:hover/);
    expect(css).toMatch(/@media print\s*\{[^}]*\.excel-button[^}]*\.excel-status[^}]*display:\s*none/);
  });

  it('wizard.css and CombinerWizardPage.astro have no excel', () => {
    expect(read('styles/wizard.css')).not.toMatch(/excel/i);
    expect(read('components/CombinerWizardPage.astro')).not.toMatch(/excel/i);
  });

  it('the page script loads excel-actions on both pages, beside the foundation-only line', () => {
    expect(page).toContain("if (root) void import('../scripts/report/excel-actions.ts').then((m) => m.attachExcelActions(root, tool));");
    expect(page).toContain("void import('../scripts/report/foundation-actions.ts').then((m) => m.attachFoundationActions(root, tool))");
    expect(page).not.toMatch(/import\s[^;\n]*workbook\/(build|write-xlsx)/);
  });

  it('excel-actions.ts has no static import of build.ts or write-xlsx.ts', () => {
    const src = read('scripts/report/excel-actions.ts');
    expect(src).not.toMatch(/^\s*import\s[^;]*['"][^'"]*workbook\/(build|write-xlsx)(\.ts)?['"]/m);
    expect(src).not.toMatch(/^\s*export\s[^;]*from\s+['"][^'"]*workbook\/(build|write-xlsx)(\.ts)?['"]/m);
  });
});
