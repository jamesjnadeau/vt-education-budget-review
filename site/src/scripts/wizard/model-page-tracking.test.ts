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
    expect(modelTool).toContain("if (check.checked) hooks.onFieldSet?.(id, 'suggestion')");
  });
  it('calls onDistrictPicked from the load-entity change handler, for a non-empty pick', () => {
    const start = modelTool.indexOf("loadEntity?.addEventListener('change'");
    expect(start).toBeGreaterThan(-1);
    const handler = modelTool.slice(start, start + 300);
    expect(handler).toContain("if (loadEntity.value !== '') hooks.onDistrictPicked?.(loadEntity.value);");
  });
  it('keeps every prefill hook call: 7 \'prefill\' call sites (+1 suggestion = 8 onFieldSet?.( calls)', () => {
    // Sites: statewide-avg, foundation-rate, district inputs (tick), spending, fy2025-spending,
    // act84-decrease, ADM band rows. Update the numbers when a site is added or removed.
    expect(modelTool.match(/onFieldSet\?\.\(/g)?.length).toBe(8);
    expect(modelTool.match(/onFieldSet\?\.\([^)]*'prefill'\)/g)?.length).toBe(7);
    expect(modelTool.match(/onFieldSet\?\.\([^)]*'suggestion'\)/g)?.length).toBe(1);
    expect(modelTool).toContain("if (result.field !== '') hooks.onFieldSet?.('statewide-avg', 'prefill')");
    expect(modelTool).toContain("if (result.field !== '') hooks.onFieldSet?.('foundation-rate', 'prefill')");
  });
  it('the page hands both hooks to the island', () => {
    expect(astro).toContain('onFieldSet: page.onFieldSet');
    expect(astro).toContain('onDistrictPicked: page.onDistrictPicked');
  });
});
