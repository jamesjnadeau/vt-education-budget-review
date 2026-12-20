import { describe, expect, it } from 'vitest';

import { isFetched } from '../../lfs.ts';
import { readAllSheetRows } from '../adm/xlsx.ts';
import { loadWeighting } from '../weighting/record.ts';
import { parseCensusPopEstimates } from './parse.ts';
import { SPARSITY_XLSX } from './record.ts';
import { municipalityFor, SPARSITY_TOWN_ALIASES, SPARSITY_VILLAGES } from './towns.ts';

// The spellings the AOE workbook uses (its Municipality column).
const NAMES = new Set([
  'Addison',
  'Barre City',
  'Barre Town',
  'Barton',
  'Bennington',
  'Bradford',
  "Avery's gore",
  'Essex',
  'Essex Junction',
  'Isle La Motte',
  'Mount Holly',
  'Mount Tabor',
  'Newbury',
  'Saint Albans City',
  'Saint Albans Town',
  'Saint George',
  'Saint Johnsbury',
  'Underhill',
  "Warren's gore",
]);

describe('municipalityFor', () => {
  it('maps St. and Mt. towns, Essex town, Underhill town and the six villages', () => {
    const pairs: Array<[string, string]> = [
      ['town/st-johnsbury', 'Saint Johnsbury'],
      ['town/st-george', 'Saint George'],
      ['town/st-albans-city', 'Saint Albans City'],
      ['town/st-albans-town', 'Saint Albans Town'],
      ['town/mt-tabor', 'Mount Tabor'],
      ['town/mt-holly', 'Mount Holly'],
      ['town/essex-town', 'Essex'],
      ['town/essex-junction', 'Essex Junction'],
      ['town/underhill-town', 'Underhill'],
      ['town/barton-id', 'Barton'],
      ['town/orleans-id', 'Barton'],
      ['town/bradford-id', 'Bradford'],
      ['town/bennington-id', 'Bennington'],
      ['town/north-bennington', 'Bennington'],
      ['town/wells-river', 'Newbury'],
      ['town/barre-city', 'Barre City'],
      ['town/averys-gore', "Avery's gore"],
      ['town/isle-lamotte', 'Isle La Motte'],
      ['town/addison', 'Addison'],
    ];
    for (const [entity, name] of pairs) expect(municipalityFor(entity, NAMES), entity).toBe(name);
  });

  it('lists exactly the six villages and the two aliases', () => {
    expect(SPARSITY_VILLAGES).toEqual({
      'town/barton-id': 'Barton',
      'town/orleans-id': 'Barton',
      'town/bradford-id': 'Bradford',
      'town/bennington-id': 'Bennington',
      'town/north-bennington': 'Bennington',
      'town/wells-river': 'Newbury',
    });
    expect(SPARSITY_TOWN_ALIASES).toEqual({ 'town/essex-town': 'Essex', 'town/underhill-town': 'Underhill' });
  });

  it("does not guess: Warrens Grant is not Warren's gore, and an unknown slug or a missing name gives null", () => {
    expect(municipalityFor('town/warrens-grant', NAMES)).toBeNull();
    expect(municipalityFor('town/underhill-id', NAMES)).toBeNull();
    expect(municipalityFor('town/orford-nh', NAMES)).toBeNull();
    expect(municipalityFor('town/barton-id', new Set(['Addison']))).toBeNull();
  });
});

describe.skipIf(!isFetched(SPARSITY_XLSX))('every FY2026 town against the real workbook', () => {
  it('maps every town entity in the FY2026 weighting record to a municipality: 253 of 253', async () => {
    const names = new Set(parseCensusPopEstimates(await readAllSheetRows(SPARSITY_XLSX)).map((r) => r.municipality));
    const w = loadWeighting(2026);
    const entities = new Set([...w.districts.flatMap((d) => d.rows.map((r) => r.town_entity)), ...w.towns.map((t) => t.entity)]);
    expect(entities.size).toBe(253);
    const missing = [...entities].filter((e) => municipalityFor(e, names) === null);
    expect(missing).toEqual([]);
  });
});
