import { describe, expect, it } from 'vitest';

import { barState, hashFor, openingStep, stepHasBlanks, visitedUpTo } from './state.ts';

const COUNT = 7;
const LAST = COUNT - 1;

describe('openingStep: which step a link opens at', () => {
  it('opens at the start for an empty search and an empty hash', () => {
    expect(openingStep('', '', COUNT)).toBe(0);
    expect(openingStep('?', '#', COUNT)).toBe(0);
  });

  it('opens at the start when only the year/example choice is in the link', () => {
    expect(openingStep('?mode=2026', '', COUNT)).toBe(0);
  });

  it('opens at the result when any other scenario field is in the link', () => {
    expect(openingStep('?mode=2026&spending=100', '', COUNT)).toBe(LAST);
    expect(openingStep('?spending=100', '', COUNT)).toBe(LAST);
  });

  it('opens at the start when the link has only unknown params', () => {
    expect(openingStep('?su=abc', '', COUNT)).toBe(0);
    expect(openingStep('?utm_source=x&su=abc', '', COUNT)).toBe(0);
  });

  it('opens at the start when the link has only a mode and unknown params', () => {
    expect(openingStep('?mode=2026&su=abc', '', COUNT)).toBe(0);
  });

  it('ignores a scenario field that is blank', () => {
    expect(openingStep('?spending=', '', COUNT)).toBe(0);
  });

  it('lets a valid #step-N win over the search, in both directions', () => {
    expect(openingStep('?spending=100', '#step-2', COUNT)).toBe(1);
    expect(openingStep('?mode=2026', '#step-5', COUNT)).toBe(4);
    expect(openingStep('', '#step-7', COUNT)).toBe(LAST);
    expect(openingStep('', '#step-1', COUNT)).toBe(0);
  });

  it('maps #step-2 to index 1 with seven steps', () => {
    expect(openingStep('', '#step-2', 7)).toBe(1);
  });

  it('ignores #step-0, #step-9 (past the end) and #step-x, falling back to the search rule', () => {
    for (const hash of ['#step-0', '#step-9', '#step-x', '#step-', '#step--1', '#step-1.5', '#step-2x', '#other']) {
      expect(openingStep('', hash, COUNT), `${hash} with no search`).toBe(0);
      expect(openingStep('?spending=100', hash, COUNT), `${hash} with a scenario`).toBe(LAST);
    }
  });

  it('does not crash with a single step', () => {
    expect(openingStep('', '', 1)).toBe(0);
    expect(openingStep('?spending=100', '', 1)).toBe(0);
    expect(openingStep('', '#step-1', 1)).toBe(0);
    expect(openingStep('', '#step-2', 1)).toBe(0);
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
  });

  it('round-trips through openingStep', () => {
    for (let i = 0; i < COUNT; i++) expect(openingStep('', hashFor(i), COUNT)).toBe(i);
  });
});
