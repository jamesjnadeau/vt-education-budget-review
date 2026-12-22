import { describe, expect, it } from 'vitest';

import { DISABILITY_TYPES, type DisabilityType, type IdeaCell } from '@vt-budget/model';

import type { RegistryEntity } from '../registry/types.ts';
import type { LeaFile, LeaRow } from './parse.ts';
import { buildYear, fiscalYearOf } from './record.ts';

function entity(slug: string, type: RegistryEntity['type'], aoe_org_id: string): RegistryEntity {
  return { slug, type, aoe_org_id } as never;
}
const REGISTRY = new Map([entity('town/alpha', 'town', 'T001'), entity('sd/jay', 'sd', 'J105')].map((e) => [e.slug, e]));
const OPTS = { lea_source: 'intake/x/y/lea.csv', state_source: 'intake/x/y/state.csv', registry: REGISTRY, extracted_by: 'Test' };

function lea(id: string, total: IdeaCell, over: Partial<Record<DisabilityType, IdeaCell>> = {}, source_row = 6): LeaRow {
  const by_type = Object.fromEntries(DISABILITY_TYPES.map((t) => [t, 0])) as Record<DisabilityType, IdeaCell>;
  return { source_row, lea_name: id, state_lea_id: id, nces_lea_id: '5000001', school_age_total: total, by_type: { ...by_type, ...over } };
}
const file = (rows: LeaRow[]): LeaFile => ({ school_year: '2024-2025', extraction_date: '7/30/2025', rows });

describe('fiscalYearOf', () => {
  it('is the year the school year ends in', () => {
    expect(fiscalYearOf('2024-2025')).toBe(2025);
    expect(() => fiscalYearOf('2024-2026')).toThrow();
    expect(() => fiscalYearOf('2025')).toThrow();
  });
});

describe('buildYear', () => {
  it('joins to the registry and keeps the cells as published', () => {
    const r = buildYear(file([lea('T001', 5, { autism: 'suppressed', specific_learning_disability: 4 })]), null, OPTS);
    expect(r.fiscal_year).toBe(2025);
    expect(r.statewide).toBeNull();
    expect(r.source.state_file).toBeNull();
    expect(r.leas[0]).toMatchObject({ entity: 'town/alpha', school_age_total: 5 });
    expect(r.leas[0]?.by_type.autism).toBe('suppressed');
    expect(r.discrepancies).toEqual([]);
  });

  it('strips a "VT-" prefix for the join and says so', () => {
    const r = buildYear(file([lea('VT-J105', 0)]), null, OPTS);
    expect(r.leas[0]?.entity).toBe('sd/jay');
    expect(r.leas[0]?.state_lea_id).toBe('VT-J105');
    expect(r.discrepancies).toEqual([expect.objectContaining({ kind: 'lea_id_prefix', state_lea_id: 'VT-J105' })]);
  });

  it('lists an agency the registry lacks, with entity null', () => {
    const r = buildYear(file([lea('T999', 0)]), null, OPTS);
    expect(r.leas[0]?.entity).toBeNull();
    expect(r.unresolved_leas).toEqual([expect.objectContaining({ state_lea_id: 'T999' })]);
  });

  it('names an agency whose hidden cells cannot fit in its total', () => {
    const r = buildYear(file([lea('T001', 10, { specific_learning_disability: 10, autism: 'suppressed' })]), null, OPTS);
    expect(r.discrepancies).toEqual([expect.objectContaining({ kind: 'hidden_cells_exceed_total', row: 6 })]);
  });

  it('names an agency whose visible cells do not add to its total', () => {
    const r = buildYear(file([lea('T001', 9, { specific_learning_disability: 8 })]), null, OPTS);
    expect(r.discrepancies).toEqual([expect.objectContaining({ kind: 'visible_cells_not_total' })]);
  });

  it('refuses a state file for another year', () => {
    const state = { school_year: '2023-2024', school_age_total: 0, by_type: Object.fromEntries(DISABILITY_TYPES.map((t) => [t, 0])) as Record<DisabilityType, number> };
    expect(() => buildYear(file([lea('T001', 0)]), state, OPTS)).toThrow(/State file is for/);
  });
});
