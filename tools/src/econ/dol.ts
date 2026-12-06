/**
 * Vermont Department of Labor QCEW (Quarterly Census of Employment and Wages)
 * by town: covered establishments, employment and wages, 2000 onward.
 *
 * The Department publishes three Excel workbooks (towns A-G, H-R, S-W) with one
 * sheet each, one row per town, period, ownership and industry. This module
 * reads the annual, all-industries rows.
 *
 * WHAT IS A GAP
 *
 *  - A town with no row in any workbook is absent from the output (and named
 *    in `towns_without_rows`). The workbooks name 248 areas; Vermont has more
 *    than that, and nothing says why the rest are missing.
 *  - A town with no row for a year has no entry for that year; the year is
 *    listed in `missing_years`. It is not 0.
 *  - A cell that is blank or holds a non-numeric marker such as "(D)" or "*" is
 *    null with a reason. The workbooks examined hold no such cell, but the
 *    parser does not assume that stays true.
 *
 * Employment is the annual average of monthly employment. Wages are total
 * annual wages in nominal dollars. The top-level figures are for Total Covered
 * (private plus government); the Private figures are carried alongside because
 * a school's staff are local-government employees, and a closure shows up in
 * one and not the other.
 *
 * QCEW counts every employer covered by Vermont unemployment insurance, so it
 * is a different count from ZIP Code Business Patterns and the two must not
 * share a chart.
 */

export type Cell = string | number | Date | boolean | null | undefined;

export class QcewParseError extends Error {}

export interface QcewRecord {
  readonly area: string;
  readonly year: number;
  readonly ownership: string;
  readonly establishments: number | null;
  readonly employment: number | null;
  readonly totalWages: number | null;
  /** Why a field above is null. Empty when every cell was a number. */
  readonly gaps: Partial<Record<'establishments' | 'employment' | 'totalWages', string>>;
}

const COLUMNS = [
  'period_type',
  'yr',
  'area',
  'ownership',
  'industry_code',
  'establishment',
  'average_employment',
  'total_wage',
] as const;

function measure(raw: Cell): { value: number | null; reason?: string } {
  if (typeof raw === 'number' && Number.isFinite(raw)) return { value: raw };
  if (raw === null || raw === undefined) return { value: null, reason: 'blank in the source workbook' };
  if (typeof raw === 'string') {
    const s = raw.trim();
    if (s === '') return { value: null, reason: 'blank in the source workbook' };
    if (/^-?\d[\d,]*(\.\d+)?$/.test(s)) return { value: Number(s.replace(/,/g, '')) };
    return { value: null, reason: `suppressed by the Department (the cell reads "${s}")` };
  }
  return { value: null, reason: 'not a number in the source workbook' };
}

/**
 * Annual, all-industries rows of one workbook sheet (row 0 is the header).
 * Columns are found by name. Quarterly rows and industry detail are dropped.
 */
export function parseQcewSheet(rows: readonly (readonly Cell[])[]): QcewRecord[] {
  const header = (rows[0] ?? []).map((h) => String(h ?? '').trim());
  const at: Record<string, number> = {};
  for (const name of COLUMNS) {
    const i = header.indexOf(name);
    if (i < 0) {
      throw new QcewParseError(
        `The QCEW sheet has no ${name} column. Columns present: ${header.join(', ')}.`,
      );
    }
    at[name] = i;
  }

  const out: QcewRecord[] = [];
  for (const r of rows.slice(1)) {
    if (r[at['period_type'] as number] !== 'Annual') continue;
    if (Number(r[at['industry_code'] as number]) !== 10) continue;
    const year = Number(r[at['yr'] as number]);
    if (!Number.isInteger(year)) continue;
    const est = measure(r[at['establishment'] as number]);
    const emp = measure(r[at['average_employment'] as number]);
    const wage = measure(r[at['total_wage'] as number]);
    const gaps: QcewRecord['gaps'] = {};
    if (est.reason) (gaps as Record<string, string>)['establishments'] = est.reason;
    if (emp.reason) (gaps as Record<string, string>)['employment'] = emp.reason;
    if (wage.reason) (gaps as Record<string, string>)['totalWages'] = wage.reason;
    out.push({
      area: String(r[at['area'] as number] ?? '').trim(),
      year,
      ownership: String(r[at['ownership'] as number] ?? '').trim(),
      establishments: est.value,
      employment: emp.value,
      totalWages: wage.value,
      gaps,
    });
  }
  return out;
}

/**
 * Old spellings the Department may use for the three towns that changed theirs
 * (Ferrisburg -> Ferrisburgh, Alburg -> Alburgh, Enosburg -> Enosburgh). The
 * registry holds the current spelling.
 */
