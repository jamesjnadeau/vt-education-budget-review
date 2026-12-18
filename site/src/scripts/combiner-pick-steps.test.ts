/**
 * The words and small decisions of the combiner's steps 1 to 3 that the island draws
 * (combiner-tool.ts): the Next gate, Add / Take out on the picks, the first-50 cap on a
 * search list, the counts beside each row, the tray's live note and the Check step's lines.
 * The island only puts these into the page; every decision is pinned here.
 */

import { describe, expect, it } from 'vitest';

import {
  LIST_LIMIT,
  MEANING_TEXT,
  canLeaveDistricts,
  cantRunText,
  checkSummary,
  clampOpeningStep,
  countsLeftOut,
  districtNotes,
  firstRows,
  groupSizeText,
  leftOutHeading,
  matchText,
  meterLabel,
  moreText,
  nextNote,
  pooledText,
  readyCountText,
  startReset,
  studentsNote,
  studentsText,
  suCantRunText,
  suRows,
  togglePick,
  trayLeftOutText,
  trayNote,
} from './combiner-groups.ts';
import { blockedReason, type CombinerData, type CombinerDistrict } from './combiner-view.ts';

const BANDS = ['prekindergarten', 'kindergarten_through_5', 'grades_6_through_8', 'grades_9_through_12'] as const;

/** A ready district whose four FY2026 bands sum to `count`. */
function ready(slug: string, label: string, su: string | null, towns: string[], count: number): CombinerDistrict {
  return {
    entity: slug,
    label,
    su,
    towns,
    adm_years: [{ year: 2026, bands: Object.fromEntries(BANDS.map((b) => [b, { value: count / 4, source: 'aoe' }])) }],
    spending: 1_000_000,
    state_placed_fte: null,
    poverty_185_fpl: null,
    english_learners: null,
    act84_decrease: 0,
    blockers: [],
  };
}

const DATA: CombinerData = {
  fiscal_year: 2026,
  districts: {
    'ud/a': ready('ud/a', 'Alpha Unified', 'su/one', ['town/ta'], 1200.4),
    'ud/b': ready('ud/b', 'Bravo Unified', 'su/one', ['town/tb', 'town/tc'], 100),
    'ud/c': ready('ud/c', 'Charlie Unified', 'su/two', ['town/td'], 400),
    // The State hides two of its counts.
    'ud/x': {
      ...ready('ud/x', 'Xray Unified', 'su/two', ['town/tx'], 100),
      blockers: [
        'Average daily membership for prekindergarten in 2026 is withheld by the state.',
        'Average daily membership for grades 6 through 8 in 2026 is withheld by the state.',
      ],
    },
    // No count at all.
    'ud/y': {
      ...ready('ud/y', 'Yankee Unified', null, ['town/ty'], 100),
      adm_years: null,
      blockers: ['No average daily membership (students counted) is available.'],
    },
    // Counts published, but no spending figure.
    'ud/z': { ...ready('ud/z', 'Zulu Unified', null, ['town/tz'], 100), spending: null, blockers: ['No published education spending.'] },
  },
  towns: {},
  sus: {
    'su/one': { label: 'Able Supervisory Union', districts: ['ud/a', 'ud/b'] },
    'su/two': { label: 'Baker Supervisory Union', districts: ['ud/c', 'ud/x'] },
    'su/three': { label: 'Cobb Supervisory Union', districts: ['ud/y', 'ud/z'] },
  },
  groupings: [],
};

describe('clampOpeningStep (a link never opens past step 2 without two districts that can be combined)', () => {
  it('keeps Start and step 2 as they are, whatever the picks', () => {
    expect(clampOpeningStep(0, [], DATA)).toBe(0);
    expect(clampOpeningStep(1, [], DATA)).toBe(1);
    expect(clampOpeningStep(0, ['ud/a', 'ud/b'], DATA)).toBe(0);
  });

  it('keeps a later step when two or more picks can be combined', () => {
    expect(clampOpeningStep(7, ['ud/a', 'ud/b'], DATA)).toBe(7);
    expect(clampOpeningStep(2, ['ud/a', 'ud/b', 'ud/x'], DATA)).toBe(2);
    expect(clampOpeningStep(8, ['ud/a', 'ud/c'], DATA)).toBe(8);
  });

  it('opens at step 2 instead when fewer than two picks can be combined', () => {
    expect(clampOpeningStep(7, ['ud/a'], DATA)).toBe(1);
    expect(clampOpeningStep(8, [], DATA)).toBe(1);
    expect(clampOpeningStep(2, ['ud/a', 'ud/x', 'ud/y'], DATA)).toBe(1);
    expect(clampOpeningStep(7, ['ud/a', 'ud/a'], DATA)).toBe(1);
  });
});

