import { describe, expect, it } from 'vitest';

import { UNIT_ALIASES, unitOf } from './units.ts';

describe('unitOf', () => {
  it('takes a town slug with or without its prefix', () => {
    expect(unitOf('town/stowe')).toBe('stowe');
    expect(unitOf('stowe')).toBe('stowe');
  });

  it('puts places the birth reports count together into one unit', () => {
    expect(unitOf('town/essex-junction')).toBe(unitOf('town/essex-town'));
    expect(unitOf('town/north-bennington')).toBe(unitOf('town/bennington-id'));
    expect(unitOf('town/orleans-id')).toBe(unitOf('town/barton-id'));
    expect(unitOf('town/wells-river')).toBe(unitOf('town/newbury'));
  });

  it('never maps onto another alias', () => {
    for (const unit of Object.values(UNIT_ALIASES)) expect(UNIT_ALIASES[unit]).toBeUndefined();
  });
});
