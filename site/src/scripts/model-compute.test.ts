import { describe, expect, it } from 'vitest';

import { FOUNDATION_YEARS, exampleFoundationParameters, tagOf, walk, type CalcNode, type ParameterSet } from '@vt-budget/model';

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
      stateLoad: s.boxes.stateLoad ?? null,
    }),
  };
}

const MILTON_NAME = "FY2026 file, the State's figures for a district";

/** The 7 keys of AOE's own weighted amounts. */
const PUBLISHED_KEYS = [
  'weights.grade.prek.published',
  'weights.grade.g68.published',
  'weights.grade.g912.published',
  'weights.poverty.published',
  'weights.english.published',
  'sparse.weight.published',
  'sparse.small_school.published',
];

function scenarioNamed(name: string): MatrixScenario {
  const found = treeMatrix().find((s) => s.name === name);
  if (found === undefined) throw new Error(`no scenario named ${name}`);
  return found;
}

/**
 * `computeModel` on a scenario's boxes with some boxes retyped (by DOM id), its State load kept,
 * in `mode` (the scenario's own year, plain, by default) with `parameters` (the scenario's).
 */
function runWith(
  s: MatrixScenario,
  typed: Readonly<Record<string, string>> = {},
  options: { mode?: Mode; parameters?: ParameterSet } = {},
) {
  const base = readerFor(s.boxes, null);
  const computed = computeModel((id) => typed[id] ?? base(id), {
    mode: options.mode ?? { kind: 'live', year: s.parameters.fiscal_year, adjusted: false },
    parameters: options.parameters ?? s.parameters,
    foundation: { set: null, series: null },
    estimates: new Map(),
    stateLoad: s.boxes.stateLoad ?? null,
  });
  if (computed === null) throw new Error('computeModel gave null');
  return computed;
}

/** Every node under the run's roots, each with its tag key (undefined when untagged). */
function nodes(computed: NonNullable<ReturnType<typeof computeModel>>): Array<{ node: CalcNode; key: string | undefined }> {
  const byId = new Map<string, CalcNode>();
  for (const root of computed.result.roots) walk(root, (n) => void (byId.has(n.id) || byId.set(n.id, n)));
  return [...byId.values()].map((node) => ({ node, key: tagOf(computed.result.ctx, node)?.key }));
}

const keysOf = (computed: NonNullable<ReturnType<typeof computeModel>>): Set<string> =>
  new Set(nodes(computed).flatMap(({ key }) => (key === undefined ? [] : [key])));

