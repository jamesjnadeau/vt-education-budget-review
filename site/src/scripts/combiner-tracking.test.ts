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

/** The `{ ... }` block that follows the first occurrence of `anchor`, matched by braces. */
function bodyAfter(anchor: string): string {
  const at = source.indexOf(anchor);
  if (at < 0) throw new Error(`anchor not found: ${anchor}`);
  if (source.indexOf(anchor, at + 1) >= 0 && anchor.startsWith('function ')) throw new Error(`anchor not unique: ${anchor}`);
  const open = source.indexOf('{', at + anchor.length - 1);
  let depth = 0;
  for (let i = open; i < source.length; i++) {
    if (source[i] === '{') depth++;
    else if (source[i] === '}' && --depth === 0) return source.slice(open, i + 1);
  }
  throw new Error(`unbalanced braces after: ${anchor}`);
}

describe('combiner-tool.ts tracker wiring', () => {
  it('creates the tracker from trackerConfigFor for the combiner, attaches listeners and reports steps', () => {
    expect(source).toContain("createWizardTracker({ ...trackerConfigFor('combiner', COMBINER_STEP_SET), send: track });");
    expect(source).toContain('attachTrackerListeners(root, t, window);');
    expect(source).not.toContain('completionFor(');
    // The opening step comes from the wizard, after initWizard; later steps from onStep.
    expect(source.match(/stepShown\(/g)).toHaveLength(1);
    expect(source.match(/startTracking\(/g)).toHaveLength(1);
    const init = source.indexOf('const wizard = initWizard(');
    const start = source.indexOf('startTracking(t, { rateReady: false, opening: wizard.current() });');
    expect(init).toBeGreaterThan(-1);
    expect(start).toBeGreaterThan(init);
    const onStep = source.indexOf('onStep: (i) => {');
    expect(onStep).toBeGreaterThan(init);
    expect(source.slice(onStep, onStep + 80)).toContain('t.stepShown(i);');
  });
  it('sends districtSelected only from setPicksByUser, fed by userPickEntities', () => {
    // Catches: districtSelected added anywhere else (applyState, reset, take-out, a second helper).
    expect(source.match(/districtSelected\(/g)?.length).toBe(1);
    const body = bodyAfter('function setPicksByUser(');
    expect(body).toContain('userPickEntities(picked, next)');
    expect(body).toContain("districtSelected(slug, 'combiner')");
  });
  it('the district toggle click and useAll go through setPicksByUser, not bare setPicks', () => {
    // Catches: setPicksByUser swapped back to setPicks at the toggle (missed selections).
    const toggle = bodyAfter("toggle.addEventListener('click', () => {");
    expect(toggle).toContain('setPicksByUser(togglePick(picked, row.slug, data, mode))');
    expect(toggle).not.toMatch(/\bsetPicks\(/);
    // Catches: setPicksByUser swapped back to setPicks in useAll (group / SU buttons).
    const useAll = bodyAfter('function useAll(');
    expect(useAll).toContain('setPicksByUser([...slugs])');
    expect(useAll).not.toMatch(/\bsetPicks\(/);
    // Catches: a stray extra call site (definition + toggle + useAll only).
    expect(source.match(/setPicksByUser\(/g)?.length).toBe(3);
  });
  it('reports a checked estimate box as a suggestion', () => {
    expect(source).toContain("if (check.checked) tracker?.fieldChanged(g.input, 'suggestion')");
  });
  it('never reports districts from applyState, the start-card reset or take-out', () => {
    // Catches: setPicksByUser or districtSelected added to the share-link load, the start-card
    // reset (which calls setPicks(reset.picks)) or the tray's Take out click.
    const silent = {
      applyState: bodyAfter('function applyState('),
      reset: bodyAfter("card.addEventListener('click', () => {"),
      takeOut: bodyAfter("out.addEventListener('click', () => {"),
    };
    expect(silent.applyState.length).toBeGreaterThan(100);
    expect(silent.reset).toContain('startReset(choice)');
    expect(silent.reset).toContain('setPicks(reset.picks)');
    expect(silent.takeOut).toContain('setPicks(togglePick(picked, slug, data, mode))');
    for (const [name, body] of Object.entries(silent)) {
      expect(body, name).not.toContain('setPicksByUser');
      expect(body, name).not.toContain('districtSelected');
    }
  });
  it('sends lower_limits_toggled once, from the switch change listener, with the checkbox state', () => {
    // Catches: the event sent from another place (setMode, applyState, the start-card reset), sent twice,
    // or fed something other than the checkbox state (a district name, a mode word, a typed value).
    expect(source.match(/lower_limits_toggled/g)).toHaveLength(1);
    const call = "track('lower_limits_toggled', { checked: lowerSwitch.checked }, { page: root.dataset.page });";
    expect(source.match(/track\('lower_limits_toggled'/g)).toHaveLength(1);
    expect(source).toContain(call);
    const listener = bodyAfter("lowerSwitch?.addEventListener('change', () => {");
    expect(listener).toContain(call);
    for (const [name, body] of Object.entries({
      setMode: bodyAfter('const setMode = (next: CountMode): void => {'),
      applyState: bodyAfter('function applyState('),
    })) {
      expect(body, name).not.toContain('lower_limits_toggled');
    }
  });
});
