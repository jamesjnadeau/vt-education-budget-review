/**
 * Turns the committed economics analysis (`derived/economics/series.yaml`) and
 * the closure registry (`registry/school-closures.yaml`) into the one JSON file
 * the /economics/ pages are built from (`site/src/generated/economics.json`).
 *
 * The launch gate lives here, in one place. The section is `published` only when
 * at least three cases are approved (in the series file AND in the registry,
 * where a `rejected` case stays rejected) and every measure of every one of them
 * has at least one number in the case's own line. When it is not published the
 * result carries no cases, no recent closures and no sources at all, so nothing
 * can leak into a page, a link or a route.
 *
 * Choices made for the pages, on purpose:
 * - Percent shares (0 to 100 in the series file) become fractions (0 to 1) with
 *   their margins, because the chart draws a `share` as a fraction. Changes stay
 *   in percentage points, as the series file says them.
 * - The poverty rate is a percent too, so it is drawn as a share.
 * - Business measures stay counts. Nothing here writes a percent sign for them.
 * - A gap's reason is cut to its first plain sentence (the series file keeps the
 *   long contributor wording).
 * - Cases come out in alphabetical order of their label. None is first.
 * - Output order never depends on the order of the input.
 */

// ---------------------------------------------------------------- series file

export type SeriesUnit = 'count' | 'share' | 'dollars' | 'index' | 'rate';

export interface SeriesPoint {
  year: number;
  value: number | null;
  moe?: number | null;
  gap_reason?: string | null;
  [extra: string]: unknown;
}

export interface SeriesChange {
  subject: string;
  label: string;
  y0: number | null;
  y1: number | null;
  case_change: number | null;
  comparison_median_change: number | null;
  comparison_n: number;
  difference: number | null;
  kind: 'change' | 'cant_tell' | 'not_enough';
  reading: string;
}

export interface SeriesMeasure {
  title: string;
  group: string;
  unit: SeriesUnit;
  unit_label: string;
  precision: string;
  survey: boolean;
  x_range: { first: number | null; last: number | null };
  source_keys: string[];
  notes: string[];
  case_line: string | null;
  lines: Record<string, SeriesPoint[]>;
  parts: Record<string, SeriesPoint[]>;
  comparison_median: { year: number; value: number | null; n?: number }[];
  changes: SeriesChange[];
  reading: string;
  has_values: { case: boolean; comparison_towns: number };
}

export interface SeriesEvent {
  kind: string;
  year: number;
  label?: string;
  school_year?: string;
}

export interface SeriesComparisonDetail {
  entity: string;
  name: string;
  rank: number;
  distance: number;
  selection: string;
  replaces?: string;
  school_evidence: { status: string };
  pool_check: { warning: boolean; ratio_2000?: number; ratio_2020?: number };
}

/** A town the user took out of a case's comparisons. Nothing took its place. */
export interface SeriesRemoved {
  entity: string;
  name: string;
  rank: number;
  distance: number;
  selection: 'user_removal';
  picked_by: 'distance' | 'user_override';
  replaces?: string;
  reason: string;
  decided_by: string;
  decided_on: string;
  pool_check: { warning: boolean; ratio_2000?: number; ratio_2020?: number | null };
}

export interface SeriesWindow {
  before_start?: number;
  closure: number;
  closure_vote?: number;
  merger_effective: number | null;
  town_alone_end: number;
  town_alone_last_year: number;
  latest_data_year: number;
}

export interface SeriesCase {
  town: string;
  case_id?: string;
  label: string;
  towns: string[];
  status: string;
  names: Record<string, string>;
  comparisons: string[];
  comparison_details: SeriesComparisonDetail[];
  /** Towns the user took out of this case's comparisons (never replaced). Empty when none. */
  removed: SeriesRemoved[];
  pool_check_warnings: string[];
  comparison_window: { first_year: number; last_year: number };
  events: SeriesEvent[];
  window: SeriesWindow;
  measures: Record<string, SeriesMeasure>;
}

