import { describe, expect, it } from 'vitest';

import { decodeScenario } from '../share-link.ts';
import { stepSetFor } from './page-steps.ts';
import { barState, hashFor, openingStep, stepHasBlanks, visitedUpTo } from './state.ts';
import { COMPARE_BOXES, WIZARD_STEPS } from './steps.ts';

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

// The combiner page passes its own rules to openingStep; the defaults are the what-if page's.
describe('openingStep with the page\'s own rules', () => {
  const COMBINER_IDS = ['start', 'districts', 'a', 'b', 'c', 'd', 'e', 'f', 'result'];
  const fieldsFrom = (search: string): string[] => [...new URLSearchParams(search).keys()];

  it('opens at the result when fieldsOf names a field, and at the start when it names none', () => {
    const ids = ['start', 'districts', 'result'];
    expect(openingStep('?anything', '', ids, { fieldsOf: () => ['y'] })).toBe(2);
    expect(openingStep('?y=1', '', ids, { fieldsOf: () => [] })).toBe(0);
  });

  it('lets #step-2 win over fieldsOf', () => {
    const ids = ['start', 'districts', 'result'];
    expect(openingStep('?y=1', '#step-2', ids, { fieldsOf: () => ['y'] })).toBe(1);
    expect(openingStep('?y=1', '#step-1', ids, { fieldsOf: () => ['y'] })).toBe(0);
    expect(openingStep('', '#step-2', ids, { fieldsOf: () => [] })).toBe(1);
  });

  it('ignores #step-N past the end and falls back to fieldsOf', () => {
    const ids = ['start', 'districts', 'result'];
    expect(openingStep('', '#step-4', ids, { fieldsOf: () => ['y'] })).toBe(2);
    expect(openingStep('', '#step-4', ids, { fieldsOf: () => [] })).toBe(0);
  });

  it('hands fieldsOf the search string it was given', () => {
    const seen: string[] = [];
    openingStep('?q=1', '', IDS, { fieldsOf: (s) => (seen.push(s), []) });
    expect(seen).toEqual(['?q=1']);
  });

  it('does not use the what-if page\'s decoder once fieldsOf is given', () => {
    // `spending` is a what-if box; a combiner link that carries it is not a link with fields.
    expect(openingStep('?spending=100', '', COMBINER_IDS, { fieldsOf: () => [] })).toBe(0);
    // And a combiner key the what-if decoder does not know still opens at the result.
    expect(openingStep('?pick=1,2', '', COMBINER_IDS, { fieldsOf: fieldsFrom })).toBe(COMBINER_IDS.length - 1);
  });

  it('with modeField, drops that one field; with another mode field, the default one counts', () => {
    expect(openingStep('?m=1', '', COMBINER_IDS, { fieldsOf: fieldsFrom, modeField: 'm' })).toBe(0);
    expect(openingStep('?m=1&pick=1', '', COMBINER_IDS, { fieldsOf: fieldsFrom, modeField: 'm' })).toBe(8);
    // The default mode field 'parameter-mode' is not special once modeField is set.
    expect(openingStep('?parameter-mode=1', '', COMBINER_IDS, { fieldsOf: fieldsFrom, modeField: 'm' })).toBe(8);
    // With the default modeField, 'parameter-mode' is dropped even from a custom fieldsOf.
    expect(openingStep('', '', COMBINER_IDS, { fieldsOf: () => ['parameter-mode'] })).toBe(0);
  });

  it('with resultId, opens at that step; if it is absent, at the last step', () => {
    const ids = ['start', 'districts', 'rates', 'formula'];
    expect(openingStep('', '', ids, { fieldsOf: () => ['y'], resultId: 'rates' })).toBe(2);
    expect(openingStep('', '', ids, { fieldsOf: () => ['y'] })).toBe(3);
    expect(openingStep('', '', ids, { fieldsOf: () => ['y'], resultId: 'nope' })).toBe(3);
  });

  it('with compareId and compareBoxes, opens a card-only link at that step', () => {
    const ids = ['start', 'districts', 'result', 'card'];
    const opts = { fieldsOf: fieldsFrom, compareId: 'card', compareBoxes: ['x', 'y'] };
    expect(openingStep('?x=1', '', ids, opts)).toBe(3);
    expect(openingStep('?x=1&y=2', '', ids, opts)).toBe(3);
    expect(openingStep('?x=1&z=2', '', ids, opts)).toBe(2);
  });

  it('with compareBoxes alone, the default compare step takes the page\'s own boxes (and not the what-if ones)', () => {
    expect(openingStep('?foundation_rate=1.1', '', IDS, { compareBoxes: ['foundation-rate'] })).toBe(COMPARE);
    expect(openingStep('?foundation_rate=1.1', '', IDS, { compareBoxes: ['other'] })).toBe(RESULT);
    expect(openingStep('?foundation_rate=1.1', '', IDS, { compareBoxes: [] })).toBe(RESULT);
  });

  it('with compareId alone, a page whose compare step has another id gets the what-if boxes there', () => {
    const ids = ['start', 'a', 'result', 'look'];
    expect(openingStep('?foundation_rate=1.1', '', ids, { compareId: 'look' })).toBe(3);
    expect(openingStep('?foundation_rate=1.1', '', ids)).toBe(2);
  });

  it('opens the combiner shape: nine steps, a link with districts at the Result, a bare link at Start', () => {
    const opts = { fieldsOf: fieldsFrom, modeField: 'none' };
    expect(openingStep('', '', COMBINER_IDS, opts)).toBe(0);
    expect(openingStep('?districts=a,b', '', COMBINER_IDS, opts)).toBe(8);
    expect(openingStep('?districts=a,b', '#step-3', COMBINER_IDS, opts)).toBe(2);
    expect(openingStep('?districts=a,b', '#step-9', COMBINER_IDS, opts)).toBe(8);
    expect(openingStep('', '#step-10', COMBINER_IDS, opts)).toBe(0);
  });

  it('a combiner link that carries only unknown params opens at Start', () => {
    expect(openingStep('?utm_source=x', '', COMBINER_IDS, { fieldsOf: () => [] })).toBe(0);
  });
});

