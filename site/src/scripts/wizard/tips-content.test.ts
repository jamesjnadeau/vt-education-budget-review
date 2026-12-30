import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import type { PageId } from '../../lib/track.ts';
import { COMBINER_STEPS } from '../combiner-steps.ts';
import { stepSetFor } from './page-steps.ts';
import { canShow, markersFor, tourFor, type Tip } from './tips-content.ts';

const read = (rel: string): string => readFileSync(new URL(rel, import.meta.url), 'utf8');

const PAGES: ReadonlyArray<{ page: PageId; ids: string[] }> = [
  { page: 'funding_taxes', ids: stepSetFor('funding_taxes').steps.map((s) => s.id) },
  { page: 'foundation_best_guess', ids: stepSetFor('foundation_best_guess').steps.map((s) => s.id) },
  { page: 'combiner', ids: COMBINER_STEPS.map((s) => s.id) },
];

const allTips = (): Array<{ page: PageId; step: string; tip: Tip }> =>
  PAGES.flatMap(({ page, ids }) => ids.flatMap((step) => tourFor(page, step).map((tip) => ({ page, step, tip }))));

describe('the step lists the tips walk', () => {
  it('counts 8, 7 and 9 steps', () => {
    expect(PAGES.map((p) => p.ids.length)).toEqual([8, 7, 9]);
  });
});

describe('tour content', () => {
  it('gives every step of each page a tour of 4 to 6 tips', () => {
    for (const { page, ids } of PAGES) {
      for (const step of ids) {
        const n = tourFor(page, step).length;
        expect(n, `${page}/${step}`).toBeGreaterThanOrEqual(4);
        expect(n, `${page}/${step}`).toBeLessThanOrEqual(6);
      }
    }
  });

  it('gives an unknown step an empty tour', () => {
    expect(tourFor('combiner', 'nope')).toEqual([]);
    expect(markersFor('combiner', 'nope')).toEqual([]);
  });

  it('uses keys unique within a step, and every marker key names a tip of its step', () => {
    for (const { page, ids } of PAGES) {
      for (const step of ids) {
        const tour = tourFor(page, step);
        const keys = tour.map((t) => t.key);
        expect(new Set(keys).size, `${page}/${step}`).toBe(keys.length);
        const markers = markersFor(page, step);
        expect(markers.length, `${page}/${step}`).toBeGreaterThan(0);
        for (const m of markers) {
          const tip = tour.find((t) => t.key === m.key);
          expect(tip, `${page}/${step}/${m.key}`).toBeDefined();
          expect(m.selector).toBe(tip?.selector);
          expect(m.label.trim()).not.toBe('');
        }
      }
    }
  });

  it('pins the order of keys in each step', () => {
    const middle = ['ask', 'boxes', 'math', 'legend', 'help', 'next'];
    for (const page of ['funding_taxes', 'foundation_best_guess', 'combiner'] as const) {
      for (const step of ['students', 'extra_weight', 'sparse_small', 'spending_town', 'state_figure']) {
        expect(tourFor(page, step).map((t) => t.key), `${page}/${step}`).toEqual(middle);
      }
    }
    for (const page of ['funding_taxes', 'foundation_best_guess'] as const) {
      expect(tourFor(page, 'start').map((t) => t.key)).toEqual(['ask', 'cards', 'year', 'after']);
      expect(tourFor(page, 'compare').map((t) => t.key)).toEqual(['year', 'boxes', 'math', 'about', 'contact']);
    }
    expect(tourFor('funding_taxes', 'result').map((t) => t.key)).toEqual(['math', 'summary', 'blockers', 'share', 'download', 'help']);
    expect(tourFor('combiner', 'start').map((t) => t.key)).toEqual(['ask', 'cards', 'year', 'after']);
    expect(tourFor('combiner', 'districts').map((t) => t.key)).toEqual(['ask', 'search', 'list', 'tray', 'next']);
    expect(tourFor('combiner', 'result').map((t) => t.key)).toEqual(['math', 'towns', 'share', 'help']);
    expect(tourFor('combiner', 'compare').map((t) => t.key)).toEqual(['year', 'boxes', 'math', 'about', 'contact']);
  });

  it('pins the markers', () => {
    const keysOf = (page: PageId, step: string) => markersFor(page, step).map((m) => m.key);
    for (const page of ['funding_taxes', 'foundation_best_guess', 'combiner'] as const) {
      for (const step of ['students', 'extra_weight', 'sparse_small', 'spending_town', 'state_figure']) {
        expect(keysOf(page, step)).toEqual(['boxes', 'math']);
      }
      expect(keysOf(page, 'start')).toEqual(['cards']);
      expect(keysOf(page, 'compare')).toEqual(['math']);
    }
    expect(keysOf('funding_taxes', 'result')).toEqual(['math']);
    expect(keysOf('combiner', 'result')).toEqual(['math']);
    expect(keysOf('combiner', 'districts')).toEqual(['tray']);
  });

  it('marks only the next tip as absolute, plus the page-level help tips', () => {
    const abs = allTips()
      .filter((x) => x.tip.absolute)
      .map((x) => x.tip.key);
    expect(new Set(abs)).toEqual(new Set(['next', 'about', 'contact']));
    for (const { tip } of allTips()) {
      if (tip.key === 'next') expect(tip).toMatchObject({ selector: '.wizard-foot', absolute: true });
      if (tip.absolute !== undefined) expect(tip.absolute).toBe(true);
    }
    // A relative tip never names the wizard foot (it is outside the panel).
    for (const { tip } of allTips()) if (!tip.absolute) expect(tip.selector).not.toContain('wizard-foot');
  });

  it('puts the shared column tips in one place, reused by key', () => {
    const a = tourFor('funding_taxes', 'students');
    const b = tourFor('combiner', 'state_figure');
    for (const key of ['boxes', 'math', 'legend', 'help', 'next']) {
      expect(a.find((t) => t.key === key)).toEqual(b.find((t) => t.key === key));
    }
    expect(a[0]?.text).not.toBe(b[0]?.text);
  });

  it('keeps the help tip naming "In legal words" and the "Why" notes', () => {
    const help = tourFor('funding_taxes', 'students').find((t) => t.key === 'help');
    expect(help?.text).toContain('In legal words');
    expect(help?.text).toContain('Why');
  });

  it('leaves out the guide-page link until #218 lands, and names the contact page', () => {
    const joined = allTips()
      .map((x) => `${x.tip.selector} ${x.tip.text}`)
      .join('\n');
    expect(joined).not.toContain('how-to');
    const contact = tourFor('combiner', 'compare').find((t) => t.key === 'contact');
    expect(contact?.selector).toContain('/who-made-this/');
    const about = tourFor('combiner', 'compare').find((t) => t.key === 'about');
    expect(about?.text).toContain('About this tool');
  });
});

