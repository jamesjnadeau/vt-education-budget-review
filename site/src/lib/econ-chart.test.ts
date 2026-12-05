import { describe, expect, it } from 'vitest';
import {
  assertBusinessUnit,
  describeGaps,
  eventLabel,
  formatTick,
  formatValue,
  layoutSeries,
  niceTicks,
  tableRows,
  unitCaption,
  type ChartInput,
  type Point,
} from './econ-chart.ts';

const pt = (year: number, value: number | null, moe: number | null = null, gap_reason?: string | null): Point =>
  gap_reason === undefined ? { year, value, moe } : { year, value, moe, gap_reason };

const years = (a: number, b: number) => Array.from({ length: b - a + 1 }, (_, i) => a + i);
const series = (a: number, b: number, f: (y: number) => number | null): Point[] => years(a, b).map((y) => pt(y, f(y)));

function input(over: Partial<ChartInput> = {}): ChartInput {
  return {
    lines: {
      'town/plymouth': series(2000, 2010, (y) => 100 + y - 2000),
      'town/a': series(2000, 2010, (y) => 120 - (y - 2000)),
    },
    emphasis: 'town/plymouth',
    median: series(2000, 2010, () => 110),
    events: [],
    width: 900,
    height: 320,
    unit: 'count',
    ...over,
  };
}

/** Every string and number in a layout, so one test can look for NaN anywhere. */
function everything(v: unknown, out: unknown[] = []): unknown[] {
  if (v !== null && typeof v === 'object') for (const x of Object.values(v)) everything(x, out);
  else out.push(v);
  return out;
}
const hasNaN = (layout: unknown) =>
  everything(layout).some((v) => (typeof v === 'number' && !Number.isFinite(v)) || (typeof v === 'string' && /NaN|undefined|Infinity/.test(v)));

describe('lines broken at nulls', () => {
  it('a null in the middle splits the path into two segments', () => {
    const line = series(2000, 2010, (y) => (y === 2005 ? null : y));
    const l = layoutSeries(input({ lines: { 'town/plymouth': line }, median: [] }));
    const e = l.lines.find((x) => x.id === 'town/plymouth')!;
    expect(e.segments).toHaveLength(2);
    for (const d of e.segments) expect(d).toMatch(/^M[\d.]+,[\d.]+( L[\d.]+,[\d.]+)+$/);
    expect(e.dots).toHaveLength(0);
  });

  it('a single isolated point becomes a dot, not a path', () => {
    const line = [pt(2000, 5), pt(2001, null), pt(2002, 7), pt(2003, 8), pt(2004, null), pt(2005, 9)];
    const l = layoutSeries(input({ lines: { 'town/plymouth': line }, median: [] }));
    const e = l.lines[0]!;
    expect(e.segments).toHaveLength(1);
    expect(e.dots.map((d) => d.year)).toEqual([2000, 2005]);
  });

  it('a line with one known point draws only a dot', () => {
    const l = layoutSeries(input({ lines: { 'town/plymouth': [pt(2000, 3), pt(2010, null)] }, median: [] }));
    expect(l.lines[0]!.segments).toEqual([]);
    expect(l.lines[0]!.dots).toHaveLength(1);
  });

  it('puts the years on a true time scale, so sparse census years sit where they belong', () => {
    const l = layoutSeries(input({ lines: { 'town/plymouth': [pt(2000, 1), pt(2010, 2), pt(2020, 3)] }, median: [] }));
    const [a, b, c] = l.lines[0]!.points;
    expect(b!.x - a!.x).toBeCloseTo(c!.x - b!.x, 6);
    expect(l.lines[0]!.segments).toHaveLength(1);
  });

  it('marks the emphasis line and keeps comparison lines separate', () => {
    const l = layoutSeries(input());
    expect(l.lines.find((x) => x.id === 'town/plymouth')!.emphasis).toBe(true);
    expect(l.lines.find((x) => x.id === 'town/a')!.emphasis).toBe(false);
  });

  it('draws the median as its own path', () => {
    const l = layoutSeries(input());
    expect(l.median?.segments).toHaveLength(1);
  });
});

