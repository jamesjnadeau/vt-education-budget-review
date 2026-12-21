/**
 * Tag coverage for the combiner's trees.
 *
 * The combiner wizard draws a formula strip from the engine's tags (`tags.ts`),
 * so every node `runCombiner` builds must carry the right tag. The expected
 * table below is written by hand: the keys this file's task adds to
 * `combine.ts`, and the keys `membership.ts` and `tax.ts` already put on the
 * nodes a combiner tree reaches. Each key names its step, its slot, its hint and
 * the whole label of the node it sits on, so a key moved to the wrong node, or
 * two keys swapped, fails here.
 *
 * The combiner's own rule beside `/model/`'s "one key, one label": a combiner
 * result holds several towns, and each town's CLA and billed rate carry the
 * town in their label. So those keys may carry one label per town (the label
 * names the town), and the rest of the tree is the same for every town.
 */

import { describe, expect, it } from 'vitest';

import { A, B, OPTIONS, SCENARIOS, type CombinerScenario } from './combine.fixtures.ts';
import { runCombiner, type CombinerMember, type CombinerResult } from './combine.ts';
import type { MembershipResult, SmallSchool } from './membership.ts';
import { walk } from './node.ts';
import { STEP_KEYS, tagOf, type NodeHint, type Slot, type StepKey } from './tags.ts';
import { syntheticParameters } from './testing/synthetic.ts';
import type { CalcNode } from './types.ts';

// ---------------------------------------------------------------------------
// The expected table, by hand
// ---------------------------------------------------------------------------

interface Expected {
  readonly step: StepKey;
  /** `null` is "no box behind this node", for an input, and "not an input", for anything else. */
  readonly slot: Slot | null;
  readonly hint: NodeHint | null;
  /** The whole label of every node the key may sit on, anchored at both ends. */
  readonly label: RegExp;
}

const escape = (s: string): string => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const exact = (label: string): RegExp => new RegExp(`^${escape(label)}$`);
const FY = 'FY\\d{4}';

const BANDS = ['prek', 'k5', 'g68', 'g912'] as const;
const PERIODS = ['earlier', 'later'] as const;
const BAND_WORDS: Record<(typeof BANDS)[number], string> = {
  prek: 'prekindergarten',
  k5: 'kindergarten through grade five',
  g68: 'grades six through eight',
  g912: 'grades nine through 12',
};

/** The keys whose label names the town, one node per town. */
const PER_TOWN_KEYS = new Set(['spend.cla', 'spend.cla_ratio', 'result.billed']);

/**
 * The one key `membership.ts` puts on two labels: the small-school weight is
 * `Additional weighting for small schools` (a blank input) where the district's
 * density is blank, and per school where it is typed. On the page every member's
 * density is blank and the pool's is a box, so one combiner result holds both.
 * Both labels are pinned here, for the scenarios' one school.
 */
const TWO_LABEL_KEYS: ReadonlyMap<string, ReadonlySet<string>> = new Map([
  [
    'sparse.small_school.weight',
    new Set(['Additional weighting for small schools', 'Additional weighting for the small school Hilltop School']),
  ],
]);

const MEMBER_PREFIX = 'spend.member.';
const BLANK_SCHOOL_PREFIX = 'sparse.blank_school.';
/** A blank school's weight, keyed by its school under a segment of its own so no name meets a rebuilt total's key. */
const BLANK_SCHOOL_WEIGHT_PREFIX = 'sparse.blank_school.school.';

