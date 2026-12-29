import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { describe, expect, it } from 'vitest';

import { rowId, rowNumbers } from '../small-school-rows.ts';
import { madeRowBoxIds } from '../small-school-rows-dom.test-support.ts';
import { WIZARD_STEPS } from './steps.ts';

/**
 * The shared wizard page's source text: which panels each page renders, and the hidden holder a page
 * without the Result step gets instead of the Result panel. (The built pages are checked in
 * built-model-pages.test.ts.)
 */
const COMPONENT = join(dirname(fileURLToPath(import.meta.url)), '..', '..', 'components', 'ModelWizardPage.astro');
const src = readFileSync(COMPONENT, 'utf8');

/** The guard every panel sits behind, and the one the holder sits behind. */
const guard = (id: string) => `{hasStep('${id}') && (`;
const HOLDER_GUARD = `{!hasStep('result') && (`;

/** Where the `<div` that opens at `start` closes: the index just past its matching `</div>`. */
function divEnd(text: string, start: number): number {
  const tag = /<div\b|<\/div>/g;
  tag.lastIndex = start;
  let depth = 0;
  for (let m = tag.exec(text); m; m = tag.exec(text)) {
    depth += m[0] === '</div>' ? -1 : 1;
    if (depth === 0) return m.index + m[0].length;
  }
  throw new Error(`no closing </div> for the div at ${start}`);
}

/** Where a piece of text starts in the source; fails the test if it is missing or appears twice. */
function onlyAt(needle: string): number {
  const at = src.indexOf(needle);
  expect(at, needle).toBeGreaterThanOrEqual(0);
  expect(src.indexOf(needle, at + 1), `${needle} appears twice`).toBe(-1);
  return at;
}

/** The holder's text, from its `<div` to its matching `</div>`. */
function holder(): { start: number; end: number; open: string; text: string } {
  const g = onlyAt(HOLDER_GUARD);
  const start = src.indexOf('<div', g);
  expect(src.slice(g + HOLDER_GUARD.length, start).trim(), 'the holder div comes right after its guard').toBe('');
  const end = divEnd(src, start);
  const text = src.slice(start, end);
  return { start, end, open: text.slice(0, text.indexOf('>') + 1), text };
}

describe('the shared wizard page renders only the panels of its page', () => {
  it('looks a step up in the page step set with one helper', () => {
    expect(src).toMatch(/const hasStep = \(id: string\): boolean => stepSet\.ids\.includes\(id\);/);
  });

  it('puts each of the eight panels behind the same guard: the page step set has its step', () => {
    const order = [...src.matchAll(/<section\b[^>]*\bdata-wizard-panel\b[^>]*\bdata-step="([^"]+)"/g)].map((m) => m[1]);
    expect(order).toEqual(WIZARD_STEPS.map((s) => s.id));
    for (const { id } of WIZARD_STEPS) {
      const section = onlyAt(`data-wizard-panel data-step="${id}"`);
      const open = src.lastIndexOf('<section', section);
      const g = src.lastIndexOf(guard(id), open);
      expect(g, `${id} is guarded`).toBeGreaterThanOrEqual(0);
      // Only space (or a comment) between the guard and its section.
      const between = src.slice(g + guard(id).length, open).replace(/<!--[\s\S]*?-->/g, '');
      expect(between.trim(), `${id}: nothing between the guard and the section`).toBe('');
      expect(src.split(guard(id)), `${id} has one guard`).toHaveLength(2);
    }
  });

  it("reads the Result step's words only inside the Result panel, so a page without Result never asks for them", () => {
    const open = src.lastIndexOf('<section', onlyAt('data-step="result"'));
    const close = src.indexOf('</section>', open);
    const uses = [...src.matchAll(/step\('result'\)/g)].map((m) => m.index ?? -1);
    expect(uses.length).toBeGreaterThan(0);
    for (const at of uses) {
      expect(at).toBeGreaterThan(open);
      expect(at).toBeLessThan(close);
    }
  });

  it('stops with a clear message for a page id it does not know', () => {
    const message = `throw new Error('ModelWizardPage: unknown page "' + page + '"')`;
    const at = onlyAt(message);
    // It runs before anything reads the step set's steps.
    expect(at).toBeLessThan(src.indexOf('stepSet.steps'));
    expect(at).toBeLessThan(src.indexOf('stepSet.ids'));
  });
});

