import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { describe, expect, it } from 'vitest';

/**
 * Printing /combiner/. wizard.css (shared with /model/) prints every step one after another and
 * hides the step bar, Back / Next, the start cards and the town tabs. combiner.css (loaded only by
 * CombinerWizardPage.astro) adds the combiner's own print rules, so the /model/ pages' styles stay
 * as they are: each strip names the town it shows, and the lists used only to pick districts and
 * towns are left off the paper. The Result table and the step 9 card, which list the ticked
 * towns, print as they show.
 */

const STYLES = join(dirname(fileURLToPath(import.meta.url)), '..', 'styles');
const css = readFileSync(join(STYLES, 'combiner.css'), 'utf8');

/** The declarations of each rule inside combiner.css's `@media print`, by selector. */
function printRules(): Map<string, string[]> {
  const start = css.indexOf('@media print {');
  expect(start, '@media print').toBeGreaterThanOrEqual(0);
  // The block ends at the first line that is a lone closing brace.
  const end = css.indexOf('\n}', start);
  const block = css.slice(css.indexOf('{', start) + 1, end).replace(/\/\*[\s\S]*?\*\//g, '');
  const rules = new Map<string, string[]>();
  for (const m of block.matchAll(/([^{}]+)\{([^}]*)\}/g)) {
    const decls = (m[2] as string).split(';').map((d) => d.replace(/\s+/g, ' ').trim()).filter((d) => d !== '');
    for (const selector of (m[1] as string).split(',').map((s) => s.trim())) rules.set(selector, [...(rules.get(selector) ?? []), ...decls]);
  }
  return rules;
}

describe('printing /combiner/', () => {
  const print = printRules();

  it('names the town each strip and the step 9 card show: the open tab (or the select) prints, the others do not', () => {
    // More specific than wizard.css's `.wizard-tabs { display: none }`, so it wins in print.
    expect(print.get(".wizard[data-page='combiner'] .wizard-tabs:not([hidden])")).toContain('display: block');
    expect(print.get(".wizard[data-page='combiner'] .wizard-tab:not([aria-selected='true'])")).toContain('display: none');
  });

  it('leaves off the lists used only to pick: the group and union lists, the district search and list, the town checklist', () => {
    for (const selector of ['.combiner-chooser', '.combiner-pick-main', '.combiner-town-picker']) {
      expect(print.get(selector), selector).toContain('display: none');
    }
  });

  it('keeps on paper what the visitor picked and what came out: the group tray, the Result table, the card and its town table', () => {
    const hidden = [...print].filter(([, decls]) => decls.includes('display: none')).map(([selector]) => selector);
    for (const kept of ['combiner-tray', 'combiner-towns', 'combiner-result', 'foundation', 'combiner-compare-towns', 'wizard-panel']) {
      expect(hidden.filter((s) => s.includes(kept)), kept).toEqual([]);
    }
  });

  it('is in the combiner-only stylesheet, which only the combiner page loads', () => {
    const components = join(STYLES, '..', 'components');
    expect(readFileSync(join(components, 'CombinerWizardPage.astro'), 'utf8')).toContain("import '../styles/combiner.css';");
    expect(readFileSync(join(components, 'ModelWizardPage.astro'), 'utf8')).not.toContain('combiner.css');
  });
});