describe('nextNote (the line beside Next)', () => {
  it('asks for two districts after a Next that did not move, and says nothing otherwise', () => {
    expect(nextNote(true)).toBe('Pick at least two districts that can be combined.');
    expect(nextNote(false)).toBe('');
  });
});

describe('canLeaveDistricts (the Next gate on step 2)', () => {
  it('opens with two or more picks that can be combined, and only then', () => {
    expect(canLeaveDistricts([], DATA)).toBe(false);
    expect(canLeaveDistricts(['ud/a'], DATA)).toBe(false);
    expect(canLeaveDistricts(['ud/a', 'ud/b'], DATA)).toBe(true);
    expect(canLeaveDistricts(['ud/a', 'ud/b', 'ud/c'], DATA)).toBe(true);
  });

  it('does not count a pick that cannot be combined, or one the data does not know', () => {
    expect(canLeaveDistricts(['ud/a', 'ud/x', 'ud/y', 'ud/z'], DATA)).toBe(false);
    expect(canLeaveDistricts(['ud/a', 'ud/nowhere'], DATA)).toBe(false);
  });

  it('counts a repeated pick once', () => {
    expect(canLeaveDistricts(['ud/a', 'ud/a'], DATA)).toBe(false);
  });
});

describe('togglePick (Add / Take out)', () => {
  it('adds a district that can be combined at the end, and takes out one already picked', () => {
    expect(togglePick(['ud/a'], 'ud/c', DATA)).toEqual(['ud/a', 'ud/c']);
    expect(togglePick(['ud/a', 'ud/c', 'ud/b'], 'ud/c', DATA)).toEqual(['ud/a', 'ud/b']);
  });

  it('never adds a district that cannot be combined or that the data does not know', () => {
    expect(togglePick(['ud/a'], 'ud/x', DATA)).toEqual(['ud/a']);
    expect(togglePick(['ud/a'], 'ud/nowhere', DATA)).toEqual(['ud/a']);
  });

  it('takes out a picked district even when it cannot be combined (a group can carry one)', () => {
    expect(togglePick(['ud/a', 'ud/x'], 'ud/x', DATA)).toEqual(['ud/a']);
  });

  it('returns a new list and leaves the old one alone', () => {
    const before = ['ud/a'];
    const after = togglePick(before, 'ud/b', DATA);
    expect(after).not.toBe(before);
    expect(before).toEqual(['ud/a']);
  });
});

describe('firstRows and moreText (a long list on a phone)', () => {
  const rows = Array.from({ length: 131 }, (_, i) => i);

  it('shows the first 50 and counts the rest', () => {
    expect(LIST_LIMIT).toBe(50);
    const { shown, more } = firstRows(rows);
    expect(shown).toEqual(rows.slice(0, 50));
    expect(more).toBe(81);
  });

  it('shows every row when there are 50 or fewer', () => {
    expect(firstRows(rows.slice(0, 50))).toEqual({ shown: rows.slice(0, 50), more: 0 });
    expect(firstRows([])).toEqual({ shown: [], more: 0 });
  });

  it('takes another limit', () => {
    expect(firstRows(rows, 3)).toEqual({ shown: [0, 1, 2], more: 128 });
  });

  it('says how many more there are, and to keep typing; nothing when none are hidden', () => {
    expect(moreText(81)).toBe('81 more: keep typing to narrow the list.');
    expect(moreText(1)).toBe('1 more: keep typing to narrow the list.');
    expect(moreText(0)).toBeNull();
  });
});

