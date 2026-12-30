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
          expect(m.selector).toBe(tip?.column ?? tip?.selector);
          expect(m.label.trim()).not.toBe('');
        }
      }
    }
  });

  it('pins the order of keys in each step', () => {
    for (const page of ['funding_taxes', 'foundation_best_guess', 'combiner'] as const) {
      expect(tourFor(page, 'students').map((t) => t.key), `${page}/students`).toEqual(['ask', 'boxes', 'math', 'help', 'legend', 'next']);
      for (const step of ['extra_weight', 'sparse_small', 'spending_town', 'state_figure']) {
        expect(tourFor(page, step).map((t) => t.key), `${page}/${step}`).toEqual(['ask', 'boxes', 'math', 'next']);
      }
    }
    for (const page of ['funding_taxes', 'foundation_best_guess'] as const) {
      expect(tourFor(page, 'start').map((t) => t.key)).toEqual(['ask', 'cards', 'year', 'after']);
      expect(tourFor(page, 'compare').map((t) => t.key)).toEqual(['year', 'boxes', 'math', 'about', 'contact']);
    }
    expect(tourFor('funding_taxes', 'result').map((t) => t.key)).toEqual(['math', 'summary', 'blockers', 'share', 'download', 'help']);
    for (const key of ['summary', 'blockers']) {
      expect(tourFor('funding_taxes', 'result').find((t) => t.key === key)?.side, key).toBe('top');
    }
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

  const MIDDLE = ['students', 'extra_weight', 'sparse_small', 'spending_town', 'state_figure'];
  const PAGE_IDS: PageId[] = ['funding_taxes', 'foundation_best_guess', 'combiner'];

  it('gives no two middle steps of a page the same boxes text or the same math text', () => {
    for (const page of PAGE_IDS) {
      for (const key of ['boxes', 'math']) {
        const texts = MIDDLE.map((s) => tourFor(page, s).find((t) => t.key === key)?.text);
        expect(texts.every((t) => typeof t === 'string' && t !== ''), `${page}/${key}`).toBe(true);
        expect(new Set(texts).size, `${page}/${key}`).toBe(MIDDLE.length);
      }
    }
  });

  it('shows the legend and the full help tip in exactly one tour per page', () => {
    for (const page of PAGE_IDS) {
      const steps = PAGES.find((p) => p.page === page)?.ids ?? [];
      for (const key of ['legend', 'help']) {
        const where = steps.filter((s) => tourFor(page, s).some((t) => t.key === key && s !== 'result'));
        expect(where, `${page}/${key}`).toEqual(['students']);
      }
    }
  });

  it('ends each later middle step’s math text with the short help line, and never names a Why note on /model/', () => {
    for (const page of PAGE_IDS) {
      for (const step of MIDDLE.slice(1)) {
        const math = tourFor(page, step).find((t) => t.key === 'math');
        expect(math?.text, `${page}/${step}`).toMatch(/Stuck\? Open the note under a line to see what the law says\.$/);
        if (page !== 'combiner') expect(math?.text).not.toContain('Why');
      }
    }
  });

  it('writes the model help tip with the folds the math really has', () => {
    for (const page of ['funding_taxes', 'foundation_best_guess'] as const) {
      const help = tourFor(page, 'students').find((t) => t.key === 'help');
      expect(help?.selector).toBe('.wizard-math-title');
      expect(help?.column).toBe('.wizard-math');
      expect(help?.text).toContain('In legal words');
      expect(help?.text).toContain('From the law');
      expect(help?.text).toContain('Needs');
      expect(help?.text).not.toContain('Why');
    }
  });

  it('points the combiner students help at the “Why are some boxes blank?” fold', () => {
    const help = tourFor('combiner', 'students').find((t) => t.key === 'help');
    expect(help?.selector).toBe('.combiner-why-blank > summary');
    expect(help?.text).toContain('Why are some boxes blank?');
    // Only the steps that have that fold may name it.
    for (const step of ['extra_weight', 'sparse_small']) {
      expect(tourFor('combiner', step).find((t) => t.key === 'boxes')?.text).toContain('Why are some boxes blank?');
    }
    for (const step of ['spending_town', 'state_figure']) {
      expect(tourFor('combiner', step).find((t) => t.key === 'boxes')?.text).not.toContain('Why are some boxes blank?');
    }
  });

  it('does not promise typing on the combiner students boxes', () => {
    const boxes = tourFor('combiner', 'students').find((t) => t.key === 'boxes');
    expect(boxes?.text).not.toMatch(/\btype\b|\btyping\b/i);
    expect(boxes?.text).toContain('long-term');
  });

  it('words the legend as the page behaves, per tool', () => {
    const legend = tourFor('funding_taxes', 'students').find((t) => t.key === 'legend');
    expect(legend?.text).toBe(
      'Click a box and its number lights up yellow in the math. Dashed numbers come from the law. Green numbers were worked out. Click a green number from an earlier step to go back to it.',
    );
    expect(tourFor('foundation_best_guess', 'students').find((t) => t.key === 'legend')?.text).toBe(legend?.text);
    expect(tourFor('combiner', 'students').find((t) => t.key === 'legend')?.text).toBe(
      'Numbers with a dashed line come from the law. Green numbers were worked out. Click a green number from an earlier step to go back to it.',
    );
  });

  it('words the later math and boxes tips as round 2 rules', () => {
    const t = (page: PageId, step: string, key: string) => tourFor(page, step).find((x) => x.key === key)?.text ?? '';
    for (const page of PAGE_IDS) {
      expect(t(page, 'extra_weight', 'math')).toContain('the change for each grade group, then the extra weight');
      expect(t(page, 'sparse_small', 'math')).toContain('adds the weights up and checks the total against last year’s count');
      expect(t(page, 'spending_town', 'math')).toContain('a number to divide by');
      expect(t(page, 'spending_town', 'math')).not.toContain('divisor');
      expect(t(page, 'spending_town', 'math')).toContain('weighted student (each student counted with any extra weight)');
      expect(t(page, 'state_figure', 'boxes')).toContain('Act 84 cut (a short-term cut in some districts’ tax rate)');
      expect(t(page, 'state_figure', 'math')).toContain('Excess spending (spending far above the State average)');
    }
    for (const page of ['funding_taxes', 'foundation_best_guess'] as const) {
      expect(t(page, 'state_figure', 'boxes')).toContain('average spending per student,');
      expect(t(page, 'state_figure', 'boxes')).toContain('capital reserve (a building fund)');
      expect(t(page, 'state_figure', 'boxes')).toContain('old building loans (bonds)');
      expect(t(page, 'students', 'boxes')).toBe(
        'Load a district and the boxes start from its State figures. You can type your own. A number you type is not a published figure.',
      );
    }
    expect(t('combiner', 'state_figure', 'boxes')).toContain('per weighted student');
    expect(t('combiner', 'districts', 'search')).toContain('supervisory union (a set of districts that share one central office)');
    expect(t('combiner', 'start', 'cards')).toContain('merger study group (a group of districts the law asked to study joining into larger ones)');
  });

  it('glosses weighted student, yield and FY2025 where they first appear in a tour', () => {
    for (const page of PAGE_IDS) {
      const ask = tourFor(page, 'state_figure')[0]?.text ?? '';
      expect(ask).toContain('weighted student (each student counted with any extra weight)');
      expect(ask).toMatch(/yield/);
      expect(tourFor(page, 'compare').find((t) => t.key === 'boxes')?.text).toContain('FY2025 (the 2024–2025 school year)');
    }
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
    expect(contact?.text).toBe('Found a mistake or have a question? Open “Who made this” and use “Contact me”.');
  });

  it('tells the districts list about the “Also show” box, and drops the FY2026 line from Start', () => {
    expect(tourFor('combiner', 'districts').find((t) => t.key === 'list')?.text).toContain('Also show');
    expect(tourFor('combiner', 'start').find((t) => t.key === 'year')?.text).not.toContain('FY2026');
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
    'wizard-math-title': read('./math-view.ts'),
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

  it('points no tip at a whole column: a column tip names a short anchor and sits on top', () => {
    const bare = allTips().filter(({ tip }) => tip.selector === '.wizard-boxes' || tip.selector === '.wizard-math' || tip.selector === '[data-math=compare]' || tip.selector === '.foundation-boxes');
    expect(bare.map(({ page, step, tip }) => `${page}/${step}/${tip.key}`)).toEqual([]);
    const columns = allTips().filter(({ tip }) => tip.column !== undefined);
    expect(columns.length).toBeGreaterThan(0);
    for (const { page, step, tip } of columns) {
      expect(tip.side, `${page}/${step}/${tip.key}`).toBe('top');
      expect(tip.selector, `${page}/${step}/${tip.key}`).not.toBe(tip.column);
    }
    // The boxes and math tips of every step, and the compare step's, are all column tips.
    for (const { page, step, tip } of allTips()) {
      if (['boxes', 'math'].includes(tip.key) && step !== 'start' && !(step === 'compare' && tip.key === 'boxes')) expect(tip.column, `${page}/${step}/${tip.key}`).toBeDefined();
    }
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
    for (const page of ['funding_taxes', 'foundation_best_guess'] as const) {
      expect(after(page)?.text).toBe(
        'Pick “Use the example” or “Type my own” and the next step opens by itself. With “Load a district”, pick a district and a year first.',
      );
    }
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
