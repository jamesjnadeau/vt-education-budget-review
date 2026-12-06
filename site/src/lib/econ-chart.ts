/**
 * Geometry and wording for the economics line charts (EconSeries.astro).
 *
 * Everything here is pure: numbers in, strings and coordinates out, so the
 * Astro component only has to draw. The rules this file carries on purpose:
 *
 * - A year with no number is a gap. The line breaks there and the gap is
 *   named in the caption. Nothing is filled in or joined across.
 * - Years sit on a true time scale, so decennial points (2000, 2010, 2020)
 *   are not spread out as if they were yearly.
 * - A count is never written as a percent. Business series are counts.
 * - Margin-of-error bars are drawn only where a margin was published, and the
 *   y-range always holds the bars and the comparison median.
 * - Policy-break markers outside the years shown are listed, not hidden.
 * - Nothing in the result is NaN or Infinity, however little data there is.
 *
 * Shares are fractions (0.18, not 18) and print as a percent of residents.
 * Callers set the `unit`; leaving it out reads as a plain 'rate'.
 */

export type Unit = 'count' | 'share' | 'dollars' | 'index' | 'rate';

export interface Point {
  year: number;
  value: number | null;
  moe: number | null;
  gap_reason?: string | null;
}

export type EventKind = 'closure_vote' | 'last_year_open' | 'merger_vote' | 'merger_effective' | 'act127';

export interface Event {
  kind: EventKind;
  year: number;
  /** Plain-words label; the default for the kind is used when left out. */
  label?: string;
}

export interface ChartInput {
  lines: Record<string, Point[]>;
  /** The id of the line drawn heavy (the closure town). */
  emphasis: string;
  /** The comparison median, drawn as a dashed reference line. */
  median: Point[];
  events: Event[];
  width: number;
  height: number;
  unit?: Unit;
}

export interface PointLayout {
  year: number;
  value: number;
  x: number;
  y: number;
}

export interface LineLayout {
  id: string;
  emphasis: boolean;
  /** One path per run of known years that has two or more points. */
  segments: string[];
  /** Known years that stand alone between gaps (or at an end): drawn as dots. */
  dots: PointLayout[];
  /** Every known point, for hover text and dots on the heavy line. */
  points: PointLayout[];
}

export interface MoeBar {
  id: string;
  year: number;
  x: number;
  yTop: number;
  yBottom: number;
  lo: number;
  hi: number;
}

export interface MarkerLayout {
  kind: EventKind;
  year: number;
  x: number;
  label: string;
  /** Which row of labels above the plot this one sits on (0 is the top row). */
  row: number;
  labelX: number;
  labelY: number;
  anchor: 'start' | 'end';
}

export interface EndLabel {
  id: string;
  x: number;
  /** Where the label text sits (moved apart from its neighbours). */
  y: number;
  /** Where the line actually ends. */
  pointY: number;
}

export interface Gap {
  id: string;
  years: number[];
  reasons: string[];
}

export interface ChartLayout {
  width: number;
  height: number;
  unit: Unit;
  plot: { left: number; right: number; top: number; bottom: number };
  empty: boolean;
  emptyMessage: string | null;
  xDomain: [number, number] | null;
  xTicks: { year: number; x: number }[];
  yDomain: [number, number];
  yTicks: { value: number; y: number; label: string }[];
  /** The 1.00 line on an index chart. */
  reference: { value: number; y: number; label: string } | null;
  lines: LineLayout[];
  median: LineLayout | null;
  moeBars: MoeBar[];
  markers: MarkerLayout[];
  droppedEvents: Event[];
  endLabels: EndLabel[];
  gaps: Gap[];
}

const MEDIAN_ID = 'median';
const EMPTY_MESSAGE = 'There are no numbers on file for this measure yet.';

// ---------------------------------------------------------------- formatting

const grouped = (n: number, decimals = 0) => n.toLocaleString('en-US', { minimumFractionDigits: decimals, maximumFractionDigits: decimals });

function trimmed(n: number, maxDecimals: number): string {
  return Number(n.toFixed(maxDecimals)).toLocaleString('en-US', { maximumFractionDigits: maxDecimals });
}

