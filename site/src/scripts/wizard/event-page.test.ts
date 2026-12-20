import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { describe, expect, it } from 'vitest';

const SCRIPTS = join(dirname(fileURLToPath(import.meta.url)), '..');

describe('the combiner sends the page id on every event', () => {
  const source = readFileSync(join(SCRIPTS, 'combiner-tool.ts'), 'utf8');

  it('reads the page id from the wizard root and sends every event through track()', () => {
    expect(source).toMatch(/\{ page: root\.dataset\.page \}/);
    expect(source.match(/posthog\?\.capture\(/g)).toBeNull();
    expect(source.match(/\btrack\(/g)).toHaveLength(2);
  });

  it('sends no typed number: each event names a box or a switch, never its value', () => {
    const calls = [...source.matchAll(/\btrack\('([a-z_]+)', \{([^}]*)\}/g)].map((m) => ({ event: m[1], props: m[2] }));
    expect(calls.map((c) => c.event).sort()).toEqual(['estimate_suggestion_toggled', 'lower_limits_toggled']);
    for (const c of calls) expect(c.props, c.event).not.toMatch(/value/);
    // The switch event carries only whether it is on.
    expect((calls.find((c) => c.event === 'lower_limits_toggled')?.props ?? '').trim()).toBe('checked: lowerSwitch.checked');
  });
});