function fixedTable(): Map<string, Expected> {
  const table = new Map<string, Expected>();
  const add = (key: string, step: StepKey, slot: Slot | null, label: RegExp, hint: NodeHint | null = null): void => {
    if (table.has(key)) throw new Error(`expected-tag table lists ${key} twice`);
    table.set(key, { step, slot, hint, label });
  };

  // students (membership.ts)
  for (const b of BANDS) {
    const words = BAND_WORDS[b];
    for (const p of PERIODS) {
      add(`students.adm.${b}.${p}`, 'students', `adm.${b}.${p}`, new RegExp(`^${FY} ${words}$`));
      add(`students.adm_average.${b}.${p}`, 'students', `adm.${b}.${p}`, new RegExp(`^${FY} average daily membership, ${words}$`));
    }
    add(`students.band_mean.${b}`, 'students', null, exact(`Long-term membership, ${words}`));
    add(`students.band.${b}`, 'students', null, exact(`Long-term membership under the statutory averaging rule, ${words}`));
  }
  add(
    'students.rule_window',
    'students',
    null,
    exact('the averaging window (applied as a rule, contributing no pupils)'),
    'rule_check',
  );
  add('students.state_placed', 'students', 'state_placed', exact('State-placed students, full-time equivalent, most recent year'));
  add('students.total', 'students', null, exact('Long-term membership'));
  add('students.entered', 'students', null, exact('Students entered across the averaged years'));

  // extra_weight (membership.ts)
  for (const b of BANDS) add(`weights.grade.${b}`, 'extra_weight', null, exact(`Additional weighting for ${BAND_WORDS[b]}`));
  add('weights.grade_total', 'extra_weight', null, exact('Extra pupils from grade weights'));
  add(
    'weights.poverty_185.later',
    'extra_weight',
    'poverty_185.later',
    exact('Pupils whose family is at or below 185 percent of FPL'),
  );
  add(
    'weights.poverty',
    'extra_weight',
    null,
    exact('Additional weighting for pupils at or below 185 percent of the federal poverty level'),
  );
  add('weights.english_learners.later', 'extra_weight', 'english_learners.later', exact('English learner pupils'));
  add('weights.english', 'extra_weight', null, exact('Additional weighting for English learner pupils'));

  // extra_weight and sparse_small (membership.ts, published_weights): AOE's own amounts, taken as
  // published (plan 2026-12-19-combiner-rate-today, P2). No box links them.
  const AS_PUBLISHED = ', as the Agency of Education published it';
  for (const b of ['prek', 'g68', 'g912'] as const) {
    add(`weights.grade.${b}.published`, 'extra_weight', null, exact(`Additional weighting for ${BAND_WORDS[b]}${AS_PUBLISHED}`));
  }
  add(
    'weights.poverty.published',
    'extra_weight',
    null,
    exact(`Additional weighting for pupils at or below 185 percent of the federal poverty level${AS_PUBLISHED}`),
  );
  add('weights.english.published', 'extra_weight', null, exact(`Additional weighting for English learner pupils${AS_PUBLISHED}`));
  add('sparse.weight.published', 'sparse_small', null, exact(`Additional weighting for low population density${AS_PUBLISHED}`));
  add('sparse.small_school.published', 'sparse_small', null, exact(`Additional weighting for small schools${AS_PUBLISHED}`));
  // The pool of such members carries their small-school amounts (0 above the density ceiling).
  add(
    'sparse.small_school.carried',
    'sparse_small',
    null,
    exact('Additional weighting for small schools, carried from the districts’ published amounts'),
  );

  // sparse_small (membership.ts)
  add('weights.demographic_total', 'sparse_small', null, exact('Extra pupils from demographic weights'));
  add('weights.all_total', 'sparse_small', null, exact('Extra pupils from all weights'));
  add('sparse.weight', 'sparse_small', null, exact('Additional weighting for low population density'));
  add('sparse.small_school.enrollment', 'sparse_small', 'small_school_enrollment', /^.+ average two-year enrollment$/);
  add('sparse.small_school.weight', 'sparse_small', null, /^Additional weighting for (small schools|the small school .+)$/);
  add('sparse.before_floor', 'sparse_small', null, exact('Weighted long-term membership before the hold harmless floor'));
  add(
    'sparse.rule_floor',
    'sparse_small',
    null,
    exact('the hold harmless floor (applied as a rule, contributing no pupils)'),
    'rule_check',
  );
  add('sparse.weighted_total', 'sparse_small', null, exact('Weighted long-term membership'));

  // sparse_small (combine.ts, blockBlankSmallSchools): the four totals rebuilt with a blank school's weight.
  // Each keeps the label of the total it replaces, and has a key of its own.
  add('sparse.blank_school.demographic_total', 'sparse_small', null, exact('Extra pupils from demographic weights'));
  add('sparse.blank_school.all_weights_total', 'sparse_small', null, exact('Extra pupils from all weights'));
  add('sparse.blank_school.before_floor', 'sparse_small', null, exact('Weighted long-term membership before the hold harmless floor'));
  add('sparse.blank_school.total', 'sparse_small', null, exact('Weighted long-term membership'));

  // spending_town (combine.ts): the pooled spending, then the per pupil figure (membership.ts) and the CLA (tax.ts).
  add('spend.pooled_base', 'spending_town', null, exact('Combined published education spending'));
  add('spend.factor', 'spending_town', null, exact('Consolidation factor'));
  add('spend.pooled', 'spending_town', null, exact('Pooled education spending'));
  add('spend.per_pupil', 'spending_town', null, exact('Per pupil education spending'));
  add('spend.cla', 'spending_town', 'cla', /^.+ common level of appraisal$/);
  add('spend.cla_ratio', 'spending_town', null, /^.+ common level of appraisal over the statewide adjustment$/, 'state_rounded_4');

  // state_figure (tax.ts)
  add(
    'state.average',
    'state_figure',
    'statewide_average',
    exact('Statewide average district per pupil education spending, increased by inflation'),
  );
  add('state.threshold', 'state_figure', null, exact('Excess spending threshold'), 'state_rounded_dollar');
  add('state.excess', 'state_figure', null, exact('Excess spending'), 'clamped_at_0');
  add('state.plus_excess', 'state_figure', null, exact('Per pupil education spending plus excess spending'));
  add('state.vs_yield', 'state_figure', null, exact('Spending relative to the property dollar equivalent yield'));
  add('state.adjustment', 'state_figure', null, exact('Education property tax spending adjustment'));
  add('state.equalized', 'state_figure', null, exact('Equalized homestead education tax rate'), 'state_rounded_4');
  add('state.act84_input', 'state_figure', 'act84_decrease', exact('Fiscal year 2025 Act 84 homestead rate decrease'));
  add('state.act84_phased', 'state_figure', null, exact('Act 84 decrease phased in for this year'));
  add(
    'state.act84_decrease',
    'state_figure',
    null,
    exact('Act 84 transition decrease to the equalized homestead rate'),
    'rounded',
  );
  add('state.act84_after', 'state_figure', null, exact('Equalized homestead rate less the Act 84 decrease'));
  add('state.act84_floor', 'state_figure', null, exact('Equalized homestead education tax rate after the Act 84 transition'));

  // result (tax.ts)
  add('result.billed', 'result', null, /^.+ homestead education tax rate as billed$/);
  return table;
}

