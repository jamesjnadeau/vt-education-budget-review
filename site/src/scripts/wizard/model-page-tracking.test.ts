import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { describe, expect, it } from 'vitest';

/** Pins the seams that wire the /model/ pages to the wizard tracker (DOM glue is untested in node). */
const SCRIPTS = join(dirname(fileURLToPath(import.meta.url)), '..');
const modelPage = readFileSync(join(SCRIPTS, 'wizard', 'model-page.ts'), 'utf8');
const modelTool = readFileSync(join(SCRIPTS, 'model-tool.ts'), 'utf8');
const astro = readFileSync(join(SCRIPTS, '..', 'components', 'ModelWizardPage.astro'), 'utf8');

describe('model-page.ts tracker wiring', () => {
  it('creates the tracker, attaches listeners and reports steps and the rate', () => {
    expect(modelPage).toContain('createWizardTracker(');
    expect(modelPage).toContain('attachTrackerListeners(');
    expect(modelPage.match(/stepShown\(/g)?.length ?? 0).toBeGreaterThanOrEqual(2);
    expect(modelPage).toContain('rateComputed(');
    expect(modelPage).toContain('completionFor(');
    expect(modelPage).toContain('districtSelected(');
  });
});

describe('model-tool.ts hooks', () => {
  it('offers the optional field and district hooks', () => {
    expect(modelTool).toContain('onFieldSet');
    expect(modelTool).toContain('onDistrictPicked');
    expect(modelTool).toContain("hooks.onFieldSet?.(id, 'suggestion')");
  });
  it('the page hands both hooks to the island', () => {
    expect(astro).toContain('onFieldSet: page.onFieldSet');
    expect(astro).toContain('onDistrictPicked: page.onDistrictPicked');
  });
});