/** A value as it is written next to a point or in the table. */
export function formatValue(unit: Unit, v: number): string {
  switch (unit) {
    case 'count':
      return grouped(Math.round(v));
    case 'share':
      return `${grouped(v * 100, 1)}%`;
    case 'dollars':
      return `$${grouped(Math.round(v))}`;
    case 'index':
      return v.toFixed(2);
    case 'rate':
      return trimmed(v, 2);
  }
}

/** An axis tick label; `step` is the gap between ticks, so labels carry no more digits than they need. */
export function formatTick(unit: Unit, v: number, step: number): string {
  switch (unit) {
    case 'share':
      return `${grouped(v * 100, step * 100 < 1 - 1e-9 ? 1 : 0)}%`;
    case 'rate': {
      const decimals = step >= 1 ? 0 : Math.min(3, Math.ceil(-Math.log10(step) - 1e-9));
      return grouped(v, decimals);
    }
    default:
      return formatValue(unit, v);
  }
}

/** One plain line saying what the numbers are. Dollars are always called nominal. */
export function unitCaption(unit: Unit): string {
  switch (unit) {
    case 'count':
      return 'Number counted.';
    case 'share':
      return 'Percent of residents.';
    case 'dollars':
      return 'Dollars of that year (nominal), not adjusted for price changes.';
    case 'index':
      return 'Index: 1.00 means the same as the state.';
    case 'rate':
      return 'Rate.';
  }
}

/** Business series are yearly counts and nothing else. Fail the build rather than draw one as a percent. */
export function assertBusinessUnit(measure: string, unit: Unit): void {
  if (/^(sos_|zbp_)|business|establishment/.test(measure) && unit !== 'count') {
    throw new Error(`Business measure "${measure}" must be a count, not "${unit}".`);
  }
}

const EVENT_WORDS: Record<EventKind, string> = {
  closure_vote: 'Vote to close school',
  last_year_open: 'Last year school open',
  merger_vote: 'Vote to merge',
  merger_effective: 'Merger starts',
  act127: 'Act 127 starts',
};

export function eventLabel(e: Pick<Event, 'kind' | 'year'> & { label?: string }): string {
  return `${e.label ?? EVENT_WORDS[e.kind]}, ${e.year}`;
}

// --------------------------------------------------------------------- ticks

/**
 * Round tick values covering [lo, hi], at most six of them. With `integer`
 * the step is a whole number (counts never get a 2.5 tick). `scale` is how
 * the label will be read: a share drawn as a percent uses 100, so its ticks
 * land on 5% and 10%, not on 0.037.
 */
export function niceTicks(lo: number, hi: number, opts: { integer?: boolean; scale?: number } = {}): number[] {
  const scale = opts.scale ?? 1;
  let a = lo * scale;
  let b = hi * scale;
  if (!Number.isFinite(a) || !Number.isFinite(b)) {
    a = 0;
    b = 1;
  }
  if (a > b) [a, b] = [b, a];
  if (a === b) {
    const pad = a === 0 ? 1 : Math.abs(a) * 0.05;
    a -= a === 0 ? 0 : pad;
    b += pad;
  }
  const span = b - a;
  const first = Math.floor(Math.log10(span)) - 2;
  const steps: number[] = [];
  for (let k = first; k <= first + 6; k++) for (const m of [1, 2, 5]) steps.push(m * 10 ** k);
  const usable = opts.integer ? steps.filter((s) => s >= 1) : steps;
  const fits = (s: number) => Math.ceil(b / s - 1e-9) - Math.floor(a / s + 1e-9) + 1 <= 6;
  const step = usable.find(fits) ?? usable[usable.length - 1]!;
  const from = Math.floor(a / step + 1e-9);
  const to = Math.ceil(b / step - 1e-9);
  const out: number[] = [];
  for (let i = from; i <= to; i++) out.push(Math.round((i * step * 1e9) / scale) / 1e9);
  return out.length >= 2 ? out : [out[0] ?? 0, (out[0] ?? 0) + step / scale];
}

function yearTicks(lo: number, hi: number): number[] {
  if (lo === hi) return [lo];
  const span = hi - lo;
  const step = [1, 2, 5, 10, 20, 25, 50].find((s) => span / s <= 7) ?? 50;
  const out: number[] = [];
  for (let y = Math.ceil(lo / step) * step; y <= hi; y += step) out.push(y);
  return out.length > 0 ? out : [lo, hi];
}

// ------------------------------------------------------------------- gaps