export interface SeriesDoc {
  schema_version: string;
  method: { k_min?: number; first_year?: number; [k: string]: unknown };
  groups: { id: string; title: string }[];
  measure_order: string[];
  cases: SeriesCase[];
}

// ------------------------------------------------------------ closure registry

export interface Citation {
  url: string;
  title: string;
  page: string | null;
  retrieved?: string;
}

export interface ClosureCase {
  town: string;
  joined_with?: string[];
  label?: string;
  school: string;
  closure_vote: { year: number; date?: string; citation: Citation };
  last_year_open: string;
  last_year_open_citation?: Citation;
  merger: null | {
    vote: { year: number; date?: string; citation: Citation };
    effective_fy: number;
    citation: Citation;
  };
  status: string;
  [extra: string]: unknown;
}

export interface ClosuresDoc {
  schema_version?: string;
  cases: ClosureCase[];
  recent_closures: { town: string; school: string; year: number; citation?: Citation; notes?: string }[];
}

// ------------------------------------------------------------------- the output

/** One source, as the page's source line shows it. */
export interface SourceRef {
  key: string;
  publisher: string;
  document: string;
  date: string;
  url: string;
}

/** Facts about what each source covers, read from the warehouse files (the method page says them). */
export interface MethodFacts {
  sos: {
    file_made: string;
    entity: { formed: [number, number]; ended: [number, number] };
    assumed_name: { formed: [number, number]; ended: [number, number] };
    entity_placed: number;
    entity_unplaced: number;
    assumed_name_placed: number;
    assumed_name_unplaced: number;
  };
  zbp: { first_year: number; last_year: number; min_land_share: number };
  dol: { first_year: number; last_year: number };
  acs: { first_vintage: number; latest_vintage: number };
}

export type ChartUnit = 'count' | 'share' | 'dollars' | 'index' | 'rate';

export interface PagePoint {
  year: number;
  value: number | null;
  moe: number | null;
  gap_reason?: string;
}

export interface PageChange {
  label: string;
  entity: string;
  y0: number | null;
  y1: number | null;
  case_change: number | null;
  comparison_median_change: number | null;
  comparison_n: number;
  difference: number | null;
  kind: 'change' | 'cant_tell' | 'not_enough';
  /** The one-sentence reading for this subject alone. */
  reading: string;
}

export interface MeasurePage {
  id: string;
  title: string;
  unit: ChartUnit;
  unit_label: string;
  /** How a change in this measure is written: percentage points, a count, dollars, or index points. */
  change_unit: 'points' | 'count' | 'dollars' | 'index';
  precision: string;
  survey: boolean;
  source_keys: string[];
  case_line: string | null;
  /** True when the case line is a rough combined figure with no margin of error (a combined median income). */
  rough: boolean;
  lines: Record<string, PagePoint[]>;
  parts: Record<string, PagePoint[]>;
  median: { year: number; value: number | null; moe: null }[];
  changes: PageChange[];
  reading: string;
}

export interface ComparisonPage {
  entity: string;
  name: string;
  rank: number;
  distance: number;
  selection: string;
  replaces_name: string | null;
  school_evidence: string;
  size_warning: boolean;
  ratio_2000: number | null;
  ratio_2020: number | null;
}

/**
 * A town the user took out of a case's comparisons. It is not drawn on any chart and no town replaced it; the
 * method page and the town page say so. `replaces_name` is the town an earlier swap had put this one in place of
 * (that town stays out too).
 */
export interface RemovedPage {
  entity: string;
  name: string;
  rank: number;
  distance: number;
  picked_by: 'distance' | 'user_override';
  replaces_name: string | null;
  decided_on: string;
  size_warning: boolean;
  ratio_2000: number | null;
  ratio_2020: number | null;
}