describe('the Result holder, for a page without the Result step', () => {
  it('is a hidden div, with no panel mark and no math box', () => {
    const h = holder();
    expect(h.open).toMatch(/^<div\b[^>]*\shidden(?=[\s>])/);
    expect(h.text).not.toContain('data-wizard-panel');
    expect(h.text).not.toContain('data-math');
    expect(h.text).not.toContain('data-step');
  });

  it('holds the summary, the blockers and the worked steps the model tool needs, and not the look-ahead line', () => {
    const h = holder();
    for (const id of ['summary', 'blockers', 'walkthrough']) expect(h.text, id).toMatch(new RegExp(`\\sid="${id}"`));
    expect(h.text).not.toContain('Want to look ahead?');
    // No Copy shareable link button on a page without Result: the report button carries the link (Q16); the button itself is a later PR (docs/follow-ups.md).
    expect(h.text).not.toContain('share-link');
  });

  it('sits outside the wizard stage, after it', () => {
    const stage = onlyAt('<div class="wizard-stage" data-wizard-stage>');
    expect(holder().start).toBeGreaterThanOrEqual(divEnd(src, stage));
  });
});

describe('the ids in the shared wizard page', () => {
  it('has every form id once', () => {
    const formIds = WIZARD_STEPS.flatMap((s) => s.boxes);
    // The 27 boxes of the old form, plus rows 2..10 of the small schools (18 boxes) that the page script makes.
    expect(formIds).toHaveLength(27 + 18);
    // Rows 2..10 are made by the page script from the row template (mounted here on a fake document);
    // so they are not also in the markup. Every other box is in the markup once.
    const made = madeRowBoxIds(src);
    expect(made).toEqual(rowNumbers().slice(1).flatMap((n) => [rowId('small-school-name', n), rowId('small-school-enrollment', n)]));
    for (const id of formIds) expect(src.split(`id="${id}"`), id).toHaveLength(made.includes(id) ? 1 : 2);
  });

  it('has the small-school rows’ container, add button, cap note and row template once each', () => {
    for (const id of ['small-school-rows', 'small-school-add', 'small-school-cap-note', 'small-school-row-template']) {
      expect(src.split(`id="${id}"`), id).toHaveLength(2);
    }
    expect(src).toMatch(/<div id="small-school-rows"[^>]*><\/div>/);
    expect(src).toMatch(/<button type="button" id="small-school-add"[^>]*>Add another small school<\/button>/);
    expect(src).toMatch(/<template id="small-school-row-template">[\s\S]*?data-remove-school[\s\S]*?<\/template>/);
  });

  it('has the holder ids twice: once in the Result panel and once in the holder (a page renders only one)', () => {
    const h = holder();
    const outside = src.slice(0, h.start) + src.slice(h.end);
    for (const id of ['summary', 'blockers', 'walkthrough']) {
      expect(h.text.split(`id="${id}"`), id).toHaveLength(2);
      expect(outside.split(`id="${id}"`), id).toHaveLength(2);
    }
  });
});

describe('the comments read right for both pages', () => {
  it('no longer counts six steps in the form or puts the compare step after Result', () => {
    expect(src).not.toContain('The form holds the six steps');
    expect(src).not.toContain('The last step, after Result');
  });
});

describe('the page script narrows the math box by the box the reader is in', () => {
  const PAGE_SCRIPT = join(dirname(fileURLToPath(import.meta.url)), 'model-page.ts');
  const script = readFileSync(PAGE_SCRIPT, 'utf8');

  it('redraws every math box from one function, and onResult calls it', () => {
    expect(script).toMatch(/function drawMath\(\): void \{/);
    const onResult = script.slice(script.indexOf('function onResult('), script.indexOf('function drawCard('));
    expect(onResult).toContain('drawMath();');
    expect(onResult).not.toContain('renderMath(');
  });

  it('keeps the selected box when focus leaves it', () => {
    const at = script.indexOf("form?.addEventListener('focusout'");
    expect(at).toBeGreaterThan(0);
    const handler = script.slice(at, script.indexOf(';', at));
    expect(handler).not.toContain('selection');
  });

  it('clears the selection on a step change before it moves focus to a pending box', () => {
    const at = script.indexOf('onStep: (i) => {');
    expect(at).toBeGreaterThan(0);
    const body = script.slice(at, script.indexOf('},', at));
    expect(body.indexOf('selection = null')).toBeGreaterThanOrEqual(0);
    expect(body.indexOf('selection = null')).toBeLessThan(body.indexOf('pendingFocus.focus()'));
  });

  it('draws the compare box with no focus argument', () => {
    expect(script).toContain("(box) => renderMath(box, stepRows(ctx, compare.rootsFor(year), 'compare', blank, set), goToStep, focusBox, set),");
  });

  it('puts the focus back on the link after a redraw', () => {
    expect(script).toMatch(/querySelector<HTMLElement>\('\[data-show-all\]'\)\?\.focus\(\)/);
  });
});
