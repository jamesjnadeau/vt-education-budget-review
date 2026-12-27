import { describe, expect, it } from 'vitest';

import { DISABILITY_TYPES } from '@vt-budget/model';

import { TYPE_LABELS, parseCell, parseLeaFile, parseStateFile } from './parse.ts';

const FIXED = ['School Year', 'State FIPS Code', 'State Name', 'LEA Name', 'State LEA ID', 'NCES LEA ID', 'Combined Early Childhood and School Age Total'];
const HEADER = [...FIXED, 'School Age All Disabilities', ...DISABILITY_TYPES.map((t) => `School Age ${TYPE_LABELS[t]}`)];

function leaCsv(rows: string[][], header: string[] = HEADER): string {
  return [
    'Extraction Date:,7/30/2025,,',
    'Updated:,,,',
    ',,,',
    header.join(','),
    ...rows.map((r) => r.join(',')),
    '',
  ].join('\r\n');
}

function row(total: string, cells: Partial<Record<(typeof DISABILITY_TYPES)[number], string>> = {}, id = 'T001', name = 'VERMONT'): string[] {
  return ['2024-2025', '50', name, 'Alpha', id, '5000001', '99', total, ...DISABILITY_TYPES.map((t) => cells[t] ?? '0')];
}

describe('parseCell', () => {
  it('reads counts and the three ways a count is missing', () => {
    expect(parseCell('12', 'x')).toBe(12);
    expect(parseCell('0', 'x')).toBe(0);
    expect(parseCell('-8', 'x')).toBe('suppressed');
    expect(parseCell('-9', 'x')).toBe('flagged');
    expect(parseCell('', 'x')).toBe('not_reported');
  });
  it('refuses anything else, so a new code is noticed', () => {
    expect(() => parseCell('-7', 'x')).toThrow(/not a count/);
    expect(() => parseCell('3.5', 'x')).toThrow(/not a count/);
    expect(() => parseCell('N/A', 'x')).toThrow(/not a count/);
  });
});

describe('parseLeaFile', () => {
  it('reads school-age cells under the right disability type', () => {
    const f = parseLeaFile(leaCsv([row('10', { autism: '3', multiple_disabilities: '-8', visual_impairment: '' })]));
    expect(f.school_year).toBe('2024-2025');
    expect(f.extraction_date).toBe('7/30/2025');
    expect(f.rows).toHaveLength(1);
    expect(f.rows[0]).toMatchObject({ state_lea_id: 'T001', school_age_total: 10, source_row: 5 });
    expect(f.rows[0]?.by_type.autism).toBe(3);
    expect(f.rows[0]?.by_type.multiple_disabilities).toBe('suppressed');
    expect(f.rows[0]?.by_type.visual_impairment).toBe('not_reported');
  });

  it('accepts State Name in capitals, as the 2023-24 file prints it, and a byte order mark', () => {
    expect(parseLeaFile(`\uFEFF${leaCsv([row('1', {}, 'T001', 'Vermont')])}`).rows).toHaveLength(1);
  });

  it('refuses a header whose columns moved', () => {
    const moved = [...HEADER];
    [moved[8], moved[9]] = [moved[9] as string, moved[8] as string];
    // Swapping two disability columns is caught by name lookup, so swap an ID column instead.
    const idMoved = [...HEADER];
    [idMoved[3], idMoved[4]] = [idMoved[4] as string, idMoved[3] as string];
    expect(() => parseLeaFile(leaCsv([row('1')], idMoved))).toThrow(/header column 4/);
  });

  it('refuses a missing disability column, a non-Vermont row and a repeated ID', () => {
    expect(() => parseLeaFile(leaCsv([row('1')], HEADER.filter((h) => h !== 'School Age Autism')))).toThrow(/no column "School Age Autism"/);
    expect(() => parseLeaFile(leaCsv([['2024-2025', '49', 'VIRGINIA', 'A', 'X', '1', '1', '1', ...DISABILITY_TYPES.map(() => '0')]]))).toThrow(/not a Vermont row/);
    expect(() => parseLeaFile(leaCsv([row('1'), row('2')]))).toThrow(/appears twice/);
  });
});

describe('parseStateFile', () => {
  const STATE_HEADER = ['Year', 'State Name', 'SEA Education Environment', 'SEA Disability Category', 'Age 3', 'Age 5 (School Age)-21'];
  function stateCsv(counts: Record<string, number>, total: number): string {
    const rows = [
      ['2024', 'Vermont', '"Total, School Age"', 'All Disabilities', '0', String(total)],
      ...Object.entries(counts).map(([label, n]) => ['2024', 'Vermont', '"Total, School Age"', label, '0', String(n)]),
      ['2024', 'Vermont', 'Regular Class 80%', 'Autism', '0', '999'],
    ];
    return ['Extraction Date:,7/31/2025,', ',,', STATE_HEADER.join(','), ...rows.map((r) => r.join(','))].join('\r\n');
  }
  const ALL = Object.fromEntries(DISABILITY_TYPES.map((t, i) => [TYPE_LABELS[t], i + 1]));
  const SUM = DISABILITY_TYPES.length * (DISABILITY_TYPES.length + 1) / 2;

  it('reads the school-age total row only, and names the school year as the LEA file does', () => {
    const s = parseStateFile(stateCsv(ALL, SUM));
    expect(s.school_year).toBe('2024-2025');
    expect(s.school_age_total).toBe(SUM);
    expect(s.by_type.autism).toBe(1);
  });
  it('refuses types that do not add to the stated total', () => {
    expect(() => parseStateFile(stateCsv(ALL, SUM + 1))).toThrow(/add to/);
  });
  it('refuses a missing type', () => {
    const { Autism: _gone, ...rest } = ALL;
    expect(() => parseStateFile(stateCsv(rest, SUM - 1))).toThrow(/no "Autism" row/);
  });
});