describe('margin of error bars', () => {
  it('only where moe is non-null', () => {
    const line = [pt(2009, 100, 10), pt(2010, 110, null), pt(2011, 120, 15), pt(2012, null, 5)];
    const l = layoutSeries(input({ lines: { 'town/plymouth': line }, median: [], unit: 'dollars' }));
    expect(l.moeBars.map((b) => b.year)).toEqual([2009, 2011]);
  });

  it('draws the bar from value - moe to value + moe, top above bottom', () => {
    const l = layoutSeries(input({ lines: { 'town/plymouth': [pt(2009, 100, 10), pt(2011, 120, 15)] }, median: [], unit: 'dollars' }));
    const b = l.moeBars[0]!;
    expect(b.lo).toBe(90);
    expect(b.hi).toBe(110);
    expect(b.yTop).toBeLessThan(b.yBottom);
  });

  it('widens the y-range to hold the bars and the median', () => {
    const wide = layoutSeries(input({ lines: { 'town/plymouth': [pt(2009, 100, 400), pt(2011, 120, 400)] }, median: [], unit: 'dollars' }));
    const narrow = layoutSeries(input({ lines: { 'town/plymouth': [pt(2009, 100), pt(2011, 120)] }, median: [], unit: 'dollars' }));
    expect(wide.yDomain[1]).toBeGreaterThanOrEqual(520);
    expect(narrow.yDomain[1]).toBeLessThan(520);
    const withMedian = layoutSeries(input({ lines: { 'town/plymouth': [pt(2009, 100), pt(2011, 120)] }, median: [pt(2009, 900), pt(2011, 950)], unit: 'dollars' }));
    expect(withMedian.yDomain[1]).toBeGreaterThanOrEqual(950);
  });

  it('never draws a count or a dollar amount below zero', () => {
    const l = layoutSeries(input({ lines: { 'town/plymouth': [pt(2009, 5, 20), pt(2011, 6, 20)] }, median: [], unit: 'count' }));
    expect(l.moeBars[0]!.lo).toBe(0);
    expect(l.yDomain[0]).toBe(0);
  });

  it('ignores a negative or non-finite moe instead of drawing it', () => {
    const l = layoutSeries(input({ lines: { 'town/plymouth': [pt(2009, 5, -1), pt(2010, 6, Number.NaN), pt(2011, 7, 1)] }, median: [], unit: 'dollars' }));
    expect(l.moeBars.map((b) => b.year)).toEqual([2011]);
  });
});

describe('event markers', () => {
  it('places markers at their year with labels', () => {
    const l = layoutSeries(input({ events: [{ kind: 'closure_vote', year: 2005 }] }));
    expect(l.markers).toHaveLength(1);
    expect(l.markers[0]!.label).toContain('2005');
    expect(l.markers[0]!.x).toBeGreaterThan(l.plot.left);
    expect(l.markers[0]!.x).toBeLessThan(l.plot.right);
  });

  it('drops markers outside the x-range and lists them', () => {
    const outside = { kind: 'act127' as const, year: 2026 };
    const before = { kind: 'merger_vote' as const, year: 1990 };
    const edge = { kind: 'closure_vote' as const, year: 2010 };
    const l = layoutSeries(input({ events: [outside, before, edge] }));
    expect(l.markers.map((m) => m.year)).toEqual([2010]);
    expect(l.droppedEvents).toEqual([before, outside]);
  });

  it('puts markers in date order and staggers labels that would collide', () => {
    const l = layoutSeries(input({ events: [{ kind: 'last_year_open', year: 2006 }, { kind: 'closure_vote', year: 2005 }] }));
    expect(l.markers.map((m) => m.year)).toEqual([2005, 2006]);
    expect(l.markers[0]!.row).not.toBe(l.markers[1]!.row);
  });

  it('uses a given label over the default', () => {
    const l = layoutSeries(input({ events: [{ kind: 'closure_vote', year: 2005, label: 'Town meeting vote' }] }));
    expect(l.markers[0]!.label).toBe('Town meeting vote, 2005');
  });

  it('names every kind in plain words', () => {
    for (const k of ['closure_vote', 'last_year_open', 'merger_vote', 'merger_effective', 'act127'] as const) {
      expect(eventLabel({ kind: k, year: 2000 })).toMatch(/[A-Za-z]{4}.* 2000$/);
    }
  });

  it('drops every marker when there is no data, and lists it', () => {
    const l = layoutSeries(input({ lines: { 'town/plymouth': series(2000, 2003, () => null) }, median: [], events: [{ kind: 'closure_vote', year: 2001 }] }));
    // No numbers means no chart is drawn, so there is no axis to hang the marker on.
    expect(l.empty).toBe(true);
    expect(l.markers).toHaveLength(0);
    expect(l.droppedEvents).toHaveLength(1);
  });
});