describe('tip selectors', () => {
  const MODEL_SRC = [read('../../components/ModelWizardPage.astro'), read('../../components/FoundationCard.astro'), read('../../layouts/Base.astro')].join('\n');
  const COMBINER_SRC = [
    read('../../components/CombinerWizardPage.astro'),
    read('../../components/FoundationCard.astro'),
    read('../../components/ResultsActions.astro'),
    read('../../layouts/Base.astro'),
  ].join('\n');
  // Pieces the page draws at run time: the file that makes them.
  const PRODUCERS: Record<string, string> = {
    'wizard-legend': read('./math-view.ts'),
    'combiner-towns': read('../combiner-tool.ts'),
  };
  const word = (name: string) => new RegExp(`(?<![\\w-])${name}(?![\\w-])`);

  it('points only at selectors that exist in the page markup', () => {
    for (const { page, step, tip } of allTips()) {
      const src = page === 'combiner' ? COMBINER_SRC : MODEL_SRC;
      const where = `${page}/${step}/${tip.key} ${tip.selector}`;
      const tokens = [...tip.selector.matchAll(/([.#])([A-Za-z][\w-]*)/g)].map((m) => m[2] as string);
      expect(tokens.length + (tip.selector.includes('[') ? 1 : 0), where).toBeGreaterThan(0);
      for (const name of tokens) {
        const hay = PRODUCERS[name] ?? src;
        expect(word(name).test(hay), `${where}: ${name}`).toBe(true);
      }
      for (const m of tip.selector.matchAll(/\[([\w-]+)(?:[~^$*|]?=("?)([^\]"]+)\2)?\]/g)) {
        const attr = m[1] as string;
        expect(src.includes(attr), `${where}: [${attr}]`).toBe(true);
        if (m[3] !== undefined && m[1] !== 'href') expect(src.includes(m[3]), `${where}: ${m[3]}`).toBe(true);
      }
    }
  });

  it('never points at a form field', () => {
    for (const { tip } of allTips()) {
      expect(tip.selector, tip.key).not.toMatch(/(^|[\s>+~,])(input|select|textarea)\b/i);
    }
    expect(tourFor('combiner', 'districts').find((t) => t.key === 'search')?.selector).toBe('label[for="combiner-search"]');
  });

  it('points the compare year tip at the slider wrapper, not its input', () => {
    for (const page of ['funding_taxes', 'foundation_best_guess', 'combiner'] as const) {
      expect(tourFor(page, 'compare').find((t) => t.key === 'year')?.selector).toBe('.foundation-year');
    }
  });

  it('gives only real sides', () => {
    for (const { tip } of allTips()) if (tip.side !== undefined) expect(['top', 'right', 'bottom', 'left']).toContain(tip.side);
  });
});

describe('tip copy', () => {
  it('keeps tip copy plain', () => {
    for (const { page, step, tip } of allTips()) {
      const where = `${page}/${step}/${tip.key}`;
      for (const sentence of tip.text.split(/[.!?]+(?:\s+|$)/)) {
        const words = sentence.trim().split(/\s+/).filter(Boolean);
        expect(words.length, `${where}: ${sentence}`).toBeLessThanOrEqual(22);
      }
      expect(tip.text, where).not.toMatch(/what-if/i);
      expect(tip.text, where).not.toMatch(/\b(town|ud|su)\/[a-z]/);
      expect(tip.text, where).not.toMatch(/\bnode\b|\bengine\b/);
      expect(tip.title, where).not.toMatch(/what-if/i);
      expect(tip.title.trim().split(/\s+/).length, `${where}: ${tip.title}`).toBeLessThanOrEqual(4);
      expect(tip.title.trim(), where).not.toBe('');
      expect(tip.text.trim(), where).not.toBe('');
    }
  });

  it('uses curly apostrophes, not straight ones', () => {
    for (const { tip } of allTips()) expect(`${tip.title} ${tip.text}`).not.toContain("'");
  });

  it('titles the first tip of a middle step "This step"', () => {
    expect(tourFor('combiner', 'students')[0]).toMatchObject({ key: 'ask', title: 'This step', selector: '.wizard-ask' });
  });

  it('says what happens after a pick on each Start step', () => {
    const after = (page: PageId) => tourFor(page, 'start').find((t) => t.key === 'after');
    expect(after('funding_taxes')?.text).toContain('next step opens by itself');
    expect(after('foundation_best_guess')?.text).toContain('next step opens by itself');
    expect(after('combiner')?.text).toMatch(/fills? in/);
    expect(after('combiner')?.text).toMatch(/next step/);
    expect(after('combiner')?.selector).toBe('.wizard-cards');
  });

  it('says Next waits for two districts that can be combined', () => {
    const next = tourFor('combiner', 'districts').find((t) => t.key === 'next');
    expect(next?.text).toMatch(/two districts that can be combined/);
  });
});

describe('canShow', () => {
  const ok = { offsetParent: {}, textContent: 'Some words', tagName: 'DIV', position: 'static' };
  it('rejects null', () => expect(canShow(null)).toBe(false));
  it('rejects a hidden element (no offsetParent, not fixed)', () => {
    expect(canShow({ ...ok, offsetParent: null, position: 'static' })).toBe(false);
  });
  it('accepts a fixed element with no offsetParent', () => {
    expect(canShow({ ...ok, offsetParent: null, position: 'fixed' })).toBe(true);
  });
  it('rejects an empty element', () => {
    expect(canShow({ ...ok, textContent: '  ' })).toBe(false);
    expect(canShow({ ...ok, textContent: null })).toBe(false);
  });
  it('rejects a form field', () => {
    for (const tagName of ['INPUT', 'SELECT', 'TEXTAREA', 'input']) expect(canShow({ ...ok, tagName })).toBe(false);
  });
  it('accepts a filled DIV with an offsetParent', () => expect(canShow(ok)).toBe(true));
});
