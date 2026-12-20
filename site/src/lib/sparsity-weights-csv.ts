/**
 * /methodology/sparsity-weights/fy2026-district-sparsity-weights.csv: the
 * table as a download. Same rows, same order and same digits as the page
 * (`displayRows`); population without the thousands comma so a spreadsheet
 * reads it as a number.
 */
import { csvField } from './csv.ts';
import { displayRows, type WeightRowData } from './sparsity-weights.ts';

export const SPARSITY_CSV_COLUMNS = [
  'district',
  'towns',
  'people_july_1_2023',
  'land_sq_mi',
  'water_sq_mi',
  'people_per_sq_mi_land_only',
  'weight_land_only',
  'people_per_sq_mi_land_and_water',
  'weight_land_and_water',
  'weight_the_state_used',
  'differs',
  'note',
] as const;

export function sparsityWeightsCsv(rows: readonly WeightRowData[], name: (slug: string) => string): string {
  const lines = [SPARSITY_CSV_COLUMNS.join(',')];
  for (const r of displayRows(rows, name)) {
    lines.push(
      [
        r.district,
        r.towns,
        r.populationPlain,
        r.land,
        r.water,
        r.densityLand,
        r.weightLand,
        r.densityWater,
        r.weightWater,
        r.weightState,
        r.differs ? 'yes' : 'no',
        r.note,
      ]
        .map(csvField)
        .join(','),
    );
  }
  return lines.join('\n') + '\n';
}