const known = (p: Point): p is Point & { value: number } => typeof p.value === 'number' && Number.isFinite(p.value);
const goodMoe = (m: number | null): m is number => typeof m === 'number' && Number.isFinite(m) && m >= 0;

function gapsFor(id: string, points: Point[]): Gap | null {
  const bad = points.filter((p) => !known(p));
  if (bad.length === 0) return null;
  const years = [...new Set(bad.map((p) => p.year))].sort((a, b) => a - b);
  const reasons: string[] = [];
  for (const p of bad) if (p.gap_reason && !reasons.includes(p.gap_reason)) reasons.push(p.gap_reason);
  return { id, years, reasons };
}

function yearList(years: number[]): string {
  const parts: string[] = [];
  for (let i = 0; i < years.length; ) {
    let j = i;
    while (j + 1 < years.length && years[j + 1] === years[j]! + 1) j++;
    const n = j - i + 1;
    if (n >= 3) parts.push(`${years[i]} to ${years[j]}`);
    else for (let k = i; k <= j; k++) parts.push(String(years[k]));
    i = j + 1;
  }
  if (parts.length <= 1) return parts.join('');
  return `${parts.slice(0, -1).join(', ')} and ${parts[parts.length - 1]}`;
}

/**
 * The caption sentence naming the years with no number, and why. Towns with the
 * same missing years and the same reasons are named together, so six towns that
 * all lack the years before the survey began are said once.
 */
export function describeGaps(gaps: Gap[], names: Record<string, string>): string {
  const groups = new Map<string, { ids: string[]; years: number[]; reasons: string[] }>();
  for (const g of gaps) {
    const key = JSON.stringify([g.years, g.reasons]);
    const found = groups.get(key);
    if (found) found.ids.push(g.id);
    else groups.set(key, { ids: [g.id], years: g.years, reasons: g.reasons });
  }
  const nameOf = (id: string) => names[id] ?? (id === MEDIAN_ID ? 'Comparison median' : id);
  const list = (xs: string[]) => (xs.length <= 1 ? (xs[0] ?? '') : `${xs.slice(0, -1).join(', ')} and ${xs[xs.length - 1]}`);
  return [...groups.values()]
    .map((g) => {
      const why = g.reasons.length > 0 ? ` (${g.reasons.map((r) => r.replace(/_/g, ' ')).join('; ')})` : '';
      return `${list(g.ids.map(nameOf))}: ${yearList(g.years)}${why}.`;
    })
    .join(' ');
}

// ------------------------------------------------------------------ layout

const fmt = (n: number) => {
  const s = n.toFixed(1);
  return s === '-0.0' ? '0.0' : s;
};

/** Entity order: the heavy line first, the rest by id, so output never depends on how the data was keyed. */
function orderedIds(lines: Record<string, Point[]>, emphasis: string): string[] {
  const ids = Object.keys(lines).filter((id) => id !== emphasis).sort();
  return emphasis in lines ? [emphasis, ...ids] : ids;
}

const MIN_LABEL_GAP = 13;
const ROW_HEIGHT = 14;

function spreadLabels(raw: { id: string; x: number; pointY: number }[], top: number, bottom: number): EndLabel[] {
  const items = [...raw].sort((p, q) => p.pointY - q.pointY || (p.id < q.id ? -1 : 1)).map((r) => ({ ...r, y: Math.min(bottom, Math.max(top, r.pointY)) }));
  for (let i = 1; i < items.length; i++) items[i]!.y = Math.max(items[i]!.y, items[i - 1]!.y + MIN_LABEL_GAP);
  for (let i = items.length - 1; i >= 0; i--) {
    const limit = i === items.length - 1 ? bottom : items[i + 1]!.y - MIN_LABEL_GAP;
    items[i]!.y = Math.min(items[i]!.y, limit);
  }
  return items.map((r) => ({ id: r.id, x: r.x, y: r.y, pointY: r.pointY }));
}

