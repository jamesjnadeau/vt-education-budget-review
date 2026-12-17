import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { describe, expect, it } from 'vitest';

import { withWizardPage } from './event-page.ts';

const SCRIPTS = join(dirname(fileURLToPath(import.meta.url)), '..');

describe('withWizardPage', () => {
  it('adds the page id the wizard names, keeping every property', () => {
    expect(withWizardPage({ field: 'combiner-poverty', checked: true }, 'combiner')).toEqual({
      field: 'combiner-poverty',
      checked: true,
      page: 'combiner',
    });
  });

  it('sends the properties as they are when the page names no wizard page', () => {
    const properties = { field: 'combiner-el', checked: false };
    expect(withWizardPage(properties, undefined)).toEqual({ field: 'combiner-el', checked: false });
    expect(withWizardPage(properties, '')).toEqual({ field: 'combiner-el', checked: false });
    expect(withWizardPage(undefined, undefined)).toBeUndefined();
  });

  it('gives a page id even when the event has no properties', () => {
    expect(withWizardPage(undefined, 'combiner')).toEqual({ page: 'combiner' });
  });

  it('does not change the object it was given', () => {
    const properties = { checked: true };
    withWizardPage(properties, 'combiner');
    expect(properties).toEqual({ checked: true });
  });

  it('matches what /model/ sends: the same spread, page last', () => {
    // model-tool.ts builds `wizardPage ? { ...properties, page: wizardPage } : properties`
    // inline (left as it is so the /model/ bundle does not change); a property named `page`
    // is overwritten by the wizard's, as there.
    expect(withWizardPage({ page: 'x', delivery: 'manual' }, 'model')).toEqual({ page: 'model', delivery: 'manual' });
  });
});

describe('the combiner sends the page id on every event', () => {
  const source = readFileSync(join(SCRIPTS, 'combiner-tool.ts'), 'utf8');

  it('reads the page id from the wizard root and passes every capture through withWizardPage', () => {
    expect(source).toMatch(/withWizardPage\(properties, root\.dataset\.page\)/);
    // One posthog call, inside the wrapper; every event goes through capture().
    expect(source.match(/posthog\?\.capture\(/g)).toHaveLength(1);
  });

  it('sends no typed number: each event names a box, never its value', () => {
    const calls = [...source.matchAll(/\bcapture\('([a-z_]+)', \{([^}]*)\}/g)].map((m) => ({ event: m[1], props: m[2] }));
    expect(calls.map((c) => c.event)).toEqual(['estimate_suggestion_toggled']);
    expect(calls[0]?.props).not.toMatch(/value/);
  });
});
