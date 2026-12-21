import { describe, expect, it } from 'vitest';

import { ACT_169_FIRST_FISCAL_YEAR, STEP_KEYS, excessSpendingInputLabels, tagOf, walk, type CalcNode, type NodeHint, type StepKey } from '@vt-budget/model';

import { treeMatrix, type MatrixScenario } from './tree-matrix.ts';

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
  /**
   * The whole label of every node the key may sit on, anchored at both ends. Written from the engine's
   * label strings, and so that no two keys that sit side by side in the tree can match each other's node.
   */
  readonly label: RegExp;
  readonly hint?: NodeHint;
  /** An op whose node carries no hint although the key's other nodes do (the suspended `Excess spending`). */
  readonly noHintOnOp?: CalcNode['op'];
  /** From this fiscal year on the key's node carries no hint (the threshold is rounded only before FY2028). */
  readonly noHintFromYear?: number;
}

/** A pattern for exactly this label, with the town name or fiscal year left to the caller's wildcards. */
const exact = (label: string): RegExp => new RegExp(`^${label.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`);
const FY = 'FY\\d{4}';

/**
 * What each key must carry, written out from the brief's tag table
 * (step / key / slot / hint), with the per-band and per-period keys expanded,
 * and the label the engine gives the node each key names.
 */