describe('matchText (the line above a search list)', () => {
  it('counts the matches in words, singular and plural', () => {
    expect(matchText(53, 'district')).toBe('53 districts match.');
    expect(matchText(1, 'district')).toBe('1 district matches.');
    expect(matchText(0, 'district')).toBe('No districts match.');
    expect(matchText(2, 'supervisory union')).toBe('2 supervisory unions match.');
    expect(matchText(1, 'supervisory union')).toBe('1 supervisory union matches.');
    expect(matchText(0, 'supervisory union')).toBe('No supervisory unions match.');
  });
});

describe('readyCountText and meterLabel (a group or union row)', () => {
  it('says how many can run out of how many', () => {
    expect(readyCountText({ ready: 3, total: 8 })).toBe('3 of 8 can run');
    expect(readyCountText({ ready: 7, total: 7 })).toBe('7 of 7 can run');
  });

  it('gives the meter a spoken name with the same counts, so it never rests on colour', () => {
    expect(meterLabel({ ready: 3, total: 8 })).toBe('3 of 8 districts can be combined');
    expect(meterLabel({ ready: 1, total: 1 })).toBe('1 of 1 district can be combined');
  });
});

describe('suCantRunText (a supervisory union row)', () => {
  const rows = suRows(DATA, '');
  const row = (name: string) => rows.find((r) => r.name === name)!;

  it('says nothing for a union with one or more districts that can be combined (step 2 asks for a second)', () => {
    expect(suCantRunText(row('Able Supervisory Union'))).toBeNull();
    expect(suCantRunText(row('Baker Supervisory Union'))).toBeNull();
  });

  it('says a union with none that can be combined has none, without the group rule of two', () => {
    expect(suCantRunText(row('Cobb Supervisory Union'))).toBe('None of these districts can be combined yet.');
  });

  it('leaves the group sentence to groups', () => {
    const group = { number: 1, name: 'One', total: 1, ready: 1, canRun: false, names: 'Delta Unified', memberSlugs: ['ud/d'] };
    expect(cantRunText(group)).toBe('Needs two or more districts that can be combined. This group has one.');
  });
});

describe('startReset (a Start card)', () => {
  it('starts "I’ll pick them myself" with no picks and an empty district search', () => {
    expect(startReset('own')).toEqual({ picks: [], search: '' });
  });

  it('leaves the picks and the search alone for the study-group and union cards (their "Use" buttons set them)', () => {
    expect(startReset('group')).toBeNull();
    expect(startReset('su')).toBeNull();
    expect(startReset(undefined)).toBeNull();
  });
});

describe('districtNotes (the small print under a district)', () => {
  it('names the supervisory union and counts the towns', () => {
    expect(districtNotes({ suName: 'Able Supervisory Union', towns: 2, reason: null })).toEqual(['Able Supervisory Union, 2 towns']);
    expect(districtNotes({ suName: 'Not in a supervisory union', towns: 1, reason: null })).toEqual([
      'Not in a supervisory union, 1 town',
    ]);
  });

  it('adds why a district can’t be combined, in its own line', () => {
    expect(districtNotes({ suName: 'Baker Supervisory Union', towns: 1, reason: 'The State hides 2 of its student counts.' })).toEqual([
      'Baker Supervisory Union, 1 town',
      'Can’t be combined yet. The State hides 2 of its student counts.',
    ]);
  });
});

describe('trayNote (the live line under the tray)', () => {
  it('asks for two when the tray is empty or holds one', () => {
    expect(trayNote(checkSummary([], DATA))).toBe('None yet. Pick at least two districts that can be combined.');
    expect(trayNote(checkSummary(['ud/b'], DATA))).toBe(
      'Your group has 1 district and 2 towns. Pick at least two districts that can be combined.',
    );
  });

  it('counts the districts and towns once the group can run', () => {
    expect(trayNote(checkSummary(['ud/a', 'ud/b'], DATA))).toBe('Your group has 2 districts and 3 towns.');
  });

  it('counts only the picks that can be combined', () => {
    expect(trayNote(checkSummary(['ud/a', 'ud/x', 'ud/y'], DATA))).toBe(
      'Your group has 1 district and 1 town. Pick at least two districts that can be combined.',
    );
    expect(trayNote(checkSummary(['ud/x', 'ud/y'], DATA))).toBe('None yet. Pick at least two districts that can be combined.');
  });
});