export const DOL_AREA_ALIASES: ReadonlyMap<string, string> = new Map([
  ['Ferrisburg town', 'Ferrisburgh town'],
  ['Alburg town', 'Alburgh town'],
  ['Enosburg town', 'Enosburgh town'],
]);

/**
 * DOL area name -> registry town, or null where nothing joins. `byName` maps
 * Census-style names ("Plymouth town") to registry towns.
 */
export function mapDolAreas(
  areas: readonly string[],
  byName: ReadonlyMap<string, string | null>,
): Map<string, string | null> {
  const out = new Map<string, string | null>();
  for (const a of areas) {
    out.set(a, byName.get(DOL_AREA_ALIASES.get(a) ?? a) ?? null);
  }
  return out;
}

export interface DolFigures {
  readonly establishments: number | null;
  readonly employment: number | null;
  readonly total_wages: number | null;
  readonly gaps?: Record<string, string>;
}

export interface DolYear extends DolFigures {
  readonly private?: DolFigures;
}

export interface DolTown {
  readonly entity: string;
  readonly area: string;
  readonly years: Record<string, DolYear>;
  /** Years in the covered range with no Total Covered row for this town. Gaps, not zeros. */
  readonly missing_years: number[];
}

export interface DolResult {
  readonly towns: DolTown[];
  /** Registry towns with no row anywhere in the workbooks. */
  readonly towns_without_rows: string[];
  /** DOL areas that join no registry town, by name. */
  readonly unmatched_areas: string[];
}

const GAP_FIELD: Record<string, string> = {
  establishments: 'establishments',
  employment: 'employment',
  totalWages: 'total_wages',
};

function figures(r: QcewRecord): DolFigures {
  const gaps: Record<string, string> = {};
  for (const [k, reason] of Object.entries(r.gaps)) gaps[GAP_FIELD[k] as string] = reason;
  return {
    establishments: r.establishments,
    employment: r.employment,
    total_wages: r.totalWages,
    ...(Object.keys(gaps).length > 0 ? { gaps } : {}),
  };
}

export function buildDolTowns(
  records: readonly QcewRecord[],
  areaEntity: ReadonlyMap<string, string | null>,
  registryTowns: readonly string[],
  range: { first: number; last: number },
): DolResult {
  const unmatched = new Set<string>();
  const byEntity = new Map<string, { area: string; rows: QcewRecord[] }>();
  for (const r of records) {
    const entity = areaEntity.get(r.area) ?? null;
    if (!entity) {
      unmatched.add(r.area);
      continue;
    }
    const slot = byEntity.get(entity) ?? { area: r.area, rows: [] };
    slot.rows.push(r);
    byEntity.set(entity, slot);
  }

  const towns: DolTown[] = [];
  for (const entity of [...byEntity.keys()].sort()) {
    const { area, rows } = byEntity.get(entity) as { area: string; rows: QcewRecord[] };
    const years: Record<string, DolYear> = {};
    const seen = new Set<string>();
    const byYear = new Map<number, { total?: QcewRecord; priv?: QcewRecord }>();
    for (const r of rows) {
      const key = `${r.year}|${r.ownership}`;
      if (r.ownership === 'Total Covered' || r.ownership === 'Private') {
        if (seen.has(key)) {
          throw new QcewParseError(
            `Two QCEW rows for ${entity} in ${r.year} (${r.ownership}). Two DOL areas join the same ` +
              `registry town; resolve the join instead of summing or picking one.`,
          );
        }
        seen.add(key);
        const slot = byYear.get(r.year) ?? {};
        if (r.ownership === 'Total Covered') slot.total = r;
        else slot.priv = r;
        byYear.set(r.year, slot);
      }
    }
    const missing: number[] = [];
    for (let y = range.first; y <= range.last; y += 1) {
      const slot = byYear.get(y);
      if (!slot?.total && !slot?.priv) {
        missing.push(y);
        continue;
      }
      const total: DolFigures = slot.total
        ? figures(slot.total)
        : {
            establishments: null,
            employment: null,
            total_wages: null,
            gaps: {
              establishments: 'no Total Covered row for this year',
              employment: 'no Total Covered row for this year',
              total_wages: 'no Total Covered row for this year',
            },
          };
      if (!slot.total) missing.push(y);
      years[String(y)] = { ...total, ...(slot.priv ? { private: figures(slot.priv) } : {}) };
    }
    towns.push({ entity, area, years, missing_years: missing.sort((a, b) => a - b) });
  }

  return {
    towns,
    towns_without_rows: registryTowns.filter((t) => !byEntity.has(t)).sort(),
    unmatched_areas: [...unmatched].sort(),
  };
}
