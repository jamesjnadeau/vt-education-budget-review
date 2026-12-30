import { existsSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { describe, expect, it } from 'vitest';

import { OMISSION_FACTS } from '../foundation-card.ts';
import { rowId, rowNumbers } from '../small-school-rows.ts';
import { madeRowBoxIds } from '../small-school-rows-dom.test-support.ts';
import { stepSetFor } from './page-steps.ts';
import { WIZARD_STEPS } from './steps.ts';

/**
 * The two built wizard pages, read from `site/dist` (skipped until `npm run build` has made it):
 * `/model/` (every step) and `/model/foundation/` (every step but Result, with the Result panel's
 * parts in a hidden holder).
 */
const DIST = process.env.VT_DIST ?? join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..', 'dist');
const NEW_PAGE = join(DIST, 'model', 'foundation', 'index.html');
const OLD_PAGE = join(DIST, 'model', 'index.html');
// A build always has /model/; a build without the new page fails here rather than skipping.
const built = existsSync(OLD_PAGE);

// Whitespace runs read as one space, so a sentence the source wraps over two lines is still found.
const read = (file: string) => (existsSync(file) ? readFileSync(file, 'utf8').replace(/\s+/g, ' ') : '');
const fresh = read(NEW_PAGE);
const model = read(OLD_PAGE);

const FORM_IDS = WIZARD_STEPS.flatMap((s) => s.boxes);
/**
 * Small-school rows 2..10: not in the built HTML, made by the page script from the page's row
 * template (mounted here from each built page's HTML on a fake document, every row added).
 */
const MADE_ROW_IDS = rowNumbers().slice(1).flatMap((n) => [rowId('small-school-name', n), rowId('small-school-enrollment', n)]);
const madeIn = new Map<string, string[]>();
/** How many times a form box is in a built page's HTML: once, or never for a row the script makes from that page's template. */
const timesInHtml = (html: string, id: string): number => {
  if (!madeIn.has(html)) madeIn.set(html, madeRowBoxIds(html));
  return MADE_ROW_IDS.includes(id) && (madeIn.get(html) ?? []).includes(id) ? 0 : 1;
};
const HOLDER_IDS = ['summary', 'blockers', 'walkthrough'];

/** Where the `<div` that opens at `start` closes: the index just past its matching `</div>`. */
function divEnd(html: string, start: number): number {
  const tag = /<div\b|<\/div>/g;
  tag.lastIndex = start;
  let depth = 0;
  for (let m = tag.exec(html); m; m = tag.exec(html)) {
    depth += m[0] === '</div>' ? -1 : 1;
    if (depth === 0) return m.index + m[0].length;
  }
  throw new Error(`no closing </div> for the div at ${start}`);
}

/** Every step panel: its step id and where it starts and ends (panels hold no other section). */
function panels(html: string): { step: string; start: number; end: number; text: string }[] {
  return [...html.matchAll(/<section\b[^>]*\sdata-wizard-panel(?=[\s>])[^>]*>/g)].map((m) => {
    const start = m.index ?? -1;
    const end = html.indexOf('</section>', start) + '</section>'.length;
    return { step: /\sdata-step="([^"]+)"/.exec(m[0])?.[1] ?? '', start, end, text: html.slice(start, end) };
  });
}

/** Every element with the `data-wizard-panel` attribute, of any tag. */
const panelMarks = (html: string) => html.match(/\sdata-wizard-panel(?=[\s>=])/g)?.length ?? 0;

/** Every `id="…"` attribute, in order, repeats kept. */
const ids = (html: string) => [...html.matchAll(/\sid="([^"]+)"/g)].map((m) => m[1] as string);

/** The holder: the div whose class is `result-holder`, or null. */
function holder(html: string): { start: number; end: number; open: string; text: string } | null {
  const m = /<div\b[^>]*\sclass="result-holder"[^>]*>/.exec(html);
  if (!m) return null;
  const start = m.index;
  const end = divEnd(html, start);
  return { start, end, open: m[0], text: html.slice(start, end) };
}

/** The `[data-wizard]` element's opening tag. */
const wizardTag = (html: string) => /<div\b[^>]*\sdata-wizard(?=[\s>])[^>]*>/.exec(html)?.[0] ?? '';

