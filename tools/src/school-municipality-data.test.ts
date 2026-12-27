import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { parse } from 'yaml';
import { REPO_ROOT } from './paths.ts';

type Row = { school: string; municipality: string | null; geoid: string | null };
const derived = parse(
  readFileSync(join(REPO_ROOT, 'derived', 'school-municipality', 'vt-school-municipality.yaml'), 'utf8'),
) as { schools: Row[] };
const census = parse(
  readFileSync(join(REPO_ROOT, 'warehouse', 'census', 'vt-town-land-and-population.yaml'), 'utf8'),
) as { towns: { entity: string; geoid: string }[] };

const by = new Map(derived.schools.map((s) => [s.school, s]));

describe('derived school-to-town join', () => {
  it('puts Essex High School in the City of Essex Junction, which has existed since 2022', () => {
    expect(by.get('school/essex-high-school')?.municipality).toBe('town/essex-junction');
  });

  it('keeps Essex Elementary (north-east of the city) in Essex Town', () => {
    expect(by.get('school/essex-elementary-school')?.municipality).toBe('town/essex-town');
  });

  it('every resolved school lands on a town the census record knows', () => {
    const known = new Set(census.towns.map((t) => t.entity));
    for (const s of derived.schools) if (s.municipality !== null) expect(known.has(s.municipality), s.school).toBe(true);
  });

  it('every resolved school has the geoid of its town', () => {
    const geoid = new Map(census.towns.map((t) => [t.entity, t.geoid]));
    for (const s of derived.schools) if (s.municipality !== null) expect(s.geoid, s.school).toBe(geoid.get(s.municipality));
  });
});
