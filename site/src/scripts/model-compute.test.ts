import { describe, expect, it } from 'vitest';

import { FOUNDATION_YEARS, exampleFoundationParameters, type CalcNode, type ParameterSet } from '@vt-budget/model';

import type { Mode } from './adjusted-mode.ts';
import type { RawParameterSet } from './foundation-params.ts';
import { computeModel, parametersFor } from './model-compute.ts';
import { exampleParameters, homesteadBaseRate } from './model-tool.ts';
import { readerFor } from './wizard/matrix-reader.ts';
import { buildScenario, treeMatrix, type MatrixScenario } from './wizard/tree-matrix.ts';

/** A node's shape and figures, all the way down. */
function signature(node: CalcNode): unknown {
  return [node.label, node.value, node.status, node.unit, node.inputs.length, node.inputs.map(signature)];
}

const FOUNDATION_KEYS = new Set(exampleFoundationParameters().parameters.keys());

/** The scenario's set without the foundation keys, and the foundation set as the page hands it in. */
function split(parameters: ParameterSet): { base: ParameterSet; raw: RawParameterSet } {
  const base = { ...parameters, parameters: new Map([...parameters.parameters].filter(([key]) => !FOUNDATION_KEYS.has(key))) };
  const f = exampleFoundationParameters();
  const raw: RawParameterSet = { fiscal_year: f.fiscal_year, status: f.status, note: f.note, parameters: [...f.parameters.values()], inputs: [...f.inputs.values()] };
  return { base, raw };
}

function pageRun(s: MatrixScenario) {
  const adjusted = s.boxes.povertyEarlier !== undefined || s.boxes.englishEarlier !== undefined;
  // A live mode: the scenario's own set is passed in, and the card's price series is the scenario's (example mode would use the stand-in one).
  const mode: Mode = { kind: 'live', year: s.parameters.fiscal_year, adjusted };
  const { base, raw } = s.foundation === null ? { base: s.parameters, raw: null } : split(s.parameters);
  return {
    base,
    computed: computeModel(readerFor(s.boxes, s.foundation), {
      mode,
      parameters: base,
      foundation: { set: raw, series: s.foundation?.series ?? null },
      estimates: s.boxes.estimates ?? new Map(),
    }),
  };
}

describe('computeModel', () => {
  it('computeModel builds what the tree matrix builds, scenario by scenario', () => {
    const scenarios = treeMatrix();
    expect(scenarios.length).toBeGreaterThan(40);
    let withCard = 0;
    for (const s of scenarios) {
      const { base, computed } = pageRun(s);
      expect(computed, s.name).not.toBeNull();
      if (computed === null) continue;
      // The page fills a blank statewide rate box with the year's base rate; the matrix can leave it null.
      const expected =
        s.foundation !== null && s.foundation.boxes.statewideRate === null
          ? buildScenario(s.name, s.parameters, s.boxes, { ...s.foundation, boxes: { ...s.foundation.boxes, statewideRate: homesteadBaseRate(base) } })
          : s;
      const ownRoots = s.compare === null ? expected.roots : expected.roots.slice(0, 6);
      expect(computed.result.roots.map(signature), s.name).toEqual(ownRoots.map(signature));
      expect(computed.result.compare === null, s.name).toBe(expected.compare === null);
      if (expected.compare !== null && computed.result.compare !== null) {
        withCard += 1;
        for (const y of FOUNDATION_YEARS) {
          expect(computed.result.compare.rootsFor(y).map(signature), `${s.name} ${y}`).toEqual(expected.compare.rootsFor(y).map(signature));
        }
      }
    }
    expect(withCard).toBe(3);
  });

  it('computeModel returns null with no parameter file', () => {
    const empty = parametersFor({ kind: 'live', year: 2099, adjusted: false }, []);
    expect(computeModel(() => '', { mode: { kind: 'live', year: 2099, adjusted: false }, parameters: empty, foundation: { set: null, series: null }, estimates: new Map() })).toBeNull();
  });

  it('parametersFor picks the example set or the live year', () => {
    expect(parametersFor({ kind: 'example' }, []).parameters.size).toBe(exampleParameters().parameters.size);
    const raw: RawParameterSet = { fiscal_year: 2026, status: 'verified', note: null, parameters: [...exampleParameters().parameters.values()] };
    expect(parametersFor({ kind: 'live', year: 2026, adjusted: true }, [raw]).fiscal_year).toBe(2026);
  });
});