const FIXED = fixedTable();

/** The expected row for a key: the fixed table, then the two families keyed by member and by school. */
function expectedFor(key: string): Expected | undefined {
  const fixed = FIXED.get(key);
  if (fixed !== undefined) return fixed;
  if (key.startsWith(MEMBER_PREFIX)) {
    const slug = key.slice(MEMBER_PREFIX.length);
    return { step: 'spending_town', slot: null, hint: null, label: exact(`${slug} education spending`) };
  }
  if (key.startsWith(BLANK_SCHOOL_WEIGHT_PREFIX)) {
    const school = key.slice(BLANK_SCHOOL_WEIGHT_PREFIX.length);
    return { step: 'sparse_small', slot: null, hint: null, label: exact(`Additional weighting for the small school ${school}`) };
  }
  return undefined;
}

// ---------------------------------------------------------------------------
// The scenarios and their trees
// ---------------------------------------------------------------------------

/** A school whose enrollment is blank, in a district sparse enough for its weight to apply. */
const withBlankSchool = (m: CombinerMember, name = 'Hilltop School'): CombinerMember => ({
  ...m,
  membership: {
    ...m.membership,
    persons_per_square_mile: 40,
    small_schools: [{ name, average_two_year_enrollment: null }],
  },
});

const unpublished = SCENARIOS.unpublishedCounts as CombinerScenario;

/**
 * The page's own member shape (`toMember` in `site/src/scripts/combiner-view.ts`): a member's own
 * density is never published, so it is blank. The pooled density is the page's box.
 */
const asOnThePage = (m: CombinerMember, school: SmallSchool | null = null): CombinerMember => ({
  ...m,
  membership: { ...m.membership, persons_per_square_mile: null, small_schools: school === null ? [] : [school] },
});
const TYPED_SCHOOL: SmallSchool = { name: 'Hilltop School', average_two_year_enrollment: 80 };
const pageMembers = (): CombinerMember[] => [asOnThePage(A()), asOnThePage(B(), TYPED_SCHOOL)];

/**
 * The page's member shape from P2 of plan 2026-12-19-combiner-rate-today: AOE's long-term counts
 * and its published weighted amounts and counts, no density and no school.
 */
const withPublished = (m: CombinerMember, smallSchool: number): CombinerMember => ({
  ...m,
  membership: {
    ...m.membership,
    adm_years: [],
    long_term: {
      bands: { prekindergarten: 4, kindergarten_through_5: 50, grades_6_through_8: 30, grades_9_through_12: 20 },
      source: 'AOE FY2026 weighting file',
      includes_state_placed: true,
    },
    published_weights: {
      grade: { prekindergarten: -2, grades_6_through_8: 10.8, grades_9_through_12: 7.8 },
      poverty: 12.4,
      english_learner: 3.1,
      sparsity: 12.5,
      small_school: smallSchool,
      ltwadm: 104 + 44.6 + smallSchool,
      source: 'AOE FY2026 weighting file',
    },
    state_placed_fte: null,
    poverty_185_fpl: 12,
    english_learners: 3,
    persons_per_square_mile: null,
    small_schools: [],
  },
});
const publishedMembers = (): CombinerMember[] => [withPublished(A(), 6.5), withPublished(B(), 0)];

