import { describe, expect, it } from 'vitest';

import type { Scenario } from '../share-link.ts';
import { missingFor } from './finished.ts';
import { starts, type Start } from './starts.test-support.ts';

const live = (): Start => starts().find((s) => s.name === 'FY2027') as Start;

/** The start's boxes with `changes` applied ('' clears a box), and the run on them. */
function run(start: Start, changes: Record<string, string>) {
  const scenario: Scenario = { ...start.input.scenario };
  for (const [id, v] of Object.entries(changes)) {
    if (v === '') delete scenario[id];
    else scenario[id] = v;
  }
  return { scenario, computed: start.rerun(changes) };
}

describe('missingFor', () => {
  it('is null when every box is filled', () => {
    const s = live();
    expect(missingFor('result', 'funding_taxes', s.input.computed, s.input.scenario)).toBeNull();
    expect(missingFor('compare', 'funding_taxes', s.input.computed, s.input.scenario)).toBeNull();
    expect(missingFor('compare', 'foundation_best_guess', s.input.computed, s.input.scenario)).toBeNull();
  });

  it('names one blank box', () => {
    const { scenario, computed } = run(live(), { spending: '' });
    expect(missingFor('result', 'funding_taxes', computed, scenario)).toBe('Education spending is blank. Fill it in, then download.');
  });

  it('names three blank boxes with "and"', () => {
    const { scenario, computed } = run(live(), { spending: '', cla: '', density: '' });
    const line = missingFor('result', 'funding_taxes', computed, scenario);
    expect(line).toMatch(/^[^,]+, [^,]+ and [^,]+ are blank\. Fill them in, then download\.$/);
    expect(line).toContain('education spending');
  });

  it('gives the engine\'s own reason alone when no box is blank (a yield of 0)', () => {
    const { scenario, computed } = run(live(), { 'foundation-yield': '0' });
    const line = missingFor('compare', 'foundation_best_guess', computed, scenario);
    expect(line).not.toBeNull();
    expect(line).not.toMatch(/blank|Fill (it|them) in/);
  });

  it('can finish Result while New formula is not', () => {
    const { scenario, computed } = run(live(), { 'foundation-yield': '' });
    expect(missingFor('result', 'funding_taxes', computed, scenario)).toBeNull();
    expect(missingFor('compare', 'funding_taxes', computed, scenario)).toMatch(/blank\. Fill (it|them) in, then download\.$/);
  });
});