describe('axis ticks', () => {
  it('a count axis has integer ticks only, even for tiny counts', () => {
    const l = layoutSeries(input({ lines: { 'town/plymouth': [pt(2000, 0), pt(2001, 1), pt(2002, 2)] }, median: [], unit: 'count' }));
    expect(l.yTicks.length).toBeGreaterThanOrEqual(2);
    for (const t of l.yTicks) {
      expect(Number.isInteger(t.value)).toBe(true);
      expect(t.label).toMatch(/^[\d,]+$/);
    }
  });

  it('integer ticks hold for a count with fractional estimates', () => {
    expect(niceTicks(0, 3.4, { integer: true }).every(Number.isInteger)).toBe(true);
    expect(niceTicks(0.2, 0.9, { integer: true }).every(Number.isInteger)).toBe(true);
  });

  it('rounds dollars and shares to round numbers', () => {
    expect(niceTicks(0, 87_300)).toEqual([0, 20_000, 40_000, 60_000, 80_000, 100_000]);
    expect(niceTicks(0, 0.137, { scale: 100 })).toEqual([0, 0.05, 0.1, 0.15]);
  });

  it('covers the data range', () => {
    const t = niceTicks(13, 87);
    expect(t[0]!).toBeLessThanOrEqual(13);
    expect(t[t.length - 1]!).toBeGreaterThanOrEqual(87);
  });

  it('survives a flat series', () => {
    const t = niceTicks(5, 5);
    expect(t.length).toBeGreaterThanOrEqual(2);
    expect(t.every(Number.isFinite)).toBe(true);
  });

  it('draws the index reference line at 1.00 and keeps 1 in range', () => {
    const l = layoutSeries(input({ lines: { 'town/plymouth': [pt(2000, 1.2), pt(2001, 1.4)] }, median: [], unit: 'index' }));
    expect(l.reference?.value).toBe(1);
    expect(l.reference?.label).toBe('1.00');
    expect(l.yDomain[0]).toBeLessThanOrEqual(1);
  });

  it('has no reference line for other units', () => {
    expect(layoutSeries(input({ unit: 'dollars' })).reference).toBeNull();
  });

  it('puts year ticks inside the plot', () => {
    const l = layoutSeries(input());
    expect(l.xTicks.length).toBeGreaterThan(1);
    for (const t of l.xTicks) {
      expect(t.x).toBeGreaterThanOrEqual(l.plot.left);
      expect(t.x).toBeLessThanOrEqual(l.plot.right);
    }
  });
});

describe('formatting by unit', () => {
  it('counts are whole numbers, never percents', () => {
    expect(formatValue('count', 1234)).toBe('1,234');
    expect(formatValue('count', 0)).toBe('0');
    expect(formatValue('count', 12.6)).toBe('13');
    for (const v of [0, 1, 17, 0.5, 1234]) expect(formatValue('count', v)).not.toContain('%');
    expect(formatTick('count', 40, 20)).not.toContain('%');
  });

  it('shares are a percent of residents', () => {
    expect(formatValue('share', 0.1234)).toBe('12.3%');
    expect(formatValue('share', 0)).toBe('0.0%');
    expect(formatTick('share', 0.15, 0.05)).toBe('15%');
  });

  it('dollars carry a dollar sign and a thousands comma', () => {
    expect(formatValue('dollars', 52300)).toBe('$52,300');
    expect(formatValue('dollars', 52300.4)).toBe('$52,300');
    expect(formatTick('dollars', 60000, 20000)).toBe('$60,000');
  });

  it('dollars are labelled nominal, plainly', () => {
    expect(unitCaption('dollars')).toMatch(/not adjusted/i);
  });

  it('index has two decimals and a caption naming 1.00', () => {
    expect(formatValue('index', 1.0834)).toBe('1.08');
    expect(unitCaption('index')).toContain('1.00');
  });

  it('rate trims trailing noise', () => {
    expect(formatValue('rate', 1.5)).toBe('1.5');
    expect(formatValue('rate', 1.2345)).toBe('1.23');
  });

  it('no unit caption for a count says percent', () => {
    expect(unitCaption('count')).not.toContain('%');
    expect(unitCaption('count')).not.toMatch(/percent/i);
  });

  it('refuses a business measure that is not a count', () => {
    expect(() => assertBusinessUnit('sos_formed', 'share')).toThrow(/count/);
    expect(() => assertBusinessUnit('zbp_establishments', 'index')).toThrow(/count/);
    expect(() => assertBusinessUnit('sos_ended', 'count')).not.toThrow();
    expect(() => assertBusinessUnit('poverty_rate', 'share')).not.toThrow();
  });
});

