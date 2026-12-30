/**
 * The page's State-parts module (plan 2026-12-20-model-matches-state, Task 5): which parts of a
 * loaded FY2026 district's weighted count are AOE's, what a district load fills, and which boxes
 * count as edited since. Every decision is a pure function; the DOM wiring is Task 6.
 */

import { existsSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { beforeAll, describe, expect, it } from 'vitest';

import {
  computeWeightedMembership,
  createContext,
  tagOf,
  type CalcNode,
  type EngineContext,
  type MembershipInput,
} from '@vt-budget/model';
import { loadParameterFile } from '@vt-budget/model/parameters';

import type { Mode } from './adjusted-mode.ts';
import { planAdmPrefill, weightedAdmComparison } from './adm-prefill.ts';
import type { AoeCountsData } from './aoe-count-plans.ts';
import type { CombinerData } from './combiner-view.ts';
import type { RawParameterSet } from './foundation-params.ts';
import { districtDensityText } from './district-density.ts';
import { claSelectOptions, fieldAction, planDistrictInputs } from './district-inputs.ts';
import { liveSets, publishedStatewideAverage, type ResolvedAdmData } from './model-tool.ts';
import { computeModel, parametersFor, type ModelComputed } from './model-compute.ts';
import { SHARE_FIELDS } from './share-link.ts';
import { rowId, rowNumbers } from './small-school-rows.ts';
import {
  BAND_BOXES,
  DISTRICT_INPUT_IDS,
  LOAD_TYPED_BOXES,
  LTWADM_NOTE,
  PART_WORDS,
  STATE_COUNT_LINE,
  STATE_PART_BOXES,
  adjustedAdmLine,
  aoeFigureApplies,
  bandBoxApplies,
  blockedBandsNote,
  districtInputPlans,
  districtLoadValues,
  editedBoxes,
  linkScenario,
  membershipParts,
  sameBoxValue,
  sharedLinkFields,
  showAdmComparison,
  showLtwadmNote,
  someStatePart,
  stateSourceParts,
  stateFiguresLine,
  aoeWeightedAdmOf,
  sharedDistrictOpen,
  stateDistrictTable,
  stateLoadAfterModeSwitch,
  stateLoadFor,
  stateLoadFromTable,
  stateLoadInEffect,
  statePartsFor,
  type DistrictLoadData,
  type StateDistrictTable,
  type StateLoad,
  type StatePart,
  type StateParts,
} from './state-parts.ts';

const HERE = dirname(fileURLToPath(import.meta.url));
const GENERATED = join(HERE, '..', 'generated');
const FILES = ['combiner.json', 'resolved-adm.json', 'aoe-counts.json', 'parameters.json'].map((f) => join(GENERATED, f));
const HAVE_DATA = FILES.every((f) => existsSync(f));
const FY2026_FILE = join(HERE, '..', '..', '..', 'model', 'parameters', 'fy2026.yaml');

const PLAIN: Mode = { kind: 'live', year: 2026, adjusted: false };
const ADJUSTED: Mode = { kind: 'live', year: 2026, adjusted: true };
const FY2027: Mode = { kind: 'live', year: 2027, adjusted: false };
const EXAMPLE: Mode = { kind: 'example' };
/** Milton's weighted count in the example after an FY2026 load (review 1a); worked out by this test's run. */
const EXAMPLE_MILTON_COUNT = 2353.54;

const SOURCE = 'AOE FY2026 weighting file';

/** Milton's FY2026 parts as the weighting file has them (the Task 1 fixture), so the rule tests need no build. */
const MILTON_PARTS: StateParts = {
  entity: 'town/milton',
  fiscal_year: 2026,
  long_term: {
    bands: { prekindergarten: 160.87, kindergarten_through_5: 590.09, grades_6_through_8: 306.52, grades_9_through_12: 417.98 },
    source: SOURCE,
    includes_state_placed: true,
  },
  weights: {
    grade: { prekindergarten: -86.87, grades_6_through_8: 110.35, grades_9_through_12: 163.01 },
    poverty: 640.98,
    english_learner: 114.54,
    sparsity: 0,
    small_school: 0,
    ltwadm: 2417.47,
    source: SOURCE,
  },
};

/** A reader over fixed box texts: a box not listed reads as missing (null). */
const reader = (boxes: Readonly<Record<string, string>>) => (id: string): string | null => boxes[id] ?? null;

const parts = (...names: StatePart[]): Set<StatePart> => new Set(names);

function collect(root: CalcNode): CalcNode[] {
  const out: CalcNode[] = [];
  const seen = new Set<CalcNode>();
  const go = (n: CalcNode): void => {
    if (seen.has(n)) return;
    seen.add(n);
    out.push(n);
    n.inputs.forEach(go);
  };
  go(root);
  return out;
}

const keyed = (ctx: EngineContext, root: CalcNode, key: string): CalcNode[] => collect(root).filter((n) => tagOf(ctx, n)?.key === key);

describe('STATE_PART_BOXES', () => {
  it('lists the 8 band boxes, State-placed, the four counts, density and the two small-school boxes', () => {
    expect(BAND_BOXES).toEqual(['prek-1', 'k5-1', 'g68-1', 'g912-1', 'prek-2', 'k5-2', 'g68-2', 'g912-2']);
    expect(STATE_PART_BOXES).toEqual([
      ...BAND_BOXES,
      'state-placed',
      'econ',
      'el',
      'econ-prior',
      'el-prior',
      'density',
      'small-school-name',
      'small-school-enrollment',
      ...rowNumbers().slice(1).flatMap((n) => [rowId('small-school-name', n), rowId('small-school-enrollment', n)]),
    ]);
  });

  it('lists the name and enrollment box of every row 1..10 once', () => {
    for (const n of rowNumbers()) {
      expect(STATE_PART_BOXES.filter((id) => id === rowId('small-school-name', n)), `name ${n}`).toHaveLength(1);
      expect(STATE_PART_BOXES.filter((id) => id === rowId('small-school-enrollment', n)), `enrollment ${n}`).toHaveLength(1);
    }
    expect(STATE_PART_BOXES).toHaveLength(8 + 1 + 4 + 1 + 20);
  });
});

describe('sameBoxValue: typing the same number back', () => {
  it('compares as numbers when both texts are numbers', () => {
    expect(sameBoxValue('622.310', '622.31')).toBe(true);
    expect(sameBoxValue(' 622.31 ', '622.31')).toBe(true);
    expect(sameBoxValue('622.3', '622.31')).toBe(false);
    expect(sameBoxValue('46', '46.0')).toBe(true);
  });
  it('compares trimmed text otherwise', () => {
    expect(sameBoxValue(' Hill School ', 'Hill School')).toBe(true);
    expect(sameBoxValue('Hill School', 'hill school')).toBe(false);
    expect(sameBoxValue('', '')).toBe(true);
    expect(sameBoxValue('   ', '')).toBe(true);
  });
  it('never takes a blank box for 0', () => {
    expect(sameBoxValue('', '0')).toBe(false);
    expect(sameBoxValue('0', '')).toBe(false);
  });
});

describe('editedBoxes', () => {
  const loaded = new Map([
    ['econ', '622.31'],
    ['el', '46'],
    ['density', '207.9'],
    ['prek-1', ''],
  ]);
  const base = { econ: '622.31', el: '46', density: '207.9', 'prek-1': '' };

  it('a box holding what the load filled is not edited, as text or as the same number', () => {
    expect(editedBoxes(reader(base), loaded)).toEqual(new Set());
    expect(editedBoxes(reader({ ...base, econ: ' 622.31 ' }), loaded)).toEqual(new Set());
    expect(editedBoxes(reader({ ...base, econ: '622.310' }), loaded)).toEqual(new Set());
  });
  it('a different number is edited', () => {
    expect(editedBoxes(reader({ ...base, econ: '622.3' }), loaded)).toEqual(new Set(['econ']));
  });
  it('clearing a filled box is an edit', () => {
    expect(editedBoxes(reader({ ...base, el: '' }), loaded)).toEqual(new Set(['el']));
  });
  it('State-placed is not edited while blank or 0, and is edited at 5', () => {
    expect(editedBoxes(reader({ ...base, 'state-placed': '' }), loaded)).toEqual(new Set());
    expect(editedBoxes(reader({ ...base, 'state-placed': '0' }), loaded)).toEqual(new Set());
    expect(editedBoxes(reader({ ...base, 'state-placed': ' 0.0 ' }), loaded)).toEqual(new Set());
    expect(editedBoxes(reader({ ...base, 'state-placed': '5' }), loaded)).toEqual(new Set(['state-placed']));
  });
  it('a kept box missing from loaded and holding 7 is edited', () => {
    expect(editedBoxes(reader({ ...base, 'econ-prior': '7' }), loaded)).toEqual(new Set(['econ-prior']));
  });
  it('a band loaded blank and still blank is not edited; a number typed into it is', () => {
    expect(editedBoxes(reader({ ...base, 'prek-1': '' }), loaded)).toEqual(new Set());
    expect(editedBoxes(reader({ ...base, 'prek-1': '12' }), loaded)).toEqual(new Set(['prek-1']));
  });
  it('a box missing from the page reads as blank', () => {
    expect(editedBoxes(reader({ econ: '622.31', el: '46', density: '207.9' }), loaded)).toEqual(new Set());
  });
  it('editing only small-school-name-2, or only small-school-enrollment-3, is an edit; a row typed back is not', () => {
    const loadedRows = new Map([...loaded, ['small-school-name-2', 'Oak School'], ['small-school-enrollment-3', '90']]);
    const rows = { ...base, 'small-school-name-2': 'Oak School', 'small-school-enrollment-3': '90' };
    expect(editedBoxes(reader(rows), loadedRows)).toEqual(new Set());
    expect(editedBoxes(reader({ ...rows, 'small-school-name-2': 'Elm School' }), loadedRows)).toEqual(new Set(['small-school-name-2']));
    expect(editedBoxes(reader({ ...rows, 'small-school-enrollment-3': '95' }), loadedRows)).toEqual(new Set(['small-school-enrollment-3']));
    // Typed into a row the load never filled: edited, and only that row.
    expect(editedBoxes(reader({ ...base, 'small-school-name-4': 'New School' }), loaded)).toEqual(new Set(['small-school-name-4']));
    expect(editedBoxes(reader({ ...base, 'small-school-enrollment-10': '70' }), loaded)).toEqual(new Set(['small-school-enrollment-10']));
  });
  it('editing only row 2’s name or row 3’s enrollment switches the school part to the page (membershipParts)', () => {
    const loadedRows = new Map([...loaded, ['small-school-name-2', 'Oak School'], ['small-school-enrollment-3', '90']]);
    const rows = { ...base, 'small-school-name-2': 'Oak School', 'small-school-enrollment-3': '90' };
    for (const [id, text] of [['small-school-name-2', 'Elm School'], ['small-school-enrollment-3', '95']] as const) {
      const edited = editedBoxes(reader({ ...rows, [id]: text }), loadedRows);
      expect(edited).toEqual(new Set([id]));
      const got = membershipParts(MILTON_PARTS, edited, false);
      expect(got.published_weights?.small_school, id).toBeNull();
      expect(got.computed.has('small_school'), id).toBe(true);
    }
  });
  it('the small-school name compares as trimmed text', () => {
    const withName = new Map([...loaded, ['small-school-name', 'Hill School']]);
    expect(editedBoxes(reader({ ...base, 'small-school-name': ' Hill School ' }), withName)).toEqual(new Set());
    expect(editedBoxes(reader({ ...base, 'small-school-name': 'Hill' }), withName)).toEqual(new Set(['small-school-name']));
  });
  it('looks only at the boxes that feed the count', () => {
    expect(editedBoxes(reader({ ...base, spending: '1', cla: '2', 'statewide-avg': '3' }), loaded)).toEqual(new Set());
  });
});

describe('membershipParts: which box feeds which part (spec §3 table)', () => {
  const W = MILTON_PARTS.weights;

  it('nothing edited: AOE counts and every AOE amount, nothing computed', () => {
    const got = membershipParts(MILTON_PARTS, new Set(), false);
    expect(got.long_term).toEqual(MILTON_PARTS.long_term);
    expect(got.published_weights).toEqual(W);
    expect(got.computed).toEqual(new Set());
  });

  for (const box of ['k5-2', 'state-placed']) {
    it(`${box}: the boxes' counts, the three grade amounts and sparsity are the page's`, () => {
      const got = membershipParts(MILTON_PARTS, new Set([box]), false);
      expect(got.long_term).toBeNull();
      expect(got.published_weights).toEqual({
        ...W,
        grade: { prekindergarten: null, grades_6_through_8: null, grades_9_through_12: null },
        sparsity: null,
      });
      expect(got.computed).toEqual(parts('counts', 'sparsity'));
    });
  }

  it('every band box switches the counts', () => {
    for (const box of BAND_BOXES) {
      expect(membershipParts(MILTON_PARTS, new Set([box]), false).computed).toEqual(parts('counts', 'sparsity'));
    }
  });

  it('density: sparsity and small school are the page\'s', () => {
    const got = membershipParts(MILTON_PARTS, new Set(['density']), false);
    expect(got.long_term).toEqual(MILTON_PARTS.long_term);
    expect(got.published_weights).toEqual({ ...W, sparsity: null, small_school: null });
    expect(got.computed).toEqual(parts('sparsity', 'small_school'));
  });

  it('econ: poverty is the page\'s', () => {
    const got = membershipParts(MILTON_PARTS, new Set(['econ']), false);
    expect(got.long_term).toEqual(MILTON_PARTS.long_term);
    expect(got.published_weights).toEqual({ ...W, poverty: null });
    expect(got.computed).toEqual(parts('poverty'));
  });

  it('el: English learners are the page\'s', () => {
    const got = membershipParts(MILTON_PARTS, new Set(['el']), false);
    expect(got.published_weights).toEqual({ ...W, english_learner: null });
    expect(got.computed).toEqual(parts('english'));
  });

  for (const box of ['small-school-name', 'small-school-enrollment']) {
    it(`${box}: small school is the page's`, () => {
      const got = membershipParts(MILTON_PARTS, new Set([box]), false);
      expect(got.long_term).toEqual(MILTON_PARTS.long_term);
      expect(got.published_weights).toEqual({ ...W, small_school: null });
      expect(got.computed).toEqual(parts('small_school'));
    });
  }

  for (const box of ['small-school-name-2', 'small-school-enrollment-2', 'small-school-name-3', 'small-school-enrollment-3', 'small-school-enrollment-10']) {
    it(`${box}: small school is the page's (every row counts, not only row 1)`, () => {
      const got = membershipParts(MILTON_PARTS, new Set([box]), false);
      expect(got.long_term).toEqual(MILTON_PARTS.long_term);
      expect(got.published_weights).toEqual({ ...W, small_school: null });
      expect(got.computed).toEqual(parts('small_school'));
    });
  }

  it('the older-year counts switch nothing in plain mode (they are not read)', () => {
    const got = membershipParts(MILTON_PARTS, new Set(['econ-prior', 'el-prior']), false);
    expect(got.published_weights).toEqual(W);
    expect(got.computed).toEqual(new Set());
  });

  it('spending, CLA, statewide average, Act 84, capital reserve and bond exclusion change nothing', () => {
    const got = membershipParts(
      MILTON_PARTS,
      new Set(['spending', 'cla', 'statewide-avg', 'act84-decrease', 'capital-reserve', 'bond-exclusion']),
      false,
    );
    expect(got.long_term).toEqual(MILTON_PARTS.long_term);
    expect(got.published_weights).toEqual(W);
    expect(got.computed).toEqual(new Set());
  });

  it('adjusted, nothing edited: poverty and English learners are always the page\'s', () => {
    const got = membershipParts(MILTON_PARTS, new Set(), true);
    expect(got.long_term).toEqual(MILTON_PARTS.long_term);
    expect(got.published_weights).toEqual({ ...W, poverty: null, english_learner: null });
    expect(got.computed).toEqual(parts('poverty', 'english'));
  });

  it('edits add up: a band box and econ together', () => {
    expect(membershipParts(MILTON_PARTS, new Set(['g68-1', 'econ']), false).computed).toEqual(parts('counts', 'sparsity', 'poverty'));
  });

  it('with every part the page\'s, no published weights are passed', () => {
    const got = membershipParts(MILTON_PARTS, new Set(['k5-1', 'density', 'econ', 'el']), false);
    expect(got.long_term).toBeNull();
    expect(got.published_weights).toBeNull();
    expect(got.computed).toEqual(parts('counts', 'sparsity', 'small_school', 'poverty', 'english'));
  });

  it('a part AOE left blank counts as the page\'s even with nothing edited', () => {
    const blank: StateParts = { ...MILTON_PARTS, weights: { ...MILTON_PARTS.weights, sparsity: null } };
    const got = membershipParts(blank, new Set(), false);
    expect(got.long_term).toEqual(MILTON_PARTS.long_term);
    expect(got.computed).toEqual(parts('sparsity'));
  });

  it('never changes the parts it was given', () => {
    const before = JSON.stringify(MILTON_PARTS);
    membershipParts(MILTON_PARTS, new Set(['k5-1', 'density', 'econ']), true);
    expect(JSON.stringify(MILTON_PARTS)).toBe(before);
  });
});

describe('membershipParts on the engine', () => {
  const fy2026 = (): EngineContext => createContext(loadParameterFile(FY2026_FILE));
  const MILTON_COUNTS: MembershipInput = {
    entity: 'town/milton',
    adm_years: [],
    state_placed_fte: 0,
    poverty_185_fpl: 622.31,
    english_learners: 46,
    persons_per_square_mile: 207.9,
    small_schools: [],
    source: 'test fixture',
  };

  // Ruling carried from Task 2: the engine uses a published small-school amount as given, so the
  // page must pass small_school: null (and sparsity: null) once density is edited.
  it('density edited from 40 to 80: a Hill School that would qualify at 55 or under gets 0, worked out by the page', () => {
    const loaded = new Map([['density', '40']]);
    const boxes = { density: '80', 'small-school-name': 'Hill School', 'small-school-enrollment': '80' };
    const loadedWithSchool = new Map([...loaded, ['small-school-name', 'Hill School'], ['small-school-enrollment', '80']]);
    const edited = editedBoxes(reader(boxes), loadedWithSchool);
    expect(edited).toEqual(new Set(['density']));

    const published: StateParts = { ...MILTON_PARTS, weights: { ...MILTON_PARTS.weights, small_school: 16.8 } };
    const choice = membershipParts(published, edited, false);
    expect(choice.published_weights?.small_school).toBeNull();
    expect(choice.published_weights?.sparsity).toBeNull();
    expect(choice.computed.has('small_school')).toBe(true);
    expect(choice.computed.has('sparsity')).toBe(true);

    const school = [{ name: 'Hill School', average_two_year_enrollment: 80 }];
    const run = (density: number, smallSchools: MembershipInput['small_schools']) => {
      const ctx = fy2026();
      const m = computeWeightedMembership(ctx, {
        ...MILTON_COUNTS,
        persons_per_square_mile: density,
        small_schools: smallSchools,
        long_term: choice.long_term,
        published_weights: choice.published_weights,
      });
      return { ctx, m };
    };
    // Above the ceiling the engine adds no small-school weight at all: the school adds 0, and
    // AOE's 16.8 is not used.
    const at80 = run(80, school);
    expect(keyed(at80.ctx, at80.m.total, 'sparse.small_school.published')).toEqual([]);
    expect(keyed(at80.ctx, at80.m.total, 'sparse.small_school.weight')).toEqual([]);
    expect(collect(at80.m.total).filter((n) => /Hill School/.test(n.label))).toEqual([]);
    expect(at80.m.total.value).toBe(run(80, []).m.total.value);

    // The same school does qualify at density 40 (the Task 2 pin), so it is the ceiling that gives 0.
    const at40 = run(40, school);
    const weight40 = keyed(at40.ctx, at40.m.total, 'sparse.small_school.weight');
    expect(weight40).toHaveLength(1);
    expect(weight40[0]!.value).toBeCloseTo(16.8, 6);
  });

  it('adjusted mode with per-year counts does not throw, because poverty and EL are passed as null', () => {
    const choice = membershipParts(MILTON_PARTS, new Set(), true);
    const ctx = fy2026();
    const m = computeWeightedMembership(ctx, {
      ...MILTON_COUNTS,
      adm_years: [
        { fiscal_year: 2025, prekindergarten: null, kindergarten_through_5: null, grades_6_through_8: null, grades_9_through_12: null, poverty_185_fpl: 548.25, english_learners: 41.95 },
        { fiscal_year: 2026, prekindergarten: null, kindergarten_through_5: null, grades_6_through_8: null, grades_9_through_12: null, poverty_185_fpl: 622.31, english_learners: 46 },
      ],
      poverty_185_fpl: null,
      english_learners: null,
      long_term: choice.long_term,
      published_weights: choice.published_weights,
    });
    expect(m.total.value).toBeCloseTo(2374.28615, 6);
  });

  it('nothing edited gives AOE\'s LTWADM', () => {
    const choice = membershipParts(MILTON_PARTS, new Set(), false);
    const m = computeWeightedMembership(fy2026(), { ...MILTON_COUNTS, long_term: choice.long_term, published_weights: choice.published_weights });
    expect(m.total.value).toBeCloseTo(2417.47, 6);
  });
});

describe('statePartsFor without data', () => {
  const tiny = {
    fiscal_year: 2026,
    districts: {
      'town/milton': {
        adm_long_term: {
          bands: MILTON_PARTS.long_term.bands,
          total: 1475.46,
          fiscal_year: 2026,
          source: SOURCE,
          includes_state_placed: true,
        },
        aoe_weights: MILTON_PARTS.weights,
      },
      'su/milton': {
        adm_long_term: { bands: MILTON_PARTS.long_term.bands, total: 1475.46, fiscal_year: 2026, source: SOURCE, includes_state_placed: true },
        aoe_weights: MILTON_PARTS.weights,
      },
      'town/no-weights': { adm_long_term: null, aoe_weights: null },
    },
  } as unknown as Pick<CombinerData, 'fiscal_year' | 'districts'>;

  it('gives the parts for an FY2026 district, plain or adjusted', () => {
    expect(statePartsFor('town/milton', PLAIN, tiny)).toEqual(MILTON_PARTS);
    expect(statePartsFor('town/milton', ADJUSTED, tiny)).toEqual(MILTON_PARTS);
  });
  it('gives null for another year, the example, an SU, "Type my own" and a district without weights', () => {
    expect(statePartsFor('town/milton', FY2027, tiny)).toBeNull();
    expect(statePartsFor('town/milton', EXAMPLE, tiny)).toBeNull();
    expect(statePartsFor('su/milton', PLAIN, tiny)).toBeNull();
    expect(statePartsFor('', PLAIN, tiny)).toBeNull();
    expect(statePartsFor('town/no-weights', PLAIN, tiny)).toBeNull();
    expect(statePartsFor('town/unknown', PLAIN, tiny)).toBeNull();
  });
  it('gives null when the data is not FY2026', () => {
    expect(statePartsFor('town/milton', PLAIN, { ...tiny, fiscal_year: 2027 })).toBeNull();
  });
});

describe.skipIf(!HAVE_DATA)('with the generated data', () => {
  let data: DistrictLoadData;

  beforeAll(() => {
    const read = <T>(name: string): T => JSON.parse(readFileSync(join(GENERATED, name), 'utf8')) as T;
    data = {
      combiner: read<CombinerData>('combiner.json'),
      resolved: read<ResolvedAdmData>('resolved-adm.json'),
      aoeCounts: read<AoeCountsData>('aoe-counts.json'),
      sets: liveSets(read<RawParameterSet[]>('parameters.json')),
    };
  });

  describe('statePartsFor', () => {
    for (const mode of [PLAIN, ADJUSTED]) {
      it(`town/milton FY2026 ${mode.kind === 'live' && mode.adjusted ? 'adjusted' : 'plain'}`, () => {
        const got = statePartsFor('town/milton', mode, data.combiner);
        expect(got?.entity).toBe('town/milton');
        expect(got?.fiscal_year).toBe(2026);
        expect(got?.long_term.bands).toEqual({
          prekindergarten: 160.87,
          kindergarten_through_5: 590.09,
          grades_6_through_8: 306.52,
          grades_9_through_12: 417.98,
        });
        expect(got?.long_term.includes_state_placed).toBe(true);
        expect(got?.weights.ltwadm).toBe(2417.47);
      });
    }
    it('null for FY2027, the example, su/milton and town/averill (no weights)', () => {
      expect(statePartsFor('town/milton', FY2027, data.combiner)).toBeNull();
      expect(statePartsFor('town/milton', EXAMPLE, data.combiner)).toBeNull();
      expect(statePartsFor('su/milton', PLAIN, data.combiner)).toBeNull();
      expect(statePartsFor('town/averill', PLAIN, data.combiner)).toBeNull();
    });
  });

  describe('districtLoadValues', () => {
    it('town/milton FY2026 plain', () => {
      expect(districtLoadValues('town/milton', PLAIN, data)).toMatchObject({
        'prek-1': '165',
        'k5-1': '593.45',
        'g68-1': '305.22',
        'g912-1': '405.66',
        'prek-2': '157.3',
        'k5-2': '581.69',
        'g68-2': '304.56',
        'g912-2': '407.67',
        spending: '33266933',
        'act84-decrease': '0.07',
        econ: '622.31',
        el: '46',
        'econ-prior': '',
        'el-prior': '',
        // Plan 2026-12-21-model-aoe-density, Task 2.2: the State's FY2026 figure (was the Census 2020 count over land, '207.9').
        density: '176.7',
        cla: '0.8848',
      });
    });
    // Owner's decision 2026-12-21 (review 1a): after a load, the example keeps the loaded year's
    // density (it was refused and blanked, so the weighted count went blank).
    it('Milton loaded for FY2026 then switched to the example: density 176.7 (for FY2026) and a weighted count', () => {
      const plans = districtInputPlans('town/milton', EXAMPLE, 2026, data.combiner, data.aoeCounts);
      const density = plans.density!;
      expect(density.kind).toBe('suggest');
      if (density.kind !== 'suggest') return;
      expect(density.value).toBe(176.7);
      expect(density.note).toMatch(/^The State’s figure for this district: 176\.7 people per square mile, for FY2026\. /);
      // The page after the switch: the FY2026 load's boxes, the district inputs redone for the example
      // as applyDistrictInputs does (a box the reader typed is kept; else a ticked suggestion, else
      // blank). The reader typed the poverty count (622.31): in the example its suggestion is the
      // lunch count, which is never ticked, so an untyped poverty box is blank and blocks the count
      // on main and here alike.
      const switched = (typed: ReadonlySet<string>): Record<string, string> => {
        const page: Record<string, string> = { ...(districtLoadValues('town/milton', PLAIN, data) ?? {}), 'state-placed': '0' };
        for (const id of DISTRICT_INPUT_IDS) {
          const plan = plans[id];
          if (plan === undefined) continue;
          const action = fieldAction(plan, typed.has(id));
          if (action.kind === 'keep') continue;
          page[id] = action.kind === 'suggest' && action.tick ? String(action.value) : '';
        }
        return page;
      };
      const page = switched(new Set(['econ']));
      expect(page.econ).toBe('622.31');
      expect(page.density).toBe('176.7');
      const run = (boxes: Record<string, string>) =>
        computeModel((id) => boxes[id] ?? '', {
          mode: EXAMPLE,
          parameters: parametersFor(EXAMPLE, data.sets),
          foundation: { set: null, series: null },
          estimates: new Map(),
        })?.membership.total ?? null;
      const round = (n: number | null | undefined) => (n === null || n === undefined ? null : Math.round(n * 100) / 100);
      expect(round(run(page)?.value)).toBe(EXAMPLE_MILTON_COUNT);
      // The reviewer's two probes: blank density (as #198 left it) gives no count; main's 207.9 gives
      // 2353.54 (Milton is over 100 either way, so no sparsity weight: the same count).
      expect(run({ ...page, density: '' })?.value).toBeNull();
      expect(round(run({ ...page, density: '207.9' })?.value)).toBe(2353.54);
      // Nothing typed: density is 176.7 but the poverty box is blank, and only that blocks the count.
      const untyped = switched(new Set());
      expect(untyped.density).toBe('176.7');
      expect(untyped.econ).toBe('');
      const blocked = run(untyped);
      expect(blocked?.value).toBeNull();
      expect(blocked?.blockers.map((b) => b.ref)).toEqual(['Pupils whose family is at or below 185 percent of FPL']);
    });
    it('a load in a live year still plans the density for that year, whatever year was loaded', () => {
      const at = (mode: Mode, loaded: number | null) => {
        const p = districtInputPlans('town/milton', mode, loaded, data.combiner, data.aoeCounts).density!;
        return p.kind === 'suggest' ? p.value : p.kind;
      };
      expect(at(FY2027, 2026)).toBe(177.2);
      expect(at(PLAIN, 2027)).toBe(176.7);
      expect(at(EXAMPLE, 2027)).toBe(177.2);
      expect(at(EXAMPLE, null)).toBe('refuse');
    });
    it('town/milton fills 176.2, 176.7 and 177.2 for FY2025, FY2026 (both options) and FY2027', () => {
      const density = (mode: Mode) => districtLoadValues('town/milton', mode, data)?.density;
      expect(density({ kind: 'live', year: 2025, adjusted: false })).toBe('176.2');
      expect(density(PLAIN)).toBe('176.7');
      expect(density(ADJUSTED)).toBe('176.7');
      expect(density(FY2027)).toBe('177.2');
    });
    it('town/milton FY2026 adjusted fills the older-year counts', () => {
      expect(districtLoadValues('town/milton', ADJUSTED, data)).toMatchObject({
        econ: '622.31',
        el: '46',
        'econ-prior': '548.25',
        'el-prior': '41.95',
      });
    });
    it('Halifax plain: all 8 band boxes blank', () => {
      const got = districtLoadValues('town/halifax', PLAIN, data);
      expect(got).not.toBeNull();
      for (const id of BAND_BOXES) expect(got?.[id]).toBe('');
    });
    it('never writes State-placed or the small-school boxes', () => {
      const got = districtLoadValues('town/milton', PLAIN, data)!;
      for (const id of ['state-placed', 'small-school-name', 'small-school-enrollment']) expect(got).not.toHaveProperty(id);
    });
    it('null for the example, a district with no row, and a year with no parameter file', () => {
      expect(districtLoadValues('town/milton', EXAMPLE, data)).toBeNull();
      expect(districtLoadValues('town/not-a-district', PLAIN, data)).toBeNull();
      expect(districtLoadValues('town/milton', { kind: 'live', year: 2019, adjusted: false }, data)).toBeNull();
    });
  });

  describe('stateLoadFor', () => {
    it('Milton plain: the parts and what the load filled into the count\'s boxes', () => {
      const got = stateLoadFor('town/milton', PLAIN, data, new Set());
      expect(got?.parts).toEqual(statePartsFor('town/milton', PLAIN, data.combiner));
      expect(Object.fromEntries(got!.loaded)).toEqual({
        'prek-1': '165',
        'k5-1': '593.45',
        'g68-1': '305.22',
        'g912-1': '405.66',
        'prek-2': '157.3',
        'k5-2': '581.69',
        'g68-2': '304.56',
        'g912-2': '407.67',
        econ: '622.31',
        el: '46',
        'econ-prior': '',
        'el-prior': '',
        // Plan 2026-12-21-model-aoe-density, Task 2.2: was '207.9' (the Census 2020 count over land).
        density: '176.7',
      });
    });
    it('a kept box is left out of loaded, so it counts as edited', () => {
      const got = stateLoadFor('town/milton', PLAIN, data, new Set(['econ']))!;
      expect(got.loaded.has('econ')).toBe(false);
      const boxes = { ...Object.fromEntries(got.loaded), econ: '700' };
      expect(editedBoxes(reader(boxes), got.loaded)).toEqual(new Set(['econ']));
    });
    it('the boxes as loaded are not edited', () => {
      const got = stateLoadFor('town/milton', PLAIN, data, new Set())!;
      expect(editedBoxes(reader({ ...Object.fromEntries(got.loaded), 'state-placed': '0' }), got.loaded)).toEqual(new Set());
    });
    it('Halifax: blank bands are not edited until one is typed, which switches the counts', () => {
      const got = stateLoadFor('town/halifax', PLAIN, data, new Set())!;
      const boxes = Object.fromEntries(got.loaded);
      expect(membershipParts(got.parts, editedBoxes(reader(boxes), got.loaded), false).computed).toEqual(new Set());
      const typed = editedBoxes(reader({ ...boxes, 'g68-2': '5' }), got.loaded);
      expect(membershipParts(got.parts, typed, false).computed).toEqual(new Set(['counts', 'sparsity']));
    });
    it('null where there are no published parts or no load', () => {
      expect(stateLoadFor('town/milton', FY2027, data, new Set())).toBeNull();
      expect(stateLoadFor('su/milton', PLAIN, data, new Set())).toBeNull();
      expect(stateLoadFor('town/averill', PLAIN, data, new Set())).toBeNull();
      expect(stateLoadFor('town/milton', EXAMPLE, data, new Set())).toBeNull();
    });
  });

  // Ruling carried from the Task 5 review: switching FY2026 plain <-> adjusted refills last
  // year's poverty and EL boxes ('' -> 548.25 -> ''), so the recorded load is rebuilt from the
  // refilled boxes, or those two boxes would read as edited.
  describe('stateLoadAfterModeSwitch', () => {
    /** The boxes as the page holds them after a load or a switch with nothing typed: what was recorded. */
    const boxesOf = (load: StateLoad): Record<string, string> => ({ ...Object.fromEntries(load.loaded), 'state-placed': '0' });

    it('plain -> adjusted -> plain with nothing typed: the refilled boxes are not edited', () => {
      const plain = stateLoadFor('town/milton', PLAIN, data, new Set())!;
      const adjusted = stateLoadAfterModeSwitch(plain, 'town/milton', ADJUSTED, data, new Set())!;
      expect(adjusted.loaded.get('econ-prior')).toBe('548.25');
      expect(adjusted.loaded.get('el-prior')).toBe('41.95');
      expect(adjusted.parts).toEqual(plain.parts);
      // What the switch wrote into the boxes (applyDistrictInputs, nothing typed) is what was recorded.
      const refilled = { ...boxesOf(plain), ...districtLoadValuesFor(ADJUSTED) };
      expect(editedBoxes(reader(refilled), adjusted.loaded)).toEqual(new Set());
      // Keeping the plain load across the switch would have made both boxes edited.
      expect(editedBoxes(reader(refilled), plain.loaded)).toEqual(new Set(['econ-prior', 'el-prior']));

      const back = stateLoadAfterModeSwitch(adjusted, 'town/milton', PLAIN, data, new Set())!;
      expect(back.loaded).toEqual(plain.loaded);
      expect(editedBoxes(reader({ ...refilled, ...districtLoadValuesFor(PLAIN) }), back.loaded)).toEqual(new Set());
    });

    it('a box typed since the load keeps the loaded number, so typing it back restores AOE\'s part', () => {
      const plain = stateLoadFor('town/milton', PLAIN, data, new Set())!;
      const typed = new Set(['econ', 'k5-2']);
      const adjusted = stateLoadAfterModeSwitch(plain, 'town/milton', ADJUSTED, data, typed)!;
      expect(adjusted.loaded.get('econ')).toBe('622.31');
      expect(adjusted.loaded.get('k5-2')).toBe('581.69');
      expect(adjusted.loaded.get('econ-prior')).toBe('548.25');
      const boxes = { ...boxesOf(adjusted), econ: '700', 'k5-2': '600' };
      expect(editedBoxes(reader(boxes), adjusted.loaded)).toEqual(new Set(['econ', 'k5-2']));
      expect(editedBoxes(reader({ ...boxes, econ: '622.310', 'k5-2': '581.69' }), adjusted.loaded)).toEqual(new Set());
    });

    it('a typed last-year box is left as recorded, not refilled', () => {
      const adjusted = stateLoadFor('town/milton', ADJUSTED, data, new Set())!;
      const plain = stateLoadAfterModeSwitch(adjusted, 'town/milton', PLAIN, data, new Set(['econ-prior']))!;
      expect(plain.loaded.get('econ-prior')).toBe('548.25');
      expect(plain.loaded.get('el-prior')).toBe('');
    });

    it('a box kept from before the load stays out of loaded', () => {
      const plain = stateLoadFor('town/milton', PLAIN, data, new Set(['econ']))!;
      const adjusted = stateLoadAfterModeSwitch(plain, 'town/milton', ADJUSTED, data, new Set(['econ']))!;
      expect(adjusted.loaded.has('econ')).toBe(false);
    });

    it('null with no load to rebuild, for another entity, and for a mode with no published parts', () => {
      const plain = stateLoadFor('town/milton', PLAIN, data, new Set())!;
      expect(stateLoadAfterModeSwitch(null, 'town/milton', ADJUSTED, data, new Set())).toBeNull();
      expect(stateLoadAfterModeSwitch(plain, 'town/halifax', ADJUSTED, data, new Set())).toBeNull();
      expect(stateLoadAfterModeSwitch(plain, 'town/milton', FY2027, data, new Set())).toBeNull();
      expect(stateLoadAfterModeSwitch(plain, 'town/milton', EXAMPLE, data, new Set())).toBeNull();
    });

    /** The district-input boxes a fresh load in `mode` fills (what `applyDistrictInputs` writes with nothing typed). */
    function districtLoadValuesFor(mode: Mode): Record<string, string> {
      const all = districtLoadValues('town/milton', mode, data)!;
      return Object.fromEntries(['econ', 'el', 'econ-prior', 'el-prior', 'density'].map((id) => [id, all[id] ?? '']));
    }
  });

  // Task 9: the foundation report page's build-time table.
  describe('stateDistrictTable', () => {
    let table: StateDistrictTable;
    beforeAll(() => {
      table = stateDistrictTable(data);
    });

    it('has one entry for each of the 122 districts statePartsFor accepts in FY2026, and no su/ key', () => {
      const accepted = Object.keys(data.combiner.districts).filter((e) => statePartsFor(e, PLAIN, data.combiner) !== null);
      expect(Object.keys(table)).toHaveLength(122);
      expect(Object.keys(table).sort()).toEqual(accepted.sort());
      expect(Object.keys(table).filter((e) => e.startsWith('su/'))).toEqual([]);
    });

    it('Milton’s loaded density is 176.7 in both FY2026 options', () => {
      const milton = table['town/milton']!;
      expect(milton.loaded.plain.density).toBe('176.7');
      expect(milton.loaded.adjusted.density).toBe('176.7');
    });

    it("town/milton: the parts, and what a load fills in each FY2026 option", () => {
      const milton = table['town/milton']!;
      expect(milton.parts).toEqual(statePartsFor('town/milton', PLAIN, data.combiner));
      expect(milton.loaded.adjusted['econ-prior']).toBe('548.25');
      expect(milton.loaded.plain['econ-prior']).toBe('');
      expect(milton.loaded.plain).toEqual(Object.fromEntries(stateLoadFor('town/milton', PLAIN, data, new Set())!.loaded));
      expect(milton.loaded.adjusted).toEqual(Object.fromEntries(stateLoadFor('town/milton', ADJUSTED, data, new Set())!.loaded));
    });

    it('holds only the boxes that feed the count, and survives the JSON the page embeds it as', () => {
      const boxes = new Set(STATE_PART_BOXES);
      for (const [entity, row] of Object.entries(table)) {
        for (const id of [...Object.keys(row.loaded.plain), ...Object.keys(row.loaded.adjusted)]) expect(boxes.has(id), `${entity} ${id}`).toBe(true);
      }
      expect(JSON.parse(JSON.stringify(table))).toEqual(table);
    });

    it('stateLoadFromTable gives the same State load as a district load on the page', () => {
      const embedded = JSON.parse(JSON.stringify(table)) as StateDistrictTable;
      for (const mode of [PLAIN, ADJUSTED]) {
        for (const entity of ['town/milton', 'town/halifax']) {
          expect(stateLoadFromTable(embedded, entity, mode), entity).toEqual(stateLoadFor(entity, mode, data, new Set()));
        }
      }
    });
  });

  // Task 9 (owner's decision Q3): what a shared /model/ link's district does on open.
  describe('sharedDistrictOpen', () => {
    const OPTIONS = new Set(['town/milton', 'town/halifax', 'su/milton', 'town/averill', 'town/nowhere', '__proto__']);
    /** A link's decoded scenario: the mode, the district and `boxes`. */
    const linkOf = (district: string | undefined, boxes: Record<string, string> = {}): Record<string, string> => ({
      'parameter-mode': '2026',
      ...(district === undefined ? {} : { 'load-entity': district }),
      ...boxes,
    });

    it('town/milton in FY2026: the load year, the State load of a fresh load, and AOE’s weighted count', () => {
      const got = sharedDistrictOpen(linkOf('town/milton'), OPTIONS, PLAIN, data);
      expect(got?.entity).toBe('town/milton');
      expect(got?.loadYear).toBe('2026');
      expect(got?.stateLoad).toEqual(stateLoadFor('town/milton', PLAIN, data, new Set()));
      expect(got?.aoeWeightedAdm).toEqual({ year: 2026, published: 2417.47 });
    });

    it('FY2026 adjusted records the adjusted load', () => {
      const got = sharedDistrictOpen(linkOf('town/milton'), OPTIONS, ADJUSTED, data);
      expect(got?.stateLoad.loaded.get('econ-prior')).toBe('548.25');
      expect(got?.aoeWeightedAdm.year).toBe(2026);
    });

    it("the link's boxes count as edited where they differ from what the load fills", () => {
      const got = sharedDistrictOpen(linkOf('town/milton'), OPTIONS, PLAIN, data)!;
      const asLoaded = { ...Object.fromEntries(got.stateLoad.loaded) };
      expect(editedBoxes(reader(asLoaded), got.stateLoad.loaded)).toEqual(new Set());
      const edited = editedBoxes(reader({ ...asLoaded, econ: '700' }), got.stateLoad.loaded);
      expect(edited).toEqual(new Set(['econ']));
      expect(membershipParts(got.stateLoad.parts, edited, false).computed).toEqual(new Set(['poverty']));
    });

    it('blanks every shared box the link leaves out (they were blank for the sharer), never the two pickers', () => {
      const milton = stateLoadFor('town/milton', PLAIN, data, new Set())!;
      const carried = Object.fromEntries([...milton.loaded].filter(([, v]) => v !== ''));
      const got = sharedDistrictOpen(linkOf('town/milton', { ...carried, spending: '33266933' }), OPTIONS, PLAIN, data)!;
      const shared = SHARE_FIELDS.map((f) => f.id);
      expect(got.blank).toEqual(shared.filter((id) => !['parameter-mode', 'load-entity', 'spending', ...Object.keys(carried)].includes(id)));
      expect(got.blank).toContain('econ-prior');
      expect(got.blank).toContain('state-placed');
      expect(got.blank).not.toContain('k5-1');
    });

    it('Halifax: a link that leaves out its blank grade boxes opens with them blank, so the counts stay the State’s', () => {
      const halifax = stateLoadFor('town/halifax', PLAIN, data, new Set())!;
      const carried = Object.fromEntries([...halifax.loaded].filter(([, v]) => v !== ''));
      const got = sharedDistrictOpen(linkOf('town/halifax', carried), OPTIONS, PLAIN, data)!;
      for (const id of BAND_BOXES) expect(got.blank, id).toContain(id);
      // The page after open: the link's boxes, the blanked ones blank, nothing else.
      const page = { ...Object.fromEntries(got.blank.map((id) => [id, ''])), ...carried };
      const edited = editedBoxes(reader(page), got.stateLoad.loaded);
      expect(edited).toEqual(new Set());
      expect(membershipParts(got.stateLoad.parts, edited, false).computed).toEqual(new Set());
      // Left at the page's sample numbers instead, the grade boxes would count as edited.
      expect(editedBoxes(reader({ ...page, 'prek-1': '10', 'k5-1': '100' }), got.stateLoad.loaded)).toEqual(new Set(['prek-1', 'k5-1']));
    });

    it('null, so the link opens as before: no district, not a picker option, another year, the example, su/, no parts', () => {
      expect(sharedDistrictOpen(linkOf(undefined), OPTIONS, PLAIN, data)).toBeNull();
      expect(sharedDistrictOpen(linkOf('town/milton'), new Set(), PLAIN, data)).toBeNull();
      expect(sharedDistrictOpen(linkOf(' town/milton'), OPTIONS, PLAIN, data)).toBeNull();
      expect(sharedDistrictOpen(linkOf('town/milton'), OPTIONS, FY2027, data)).toBeNull();
      expect(sharedDistrictOpen(linkOf('town/milton'), OPTIONS, { kind: 'live', year: 2025, adjusted: false }, data)).toBeNull();
      expect(sharedDistrictOpen(linkOf('town/milton'), OPTIONS, EXAMPLE, data)).toBeNull();
      expect(sharedDistrictOpen(linkOf('su/milton'), OPTIONS, PLAIN, data)).toBeNull();
      expect(sharedDistrictOpen(linkOf('town/averill'), OPTIONS, PLAIN, data)).toBeNull();
      expect(sharedDistrictOpen(linkOf('town/nowhere'), OPTIONS, PLAIN, data)).toBeNull();
      expect(sharedDistrictOpen(linkOf('__proto__'), OPTIONS, PLAIN, data)).toBeNull();
      expect(sharedDistrictOpen(linkOf('<script>alert(1)</script>'), OPTIONS, PLAIN, data)).toBeNull();
    });

    // Plan 2026-12-21-model-aoe-density, Task 2.4 (decision Q4): a link made before the density box
    // took the State's figure carries the old Census figure (or no density where that was blank). It
    // opens with the State's figure, not counted as typed, so it keeps the State's count. Narrowed by
    // the owner's decision 2026-12-21 (review 2a): a density is refreshed only when the link marks it
    // as an estimate (est=density, as the page wrote for the ticked suggestion); a typed one is kept.
    describe('an old FY2026 link (decision Q4)', () => {
      const EST = new Set(['density']);
      /** The page a sharer had before the change: a fresh load's non-blank boxes, with `density` as the link held it. */
      const oldLink = (entity: string, density: string | undefined): Record<string, string> => {
        const values = Object.entries(districtLoadValues(entity, PLAIN, data) ?? {}).filter(([id, v]) => v !== '' && id !== 'density');
        const average = publishedStatewideAverage(data.sets.find((s) => s.fiscal_year === 2026));
        return linkOf(entity, {
          ...Object.fromEntries(values),
          'state-placed': '0',
          'statewide-avg': String(average),
          ...(density === undefined ? {} : { density }),
        });
      };
      /** The receiver's page as the island leaves it: the link's boxes, the left-out ones blank, the density the open writes. */
      const opened = (link: Record<string, string>, estimated: ReadonlySet<string> = new Set()) => {
        const open = sharedDistrictOpen(link, new Set(Object.keys(data.combiner.districts)), PLAIN, data, estimated);
        if (open === null) throw new Error('no open');
        const page: Record<string, string> = { ...link, ...Object.fromEntries(open.blank.map((id) => [id, ''])) };
        if (open.densityRefresh !== null) page.density = open.densityRefresh;
        const computed = computeModel((id) => page[id] ?? '', {
          mode: PLAIN,
          parameters: parametersFor(PLAIN, data.sets),
          foundation: { set: null, series: null },
          estimates: new Map(),
          stateLoad: open.stateLoad,
        });
        return { open, page, count: Math.round((computed?.membership.total.value ?? Number.NaN) * 100) / 100, state: computed?.state ?? null };
      };

      it('a Milton link with density 207.9 marked as an estimate opens with 176.7, not typed, and the State’s count 2417.47', () => {
        const got = opened(oldLink('town/milton', '207.9'), EST);
        expect(got.open.densityRefresh).toBe('176.7');
        // Review (g): the note under the box is written as a load writes it.
        expect(got.open.densityRefreshNote).toBe(districtDensityText('town/milton', data.combiner, 2026));
        expect(got.open.densityRefreshNote).toMatch(/^The State’s figure for this district: 176\.7 people per square mile, for FY2026\./);
        expect(got.page.density).toBe('176.7');
        expect(got.open.typed.has('density')).toBe(false);
        expect(got.open.blank).not.toContain('density');
        expect(got.state?.fully).toBe(true);
        expect(got.count).toBe(2417.47);
      });

      it('an Essex Westford link with no density opens with 311.4 and the State’s count 5441.46', () => {
        const got = opened(oldLink('ud/essex-westford-educational-community-unified-union-sd-51', undefined));
        expect(got.open.densityRefresh).toBe('311.4');
        expect(got.open.densityRefreshNote).toBe(districtDensityText('ud/essex-westford-educational-community-unified-union-sd-51', data.combiner, 2026));
        expect(got.open.blank).not.toContain('density');
        expect(got.open.typed.has('density')).toBe(false);
        expect(got.state?.fully).toBe(true);
        expect(got.count).toBe(5441.46);
      });

      it('a Milton link with a typed 207.9 (no estimate mark) keeps it, counted as typed', () => {
        const got = opened(oldLink('town/milton', '207.9'));
        expect(got.open.densityRefresh).toBeNull();
        expect(got.open.densityRefreshNote).toBeNull();
        expect(got.page.density).toBe('207.9');
        expect(got.open.typed.has('density')).toBe(true);
        expect(got.state?.computed).toEqual(new Set(['sparsity', 'small_school']));
        // A lower-limit mark is not an estimate mark.
        expect(sharedDistrictOpen(oldLink('town/milton', '207.9'), new Set(['town/milton']), PLAIN, data, new Set(['econ']))?.densityRefresh).toBeNull();
      });

      it('an Alburgh link with density 72.4 marked as an estimate opens with the State’s count 553.17, not 527.43', () => {
        const got = opened(oldLink('town/alburgh', '72.4'), EST);
        expect(got.page.density).toBe('45.7');
        expect(got.state?.fully).toBe(true);
        expect(got.count).toBe(553.17);
        // Without the mark (a typed 72.4), it counts as typed and the page works sparsity out at 0.07.
        const typed = { ...oldLink('town/alburgh', '72.4') };
        const open = sharedDistrictOpen(typed, new Set(['town/alburgh']), PLAIN, data)!;
        expect(open.densityRefresh).toBeNull();
        const page: Record<string, string> = { ...typed, ...Object.fromEntries(open.blank.map((id) => [id, ''])) };
        const computed = computeModel((id) => page[id] ?? '', {
          mode: PLAIN,
          parameters: parametersFor(PLAIN, data.sets),
          foundation: { set: null, series: null },
          estimates: new Map(),
          stateLoad: open.stateLoad,
        });
        expect(Math.round((computed?.membership.total.value ?? 0) * 100) / 100).toBe(527.43);
      });

      it('a Milton link with density 50 keeps 50 and counts it as typed, marked or not', () => {
        expect(opened(oldLink('town/milton', '50'), EST).open.densityRefresh).toBeNull();
        const got = opened(oldLink('town/milton', '50'));
        expect(got.open.densityRefresh).toBeNull();
        expect(got.page.density).toBe('50');
        expect(got.open.typed.has('density')).toBe(true);
        expect(got.state?.computed).toEqual(new Set(['sparsity', 'small_school']));
      });

      it('a new link with the State’s figure opens as it did; one the sharer blanked stays blank', () => {
        const fresh = opened(oldLink('town/milton', '176.7'), EST);
        expect(fresh.open.densityRefresh).toBeNull();
        expect(fresh.open.typed.has('density')).toBe(false);
        const blanked = opened(oldLink('town/milton', undefined));
        expect(blanked.open.densityRefresh).toBeNull();
        expect(blanked.open.blank).toContain('density');
        expect(blanked.open.typed.has('density')).toBe(true);
      });
    });
  });
});

describe('stateLoadFromTable (no data)', () => {
  const ROW = { parts: MILTON_PARTS, loaded: { plain: { econ: '622.31', 'econ-prior': '' }, adjusted: { econ: '622.31', 'econ-prior': '548.25' } } };
  const TABLE: StateDistrictTable = { 'town/milton': ROW, 'su/milton': ROW };

  it('FY2026 plain and adjusted take that option’s loaded boxes', () => {
    expect(stateLoadFromTable(TABLE, 'town/milton', PLAIN)).toEqual({ parts: MILTON_PARTS, loaded: new Map([['econ', '622.31'], ['econ-prior', '']]) });
    expect(stateLoadFromTable(TABLE, 'town/milton', ADJUSTED)?.loaded.get('econ-prior')).toBe('548.25');
  });

  it('null for another year, the example, no table or district, an su/ slug, an unknown slug and Object names', () => {
    expect(stateLoadFromTable(TABLE, 'town/milton', FY2027)).toBeNull();
    expect(stateLoadFromTable(TABLE, 'town/milton', { kind: 'live', year: 2025, adjusted: false })).toBeNull();
    expect(stateLoadFromTable(TABLE, 'town/milton', EXAMPLE)).toBeNull();
    expect(stateLoadFromTable(undefined, 'town/milton', PLAIN)).toBeNull();
    expect(stateLoadFromTable(TABLE, null, PLAIN)).toBeNull();
    expect(stateLoadFromTable(TABLE, undefined, PLAIN)).toBeNull();
    expect(stateLoadFromTable(TABLE, '', PLAIN)).toBeNull();
    expect(stateLoadFromTable(TABLE, 'su/milton', PLAIN)).toBeNull();
    expect(stateLoadFromTable(TABLE, 'town/nowhere', PLAIN)).toBeNull();
    expect(stateLoadFromTable(TABLE, ' town/milton ', PLAIN)).toBeNull();
    for (const name of ['__proto__', 'constructor', 'toString', 'hasOwnProperty', 'valueOf']) {
      expect(stateLoadFromTable(TABLE, name, PLAIN), name).toBeNull();
    }
  });
});

describe('aoeWeightedAdmOf (no data)', () => {
  const plan = (spending: { value: number; pupils: number; pupil_measure: string } | undefined) =>
    ({ kind: 'fill', mode: '2026', earlier: undefined, later: undefined, spending, spendingHistory: undefined }) as const;

  it("AOE's weighted count for the load's year when the spending row counts long-term weighted pupils", () => {
    expect(aoeWeightedAdmOf(plan({ value: 1, pupils: 2417.47, pupil_measure: 'long_term_weighted_adm' }))).toEqual({ year: 2026, published: 2417.47 });
  });
  it('no figure for another pupil measure or no spending row', () => {
    expect(aoeWeightedAdmOf(plan({ value: 1, pupils: 900, pupil_measure: 'equalized_pupils' }))).toEqual({ year: 2026, published: null });
    expect(aoeWeightedAdmOf(plan(undefined))).toEqual({ year: 2026, published: null });
    expect(aoeWeightedAdmOf(plan(undefined), null)).toEqual({ year: 2026, published: null });
  });
  // Final review M1: Ferdinand and Somerset have no spending row, but the page used their weighting-file parts.
  it("with no spending figure, the weighting file's LTWADM of the parts the load used, for the same year", () => {
    const ferdinand: StateParts = { ...MILTON_PARTS, entity: 'town/ferdinand', weights: { ...MILTON_PARTS.weights, ltwadm: 1.54 } };
    expect(aoeWeightedAdmOf(plan(undefined), ferdinand)).toEqual({ year: 2026, published: 1.54 });
    expect(aoeWeightedAdmOf(plan({ value: 1, pupils: 900, pupil_measure: 'equalized_pupils' }), ferdinand)).toEqual({ year: 2026, published: 1.54 });
    // The spending file's figure still wins where it has one (it matches the weighting file to 0.005 for the other 120).
    expect(aoeWeightedAdmOf(plan({ value: 1, pupils: 2417.47, pupil_measure: 'long_term_weighted_adm' }), ferdinand)).toEqual({ year: 2026, published: 2417.47 });
    // Parts of another year never stand in.
    const fy2027 = { kind: 'fill', mode: '2027', earlier: undefined, later: undefined, spending: undefined, spendingHistory: undefined } as const;
    expect(aoeWeightedAdmOf(fy2027, ferdinand)).toEqual({ year: 2027, published: null });
  });
});

describe.skipIf(!HAVE_DATA)('Ferdinand and Somerset: the comparison line after an edit names AOE’s figure (final review M1)', () => {
  let data: DistrictLoadData;
  beforeAll(() => {
    const read = <T>(name: string): T => JSON.parse(readFileSync(join(GENERATED, name), 'utf8')) as T;
    data = {
      combiner: read<CombinerData>('combiner.json'),
      resolved: read<ResolvedAdmData>('resolved-adm.json'),
      aoeCounts: read<AoeCountsData>('aoe-counts.json'),
      sets: liveSets(read<RawParameterSet[]>('parameters.json')),
    };
  });
  const planOf = (entity: string) => {
    const p = planAdmPrefill(entity, '2026', data.resolved.entities?.[entity], data.sets.map((s) => s.fiscal_year), data.resolved.spending?.[entity]);
    if (p.kind !== 'fill') throw new Error(`${entity}: no load`);
    return p;
  };

  for (const [entity, ltwadm] of [['town/ferdinand', 1.54], ['town/somerset', 1.15]] as const) {
    it(`${entity}: AOE's figure is the weighting file's ${ltwadm}, on a load and on a shared link`, () => {
      const load = stateLoadFor(entity, PLAIN, data, new Set())!;
      expect(planOf(entity).spending).toBeUndefined();
      expect(aoeWeightedAdmOf(planOf(entity))).toEqual({ year: 2026, published: null });
      expect(aoeWeightedAdmOf(planOf(entity), load.parts)).toEqual({ year: 2026, published: ltwadm });
      const link = { 'parameter-mode': '2026', 'load-entity': entity };
      expect(sharedDistrictOpen(link, new Set([entity]), PLAIN, data)?.aoeWeightedAdm).toEqual({ year: 2026, published: ltwadm });
    });

    it(`${entity}: after an edit the page compares with ${ltwadm}, and never says AOE has not published one`, () => {
      const values = districtLoadValues(entity, PLAIN, data)!;
      const load = stateLoadFor(entity, PLAIN, data, new Set())!;
      const boxes: Record<string, string> = { ...values, 'state-placed': '0', econ: '1' };
      const computed = computeModel((id) => boxes[id] ?? '', {
        mode: PLAIN,
        parameters: parametersFor(PLAIN, data.sets),
        foundation: { set: null, series: null },
        estimates: new Map(),
        stateLoad: load,
      })!;
      expect(computed.state?.edited).toEqual(new Set(['econ']));
      expect(showAdmComparison(computed.state, false)).toBe(true);
      const line = weightedAdmComparison(computed.membership.total.value, aoeWeightedAdmOf(planOf(entity), load.parts).published).text;
      expect(line.startsWith(`AOE publishes ${ltwadm}. This page counts `)).toBe(true);
      expect(line).not.toContain('has not published');
    });
  }
});

describe('DISTRICT_INPUT_IDS', () => {
  it('is the district-input boxes a load fills and model-tool.ts imports', () => {
    expect(DISTRICT_INPUT_IDS).toEqual(['econ', 'el', 'econ-prior', 'el-prior', 'density', 'cla']);
  });
});

describe('stateLoadInEffect', () => {
  const load: StateLoad = { parts: MILTON_PARTS, loaded: new Map() };
  const FY2026_SET = { fiscal_year: 2026 };

  it('applies in FY2026, plain or adjusted, on the FY2026 file', () => {
    expect(stateLoadInEffect(load, PLAIN, FY2026_SET)).toBe(load);
    expect(stateLoadInEffect(load, ADJUSTED, FY2026_SET)).toBe(load);
  });
  it('is ignored in another year, in the example, on another file, and when there is none', () => {
    expect(stateLoadInEffect(load, FY2027, { fiscal_year: 2027 })).toBeNull();
    expect(stateLoadInEffect(load, FY2027, FY2026_SET)).toBeNull();
    expect(stateLoadInEffect(load, PLAIN, { fiscal_year: 2027 })).toBeNull();
    expect(stateLoadInEffect(load, EXAMPLE, FY2026_SET)).toBeNull();
    expect(stateLoadInEffect(null, PLAIN, FY2026_SET)).toBeNull();
    expect(stateLoadInEffect(undefined, PLAIN, FY2026_SET)).toBeNull();
  });
});

// --- Task 8: the Result step's lines, the band boxes and the old comparison lines ---------------

/** A run's `state` with these parts worked out by the page (and, optionally, these boxes edited). */
function stateOf(computed: readonly StatePart[], edited: readonly string[] = []): NonNullable<ModelComputed['state']> {
  return { computed: new Set(computed), fully: computed.length === 0, edited: new Set(edited) };
}

const ALL_PARTS: readonly StatePart[] = ['counts', 'poverty', 'english', 'sparsity', 'small_school'];

describe('PART_WORDS', () => {
  it('names each part in plain words', () => {
    expect(PART_WORDS).toEqual({
      counts: 'the student counts',
      poverty: 'the extra for low-income homes',
      english: 'the extra for English learners',
      sparsity: 'the extra for sparse areas',
      small_school: 'the extra for small schools',
    });
  });
});

describe('stateFiguresLine', () => {
  it('plain, nothing worked out: the State’s own count, and no claim about the rate', () => {
    expect(stateFiguresLine(stateOf([]), false)).toBe('This uses the State’s own weighted pupil count for FY2026.');
    expect(STATE_COUNT_LINE).toBe('This uses the State’s own weighted pupil count for FY2026.');
  });

  it('plain, nothing worked out but spending, CLA and other non-count boxes edited: still only the count sentence', () => {
    // Those boxes switch no part, so `computed` stays empty; the rate may differ, and the line does not say otherwise.
    const line = stateFiguresLine(stateOf([], ['spending', 'cla', 'statewide-avg', 'act84-decrease']), false);
    expect(line).toBe(STATE_COUNT_LINE);
    expect(line).not.toMatch(/rate|match/i);
  });

  it('no line on any path claims the rate matches', () => {
    const plain = [[], ['counts'], ['poverty', 'english'], ['counts', 'sparsity', 'small_school']] as const;
    const adjusted = [['poverty', 'english'], ['poverty', 'english', 'counts'], ['poverty', 'english', 'sparsity', 'small_school']] as const;
    const lines = [
      ...plain.map((p) => stateFiguresLine(stateOf(p), false)),
      ...adjusted.map((p) => stateFiguresLine(stateOf(p), true)),
    ];
    for (const line of lines) {
      expect(line).not.toBeNull();
      expect(line).not.toMatch(/rate|match/i);
    }
  });

  it('plain, counts and sparsity worked out: names the two, "Those parts"', () => {
    expect(stateFiguresLine(stateOf(['counts', 'sparsity']), false)).toBe(
      'This uses the State’s own figures, except for the student counts and the extra for sparse areas. Those parts now use your numbers.',
    );
  });

  it('plain, one part: "That part now uses your numbers"', () => {
    expect(stateFiguresLine(stateOf(['poverty']), false)).toBe(
      'This uses the State’s own figures, except for the extra for low-income homes. That part now uses your numbers.',
    );
  });

  it('plain, three parts: "a, b and c"', () => {
    expect(stateFiguresLine(stateOf(['english', 'sparsity', 'small_school']), false)).toBe(
      'This uses the State’s own figures, except for the extra for English learners, the extra for sparse areas and the extra for small schools. Those parts now use your numbers.',
    );
  });

  it('lists the parts in a fixed order, whatever order they were switched in', () => {
    expect(stateFiguresLine(stateOf(['small_school', 'counts']), false)).toBe(
      'This uses the State’s own figures, except for the student counts and the extra for small schools. Those parts now use your numbers.',
    );
  });

  it('is built from the switched parts, never from the box names', () => {
    // A band box and econ typed, but only the counts switched (say econ was typed back): only the counts are named.
    const line = stateFiguresLine(stateOf(['counts'], ['k5-2', 'econ']), false);
    expect(line).toBe('This uses the State’s own figures, except for the student counts. That part now uses your numbers.');
    expect(line).not.toMatch(/low-income|k5|econ/);
  });

  // Review I1: one box can switch two parts, so the line never says the reader changed a part.
  it('never says the reader changed a part', () => {
    const lines = [['poverty'], ['counts', 'sparsity'], ['english', 'sparsity', 'small_school']].map((p) =>
      stateFiguresLine(stateOf(p as StatePart[]), false),
    );
    for (const line of lines) {
      expect(line).not.toBeNull();
      expect(line).not.toMatch(/you changed|changed/);
    }
  });

  it('Milton, one band box (k5-2) typed: names the counts and sparsity, and does not say the reader changed them', () => {
    const choice = membershipParts(MILTON_PARTS, new Set(['k5-2']), false);
    expect(stateFiguresLine(stateOf([...choice.computed], ['k5-2']), false)).toBe(
      'This uses the State’s own figures, except for the student counts and the extra for sparse areas. Those parts now use your numbers.',
    );
  });

  it('Milton, density typed: names sparsity and small schools (Milton’s is 0), and does not say the reader changed them', () => {
    expect(MILTON_PARTS.weights.small_school).toBe(0);
    const choice = membershipParts(MILTON_PARTS, new Set(['density']), false);
    expect(stateFiguresLine(stateOf([...choice.computed], ['density']), false)).toBe(
      'This uses the State’s own figures, except for the extra for sparse areas and the extra for small schools. Those parts now use your numbers.',
    );
  });

  it('plain, every part worked out: no line', () => {
    expect(stateFiguresLine(stateOf(ALL_PARTS), false)).toBeNull();
  });

  it('adjusted, poverty and English learners (always the page’s there): says they are two-year averages from the boxes', () => {
    expect(stateFiguresLine(stateOf(['poverty', 'english']), true)).toBe(
      'This uses the State’s own figures, except the counts of students in low-income homes and English learners. Those are averaged over two years from your boxes.',
    );
  });

  it('adjusted, small school too: adds one sentence for it', () => {
    expect(stateFiguresLine(stateOf(['poverty', 'english', 'small_school']), true)).toBe(
      'This uses the State’s own figures, except the counts of students in low-income homes and English learners. Those are averaged over two years from your boxes. It also uses your numbers for the extra for small schools.',
    );
  });

  it('adjusted, two and three more parts: "a and b", "a, b and c"', () => {
    const base =
      'This uses the State’s own figures, except the counts of students in low-income homes and English learners. Those are averaged over two years from your boxes.';
    expect(stateFiguresLine(stateOf(['poverty', 'english', 'sparsity', 'counts']), true)).toBe(
      `${base} It also uses your numbers for the student counts and the extra for sparse areas.`,
    );
    expect(stateFiguresLine(stateOf(['poverty', 'english', 'small_school', 'sparsity', 'counts']), true)).toBeNull();
    expect(stateFiguresLine(stateOf(['poverty', 'english', 'small_school', 'sparsity']), true)).toBe(
      `${base} It also uses your numbers for the extra for sparse areas and the extra for small schools.`,
    );
  });

  it('no State figures in use: no line, plain or adjusted', () => {
    expect(stateFiguresLine(null, false)).toBeNull();
    expect(stateFiguresLine(null, true)).toBeNull();
  });

  it('never says "savings", never calls a match the law', () => {
    const lines = [
      stateFiguresLine(stateOf([]), false),
      stateFiguresLine(stateOf(['counts', 'poverty', 'english']), false),
      stateFiguresLine(stateOf(['poverty', 'english', 'counts']), true),
    ];
    for (const line of lines) {
      expect(line).not.toBeNull();
      expect(line).not.toMatch(/saving|law|legal|official/i);
    }
  });
});

describe('showAdmComparison: when "AOE publishes X. This page counts Y." shows', () => {
  it('plain, every part the State’s: hidden (the State’s-figures line says it)', () => {
    expect(showAdmComparison(stateOf([]), false)).toBe(false);
  });
  it('plain, econ edited (poverty worked out): shown', () => {
    expect(showAdmComparison(stateOf(['poverty'], ['econ']), false)).toBe(true);
  });
  it('adjusted keeps its own line, even with every other part the State’s', () => {
    expect(showAdmComparison(stateOf([]), true)).toBe(true);
    expect(showAdmComparison(stateOf(['poverty', 'english']), true)).toBe(true);
  });
  it('no State figures in use: shown, as before', () => {
    expect(showAdmComparison(null, false)).toBe(true);
    expect(showAdmComparison(null, true)).toBe(true);
  });
});

describe('adjustedAdmLine: the adjusted mode’s old comparison line', () => {
  it('names the State’s figure, with a curly apostrophe like the new lines', () => {
    expect(adjustedAdmLine(2417.47)).toBe('The State’s figure was 2,417.47, worked out with one year of counts.');
    expect(adjustedAdmLine(2417.47)).not.toContain("'");
  });
  it('says the State’s own figure would not match when it has none', () => {
    expect(adjustedAdmLine(null)).toBe('The State used one year of counts, so its own figure would not match this one.');
  });
});

describe('showLtwadmNote and LTWADM_NOTE', () => {
  it('is the note’s text, link words and path', () => {
    expect(LTWADM_NOTE).toEqual({
      text: 'The State’s FY2026 count used only one year of numbers for students in low-income homes and English learners.',
      link: 'Read why',
      path: '/ltwadm-error/',
    });
  });
  it('shows in plain mode while any part is the State’s', () => {
    expect(showLtwadmNote(stateOf([]), false)).toBe(true);
    expect(showLtwadmNote(stateOf(['counts', 'poverty', 'english', 'sparsity']), false)).toBe(true);
  });
  it('not once every part is the page’s, not in adjusted mode, not without State figures', () => {
    expect(showLtwadmNote(stateOf(ALL_PARTS), false)).toBe(false);
    expect(showLtwadmNote(stateOf(['poverty', 'english']), true)).toBe(false);
    expect(showLtwadmNote(null, false)).toBe(false);
  });
});

describe('aoeFigureApplies: AOE’s weighted count belongs to the year it was loaded for', () => {
  it('applies in the loaded year, plain or adjusted', () => {
    expect(aoeFigureApplies(2026, PLAIN)).toBe(true);
    expect(aoeFigureApplies(2026, ADJUSTED)).toBe(true);
    expect(aoeFigureApplies(2025, { kind: 'live', year: 2025, adjusted: false })).toBe(true);
  });
  it('not after a move to another year or to the example, and not with nothing loaded', () => {
    expect(aoeFigureApplies(2026, FY2027)).toBe(false);
    expect(aoeFigureApplies(2026, { kind: 'live', year: 2025, adjusted: false })).toBe(false);
    expect(aoeFigureApplies(2026, EXAMPLE)).toBe(false);
    expect(aoeFigureApplies(null, PLAIN)).toBe(false);
  });
});

describe('bandBoxApplies: the 8 band boxes do not apply while AOE’s counts are in use', () => {
  it('no band box applies while the State’s counts are used', () => {
    for (const id of BAND_BOXES) expect(bandBoxApplies(id, true), id).toBe(false);
  });
  it('every band box applies otherwise', () => {
    for (const id of BAND_BOXES) expect(bandBoxApplies(id, false), id).toBe(true);
  });
  it('other boxes are not its business', () => {
    for (const id of ['state-placed', 'econ', 'density', 'spending']) {
      expect(bandBoxApplies(id, true), id).toBe(true);
      expect(bandBoxApplies(id, false), id).toBe(true);
    }
  });
});

describe('blockedBandsNote: no blocked-bands note while AOE’s counts are in use', () => {
  const text = 'The State hides small counts to protect students, so these grade counts are blank: K–5.';
  it('hides the note while the State’s counts are used', () => {
    expect(blockedBandsNote(text, true)).toBeNull();
  });
  it('keeps it otherwise', () => {
    expect(blockedBandsNote(text, false)).toBe(text);
    expect(blockedBandsNote(null, false)).toBeNull();
  });
});

// Task 9 fix round 1, I3: one check for "some part is still the State's", shared by the Result
// step's line and the report's source line.
describe('someStatePart', () => {
  it('false with no State figures, and once all 5 parts are the page’s', () => {
    expect(someStatePart(null)).toBe(false);
    expect(someStatePart(stateOf(ALL_PARTS, ['k5-1', 'econ', 'el', 'density']))).toBe(false);
  });
  it('true while at least one part is the State’s: none, one, or four worked out', () => {
    expect(someStatePart(stateOf([]))).toBe(true);
    expect(someStatePart(stateOf(['poverty'], ['econ']))).toBe(true);
    for (const kept of ALL_PARTS) {
      expect(someStatePart(stateOf(ALL_PARTS.filter((p) => p !== kept))), kept).toBe(true);
    }
  });
  it('the Result step’s line shows exactly when it is true, in both FY2026 options', () => {
    const states = [null, stateOf([]), stateOf(['counts', 'sparsity']), stateOf(ALL_PARTS.slice(0, 4)), stateOf(ALL_PARTS)];
    for (const state of states) {
      for (const adjusted of [false, true]) {
        expect(stateFiguresLine(state, adjusted) !== null, `${JSON.stringify(state && [...state.computed])} ${adjusted}`).toBe(someStatePart(state));
      }
    }
  });
});

// Final review I1: the parts that are still AOE's, in the Result line's words and order.
describe('stateSourceParts', () => {
  it('names the parts not worked out, in the line’s order, with the line’s own words', () => {
    expect(stateSourceParts(stateOf(['poverty']))).toBe(
      'the student counts, the extra for English learners, the extra for sparse areas and the extra for small schools',
    );
    expect(stateSourceParts(stateOf(['small_school', 'poverty', 'english']))).toBe('the student counts and the extra for sparse areas');
    expect(stateSourceParts(stateOf(ALL_PARTS.filter((p) => p !== 'english')))).toBe(PART_WORDS.english);
  });
  it('null with no State figures or none of them left; every part when none was worked out', () => {
    expect(stateSourceParts(null)).toBeNull();
    expect(stateSourceParts(stateOf(ALL_PARTS))).toBeNull();
    expect(stateSourceParts(stateOf([]))).toBe(
      'the student counts, the extra for low-income homes, the extra for English learners, the extra for sparse areas and the extra for small schools',
    );
  });
  it('is null exactly when someStatePart is false', () => {
    for (const s of [null, stateOf([]), stateOf(['counts']), stateOf(ALL_PARTS.slice(0, 4)), stateOf(ALL_PARTS)]) {
      expect(stateSourceParts(s) !== null).toBe(someStatePart(s));
    }
  });
});

// Task 9 fix round 1, I1 (controller ruling, option b): a share or report link carries the
// district only while the State's parts are in use on the page.
describe('linkScenario', () => {
  const LOAD: StateLoad = { parts: MILTON_PARTS, loaded: new Map([['econ', '622.31']]) };
  const page = { 'parameter-mode': '2026', 'load-entity': 'town/milton', econ: '622.31', spending: '33266933' };
  const noDistrict = { 'parameter-mode': '2026', econ: '622.31', spending: '33266933' };

  it('keeps the district while a State load is in effect (FY2026, plain or adjusted)', () => {
    expect(linkScenario(page, LOAD, PLAIN)).toEqual(page);
    expect(linkScenario({ ...page, 'parameter-mode': '2026-adjusted' }, LOAD, ADJUSTED)).toEqual({ ...page, 'parameter-mode': '2026-adjusted' });
  });
  it('drops it with no State load (a year trip cleared it, or no load), and in any other year or the example', () => {
    expect(linkScenario(page, null, PLAIN)).toEqual(noDistrict);
    expect(linkScenario(page, LOAD, FY2027)).toEqual(noDistrict);
    expect(linkScenario(page, LOAD, { kind: 'live', year: 2025, adjusted: false })).toEqual(noDistrict);
    expect(linkScenario(page, LOAD, EXAMPLE)).toEqual(noDistrict);
  });
  it('never adds a district, and leaves the boxes and the scenario it was given alone', () => {
    expect(linkScenario(noDistrict, LOAD, PLAIN)).toEqual(noDistrict);
    expect(linkScenario(noDistrict, null, PLAIN)).toEqual(noDistrict);
    linkScenario(page, null, PLAIN);
    expect(page['load-entity']).toBe('town/milton');
  });
  it('agrees with stateLoadInEffect, the rule computeModel uses', () => {
    for (const mode of [PLAIN, ADJUSTED, FY2027, EXAMPLE]) {
      for (const load of [LOAD, null]) {
        const inEffect = stateLoadInEffect(load, mode, { fiscal_year: mode.kind === 'live' ? mode.year : 0 }) !== null;
        expect('load-entity' in linkScenario(page, load, mode), `${JSON.stringify(mode)} ${load !== null}`).toBe(inEffect);
      }
    }
  });
});

// Review M1: what a shared link counts as its fields (shared_link_opened.field_count).
describe('sharedLinkFields', () => {
  const linked = { 'parameter-mode': '2026', 'load-entity': 'town/milton', econ: '1' };
  it('counts the district only when the link adopted it', () => {
    expect(sharedLinkFields(linked, true)).toEqual(linked);
    expect(sharedLinkFields(linked, false)).toEqual({ 'parameter-mode': '2026', econ: '1' });
    expect(sharedLinkFields({ 'load-entity': 'su/milton' }, false)).toEqual({});
  });
});

// Task 9 fix round 1, I2: what an adopted link counts as typed, and the town picker.
describe.skipIf(!HAVE_DATA)('sharedDistrictOpen: the load plan, the typed boxes and the town picker', () => {
  let data: DistrictLoadData;
  let OPTIONS: Set<string>;
  beforeAll(() => {
    const read = <T>(name: string): T => JSON.parse(readFileSync(join(GENERATED, name), 'utf8')) as T;
    data = {
      combiner: read<CombinerData>('combiner.json'),
      resolved: read<ResolvedAdmData>('resolved-adm.json'),
      aoeCounts: read<AoeCountsData>('aoe-counts.json'),
      sets: liveSets(read<RawParameterSet[]>('parameters.json')),
    };
    OPTIONS = new Set(Object.keys(data.combiner.districts));
  });
  /** A share link of a fresh load of `entity` in `mode` (blank boxes left out), with `over`. */
  const linkOf = (entity: string, mode: Mode, over: Record<string, string> = {}): Record<string, string> => {
    const fresh = Object.entries(districtLoadValues(entity, mode, data) ?? {}).filter(([, v]) => v !== '');
    const value = mode.kind === 'live' ? `${mode.year}${mode.adjusted ? '-adjusted' : ''}` : 'example';
    const link: Record<string, string> = { 'parameter-mode': value, 'load-entity': entity, ...Object.fromEntries(fresh), ...over };
    for (const [id, v] of Object.entries(over)) if (v === '') delete link[id];
    return link;
  };

  it('returns the load plan the picker would give for FY2026', () => {
    const open = sharedDistrictOpen(linkOf('town/milton', PLAIN), OPTIONS, PLAIN, data)!;
    expect(open.plan.kind).toBe('fill');
    expect(open.plan.mode).toBe('2026');
    expect(open.plan.spending?.pupils).toBe(2417.47);
  });

  it('Milton as loaded: nothing typed; econ 700: econ; k5-1 600 and spending cleared: those two', () => {
    expect(sharedDistrictOpen(linkOf('town/milton', PLAIN), OPTIONS, PLAIN, data)!.typed).toEqual(new Set());
    expect(sharedDistrictOpen(linkOf('town/milton', PLAIN, { econ: '700' }), OPTIONS, PLAIN, data)!.typed).toEqual(new Set(['econ']));
    expect(sharedDistrictOpen(linkOf('town/milton', PLAIN, { econ: '622.310' }), OPTIONS, PLAIN, data)!.typed).toEqual(new Set());
    expect(sharedDistrictOpen(linkOf('town/milton', PLAIN, { 'k5-1': '600', spending: '' }), OPTIONS, PLAIN, data)!.typed).toEqual(
      new Set(['k5-1', 'spending']),
    );
  });

  it('typed uses the edited rule over every box a load fills: the same answer as editedBoxes on the count’s boxes', () => {
    const link = linkOf('town/milton', PLAIN, { econ: '700', density: '40', 'g68-2': '1' });
    const open = sharedDistrictOpen(link, OPTIONS, PLAIN, data)!;
    const edited = editedBoxes(reader(Object.fromEntries(LOAD_TYPED_BOXES.map((id) => [id, link[id] ?? '']))), open.stateLoad.loaded);
    expect(new Set([...open.typed].filter((id) => STATE_PART_BOXES.includes(id)))).toEqual(edited);
    expect(LOAD_TYPED_BOXES).toEqual([...BAND_BOXES, 'spending', 'act84-decrease', 'fy2025-spending', ...DISTRICT_INPUT_IDS]);
  });

  it('the adjusted option compares with the adjusted load (last year’s counts filled)', () => {
    expect(sharedDistrictOpen(linkOf('town/milton', ADJUSTED), OPTIONS, ADJUSTED, data)!.typed).toEqual(new Set());
    expect(sharedDistrictOpen(linkOf('town/milton', ADJUSTED, { 'econ-prior': '' }), OPTIONS, ADJUSTED, data)!.typed).toEqual(new Set(['econ-prior']));
  });

  it('a one-town district has no town picker', () => {
    expect(sharedDistrictOpen(linkOf('town/milton', PLAIN), OPTIONS, PLAIN, data)!.claTown).toBeNull();
  });

  it('a choose-your-town district: the town list a load shows; the link’s CLA picks its town and is not typed', () => {
    const entity = 'ud/addison-central-55';
    const options = claSelectOptions(planDistrictInputs(entity, data.combiner).cla);
    expect(options.length).toBe(8);
    const none = sharedDistrictOpen(linkOf(entity, PLAIN), OPTIONS, PLAIN, data)!;
    expect(none.claTown).toEqual({ options, value: '' });
    expect(none.typed.has('cla')).toBe(false);
    const cornwall = sharedDistrictOpen(linkOf(entity, PLAIN, { cla: '1.0953' }), OPTIONS, PLAIN, data)!;
    expect(cornwall.claTown).toEqual({ options, value: '1.0953' });
    expect(cornwall.typed.has('cla')).toBe(false);
    const typed = sharedDistrictOpen(linkOf(entity, PLAIN, { cla: '0.5' }), OPTIONS, PLAIN, data)!;
    expect(typed.claTown).toEqual({ options, value: '' });
    expect(typed.typed.has('cla')).toBe(true);
  });
});
