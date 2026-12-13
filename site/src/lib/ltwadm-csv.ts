/**
 * The FY2026 town table as a CSV a reader can download from /ltwadm-error/.
 * One line per town, in the table's own order (SU, then district, then town),
 * built from the same helpers as the table so every figure matches the page:
 * displayRates for the three rates (State rate + change = two-year rate, to the
 * ten-thousandth), countCell's rule for the district count, and the page's own
 * words in the note column. A figure we do not have is an empty field, never 0.
 */
import { NO_FIGURE_NOTE, displayRates, rateFlag, type DistrictCopy, type TownCopy } from './ltwadm-copy.ts';
import { tableGroups } from './ltwadm-groups.ts';

export interface CsvTown extends TownCopy {
  entity: string;
  su: string;
  districts: string[];
  change_per_100k: number | null;
  caveat: string | null;
  reason: string | null;
}
export interface CsvDistrict extends DistrictCopy {
  entity: string;
  su: string;
}

export const LTWADM_CSV_COLUMNS = [
  'supervisory_union',
  'district',
  'town',
  'rate_state_set',
  'rate_with_two_year_average',
  'change_per_100',
  'change_per_100000',
  'district_count_change_pct',
  'statewide_count_change_pct',
  'our_rebuild_off',
  'note',
] as const;

/** One CSV field: quoted when it holds a comma, a quote or a line break; null is empty. */
export function csvField(v: string | number | null | undefined): string {
  if (v === null || v === undefined) return '';
  const s = String(v);
  return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

const fixed = (n: number | null | undefined, digits: number) => (n === null || n === undefined ? '' : n.toFixed(digits));

export function ltwadmCsv(
  towns: readonly CsvTown[],
  districts: readonly CsvDistrict[],
  statewidePct: number | null,
  name: (slug: string) => string,
): string {
  const lines = [LTWADM_CSV_COLUMNS.join(',')];
  for (const g of tableGroups(towns, districts, name)) {
    for (const d of g.districts) {
      for (const t of d.towns) {
        const shown = displayRates(t);
        const notes: string[] = [];
        if (t.change === null && t.reason) notes.push(NO_FIGURE_NOTE);
        const flag = rateFlag(t);
        if (flag) notes.push(flag);
        if (t.caveat) notes.push(t.caveat);
        if (t.blended) notes.push(`This town's rate mixes two districts: ${t.districts.map(name).join(' and ')}. We kept AOE's own split between them.`);
        const countPct = t.change === null || t.blended ? null : (d.info?.pct_change ?? null);
        const row = [
          name(g.su),
          t.districts.map(name).join('; '),
          name(t.entity),
          shown ? (shown.published_n / 1e4).toFixed(4) : fixed(t.published_billed, 4),
          shown ? (shown.two_year_n / 1e4).toFixed(4) : '',
          shown ? (shown.change_n / 1e4).toFixed(4) : '',
          fixed(t.change_per_100k, 2),
          fixed(countPct, 2),
          fixed(statewidePct, 2),
          t.rebuild_off ? 'yes' : 'no',
          notes.join(' '),
        ];
        lines.push(row.map(csvField).join(','));
      }
    }
  }
  return lines.join('\n') + '\n';
}