describe('gaps', () => {
  it('lists the gap years per entity with their reasons', () => {
    const l = layoutSeries(
      input({
        lines: {
          'town/plymouth': [pt(2008, 1), pt(2009, null, null, 'not published'), pt(2010, null, null, 'not published'), pt(2011, 2)],
          'town/a': [pt(2008, 1), pt(2009, 2), pt(2010, 3, null), pt(2011, null)],
        },
        median: [],
      }),
    );
    expect(l.gaps).toEqual([
      { id: 'town/plymouth', years: [2009, 2010], reasons: ['not published'] },
      { id: 'town/a', years: [2011], reasons: [] },
    ]);
  });

  it('writes a plain caption sentence with names', () => {
    const text = describeGaps(
      [
        { id: 'town/plymouth', years: [2009, 2010], reasons: ['not published'] },
        { id: 'town/a', years: [2011], reasons: [] },
      ],
      { 'town/plymouth': 'Plymouth', 'town/a': 'Alton' },
    );
    expect(text).toContain('Plymouth: 2009 and 2010 (not published).');
    expect(text).toContain('Alton: 2011.');
  });

  it('shows underscores in a reason as spaces', () => {
    const text = describeGaps([{ id: 'x', years: [2001], reasons: ['not_published'] }], { x: 'X' });
    expect(text).toContain('not published');
    expect(text).not.toContain('_');
  });

  it('names towns with the same missing years and reasons together, once', () => {
    const text = describeGaps(
      [
        { id: 'a', years: [2000, 2001], reasons: ['too early'] },
        { id: 'b', years: [2000, 2001], reasons: ['too early'] },
        { id: 'c', years: [2000, 2001], reasons: ['too early'] },
        { id: 'd', years: [2005], reasons: ['too early'] },
      ],
      { a: 'Alton', b: 'Bree', c: 'Cato', d: 'Dune' },
    );
    expect(text).toBe('Alton, Bree and Cato: 2000 and 2001 (too early). Dune: 2005 (too early).');
  });

  it('is empty when nothing is missing', () => {
    expect(layoutSeries(input()).gaps).toEqual([]);
    expect(describeGaps([], {})).toBe('');
  });

  it('collapses long runs into a range', () => {
    const text = describeGaps([{ id: 'x', years: [2001, 2002, 2003, 2004, 2008], reasons: [] }], { x: 'X' });
    expect(text).toContain('2001 to 2004');
    expect(text).toContain('2008');
  });
});

describe('all-null input', () => {
  const allNull = input({
    lines: { 'town/plymouth': series(2000, 2004, () => null), 'town/a': series(2000, 2004, () => null) },
    median: series(2000, 2004, () => null),
    events: [{ kind: 'closure_vote', year: 2002 }],
  });

  it('is empty, with a plain message and no NaN anywhere', () => {
    const l = layoutSeries(allNull);
    expect(l.empty).toBe(true);
    expect(l.emptyMessage).toMatch(/no numbers/i);
    expect(hasNaN(l)).toBe(false);
    for (const line of l.lines) {
      expect(line.segments).toEqual([]);
      expect(line.dots).toEqual([]);
    }
    expect(l.moeBars).toEqual([]);
    expect(l.yTicks.length).toBeGreaterThan(0);
  });

  it('still reports the gap years', () => {
    expect(layoutSeries(allNull).gaps.find((g) => g.id === 'town/plymouth')!.years).toEqual([2000, 2001, 2002, 2003, 2004]);
  });

  it('copes with no lines, no points at all, and no median', () => {
    for (const i of [input({ lines: {}, median: [] }), input({ lines: { 'town/plymouth': [] }, median: [] })]) {
      const l = layoutSeries(i);
      expect(l.empty).toBe(true);
      expect(hasNaN(l)).toBe(false);
    }
  });

  it('treats NaN and Infinity values as gaps', () => {
    const l = layoutSeries(input({ lines: { 'town/plymouth': [pt(2000, 1), pt(2001, Number.NaN), pt(2002, Number.POSITIVE_INFINITY), pt(2003, 4)] }, median: [] }));
    expect(hasNaN(l)).toBe(false);
    expect(l.lines[0]!.dots.map((d) => d.year)).toEqual([2000, 2003]);
  });

  it('copes with a one-year chart and a flat line', () => {
    const l = layoutSeries(input({ lines: { 'town/plymouth': [pt(2005, 7)] }, median: [pt(2005, 7)] }));
    expect(hasNaN(l)).toBe(false);
    expect(l.lines[0]!.dots).toHaveLength(1);
    const flat = layoutSeries(input({ lines: { 'town/plymouth': series(2000, 2005, () => 0) }, median: [] }));
    expect(hasNaN(flat)).toBe(false);
  });

  it('copes with an emphasis entity that has no line', () => {
    const l = layoutSeries(input({ emphasis: 'town/missing' }));
    expect(hasNaN(l)).toBe(false);
    expect(l.lines.every((x) => !x.emphasis)).toBe(true);
  });
});

