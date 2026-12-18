import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { describe, expect, it } from 'vitest';

/**
 * Source-text checks for the parts of the focus change no DOM-less test can run:
 * the stylesheet and the page script's listeners. (The behaviour was walked in a browser.)
 */
const HERE = dirname(fileURLToPath(import.meta.url));
const css = readFileSync(join(HERE, '..', '..', 'styles', 'wizard.css'), 'utf8');
const script = readFileSync(join(HERE, 'model-page.ts'), 'utf8');

/** The body of the first rule whose selector is exactly `selector`. */
function ruleBody(text: string, selector: string): string {
  const at = text.indexOf(`${selector} {`);
  expect(at, `rule ${selector}`).toBeGreaterThanOrEqual(0);
  return text.slice(text.indexOf('{', at) + 1, text.indexOf('}', at));
}

describe('the "Show me all the math steps" link', () => {
  it('is not turned into a green button by the site-wide button hover', () => {
    // global.css gives every button:hover a dark green fill; blue link text on it reads at about 1.4 to 1.
    const body = ruleBody(css, '.wizard-more-btn:hover');
    expect(body).toContain('background: none');
    expect(body).toContain('border-color: transparent');
  });
});

describe('the line from a box to its rows stays on the right rows', () => {
  it('is drawn again when a row opens or closes "In legal words", which moves the rows below it', () => {
    // `toggle` does not bubble, so it is heard in the capture phase.
    expect(script).toMatch(/addEventListener\('toggle', queueLines, true\)/);
  });
});

describe('printing a narrowed math box', () => {
  const printBlock = css.slice(css.indexOf('@media print'));

  it('prints no line, which would sit where the rows were on screen', () => {
    expect(ruleBody(printBlock, '.wizard-lines')).toContain('display: none');
  });

  it('prints every row, because the link that brings them back does nothing on paper', () => {
    const at = script.indexOf("'beforeprint'");
    expect(at, 'a beforeprint listener').toBeGreaterThan(0);
    const handler = script.slice(at, script.indexOf('});', at));
    expect(handler).toContain('selection = null');
    expect(handler).toContain('drawMath()');
  });
});