/** The parity scenarios do not have these; the spec's matrix asks for them. */
const EXTRA: Record<string, CombinerScenario> = {
  blankSmallSchool: {
    members: [A(), withBlankSchool(B())],
    opts: { ...OPTIONS, pooled_persons_per_square_mile: 40 },
  },
  estimatesTicked: {
    members: unpublished.members,
    opts: { ...unpublished.opts, pooled_inputs_estimated: { poverty_185_fpl: true, english_learners: true } },
  },
  pageShape: {
    members: pageMembers(),
    opts: { ...OPTIONS, pooled_persons_per_square_mile: 40 },
  },
  pageShapeNoDensity: {
    members: pageMembers(),
    opts: { ...OPTIONS, pooled_persons_per_square_mile: null },
  },
  publishedWeights: {
    members: publishedMembers(),
    opts: { ...OPTIONS, pooled_persons_per_square_mile: 40 },
  },
  publishedWeightsDense: {
    members: publishedMembers(),
    opts: { ...OPTIONS, pooled_persons_per_square_mile: 60 },
  },
};

const ALL: Record<string, CombinerScenario> = { ...SCENARIOS, ...EXTRA };

interface Tree {
  readonly name: string;
  /** The town a town tree is for; null for a district's own tree. */
  readonly town: string | null;
  readonly nodes: readonly CalcNode[];
}

interface Run {
  readonly name: string;
  readonly scenario: CombinerScenario;
  readonly result: CombinerResult;
  readonly district: readonly Tree[];
  readonly pooledTowns: readonly Tree[];
  readonly todayTowns: readonly Tree[];
  /** Every node under every root, once each. */
  readonly nodes: readonly CalcNode[];
}

/** The membership nodes a strip reads, as `/model/` passes them, plus the total before the floor. */
const membershipRoots = (m: MembershipResult): CalcNode[] => [
  m.total,
  m.enteredHeadcountBothYears,
  m.gradeWeightTotal,
  m.demographicWeightTotal,
  m.allWeightsTotal,
  m.beforeHoldHarmless,
];

function nodesUnder(roots: readonly CalcNode[]): CalcNode[] {
  const byId = new Map<string, CalcNode>();
  for (const root of roots) {
    walk(root, (n) => {
      if (!byId.has(n.id)) byId.set(n.id, n);
    });
  }
  return [...byId.values()];
}

function run(name: string, scenario: CombinerScenario): Run {
  const result = runCombiner(syntheticParameters({ transition: true }), scenario.members, scenario.opts);
  const district: Tree[] = [
    {
      name: 'pooled district',
      town: null,
      nodes: nodesUnder([
        result.pooled.perPupil,
        result.pooled.membership.total,
        result.pooled.spending,
        ...membershipRoots(result.pooled.membership),
      ]),
    },
    ...result.members.map((m) => ({
      name: `${m.entity} alone`,
      town: null,
      nodes: nodesUnder([m.perPupil, m.spending, ...membershipRoots(m.membership)]),
    })),
  ];
  const pooledTowns = result.townTrees.map((t) => ({ name: `${t.town} pooled`, town: t.town, nodes: nodesUnder([t.pooled.billedRate]) }));
  // A town every serving district joins has no today tree (Q30).
  const todayTowns = result.townTrees.flatMap((t) => (t.today === null ? [] : [{ name: `${t.town} today`, town: t.town, nodes: nodesUnder([t.today.billedRate]) }]));
  const nodes = nodesUnder([...district, ...pooledTowns, ...todayTowns].flatMap((t) => t.nodes));
  return { name, scenario, result, district, pooledTowns, todayTowns, nodes };
}

const RUNS: readonly Run[] = Object.entries(ALL).map(([name, scenario]) => run(name, scenario));

const keyOf = (r: Run, n: CalcNode): string | undefined => tagOf(r.result.ctx, n)?.key;

