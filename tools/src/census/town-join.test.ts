import { describe, expect, it } from 'vitest';

import type { RegistryEntity } from '../registry/types.ts';
import { RENAMED_SUBDIVISIONS, joinSubdivisions, shortName } from './town-join.ts';

const town = (slug: string, over: Partial<RegistryEntity> = {}): RegistryEntity =>
  ({
    slug,
    name: slug,
    type: 'town',
    aoe_server_id: null,
    edfi_id: null,
    effective_from: null,
    effective_from_basis: 'unknown',
    effective_to: null,
    effective_to_basis: 'unknown',
    successor: null,
    successor_basis: null,
    supervisory_union: null,
    operated_by: null,
    reporting_only: false,
    member_towns: [],
    grades: [],
    website: null,
    latitude: null,
    longitude: null,
    manual_overrides: [],
    notes: null,
    ...over,
  }) as RegistryEntity;

const registry = new Map(
  ['town/plymouth', 'town/ferrisburgh', 'town/alburgh', 'town/enosburgh', 'town/essex-junction'].map(
    (s) => [s, town(s)],
  ),
);

describe('shortName', () => {
  it('drops the county and state the API appends', () => {
    expect(shortName('Plymouth town, Windsor County, Vermont')).toBe('Plymouth town');
    expect(shortName('Plymouth town')).toBe('Plymouth town');
  });
});

describe('joinSubdivisions', () => {
  it('joins a plain town by name', () => {
    const [j] = joinSubdivisions([{ geoid: '5002756050', name: 'Plymouth town, Windsor County, Vermont' }], registry);
    expect(j?.entity).toBe('town/plymouth');
  });

  it('names the three respelled towns', () => {
    expect([...RENAMED_SUBDIVISIONS.keys()].sort()).toEqual(['5000126275', '5001123875', '5001300700']);
  });

  it('maps Ferrisburg (2000), Alburg and Enosburg (2010) to the registry towns', () => {
    const out = joinSubdivisions(
      [
        { geoid: '5000126275', name: 'Ferrisburg town, Addison County, Vermont' },
        { geoid: '5001300700', name: 'Alburg town, Grand Isle County, Vermont' },
        { geoid: '5001123875', name: 'Enosburg town, Franklin County, Vermont' },
      ],
      registry,
    );
    expect(out.map((j) => j.entity)).toEqual(['town/ferrisburgh', 'town/alburgh', 'town/enosburgh']);
  });

  it('joins the current spellings under their current geoids', () => {
    const out = joinSubdivisions(
      [
        { geoid: '5000126300', name: 'Ferrisburgh town, Addison County, Vermont' },
        { geoid: '5001300860', name: 'Alburgh town, Grand Isle County, Vermont' },
        { geoid: '5001124050', name: 'Enosburgh town, Franklin County, Vermont' },
      ],
      registry,
    );
    expect(out.every((j) => j.entity !== null)).toBe(true);
  });

  it('leaves a subdivision the registry cannot match with a null entity, keeping its name', () => {
    const [j] = joinSubdivisions([{ geoid: '5002799999', name: 'Nowhere town, X County, Vermont' }], registry);
    expect(j?.entity).toBeNull();
    expect(j?.name).toBe('Nowhere town, X County, Vermont');
  });

  it('joins Essex Junction city (new in ACS 2023) to its own registry town', () => {
    const [j] = joinSubdivisions(
      [{ geoid: '5000724175', name: 'Essex Junction city, Chittenden County, Vermont' }],
      registry,
    );
    expect(j?.entity).toBe('town/essex-junction');
  });
});
