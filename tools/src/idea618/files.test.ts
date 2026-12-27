import { describe, expect, it } from 'vitest';
import { parse as parseYaml } from 'yaml';

import { renderRecord } from './files.ts';
import type { IdeaRecord } from './record.ts';

const BY = {
  autism: 1, deaf_blindness: 0, developmental_delay: 0, emotional_disturbance: 0, hearing_impairment: 0, intellectual_disability: 0,
  multiple_disabilities: 0, orthopedic_impairment: 0, other_health_impairment: 0, specific_learning_disability: 2,
  speech_or_language_impairment: 0, traumatic_brain_injury: 0, visual_impairment: 0,
} as const;

const record: IdeaRecord = {
  schema_version: '1.0',
  source: { lea_file: 'intake/federal-gap-data/idea-618-lea/a.csv', state_file: null },
  school_year_as_published: '2024-2025',
  fiscal_year: 2025,
  lea_extraction_date_as_published: '7/30/2025',
  statewide: null,
  leas: [
    { state_lea_id: 'T001', name: 'Alpha', nces_lea_id: '5000001', entity: 'town/alpha', school_age_total: 3, by_type: BY },
    { state_lea_id: 'T002', name: 'Beta', nces_lea_id: '5000002', entity: null, school_age_total: 'suppressed', by_type: { ...BY, autism: 'suppressed' } },
  ],
  discrepancies: [],
  unresolved_leas: [{ state_lea_id: 'T002', name: 'Beta', note: 'x' }],
  extracted_by: 'Test',
};

describe('renderRecord', () => {
  it('writes one row per agency and round-trips through YAML', () => {
    const text = renderRecord(record);
    expect(text.split('\n').filter((l) => l.includes('state_lea_id: T0') && l.includes('by_type'))).toHaveLength(2);
    expect(parseYaml(text)).toEqual(record);
  });
  it('is deterministic and carries no run date', () => {
    expect(renderRecord(record)).toBe(renderRecord(record));
    expect(renderRecord(record)).not.toMatch(/extracted_date/);
  });
});
