import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { describe, expect, it } from 'vitest';

/** The tips controls row: the component's source text, its place on both wizard pages, and the print rule. */
const HERE = dirname(fileURLToPath(import.meta.url));
const SRC = join(HERE, '..', '..');
const read = (...p: string[]) => readFileSync(join(SRC, ...p), 'utf8');

const tips = read('components', 'WizardTips.astro');
const css = read('styles', 'wizard.css');

describe('WizardTips placement', () => {
  for (const name of ['ModelWizardPage.astro', 'CombinerWizardPage.astro']) {
    it(`${name} has <WizardTips exactly once, between data-wizard and data-wizard-bar`, () => {
      const src = read('components', name);
      expect(src.split('<WizardTips').length - 1).toBe(1);
      const root = src.indexOf('<div class="wizard" data-wizard');
      const at = src.indexOf('<WizardTips');
      const bar = src.indexOf('data-wizard-bar');
      expect(root).toBeGreaterThan(-1);
      expect(at).toBeGreaterThan(root);
      expect(bar).toBeGreaterThan(at);
    });
  }
});

describe('WizardTips.astro markup', () => {
  it('has the hidden row, the tour button, the switch and the hidden offer', () => {
    for (const s of [
      'data-wizard-tips hidden',
      'data-tips-tour',
      'data-tips-switch',
      'aria-pressed="false"',
      'data-tips-offer hidden',
      'data-tips-offer-yes',
      'data-tips-offer-no',
      'Show me around',
      'Tips: off',
    ]) {
      expect(tips).toContain(s);
    }
  });
  it('adds no id attributes', () => {
    expect(tips).not.toContain('id="');
  });
  it('never uses the word what-if', () => {
    expect(tips.toLowerCase()).not.toContain('what-if');
  });
});

/** The declarations of the first rule whose selector is exactly `selector`. */
function rule(selector: string): string {
  const esc = selector.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const m = new RegExp(`(?:^|\\})\\s*${esc}\\s*\\{([^}]*)\\}`, 'm').exec(css);
  expect(m, `rule ${selector}`).not.toBeNull();
  return m![1]!;
}

describe('wizard.css tips rules', () => {
  it('the marker is accent on surface, and hover stays accent on accent-soft', () => {
    const marker = rule('.wizard-tip-marker');
    expect(marker).toContain('background: var(--surface)');
    expect(marker).toMatch(/\n\s*color: var\(--accent\);/);
    expect(marker).not.toContain('--accent-text');
    const hover = rule('.wizard-tip-marker:hover');
    expect(hover).toContain('background: var(--accent-soft)');
    expect(hover).toMatch(/\n\s*color: var\(--accent\);/);
  });
  it('the marker is at least 24 by 24 px', () => {
    const marker = rule('.wizard-tip-marker');
    expect(marker).toContain('min-width: 24px');
    expect(marker).toContain('min-height: 24px');
  });
  it('the popover is capped in width and inherits the font', () => {
    const pop = rule('.driver-popover.vtsb-tip');
    expect(pop).toContain('max-width: min(22rem, calc(100vw - 2rem))');
    expect(pop).toContain('font: inherit');
  });
});

describe('wizard.css print rule', () => {
  it('hides the tips row and the markers on paper', () => {
    const start = css.indexOf('@media print');
    expect(start).toBeGreaterThan(-1);
    const block = css.slice(start);
    const m = /([^{}]*\.wizard-tips[^{}]*\.wizard-tip-marker[^{}]*|[^{}]*\.wizard-tip-marker[^{}]*\.wizard-tips[^{}]*)\{([^}]*)\}/.exec(block);
    expect(m).not.toBeNull();
    expect(m![2]).toContain('display: none');
    // The popover and its overlay are not printed either.
    expect(m![1]).toContain('.driver-popover');
    expect(m![1]).toContain('.driver-overlay');
  });
});
