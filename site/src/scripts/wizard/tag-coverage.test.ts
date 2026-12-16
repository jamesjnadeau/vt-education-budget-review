import { describe, expect, it } from 'vitest';

import { STEP_KEYS, tagOf, walk, type CalcNode, type NodeHint, type StepKey } from '@vt-budget/model';

import { treeMatrix, type MatrixScenario } from './tree-matrix.ts';

/** The steps the membership nodes may land in. Later tasks widen this. */
const MEMBERSHIP_STEPS: readonly StepKey[] = ['students', 'extra_weight', 'sparse_small'];

const BANDS = ['prek', 'k5', 'g68', 'g912'] as const;
const PERIODS = ['earlier', 'later'] as const;

/** The plain words each band's labels use, so a key cannot sit on another band's node. */
const BAND_WORDS: Record<(typeof BANDS)[number], string> = {
  prek: 'prekindergarten',
  k5: 'kindergarten through grade five',
  g68: 'grades six through eight',
  g912: 'grades nine through 12',
};

interface Expected {
  readonly step: StepKey;
  /** `null` is "no box behind this node", for an input, and "not an input", for anything else. */
  readonly slot: string | null;
  readonly hint?: NodeHint;
}

/**
 * What each key must carry, written out from the brief's tag table
 * (step / key / slot / hint), with the per-band and per-period keys expanded.
 */
function expectedTags(): Map<string, Expected> {
  const table = new Map<string, Expected>();
  const add = (key: string, e: Expected): void => {
    if (table.has(key)) throw new Error(`expected-tag table lists ${key} twice`);
    table.set(key, e);
  };

  // students
  for (const b of BANDS) {
    for (const p of PERIODS) {
      // `FY<y> <band>` inputs behind the entered-headcount total, and the inputs behind each band's average.
      add(`students.adm.${b}.${p}`, { step: 'students', slot: `adm.${b}.${p}` });
      add(`students.adm_average.${b}.${p}`, { step: 'students', slot: `adm.${b}.${p}` });
    }
    add(`students.band_mean.${b}`, { step: 'students', slot: null });
    add(`students.band.${b}`, { step: 'students', slot: null });
  }
  add('students.rule_window', { step: 'students', slot: null, hint: 'rule_check' });
  add('students.state_placed', { step: 'students', slot: 'state_placed' });
  add('students.total', { step: 'students', slot: null });
  add('students.entered', { step: 'students', slot: null });

  // extra_weight
  for (const b of BANDS) add(`weights.grade.${b}`, { step: 'extra_weight', slot: null });
  add('weights.poverty', { step: 'extra_weight', slot: null });
  add('weights.english', { step: 'extra_weight', slot: null });
  add('weights.poverty_count', { step: 'extra_weight', slot: null });
  add('weights.english_count', { step: 'extra_weight', slot: null });
  for (const p of PERIODS) {
    add(`weights.poverty_185.${p}`, { step: 'extra_weight', slot: `poverty_185.${p}` });
    add(`weights.english_learners.${p}`, { step: 'extra_weight', slot: `english_learners.${p}` });
  }
  add('weights.grade_total', { step: 'extra_weight', slot: null });
  add('weights.demographic_total', { step: 'extra_weight', slot: null });
  add('weights.all_total', { step: 'extra_weight', slot: null });

  // sparse_small
  add('sparse.density', { step: 'sparse_small', slot: 'density' });
  add('sparse.weight', { step: 'sparse_small', slot: null });
  add('sparse.small_school.enrollment', { step: 'sparse_small', slot: 'small_school_enrollment' });
  add('sparse.small_school.weight', { step: 'sparse_small', slot: null });
  add('sparse.before_floor', { step: 'sparse_small', slot: null });
  add('sparse.prior_year', { step: 'sparse_small', slot: 'prior_year_membership' });
  add('sparse.floor', { step: 'sparse_small', slot: null });
  add('sparse.rule_floor', { step: 'sparse_small', slot: null, hint: 'rule_check' });
  add('sparse.weighted_total', { step: 'sparse_small', slot: null });
  return table;
}

