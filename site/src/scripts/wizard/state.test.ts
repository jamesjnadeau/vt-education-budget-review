import { describe, expect, it } from 'vitest';

import { barState, hashFor, openingStep, stepHasBlanks, visitedUpTo } from './state.ts';
import { WIZARD_STEPS } from './steps.ts';

/** The what-if page's step ids, in order: Result is step 7 and the compare step (the look ahead) is step 8, the last. */
const IDS = WIZARD_STEPS.map((s) => s.id);
const COUNT = IDS.length;
const LAST = COUNT - 1;
const RESULT = IDS.indexOf('result');
const COMPARE = IDS.indexOf('compare');

describe('openingStep: which step a link opens at', () => {
  it('knows the page has eight steps, Result seventh and the compare step last', () => {
    expect(COUNT).toBe(8);
    expect(RESULT).toBe(6);
    expect(COMPARE).toBe(LAST);
  });

  it('opens at the start for an empty search and an empty hash', () => {
    expect(openingStep('', '', IDS)).toBe(0);
    expect(openingStep('?', '#', IDS)).toBe(0);
  });

  it('opens at the start when only the year/example choice is in the link', () => {
    expect(openingStep('?mode=2026', '', IDS)).toBe(0);
  });

  it('opens at the result (not the last step) when any form field is in the link', () => {
    expect(openingStep('?mode=2026&spending=100', '', IDS)).toBe(RESULT);
    expect(openingStep('?spending=100', '', IDS)).toBe(RESULT);
  });

  it('opens at the compare step when the link carries only card boxes (with or without the mode)', () => {
    for (const query of ['?fy2025_spending=12000000', '?foundation_rate=1.1', '?foundation_yield=10000', '?mode=example&foundation_yield=10000&foundation_rate=1.1']) {
      expect(openingStep(query, '', IDS), query).toBe(COMPARE);
    }
  });

  it('opens at the result when the link carries a form field as well as card boxes', () => {
    expect(openingStep('?spending=100&foundation_yield=10000', '', IDS)).toBe(RESULT);
    expect(openingStep('?mode=example&k5_1=40&fy2025_spending=12000000', '', IDS)).toBe(RESULT);
  });

  it('opens a card-only link at the result, or else the last step, on a page with no compare step', () => {
    expect(openingStep('?foundation_yield=10000', '', IDS.slice(0, -1))).toBe(RESULT);
    expect(openingStep('?spending=100', '', ['start', 'a', 'b'])).toBe(2);
  });

  it('opens at the start when the link has only unknown params', () => {
    expect(openingStep('?su=abc', '', IDS)).toBe(0);
    expect(openingStep('?utm_source=x&su=abc', '', IDS)).toBe(0);
  });

  it('opens at the start when the link has only a mode and unknown params', () => {
    expect(openingStep('?mode=2026&su=abc', '', IDS)).toBe(0);
  });

  it('ignores a scenario field that is blank', () => {
    expect(openingStep('?spending=', '', IDS)).toBe(0);
    expect(openingStep('?foundation_yield=', '', IDS)).toBe(0);
  });

  it('lets a valid #step-N win over the search, in both directions', () => {
    expect(openingStep('?spending=100', '#step-2', IDS)).toBe(1);
    expect(openingStep('?foundation_yield=10000', '#step-7', IDS)).toBe(RESULT);
    expect(openingStep('?mode=2026', '#step-5', IDS)).toBe(4);
    expect(openingStep('', '#step-8', IDS)).toBe(LAST);
    expect(openingStep('', '#step-1', IDS)).toBe(0);
  });

  it('maps #step-2 to index 1 with eight steps', () => {
    expect(openingStep('', '#step-2', IDS)).toBe(1);
  });

  it('ignores #step-0, #step-9 (past the end) and #step-x, falling back to the search rule', () => {
    for (const hash of ['#step-0', '#step-9', '#step-x', '#step-', '#step--1', '#step-1.5', '#step-2x', '#other']) {
      expect(openingStep('', hash, IDS), `${hash} with no search`).toBe(0);
      expect(openingStep('?spending=100', hash, IDS), `${hash} with a scenario`).toBe(RESULT);
      expect(openingStep('?foundation_rate=1.1', hash, IDS), `${hash} with only a card box`).toBe(COMPARE);
    }
  });

  it('does not crash with a single step', () => {
    expect(openingStep('', '', ['start'])).toBe(0);
    expect(openingStep('?spending=100', '', ['start'])).toBe(0);
    expect(openingStep('?foundation_rate=1.1', '', ['start'])).toBe(0);
    expect(openingStep('', '#step-1', ['start'])).toBe(0);
    expect(openingStep('', '#step-2', ['start'])).toBe(0);
  });
});

describe('visitedUpTo', () => {
  it('holds every step from the first through the opening step', () => {
    expect(visitedUpTo(3)).toEqual(new Set([0, 1, 2, 3]));
  });

  it('holds just the first step when opening at the start', () => {
    expect(visitedUpTo(0)).toEqual(new Set([0]));
  });
});

describe('stepHasBlanks', () => {
  const blank = (...ids: string[]) => (id: string) => ids.includes(id);

  it('is true when any required box is blank', () => {
    expect(stepHasBlanks(['a', 'b', 'c'], blank('b'))).toBe(true);
    expect(stepHasBlanks(['a', 'b', 'c'], blank('a', 'b', 'c'))).toBe(true);
  });

  it('is false when none is blank', () => {
    expect(stepHasBlanks(['a', 'b'], blank())).toBe(false);
  });

  it('is false for a step that needs no boxes', () => {
    expect(stepHasBlanks([], () => true)).toBe(false);
  });

  it('ignores blank boxes the step does not require', () => {
    expect(stepHasBlanks(['a'], blank('z'))).toBe(false);
  });
});

describe('barState', () => {
  const visited = new Set([0, 1, 2]);

  it('marks the current step as current, even when it was visited', () => {
    expect(barState(2, 2, visited)).toBe('current');
    expect(barState(5, 5, visited)).toBe('current');
  });

  it('marks a visited step that is not current as visited', () => {
    expect(barState(0, 2, visited)).toBe('visited');
    expect(barState(1, 2, visited)).toBe('visited');
  });

  it('marks a step never visited as ahead', () => {
    expect(barState(3, 2, visited)).toBe('ahead');
  });

  it('keeps a visited step ahead of the current one as visited (after Back)', () => {
    expect(barState(2, 0, visited)).toBe('visited');
  });
});

describe('hashFor', () => {
  it('writes the 1-based step number', () => {
    expect(hashFor(0)).toBe('#step-1');
    expect(hashFor(2)).toBe('#step-3');
    expect(hashFor(6)).toBe('#step-7');
    expect(hashFor(7)).toBe('#step-8');
  });

  it('round-trips through openingStep', () => {
    for (let i = 0; i < COUNT; i++) expect(openingStep('', hashFor(i), IDS)).toBe(i);
  });
});