function expectedTags(): Map<string, Expected> {
  const table = new Map<string, Expected>();
  const add = (key: string, e: Expected): void => {
    if (table.has(key)) throw new Error(`expected-tag table lists ${key} twice`);
    table.set(key, e);
  };

  // students
  for (const b of BANDS) {
    const words = BAND_WORDS[b];
    for (const p of PERIODS) {
      // `FY<y> <band>` inputs behind the entered-headcount total, and the inputs behind each band's average.
      add(`students.adm.${b}.${p}`, { step: 'students', slot: `adm.${b}.${p}`, label: new RegExp(`^${FY} ${words}$`) });
      add(`students.adm_average.${b}.${p}`, {
        step: 'students',
        slot: `adm.${b}.${p}`,
        label: new RegExp(`^${FY} average daily membership, ${words}$`),
      });
    }
    add(`students.band_mean.${b}`, { step: 'students', slot: null, label: exact(`Long-term membership, ${words}`) });
    add(`students.band.${b}`, {
      step: 'students',
      slot: null,
      label: exact(`Long-term membership under the statutory averaging rule, ${words}`),
    });
  }
  add('students.rule_window', {
    step: 'students',
    slot: null,
    hint: 'rule_check',
    label: /^(the averaging window|number of school years averaged into long-term membership) \(applied as a rule, contributing no pupils\)$/,
  });
  add('students.state_placed', {
    step: 'students',
    slot: 'state_placed',
    label: exact('State-placed students, full-time equivalent, most recent year'),
  });
  add('students.total', { step: 'students', slot: null, label: exact('Long-term membership') });
  add('students.entered', { step: 'students', slot: null, label: exact('Students entered across the averaged years') });

  // extra_weight
  for (const b of BANDS) {
    add(`weights.grade.${b}`, { step: 'extra_weight', slot: null, label: exact(`Additional weighting for ${BAND_WORDS[b]}`) });
  }
  add('weights.poverty', {
    step: 'extra_weight',
    slot: null,
    label: exact('Additional weighting for pupils at or below 185 percent of the federal poverty level'),
  });
  add('weights.english', { step: 'extra_weight', slot: null, label: exact('Additional weighting for English learner pupils') });
  add('weights.poverty_count', {
    step: 'extra_weight',
    slot: null,
    label: new RegExp(`^Pupils in poverty, average of ${FY} and ${FY}$`),
  });
  add('weights.english_count', {
    step: 'extra_weight',
    slot: null,
    label: new RegExp(`^English learner pupils, average of ${FY} and ${FY}$`),
  });
  // The later year's box reads as the bare phrase in a year with no earlier-year box, and as `FY<y> ...` otherwise.
  add('weights.poverty_185.earlier', {
    step: 'extra_weight',
    slot: 'poverty_185.earlier',
    label: new RegExp(`^${FY} pupils in poverty$`),
  });
  add('weights.poverty_185.later', {
    step: 'extra_weight',
    slot: 'poverty_185.later',
    label: new RegExp(`^(${FY} pupils in poverty|Pupils whose family is at or below 185 percent of FPL)$`),
  });
  add('weights.english_learners.earlier', {
    step: 'extra_weight',
    slot: 'english_learners.earlier',
    label: new RegExp(`^${FY} english learner pupils$`, 'i'),
  });
  add('weights.english_learners.later', {
    step: 'extra_weight',
    slot: 'english_learners.later',
    label: new RegExp(`^(${FY} english learner pupils|English learner pupils)$`, 'i'),
  });
  add('weights.grade_total', { step: 'extra_weight', slot: null, label: exact('Extra pupils from grade weights') });

  // extra_weight and sparse_small: AOE's own amounts for a loaded FY2026 district, taken as published
  // (membership.ts, published_weights; the same table as model/src/combine-tags.test.ts). No box links them.
  const AS_PUBLISHED = ', as the Agency of Education published it';
  for (const b of ['prek', 'g68', 'g912'] as const) {
    add(`weights.grade.${b}.published`, { step: 'extra_weight', slot: null, label: exact(`Additional weighting for ${BAND_WORDS[b]}${AS_PUBLISHED}`) });
  }
  add('weights.poverty.published', {
    step: 'extra_weight',
    slot: null,
    label: exact(`Additional weighting for pupils at or below 185 percent of the federal poverty level${AS_PUBLISHED}`),
  });
  add('weights.english.published', { step: 'extra_weight', slot: null, label: exact(`Additional weighting for English learner pupils${AS_PUBLISHED}`) });
  add('sparse.weight.published', { step: 'sparse_small', slot: null, label: exact(`Additional weighting for low population density${AS_PUBLISHED}`) });
  add('sparse.small_school.published', { step: 'sparse_small', slot: null, label: exact(`Additional weighting for small schools${AS_PUBLISHED}`) });

  // sparse_small
  // The two weight totals include the sparsity and small-school weights, so they sit on the sparse step.
  add('weights.demographic_total', { step: 'sparse_small', slot: null, label: exact('Extra pupils from demographic weights') });
  add('weights.all_total', { step: 'sparse_small', slot: null, label: exact('Extra pupils from all weights') });
  add('sparse.density', { step: 'sparse_small', slot: 'density', label: exact('Persons per square mile in the district') });
  add('sparse.weight', { step: 'sparse_small', slot: null, label: exact('Additional weighting for low population density') });
  add('sparse.small_school.enrollment', {
    step: 'sparse_small',
    slot: 'small_school_enrollment',
    label: /^.+ average two-year enrollment$/,
  });
  add('sparse.small_school.weight', {
    step: 'sparse_small',
    slot: null,
    label: /^Additional weighting for (small schools|the small school .+)$/,
  });
  add('sparse.before_floor', {
    step: 'sparse_small',
    slot: null,
    label: exact('Weighted long-term membership before the hold harmless floor'),
  });
  add('sparse.prior_year', {
    step: 'sparse_small',
    slot: 'prior_year_membership',
    label: exact('Weighted long-term membership in the previous year'),
  });
  add('sparse.floor', { step: 'sparse_small', slot: null, label: exact('Hold harmless floor') });
  add('sparse.rule_floor', {
    step: 'sparse_small',
    slot: null,
    hint: 'rule_check',
    label: /^whether the hold harmless floor( under § 4010\(e\))? applies( in this fiscal year)? \(applied as a rule, contributing no pupils\)$/,
  });
  add('sparse.weighted_total', { step: 'sparse_small', slot: null, label: exact('Weighted long-term membership') });

  // spending_town
  add('spend.spending', { step: 'spending_town', slot: 'spending', label: exact('Education spending') });
  add('spend.per_pupil', { step: 'spending_town', slot: null, label: exact('Per pupil education spending') });
  add('spend.cla', { step: 'spending_town', slot: 'cla', label: /^.+ common level of appraisal$/ });
  add('spend.cla_ratio', {
    step: 'spending_town',
    slot: null,
    hint: 'state_rounded_4',
    label: /^.+ common level of appraisal over the statewide adjustment$/,
  });

  // state_figure
  // Two inputs are worded by fiscal year (2026 Acts No. 169, from FY2028):
  // either wording is right here; model/src/act169-labels.test.ts pins which
  // year gets which.
  const byYear = (key: 'statewideAverage' | 'bondExclusion'): RegExp =>
    new RegExp(
      [2027, 2028].map((fy) => exact(excessSpendingInputLabels(fy)[key]).source).join('|'),
    );
  add('state.average', {
    step: 'state_figure',
    slot: 'statewide_average',
    label: byYear('statewideAverage'),
  });
  // Rounded to a whole dollar only before FY2028 (owner decision 2026-12-20: no FY2028 threshold is published).
  add('state.threshold', {
    step: 'state_figure',
    slot: null,
    hint: 'state_rounded_dollar',
    noHintFromYear: ACT_169_FIRST_FISCAL_YEAR,
    label: exact('Excess spending threshold'),
  });
  add('state.capital_reserve', {
    step: 'state_figure',
    slot: 'capital_reserve',
    label: exact('Capital reserve fund draws more than five years old'),
  });
  // The 150% product between the capital reserve box and the net adjustment; the brief's table does not name it.
  add('state.capital_reserve_counted', {
    step: 'state_figure',
    slot: null,
    label: exact('Capital reserve amount counted toward excess spending (150%)'),
  });
  add('state.bond', {
    step: 'state_figure',
    slot: 'bond_exclusion',
    label: byYear('bondExclusion'),
  });
  add('state.net_adjustment', {
    step: 'state_figure',
    slot: null,
    label: exact('Net adjustment to education spending for the excess spending test'),
  });
  add('state.per_pupil_adjustment', {
    step: 'state_figure',
    slot: null,
    label: exact('Per pupil adjustment for the excess spending test'),
  });
  add('state.compared', {
    step: 'state_figure',
    slot: null,
    label: exact('Per pupil spending compared to the excess spending threshold'),
  });
  // The difference clamps at zero; the suspended year's `passthrough` has no hint.
  add('state.excess', {
    step: 'state_figure',
    slot: null,
    hint: 'clamped_at_0',
    noHintOnOp: 'passthrough',
    label: exact('Excess spending'),
  });
  add('state.plus_excess', {
    step: 'state_figure',
    slot: null,
    label: exact('Per pupil education spending plus excess spending'),
  });
  add('state.vs_yield', {
    step: 'state_figure',
    slot: null,
    label: exact('Spending relative to the property dollar equivalent yield'),
  });
  add('state.adjustment', {
    step: 'state_figure',
    slot: null,
    label: exact('Education property tax spending adjustment'),
  });
  add('state.equalized', { step: 'state_figure', slot: null, hint: 'state_rounded_4', label: exact('Equalized homestead education tax rate') });
  add('state.act84_input', {
    step: 'state_figure',
    slot: 'act84_decrease',
    label: exact('Fiscal year 2025 Act 84 homestead rate decrease'),
  });
  add('state.act84_phased', { step: 'state_figure', slot: null, label: exact('Act 84 decrease phased in for this year') });
  add('state.act84_decrease', {
    step: 'state_figure',
    slot: null,
    hint: 'rounded',
    label: exact('Act 84 transition decrease to the equalized homestead rate'),
  });
  add('state.act84_after', {
    step: 'state_figure',
    slot: null,
    label: exact('Equalized homestead rate less the Act 84 decrease'),
  });
  add('state.act84_floor', {
    step: 'state_figure',
    slot: null,
    label: exact('Equalized homestead education tax rate after the Act 84 transition'),
  });

  // result
  add('result.billed', { step: 'result', slot: null, label: /^.+ homestead education tax rate as billed$/ });

  // compare: the foundation formula's card (model/src/foundation-payment.ts). Each key is the same in every
  // year FY2030 to FY2034. Labels are written out from that file; the apostrophes are the curly ones it uses.
  // The price change is data, not a box: an input with no slot, as the weights' placeholder inputs have none.
  add('compare.price_ratio', {
    step: 'compare',
    slot: null,
    hint: 'data',
    label: /^Price change from FY2025 to (FY\d{4}|the latest full year)$/,
  });
  add('compare.base_today', { step: 'compare', slot: null, hint: 'rounded_up', label: exact('Base amount per pupil, in today’s dollars') });
  add('compare.prek_weighted', { step: 'compare', slot: null, label: exact('Prekindergarten pupils, weighted') });
  add('compare.poverty_weighted', { step: 'compare', slot: null, label: exact('Pupils from low-income families, weighted') });
  add('compare.english_weighted', { step: 'compare', slot: null, label: exact('English learners, weighted at the lowest level') });
  add('compare.weighted_membership', { step: 'compare', slot: null, label: exact('Weighted pupils under the new formula') });
  add('compare.formula_payment', { step: 'compare', slot: null, label: exact('Formula payment') });
  add('compare.fy2025_spending', {
    step: 'compare',
    slot: 'fy2025_spending',
    label: exact('Your district’s education spending in FY2025'),
  });
  add('compare.fy2025_spending_today', {
    step: 'compare',
    slot: null,
    hint: 'rounded_up',
    label: exact('FY2025 education spending, in today’s dollars'),
  });
  add('compare.gap', { step: 'compare', slot: null, label: exact('Gap between FY2025 spending and the formula payment') });
  add('compare.statewide_rate', { step: 'compare', slot: 'statewide_rate', label: exact('Statewide tax rate to assume') });
  add('compare.supplemental_yield', { step: 'compare', slot: 'supplemental_yield', label: exact('Yield for extra spending') });
  add('compare.statewide_part_billed', { step: 'compare', slot: null, label: exact('Statewide part of the rate, as billed') });
  add('compare.rate_gap', { step: 'compare', slot: null, label: exact('Today’s rate above the statewide rate') });
  add('compare.phase_in_amount', { step: 'compare', slot: null, label: exact('Share of the gap added this year') });
  add('compare.payment', { step: 'compare', slot: null, label: exact('Payment from the State') });
  add('compare.cap_per_pupil', { step: 'compare', slot: null, label: exact('Limit on extra spending per pupil') });
  add('compare.cap', { step: 'compare', slot: null, label: exact('Limit on extra spending') });
  add('compare.excess', { step: 'compare', slot: null, hint: 'clamped_at_0', label: exact('Spending above the payment') });
  add('compare.supplemental', { step: 'compare', slot: null, label: exact('Extra spending voters approve') });
  add('compare.supplemental_per_pupil', { step: 'compare', slot: null, label: exact('Extra spending per pupil') });
  add('compare.extra_part_equalized', { step: 'compare', slot: null, label: exact('Extra part of the rate') });
  add('compare.extra_part_billed', { step: 'compare', slot: null, label: exact('Extra part of the rate, as billed') });
  add('compare.rate_phase_in', { step: 'compare', slot: null, label: exact('Share of the gap kept this year') });
  add('compare.equalized_rate', {
    step: 'compare',
    slot: null,
    label: exact('Rate under the new formula, before your town’s appraisal ratio'),
  });
  add('compare.billed_rate', { step: 'compare', slot: null, label: exact('Rate under the new formula, as billed') });
  add('compare.difference', { step: 'compare', slot: null, label: exact('Change from today’s rate') });
  return table;
}