/** Key -> the one node carrying it in a tree (the test that each key is on one node per tree checks that). */
function byKey(r: Run, tree: Tree): Map<string, CalcNode> {
  const out = new Map<string, CalcNode>();
  for (const n of tree.nodes) {
    const key = keyOf(r, n);
    if (key !== undefined && key !== 'students.rule_window') out.set(key, n);
  }
  return out;
}

const runNamed = (name: string): Run => {
  const found = RUNS.find((r) => r.name === name);
  if (found === undefined) throw new Error(`no scenario ${name}`);
  return found;
};

/** Every key that sits on more nodes than it may in one tree: one, or one per band for the averaging-window rule. */
function keysOnSeveralNodes(r: Run): string[] {
  const problems: string[] = [];
  for (const tree of [...r.district, ...r.pooledTowns, ...r.todayTowns]) {
    const count = new Map<string, number>();
    for (const n of tree.nodes) {
      const key = keyOf(r, n);
      if (key !== undefined) count.set(key, (count.get(key) ?? 0) + 1);
    }
    for (const [key, c] of count) {
      const allowed = key === 'students.rule_window' ? BANDS.length : 1;
      if (c !== allowed) problems.push(`${tree.name}: ${key} on ${c} nodes`);
    }
  }
  return problems;
}

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

describe('the combiner tag matrix', () => {
  it('walks every parity scenario, and the spec matrix cases they lack', () => {
    expect(RUNS.map((r) => r.name)).toEqual([
      ...Object.keys(SCENARIOS),
      'blankSmallSchool',
      'estimatesTicked',
      'pageShape',
      'pageShapeNoDensity',
      'publishedWeights',
      'publishedWeightsDense',
    ]);
    for (const r of RUNS) {
      expect(r.nodes.length, r.name).toBeGreaterThan(50);
      expect(r.pooledTowns.length, r.name).toBeGreaterThan(0);
    }
    // A town served by two districts, both in the pool, gets a row and a pooled tree, no today tree (Q30).
    expect(runNamed('sharedTown').result.towns.map((t) => t.town)).toContain('town/shared');
    expect(runNamed('sharedTown').pooledTowns.map((t) => t.town)).toContain('town/shared');
    expect(runNamed('sharedTown').todayTowns.map((t) => t.town)).not.toContain('town/shared');
    // The ticked estimates are live: the assumptions say the counts were estimated.
    expect(runNamed('estimatesTicked').result.assumptions.filter((a) => a.label.includes('estimated'))).toHaveLength(2);
    // A blank school blocks the pool.
    expect(runNamed('blankSmallSchool').result.pooled.perPupil.value).toBeNull();
    // Members with AOE's published amounts have a rate today, and the pool carries their
    // small-school amounts at 40 people per square mile, none at 60 (Q42, Q44).
    for (const name of ['publishedWeights', 'publishedWeightsDense']) {
      const r = runNamed(name);
      expect(r.todayTowns.length, name).toBe(r.result.towns.length);
      const carried = r.nodes.filter((n) => keyOf(r, n) === 'sparse.small_school.carried').map((n) => n.value);
      expect(carried, name).toEqual([name === 'publishedWeights' ? 6.5 : 0]);
    }
  });

  it('produces every key in the hand table, and both keyed families, somewhere', () => {
    const seen = new Set(RUNS.flatMap((r) => r.nodes.map((n) => keyOf(r, n)).filter((k): k is string => k !== undefined)));
    const missing = [...FIXED.keys()].filter((k) => !seen.has(k));
    expect(missing).toEqual([]);
    expect([...seen].filter((k) => k.startsWith(MEMBER_PREFIX)).sort()).toEqual(['spend.member.ud/a', 'spend.member.ud/b']);
    expect([...seen].filter((k) => k.startsWith(BLANK_SCHOOL_PREFIX)).sort()).toEqual([
      'sparse.blank_school.all_weights_total',
      'sparse.blank_school.before_floor',
      'sparse.blank_school.demographic_total',
      'sparse.blank_school.school.Hilltop School',
      'sparse.blank_school.total',
    ]);
  });

  it('keeps neighbouring labels apart in the table', () => {
    expect(FIXED.get('spend.pooled')?.label.test('Combined published education spending')).toBe(false);
    expect(FIXED.get('spend.pooled_base')?.label.test('Pooled education spending')).toBe(false);
    expect(FIXED.get('sparse.blank_school.total')?.label.test('Weighted long-term membership before the hold harmless floor')).toBe(false);
    expect(FIXED.get('sparse.blank_school.demographic_total')?.label.test('Extra pupils from all weights')).toBe(false);
    expect(expectedFor('spend.member.ud/a')?.label.test('ud/b education spending')).toBe(false);
  });
});

