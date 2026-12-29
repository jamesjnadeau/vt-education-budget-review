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
  it('builds the config from trackerConfigFor with the page the root names, and sends through track', () => {
    expect(modelPage).toContain('const page = pageIdOf(root.dataset.page);');
    expect(modelPage).toContain('createWizardTracker({ ...trackerConfigFor(page, set), send: track });');
    expect(modelPage).not.toContain('completionFor(');
    expect(modelPage).toContain('attachTrackerListeners(root, t, window);');
  });
  it('reports the opening step from the wizard, after initWizard, with the replayed rate', () => {
    const init = modelPage.indexOf('wizard = initWizard(');
    const start = modelPage.indexOf('startTracking(t, { rateReady, opening: wizard.current() });');
    expect(init).toBeGreaterThan(-1);
    expect(start).toBeGreaterThan(init);
    expect(modelPage.match(/startTracking\(/g)).toHaveLength(1);
    expect(modelPage.match(/stepShown\(/g)).toHaveLength(1);
  });
  it('reports every later step from onStep', () => {
    const onStep = modelPage.indexOf('onStep: (i) => {');
    expect(onStep).toBeGreaterThan(-1);
    const body = modelPage.slice(onStep, onStep + 120);
    expect(body).toContain('t.stepShown(i);');
  });
  it('the rate follows the latest result: the flag is the billed value being non-null', () => {
    expect(modelPage).toContain('rateReady = clearRate(tracker);');
    expect(modelPage).toContain('rateReady = result.billed.value !== null;');
    expect(modelPage).toContain('tracker?.rateComputed(rateReady);');
    expect(modelPage).not.toMatch(/rateReady = true/);
  });
  it('hands the island hooks that pass the id and the right source', () => {
    expect(modelPage).toContain('onFieldSet: (id, source) => tracker?.fieldChanged(id, source),');
    expect(modelPage).toContain("onDistrictPicked: (entity) => tracker?.districtSelected(entity, 'wizard'),");
  });
});

describe('model-tool.ts hooks', () => {
  it('offers the optional field and district hooks', () => {
    expect(modelTool).toContain('onFieldSet');
    expect(modelTool).toContain('onDistrictPicked');
    expect(modelTool).toContain("if (check.checked && use) hooks.onFieldSet?.(id, 'suggestion')");
  });
  it('calls onDistrictPicked from the load-entity change handler, for a non-empty pick', () => {
    const start = modelTool.indexOf("loadEntity?.addEventListener('change'");
    expect(start).toBeGreaterThan(-1);
    const handler = modelTool.slice(start, start + 300);
    expect(handler).toContain("if (loadEntity.value !== '') hooks.onDistrictPicked?.(loadEntity.value);");
  });
  it('keeps every prefill hook call: 8 \'prefill\' call sites (+2 suggestion = 10 onFieldSet?.( calls)', () => {
    // Sites: statewide-avg, foundation-rate, foundation-yield, district inputs (tick), spending, fy2025-spending,
    // act84-decrease, ADM band rows. Suggestion sites: a ticked box suggestion, a ticked suggested small school.
    // Update the numbers when a site is added or removed.
    expect(modelTool.match(/onFieldSet\?\.\(/g)?.length).toBe(10);
    expect(modelTool.match(/onFieldSet\?\.\([^)]*'prefill'\)/g)?.length).toBe(8);
    expect(modelTool.match(/onFieldSet\?\.\([^)]*'suggestion'\)/g)?.length).toBe(2);
    expect(modelTool).toContain("onFieldSet: (id) => hooks.onFieldSet?.(id, 'suggestion'),");
    expect(modelTool).toContain("if (result.field !== '') hooks.onFieldSet?.('statewide-avg', 'prefill')");
    expect(modelTool).toContain("if (result.field !== '') hooks.onFieldSet?.('foundation-rate', 'prefill')");
    expect(modelTool).toContain("if (result.field !== '') hooks.onFieldSet?.('foundation-yield', 'prefill')");
  });
  it('the page hands both hooks to the island', () => {
    expect(astro).toContain('onFieldSet: page.onFieldSet');
    expect(astro).toContain('onDistrictPicked: page.onDistrictPicked');
  });
});

// Task 9 review M1 and fix round 1: the shared-link glue only calls the tested pure functions.
describe('model-tool.ts shared links and the district', () => {
  it('applies a link without its district, and counts the district only when the link adopted it', () => {
    expect(modelTool).toContain('applyScenario(withoutDistrict(linkedScenario));');
    expect(modelTool).not.toMatch(/applyScenario\(linkedScenario\)/);
    expect(modelTool.match(/applyScenario\(/g)).toHaveLength(2); // the definition and the one call
    expect(modelTool).toContain('const sharedFields = sharedLinkFields(linkedScenario, sharedDistrict !== null);');
    expect(modelTool).toContain('field_count: Object.keys(sharedFields).length,');
  });
  it('an adopted link sets the load plan, the typed boxes and the State load from sharedDistrictOpen', () => {
    expect(modelTool).toContain('admPlan = sharedDistrict.plan;');
    expect(modelTool).toContain('for (const id of sharedDistrict.typed) userEditedAdm.add(id);');
    expect(modelTool).toContain('stateLoad = sharedDistrict.stateLoad;');
  });
  it("a load's AOE figure falls back to the parts it used (final review M1)", () => {
    expect(modelTool).toContain('aoeWeightedAdm = aoeWeightedAdmOf(plan, stateLoad?.parts ?? null);');
    expect(modelTool.match(/aoeWeightedAdmOf\(/g)).toHaveLength(1);
  });
  it('the share link and the exports read the page through linkScenario only', () => {
    expect(modelTool).toContain('const linkedBoxes = (): Scenario => linkScenario(readScenario(), stateLoad, parseMode(modeSelect?.value));');
    expect(modelTool.match(/readScenario\(\)/g)).toHaveLength(2); // its definition and linkedBoxes
    expect(modelTool).toContain('shareUrl(base, linkedBoxes(), ');
    expect(modelTool).toContain('scenario: linkedBoxes(),');
  });
});