export function layoutSeries(input: ChartInput): ChartLayout {
  const unit: Unit = input.unit ?? 'rate';
  const width = input.width;
  const height = input.height;
  const ids = orderedIds(input.lines, input.emphasis);
  const entities: { id: string; points: Point[] }[] = ids.map((id) => ({ id, points: input.lines[id] ?? [] }));
  if (input.median.length > 0) entities.push({ id: MEDIAN_ID, points: input.median });

  const gaps = entities.map((e) => gapsFor(e.id, e.points)).filter((g): g is Gap => g !== null);

  const allYears = entities.flatMap((e) => e.points.map((p) => p.year)).filter(Number.isFinite);
  const hasNumbers = entities.some((e) => e.points.some(known));
  const events = [...input.events].sort((a, b) => a.year - b.year);
  const xMin = allYears.length > 0 ? Math.min(...allYears) : null;
  const xMax = allYears.length > 0 ? Math.max(...allYears) : null;
  const xDomain: [number, number] | null = xMin !== null && xMax !== null ? [xMin, xMax] : null;

  const inRange = (e: Event) => hasNumbers && xDomain !== null && e.year >= xDomain[0] && e.year <= xDomain[1];
  const shown = events.filter(inRange);
  const droppedEvents = events.filter((e) => !inRange(e));

  // ---- the y-range: every value, every margin bar, the median, the 1.00 line.
  const zeroBased = unit === 'count' || unit === 'dollars' || unit === 'share';
  const nonNegative = zeroBased;
  const ceiling = unit === 'share' ? 1 : Number.POSITIVE_INFINITY;
  const barEnds = (p: Point & { value: number }) => {
    if (!goodMoe(p.moe)) return null;
    const lo = nonNegative ? Math.max(0, p.value - p.moe) : p.value - p.moe;
    const hi = Math.min(ceiling, p.value + p.moe);
    return { lo, hi: Math.max(hi, lo) };
  };
  const nums: number[] = [];
  for (const e of entities) {
    for (const p of e.points) {
      if (!known(p)) continue;
      nums.push(p.value);
      const b = barEnds(p);
      if (b) nums.push(b.lo, b.hi);
    }
  }
  if (unit === 'index') nums.push(1);
  let lo = nums.length > 0 ? Math.min(...nums) : 0;
  let hi = nums.length > 0 ? Math.max(...nums) : 1;
  if (zeroBased) lo = Math.min(0, lo);
  if (hi <= lo) hi = lo + (unit === 'share' ? 0.05 : unit === 'dollars' ? 10 : 1);
  const scale = unit === 'share' ? 100 : 1;
  const ticks = niceTicks(lo, hi, { integer: unit === 'count', scale });
  const yLo = ticks[0]!;
  const yHi = ticks[ticks.length - 1]!;
  const tickStep = ticks.length > 1 ? ticks[1]! - ticks[0]! : 1;

  // ---- marker label rows (they decide how much room the top needs).
  const left = 64;
  const right = Math.max(left + 40, width - 150);
  const bottom = Math.max(40, height - 30);
  const xOf = (year: number) => {
    if (xDomain === null || xDomain[0] === xDomain[1]) return (left + right) / 2;
    return left + ((year - xDomain[0]) / (xDomain[1] - xDomain[0])) * (right - left);
  };

  const placed: { e: Event; x: number; label: string; x0: number; x1: number; anchor: 'start' | 'end'; row: number }[] = [];
  const rowEnds: [number, number][][] = [];
  for (const e of shown) {
    const x = xOf(e.year);
    const label = eventLabel(e);
    const w = label.length * 5.8 + 6;
    const anchor: 'start' | 'end' = x + 4 + w > width - 4 ? 'end' : 'start';
    const x0 = anchor === 'start' ? x + 4 : x - 4 - w;
    const x1 = x0 + w;
    let row = 0;
    while ((rowEnds[row] ?? []).some(([a, b]) => x0 < b + 6 && x1 > a - 6)) row++;
    (rowEnds[row] ??= []).push([x0, x1]);
    placed.push({ e, x, label, x0, x1, anchor, row });
  }
  const rows = rowEnds.length;
  const top = 14 + rows * ROW_HEIGHT;
  const plot = { left, right, top, bottom: Math.max(bottom, top + 40) };

  const yOf = (v: number) => plot.top + (1 - (v - yLo) / (yHi - yLo)) * (plot.bottom - plot.top);

  const buildLine = (id: string, points: Point[], emphasised: boolean): LineLayout => {
    const sorted = [...points].sort((a, b) => a.year - b.year);
    const runs: PointLayout[][] = [];
    let current: PointLayout[] | null = null;
    const all: PointLayout[] = [];
    for (const p of sorted) {
      if (!known(p)) {
        current = null;
        continue;
      }
      const pl: PointLayout = { year: p.year, value: p.value, x: xOf(p.year), y: yOf(p.value) };
      all.push(pl);
      if (current === null) {
        current = [];
        runs.push(current);
      }
      current.push(pl);
    }
    return {
      id,
      emphasis: emphasised,
      segments: runs.filter((r) => r.length > 1).map((r) => r.map((q, i) => `${i === 0 ? 'M' : 'L'}${fmt(q.x)},${fmt(q.y)}`).join(' ')),
      dots: runs.filter((r) => r.length === 1).map((r) => r[0]!),
      points: all,
    };
  };

  const empty = !hasNumbers;
  const lines = ids.map((id) => buildLine(id, input.lines[id] ?? [], id === input.emphasis));
  const median = input.median.length > 0 ? buildLine(MEDIAN_ID, input.median, false) : null;

  const moeBars: MoeBar[] = [];
  for (const e of entities) {
    if (e.id === MEDIAN_ID) continue;
    for (const p of [...e.points].sort((a, b) => a.year - b.year)) {
      if (!known(p)) continue;
      const b = barEnds(p);
      if (!b) continue;
      moeBars.push({ id: e.id, year: p.year, x: xOf(p.year), yTop: yOf(b.hi), yBottom: yOf(b.lo), lo: b.lo, hi: b.hi });
    }
  }

  const ends = [...lines, ...(median ? [median] : [])]
    .filter((l) => l.points.length > 0)
    .map((l) => {
      const last = l.points[l.points.length - 1]!;
      return { id: l.id, x: last.x + 8, pointY: last.y };
    });

  const reference = unit === 'index' ? { value: 1, y: yOf(1), label: formatTick('index', 1, tickStep) } : null;

  return {
    width,
    height,
    unit,
    plot,
    empty,
    emptyMessage: empty ? EMPTY_MESSAGE : null,
    xDomain,
    xTicks: empty || xDomain === null ? [] : yearTicks(xDomain[0], xDomain[1]).map((year) => ({ year, x: xOf(year) })),
    yDomain: [yLo, yHi],
    yTicks: ticks.map((value) => ({ value, y: yOf(value), label: formatTick(unit, value, tickStep) })),
    reference,
    lines,
    median,
    moeBars,
    markers: empty
      ? []
      : placed.map((p) => ({
          kind: p.e.kind,
          year: p.e.year,
          x: p.x,
          label: p.label,
          row: p.row,
          labelX: p.anchor === 'start' ? p.x + 4 : p.x - 4,
          labelY: 10 + p.row * ROW_HEIGHT,
          anchor: p.anchor,
        })),
    droppedEvents: empty ? events : droppedEvents,
    endLabels: spreadLabels(ends, plot.top, plot.bottom),
    gaps,
  };
}