export interface CasePage {
  slug: string;
  entity: string;
  label: string;
  school: string;
  towns: { entity: string; name: string }[];
  combined: boolean;
  names: Record<string, string>;
  dates: {
    closure_vote: { year: number; date: string | null };
    last_year_open: string;
    merger_vote: { year: number; date: string | null } | null;
    merger_effective_fy: number | null;
    citations: { label: string; title: string; url: string; page: string | null }[];
  };
  events: { kind: string; year: number; label?: string }[];
  window: { closure: number; merger_effective: number | null; town_alone_last_year: number; latest_data_year: number; comparison_first_year: number; comparison_last_year: number };
  comparisons: ComparisonPage[];
  removed: RemovedPage[];
  groups: { id: string; title: string; measures: MeasurePage[] }[];
}

export interface RecentClosure {
  slug: string;
  name: string;
  school: string;
  year: number;
}

export interface EconomicsPublication {
  published: boolean;
  gate: { needed: number; approved: number; incomplete: { case: string; measures: string[] }[] };
  cases: CasePage[];
  recent_closures: RecentClosure[];
  sources: SourceRef[];
  method: {
    k_min: number;
    first_year: number;
    latest_data_year: number;
    act127_year: number | null;
    /** The last fiscal year with a school tax index (the state's base rate is held no later). */
    tax_index_last_year: number | null;
    coverage: MethodFacts | null;
  } | null;
}

export interface BuildOptions {
  sources?: SourceRef[];
  coverage?: MethodFacts | null;
  /** Names for towns that are not in the series file (recent closures, towns a comparison replaced). Keyed by registry slug. */
  townNames?: Record<string, string>;
}

/** Cases the section needs before anything is shown (user decision, 2026-12-05). */
export const GATE_MIN_CASES = 3;

// ---------------------------------------------------------------------- helpers