describe('direct labels', () => {
  it('gives each line with data an end label, kept apart from the others', () => {
    const l = layoutSeries(
      input({
        lines: {
          'town/plymouth': series(2000, 2010, () => 100),
          'town/a': series(2000, 2010, () => 101),
          'town/b': series(2000, 2010, () => 102),
        },
        median: series(2000, 2010, () => 100.5),
      }),
    );
    expect(l.endLabels.map((e) => e.id).sort()).toEqual(['median', 'town/a', 'town/b', 'town/plymouth']);
    const ys = l.endLabels.map((e) => e.y).sort((a, b) => a - b);
    for (let i = 1; i < ys.length; i++) expect(ys[i]! - ys[i - 1]!).toBeGreaterThanOrEqual(12 - 1e-6);
    for (const e of l.endLabels) {
      expect(e.y).toBeGreaterThanOrEqual(l.plot.top);
      expect(e.y).toBeLessThanOrEqual(l.plot.bottom + 1e-6);
    }
  });

  it('has no label for a line with no known points', () => {
    const l = layoutSeries(input({ lines: { 'town/plymouth': series(2000, 2003, () => 1), 'town/a': series(2000, 2003, () => null) }, median: [] }));
    expect(l.endLabels.map((e) => e.id)).toEqual(['town/plymouth']);
  });
});

describe('table fallback', () => {
  it('has one row per year and one column per entity, with a "no number" cell for a gap', () => {
    const t = tableRows(
      {
        lines: { 'town/plymouth': [pt(2009, 1000, 50), pt(2010, null, null, 'not_published')], 'town/a': [pt(2009, 900)] },
        median: [pt(2009, 950), pt(2010, 960)],
        emphasis: 'town/plymouth',
      },
      'dollars',
    );
    expect(t.years).toEqual([2009, 2010]);
    expect(t.ids).toEqual(['town/plymouth', 'town/a', 'median']);
    expect(t.cells[0]).toEqual(['$1,000 (plus or minus $50)', '$900', '$950']);
    expect(t.cells[1]![0]).toBe('No number: not published');
    expect(t.cells[1]![1]).toBe('No number');
  });

  it('puts the emphasis column first when asked', () => {
    const t = tableRows({ lines: { a: [pt(1, 1)], b: [pt(1, 2)] }, median: [], emphasis: 'b' }, 'count');
    expect(t.ids).toEqual(['b', 'a']);
  });
});

describe('determinism', () => {
  it('gives identical output for identical input', () => {
    const i = input({ events: [{ kind: 'closure_vote', year: 2004 }, { kind: 'act127', year: 2012 }] });
    expect(JSON.stringify(layoutSeries(i))).toBe(JSON.stringify(layoutSeries(structuredClone(i))));
  });

  it('does not depend on the order lines were given', () => {
    const a = layoutSeries(input());
    const flipped = input({ lines: Object.fromEntries(Object.entries(input().lines).reverse()) });
    expect(JSON.stringify(layoutSeries(flipped))).toBe(JSON.stringify(a));
  });

  it('does not change its input', () => {
    const i = input({ events: [{ kind: 'closure_vote', year: 2004 }] });
    const copy = structuredClone(i);
    layoutSeries(i);
    expect(i).toEqual(copy);
  });

  it('keeps every coordinate inside the drawing', () => {
    const l = layoutSeries(input({ unit: 'dollars' }));
    for (const line of l.lines) for (const p of line.points) {
      expect(p.x).toBeGreaterThanOrEqual(l.plot.left - 1e-6);
      expect(p.x).toBeLessThanOrEqual(l.plot.right + 1e-6);
      expect(p.y).toBeGreaterThanOrEqual(l.plot.top - 1e-6);
      expect(p.y).toBeLessThanOrEqual(l.plot.bottom + 1e-6);
    }
  });
});