const EXPECTED = expectedTags();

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
    // `sparse.density` is not reachable from any root (the engine builds the density input
    // and no node uses it), so the walk cannot see it; its own test below reads the table.
    const unreachable = new Set(['sparse.density']);
    for (const key of EXPECTED.keys()) {
      if (unreachable.has(key)) continue;
      // The per-year poverty and English-learner keys, like every other expected key, must occur somewhere.
      expect(keysSeen.has(key), `no scenario produces a node keyed ${key}`).toBe(true);
    }
  });

  it('tags the unreachable density input, in every scenario', () => {
    for (const s of matrix) {
      const tags = [...s.ctx.tags.values()].filter((t) => t.key === 'sparse.density');
      expect(tags, s.name).toEqual([{ step: 'sparse_small', key: 'sparse.density', slot: 'density' }]);
    }
  });
});

describe.each(matrix.map((s) => [s.name, s] as const))('tags on the membership tree: %s', (_name, scenario) => {
  const nodes = reachable(scenario);
  const laterYear = scenario.ctx.parameters.fiscal_year;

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

  it('gives every tagged node the step, slot and hint its key stands for', () => {
    const problems: string[] = [];
    for (const n of nodes) {
      const t = tagOf(scenario.ctx, n);
      if (t === undefined) continue;
      const want = EXPECTED.get(t.key);
      if (want === undefined) {
        problems.push(`key ${t.key} is not in the expected table ("${n.label}")`);
        continue;
      }
      const got = { step: t.step, slot: t.slot ?? null, hint: t.hint ?? null };
      expect(got, `${t.key} on "${n.label}"`).toEqual({ step: want.step, slot: want.slot, hint: want.hint ?? null });
    }
    expect(problems).toEqual([]);
  });

  it('uses one key for one label', () => {
    const labelsByKey = new Map<string, Set<string>>();
    for (const n of nodes) {
      const t = tagOf(scenario.ctx, n);
      if (t === undefined) continue;
      const labels = labelsByKey.get(t.key) ?? new Set<string>();
      labels.add(n.label);
      labelsByKey.set(t.key, labels);
    }
    const shared = [...labelsByKey].filter(([, labels]) => labels.size > 1).map(([key, labels]) => `${key}: ${[...labels].join(' | ')}`);
    expect(shared).toEqual([]);
  });

  it('puts a per-band key only on that band, and a per-year key only on that year', () => {
    const problems: string[] = [];
    for (const n of nodes) {
      const t = tagOf(scenario.ctx, n);
      if (t === undefined) continue;
      const band = BANDS.find((b) => t.key.split('.').includes(b));
      if (band !== undefined && !n.label.includes(BAND_WORDS[band])) {
        problems.push(`${t.key} is on "${n.label}", which is not about ${BAND_WORDS[band]}`);
      }
      const year = /^FY(\d{4})/.exec(n.label)?.[1];
      const period = t.key.endsWith('.later') ? laterYear : t.key.endsWith('.earlier') ? laterYear - 1 : undefined;
      if (year !== undefined && period !== undefined && Number(year) !== period) {
        problems.push(`${t.key} is on "${n.label}", which is not FY${period}`);
      }
    }
    expect(problems).toEqual([]);
  });

  it('marks the rule nodes as rule checks, and only them', () => {
    const floorOn = scenario.ctx.parameters.parameters.get('membership.hold_harmless_applies')?.value === true;
    const byKey = (key: string): CalcNode[] => nodes.filter((n) => tagOf(scenario.ctx, n)?.key === key);

    // One averaging-window rule check per band.
    expect(byKey('students.rule_window')).toHaveLength(BANDS.length);
    // The floor rule check exists exactly when the floor is off; the floor and its prior-year box exactly when it is on.
    expect(byKey('sparse.rule_floor')).toHaveLength(floorOn ? 0 : 1);
    expect(byKey('sparse.floor')).toHaveLength(floorOn ? 1 : 0);
    expect(byKey('sparse.prior_year')).toHaveLength(floorOn ? 1 : 0);

    const ruleKeys = new Set(['students.rule_window', 'sparse.rule_floor']);
    for (const n of nodes) {
      const t = tagOf(scenario.ctx, n);
      if (t === undefined) continue;
      expect(t.hint === 'rule_check', `${t.key} on "${n.label}"`).toBe(ruleKeys.has(t.key));
      if (t.hint !== 'rule_check') continue;
      expect(n.op, n.label).toBe('parameter');
      expect([0, null], n.label).toContain(n.value);
    }
  });
});
