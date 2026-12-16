import { describe, expect, it } from 'vitest';

import { STEP_KEYS, tagOf, walk, type CalcNode, type StepKey } from '@vt-budget/model';

import { treeMatrix, type MatrixScenario } from './tree-matrix.ts';

/** The steps the membership nodes may land in. Later tasks widen this. */
const MEMBERSHIP_STEPS: readonly StepKey[] = ['students', 'extra_weight', 'sparse_small'];

/** A key may repeat across labels only when it ends in a grade band. */
const BAND_SUFFIX = /\.(prek|k5|g68|g912)$/;

function reachable(scenario: MatrixScenario): CalcNode[] {
  const byId = new Map<string, CalcNode>();
  for (const root of scenario.roots) {
    walk(root, (n) => {
      if (!byId.has(n.id)) byId.set(n.id, n);
    });
  }
  return [...byId.values()];
}

const matrix = treeMatrix();

describe('the tree matrix', () => {
  it('has distinct scenario names and walks real nodes in each', () => {
    const names = matrix.map((s) => s.name);
    expect(new Set(names).size).toBe(names.length);
    for (const s of matrix) {
      expect(reachable(s).length, s.name).toBeGreaterThan(20);
    }
  });

  it('covers each tree shape the tag table names', () => {
    const keysSeen = new Set<string>();
    for (const s of matrix) {
      for (const n of reachable(s)) {
        const t = tagOf(s.ctx, n);
        if (t) keysSeen.add(t.key);
      }
    }
    for (const key of [
      'students.total',
      'students.entered',
      'students.rule_window',
      'students.state_placed',
      'students.band.prek',
      'students.band_mean.g912',
      'students.adm.k5.earlier',
      'students.adm.k5.later',
      'students.adm_average.k5.earlier',
      'students.adm_average.k5.later',
      'weights.grade.g68',
      'weights.poverty',
      'weights.english',
      'weights.poverty_185.earlier',
      'weights.poverty_185.later',
      'weights.english_learners.earlier',
      'weights.english_learners.later',
      'weights.grade_total',
      'weights.demographic_total',
      'weights.all_total',
      // `sparse.density` is not listed: the engine builds the density input but no node uses it,
      // so it is tagged and never reachable from a root.
      'sparse.weight',
      'sparse.small_school.enrollment',
      'sparse.small_school.weight',
      'sparse.before_floor',
      'sparse.prior_year',
      'sparse.floor',
      'sparse.rule_floor',
      'sparse.weighted_total',
    ]) {
      expect(keysSeen.has(key), `no scenario produces a node keyed ${key}`).toBe(true);
    }
  });
});

describe.each(matrix.map((s) => [s.name, s] as const))('tags on the membership tree: %s', (_name, scenario) => {
  const nodes = reachable(scenario);

  it('tags every node that is not a parameter, with a known step and a key', () => {
    const problems: string[] = [];
    for (const n of nodes) {
      if (n.op === 'parameter') continue;
      const t = tagOf(scenario.ctx, n);
      if (t === undefined) {
        problems.push(`untagged: ${n.op} "${n.label}"`);
        continue;
      }
      if (!STEP_KEYS.includes(t.step)) problems.push(`unknown step ${t.step}: "${n.label}"`);
      else if (!MEMBERSHIP_STEPS.includes(t.step)) problems.push(`step ${t.step} is not a membership step: "${n.label}"`);
      if (t.key === '') problems.push(`empty key: "${n.label}"`);
    }
    expect(problems).toEqual([]);
  });

  it('gives every input a slot, or an explicit null', () => {
    const problems: string[] = [];
    for (const n of nodes) {
      if (n.op !== 'input') continue;
      const t = tagOf(scenario.ctx, n);
      if (t === undefined) continue; // reported by the test above
      if (t.slot === undefined) problems.push(`no slot on "${n.label}" (${t.key})`);
    }
    expect(problems).toEqual([]);
  });

  it('uses one key for one label, except per-band keys', () => {
    const labelsByKey = new Map<string, Set<string>>();
    for (const n of nodes) {
      const t = tagOf(scenario.ctx, n);
      if (t === undefined || BAND_SUFFIX.test(t.key)) continue;
      const labels = labelsByKey.get(t.key) ?? new Set<string>();
      labels.add(n.label);
      labelsByKey.set(t.key, labels);
    }
    const shared = [...labelsByKey].filter(([, labels]) => labels.size > 1).map(([key, labels]) => `${key}: ${[...labels].join(' | ')}`);
    expect(shared).toEqual([]);
  });

  it('marks rule checks as parameter nodes worth 0 or null', () => {
    for (const n of nodes) {
      const t = tagOf(scenario.ctx, n);
      if (t?.hint !== 'rule_check') continue;
      expect(n.op, n.label).toBe('parameter');
      expect([0, null], n.label).toContain(n.value);
    }
  });
});