describe.each(RUNS.map((r) => [r.name, r] as const))('tags on the combiner trees: %s', (_name, r) => {
  const ctx = r.result.ctx;

  it('tags every node that is not a parameter, and gives every input a slot or an explicit null', () => {
    const problems: string[] = [];
    for (const n of r.nodes) {
      if (n.op === 'parameter') continue;
      const t = tagOf(ctx, n);
      if (t === undefined) {
        problems.push(`untagged: ${n.op} "${n.label}"`);
        continue;
      }
      if (!STEP_KEYS.includes(t.step)) problems.push(`unknown step ${t.step}: "${n.label}"`);
      if (n.op === 'input' && t.slot === undefined) problems.push(`no slot on input "${n.label}" (${t.key})`);
    }
    expect(problems).toEqual([]);
  });

  it('gives every tagged node the step, slot, hint and label its key stands for', () => {
    const problems: string[] = [];
    for (const n of r.nodes) {
      const t = tagOf(ctx, n);
      if (t === undefined) continue;
      const want = expectedFor(t.key);
      if (want === undefined) {
        problems.push(`key ${t.key} is not in the expected table ("${n.label}")`);
        continue;
      }
      const got = { step: t.step, slot: t.slot ?? null, hint: t.hint ?? null };
      if (JSON.stringify(got) !== JSON.stringify({ step: want.step, slot: want.slot, hint: want.hint })) {
        problems.push(`${t.key} on "${n.label}": got ${JSON.stringify(got)}`);
      }
      if (!want.label.test(n.label)) problems.push(`${t.key} is on a node labelled "${n.label}"`);
    }
    expect(problems).toEqual([]);
  });

  it('uses one key for one label, apart from the per-town keys and the pinned two-label key', () => {
    const labelsByKey = new Map<string, Set<string>>();
    for (const n of r.nodes) {
      const key = keyOf(r, n);
      if (key === undefined || PER_TOWN_KEYS.has(key)) continue;
      labelsByKey.set(key, (labelsByKey.get(key) ?? new Set<string>()).add(n.label));
    }
    const shared = [...labelsByKey]
      .filter(([key, labels]) => {
        const pinned = TWO_LABEL_KEYS.get(key);
        return pinned === undefined ? labels.size > 1 : [...labels].some((l) => !pinned.has(l));
      })
      .map(([key, labels]) => `${key}: ${[...labels].join(' | ')}`);
    expect(shared).toEqual([]);

    const wrongTown: string[] = [];
    for (const tree of [...r.pooledTowns, ...r.todayTowns]) {
      for (const n of tree.nodes) {
        const key = keyOf(r, n);
        if (key !== undefined && PER_TOWN_KEYS.has(key) && !n.label.startsWith(`${tree.town} `)) {
          wrongTown.push(`${tree.name}: ${key} on "${n.label}"`);
        }
      }
    }
    expect(wrongTown).toEqual([]);
  });

  it('puts each key on one node per tree, the averaging-window rule once per band', () => {
    expect(keysOnSeveralNodes(r)).toEqual([]);
  });

  /** Town trees that share one district: all pooled trees, and today's trees per member. */
  const groups = (): Array<{ readonly name: string; readonly trees: readonly Tree[] }> => {
    const districtOf = new Map(r.result.towns.map((t) => [t.town, t.district]));
    const today = new Map<string, Tree[]>();
    for (const tree of r.todayTowns) {
      const d = districtOf.get(tree.town ?? '') ?? '';
      today.set(d, [...(today.get(d) ?? []), tree]);
    }
    return [{ name: 'pooled', trees: r.pooledTowns }, ...[...today].map(([d, trees]) => ({ name: `${d} today`, trees }))];
  };

  it('shares the district-wide nodes between towns, and builds each town its own CLA and billed rate', () => {
    const problems: string[] = [];
    for (const group of groups()) {
      const maps = group.trees.map((tree) => byKey(r, tree));
      const districtWide = (m: Map<string, CalcNode>): Array<[string, string]> =>
        [...m]
          .filter(([key]) => {
            const step = tagOf(ctx, m.get(key) as CalcNode)?.step;
            return !PER_TOWN_KEYS.has(key) && step !== 'state_figure' && step !== 'result';
          })
          .map(([key, n]) => [key, n.id] as [string, string])
          .sort(([a], [b]) => a.localeCompare(b));
      const first = maps[0];
      if (first === undefined) continue;
      expect(districtWide(first).length, group.name).toBeGreaterThan(20);
      maps.forEach((m, i) => {
        if (JSON.stringify(districtWide(m)) !== JSON.stringify(districtWide(first))) {
          problems.push(`${group.name}: ${group.trees[i]?.name} does not share the district-wide nodes of ${group.trees[0]?.name}`);
        }
      });
      for (const key of PER_TOWN_KEYS) {
        const ids = maps.map((m) => m.get(key)?.id);
        if (ids.some((id) => id === undefined)) problems.push(`${group.name}: a town tree has no ${key}`);
        if (new Set(ids).size !== ids.length) problems.push(`${group.name}: two towns share one ${key} node`);
      }
    }
    expect(problems).toEqual([]);
  });

  it('gives every town the same state figures, and a different CLA and billed rate where the CLAs differ', () => {
    for (const group of groups()) {
      const maps = group.trees.map((tree) => byKey(r, tree));
      const stateValues = (m: Map<string, CalcNode>): Array<[string, number | null]> =>
        [...m]
          .filter(([, n]) => tagOf(ctx, n)?.step === 'state_figure')
          .map(([key, n]) => [key, n.value] as [string, number | null])
          .sort(([a], [b]) => a.localeCompare(b));
      const first = maps[0];
      if (first === undefined) continue;
      expect(stateValues(first).length, group.name).toBeGreaterThanOrEqual(10);
      for (const m of maps) expect(stateValues(m), group.name).toEqual(stateValues(first));

      for (let i = 0; i < maps.length; i++) {
        for (let j = i + 1; j < maps.length; j++) {
          const [a, b] = [maps[i], maps[j]] as [Map<string, CalcNode>, Map<string, CalcNode>];
          const claA = a.get('spend.cla')?.value;
          const claB = b.get('spend.cla')?.value;
          if (claA === claB || claA == null || claB == null) continue;
          const billedA = a.get('result.billed')?.value;
          const billedB = b.get('result.billed')?.value;
          if (billedA == null || billedB == null) continue;
          expect(billedA, `${group.name}: towns ${i} and ${j}`).not.toBeCloseTo(billedB, 9);
        }
      }
    }
  });

  it('keys the pooled spending: the members, their sum, the factor and the product', () => {
    const { pooled, members } = r.result;
    expect(keyOf(r, pooled.spending)).toBe('spend.pooled');
    const [base, factor] = pooled.spending.inputs as [CalcNode, CalcNode];
    expect(pooled.spending.inputs).toHaveLength(2);
    expect(keyOf(r, base)).toBe('spend.pooled_base');
    expect(base.inputs.map((n) => keyOf(r, n))).toEqual(r.scenario.members.map((m) => `spend.member.${m.entity}`));
    expect(base.inputs.map((n) => n.value)).toEqual(r.scenario.members.map((m) => m.education_spending));
    expect(tagOf(r.result.ctx, factor)).toEqual({ step: 'spending_town', key: 'spend.factor', slot: null });
    expect(factor.value).toBe(r.scenario.opts.consolidation_factor);
    // Each member alone divides its own spending node, the one the pooled sum adds.
    members.forEach((m, i) => {
      expect(m.spending, m.entity).toBe(base.inputs[i]);
      expect(keyOf(r, m.perPupil), m.entity).toBe('spend.per_pupil');
      expect(m.perPupil.inputs[0], m.entity).toBe(m.spending);
    });
  });
});

