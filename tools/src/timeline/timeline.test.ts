import { describe, expect, it } from 'vitest';
import {
  effectiveDue,
  isPastDue,
  lastDay,
  markerIndex,
  nextUp,
  sortByDue,
  STATUS_LABEL,
  statusOf,
  vermontDate,
  type StatusInput,
  type StatusKey,
} from './timeline.ts';

function p(over: Partial<StatusInput> = {}): StatusInput {
  return {
    due: '2026-12-09',
    later_dues: [],
    outcome: 'none-found',
    done_on: null,
    checked_on: '2026-12-28',
    ...over,
  };
}

describe('vermontDate', () => {
  it('formats UTC timestamps into America/New_York calendar date', () => {
    expect(vermontDate(new Date('2027-01-01T04:59:00Z'))).toBe('2026-12-31');
    expect(vermontDate(new Date('2027-01-01T05:00:00Z'))).toBe('2027-01-01');
    expect(vermontDate(new Date('2027-07-01T04:00:00Z'))).toBe('2027-07-01');
  });
});

describe('lastDay', () => {
  it('returns YYYY-MM-DD unchanged when already a full day', () => {
    expect(lastDay('2026-12-09')).toBe('2026-12-09');
    expect(lastDay('2027-01-15')).toBe('2027-01-15');
  });

  it('computes the calendar last day for YYYY-MM months including leap years', () => {
    expect(lastDay('2026-12')).toBe('2026-12-31');
    expect(lastDay('2027-02')).toBe('2027-02-28');
    expect(lastDay('2028-02')).toBe('2028-02-29');
    expect(lastDay('2027-04')).toBe('2027-04-30');
  });
});

describe('effectiveDue', () => {
  it('returns original due date when later_dues is empty', () => {
    expect(effectiveDue({ due: '2026-12-09', later_dues: [] })).toBe('2026-12-09');
  });

  it('ignores later_dues changed by promiser', () => {
    expect(
      effectiveDue({
        due: '2026-12',
        later_dues: [{ due: '2027-02', source: 'src-1', changed_by: 'promiser' }],
      })
    ).toBe('2026-12');
  });

  it('uses the latest due date changed by law', () => {
    expect(
      effectiveDue({
        due: '2027-09-01',
        later_dues: [
          { due: '2027-11-01', source: 'src-1', changed_by: 'promiser' },
          { due: '2027-12-01', source: 'src-2', changed_by: 'law' },
        ],
      })
    ).toBe('2027-12-01');
  });
});

describe('statusOf', () => {
  it('identifies coming-up promises when due date has not passed', () => {
    expect(statusOf(p({ due: '2026-12' }), '2026-12-31')).toBe('coming-up');
    expect(statusOf(p({ due: '2026-12-28', checked_on: '2026-12-28' }), '2026-12-28')).toBe('coming-up');
    expect(statusOf(p({ due: '2028-02' }), '2028-02-29')).toBe('coming-up');
    expect(statusOf(p({ outcome: 'partly', due: '2026-12' }), '2026-12-28')).toBe('coming-up');
  });

  it('identifies unchecked promises due on or after last check date', () => {
    expect(statusOf(p({ due: '2026-12' }), '2027-01-01')).toBe('unchecked');
    expect(statusOf(p({ due: '2026-12-28', checked_on: '2026-12-28' }), '2026-12-29')).toBe('unchecked');
    expect(statusOf(p({ due: '2028-02' }), '2028-03-01')).toBe('unchecked');
  });

  it('identifies not-found promises checked after due date with none-found outcome', () => {
    expect(statusOf(p(), '2026-12-28')).toBe('not-found');
  });

  it('identifies partly done promises after their due date', () => {
    expect(statusOf(p({ outcome: 'partly', due: '2026-10-15' }), '2026-12-28')).toBe('partly');
  });

  it('evaluates done outcomes against due date and completion date precision', () => {
    // Done on time
    expect(
      statusOf(p({ outcome: 'done', due: '2026-09', done_on: '2026-09-25' }), '2026-12-28')
    ).toBe('done');

    // Done mid-month due day with only month-precision done_on is undated
    expect(
      statusOf(p({ outcome: 'done', due: '2027-01-15', done_on: '2027-01' }), '2027-02-01')
    ).toBe('done-undated');

    // Done in month following due date is late
    expect(
      statusOf(p({ outcome: 'done', due: '2027-01-15', done_on: '2027-02' }), '2027-03-01')
    ).toBe('done-late');

    // Done with unknown done_on is done-undated
    expect(
      statusOf(p({ outcome: 'done', due: '2026-12-09', done_on: 'unknown' }), '2027-01-01')
    ).toBe('done-undated');

    // Promiser extension does not avert done-late
    expect(
      statusOf(
        p({
          outcome: 'done',
          due: '2026-12',
          done_on: '2027-02-10',
          later_dues: [{ due: '2027-02', source: 'src-1', changed_by: 'promiser' }],
        }),
        '2027-03-01'
      )
    ).toBe('done-late');

    // Law extension replaces due date for timeliness check
    expect(
      statusOf(
        p({
          outcome: 'done',
          due: '2027-09-01',
          done_on: '2027-10-10',
          later_dues: [{ due: '2027-12-01', source: 'src-1', changed_by: 'law' }],
        }),
        '2027-12-02'
      )
    ).toBe('done');
  });

  it('preserves terminal outcomes dropped and not-needed regardless of dates', () => {
    expect(statusOf(p({ outcome: 'dropped' }), '2026-01-01')).toBe('dropped');
    expect(statusOf(p({ outcome: 'dropped' }), '2028-01-01')).toBe('dropped');
    expect(statusOf(p({ outcome: 'not-needed' }), '2026-01-01')).toBe('not-needed');
    expect(statusOf(p({ outcome: 'not-needed' }), '2028-01-01')).toBe('not-needed');
  });
});

