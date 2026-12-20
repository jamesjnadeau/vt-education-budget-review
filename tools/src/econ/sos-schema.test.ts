import { describe, expect, it } from 'vitest';

import { validateAgainst } from '../validate/schemas.ts';
import { villageToTownFindings } from '../validate/village-to-town.ts';

const REGISTRY = new Map([
  ['town/morristown', {}],
  ['town/plymouth', {}],
]) as never;

function doc(overrides: Record<string, unknown> = {}) {
  const none = { entity: 0, assumed_name: 0 };
  const group = (formed: [number, number], ended: [number, number]) => ({
    description: 'x',
    files: ['A.xlsx'],
    coverage: {
      formed: { first_year: formed[0], last_year: formed[1] },
      ended: { first_year: ended[0], last_year: ended[1] },
    },
    coverage_basis: 'x',
  });
  const placed = { records: 1, by: { city: 1 } };
  const unplaced = {
    records: 0,
    by_reason: { state_blank: 0 },
    formed_events: 0,
    ended_events: 0,
    ended_administrative_events: 0,
  };
  return {
    schema_version: '1.0',
    file_created: '2026-11-29',
    retrieved: '2026-12-05',
    source_page: 'https://bizfilings.vermont.gov/bulk-download',
    source_dir: 'intake/business/sos/2026-11-29',
    sources: [
      {
        artifact: 'intake/business/sos/2026-11-29/A.xlsx',
        sha256: 'a'.repeat(64),
        bytes: 10,
        group: 'entity',
        records: 5,
        held_in_repo: false,
      },
    ],
    file_groups: { entity: group([1999, 2025], [2010, 2025]), assumed_name: group([1979, 2025], [1989, 2025]) },
    partial_year: { year: 2026, through: '2026-11-29', note: 'x' },
    excluded_foreign: { reason: 'x', records: 0, vermont_office_records: 0, by_file: {} },
    placed: { entity: placed, assumed_name: placed },
    unplaced: { entity: unplaced, assumed_name: unplaced },
    out_of_town_address_count: none,
    undated_end: { entity: { records: 0, administrative: 0 }, assumed_name: { records: 0, administrative: 0 } },
    continued_elsewhere: none,
    unusable_formation_date: none,
    events_outside_coverage: { entity: { formed: 0, ended: 0 }, assumed_name: { formed: 0, ended: 0 } },
    unmatched_cities: [],
    notes: ['x'],
    towns: [
      {
        entity: 'town/plymouth',
        groups: {
          entity: { years: { '2005': { formed: 0 }, '2012': { formed: 1, ended: 1, ended_administrative: 1 } } },
          assumed_name: { years: {} },
        },
      },
    ],
    extracted_by: 'x',
    extracted_date: '2026-12-05',
    ...overrides,
  };
}

const withYears = (years: unknown) =>
  doc({
    towns: [{ entity: 'town/plymouth', groups: { entity: { years }, assumed_name: { years: {} } } }],
  });

describe('econ-sos schema', () => {
  it('accepts a year with formed alone (ended not covered) and a year with all three', () => {
    expect(validateAgainst('econ-sos', doc())).toEqual([]);
  });

  it('rejects ended without ended_administrative, so an administrative count is never silently absent', () => {
    expect(validateAgainst('econ-sos', withYears({ '2012': { formed: 1, ended: 1 } })).length).toBeGreaterThan(0);
  });

  it('rejects a negative count, an empty year entry, and a year that is not a year', () => {
    expect(validateAgainst('econ-sos', withYears({ '2012': { formed: -1 } })).length).toBeGreaterThan(0);
    expect(validateAgainst('econ-sos', withYears({ '2012': {} })).length).toBeGreaterThan(0);
    expect(validateAgainst('econ-sos', withYears({ '12': { formed: 1 } })).length).toBeGreaterThan(0);
  });

  it('rejects a null count: a gap is a missing year, not a null', () => {
    expect(validateAgainst('econ-sos', withYears({ '2012': { formed: null } })).length).toBeGreaterThan(0);
  });
});

describe('village list checks', () => {
  const ok = { schema_version: '1.0', villages: [{ name: 'Morrisville', town: 'town/morristown', kind: 'village' }] };

  it('accepts a good list', () => {
    expect(villageToTownFindings(ok, 'v.yaml', REGISTRY)).toEqual([]);
  });

  it('rejects a town that is not in the registry', () => {
    const f = villageToTownFindings(
      { ...ok, villages: [{ name: 'Nowhere', town: 'town/nowhere', kind: 'village' }] },
      'v.yaml',
      REGISTRY,
    );
    expect(f.some((x) => x.severity === 'error')).toBe(true);
  });

  it('rejects one village name given to two towns, however it is spelled', () => {
    const f = villageToTownFindings(
      {
        ...ok,
        villages: [
          { name: 'West Hartford', town: 'town/morristown', kind: 'village' },
          { name: 'W. HARTFORD', town: 'town/plymouth', kind: 'village' },
        ],
      },
      'v.yaml',
      REGISTRY,
    );
    expect(f.some((x) => x.rule === 'village-duplicate')).toBe(true);
  });

  it('does not mind one name listed twice for the same town', () => {
    const f = villageToTownFindings(
      {
        ...ok,
        villages: [
          { name: 'Morrisville', town: 'town/morristown', kind: 'village' },
          { name: 'MORRISVILLE', town: 'town/morristown', kind: 'village' },
        ],
      },
      'v.yaml',
      REGISTRY,
    );
    expect(f.filter((x) => x.severity === 'error')).toEqual([]);
  });
});