// The call with no options is what /model/ and /model/foundation/ make. This is the code as it was
// before the options existed, run against the same inputs as today's tests.
describe('openingStep with no options is the old function', () => {
  const STEP_HASH = /^#step-([1-9]\d*)$/;
  const MODE_FIELD = 'parameter-mode';
  function was(search: string, hash: string, stepIds: readonly string[]): number {
    const stepCount = stepIds.length;
    const last = Math.max(stepCount - 1, 0);
    const fromHash = STEP_HASH.exec(hash);
    if (fromHash) {
      const n = Number(fromHash[1]);
      if (n <= stepCount) return n - 1;
    }
    const fields = Object.keys(decodeScenario(search)).filter((id) => id !== MODE_FIELD);
    if (fields.length === 0) return 0;
    const compare = stepIds.indexOf('compare');
    if (compare >= 0 && fields.every((id) => COMPARE_BOXES.includes(id))) return compare;
    const result = stepIds.indexOf('result');
    return result >= 0 ? result : last;
  }

  const FOUNDATION_IDS = stepSetFor('foundation_best_guess').ids;
  const NO_COMPARE = IDS.slice(0, -1);
  const cases: [string, string, readonly string[]][] = [
    ['', '', IDS],
    ['?', '#', IDS],
    ['?mode=2026', '', IDS],
    ['?mode=2026&spending=100', '', IDS],
    ['?spending=100', '', IDS],
    ['?fy2025_spending=12000000', '', IDS],
    ['?foundation_rate=1.1', '', IDS],
    ['?foundation_yield=10000', '', IDS],
    ['?mode=example&foundation_yield=10000&foundation_rate=1.1', '', IDS],
    ['?spending=100&foundation_yield=10000', '', IDS],
    ['?mode=example&k5_1=40&fy2025_spending=12000000', '', IDS],
    ['?foundation_yield=10000', '', NO_COMPARE],
    ['?spending=100', '', ['start', 'a', 'b']],
    ['?su=abc', '', IDS],
    ['?utm_source=x&su=abc', '', IDS],
    ['?mode=2026&su=abc', '', IDS],
    ['?spending=', '', IDS],
    ['?foundation_yield=', '', IDS],
    ['?spending=100', '#step-2', IDS],
    ['?foundation_yield=10000', '#step-7', IDS],
    ['?mode=2026', '#step-5', IDS],
    ['', '#step-8', IDS],
    ['', '#step-1', IDS],
    ...['#step-0', '#step-9', '#step-x', '#step-', '#step--1', '#step-1.5', '#step-2x', '#other'].flatMap(
      (hash): [string, string, readonly string[]][] => [
        ['', hash, IDS],
        ['?spending=100', hash, IDS],
        ['?foundation_rate=1.1', hash, IDS],
      ],
    ),
    ['', '', ['start']],
    ['?spending=100', '', ['start']],
    ['?foundation_rate=1.1', '', ['start']],
    ['', '#step-1', ['start']],
    ['', '#step-2', ['start']],
    ['', '', []],
    ['?spending=100', '', []],
    ['', '#step-8', FOUNDATION_IDS],
    ['', '#step-7', FOUNDATION_IDS],
    ['?spending=1000', '', FOUNDATION_IDS],
    ['?fy2025_spending=12000000', '', FOUNDATION_IDS],
    ['?mode=example&foundation_yield=10000&foundation_rate=1.1', '', FOUNDATION_IDS],
    ['?mode=example', '', FOUNDATION_IDS],
  ];

  it('gives the old answer on every case, with and without an empty options object', () => {
    expect(cases.length).toBeGreaterThan(50);
    for (const [search, hash, ids] of cases) {
      const label = `${search} ${hash} [${ids.length} steps]`;
      expect(openingStep(search, hash, ids), label).toBe(was(search, hash, ids));
      expect(openingStep(search, hash, ids, {}), label).toBe(was(search, hash, ids));
    }
  });

  it('lands on more than one distinct answer, so the table is not trivially all zeros', () => {
    const answers = new Set(cases.map(([s, h, ids]) => was(s, h, ids)));
    expect(answers.size).toBeGreaterThanOrEqual(5);
  });
});