describe('a small school with a blank enrollment', () => {
  const r = runNamed('blankSmallSchool');
  const blanked = [
    { who: 'the pool', membership: r.result.pooled.membership },
    { who: 'ud/b alone', membership: r.result.members[1]?.membership as MembershipResult },
  ];

  it.each(blanked)('rebuilds the four totals for $who under their own keys', ({ membership }) => {
    expect(keyOf(r, membership.demographicWeightTotal)).toBe('sparse.blank_school.demographic_total');
    expect(keyOf(r, membership.allWeightsTotal)).toBe('sparse.blank_school.all_weights_total');
    expect(keyOf(r, membership.beforeHoldHarmless)).toBe('sparse.blank_school.before_floor');
    expect(keyOf(r, membership.total)).toBe('sparse.blank_school.total');
    // The rebuilt total adds the weight to the total it replaces, so the two sit in one tree.
    expect(membership.total.inputs.map((n) => keyOf(r, n))).toEqual([
      'sparse.weighted_total',
      'sparse.blank_school.school.Hilltop School',
    ]);
    expect(membership.beforeHoldHarmless.inputs.map((n) => keyOf(r, n))).toEqual([
      'sparse.before_floor',
      'sparse.blank_school.school.Hilltop School',
    ]);
  });

  it.each(blanked)('keys the blank weight for $who by its school, over the enrollment box', ({ membership }) => {
    const weight = membership.increments.at(-1) as CalcNode;
    expect(weight.label).toBe('Additional weighting for the small school Hilltop School');
    expect(tagOf(r.result.ctx, weight)).toEqual({ step: 'sparse_small', key: 'sparse.blank_school.school.Hilltop School' });
    const enrollment = weight.inputs[0] as CalcNode;
    expect(enrollment.op).toBe('input');
    expect(enrollment.value).toBeNull();
    expect(tagOf(r.result.ctx, enrollment)).toEqual({
      step: 'sparse_small',
      key: 'sparse.small_school.enrollment',
      slot: 'small_school_enrollment',
    });
    expect(membership.demographicWeightTotal.inputs.at(-1)).toBe(weight);
    expect(membership.allWeightsTotal.inputs.at(-1)).toBe(weight);
  });

  it('leaves the totals of a district with no blank school under the keys membership.ts gives them', () => {
    const plain = [r.result.members[0]?.membership as MembershipResult, ...RUNS.filter((x) => x.name !== 'blankSmallSchool').map((x) => x.result.pooled.membership)];
    for (const m of plain) {
      const owner = RUNS.find((x) => x.result.pooled.membership === m) ?? r;
      expect([m.demographicWeightTotal, m.allWeightsTotal, m.beforeHoldHarmless, m.total].map((n) => keyOf(owner, n))).toEqual([
        'weights.demographic_total',
        'weights.all_total',
        'sparse.before_floor',
        'sparse.weighted_total',
      ]);
    }
  });

  // A school named like a rebuilt total must not share that total's key.
  const TOTAL_NAMES = ['total', 'before_floor', 'demographic_total', 'all_weights_total'] as const;
  it.each(TOTAL_NAMES)('keeps a blank school named "%s" off the rebuilt totals\' keys', (name) => {
    const named = run(`blank school named ${name}`, {
      members: [A(), withBlankSchool(B(), name)],
      opts: { ...OPTIONS, pooled_persons_per_square_mile: 40 },
    });
    expect(keysOnSeveralNodes(named)).toEqual([]);
    const weight = named.result.pooled.membership.increments.at(-1) as CalcNode;
    expect(weight.label).toBe(`Additional weighting for the small school ${name}`);
    expect(keyOf(named, weight)).toBe(`sparse.blank_school.school.${name}`);
    expect(keyOf(named, named.result.pooled.membership.total)).toBe('sparse.blank_school.total');
  });
});