const keyed = (computed: NonNullable<ReturnType<typeof computeModel>>, key: string): CalcNode[] =>
  nodes(computed).filter((n) => n.key === key).map((n) => n.node);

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
    // The district scenario is among them, with its State load.
    expect(scenarios.filter((s) => s.boxes.stateLoad !== undefined).map((s) => s.name)).toEqual([MILTON_NAME]);
  });

  describe("the State's figures for a loaded district", () => {
    const milton = scenarioNamed(MILTON_NAME);

    it("the State's figures for Milton", () => {
      const computed = runWith(milton);
      expect(Math.abs((computed.membership.total.value as number) - 2417.47)).toBeLessThanOrEqual(0.01);
      expect(Math.round((computed.rate.billedRate.value as number) * 1e4) / 1e4).toBe(1.2462);
      expect(computed.state?.fully).toBe(true);
      expect(computed.state?.computed).toEqual(new Set());
      expect(computed.state?.edited).toEqual(new Set());
      expect(computed.result.stateCounts).toBe(true);
      for (const key of PUBLISHED_KEYS) expect(keysOf(computed).has(key), key).toBe(true);
    });

    it('editing one box switches only its part', () => {
      const econ = runWith(milton, { econ: '700' });
      expect(econ.membership.total.value).toBeCloseTo(2497.49, 6);
      expect(keysOf(econ).has('weights.poverty')).toBe(true);
      expect(keysOf(econ).has('weights.poverty.published')).toBe(false);
      expect(keysOf(econ).has('weights.english.published')).toBe(true);
      expect(econ.state?.computed).toEqual(new Set(['poverty']));
      expect(econ.state?.fully).toBe(false);
      expect(econ.state?.edited).toEqual(new Set(['econ']));
      expect(econ.result.stateCounts).toBe(true);

      const density = runWith(milton, { density: '40' });
      expect(density.membership.total.value).toBeCloseTo(2594.5252, 6);
      const sparse = keyed(density, 'sparse.weight');
      expect(sparse).toHaveLength(1);
      expect(sparse[0]!.value).toBeCloseTo(177.0552, 6);
      expect(keysOf(density).has('sparse.weight.published')).toBe(false);
      expect(density.state?.computed).toEqual(new Set(['sparsity', 'small_school']));

      const band = runWith(milton, { 'k5-2': '600' });
      expect(keyed(band, 'students.band_mean.k5').filter((n) => n.op === 'input')).toEqual([]);
      expect(keysOf(band).has('weights.grade.g68.published')).toBe(false);
      expect(keysOf(band).has('weights.poverty.published')).toBe(true);
      expect(band.state?.computed).toEqual(new Set(['counts', 'sparsity']));
      expect(band.result.stateCounts).toBe(false);

      const spending = runWith(milton, { spending: '1' });
      for (const key of PUBLISHED_KEYS) expect(keysOf(spending).has(key), key).toBe(true);
      expect(spending.state?.fully).toBe(true);

      const back = runWith(milton, { econ: '622.310' });
      expect(back.state?.fully).toBe(true);
      expect(back.membership.total.value).toBeCloseTo(2417.47, 6);
    });

    it("adjusted mode with the State's parts does not throw and averages poverty and EL", () => {
      const run = () =>
        runWith(milton, { 'econ-prior': '548.25', 'el-prior': '41.95' }, { mode: { kind: 'live', year: 2026, adjusted: true } });
      expect(run).not.toThrow();
      const computed = run();
      expect(computed.membership.total.value).toBeCloseTo(2374.28615, 6);
      expect(computed.state?.computed).toEqual(new Set(['poverty', 'english']));
      expect(keysOf(computed).has('weights.poverty.published')).toBe(false);
      expect(keysOf(computed).has('weights.english.published')).toBe(false);
      expect(computed.result.stateCounts).toBe(true);
    });

    it('a State load is ignored in another year', () => {
      const fy2027 = scenarioNamed('FY2027 file').parameters;
      const computed = runWith(milton, {}, { mode: { kind: 'live', year: 2027, adjusted: false }, parameters: fy2027 });
      expect(computed.state).toBeNull();
      expect(computed.result.stateCounts).toBe(false);
      expect([...keysOf(computed)].filter((k) => k.endsWith('.published'))).toEqual([]);
      // Nor in the example, nor when the mode's year is not the parameter set's.
      expect(runWith(milton, {}, { mode: { kind: 'example' } }).state).toBeNull();
      expect(runWith(milton, {}, { mode: { kind: 'live', year: 2027, adjusted: false } }).state).toBeNull();
    });

    it("the tree-matrix mirror and computeModel agree with an edited box", () => {
      // Each edit switches a different part: density -> sparsity and small school, econ -> poverty,
      // a band -> the counts and sparsity. The mirror builds from the edited boxes with the same load.
      const edits: Array<[string, Partial<typeof milton.boxes>, Record<string, string>]> = [
        ["density '40'", { density: 40 }, { density: '40' }],
        ["econ '700'", { poverty: 700 }, { econ: '700' }],
        ["density '40' and econ '700'", { density: 40, poverty: 700 }, { density: '40', econ: '700' }],
        ["k5-2 '600'", { later: { ...milton.boxes.later, k5: 600 } }, { 'k5-2': '600' }],
      ];
      for (const [label, boxes, typed] of edits) {
        const mirror = buildScenario(label, milton.parameters, { ...milton.boxes, ...boxes });
        const computed = runWith(milton, typed);
        expect(computed.state?.fully, label).toBe(false);
        expect(mirror.compare, label).toBeNull();
        expect(computed.result.roots.map(signature), label).toEqual(mirror.roots.map(signature));
      }
    });

    it('with no State load, the same boxes give the page\'s own count', () => {
      const { stateLoad: _drop, ...boxes } = milton.boxes;
      const computed = runWith({ ...milton, boxes });
      expect(computed.state).toBeNull();
      expect(computed.result.stateCounts).toBe(false);
      expect([...keysOf(computed)].filter((k) => k.endsWith('.published'))).toEqual([]);
    });
  });

  describe('several small schools', () => {
    const base = scenarioNamed('FY2027 file');
    const NO_SCHOOLS: Record<string, string> = { 'small-school-name': '', 'small-school-enrollment': '' };
    const run = (typed: Record<string, string>) => runWith(base, { ...NO_SCHOOLS, ...typed });
    type Computed = NonNullable<ReturnType<typeof computeModel>>;
    const labels = (c: Computed) => keyed(c, 'sparse.small_school.weight').map((n) => n.label);
    /** Each school's enrollment node: its label and the slot its tag carries. */
    const slots = (c: Computed) =>
      nodes(c)
        .filter((n) => n.key === 'sparse.small_school.enrollment')
        .map(({ node }) => ({ label: node.label, slot: tagOf(c.result.ctx, node)?.slot }));

    it('reads rows 1 and 3 with row 2 blank; school 3 carries slot 3', () => {
      const c = run({ density: '20', 'small-school-name': 'A', 'small-school-enrollment': '80', 'small-school-name-3': 'C', 'small-school-enrollment-3': '120' });
      expect(labels(c)).toEqual(['Additional weighting for the small school A', 'Additional weighting for the small school C']);
      expect(slots(c)).toEqual([
        { label: 'A average two-year enrollment', slot: 'small_school_enrollment' },
        { label: 'C average two-year enrollment', slot: 'small_school_enrollment_3' },
      ]);
    });

    it('a blank-named row 2 with a named row 3: school 3 keeps row 3, not 2', () => {
      const c = run({ density: '20', 'small-school-name-2': '', 'small-school-enrollment-2': '50', 'small-school-name-3': 'C', 'small-school-enrollment-3': '120' });
      expect(labels(c)).toEqual(['Additional weighting for the small school C']);
      expect(slots(c).map((s) => s.slot)).toEqual(['small_school_enrollment_3']);
    });

    it('a name of only spaces in a middle row is ignored', () => {
      const c = run({ density: '20', 'small-school-name': 'A', 'small-school-enrollment': '80', 'small-school-name-2': '   ', 'small-school-enrollment-2': '50', 'small-school-name-3': 'C', 'small-school-enrollment-3': '120' });
      expect(labels(c)).toEqual(['Additional weighting for the small school A', 'Additional weighting for the small school C']);
      expect(slots(c).map((s) => s.slot)).toEqual(['small_school_enrollment', 'small_school_enrollment_3']);
    });

    it('a named row with no enrollment gives no weight (as with one school) and does not shift the next', () => {
      const c = run({ density: '20', 'small-school-name': 'A', 'small-school-name-2': 'B', 'small-school-enrollment-2': '60' });
      expect(labels(c)).toEqual(['Additional weighting for the small school B']);
      expect(slots(c).map((s) => s.slot)).toEqual(['small_school_enrollment_2']);
    });

    it('reads up to row 10', () => {
      const c = run({ density: '20', 'small-school-name-10': 'Ten', 'small-school-enrollment-10': '70' });
      expect(slots(c)).toEqual([{ label: 'Ten average two-year enrollment', slot: 'small_school_enrollment_10' }]);
    });

    it('with only row 1 filled, blank extra rows change nothing', () => {
      const typed = { density: '20', 'small-school-name': 'A', 'small-school-enrollment': '80' };
      const one = run(typed);
      const blanks = run({ ...typed, 'small-school-name-2': '', 'small-school-enrollment-2': '', 'small-school-name-3': '  ' });
      expect(blanks.result.roots.map(signature)).toEqual(one.result.roots.map(signature));
      expect(labels(one)).toEqual(['Additional weighting for the small school A']);
      expect(slots(one)).toEqual([{ label: 'A average two-year enrollment', slot: 'small_school_enrollment' }]);
    });

    const three = { 'small-school-name': 'A', 'small-school-enrollment': '80', 'small-school-name-2': 'B', 'small-school-enrollment-2': '60', 'small-school-name-3': 'C', 'small-school-enrollment-3': '120' };

    it('density blank: several named schools give no school weights, as with one', () => {
      const c = run({ ...three, density: '' });
      const one = run({ 'small-school-name': 'A', 'small-school-enrollment': '80', density: '' });
      // The engine's single "density not supplied" placeholder, not a weight per school.
      expect(labels(c)).toEqual(['Additional weighting for small schools']);
      expect(slots(c)).toEqual([]);
      expect(c.result.roots.map(signature)).toEqual(one.result.roots.map(signature));
    });

    it('density above 55: several named schools give no school weights, as with one', () => {
      const c = run({ ...three, density: '56' });
      expect(labels(c)).toEqual([]);
      expect(slots(c)).toEqual([]);
    });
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
