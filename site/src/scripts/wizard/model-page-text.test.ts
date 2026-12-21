import { describe, expect, it } from 'vitest';

import { inlineFoundationCard, modelPageText } from './model-page-text.ts';

/** The text the page-source tests read for /model/: the page with the shared card written in place. */
describe('modelPageText', () => {
  const page = modelPageText();

  it('writes the card in place of <FoundationCard />, once, with /model/’s ids and words', () => {
    expect(page).not.toContain('<FoundationCard');
    expect(page.split('<div id="foundation-card" class="foundation-card" hidden>')).toHaveLength(2);
    for (const id of ['fy2025-spending', 'foundation-rate', 'foundation-yield', 'foundation-year']) {
      expect(page.split(`<input id="${id}"`), id).toHaveLength(2);
    }
    expect(page).toContain('<dt>Your rate as billed today</dt><dd data-card-today>');
    expect(page).toContain('<th scope="col">Your rate as billed, an assumption</th>');
    // The year table's payment column says "at least" only where it holds: the floor could make
    // the 2031 to 2033 payments lower (owner decision F3(a)), so the note under the table says which years.
    expect(page).toContain('<th scope="col">Payment from the State</th>');
    expect(page).not.toContain('Payment from the State, at least');
    expect(page).toContain(
      '<p class="foundation-small">The 2030 and 2034 payments are at least this much. The 2031 to 2033 payments could be lower if the floor for a district whose students fell by a lot applies in 2030.</p>',
    );
    expect(page).toContain(`<label for="fy2025-spending">Your district's education spending in FY2025 ($)</label>`);
    const card = page.slice(page.indexOf('<div id="foundation-card"'), page.indexOf('data-card-cap></p>'));
    expect(card).not.toMatch(/<slot\b|\{\w+\}/);
  });

  it('stops on a card prop with no default, or a page without exactly one card', () => {
    const card = "---\nconst { id = 'a', other } = Astro.props;\n---\n<div id={id}>{other}</div>\n";
    expect(() => inlineFoundationCard('<FoundationCard />', card)).toThrow(/no default/);
    const ok = "---\nconst {\n  id = 'a',\n} = Astro.props;\n---\n<div id={id}></div>\n";
    expect(inlineFoundationCard('x <FoundationCard /> y', ok)).toBe('x <div id="a"></div> y');
    expect(() => inlineFoundationCard('no card', ok)).toThrow(/one <FoundationCard/);
    expect(() => inlineFoundationCard('<FoundationCard /> <FoundationCard></FoundationCard>', ok)).toThrow(/one <FoundationCard/);
  });

  it('puts a child passed by slot name in that slot’s place, and leaves other slots at their fallback', () => {
    const card = "---\nconst {\n  id = 'a',\n} = Astro.props;\n---\n<div id={id}><slot name=\"towns\"></slot><slot name=\"x\">X</slot></div>\n";
    const use = 'p <FoundationCard>\n  {/* a note */}\n  <div slot="towns" data-n hidden></div>\n</FoundationCard> q';
    expect(inlineFoundationCard(use, card)).toBe('p <div id="a"><div data-n hidden></div>X</div> q');
    expect(inlineFoundationCard('<FoundationCard />', card)).toBe('<div id="a">X</div>');
  });

  it('writes the shared-town note holder right after the two rates on /model/', () => {
    const rates = page.indexOf('<dd data-card-foundation></dd>');
    const holder = page.indexOf('<div data-shared-town-note hidden></div>');
    expect(rates).toBeGreaterThan(0);
    expect(holder).toBeGreaterThan(rates);
    expect(holder).toBeLessThan(page.indexOf('data-math="compare"'));
  });
});