describe('STATUS_LABEL', () => {
  it('provides human-readable labels matching the approved plan', () => {
    expect(STATUS_LABEL).toEqual({
      done: 'Done',
      'done-late': 'Done late',
      'done-undated': 'Done, date not known',
      'coming-up': 'Coming up',
      partly: 'Partly done',
      unchecked: 'Due, not checked since',
      'not-found': 'Not found yet',
      dropped: 'Dropped',
      'not-needed': 'Not needed',
    });
  });

  it('does not contain the word missed in any label', () => {
    expect(Object.values(STATUS_LABEL).join(' ')).not.toMatch(/missed/i);
  });
});

describe('isPastDue', () => {
  it('returns true only for partly, unchecked, and not-found', () => {
    const pastDueKeys: StatusKey[] = ['partly', 'unchecked', 'not-found'];
    const otherKeys: StatusKey[] = [
      'done',
      'done-late',
      'done-undated',
      'coming-up',
      'dropped',
      'not-needed',
    ];

    for (const key of pastDueKeys) {
      expect(isPastDue(key)).toBe(true);
    }
    for (const key of otherKeys) {
      expect(isPastDue(key)).toBe(false);
    }
  });
});

describe('sortByDue', () => {
  it('sorts by last day of effectiveDue, with day before month on tie, then input order', () => {
    const items = [
      { id: 'month-dec', due: '2026-12', later_dues: [] },
      { id: 'day-dec-31', due: '2026-12-31', later_dues: [] },
      { id: 'day-dec-09', due: '2026-12-09', later_dues: [] },
      { id: 'day-jan-15', due: '2027-01-15', later_dues: [] },
      { id: 'month-dec-2', due: '2026-12', later_dues: [] },
      {
        id: 'moved-by-law',
        due: '2026-12-01',
        later_dues: [{ due: '2027-02-01', source: 'law-1', changed_by: 'law' as const }],
      },
    ];

    const sorted = sortByDue(items);
    expect(sorted.map((item) => item.id)).toEqual([
      'day-dec-09',
      'day-dec-31',
      'month-dec',
      'month-dec-2',
      'day-jan-15',
      'moved-by-law',
    ]);
  });
});

describe('nextUp', () => {
  it('returns all coming-up promises sharing the earliest due end date', () => {
    const today = '2026-12-28';
    const items = [
      p({ due: '2026-12-09', checked_on: '2026-12-28' }), // past due (not-found)
      p({ due: '2026-12-31' }), // coming-up, end 2026-12-31
      p({ due: '2026-12' }), // coming-up, end 2026-12-31
      p({ due: '2027-01-15' }), // coming-up, end 2027-01-15 (later)
    ];

    const next = nextUp(items, today);
    expect(next).toHaveLength(2);
    expect(next[0]?.due).toBe('2026-12-31');
    expect(next[1]?.due).toBe('2026-12');
  });

  it('returns empty array when no promises are coming-up', () => {
    const today = '2027-01-01';
    const items = [
      p({ due: '2026-12-09', checked_on: '2026-12-28' }),
      p({ due: '2026-12' }),
    ];

    expect(nextUp(items, today)).toEqual([]);
  });
});

describe('markerIndex', () => {
  it('places marker at correct insertion point based on cards due end dates', () => {
    expect(markerIndex(['2026-12-09', '2026-12-31', '2027-01-15'], '2026-12-28')).toBe(1);
    expect(markerIndex(['2026-12-09'], '2027-01-01')).toBe(1); // after the last card
    expect(markerIndex(['2026-12-09'], '2026-01-01')).toBe(0);
  });

  it('places marker at 0 for an empty list of cards', () => {
    expect(markerIndex([], '2026-12-28')).toBe(0);
  });
});
