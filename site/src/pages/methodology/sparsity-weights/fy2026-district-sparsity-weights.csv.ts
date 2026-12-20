/**
 * /methodology/sparsity-weights/fy2026-district-sparsity-weights.csv: the
 * district table as a download. Written once at build time from the same data
 * and helpers as the table.
 */
import registry from '../../../generated/registry.json';
import data from '../../../generated/sparsity-weights.json';
import { entityLabel } from '../../../lib/display';
import { sparsityWeightsCsv } from '../../../lib/sparsity-weights-csv.ts';
import type { WeightRowData } from '../../../lib/sparsity-weights.ts';

export function GET(): Response {
  const entities = registry.entities as { slug: string; name: string }[];
  const rows = (data as unknown as { rows: WeightRowData[] }).rows;
  const csv = sparsityWeightsCsv(rows, (slug) => entityLabel(slug, entities));
  return new Response(csv, { headers: { 'Content-Type': 'text/csv; charset=utf-8' } });
}