describe('the page shape: every member density blank, the pooled density a box', () => {
  /** The node under `sparse.small_school.weight` in a district's demographic weights, or undefined. */
  const smallSchoolWeight = (r: Run, m: MembershipResult): CalcNode | undefined =>
    m.demographicWeightIncrements.find((n) => keyOf(r, n) === 'sparse.small_school.weight');

  it('keys the small-school weight under both pinned labels in one result when the pool is sparse', () => {
    const r = runNamed('pageShape');
    const pooled = smallSchoolWeight(r, r.result.pooled.membership);
    expect(pooled?.label).toBe('Additional weighting for the small school Hilltop School');
    expect(pooled?.op).not.toBe('input');
    for (const m of r.result.members) {
      const own = smallSchoolWeight(r, m.membership);
      expect(own?.label, m.entity).toBe('Additional weighting for small schools');
      expect(own?.op, m.entity).toBe('input');
      expect(own?.value, m.entity).toBeNull();
      expect(tagOf(r.result.ctx, own as CalcNode), m.entity).toEqual({
        step: 'sparse_small',
        key: 'sparse.small_school.weight',
        slot: null,
      });
    }
    // Both labels sit in the walked trees, one per tree.
    const labels = new Set(r.nodes.filter((n) => keyOf(r, n) === 'sparse.small_school.weight').map((n) => n.label));
    expect([...labels].sort()).toEqual([...(TWO_LABEL_KEYS.get('sparse.small_school.weight') ?? [])].sort());
  });

  it('keys only the blank-density label when the pooled density is blank too', () => {
    const r = runNamed('pageShapeNoDensity');
    const labels = new Set(r.nodes.filter((n) => keyOf(r, n) === 'sparse.small_school.weight').map((n) => n.label));
    expect([...labels]).toEqual(['Additional weighting for small schools']);
    expect(smallSchoolWeight(r, r.result.pooled.membership)?.op).toBe('input');
  });
});
