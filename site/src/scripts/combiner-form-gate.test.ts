import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { describe, expect, it } from 'vitest';

import { createChangeGate, formSignature, type FormControl } from './combiner-form-gate.ts';

/**
 * A typed box fires `input` on each keystroke and `change` when the visitor leaves it. The page reruns the engine on
 * the `input`; the `change` that follows carries no new value, so it must not run it again (follow-up: "A typed box
 * recomputes twice"). A control that fires only `change` (a list, or a tick in an older browser) still runs.
 */
const box = (value: string): FormControl => ({ type: 'number', value });
const tick = (checked: boolean): FormControl => ({ type: 'checkbox', value: 'on', checked });

describe('formSignature', () => {
  it('is the same for the same values and differs when a value or a tick changes', () => {
    expect(formSignature([box('5'), tick(false)])).toBe(formSignature([box('5'), tick(false)]));
    expect(formSignature([box('5'), tick(false)])).not.toBe(formSignature([box('6'), tick(false)]));
    expect(formSignature([box('5'), tick(false)])).not.toBe(formSignature([box('5'), tick(true)]));
  });

  it('does not run a checkbox’s value text into its tick', () => {
    expect(formSignature([{ type: 'checkbox', value: 'on', checked: false }])).not.toBe(formSignature([{ type: 'checkbox', value: 'on', checked: true }]));
  });
});

describe('createChangeGate', () => {
  it('skips a change that comes after a run with the same values', () => {
    const gate = createChangeGate();
    gate.ran(formSignature([box('5')]));
    expect(gate.changeNeedsRun(formSignature([box('5')]))).toBe(false);
  });

  it('runs a change whose values differ from the last run', () => {
    const gate = createChangeGate();
    gate.ran(formSignature([box('5')]));
    expect(gate.changeNeedsRun(formSignature([box('7')]))).toBe(true);
  });

  it('runs a change when nothing has run yet', () => {
    expect(createChangeGate().changeNeedsRun(formSignature([box('5')]))).toBe(true);
  });
});

describe('the page’s form listeners', () => {
  const tool = readFileSync(join(dirname(fileURLToPath(import.meta.url)), 'combiner-tool.ts'), 'utf8');

  it('run the engine on every input, and on a change only when the form holds new values', () => {
    expect(tool).toContain("form.addEventListener('input', () => update());");
    expect(tool).toMatch(/form\.addEventListener\('change', \(\) => \{\s*if \(changeGate\.changeNeedsRun\(formSignature\(form\.elements as unknown as Iterable<FormControl>\)\)\) update\(\);\s*\}\);/);
    expect(tool).not.toContain("form.addEventListener('change', () => update());");
    // Every run records what the form held, so the change that follows it is skipped.
    expect(tool).toMatch(/drawStrips\(\);\s*if \(form\) changeGate\.ran\(formSignature\(/);
  });
});