const EXPECTED = expectedTags();

/** The nodes under a scenario's roots that carry `key`. */
function byKey(scenario: MatrixScenario, key: string): CalcNode[] {
  return reachable(scenario).filter((n) => tagOf(scenario.ctx, n)?.key === key);
}

function scenarioNamed(name: string): MatrixScenario {
  const found = matrix.find((s) => s.name === name);
  if (found === undefined) throw new Error(`no scenario named ${name}`);
  return found;
}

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
    // The State's-figures scenario uses AOE's sparsity and small-school amounts, so the engine reads no
    // density and builds no density input there.
    for (const s of matrix.filter((m) => !m.name.includes("the State's figures"))) {
      const tags = [...s.ctx.tags.values()].filter((t) => t.key === 'sparse.density');
      expect(tags, s.name).toEqual([{ step: 'sparse_small', key: 'sparse.density', slot: 'density' }]);
    }
    const state = matrix.filter((m) => m.name.includes("the State's figures"));
    expect(state).toHaveLength(1);
    for (const s of state) expect([...s.ctx.tags.values()].filter((t) => t.key === 'sparse.density'), s.name).toEqual([]);
  });
});

describe.each(matrix.map((s) => [s.name, s] as const))('tags on the tree: %s', (_name, scenario) => {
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
      // A `data` input (the price change) is a figure from a public series, not a box: it has no slot to name.
      if (t.slot === undefined && t.hint !== 'data') problems.push(`no slot on "${n.label}" (${t.key})`);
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
      const wantHint =
        want.noHintOnOp === n.op || (want.noHintFromYear !== undefined && laterYear >= want.noHintFromYear) ? null : (want.hint ?? null);
      expect(got, `${t.key} on "${n.label}"`).toEqual({ step: want.step, slot: want.slot, hint: wantHint });
      expect(n.label, `${t.key} is on a node labelled "${n.label}"`).toMatch(want.label);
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

    // One averaging-window rule check per band.
    expect(byKey(scenario, 'students.rule_window')).toHaveLength(BANDS.length);
    // The floor rule check exists exactly when the floor is off; the floor and its prior-year box exactly when it is on.
    expect(byKey(scenario, 'sparse.rule_floor')).toHaveLength(floorOn ? 0 : 1);
    expect(byKey(scenario, 'sparse.floor')).toHaveLength(floorOn ? 1 : 0);
    expect(byKey(scenario, 'sparse.prior_year')).toHaveLength(floorOn ? 1 : 0);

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

  it('has each tax node the year and the boxes call for, once', () => {
    const params = scenario.ctx.parameters.parameters;
    const suspended = params.get('tax.excess_spending_suspended')?.value === true;
    const hasTransition = params.has('tax.transition.phase_out_share');
    const once = [
      'spend.spending',
      'spend.per_pupil',
      'spend.cla',
      'spend.cla_ratio',
      'state.excess',
      'state.plus_excess',
      'state.vs_yield',
      'state.adjustment',
      'state.equalized',
      'result.billed',
    ];
    for (const key of once) expect(byKey(scenario, key), key).toHaveLength(1);

    // A suspended year consults no threshold, no statewide average and no adjustment.
    for (const key of ['state.average', 'state.threshold']) expect(byKey(scenario, key), key).toHaveLength(suspended ? 0 : 1);
    // The two adjustment boxes and the compared sum come together, and only in a year that is not suspended.
    const adjustments = ['state.capital_reserve', 'state.bond', 'state.compared'].map((key) => byKey(scenario, key).length);
    expect(adjustments[0]).toBeLessThanOrEqual(suspended ? 0 : 1);
    expect(adjustments).toEqual([adjustments[0], adjustments[0], adjustments[0]]);

    // The Act 84 chain exists exactly in a year whose file has the transition.
    const act84 = ['state.act84_input', 'state.act84_phased', 'state.act84_decrease', 'state.act84_after', 'state.act84_floor'];
    for (const key of act84) expect(byKey(scenario, key), key).toHaveLength(hasTransition ? 1 : 0);
  });
});

