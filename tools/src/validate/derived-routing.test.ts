import { describe, expect, it } from 'vitest';

import { derivedSchemaFor } from './derived-routing.ts';

describe('derivedSchemaFor', () => {
  it('keeps the school-municipality product on the derived-municipality schema', () => {
    expect(derivedSchemaFor('derived/school-municipality/vt-school-municipality.yaml')).toEqual({
      schema: 'derived-municipality',
    });
  });

  it('routes each derived/economics file to its own schema', () => {
    expect(derivedSchemaFor('derived/economics/comparisons.yaml')).toEqual({ schema: 'econ-comparisons' });
    expect(derivedSchemaFor('derived/economics/series.yaml')).toEqual({ schema: 'econ-series' });
  });

  it('refuses an economics file nobody wrote a schema for, rather than judging it by the municipality schema', () => {
    const r = derivedSchemaFor('derived/economics/mystery.yaml');
    expect('error' in r && r.error).toMatch(/no schema for derived\/economics\/mystery\.yaml/);
  });
});
