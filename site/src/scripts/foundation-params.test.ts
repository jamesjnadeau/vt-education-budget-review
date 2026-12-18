/**
 * The foundation-parameter helpers live in foundation-params.ts, so a page other
 * than /model/ can merge the foundation set without pulling in the /model/ island.
 * model-tool.ts still exports every one of them: the same functions, not copies,
 * so /model/ runs exactly the code it ran before the move. Their behaviour is
 * tested in foundation-wire.test.ts (through model-tool.ts).
 */

import { describe, expect, it } from 'vitest';

import { exampleFoundationParameters } from '@vt-budget/model';

import * as params from './foundation-params.ts';
import * as modelTool from './model-tool.ts';

describe('foundation-params.ts', () => {
  it('is where model-tool.ts gets its foundation helpers: the same objects, re-exported', () => {
    expect(modelTool.FOUNDATION_FILE).toBe(params.FOUNDATION_FILE);
    expect(modelTool.foundationSetOf).toBe(params.foundationSetOf);
    expect(modelTool.foundationFor).toBe(params.foundationFor);
    expect(modelTool.foundationOrNull).toBe(params.foundationOrNull);
    expect(modelTool.toParameterSet).toBe(params.toParameterSet);
  });

  it('merges the example foundation set into a page set, as /model/ does', () => {
    const page = params.toParameterSet({ fiscal_year: 2026, status: 'draft', note: null, parameters: [] });
    const found = params.foundationFor(page, null, true);
    expect(found).not.toBeNull();
    expect([...found!.parameters.parameters.keys()].sort()).toEqual([...exampleFoundationParameters().parameters.keys()].sort());
    expect(found!.parameters.fiscal_year).toBe(2026);
  });
});