const nodeKeyed = (scenario: MatrixScenario, key: string): CalcNode => {
  const found = byKey(scenario, key);
  expect(found, `${scenario.name}: nodes keyed ${key}`).toHaveLength(1);
  return found[0] as CalcNode;
};

describe('the tax scenarios', () => {
  it('shows the suspended year as a value with no inputs and no hint', () => {
    const scenario = scenarioNamed('FY2025 file');
    expect(scenario.ctx.parameters.parameters.get('tax.excess_spending_suspended')?.value).toBe(true);
    const excess = nodeKeyed(scenario, 'state.excess');
    expect(excess.label).toBe('Excess spending');
    expect(excess.op).toBe('passthrough');
    expect(excess.inputs).toHaveLength(0);
    expect(excess.value).toBe(0);
    expect(tagOf(scenario.ctx, excess)?.hint).toBeUndefined();
  });

  it('marks the live excess spending difference as clamped at zero', () => {
    const excess = nodeKeyed(scenarioNamed('worked example'), 'state.excess');
    expect(excess.op).toBe('difference');
    expect(tagOf(scenarioNamed('worked example').ctx, excess)?.hint).toBe('clamped_at_0');
    // Over the threshold the difference is a real, positive amount.
    const over = nodeKeyed(scenarioNamed('spending over the threshold'), 'state.excess');
    expect(over.op).toBe('difference');
    expect(over.value).toBeGreaterThan(0);
  });

  it('reads the statewide average, present and blank', () => {
    const present = nodeKeyed(scenarioNamed('statewide average present'), 'state.average');
    expect(present.op).toBe('input');
    expect(present.value).toBe(20_000);
    const blank = nodeKeyed(scenarioNamed('statewide average blank'), 'state.average');
    expect(blank.op).toBe('input');
    expect(blank.value).toBeNull();
    const blankScenario = scenarioNamed('statewide average blank');
    expect(tagOf(blankScenario.ctx, blank)?.slot).toBe('statewide_average');
    expect(nodeKeyed(blankScenario, 'state.threshold').value).toBeNull();
    expect(blankScenario.result.rate.billedRate.value).toBeNull();
  });

  it('adds the capital reserve and bond adjustments when either is given, and only then', () => {
    // Without adjustments the compared figure is the per pupil spending itself.
    const none = scenarioNamed('statewide average present');
    for (const key of ['state.capital_reserve', 'state.bond', 'state.net_adjustment', 'state.per_pupil_adjustment', 'state.compared']) {
      expect(byKey(none, key), key).toHaveLength(0);
    }

    // Both given: 100,000 x 1.5 less 50,000 is a net 100,000 over the weighted membership.
    const both = scenarioNamed('capital reserve and bonds');
    const capital = nodeKeyed(both, 'state.capital_reserve');
    expect(capital.op).toBe('input');
    expect(capital.value).toBe(100_000);
    expect(tagOf(both.ctx, capital)?.slot).toBe('capital_reserve');
    const bond = nodeKeyed(both, 'state.bond');
    expect(bond.op).toBe('input');
    expect(bond.value).toBe(50_000);
    expect(tagOf(both.ctx, bond)?.slot).toBe('bond_exclusion');
    expect(nodeKeyed(both, 'state.capital_reserve_counted').value).toBe(150_000);
    expect(nodeKeyed(both, 'state.net_adjustment').value).toBe(100_000);
    const perPupil = nodeKeyed(both, 'state.per_pupil_adjustment');
    expect(perPupil.value).toBeCloseTo(100_000 / (both.result.membership.total.value as number), 9);
    const compared = nodeKeyed(both, 'state.compared');
    expect(compared.op).toBe('sum');
    expect(compared.value).toBeCloseTo((both.result.perPupil.value as number) + (perPupil.value as number), 9);

    // One given: the other box is built as a zero, and the 150% step only exists with a capital reserve figure.
    const capitalOnly = scenarioNamed('capital reserve only');
    expect(nodeKeyed(capitalOnly, 'state.bond').value).toBe(0);
    expect(nodeKeyed(capitalOnly, 'state.capital_reserve_counted').value).toBe(150_000);
    const bondOnly = scenarioNamed('bonds only');
    expect(nodeKeyed(bondOnly, 'state.capital_reserve').value).toBe(0);
    expect(byKey(bondOnly, 'state.capital_reserve_counted')).toHaveLength(0);
    expect(nodeKeyed(bondOnly, 'state.net_adjustment').value).toBe(-50_000);
  });

  it('shows the Act 84 decrease box, typed and blank, in a year with the transition', () => {
    const typed = scenarioNamed('FY2026 file');
    const box = nodeKeyed(typed, 'state.act84_input');
    expect(box.op).toBe('input');
    expect(box.value).toBe(0.05);
    expect(tagOf(typed.ctx, box)?.slot).toBe('act84_decrease');
    const decrease = nodeKeyed(typed, 'state.act84_decrease');
    expect(decrease.op).toBe('quotient');
    expect(tagOf(typed.ctx, decrease)?.hint).toBe('rounded');
    expect(decrease.value).not.toBeNull();

    // Blank, the box is a placeholder that is not computable, and still stands for the same form box.
    const blank = scenarioNamed('FY2026 file, Act 84 decrease blank');
    const blankBox = nodeKeyed(blank, 'state.act84_input');
    expect(blankBox.value).toBeNull();
    expect(blankBox.status).toBe('not_computable');
    expect(tagOf(blank.ctx, blankBox)?.slot).toBe('act84_decrease');
    const blankDecrease = nodeKeyed(blank, 'state.act84_decrease');
    expect(blankDecrease.value).toBeNull();
    expect(tagOf(blank.ctx, blankDecrease)?.hint).toBe('rounded');
    expect(blank.result.rate.billedRate.value).toBeNull();
  });

  it('has no Act 84 nodes in a set without the transition', () => {
    const example = scenarioNamed('worked example');
    expect(example.ctx.parameters.parameters.has('tax.transition.phase_out_share')).toBe(false);
    expect(example.result.rate.transitionDecrease).toBeNull();
    expect(byKey(example, 'state.act84_input')).toHaveLength(0);
  });

  it('keeps every value the page example shows', () => {
    // The page's worked example: ADM 10/100/50/50 and 20/200/100/100, 40 in poverty, 8 English learners,
    // density 30, spending 3,370,000, appraisal ratio 0.8, a statewide average of 20,000.
    // Long-term membership: (10+20)/2 + (100+200)/2 + (50+100)/2 + (50+100)/2 = 15 + 150 + 75 + 75 = 315.
    // Weighted: 315 + 0 + 0 + 37.5 + 75 + 20 + 4 + 31.5 = 483.
    const { membership, perPupil, rate } = scenarioNamed('worked example').result;
    expect(membership.longTermMembership.value).toBe(315);
    expect(membership.total.value).toBe(483);
    expect(perPupil.value).toBeCloseTo(3_370_000 / 483, 6);
    expect(perPupil.value).toBeCloseTo(6977.2257, 4);
    const scenario = scenarioNamed('worked example');
    expect(nodeKeyed(scenario, 'state.excess').value).toBe(0);
    expect(nodeKeyed(scenario, 'state.threshold').value).toBe(24_000);
    expect(rate.equalizedRate.value).toBe(1);
    expect(rate.billedRate.value).toBe(1.25);
  });
});

