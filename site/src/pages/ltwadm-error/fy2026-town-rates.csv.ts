/**
 * /ltwadm-error/fy2026-town-rates.csv: the FY2026 town table as a download.
 * Written once at build time from the same data and helpers as the table.
 */
import registry from '../../generated/registry.json';
import data from '../../generated/ltwadm-correction.json';
import { entityLabel } from '../../lib/display';
import { ltwadmCsv, type CsvDistrict, type CsvTown } from '../../lib/ltwadm-csv.ts';

export function GET(): Response {
  const entities = registry.entities as { slug: string; name: string }[];
  const d = data as unknown as { statewide: { pct_change: number | null }; towns: CsvTown[]; districts: CsvDistrict[] };
  const csv = ltwadmCsv(d.towns, d.districts, d.statewide.pct_change, (slug) => entityLabel(slug, entities));
  return new Response(csv, { headers: { 'Content-Type': 'text/csv; charset=utf-8' } });
}
