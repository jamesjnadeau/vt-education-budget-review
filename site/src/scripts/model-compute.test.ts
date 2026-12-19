import { describe, expect, it } from 'vitest';

import { FOUNDATION_YEARS, exampleFoundationParameters, type CalcNode, type ParameterSet } from '@vt-budget/model';

import type { Mode } from './adjusted-mode.ts';
import type { RawParameterSet } from './foundation-params.ts';
import { computeModel, parametersFor, type BoxReader } from './model-compute.ts';
import { exampleParameters, homesteadBaseRate } from './model-tool.ts';
import { buildScenario, treeMatrix, type Boxes, type FoundationSetup, type MatrixScenario } from './wizard/tree-matrix.ts';

const blankable = (n: number | null | undefined): string => (n === null || n === undefined ? '' : String(n));

/** A reader over a matrix scenario's boxes, by the page's DOM ids; the card boxes only when the scenario has the card. */
export function readerFor(boxes: Boxes, foundation: FoundationSetup | null): BoxReader {
  const ids: Record<string, string> = {
    'prek-1': blankable(boxes.earlier.prek),
    'k5-1': blankable(boxes.earlier.k5),
    'g68-1': blankable(boxes.earlier.g68),
    'g912-1': blankable(boxes.earlier.g912),
    'prek-2': blankable(boxes.later.prek),
    'k5-2': blankable(boxes.later.k5),
    'g68-2': blankable(boxes.later.g68),
    'g912-2': blankable(boxes.later.g912),
    'state-placed': blankable(boxes.statePlaced),
    econ: blankable(boxes.poverty),
    el: blankable(boxes.english),
    'econ-prior': blankable(boxes.povertyEarlier),
    'el-prior': blankable(boxes.englishEarlier),
    density: blankable(boxes.density),
    'small-school-name': boxes.smallSchoolName,
    'small-school-enrollment': blankable(boxes.smallSchoolEnrollment),
    'prior-year-membership': blankable(boxes.priorYear),
    spending: blankable(boxes.spending),
    cla: blankable(boxes.cla),
    'statewide-avg': blankable(boxes.statewideAverage),
    'capital-reserve': blankable(boxes.capitalReserve),
    'bond-exclusion': blankable(boxes.bondExclusion),
    'act84-decrease': blankable(boxes.act84Decrease),
  };
  if (foundation !== null) {
    ids['fy2025-spending'] = blankable(foundation.boxes.fy2025Spending);
    ids['foundation-rate'] = blankable(foundation.boxes.statewideRate);
    ids['foundation-yield'] = blankable(foundation.boxes.supplementalYield);
  }
  return (id) => ids[id] ?? null;
}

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