/** The page's words as a reader sees them: no scripts, no comments, no tags, entities decoded. */
function visibleText(html: string): string {
  return html
    .replace(/<script\b[\s\S]*?<\/script>/g, ' ')
    .replace(/<style\b[\s\S]*?<\/style>/g, ' ')
    .replace(/<!--[\s\S]*?-->/g, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&#x27;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&amp;/g, '&')
    .replace(/\s+/g, ' ');
}

/** Where a piece of text starts in the page; fails the test if it is missing. */
function at(html: string, needle: string): number {
  const i = html.indexOf(needle);
  expect(i, needle).toBeGreaterThanOrEqual(0);
  return i;
}

/** The fallback text of the three slots, as `/model/` shows it. */
const FALLBACK = {
  intro: 'See every step of the math behind a district',
  assumptions: 'The guesses this what-if starts with',
  merger: 'When schools combine',
  limits: 'It does not rank what-ifs',
};

/** One distinctive sentence from each of the new page's three slots. */
const NEW_TEXT = {
  intro: 'This page is our best guess at how the new way of paying for schools might work',
  assumptions: 'The table below lists the starting guesses behind these numbers',
  limits: 'This page will not tell you what your tax bill will be',
};

describe.skipIf(!built)('the built Foundation Formula Best Guess page', () => {
  it('has seven step panels, in the order of its step set, and no Result panel', () => {
    const order = panels(fresh).map((p) => p.step);
    expect(order).toEqual(stepSetFor('foundation_best_guess').ids);
    expect(order).toHaveLength(7);
    expect(order).not.toContain('result');
    expect(fresh).not.toContain('data-step="result"');
    // The shell counts every [data-wizard-panel]: seven, one per step.
    expect(panelMarks(fresh)).toBe(7);
  });

  it('names its own page on the wizard', () => {
    expect(wizardTag(fresh)).toMatch(/\sdata-page="foundation_best_guess"/);
  });

  it('keeps the Result parts in a hidden holder, outside every panel and outside the stage, with no math box', () => {
    const h = holder(fresh);
    expect(h).not.toBeNull();
    expect(h!.open).toMatch(/^<div\b[^>]*\shidden(?=[\s>=])/);
    expect(h!.text).not.toContain('data-wizard-panel');
    expect(h!.text).not.toContain('data-math');
    for (const id of HOLDER_IDS) expect(h!.text, id).toMatch(new RegExp(`\\sid="${id}"`));
    for (const p of panels(fresh)) {
      expect(h!.start < p.start || h!.start > p.end, `holder outside ${p.step}`).toBe(true);
    }
    const stage = at(fresh, 'data-wizard-stage');
    const stageStart = fresh.lastIndexOf('<div', stage);
    // At or after the stage's end (divEnd is the index just past the stage's `</div>`).
    expect(h!.start).toBeGreaterThanOrEqual(divEnd(fresh, stageStart));
    // Still inside the wizard, so its parts are where the model tool looks for them.
    const wizard = at(fresh, wizardTag(fresh));
    expect(h!.start).toBeGreaterThan(wizard);
    expect(h!.end).toBeLessThan(divEnd(fresh, wizard));
  });

  it('has no Copy shareable link button and no look-ahead line (the button is a later PR)', () => {
    expect(ids(fresh)).not.toContain('share-link');
    expect(ids(fresh)).not.toContain('share-status');
    expect(fresh).not.toContain('Want to look ahead?');
    expect(ids(fresh)).toContain('foundation-report-open');
  });

  it('has every id once, every form box once, and the sources and assumptions lists once', () => {
    const all = ids(fresh);
    expect(all.filter((id, i) => all.indexOf(id) !== i)).toEqual([]);
    for (const id of [...FORM_IDS, 'citations', 'assumptions', 'foundation-card']) {
      // Small-school rows 2..10 are made by the page script from the row template (not in the HTML).
      expect(all.filter((x) => x === id), id).toHaveLength(timesInHtml(fresh, id));
    }
  });

  it('asks for the same boxes on the sparse step as /model/ does', () => {
    const sparse = (html: string) => panels(html).find((p) => p.step === 'sparse_small')?.text ?? '';
    const boxes = ['density', 'small-school-name', 'small-school-enrollment', 'prior-year-membership'];
    for (const id of boxes) expect(ids(sparse(fresh)), id).toContain(id);
    expect(ids(sparse(fresh))).toEqual(ids(sparse(model)));
  });

  it('is called Foundation Formula Best Guess in its h1 and its title', () => {
    expect(/<h1\b[^>]*>([^<]*)<\/h1>/.exec(fresh)?.[1]).toContain('Foundation Formula Best Guess');
    expect(/<title>([^<]*)<\/title>/.exec(fresh)?.[1]).toContain('Foundation Formula Best Guess');
  });

  it('never says "savings" or "saving"', () => {
    expect(visibleText(fresh)).not.toMatch(/saving/i);
  });

  it("shows its own three slots, each in its own place, and none of /model/'s fallback text", () => {
    const text = visibleText(fresh);
    for (const [slot, phrase] of Object.entries(FALLBACK)) expect(text, slot).not.toContain(phrase);
    // Each slot's words land where that slot is: a wrong slot name would drop them or show the fallback.
    const intro = at(fresh, NEW_TEXT.intro);
    expect(intro).toBeGreaterThan(at(fresh, '<summary>About this tool</summary>'));
    expect(intro).toBeLessThan(at(fresh, 'data-wizard-bar'));
    const assumed = at(fresh, NEW_TEXT.assumptions);
    expect(assumed).toBeGreaterThan(at(fresh, '<h2>What we assumed</h2>'));
    expect(assumed).toBeLessThan(at(fresh, 'id="assumptions"'));
    const limits = at(fresh, NEW_TEXT.limits);
    expect(limits).toBeGreaterThan(at(fresh, '<h2>What this tool will not do</h2>'));
  });

  it('says it is a best guess, not law yet, that leaves a lot out, and links to /model/ for today', () => {
    const intro = fresh.slice(at(fresh, '<summary>About this tool</summary>'), at(fresh, 'data-wizard-bar'));
    const words = visibleText(intro);
    expect(words).toMatch(/best guess/);
    expect(words).toMatch(/not law yet/);
    expect(words).toMatch(/leaves a lot out/);
    expect(intro).toMatch(/<a href="\/model\/">Funding &amp; Taxes<\/a>/);
    expect(intro).not.toMatch(/merg|combin/i);
  });

  it('lists what the card leaves out exactly once', () => {
    const text = visibleText(fresh);
    for (const o of OMISSION_FACTS) expect(text.split(o.text), o.text).toHaveLength(2);
  });
});

describe.skipIf(!built)('the built /model/ page, beside the new one', () => {
  it('still has eight step panels, Result among them, and no holder', () => {
    expect(panels(model).map((p) => p.step)).toEqual(WIZARD_STEPS.map((s) => s.id));
    expect(panelMarks(model)).toBe(8);
    expect(holder(model)).toBeNull();
    const result = panels(model).find((p) => p.step === 'result')?.text ?? '';
    for (const id of [...HOLDER_IDS, 'share-link']) expect(ids(result), id).toContain(id);
  });

  it('names its own page on the wizard', () => {
    expect(wizardTag(model)).toMatch(/\sdata-page="funding_taxes"/);
  });

  it('keeps every id once', () => {
    const all = ids(model);
    expect(all.filter((id, i) => all.indexOf(id) !== i)).toEqual([]);
    // Small-school rows 2..10 are made by the page script from the row template (not in the HTML).
    for (const id of FORM_IDS) expect(all.filter((x) => x === id), id).toHaveLength(timesInHtml(model, id));
  });

  it("still shows its own slot text, and none of the new page's", () => {
    const text = visibleText(model);
    for (const [slot, phrase] of Object.entries(FALLBACK)) expect(text, slot).toContain(phrase);
    for (const [slot, phrase] of Object.entries(NEW_TEXT)) expect(text, slot).not.toContain(phrase);
  });

  it('lists what the card leaves out exactly once', () => {
    const text = visibleText(model);
    for (const o of OMISSION_FACTS) expect(text.split(o.text), o.text).toHaveLength(2);
  });
});

describe.skipIf(!built)('the Modeling menu', () => {
  it('lists the new page right after /model/', () => {
    expect(fresh).toMatch(/<a href="\/model\/">[^<]*<\/a>\s*<a href="\/model\/foundation\/">Foundation Formula Best Guess<\/a>/);
  });
});

const COMBINER_PAGE = join(DIST, 'combiner', 'index.html');
const combinerHtml = read(COMBINER_PAGE);
/** How many elements carry this id. */
const idCount = (html: string, id: string) => ids(html).filter((x) => x === id).length;

describe.skipIf(!built)('the Download Excel buttons', () => {
  it('/model/ has both, once each, each in its own panel with its h2 still inside', () => {
    expect(idCount(model, 'excel-result')).toBe(1);
    expect(idCount(model, 'excel-compare')).toBe(1);
    expect(idCount(model, 'excel-result-status')).toBe(1);
    expect(idCount(model, 'excel-compare-status')).toBe(1);
    for (const step of ['result', 'compare']) {
      const p = panels(model).find((x) => x.step === step);
      expect(p?.text, step).toContain(`id="excel-${step}"`);
      expect(p?.text, step).toMatch(/<h2\b[^>]*\stabindex="-1"/);
    }
  });

  it('/model/foundation/ has the compare one once and no Result one', () => {
    expect(idCount(fresh, 'excel-compare')).toBe(1);
    expect(idCount(fresh, 'excel-compare-status')).toBe(1);
    expect(fresh).not.toContain('excel-result');
  });

  it('/combiner/ has neither', () => {
    expect(combinerHtml).not.toBe('');
    expect(combinerHtml).not.toContain('excel-result');
    expect(combinerHtml).not.toContain('excel-compare');
  });
});
