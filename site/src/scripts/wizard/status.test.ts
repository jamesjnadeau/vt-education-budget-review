import { readFileSync } from 'node:fs';
import { dirname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';

import { describe, expect, it } from 'vitest';

import * as modelTool from '../model-tool.ts';
import { STATUS_CLASS, STATUS_LABEL } from './status.ts';

const HERE = dirname(fileURLToPath(import.meta.url));

/** The relative modules a source file imports (static `import ... from './x.ts'` and `export ... from`), as absolute paths. */
function relativeImportsOf(file: string): string[] {
  const text = readFileSync(file, 'utf8');
  return [...text.matchAll(/^(?:import|export)\b[^;]*?\bfrom\s+'(\.{1,2}\/[^']+)'/gms)].map((m) => normalize(join(dirname(file), m[1] as string)));
}

/** Every module of this repo a file reaches through relative imports, the file included. */
function reachedFrom(file: string): Set<string> {
  const seen = new Set<string>();
  const visit = (f: string): void => {
    if (seen.has(f)) return;
    seen.add(f);
    for (const next of relativeImportsOf(f)) visit(next);
  };
  visit(file);
  return seen;
}

describe('the status tables', () => {
  it('label and class every node status, as the Show-the-work list shows them', () => {
    expect(STATUS_LABEL).toEqual({
      ok: 'computed',
      unverified: 'blocked: parameter unverified',
      missing_input: 'blocked: figure not published',
      undetermined: 'undetermined: the State has not decided',
      not_computable: 'not computable from public data',
      contingent: 'contingent on legislation',
      estimated: 'estimated (from range)',
    });
    expect(STATUS_CLASS).toEqual({
      ok: 'ok',
      unverified: 'unverified',
      missing_input: 'missing-input',
      undetermined: 'undetermined',
      not_computable: 'not-computable',
      contingent: 'contingent',
      estimated: 'estimated',
    });
  });

  it('are the same objects model-tool.ts exports, so every old import still works', () => {
    expect(modelTool.STATUS_LABEL).toBe(STATUS_LABEL);
    expect(modelTool.STATUS_CLASS).toBe(STATUS_CLASS);
  });
});

describe('the formula view does not pull in the /model/ tool', () => {
  const MODEL_TOOL = join(HERE, '..', 'model-tool.ts');

  it('finds the imports it walks (the walk is not empty)', () => {
    const reached = reachedFrom(join(HERE, 'math-view.ts'));
    for (const name of ['formula.ts', 'steps.ts', 'page-steps.ts', 'status.ts']) expect(reached).toContain(join(HERE, name));
    // The walk sees a model-tool import where there is one.
    expect(reachedFrom(join(HERE, 'tree-matrix.ts'))).toContain(MODEL_TOOL);
  });

  it('math-view.ts and formula.ts reach no model-tool.ts', () => {
    for (const file of ['math-view.ts', 'formula.ts', 'status.ts']) expect(reachedFrom(join(HERE, file)), file).not.toContain(MODEL_TOOL);
  });
});