describe('trayLeftOutText (picks the tray does not list)', () => {
  it('says how many picks cannot be combined and where to read why', () => {
    expect(trayLeftOutText(checkSummary(['ud/a', 'ud/x'], DATA))).toBe(
      '1 of your picks can’t be combined yet. The next step says why.',
    );
    expect(trayLeftOutText(checkSummary(['ud/a', 'ud/x', 'ud/y', 'ud/nowhere'], DATA))).toBe(
      '3 of your picks can’t be combined yet. The next step says why.',
    );
  });

  it('says nothing when every pick can be combined', () => {
    expect(trayLeftOutText(checkSummary(['ud/a', 'ud/b'], DATA))).toBeNull();
  });
});

describe('the Check step lines', () => {
  it('heads the step with the districts and towns that will be pooled', () => {
    expect(groupSizeText(checkSummary(['ud/a', 'ud/b', 'ud/x'], DATA))).toBe('2 districts, 3 towns');
    expect(groupSizeText(checkSummary(['ud/b'], DATA))).toBe('1 district, 2 towns');
    expect(groupSizeText(checkSummary(['ud/a'], DATA))).toBe('1 district, 1 town');
    expect(groupSizeText(checkSummary([], DATA))).toBe('0 districts, 0 towns');
  });

  it('gives a district its rounded student count, or says it has none on file', () => {
    expect(studentsText(1200.4)).toBe('1,200 students');
    expect(studentsText(1299.6)).toBe('1,300 students');
    expect(studentsText(1)).toBe('1 student');
    expect(studentsText(null)).toBe('no student count on file');
  });

  it('gives the pooled count of the districts that can be combined', () => {
    expect(pooledText(checkSummary(['ud/a', 'ud/b', 'ud/x'], DATA))).toBe('Pooled: 1,300 students');
    expect(pooledText(checkSummary(['ud/x'], DATA))).toBeNull();
  });

  it('says which year the counts are and glosses average daily membership', () => {
    expect(studentsNote(2026)).toBe(
      'Student counts are the State’s published average daily membership for FY2026 (the number of students who live in a district and are enrolled in school). The State counts them from the 11th to the 30th day of the school year, with a part-time student counted as part of one.',
    );
    expect(studentsNote(2027)).toContain('for FY2027 (');
  });

  it('heads the left-out list, singular and plural', () => {
    expect(leftOutHeading(1)).toBe('1 district is left out:');
    expect(leftOutHeading(5)).toBe('5 districts are left out:');
  });

  it('offers "What does that mean?" only when a district is left out for its student counts', () => {
    const leftOut = (slugs: string[]) => checkSummary(slugs, DATA).leftOut;
    expect(countsLeftOut(leftOut(['ud/x']))).toBe(true);
    expect(countsLeftOut(leftOut(['ud/y']))).toBe(true);
    expect(countsLeftOut(leftOut(['ud/a', 'ud/z', 'ud/y']))).toBe(true);
    // No spending figure, or not in the data: the fold's words (about counts) would be wrong.
    expect(countsLeftOut(leftOut(['ud/z']))).toBe(false);
    expect(countsLeftOut(leftOut(['ud/nowhere']))).toBe(false);
    expect(countsLeftOut([])).toBe(false);
  });

  it('follows the reasons blockedReason writes, so a reworded reason cannot hide the fold', () => {
    const x = DATA.districts['ud/x']!;
    const y = DATA.districts['ud/y']!;
    expect(countsLeftOut([{ slug: 'ud/x', name: 'Xray Unified', reason: blockedReason(x) }])).toBe(true);
    expect(countsLeftOut([{ slug: 'ud/y', name: 'Yankee Unified', reason: blockedReason(y) }])).toBe(true);
  });

  it('explains the left-out counts in the spec’s words', () => {
    expect(MEANING_TEXT).toBe(
      'The tool counts students by grade group. For these districts the State left some of the counts out. ' +
        'We do not guess them. When the State publishes them, these districts can join.',
    );
  });
});
