import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { describe, expect, it } from 'vitest';

import { userPickEntities } from './combiner-user-picks.ts';
import { COMBINER_STEP_SET } from './combiner-steps.ts';
import { completionFor } from './wizard/wizard-tracker.ts';

const HERE = dirname(fileURLToPath(import.meta.url));
const source = readFileSync(join(HERE, 'combiner-tool.ts'), 'utf8');

describe('userPickEntities', () => {
  it('returns only the added slugs', () => {
    expect(userPickEntities(['a'], ['a', 'b'])).toEqual(['b']);
  });
  it('sends nothing for a removal', () => {
    expect(userPickEntities(['a', 'b'], ['a'])).toEqual([]);
    expect(userPickEntities(['a'], [])).toEqual([]);
  });
  it('sends nothing for an empty or unchanged diff', () => {
    expect(userPickEntities([], [])).toEqual([]);
    expect(userPickEntities(['a', 'b'], ['b', 'a'])).toEqual([]);
  });
  it('collapses duplicates in the new list', () => {
    expect(userPickEntities([], ['x', 'x', 'y', 'x'])).toEqual(['x', 'y']);
  });
  it('keeps the order of the new list', () => {
    expect(userPickEntities(['m'], ['z', 'm', 'a', 'k'])).toEqual(['z', 'a', 'k']);
  });
  it('does not change its inputs', () => {
    const before = ['a'];
    const after = ['a', 'b'];
    userPickEntities(before, after);
    expect(before).toEqual(['a']);
    expect(after).toEqual(['a', 'b']);
  });
});

describe('combiner step set for the tracker', () => {
  it('maps every step box to its step, the typed estimate boxes included', () => {
    for (const step of COMBINER_STEP_SET.steps) {
      for (const box of step.boxes) expect(COMBINER_STEP_SET.stepOfBox.get(box)).toBe(step.id);
    }
    expect(COMBINER_STEP_SET.stepOfBox.get('combiner-poverty')).toBe('extra_weight');
    expect(COMBINER_STEP_SET.stepOfBox.get('combiner-el')).toBe('extra_weight');
  });
  it('completes on the result step with no rate needed', () => {
    expect(completionFor('combiner')).toEqual({ step: 'result', needsRate: false });
    expect(COMBINER_STEP_SET.ids).toContain('result');
  });
});

describe('combiner-tool.ts tracker wiring', () => {
  it('creates the tracker, attaches listeners and reports steps twice', () => {
    expect(source).toContain('createWizardTracker(');
    expect(source).toContain('attachTrackerListeners(');
    expect(source.match(/stepShown\(/g)?.length ?? 0).toBe(2);
    expect(source).toContain("completionFor('combiner')");
  });
  it('reports user-added districts through userPickEntities', () => {
    expect(source).toContain('userPickEntities(picked, next)');
    expect(source).toContain("districtSelected(slug, 'combiner')");
    expect(source.match(/districtSelected\(/g)?.length).toBe(1);
  });
  it('reports a checked estimate box as a suggestion', () => {
    expect(source).toContain("if (check.checked) tracker?.fieldChanged(g.input, 'suggestion')");
  });
  it('never reports districts from applyState, the start-card reset or take-out', () => {
    const start = source.indexOf('function applyState(');
    expect(start).toBeGreaterThan(-1);
    const end = source.indexOf('\n  }\n', start);
    const body = source.slice(start, end);
    expect(body.length).toBeGreaterThan(100);
    expect(body).not.toContain('districtSelected');
    const reset = source.indexOf('setPicks(reset.picks)');
    expect(source.slice(reset - 200, reset + 200)).not.toContain('districtSelected');
    const take = source.indexOf("'Take out', 'combiner-toggle'");
    expect(source.slice(take, take + 500)).not.toContain('setPicksByUser');
  });
});