describe('the foundation scenarios', () => {
  const compareKeys = [...EXPECTED.keys()].filter((k) => k.startsWith('compare.'));
  const filled = scenarioNamed('foundation card, filled');

  it('lists the 27 compare keys the engine builds, by hand', () => {
    expect(compareKeys).toHaveLength(27);
    expect(EXPECTED.get('compare.cap')?.label.test('Limit on extra spending')).toBe(true);
    // Two keys that sit side by side cannot match each other's label.
    expect(EXPECTED.get('compare.cap')?.label.test('Limit on extra spending per pupil')).toBe(false);
    expect(EXPECTED.get('compare.extra_part_equalized')?.label.test('Extra part of the rate, as billed')).toBe(false);
  });

  it('only the foundation scenarios carry a compare tree, and each year draws from its own roots', () => {
    expect(matrix.filter((s) => s.compare !== null).map((s) => s.name)).toEqual([
      'foundation card, filled',
      'foundation card, card boxes blank',
      'foundation card, price series missing',
    ]);
    const compare = filled.compare;
    if (compare === null) throw new Error('no compare tree');
    for (const year of [2030, 2031, 2032, 2033, 2034] as const) {
      const roots = compare.rootsFor(year);
      expect(roots.length, String(year)).toBeGreaterThan(8);
      for (const root of roots) expect(tagOf(filled.ctx, root)?.step, `${year}: ${root.label}`).toBe('compare');
    }
  });

  it('produces every expected compare key in the filled scenario, and tags nothing else compare', () => {
    const seen = new Set(
      reachable(filled)
        .map((n) => tagOf(filled.ctx, n)?.key)
        .filter((k): k is string => k !== undefined && k.startsWith('compare.')),
    );
    expect([...seen].sort()).toEqual([...compareKeys].sort());
  });

  it('puts the three card boxes behind their slots, with the typed values', () => {
    const bySlot = (slot: string): CalcNode[] =>
      reachable(filled).filter((n) => n.op === 'input' && tagOf(filled.ctx, n)?.slot === slot);
    expect(bySlot('fy2025_spending').map((n) => [tagOf(filled.ctx, n)?.key, n.value])).toEqual([['compare.fy2025_spending', 3_000_000]]);
    expect(bySlot('statewide_rate').map((n) => [tagOf(filled.ctx, n)?.key, n.value])).toEqual([['compare.statewide_rate', 1]]);
    expect(bySlot('supplemental_yield').map((n) => [tagOf(filled.ctx, n)?.key, n.value])).toEqual([['compare.supplemental_yield', 10_000]]);
  });

  it('tags the price change as data: an input with no slot, and no other node as data', () => {
    for (const s of matrix.filter((m) => m.compare !== null)) {
      const data = reachable(s).filter((n) => tagOf(s.ctx, n)?.hint === 'data');
      expect(data.map((n) => [n.op, tagOf(s.ctx, n)?.key, tagOf(s.ctx, n)?.slot]), s.name).toEqual([['input', 'compare.price_ratio', undefined]]);
    }
  });

  it('puts the rounded-up and clamp hints only on the nodes that round up or clamp', () => {
    for (const s of matrix.filter((m) => m.compare !== null)) {
      const hinted = new Map<string, Set<string>>();
      for (const n of reachable(s)) {
        const t = tagOf(s.ctx, n);
        if (t?.step !== 'compare' || t.hint === undefined) continue;
        hinted.set(t.hint, (hinted.get(t.hint) ?? new Set()).add(t.key));
      }
      expect([...(hinted.get('rounded_up') ?? [])].sort(), s.name).toEqual(['compare.base_today', 'compare.fy2025_spending_today']);
      expect([...(hinted.get('clamped_at_0') ?? [])], s.name).toEqual(['compare.excess']);
    }
  });
});