const slugOf = (entity: string) => entity.replace(/^town\//, '');

function capitalise(slug: string): string {
  return slug
    .split('-')
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
    .join(' ');
}

const hasNumber = (p: SeriesPoint) => typeof p.value === 'number' && Number.isFinite(p.value);

/** The case's own numbers: its combined line, or (with no combined line) the lines of its towns. */
function caseOwnLines(m: SeriesMeasure): SeriesPoint[][] {
  if (m.case_line !== null && m.lines[m.case_line]) return [m.lines[m.case_line]!];
  return Object.values(m.parts);
}

export function measureHasValues(m: SeriesMeasure | undefined): boolean {
  if (!m) return false;
  // The file's own flag and the numbers must agree. Either one alone is not enough.
  return m.has_values?.case === true && caseOwnLines(m).some((line) => line.some(hasNumber));
}

/**
 * Gap reasons the series file words for contributors, in plain words for a
 * caption. The first one that matches wins; a reason that matches none is cut to
 * its first sentence.
 */
const PLAIN_REASONS: [RegExp, (m: RegExpExecArray) => string][] = [
  [/^Read three times/, () => 'The printed figures for this year do not add up, so we show no number'],
  [/^ACS five-year estimates held here run from the period ending (\d{4}) to the one ending (\d{4})/, (m) => `Survey estimates are held only for the five-year periods that end ${m[1]} through ${m[2]}`],
  [/^The Secretary of State file covers (formed|ended) counts for (\d{4}) to (\d{4}) only/, (m) => `We count registrations ${m[1] === 'formed' ? 'started' : 'ended'} only from ${m[2]} to ${m[3]}`],
  [/^The Tax Department annual reports held here start with FY(\d{4})/, (m) => `Tax Department reports start with fiscal year ${m[1]}`],
  [/^No statewide base rate is held for FY\d{4}/, () => "We do not hold the state's base rate for these years, so there is no tax index"],
  [/^Outside the years ZIP Code Business Patterns covers \((\d{4}) to (\d{4})\)/, (m) => `ZIP Code Business Patterns covers only ${m[1]} to ${m[2]}`],
  [/^AOE spending per equalized pupil is held from FY(\d{4}) on/, (m) => `School spending per pupil is held from fiscal year ${m[1]} on`],
  [/^No AOE spending per equalized pupil is held for this year/, () => 'We hold no school spending figure for this year'],
  [/^No AOE spending figure for this town and year/, () => 'No school spending figure for this town and year'],
  [/^No AOE spending-per-equalized-pupil workbook was found for FY(\d{4})/, (m) => `The Agency of Education has no spending-per-pupil file for fiscal year ${m[1]}`],
  [/^The AOE workbook .* has no town-school-district row/, () => 'The Agency of Education file has no row for this town that year (its pupils belong to a union or other district, or the town is not listed)'],
  [/^No income brackets for .* in the \d{4} period/, () => 'No income-range counts for this period, and we never mix periods'],
  [/^ZIP Code Business Patterns has no row for ZIP (\d+) in \d{4}/, (m) => `ZIP Code Business Patterns has no row for ZIP ${m[1]} that year`],
];

function plainSentence(text: string): string {
  for (const [re, make] of PLAIN_REASONS) {
    const m = re.exec(text);
    if (m) return make(m);
  }
  const first = /^(.*?\.)(?:\s|$)/.exec(text)?.[1] ?? text;
  return first.replace(/\.$/, '');
}

/**
 * A gap's reason in one plain phrase, with no closing period (the caption adds
 * its own). The series file keeps the long wording for contributors; a reason
 * that two towns of a combined case both give is said once.
 */
export function plainGapReason(reason: string | null | undefined): string | undefined {
  if (!reason) return undefined;
  const parts = reason.split('; ').map((p) => {
    const m = /^([A-Z][A-Za-z -]+): (.*)$/.exec(p);
    return { who: m ? m[1]! : null, text: plainSentence(m ? m[2]! : p) };
  });
  const texts = [...new Set(parts.map((p) => p.text))];
  if (texts.length === 1) return texts[0];
  return parts.map((p) => (p.who ? `${p.who}: ${p.text}` : p.text)).join('; ');
}

const round = (n: number, places: number) => {
  const f = 10 ** places;
  return Math.round(n * f) / f;
};

function chartUnitOf(m: SeriesMeasure): { unit: ChartUnit; percent: boolean } {
  if (m.unit === 'share') return { unit: 'share', percent: true };
  // The poverty rate is in percent too; draw it as a share so it reads as a percent.
  if (m.unit === 'rate' && m.unit_label === 'percentage points') return { unit: 'share', percent: true };
  // A Gini index is a number from 0 to 1, not an index against the state; the chart's 'rate' has no 1.00 line.
  if (m.unit === 'index' && m.unit_label === 'Gini points') return { unit: 'rate', percent: false };
  if (m.unit === 'rate') throw new Error(`Measure with unit "rate" and label "${m.unit_label}" has no chart unit.`);
  return { unit: m.unit, percent: false };
}

function pagePoints(points: SeriesPoint[], percent: boolean): PagePoint[] {
  return points.map((p) => {
    const value = hasNumber(p) ? (percent ? round((p.value as number) / 100, 8) : round(p.value as number, 6)) : null;
    const moe = typeof p.moe === 'number' && Number.isFinite(p.moe) ? (percent ? round(p.moe / 100, 8) : round(p.moe, 6)) : null;
    const out: PagePoint = { year: p.year, value, moe };
    if (value === null) {
      const why = plainGapReason(p.gap_reason);
      if (why) out.gap_reason = why;
    }
    return out;
  });
}

function pageLines(lines: Record<string, SeriesPoint[]>, percent: boolean): Record<string, PagePoint[]> {
  return Object.fromEntries(Object.entries(lines).map(([id, pts]) => [id, pagePoints(pts, percent)]));
}

function changeUnit(m: SeriesMeasure, percent: boolean): MeasurePage['change_unit'] {
  if (percent) return 'points';
  if (m.unit === 'dollars') return 'dollars';
  if (m.unit === 'index') return 'index';
  return 'count';
}

function measurePage(id: string, m: SeriesMeasure): MeasurePage {
  const { unit, percent } = chartUnitOf(m);
  const caseLine = m.case_line !== null ? m.lines[m.case_line] : undefined;
  return {
    id,
    title: m.title,
    unit,
    unit_label: m.unit_label,
    change_unit: changeUnit(m, percent),
    precision: m.precision,
    survey: m.survey,
    source_keys: [...m.source_keys],
    case_line: m.case_line,
    rough: Boolean(caseLine?.some((p) => p['rough'] === true)),
    lines: pageLines(m.lines, percent),
    parts: pageLines(m.parts, percent),
    median: m.comparison_median.map((p) => ({
      year: p.year,
      value: typeof p.value === 'number' && Number.isFinite(p.value) ? (percent ? round(p.value / 100, 8) : round(p.value, 6)) : null,
      moe: null,
    })),
    changes: m.changes.map((c) => ({
      label: c.label,
      entity: c.subject,
      y0: c.y0,
      y1: c.y1,
      case_change: c.case_change,
      comparison_median_change: c.comparison_median_change,
      comparison_n: c.comparison_n,
      difference: c.difference,
      kind: c.kind,
      reading: c.reading,
    })),
    reading: m.reading,
  };
}

function casePage(
  sc: SeriesCase,
  reg: ClosureCase,
  order: string[],
  groups: { id: string; title: string }[],
  townNames: Record<string, string>,
): CasePage {
  const nameOf = (entity: string) => sc.names[entity] ?? townNames[entity] ?? capitalise(slugOf(entity));
  const ids = [...order.filter((id) => sc.measures[id]), ...Object.keys(sc.measures).filter((id) => !order.includes(id)).sort()];
  const pages = ids.map((id) => measurePage(id, sc.measures[id]!));
  const groupPages = groups
    .map((g) => ({ id: g.id, title: g.title, measures: pages.filter((p) => sc.measures[p.id]!.group === g.id) }))
    .filter((g) => g.measures.length > 0);

  const citations: CasePage['dates']['citations'] = [
    { label: 'Vote to close the school', ...pickCitation(reg.closure_vote.citation) },
  ];
  if (reg.last_year_open_citation) citations.push({ label: 'Last school year the school was open', ...pickCitation(reg.last_year_open_citation) });
  if (reg.merger) {
    citations.push({ label: 'Vote to join a union school district', ...pickCitation(reg.merger.vote.citation) });
    citations.push({ label: 'Union school district starts', ...pickCitation(reg.merger.citation) });
  }

  return {
    slug: slugOf(sc.town),
    entity: sc.town,
    label: sc.label,
    school: reg.school,
    towns: sc.towns.map((entity) => ({ entity, name: nameOf(entity) })),
    combined: sc.towns.length > 1,
    names: { ...sc.names },
    dates: {
      closure_vote: { year: reg.closure_vote.year, date: reg.closure_vote.date ?? null },
      last_year_open: reg.last_year_open,
      merger_vote: reg.merger ? { year: reg.merger.vote.year, date: reg.merger.vote.date ?? null } : null,
      merger_effective_fy: reg.merger ? reg.merger.effective_fy : null,
      citations,
    },
    events: sc.events.map((e) => ({ kind: e.kind, year: e.year, ...(e.label ? { label: e.label } : {}) })),
    window: {
      closure: sc.window.closure,
      merger_effective: sc.window.merger_effective,
      town_alone_last_year: sc.window.town_alone_last_year,
      latest_data_year: sc.window.latest_data_year,
      comparison_first_year: sc.comparison_window.first_year,
      comparison_last_year: sc.comparison_window.last_year,
    },
    comparisons: sc.comparison_details.map((d) => ({
      entity: d.entity,
      name: d.name,
      rank: d.rank,
      distance: d.distance,
      selection: d.selection,
      replaces_name: d.replaces ? townNames[d.replaces] ?? capitalise(slugOf(d.replaces)) : null,
      school_evidence: d.school_evidence.status,
      size_warning: d.pool_check.warning,
      ratio_2000: d.pool_check.ratio_2000 ?? null,
      ratio_2020: d.pool_check.ratio_2020 ?? null,
    })),
    removed: sc.removed.map((r) => ({
      entity: r.entity,
      name: r.name,
      rank: r.rank,
      distance: r.distance,
      picked_by: r.picked_by,
      replaces_name: r.replaces ? townNames[r.replaces] ?? capitalise(slugOf(r.replaces)) : null,
      decided_on: r.decided_on,
      size_warning: r.pool_check.warning,
      ratio_2000: r.pool_check.ratio_2000 ?? null,
      ratio_2020: r.pool_check.ratio_2020 ?? null,
    })),
    groups: groupPages,
  };
}

/**
 * A citation as the page shows it: the document's title and where in it. A
 * quoted phrase in a title is dropped (the pages carry no quotes), and a page
 * the title already names, or a long note about a page, is dropped too.
 */
function pickCitation(c: Citation) {
  const title = c.title
    .replace(/\s*\((?:[^()]*["\u201c])[^()]*\)/g, '')
    .replace(/\s+/g, ' ')
    .trim();
  const raw = (c.page ?? '').trim();
  const page = raw === '' || title.includes(raw) || raw.length > 30 ? null : /^\d+$/.test(raw) ? `page ${raw}` : raw;
  return { title, url: c.url, page };
}

function lastTaxYear(cases: SeriesCase[]): number | null {
  let last: number | null = null;
  for (const c of cases) {
    const m = c.measures['tax_homestead_rel'];
    if (!m) continue;
    for (const line of [...Object.values(m.lines), ...Object.values(m.parts)])
      for (const p of line) if (hasNumber(p) && (last === null || p.year > last)) last = p.year;
  }
  return last;
}

// -------------------------------------------------------------------- the build

export function buildEconomics(series: SeriesDoc, closures: ClosuresDoc, options: BuildOptions = {}): EconomicsPublication {
  const townNames = options.townNames ?? {};
  const registry = new Map(closures.cases.map((c) => [c.town, c]));

  // A case counts when the series file AND the registry both say approved. A
  // rejected case (Guildhall) is rejected in the registry, so it never counts and
  // is never published, whatever an older series file says.
  const eligible = series.cases
    .filter((c) => c.status === 'approved' && registry.get(c.town)?.status === 'approved')
    .sort((a, b) => a.label.localeCompare(b.label) || a.town.localeCompare(b.town));

  const incomplete = eligible
    .map((c) => {
      const ids = [...new Set([...series.measure_order, ...Object.keys(c.measures)])];
      return { case: slugOf(c.town), measures: ids.filter((id) => !measureHasValues(c.measures[id])) };
    })
    .filter((x) => x.measures.length > 0);

  const gate = { needed: GATE_MIN_CASES, approved: eligible.length, incomplete };
  const published = eligible.length >= GATE_MIN_CASES && incomplete.length === 0;

  if (!published) return { published: false, gate, cases: [], recent_closures: [], sources: [], method: null };

  const cases = eligible.map((c) => casePage(c, registry.get(c.town)!, series.measure_order, series.groups, townNames));
  const recent: RecentClosure[] = closures.recent_closures
    .map((r) => ({ slug: slugOf(r.town), name: townNames[r.town] ?? capitalise(slugOf(r.town)), school: r.school, year: r.year }))
    .sort((a, b) => a.year - b.year || a.slug.localeCompare(b.slug));

  const usedKeys = new Set(cases.flatMap((c) => c.groups.flatMap((g) => g.measures.flatMap((m) => m.source_keys))));
  const sources = (options.sources ?? []).filter((s) => usedKeys.has(s.key)).sort((a, b) => a.key.localeCompare(b.key));
  const act127 = eligible.flatMap((c) => c.events).find((e) => e.kind === 'act127');

  return {
    published: true,
    gate,
    cases,
    recent_closures: recent,
    sources,
    method: {
      k_min: series.method.k_min ?? 3,
      first_year: series.method.first_year ?? 2000,
      latest_data_year: Math.max(...eligible.map((c) => c.window.latest_data_year)),
      act127_year: act127 ? act127.year : null,
      tax_index_last_year: lastTaxYear(eligible),
      coverage: options.coverage ?? null,
    },
  };
}