// ------------------------------------------------------------------- table

export interface TableData {
  years: number[];
  /** Column ids: the heavy line first, then the others by id, then the median. */
  ids: string[];
  /** cells[row][column], in the order of `years` and `ids`. */
  cells: string[][];
}

/** The same numbers as a plain table, for screen readers and anyone who wants the figures. */
export function tableRows(input: { lines: Record<string, Point[]>; median: Point[]; emphasis?: string }, unit: Unit): TableData {
  const ids = orderedIds(input.lines, input.emphasis ?? '');
  const columns: { id: string; byYear: Map<number, Point> }[] = ids.map((id) => ({ id, byYear: new Map((input.lines[id] ?? []).map((p) => [p.year, p])) }));
  if (input.median.length > 0) columns.push({ id: MEDIAN_ID, byYear: new Map(input.median.map((p) => [p.year, p])) });
  const years = [...new Set(columns.flatMap((c) => [...c.byYear.keys()]))].sort((a, b) => a - b);
  const cell = (p: Point | undefined): string => {
    if (!p || !known(p)) return p?.gap_reason ? `No number: ${p.gap_reason.replace(/_/g, ' ')}` : 'No number';
    const base = formatValue(unit, p.value);
    return goodMoe(p.moe) ? `${base} (plus or minus ${formatValue(unit, p.moe)})` : base;
  };
  return { years, ids: columns.map((c) => c.id), cells: years.map((y) => columns.map((c) => cell(c.byYear.get(y)))) };
}
